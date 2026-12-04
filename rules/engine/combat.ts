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
import type { SeatId, TableEvent } from '@/game/types';
import { commanderKey } from '../sba/commander';
import { GOLDFISH, type CombatState, type OverlayEvent } from '../state/overlay';
import type { GameEvent } from '../stack/triggers';
import { basicChars, type Chars, type CharsOf } from './characteristics';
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
    name: (iid) => view.table.defs[view.table.cards[iid]?.defId]?.name ?? 'that card',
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
    // 302.6: under its controller's control continuously since their most recent turn began.
    const sick = overlay.entered?.[a.iid]?.turn === table.turn || overlay.controlSince?.[a.iid] === table.turn;
    if (sick && !has(c, 'haste')) out.problems.push(`${n} came under your control this turn (summoning sickness, 302.6)`);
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
    const sick = (overlay.entered?.[iid]?.turn === table.turn || overlay.controlSince?.[iid] === table.turn) && !has(c, 'haste');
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

/**
 * Combat damage for this step. `assign` overrides the default assignment for
 * an attacker (or a blocker blocking several): the attacking player divides
 * damage as they choose (510.1c), with trample needing lethal damage on every
 * blocker before the rest goes on (702.19c).
 */
export function combatDamage(
  view: EngineView, behaviourOf: BehaviourOf, opts: { chars?: CharsOf; assign?: Record<string, Assignment>; choose?: ReplaceCtx['choose'] } = {},
): CombatResult {
  const out = empty();
  const combat = view.overlay.combat;
  if (!combat) return out;
  const ctx = ctxOf(view, behaviourOf, opts.chars);
  const firstStep = combat.damageSteps === 0 && hasFirstStrikeStep(view, behaviourOf, ctx.chars);
  const dealsNow = (iid: string) => {
    const c = ctx.chars(iid);
    if (!c) return false;
    if (firstStep) return strikesFirst(c);
    return !combat.struckFirst.includes(iid) || has(c, 'double strike');
  };
  const lethal = (target: string, source: Chars) => {
    const t = ctx.chars(target);
    if (!t || t.toughness === undefined) return 1;
    if (has(source, 'deathtouch')) return 1; // 702.2c
    return Math.max(0, t.toughness - (view.overlay.damage[target] ?? 0));
  };
  const amountOf = (c: Chars) => {
    const byToughness = staticsOn(ctx, c.iid, (s) => s.effect.kind === 'damage_by_toughness', out.warnings).length > 0;
    return Math.max(0, (byToughness ? c.toughness : c.power) ?? 0);
  };
  const hits: { source: Chars; to: { seat: SeatId } | { iid: string }; amount: number }[] = [];

  for (const a of combat.attackers) {
    const src = ctx.chars(a.iid);
    if (!src || !dealsNow(a.iid)) continue;
    const power = amountOf(src);
    if (power <= 0) continue;
    const defenderTarget = a.planeswalker && ctx.chars(a.planeswalker) ? { iid: a.planeswalker } : { seat: a.defender };
    const blockers = a.blockedBy.filter((b) => ctx.chars(b));
    if (opts.assign?.[a.iid]) {
      const asg = opts.assign[a.iid];
      const total = asg.reduce((t, x) => t + x.amount, 0);
      if (total !== power) { out.problems.push(`${ctx.name(a.iid)} must assign exactly ${power} damage`); continue; }
      const toPlayer = asg.filter((x) => 'seat' in x.to || ('iid' in x.to && x.to.iid === a.planeswalker)).reduce((t, x) => t + x.amount, 0);
      if (toPlayer > 0 && a.blocked) {
        if (!has(src, 'trample')) { out.problems.push(`${ctx.name(a.iid)} is blocked and has no trample`); continue; }
        const short = blockers.some((b) => asg.filter((x) => 'iid' in x.to && x.to.iid === b).reduce((t, x) => t + x.amount, 0) < lethal(b, src));
        if (short) { out.problems.push(`${ctx.name(a.iid)}: trample needs lethal damage on each blocker first (702.19c)`); continue; }
      }
      for (const x of asg) hits.push({ source: src, to: x.to, amount: x.amount });
      continue;
    }
    if (!a.blocked) { hits.push({ source: src, to: defenderTarget, amount: power }); continue; }
    if (!blockers.length) {
      // 510.1a/702.19e: blocked, but its blockers are gone: no damage, unless trample.
      if (has(src, 'trample')) hits.push({ source: src, to: defenderTarget, amount: power });
      continue;
    }
    // Default: lethal to each blocker in order, the rest to the player with trample, else to the last blocker.
    let left = power;
    blockers.forEach((b, k) => {
      const give = k === blockers.length - 1 && !has(src, 'trample') ? left : Math.min(left, lethal(b, src));
      if (give > 0) hits.push({ source: src, to: { iid: b }, amount: give });
      left -= give;
    });
    if (left > 0) hits.push({ source: src, to: has(src, 'trample') ? defenderTarget : { iid: blockers[blockers.length - 1] }, amount: left });
  }
  for (const [b, attackers] of Object.entries(combat.blockers)) {
    const src = ctx.chars(b);
    if (!src || !dealsNow(b)) continue;
    const power = amountOf(src);
    const live = attackers.filter((x) => ctx.chars(x));
    if (power <= 0 || !live.length) continue;
    if (opts.assign?.[b]) { for (const x of opts.assign[b]) hits.push({ source: src, to: x.to, amount: x.amount }); continue; }
    hits.push({ source: src, to: { iid: live[0] }, amount: power });
    if (live.length > 1) out.warnings.push(`${ctx.name(b)} blocks several: all its damage went to ${ctx.name(live[0])}; change it if you divided it`);
  }
  if (out.problems.length) return out;

  const inCombat = [...combat.attackers.map((a) => a.iid), ...Object.keys(combat.blockers)];
  // 510.2: all of it at once.
  const replace: ReplaceCtx = { view, behaviourOf, notes: out.warnings, ...(opts.choose ? { choose: opts.choose } : {}) };
  for (const h of hits) dealDamage(view, h.source, h.to, h.amount, true, out, { chars: ctx.chars, replace });
  const dealt = [...new Set(hits.map((h) => h.source.iid))];
  out.overlayEvents.push({
    type: 'combat',
    // 510.4: every creature with first or double strike had its step, whether or not it dealt damage
    // (0 power, its blocker gone), so the second step happens and they don't deal damage again (702.7c).
    combat: { ...combat, damageSteps: combat.damageSteps + 1, struckFirst: firstStep ? [...new Set([...dealt, ...inCombat.filter((iid) => strikesFirst(ctx.chars(iid)))])] : combat.struckFirst },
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
