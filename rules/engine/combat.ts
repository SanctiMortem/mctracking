/**
 * Combat (rules 506-511): declaring attackers and blockers with their
 * legality, first and double strike, combat damage with trample, deathtouch,
 * lifelink, infect and wither, commander damage (903.10a) and who hurt whom
 * ("Killed by").
 *
 * Pure: each function returns the events to apply (table events, overlay
 * events, and the game events triggers listen for). Declarations that break a
 * rule come back as `problems`, in plain words, and nothing is proposed.
 *
 * Not modelled yet (they come back as `warnings` so players can check):
 * attack/block requirements ("must attack"), costs to attack or block,
 * protection, banding, "can block only creatures with flying", goad.
 */
import { toxicValue } from './keywordAbilities';
import { publicName } from '@/game/faceDown';
import type { SeatId, TableEvent } from '@/game/types';
import { commanderKey } from '../sba/commander';
import { GOLDFISH, type CombatState, type OverlayEvent } from '../state/overlay';
import type { GameEvent } from '../stack/triggers';
import { basicChars, summoningSick, type Chars, type CharsOf } from './characteristics';
import type { BehaviourOf, EngineView } from './run';
import { activeStatics, covers, type ActiveStatic } from './statics';
import { modifyDamage, type ReplaceCtx } from './replace';

export interface AttackDecl { iid: string; defender: SeatId; planeswalker?: string }
export interface BlockDecl { blocker: string; attacker: string }
/** Damage assignment for one attacker (or a blocker blocking several): where its damage goes. */
export type Assignment = { to: { seat: SeatId } | { iid: string }; amount: number }[];

export interface CombatResult {
  problems: string[];
  warnings: string[];
  tableEvents: TableEvent[];
  overlayEvents: OverlayEvent[];
  gameEvents: GameEvent[];
}

const empty = (): CombatResult => ({ problems: [], warnings: [], tableEvents: [], overlayEvents: [], gameEvents: [] });
const has = (c: Chars | null, k: string) => !!c && c.keywords.includes(k);
const isCreature = (c: Chars | null) => !!c && /\bcreature\b/i.test(c.typeLine.split(' — ')[0]);

interface Ctx {
  view: EngineView;
  chars: CharsOf;
  statics: ActiveStatic[];
  name: (iid: string) => string;
}

function ctxOf(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): Ctx {
  return {
    view,
    chars: chars ?? basicChars(view, behaviourOf),
    statics: activeStatics(view, behaviourOf),
    name: (iid) => publicName(view.table, iid, 'that card'),
  };
}

/** Statics of `kind` that apply to `iid` (and are certain), plus uncertain ones as warnings. */
function staticsOn(ctx: Ctx, iid: string, test: (s: ActiveStatic) => boolean, warn: string[]): ActiveStatic[] {
  const me = ctx.chars(iid);
  if (!me) return [];
  return ctx.statics.filter((s) => {
    if (!test(s)) return false;
    const what = 'what' in s.effect ? (s.effect as { what?: never }).what : undefined;
    const m = covers(what, me, s);
    if (m === null || !s.certain) { warn.push(`${ctx.name(s.sourceIid)}: check whether it affects ${ctx.name(iid)}`); return false; }
    return m;
  });
}

// ─── Attackers (508) ──────────────────────────────────────────────────────────

export function declareAttackers(view: EngineView, behaviourOf: BehaviourOf, decl: AttackDecl[], chars?: CharsOf): CombatResult {
  const ctx = ctxOf(view, behaviourOf, chars);
  const out = empty();
  const { table, overlay } = view;
  const seat = table.activeSeat;
  const seen = new Set<string>();
  for (const a of decl) {
    const c = ctx.chars(a.iid);
    const n = ctx.name(a.iid);
    if (seen.has(a.iid)) { out.problems.push(`${n} is declared twice`); continue; }
    seen.add(a.iid);
    // The table files permanents under their owner; control is what matters (a stolen creature attacks).
    if (!c || !table.players.some((p) => p.zones.battlefield.includes(a.iid)) || c.controller !== seat) { out.problems.push(`${n} isn't a creature you control on the battlefield`); continue; }
    if (!isCreature(c)) { out.problems.push(`${n} isn't a creature`); continue; }
    if (c.tapped) out.problems.push(`${n} is tapped`); // 508.1a
    // 302.6: under its controller's control continuously since their most recent turn began (haste aside).
    if (summoningSick(view, ctx.chars, a.iid)) out.problems.push(`${n} has summoning sickness: it hasn't been yours since your turn began (302.6)`);
    const despite = staticsOn(ctx, a.iid, (s) => s.effect.kind === 'attack_despite_defender', out.warnings).length > 0;
    if (has(c, 'defender') && !despite) out.problems.push(`${n} has defender`);
    for (const s of staticsOn(ctx, a.iid, (s) => s.effect.kind === 'cant' && (s.effect.action === 'attack' || s.effect.action === 'attack_you'), out.warnings)) {
      if (s.effect.kind !== 'cant') continue;
      if (s.effect.action === 'attack' && !s.effect.unless && !s.effect.during) out.problems.push(`${n} can't attack (${ctx.name(s.sourceIid)})`);
      if (s.effect.action === 'attack_you' && a.defender === s.controller) out.problems.push(`${n} can't attack ${table.players[s.controller].name} (${ctx.name(s.sourceIid)})`);
      if (s.effect.unless || s.effect.during) out.warnings.push(`${ctx.name(s.sourceIid)}: attacking with ${n} has a condition or cost`);
    }
    // A solo table attacks the goldfish (a dummy opponent beside the table).
    const fish = a.defender === GOLDFISH && table.players.length === 1;
    const def = fish ? { name: 'the goldfish', lost: undefined } : table.players[a.defender];
    if (!def || def.lost || a.defender === seat) out.problems.push(`${n} must attack an opponent still in the game`);
    if (a.planeswalker) {
      const pw = ctx.chars(a.planeswalker);
      if (!pw || !/planeswalker|battle/i.test(pw.typeLine) || pw.controller !== a.defender) out.problems.push(`${n}: that planeswalker isn't ${def?.name}'s`);
    }
  }
  for (const s of ctx.statics) if (s.effect.kind === 'must' && s.effect.action === 'attack') out.warnings.push(`${ctx.name(s.sourceIid)}: some creatures must attack if able (not checked)`);
  goadRequirements(view, ctx, decl, out);
  if (out.problems.length) return out;

  // 508.1f: attacking creatures without vigilance become tapped.
  const tap = decl.filter((a) => !has(ctx.chars(a.iid), 'vigilance')).map((a) => a.iid);
  if (tap.length) out.tableEvents.push({ type: 'tap', seat, iids: tap, tapped: true });
  const combat: CombatState = {
    attackingSeat: seat,
    attackers: decl.map((a) => ({ iid: a.iid, defender: a.defender, ...(a.planeswalker ? { planeswalker: a.planeswalker } : {}), blockedBy: [], blocked: false })),
    blockers: {}, struckFirst: [], damageSteps: 0,
  };
  out.overlayEvents.push({ type: 'combat', combat });
  if (decl.length) {
    const defenders = [...new Set(decl.map((a) => a.defender))];
    out.gameEvents.push({ kind: 'attack_declared', seat, count: decl.length, defenders });
    for (const a of decl) out.gameEvents.push({ kind: 'attacks', obj: ctx.chars(a.iid)!, defender: a.defender, ...(a.planeswalker ? { planeswalker: a.planeswalker } : {}), alone: decl.length === 1 });
  }
  return out;
}

/**
 * Goad (701.15b, 508.1d): a goaded creature attacks each combat if able, and attacks a player
 * other than the goading players if able. Only clear cases are problems: a creature that could
 * attack (untapped, not summoning sick, no defender, no "can't attack") but isn't, or one
 * attacking a goader while another opponent was open. Costs to attack lift the requirement (508.1d).
 */
function goadRequirements(view: EngineView, ctx: Ctx, decl: AttackDecl[], out: CombatResult) {
  const { table, overlay } = view;
  const seat = table.activeSeat;
  const opponents = table.players.filter((p) => p.seat !== seat && !p.lost).map((p) => p.seat);
  for (const iid of table.players.flatMap((p) => p.zones.battlefield)) {
    const goaders = table.cards[iid].goadedBy ?? [];
    if (!goaders.length) continue;
    const c = ctx.chars(iid);
    if (!c || c.controller !== seat || !isCreature(c)) continue;
    const n = ctx.name(iid);
    const warn: string[] = [];
    const cant = staticsOn(ctx, iid, (s) => s.effect.kind === 'cant' && (s.effect.action === 'attack' || s.effect.action === 'attack_you'), warn);
    if (cant.some((s) => s.effect.kind === 'cant' && (s.effect.unless || s.effect.during))) { out.warnings.push(`${n} is goaded: check what attacking costs it`); continue; }
    const barred = new Set(cant.flatMap((s) => (s.effect.kind === 'cant' && s.effect.action === 'attack_you' ? [s.controller] : [])));
    const open = opponents.filter((o) => !barred.has(o));
    const sick = summoningSick(view, ctx.chars, iid);
    const able = !c.tapped && !sick && !(has(c, 'defender') && !staticsOn(ctx, iid, (s) => s.effect.kind === 'attack_despite_defender', warn).length)
      && !cant.some((s) => s.effect.kind === 'cant' && s.effect.action === 'attack') && open.length > 0;
    const a = decl.find((x) => x.iid === iid);
    if (!a) { if (able) out.problems.push(`${n} is goaded: it must attack if able (701.15b)`); continue; }
    const others = open.filter((o) => !goaders.includes(o));
    if (others.length && (goaders.includes(a.defender) || a.planeswalker)) {
      out.problems.push(`${n} is goaded: it must attack a player other than ${goaders.map((g) => table.players[g].name).join(' or ')} if able (701.15b)`);
    }
  }
}

// ─── Blockers (509) ───────────────────────────────────────────────────────────

/** Why `blocker` can't block `attacker` on its own, or null. */
function blockProblem(ctx: Ctx, blocker: Chars, attacker: Chars, warn: string[]): string | null {
  const b = ctx.name(blocker.iid), a = ctx.name(attacker.iid);
  if (has(attacker, 'flying') && !has(blocker, 'flying') && !has(blocker, 'reach')) return `${b} can't block ${a}: it has flying (702.9b)`;
  if (has(attacker, 'shadow') !== has(blocker, 'shadow')) return `${b} can't block ${a}: shadow (702.28b)`;
  if (has(attacker, 'horsemanship') && !has(blocker, 'horsemanship')) return `${b} can't block ${a}: horsemanship (702.31b)`;
  if (has(attacker, 'fear') && !/\bartifact\b/i.test(blocker.typeLine) && !blocker.colors.includes('B')) return `${b} can't block ${a}: fear (702.36b)`;
  if (has(attacker, 'intimidate') && !/\bartifact\b/i.test(blocker.typeLine) && !blocker.colors.some((x) => attacker.colors.includes(x))) return `${b} can't block ${a}: intimidate (702.13b)`;
  if (has(attacker, 'skulk') && (blocker.power ?? 0) > (attacker.power ?? 0)) return `${b} can't block ${a}: skulk (702.118b)`;
  for (const s of staticsOn(ctx, attacker.iid, (s) => s.effect.kind === 'cant' && s.effect.action === 'be_blocked', warn)) {
    if (s.effect.kind !== 'cant') continue;
    if (s.effect.unless || s.effect.during) { warn.push(`${ctx.name(s.sourceIid)}: blocking ${a} has a condition`); continue; }
    if (!s.effect.by) return `${a} can't be blocked (${ctx.name(s.sourceIid)})`;
    const m = covers(s.effect.by, blocker, s);
    if (m === null) warn.push(`${ctx.name(s.sourceIid)}: check whether ${b} may block ${a}`);
    else if (m) return `${a} can't be blocked by ${b} (${ctx.name(s.sourceIid)})`;
  }
  for (const s of staticsOn(ctx, blocker.iid, (s) => s.effect.kind === 'cant' && s.effect.action === 'block', warn)) {
    if (s.effect.kind !== 'cant') continue;
    if (s.effect.unless || s.effect.during) { warn.push(`${ctx.name(s.sourceIid)}: blocking with ${b} has a condition`); continue; }
    if (!s.effect.whom) return `${b} can't block (${ctx.name(s.sourceIid)})`;
    const m = covers(s.effect.whom, attacker, s);
    if (m === null) warn.push(`${ctx.name(s.sourceIid)}: check whether ${b} may block ${a}`);
    else if (m) return `${b} can't block ${a} (${ctx.name(s.sourceIid)})`;
  }
  return null;
}

export function declareBlockers(view: EngineView, behaviourOf: BehaviourOf, decl: BlockDecl[], chars?: CharsOf): CombatResult {
  const ctx = ctxOf(view, behaviourOf, chars);
  const out = empty();
  const combat = view.overlay.combat;
  if (!combat) { out.problems.push('Nobody is attacking'); return out; }
  const perBlocker = new Map<string, string[]>();
  for (const d of decl) perBlocker.set(d.blocker, [...(perBlocker.get(d.blocker) ?? []), d.attacker]);

  for (const [blocker, attackers] of perBlocker) {
    const bc = ctx.chars(blocker);
    const n = ctx.name(blocker);
    if (!bc || !isCreature(bc) || !view.table.players.some((p) => p.zones.battlefield.includes(blocker))) { out.problems.push(`${n} isn't a creature on the battlefield`); continue; }
    if (bc.tapped) out.problems.push(`${n} is tapped (509.1a)`);
    const extra = staticsOn(ctx, blocker, (s) => s.effect.kind === 'extra_block', out.warnings).reduce((t, s) => t + (s.effect.kind === 'extra_block' ? s.effect.amount : 0), 0);
    if (attackers.length > 1 + extra) out.problems.push(`${n} can block only ${1 + extra} creature${extra ? 's' : ''}`);
    for (const at of attackers) {
      const a = combat.attackers.find((x) => x.iid === at);
      const ac = ctx.chars(at);
      if (!a || !ac) { out.problems.push(`${ctx.name(at)} isn't attacking`); continue; }
      const defendingSeat = a.planeswalker ? ctx.chars(a.planeswalker)?.controller ?? a.defender : a.defender;
      if (bc.controller !== defendingSeat) { out.problems.push(`${n} can't block ${ctx.name(at)}: it isn't attacking ${view.table.players[bc.controller].name} or their planeswalker`); continue; }
      const p = blockProblem(ctx, bc, ac, out.warnings);
      if (p) out.problems.push(p);
    }
  }
  // Menace (702.111b): blocked only by two or more creatures.
  const by = new Map<string, string[]>();
  for (const d of decl) by.set(d.attacker, [...(by.get(d.attacker) ?? []), d.blocker]);
  for (const [at, bs] of by) {
    if (has(ctx.chars(at), 'menace') && bs.length < 2) out.problems.push(`${ctx.name(at)} has menace: it needs two or more blockers`);
  }
  for (const s of ctx.statics) if (s.effect.kind === 'must' && s.effect.action !== 'attack') out.warnings.push(`${ctx.name(s.sourceIid)}: a blocking requirement applies (not checked)`);
  if (out.problems.length) return out;

  const next: CombatState = {
    ...combat,
    attackers: combat.attackers.map((a) => ({ ...a, blockedBy: by.get(a.iid) ?? [], blocked: (by.get(a.iid) ?? []).length > 0 })),
    blockers: Object.fromEntries(perBlocker),
  };
  out.overlayEvents.push({ type: 'combat', combat: next });
  for (const [blocker, attackers] of perBlocker) for (const at of attackers) out.gameEvents.push({ kind: 'blocks', obj: ctx.chars(blocker)!, attacker: ctx.chars(at)! });
  for (const [at, bs] of by) out.gameEvents.push({ kind: 'becomes_blocked', obj: ctx.chars(at)!, by: bs.map((b) => ctx.chars(b)!) });
  return out;
}

// ─── Damage (510) ─────────────────────────────────────────────────────────────

const strikesFirst = (c: Chars | null) => has(c, 'first strike') || has(c, 'double strike');

/** Is there a first-strike combat damage step (510.4)? Decided when combat damage starts. */
export function hasFirstStrikeStep(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): boolean {
  const combat = view.overlay.combat;
  if (!combat) return false;
  const ch = chars ?? basicChars(view, behaviourOf);
  const all = [...combat.attackers.map((a) => a.iid), ...Object.keys(combat.blockers)];
  return all.some((iid) => strikesFirst(ch(iid)));
}

/** Does combat need another damage step after the one just done (510.4)? */
export function needsSecondDamageStep(view: EngineView): boolean {
  const c = view.overlay.combat;
  return !!c && c.damageSteps === 1 && c.struckFirst.length > 0;
}

/** Where combat damage goes: a player (or the goldfish) or a permanent (creature, planeswalker, battle). */
export type DamageTo = { seat: SeatId } | { iid: string };

/**
 * One line of combat damage: `source` deals `amount` to `to`. `kind`: an unblocked attacker, an
 * attacker to a creature blocking it, the excess of a trampler to the player or planeswalker it
 * attacks, a blocker to the attacker it blocks.
 */
export interface DamageLine { source: string; to: DamageTo; amount: number; kind: 'unblocked' | 'blocked' | 'trample' | 'blocker' }

/**
 * A division the rules leave to a player (510.1c-d, 702.19b): an attacker blocked by two or more
 * creatures, a trampler with damage to spare, a blocker blocking several attackers. `options` are
 * where its damage may go; `lethal[i]` is what option i needs before a trampler's damage goes on
 * (deathtouch: 1, 702.2c; damage already marked and assigned this step counted, 702.19b).
 */
export interface DamageChoice {
  iid: string;
  seat: SeatId;
  power: number;
  options: DamageTo[];
  lethal: number[];
  trample: boolean;
  /** The engine's division when the player doesn't change it. */
  preset: number[];
}

export interface DamagePlan {
  /** This step is the first-strike combat damage step (510.4). */
  firstStrike: boolean;
  lines: DamageLine[];
  choices: DamageChoice[];
  problems: string[];
  warnings: string[];
}

const sameTo = (a: DamageTo, b: DamageTo) => ('seat' in a ? 'seat' in b && a.seat === b.seat : 'iid' in b && a.iid === b.iid);

/**
 * The combat damage of the step about to happen, as lines, before anything is dealt: what the
 * phones show and what `combatDamage` deals. `assign` holds the divisions players chose (else the
 * preset): validated here (510.1c: a blocked creature's damage only to its blockers; 702.19b:
 * a trampler assigns lethal to every blocker before any to the player).
 */
export function damagePlan(view: EngineView, behaviourOf: BehaviourOf, opts: { chars?: CharsOf; assign?: Record<string, Assignment> } = {}): DamagePlan {
  const plan: DamagePlan = { firstStrike: false, lines: [], choices: [], problems: [], warnings: [] };
  const combat = view.overlay.combat;
  if (!combat) return plan;
  const ctx = ctxOf(view, behaviourOf, opts.chars);
  const firstStep = combat.damageSteps === 0 && hasFirstStrikeStep(view, behaviourOf, ctx.chars);
  plan.firstStrike = firstStep;
  const dealsNow = (iid: string) => {
    const c = ctx.chars(iid);
    if (!c) return false;
    if (firstStep) return strikesFirst(c);
    return !combat.struckFirst.includes(iid) || has(c, 'double strike');
  };
  // Damage assigned to each permanent so far this step (702.19b counts it toward lethal).
  const assigned: Record<string, number> = {};
  const lethal = (target: string, source: Chars) => {
    const t = ctx.chars(target);
    if (!t || t.toughness === undefined) return 1;
    if (has(source, 'deathtouch')) return Math.max(0, 1 - (assigned[target] ?? 0)); // 702.2c
    return Math.max(0, t.toughness - (view.overlay.damage[target] ?? 0) - (assigned[target] ?? 0));
  };
  const amountOf = (c: Chars) => {
    const byToughness = staticsOn(ctx, c.iid, (s) => s.effect.kind === 'damage_by_toughness', plan.warnings).length > 0;
    return Math.max(0, (byToughness ? c.toughness : c.power) ?? 0);
  };
  const push = (line: DamageLine) => {
    if (line.amount <= 0) return;
    plan.lines.push(line);
    if ('iid' in line.to) assigned[line.to.iid] = (assigned[line.to.iid] ?? 0) + line.amount;
  };
  /** Check a chosen division against its options; the problem in words, or null. */
  const check = (ch: DamageChoice, asg: Assignment, name: string): string | null => {
    const total = asg.reduce((t, x) => t + x.amount, 0);
    if (asg.some((x) => x.amount < 0 || !Number.isInteger(x.amount))) return `${name}: damage comes in whole amounts`;
    if (total !== ch.power) return `${name} must assign exactly ${ch.power} damage (510.1a)`;
    if (asg.some((x) => x.amount > 0 && !ch.options.some((o) => sameTo(o, x.to)))) return `${name} can only assign damage to ${ch.trample ? 'its blockers and whom it attacks' : 'the creatures blocking it'} (510.1c)`;
    if (ch.trample) {
      const past = asg.filter((x) => x.amount > 0 && !('iid' in x.to && ch.options.slice(0, ch.lethal.length).some((o) => sameTo(o, x.to)))).reduce((t, x) => t + x.amount, 0);
      const short = ch.lethal.some((need, i) => asg.filter((x) => sameTo(x.to, ch.options[i])).reduce((t, x) => t + x.amount, 0) < need);
      if (past > 0 && short) return `${name}: trample needs lethal damage on each blocker before any goes past them (702.19b)`;
    }
    return null;
  };

  for (const a of combat.attackers) {
    const src = ctx.chars(a.iid);
    if (!src || !dealsNow(a.iid)) continue;
    const power = amountOf(src);
    if (power <= 0) continue; // 510.1a
    const defenderTarget: DamageTo = a.planeswalker && ctx.chars(a.planeswalker) ? { iid: a.planeswalker } : { seat: a.defender };
    const blockers = a.blockedBy.filter((b) => ctx.chars(b));
    const trample = has(src, 'trample');
    if (!a.blocked) { push({ source: a.iid, to: defenderTarget, amount: power, kind: 'unblocked' }); continue; }
    if (!blockers.length) {
      // 510.1c: blocked, its blockers gone: no damage. 702.19d: a trampler's goes to the player.
      if (trample) push({ source: a.iid, to: defenderTarget, amount: power, kind: 'trample' });
      continue;
    }
    const need = blockers.map((b) => lethal(b, src));
    // Preset: lethal to each blocker in the order declared, the rest past them with trample, else on the last blocker.
    const preset: number[] = [];
    let left = power;
    blockers.forEach((_, k) => {
      const give = k === blockers.length - 1 && !trample ? left : Math.min(left, need[k]);
      preset.push(give);
      left -= give;
    });
    const options: DamageTo[] = blockers.map((iid) => ({ iid }));
    if (trample) { options.push(defenderTarget); preset.push(left); }
    const choice: DamageChoice = { iid: a.iid, seat: src.controller, power, options, lethal: need, trample, preset };
    // A real choice: two or more blockers, or a trampler with damage beyond lethal.
    if (blockers.length > 1 || (trample && power > need[0])) plan.choices.push(choice);
    let asg: Assignment = options.map((to, i) => ({ to, amount: preset[i] }));
    const chosen = opts.assign?.[a.iid];
    if (chosen) {
      const p = check(choice, chosen, ctx.name(a.iid));
      if (p) plan.problems.push(p); else asg = chosen;
    }
    for (const x of asg) push({ source: a.iid, to: x.to, amount: x.amount, kind: 'iid' in x.to && blockers.includes(x.to.iid) ? 'blocked' : 'trample' });
  }
  for (const [b, attackers] of Object.entries(combat.blockers)) {
    const src = ctx.chars(b);
    if (!src || !dealsNow(b)) continue;
    const power = amountOf(src);
    const live = attackers.filter((x) => ctx.chars(x));
    if (power <= 0 || !live.length) continue; // 510.1d
    const options: DamageTo[] = live.map((iid) => ({ iid }));
    const preset = live.map((_, i) => (i === 0 ? power : 0));
    const choice: DamageChoice = { iid: b, seat: src.controller, power, options, lethal: [], trample: false, preset };
    if (live.length > 1) plan.choices.push(choice);
    let asg: Assignment = options.map((to, i) => ({ to, amount: preset[i] }));
    const chosen = opts.assign?.[b];
    if (chosen) {
      const p = check(choice, chosen, ctx.name(b));
      if (p) plan.problems.push(p); else asg = chosen;
    }
    for (const x of asg) push({ source: b, to: x.to, amount: x.amount, kind: 'blocker' });
  }
  return plan;
}

/**
 * A line of combat damage in words: "Cobra deals 3 to Bear", "Cobra: 2 tramples over to Ana",
 * "Unblocked: Kaalia deals 2 to you". `seatName` names a player as this reader sees them.
 */
export function damageWords(l: { source: string; to: DamageTo; amount: number; kind: DamageLine['kind'] }, name: (iid: string) => string, seatName: (seat: SeatId) => string, past = false): string {
  const to = 'seat' in l.to ? seatName(l.to.seat) : name(l.to.iid);
  const verb = past ? 'dealt' : 'deals';
  switch (l.kind) {
    case 'unblocked': return `Unblocked: ${name(l.source)} ${verb} ${l.amount} to ${to}`;
    case 'trample': return `${name(l.source)}: ${l.amount} ${past ? 'trampled' : 'tramples'} over to ${to}`;
    default: return `${name(l.source)} ${verb} ${l.amount} to ${to}`;
  }
}

/**
 * Combat damage for this step (510.2: all at once), from `damagePlan`. `assign` holds the
 * divisions the players chose (510.1c-d); without one the preset applies.
 */
export function combatDamage(
  view: EngineView, behaviourOf: BehaviourOf, opts: { chars?: CharsOf; assign?: Record<string, Assignment>; choose?: ReplaceCtx['choose'] } = {},
): CombatResult {
  const out = empty();
  const combat = view.overlay.combat;
  if (!combat) return out;
  const ctx = ctxOf(view, behaviourOf, opts.chars);
  const plan = damagePlan(view, behaviourOf, { chars: ctx.chars, assign: opts.assign });
  out.warnings.push(...plan.warnings);
  if (plan.problems.length) { out.problems.push(...plan.problems); return out; }
  const inCombat = [...combat.attackers.map((a) => a.iid), ...Object.keys(combat.blockers)];
  const replace: ReplaceCtx = { view, behaviourOf, notes: out.warnings, ...(opts.choose ? { choose: opts.choose } : {}) };
  for (const h of plan.lines) dealDamage(view, ctx.chars(h.source)!, h.to, h.amount, true, out, { chars: ctx.chars, replace });
  const dealt = [...new Set(plan.lines.map((h) => h.source))];
  const step = combat.damageSteps + 1;
  out.overlayEvents.push({
    type: 'combat',
    // 510.4: every creature with first or double strike had its step, whether or not it dealt damage
    // (0 power, its blocker gone), so the second step happens and they don't deal damage again (702.7c).
    combat: {
      ...combat, damageSteps: step,
      struckFirst: plan.firstStrike ? [...new Set([...dealt, ...inCombat.filter((iid) => strikesFirst(ctx.chars(iid)))])] : combat.struckFirst,
      // What was dealt, for every phone to read once it's done (names, in case a creature died of it).
      dealt: [...(combat.dealt ?? []), ...plan.lines.map((l) => ({ ...l, step, firstStrike: plan.firstStrike, sourceName: ctx.name(l.source), ...('iid' in l.to ? { toName: ctx.name(l.to.iid) } : {}) }))],
    },
  });
  return out;
}

/** Deal damage from `source` (combat or not): the events for life, loyalty, marked damage, counters, lifelink, commander damage. */
export function dealDamage(
  view: EngineView, source: Chars, to: { seat: SeatId } | { iid: string }, amount: number, combat: boolean,
  out: Pick<CombatResult, 'tableEvents' | 'overlayEvents' | 'gameEvents'>, ctx?: { chars: CharsOf; replace?: ReplaceCtx },
): void {
  // 615/616: prevention and "that much plus 2 / twice that much", ordered by the affected player.
  if (ctx?.replace) amount = modifyDamage(source, to, amount, combat, ctx.replace);
  if (amount <= 0) return;
  const { table } = view;
  const infect = has(source, 'infect'), wither = has(source, 'wither');
  if ('seat' in to) {
    if (infect) out.tableEvents.push({ type: 'poison', seat: to.seat, delta: amount }); // 702.90b
    else out.tableEvents.push({ type: 'life', seat: to.seat, delta: -amount });
    // 702.164c: combat damage to a player from a creature with toxic also gives that many poison counters.
    const toxic = combat ? toxicValue(table, source) : 0;
    if (toxic) out.tableEvents.push({ type: 'poison', seat: to.seat, delta: toxic });
    if (to.seat !== source.controller) out.overlayEvents.push({ type: 'hurt', seat: to.seat, by: source.controller });
    const card = table.cards[source.iid];
    if (combat && card?.commander) out.tableEvents.push({ type: 'commander_damage', seat: source.controller, to: to.seat, commander: commanderKey(card.owner, card.defId), delta: amount }); // 903.10a
    out.gameEvents.push({ kind: 'damage', source, combat, amount, toSeat: to.seat });
  } else {
    const target = ctx?.chars(to.iid) ?? null;
    const tl = (target?.typeLine ?? table.defs[table.cards[to.iid]?.defId]?.typeLine ?? '').toLowerCase();
    if (/\bplaneswalker\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: source.controller, iid: to.iid, kind: 'loyalty', delta: -amount }); // 120.3c
    if (/\b(creature|battle)\b/.test(tl)) {
      if (infect || wither) out.tableEvents.push({ type: 'counter', seat: source.controller, iid: to.iid, kind: '-1/-1', delta: amount }); // 120.3d
      else out.overlayEvents.push({ type: 'damage', iid: to.iid, amount, ...(has(source, 'deathtouch') ? { deathtouch: true } : {}) });
      if ((infect || wither) && has(source, 'deathtouch')) out.overlayEvents.push({ type: 'damage', iid: to.iid, amount: 0, deathtouch: true });
    }
    out.gameEvents.push({ kind: 'damage', source, combat, amount, ...(target ? { toObj: target } : {}) });
  }
  if (has(source, 'lifelink')) out.tableEvents.push({ type: 'life', seat: source.controller, delta: amount }); // 702.15b
}

/** The player who last hurt `seat`, for "Killed by". */
export function killedBy(view: EngineView, seat: SeatId): SeatId | null {
  return view.overlay.hurtBy?.[seat] ?? null;
}
