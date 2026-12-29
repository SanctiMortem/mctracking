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
 * Restrictions (508.1c, 509.1b) are judged creature by creature; requirements (goad, "attacks
 * each combat if able", "must be blocked if able": 508.1d, 509.1c) over the whole declaration,
 * which must obey as many as it can without breaking a restriction. Costs to attack (508.1h)
 * come back per option for the table driver to ask. Protection is in rules/engine/protection.ts.
 *
 * Not modelled yet (they come back as `warnings` so players can check): banding, costs to
 * block, "can't attack the same player twice".
 */
import { attackedSeat, isBattle } from './battles';
import { toxicValue } from './keywordAbilities';
import { publicName } from '@/game/faceDown';
import { objInfo } from './objects';
import { controlledBy } from './payment';
import type { SeatId, TableEvent } from '@/game/types';
import { commanderKey } from '../sba/commander';
import { GOLDFISH, type CombatState, type OverlayEvent } from '../state/overlay';
import { memoryFor, type GameEvent } from '../stack/triggers';
import { basicChars, summoningSick, type Chars, type CharsOf } from './characteristics';
import type { BehaviourOf, EngineView } from './run';
import { liveStatics, covers, type ActiveStatic } from './statics';
import { evalAmount } from './conditions';
import type { Amount } from '../behaviour/types';
import { modifyDamage, numberedShields, type ReplaceCtx } from './replace';
import { shieldEvents } from './shields';
import { shieldCounters } from './shieldCounters';
import { damageLifeFloor, lifeOffWithFloor } from './restrictions';
import { askKey, type Ask } from '../stack/ask';
import { specWords } from '../stack/words';
import { excessDamage, lifelinkGain } from './excess';
import { permanentQualities, qualityHit, qualityWords, sourceOf } from './protection';

export interface AttackDecl { iid: string; defender: SeatId; planeswalker?: string; /** Its cost to attack was paid or settled by the table driver (508.1h). */ paid?: boolean; /** Its controller exerts it as it attacks (701.43d, 508.1g). */ exert?: boolean }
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
  behaviourOf: BehaviourOf;
  chars: CharsOf;
  statics: ActiveStatic[];
  name: (iid: string) => string;
}

function ctxOf(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): Ctx {
  return {
    view, behaviourOf,
    chars: chars ?? basicChars(view, behaviourOf),
    statics: liveStatics(view, behaviourOf),
    name: (iid) => publicName(view.table, iid, 'that card'),
  };
}

/**
 * How much combat damage a creature assigns (510.1a): its power, or its toughness under "assigns
 * combat damage equal to its toughness rather than its power" (Arcades, Doran, High Alert…), or
 * none under "assigns no combat damage". The damage step uses this; so does the computer's combat
 * maths (combatDamageOf), so the two never disagree.
 */
function damageAmount(ctx: Ctx, c: Chars, warn: string[]): number {
  if (staticsOn(ctx, c.iid, (s) => s.effect.kind === 'cant' && s.effect.action === 'assign_combat_damage', warn).length > 0) return 0;
  const byToughness = staticsOn(ctx, c.iid, (s) => s.effect.kind === 'damage_by_toughness', warn).length > 0;
  return Math.max(0, (byToughness ? c.toughness : c.power) ?? 0);
}

/** The combat damage each creature would assign right now (damageAmount), for whoever plans combat. */
export function combatDamageOf(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): (iid: string) => number {
  const ctx = ctxOf(view, behaviourOf, chars);
  const memo = new Map<string, number>();
  return (iid) => {
    let n = memo.get(iid);
    if (n === undefined) {
      const c = ctx.chars(iid);
      n = c ? damageAmount(ctx, c, []) : 0;
      memo.set(iid, n);
    }
    return n;
  };
}

/**
 * Numbers a static's filter compares with, worked out from the table now (509.1b: a restriction is checked
 * as blockers are declared, with current characteristics): "creatures with power less than this one's".
 */
const amountFor = (ctx: Ctx, s: ActiveStatic, that?: string) => (a: Amount) =>
  evalAmount(a, { ...(that ? { context: { iid: that } } : {}), table: ctx.view.table, overlay: ctx.view.overlay, controller: s.controller, sourceIid: s.sourceIid, memory: ctx.view.overlay.memory, infoOf: ctx.chars });
/** covers() with the numbers worked out (amountFor); `that`: the creature the restriction is about ("with greater power" than it). */
const coversNow = (ctx: Ctx, spec: Parameters<typeof covers>[0], obj: Chars, s: ActiveStatic, that?: string) => covers(spec, obj, s, amountFor(ctx, s, that));

/** Statics of `kind` that apply to `iid` (and are certain), plus uncertain ones as warnings. */
function staticsOn(ctx: Ctx, iid: string, test: (s: ActiveStatic) => boolean, warn: string[]): ActiveStatic[] {
  const me = ctx.chars(iid);
  if (!me) return [];
  return ctx.statics.filter((s) => {
    if (!test(s)) return false;
    const what = 'what' in s.effect ? (s.effect as { what?: never }).what : undefined;
    const m = coversNow(ctx, what, me, s);
    if (m === null || !s.certain) { warn.push(`${s.sourceName ?? ctx.name(s.sourceIid)}: check whether it affects ${ctx.name(iid)}`); return false; }
    return m;
  });
}

/** Banding isn't modelled (702.22): said when a creature with it attacks or blocks. */
const BANDING = (n: string) => `${n} has banding, which the engine doesn't run (702.22) — handle the band by hand: which creatures attack as a band with it, that a band is blocked as one, and that its controller chooses how the creatures fighting it deal their combat damage`;
/** "… unless its controller pays {1}": the cost in words. */
const costWords = (u: { costs: { kind: string; mana?: string }[] }) => (u.costs.length && u.costs.every((x) => x.kind === 'mana') ? u.costs.map((x) => x.mana ?? '').join('') : 'a cost');

// ─── Attackers (508) ──────────────────────────────────────────────────────────

/** A cost to attack (508.1h): "creatures can't attack you unless their controller pays {2} for each". */
export interface AttackTax { source: string; mana: string | null; words: string }
/** Whom or what a creature could attack: a player, or a planeswalker that player controls. */
export interface AttackOption { defender: SeatId; planeswalker?: string; taxes: AttackTax[] }
/** A creature that could attack now, where, and the requirements on it ("goaded", "attacks each combat if able"). */
export interface AttackChoice { iid: string; options: AttackOption[]; must: string[]; /** Options that obey fewer requirements than a free one does (508.1d): not to be offered. */ worse?: AttackOption[] }

/** The players the active player could attack (the goldfish at a solo table). */
function defendersOf(view: EngineView): SeatId[] {
  const { table } = view;
  return table.players.length === 1 ? [GOLDFISH] : table.players.filter((p) => p.seat !== table.activeSeat && !p.lost).map((p) => p.seat);
}

/** "During your turn" / "during combat" parts of a restriction, from its source's controller's side. */
const inForce = (during: string | undefined, s: ActiveStatic, view: EngineView) =>
  !during || during === 'combat' || (during === 'your_turn') === (view.table.activeSeat === s.controller);

const seatName = (view: EngineView, seat: SeatId) => (seat === GOLDFISH ? 'the goldfish' : view.table.players[seat]?.name ?? `Seat ${seat + 1}`);

/** "can't attack alone" / "can only attack alone" (and the same for blocks): restrictions on the whole declaration. */
function aloneRule(ctx: Ctx, iid: string, action: 'attack' | 'block', warn: string[]): { alone?: ActiveStatic; unlessAlone?: ActiveStatic } {
  const all = staticsOn(ctx, iid, (s) => s.effect.kind === 'cant' && s.effect.action === action && (s.effect.detail === 'alone' || s.effect.detail === 'unless_alone'), warn);
  return {
    alone: all.find((s) => s.effect.kind === 'cant' && s.effect.detail === 'alone'),
    unlessAlone: all.find((s) => s.effect.kind === 'cant' && s.effect.detail === 'unless_alone'),
  };
}

/**
 * One creature attacking one player or planeswalker, on its own: the restrictions it breaks
 * (508.1c), in words, and what attacking there costs (508.1h). Requirements are not judged here.
 */
function attackCheck(ctx: Ctx, a: AttackDecl, warn: string[]): { problems: string[]; taxes: AttackTax[] } {
  const { view } = ctx;
  const { table } = view;
  const seat = table.activeSeat;
  const problems: string[] = [];
  const taxes: AttackTax[] = [];
  const c = ctx.chars(a.iid);
  const n = ctx.name(a.iid);
  // Control is what matters, not whose list it is in (a table saved before 2026-12-29 kept a stolen creature in its owner's).
  if (!c || !table.players.some((p) => p.zones.battlefield.includes(a.iid)) || c.controller !== seat) return { problems: [`${n} isn't a creature you control on the battlefield`], taxes };
  if (!isCreature(c)) return { problems: [`${n} isn't a creature`], taxes };
  // Never silently zero: a creature whose power the card data doesn't give (a back face on an older table, a "*" nobody set).
  if (c.power === undefined) warn.push(`${n}: the engine doesn't know its power and toughness — set them by hand (the card's menu) or it deals no combat damage`);
  if (c.tapped) problems.push(`${n} is tapped`); // 508.1a
  // 302.6: under its controller's control continuously since their most recent turn began (haste aside).
  if (summoningSick(view, ctx.chars, a.iid)) problems.push(`${n} has summoning sickness: it hasn't been yours since your turn began (302.6)`);
  // "Can attack as though it didn't have defender"; "… players who attacked you during their last turn": only
  // such a player (not a planeswalker), from the memory of each player's most recent turn.
  const attackedLast = memoryFor(view.overlay.memory, table.turn).attackedLast ?? {};
  const despite = staticsOn(ctx, a.iid, (s) => s.effect.kind === 'attack_despite_defender', warn)
    .some((s) => s.effect.kind === 'attack_despite_defender' && (!s.effect.whom || (!a.planeswalker && (attackedLast[String(a.defender)] ?? []).includes(s.controller))));
  if (has(c, 'defender') && !despite) problems.push(`${n} has defender`);
  // "Only land creatures can attack during that combat phase": a restriction of this one phase (508.1c).
  const only = view.overlay.combatOnly;
  if (only) {
    const m = covers(only.what, c, { sourceIid: '', controller: only.by });
    const why = `${n} can't attack in this combat phase: only ${specWords({ ...only.what, quantifier: 'each' }, true)} can (${only.source ?? '508.1c'})`;
    if (m === false) problems.push(why);
    else if (m === null) warn.push(`check whether ${why}`);
  }
  const tax = (s: ActiveStatic, whom: string) => {
    if (s.effect.kind !== 'cant' || !s.effect.unless) return;
    const costs = s.effect.unless.costs;
    // "pays {X} for each of those creatures, where X is the number of …": counted as the attack is declared, and that
    // is the cost (508.1g: the total is locked in once determined). Nothing to pay when X is 0.
    const only = costs.length === 1 ? costs[0] : null;
    const x = only?.kind === 'mana_amount' ? evalAmount(only.amount, { table, overlay: view.overlay, controller: s.controller, sourceIid: s.sourceIid, memory: view.overlay.memory, infoOf: ctx.chars }) : undefined;
    if (x === 0) return;
    const mana = x != null ? `{${x}}` : costs.length && costs.every((x) => x.kind === 'mana') ? costs.map((x) => (x.kind === 'mana' ? x.mana : '')).join('') : null;
    taxes.push({ source: s.sourceIid, mana, words: `${s.sourceName ?? ctx.name(s.sourceIid)}: ${n} can't attack${whom} unless its controller pays ${mana ?? 'a cost'}` });
  };
  for (const s of staticsOn(ctx, a.iid, (s) => s.effect.kind === 'cant' && ['attack', 'attack_you', 'attack_owner', 'attack_same_player_again'].includes(s.effect.action), warn)) {
    if (s.effect.kind !== 'cant' || !inForce(s.effect.during, s, view)) continue;
    const e = s.effect;
    if (e.limit !== undefined) continue; // "no more than one creature can attack you": judged over the whole declaration
    if (e.action === 'attack') {
      if (e.detail === 'alone' || e.detail === 'unless_alone') continue; // judged over the whole declaration
      if (e.unless) tax(s, '');
      else problems.push(`${n} can't attack (${s.sourceName ?? ctx.name(s.sourceIid)})`);
    } else if (e.action === 'attack_you') {
      if (a.defender !== s.controller) continue;
      // 506.2, 508.1c: a planeswalker is attacked in its own right: "can't attack you" covers it only when the card adds "or planeswalkers you control".
      if (a.planeswalker && !e.planeswalkers) continue;
      // (A battle is attacked through the same field; "planeswalkers you control" doesn't name it, 506.2.)
      if (a.planeswalker && /\bBattle\b/.test((objInfo(table, a.planeswalker)?.typeLine ?? '').split(' — ')[0])) continue;
      const whom = `${seatName(view, s.controller)}${e.planeswalkers ? ' or their planeswalkers' : ''}`;
      if (e.unless) tax(s, ` ${whom}`);
      else problems.push(`${n} can't attack ${whom} (${s.sourceName ?? ctx.name(s.sourceIid)})`);
    } else if (e.action === 'attack_owner') {
      if (a.defender === table.cards[a.iid]?.owner) problems.push(`${n} can't attack its owner (${s.sourceName ?? ctx.name(s.sourceIid)})`);
    } // ('attack_same_player_again' is judged with the turn's memory: attackProblems, rules/engine/restrictions.ts.)
  }
  // A solo table attacks the goldfish (a dummy opponent beside the table).
  const fish = a.defender === GOLDFISH && table.players.length === 1;
  const def = fish ? { name: 'the goldfish', lost: undefined } : table.players[a.defender];
  if (!def || def.lost || a.defender === seat) problems.push(`${n} must attack an opponent still in the game`);
  if (a.planeswalker) {
    const pw = ctx.chars(a.planeswalker);
    if (!pw || !/planeswalker|battle/i.test(pw.typeLine) || attackedSeat(table, pw.iid!, pw.typeLine) !== a.defender) problems.push(`${n}: that planeswalker isn't ${def?.name}'s`);
    // "As long as it's attached to a creature, it can't be attacked" (508.1c). One already being attacked still is.
    const shut = staticsOn(ctx, a.planeswalker, (s) => s.effect.kind === 'cant' && s.effect.action === 'be_attacked', warn).find((s) => s.effect.kind === 'cant' && inForce(s.effect.during, s, view));
    if (shut) problems.push(`${ctx.name(a.planeswalker)} can't be attacked (${shut.sourceIid === a.planeswalker ? '508.1c' : ctx.name(shut.sourceIid)})`);
  }
  return { problems, taxes };
}

/** Everything the active player's creatures could attack: each opponent and each planeswalker they control (508.1b). */
function attackTargets(ctx: Ctx): { defender: SeatId; planeswalker?: string }[] {
  const seats = defendersOf(ctx.view);
  const out: { defender: SeatId; planeswalker?: string }[] = seats.map((defender) => ({ defender }));
  for (const iid of ctx.view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = ctx.chars(iid);
    if (!c || !(/\bplaneswalker\b/i.test(c.typeLine) || isBattle(c.typeLine))) continue;
    // 310.9b: a battle can be attacked by everyone its protector is an opponent of, its own controller included.
    const defender = attackedSeat(ctx.view.table, iid, c.typeLine);
    if (defender !== undefined && seats.includes(defender)) out.push({ defender, planeswalker: iid });
  }
  return out;
}

interface AttackRequirement { words: string; ok: (o: { defender: SeatId; planeswalker?: string }) => boolean }

/**
 * What a creature is required to do when attackers are declared (508.1d): goad (701.15b: attack,
 * and a player other than the goaders), "attacks each combat if able", "attacks you each combat".
 */
function attackRequirements(ctx: Ctx, iid: string, warn: string[]): AttackRequirement[] {
  const { table } = ctx.view;
  const n = ctx.name(iid);
  const out: AttackRequirement[] = [];
  // 701.15: goaded by an effect (the table remembers by whom) or for as long as a static ability says so
  // ("enchanted creature is goaded": by that Aura's controller).
  const goaders = [...new Set([...(table.cards[iid]?.goadedBy ?? []), ...staticsOn(ctx, iid, (s) => s.effect.kind === 'goaded', warn).map((s) => s.controller)])].filter((g) => table.players[g] && !table.players[g].lost);
  // 800.4m: goaded by a player who has left: the goad lasts until their next turn would have begun, so it still must
  // attack; only "a player other than the goader" has nobody left to exclude.
  if (goaders.length || table.cards[iid]?.goadedBy?.length) out.push({ words: `${n} is goaded: it must attack if able (701.15b)`, ok: () => true });
  if (goaders.length) {
    out.push({
      words: `${n} is goaded: it must attack a player other than ${goaders.map((g) => table.players[g].name).join(' or ')} if able (701.15b)`,
      ok: (o) => !o.planeswalker && !goaders.includes(o.defender),
    });
  }
  for (const s of staticsOn(ctx, iid, (s) => s.effect.kind === 'must' && s.effect.action === 'attack', warn)) {
    if (s.effect.kind !== 'must') continue;
    const src = s.sourceIid === iid && !s.sourceName ? '508.1d' : s.sourceName ?? ctx.name(s.sourceIid);
    const whom = s.effect.whom;
    // ("Attacks the other chosen player each combat if able" asks for that attack only: unable to, it needn't attack anybody.)
    if (typeof whom !== 'object') out.push({ words: `${n} attacks ${s.thisCombat ? 'this' : 'each'} combat if able (${src})`, ok: () => true });
    if (whom === 'you') out.push({ words: `${n} must attack ${seatName(ctx.view, s.controller)} if able (${src})`, ok: (o) => !o.planeswalker && o.defender === s.controller });
    if (whom === 'opponent') out.push({ words: `${n} must attack an opponent of ${seatName(ctx.view, s.controller)} if able (${src})`, ok: (o) => !o.planeswalker && o.defender !== s.controller });
    // The player an effect chose ("attacks the other chosen player each combat if able").
    if (typeof whom === 'object') out.push({ words: `${n} must attack ${seatName(ctx.view, whom.seat)} if able (${src})`, ok: (o) => !o.planeswalker && o.defender === whom.seat });
    // "Attacks an opponent with the most life among your opponents if able": any of them when tied (the attacker chooses).
    if (whom === 'opponent_most_life') {
      const opps = table.players.filter((p) => p.seat !== s.controller && !p.lost);
      const most = Math.max(...opps.map((p) => p.life));
      const top = opps.filter((p) => p.life === most).map((p) => p.seat);
      out.push({ words: `${n} must attack ${top.length > 1 ? `one of ${top.map((x) => seatName(ctx.view, x)).join(', ')} (most life among ${seatName(ctx.view, s.controller)}'s opponents)` : `${seatName(ctx.view, top[0])} (most life among ${seatName(ctx.view, s.controller)}'s opponents)`} if able (${src})`, ok: (o) => !o.planeswalker && top.includes(o.defender) });
    }
  }
  return out;
}

/** The legal places a creature could attack, each with its costs. */
function optionsOf(ctx: Ctx, iid: string, targets: { defender: SeatId; planeswalker?: string }[], warn: string[]): AttackOption[] {
  const out: AttackOption[] = [];
  for (const t of targets) {
    const r = attackCheck(ctx, { iid, ...t }, warn);
    if (!r.problems.length) out.push({ ...t, taxes: r.taxes });
  }
  return out;
}

/**
 * The most of a creature's requirements one attack can obey without breaking a restriction, and
 * where (508.1d). Attacks that cost something don't count: nobody is required to pay (508.1d).
 */
function bestAttack(reqs: AttackRequirement[], options: AttackOption[]): { score: number; option: AttackOption | null } {
  let best: { score: number; option: AttackOption | null } = { score: 0, option: null };
  for (const o of options) {
    if (o.taxes.length) continue;
    const score = reqs.filter((r) => r.ok(o)).length;
    if (score > best.score) best = { score, option: o };
  }
  return best;
}

/**
 * The creatures the active player could attack with (restrictions only, each tested against every
 * player and planeswalker it could attack), and those that must attack if able.
 */
export function attackChoices(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): AttackChoice[] {
  const ctx = ctxOf(view, behaviourOf, chars);
  const warn: string[] = [];
  const targets = attackTargets(ctx);
  const out: AttackChoice[] = [];
  for (const iid of view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = ctx.chars(iid);
    if (!c || c.controller !== view.table.activeSeat || !isCreature(c)) continue;
    const options = optionsOf(ctx, iid, targets, warn);
    if (!options.length) continue;
    const reqs = attackRequirements(ctx, iid, warn);
    const rule = aloneRule(ctx, iid, 'attack', warn);
    const best = reqs.length && !rule.alone && !rule.unlessAlone ? bestAttack(reqs, options) : { score: 0, option: null };
    const obeys = (o: AttackOption) => reqs.filter((r) => r.ok(o)).length;
    // 508.1d: where a free attack obeys more requirements than another (a goaded creature and its goader), the
    // lesser one is never legal for this creature: the question leaves it out and says why.
    const worse = best.option ? options.filter((o) => obeys(o) < best.score) : [];
    const narrow = best.option ? reqs.filter((r) => r.ok(best.option!) && worse.some((o) => !r.ok(o))) : [];
    const must = best.score > 0 ? [(narrow[narrow.length - 1] ?? reqs[0]).words] : [];
    out.push({ iid, options, must, ...(worse.length ? { worse } : {}) });
  }
  return out;
}

/** The untapped creatures of the active player that can attack nobody at all, each with why ("Wall has defender"): shown greyed out in the question. */
export function attackersLeftOut(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): Map<string, string> {
  const ctx = ctxOf(view, behaviourOf, chars);
  const targets = attackTargets(ctx);
  const out = new Map<string, string>();
  if (!targets.length) return out;
  for (const iid of view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = ctx.chars(iid);
    if (!c || c.controller !== view.table.activeSeat || c.tapped || !isCreature(c)) continue;
    const why = targets.map((t) => attackCheck(ctx, { iid, ...t }, []).problems);
    if (why.every((p) => p.length)) out.set(iid, why[0][0]);
  }
  return out;
}

/** Why this creature can't attack this player or planeswalker, or null (508.1c). */
export function attackWhyNot(view: EngineView, behaviourOf: BehaviourOf, a: AttackDecl, chars?: CharsOf): string | null {
  return attackCheck(ctxOf(view, behaviourOf, chars), a, []).problems[0] ?? null;
}

/**
 * A requirement on a creature in combat, for its card on the board (508.1d, 509.1c): "attacks each
 * combat if able" (and whom), goaded by a static ability, "blocks each combat if able", "must be
 * blocked if able", "all creatures able to block it do so". Goad by an effect is on the card already
 * (`goadedBy`). `source`: the card or effect that says so (its own name when it is printed on it).
 */
export interface CombatDuty {
  kind: 'attack' | 'goaded' | 'block' | 'be_blocked' | 'be_blocked_all';
  /** For 'attack': whom it must attack, from the rule's controller's side. */
  whom?: 'you' | 'opponent' | 'opponent_most_life' | { seat: SeatId };
  /** The rule's controller (whose "you" it is). */
  controller: SeatId;
  source: string;
  sourceIid?: string;
}

/** Every creature on the battlefield bound by a combat requirement, with each requirement. Empty (and cheap) when nothing says so. */
export function combatDuties(view: EngineView, behaviourOf: BehaviourOf, chars?: CharsOf): Map<string, CombatDuty[]> {
  const out = new Map<string, CombatDuty[]>();
  const statics = liveStatics(view, behaviourOf);
  if (!statics.some((s) => s.effect.kind === 'must' || s.effect.kind === 'goaded')) return out;
  const ctx: Ctx = { view, behaviourOf, chars: chars ?? basicChars(view, behaviourOf), statics, name: (iid) => publicName(view.table, iid, 'that card') };
  const warn: string[] = [];
  const srcOf = (s: ActiveStatic) => ({ source: s.sourceName ?? ctx.name(s.sourceIid), ...(s.sourceIid ? { sourceIid: s.sourceIid } : {}) });
  for (const iid of view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = ctx.chars(iid);
    if (!c || !isCreature(c)) continue;
    const list: CombatDuty[] = [];
    if (!view.table.cards[iid]?.goadedBy?.length) {
      const g = staticsOn(ctx, iid, (s) => s.effect.kind === 'goaded', warn)[0];
      if (g) list.push({ kind: 'goaded', controller: g.controller, ...srcOf(g) });
    }
    for (const s of staticsOn(ctx, iid, (s) => s.effect.kind === 'must', warn)) {
      if (s.effect.kind !== 'must') continue;
      const kind = s.effect.action === 'attack' ? 'attack' : s.effect.action === 'block' ? 'block' : s.effect.all ? 'be_blocked_all' : 'be_blocked';
      list.push({ kind, controller: s.controller, ...(s.effect.action === 'attack' && s.effect.whom ? { whom: s.effect.whom } : {}), ...srcOf(s) });
    }
    if (list.length) out.set(iid, list);
  }
  return out;
}

/**
 * The blockers of `defender` a requirement binds (509.1c), each with the words: "blocks each combat if
 * able", "Squire must block Siren if able"; and the attackers that must be blocked by someone. For the
 * block question to mark them before the player answers.
 */
export function blockDuties(view: EngineView, behaviourOf: BehaviourOf, defender: SeatId, chars?: CharsOf): { blockers: Record<string, string[]>; attackers: string[] } {
  const combat = view.overlay.combat;
  const out = { blockers: {} as Record<string, string[]>, attackers: [] as string[] };
  if (!combat) return out;
  const ctx = ctxOf(view, behaviourOf, chars);
  if (!ctx.statics.some((s) => s.effect.kind === 'must' && s.effect.action !== 'attack')) return out;
  const warn: string[] = [];
  const able = ableBlockers(ctx, combat, [defender], warn);
  for (const [b, ats] of able) {
    for (const s of staticsOn(ctx, b, (s) => s.effect.kind === 'must' && s.effect.action === 'block', warn)) (out.blockers[b] ??= []).push(`${ctx.name(b)} blocks each combat if able (${s.sourceIid === b && !s.sourceName ? '509.1c' : (s.sourceName ?? ctx.name(s.sourceIid))})`);
    for (const a of combat.attackers) {
      if (!ats.includes(a.iid)) continue;
      for (const s of staticsOn(ctx, a.iid, (s) => s.effect.kind === 'must' && s.effect.action === 'be_blocked', warn)) {
        if (s.effect.kind !== 'must') continue;
        const src = s.sourceIid === a.iid && !s.sourceName ? '509.1c' : (s.sourceName ?? ctx.name(s.sourceIid));
        if (s.effect.all) (out.blockers[b] ??= []).push(`${ctx.name(b)} must block ${ctx.name(a.iid)} if able (${src})`);
        else if (!out.attackers.includes(`${ctx.name(a.iid)} must be blocked if able (${src})`)) out.attackers.push(`${ctx.name(a.iid)} must be blocked if able (${src})`);
      }
    }
  }
  return out;
}

/** The attacker a requirement says this blocker must block ("all creatures able to block it do so"), or null. */
export function mustBlockAttacker(view: EngineView, behaviourOf: BehaviourOf, blocker: string, chars?: CharsOf): string | null {
  const combat = view.overlay.combat;
  if (!combat) return null;
  const ctx = ctxOf(view, behaviourOf, chars);
  for (const a of combat.attackers) {
    if (pairProblem(ctx, combat, blocker, a.iid, [])) continue;
    if (staticsOn(ctx, a.iid, (s) => s.effect.kind === 'must' && s.effect.action === 'be_blocked' && !!s.effect.all, []).length) return a.iid;
  }
  return null;
}

/** Requirements the declaration fails although it could obey them (508.1d): the words, and the attack that obeys them. */
function unmetAttackRequirements(ctx: Ctx, decl: AttackDecl[], warn: string[]): { iid: string; words: string[]; option: AttackOption }[] {
  const { table } = ctx.view;
  const out: { iid: string; words: string[]; option: AttackOption }[] = [];
  // Nobody goaded and nothing says "attacks each combat if able": nothing to judge (the usual case, kept cheap).
  const field = table.players.flatMap((p) => p.zones.battlefield);
  if (!field.some((iid) => table.cards[iid]?.goadedBy?.length) && !ctx.statics.some((s) => s.effect.kind === 'goaded' || (s.effect.kind === 'must' && s.effect.action === 'attack'))) return out;
  const targets = attackTargets(ctx);
  for (const iid of table.players.flatMap((p) => p.zones.battlefield)) {
    const c = ctx.chars(iid);
    if (!c || c.controller !== table.activeSeat || !isCreature(c)) continue;
    const reqs = attackRequirements(ctx, iid, warn);
    if (!reqs.length) continue;
    const rule = aloneRule(ctx, iid, 'attack', warn);
    if (rule.alone || rule.unlessAlone) { warn.push(`${ctx.name(iid)} must attack if able, and has a rule about attacking alone: check it`); continue; }
    const best = bestAttack(reqs, optionsOf(ctx, iid, targets, warn));
    if (!best.option) continue;
    const a = decl.find((x) => x.iid === iid);
    const score = a ? reqs.filter((r) => r.ok(a)).length : 0;
    if (score >= best.score) continue;
    const failing = a ? reqs.filter((r) => !r.ok(a) && r.ok(best.option!)).map((r) => r.words) : [reqs[0].words];
    out.push({ iid, words: failing, option: best.option });
  }
  return out;
}

/** How many attack requirements a declaration obeys (508.1d counts them over the whole declaration). */
function attackRequirementsObeyed(ctx: Ctx, decl: { iid: string; defender: SeatId; planeswalker?: string }[]): number {
  return decl.reduce((n, a) => n + attackRequirements(ctx, a.iid, []).filter((r) => r.ok(a)).length, 0);
}

/**
 * "No more than N creatures can attack you each combat", or (seat null) "… can attack each combat"
 * (a restriction on the whole declaration, 508.1c).
 */
function attackCaps(ctx: Ctx): { seat: SeatId | null; limit: number; source: string }[] {
  return ctx.statics.flatMap((s) => (s.effect.kind === 'cant' && (s.effect.action === 'attack_you' || s.effect.action === 'attack') && s.effect.limit !== undefined && s.certain && inForce(s.effect.during, s, ctx.view)
    ? [{ seat: s.effect.action === 'attack' ? null : s.controller, limit: s.effect.limit, source: s.sourceName ?? (s.sourceIid ? ctx.name(s.sourceIid) : 'an effect') }] : []));
}
const underCap = (c: { seat: SeatId | null }, a: { defender: SeatId; planeswalker?: string }) => c.seat === null || (a.defender === c.seat && !a.planeswalker);
function attackCapProblems(ctx: Ctx, decl: { iid: string; defender: SeatId; planeswalker?: string }[]): string[] {
  return attackCaps(ctx).flatMap((c) => (decl.filter((a) => underCap(c, a)).length > c.limit
    ? [`No more than ${c.limit} creature${c.limit === 1 ? '' : 's'} can attack${c.seat === null ? '' : ` ${seatName(ctx.view, c.seat)}`} this combat (${c.source})`] : []));
}
/** The most creatures that can attack at all this combat ("no more than one creature can attack each combat", 508.1c): Infinity when nothing says. */
export function attackersAllowed(view: EngineView, behaviourOf: BehaviourOf): number {
  return Math.min(Infinity, ...attackCaps(ctxOf(view, behaviourOf)).filter((c) => c.seat === null).map((c) => c.limit));
}
/** … and the most creatures this player can block with. */
export function blockersAllowed(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): number {
  return Math.min(Infinity, ...blockCaps(ctxOf(view, behaviourOf), seat).map((c) => c.limit));
}
/** "Can't block with more than N creatures" for the players it names. */
function blockCaps(ctx: Ctx, defender: SeatId): { limit: number; source: string; whole: boolean }[] {
  return ctx.statics.flatMap((s) => (s.effect.kind === 'cant' && s.effect.action === 'block' && s.effect.limit !== undefined && s.certain && inForce(s.effect.during, s, ctx.view)
    && (s.effect.who === undefined || s.effect.who === 'each_player' || (s.effect.who === 'you' ? s.controller === defender : (s.effect.who === 'each_opponent' || s.effect.who === 'each_other_player') && s.controller !== defender))
    ? [{ limit: s.effect.limit, source: s.sourceName ?? (s.sourceIid ? ctx.name(s.sourceIid) : 'an effect'), whole: s.effect.who === undefined || s.effect.who === 'each_player' }] : []));
}
function blockCapProblems(ctx: Ctx, blockers: string[]): string[] {
  const bySeat = new Map<SeatId, number>();
  for (const b of blockers) { const c = ctx.chars(b); if (c) bySeat.set(c.controller, (bySeat.get(c.controller) ?? 0) + 1); }
  // ("No more than one creature can block each combat": counted over every defending player together.)
  return [...bySeat].flatMap(([seat, n]) => blockCaps(ctx, seat).flatMap((c) => ((c.whole ? blockers.length : n) > c.limit ? [`${seatName(ctx.view, seat)} can't block with more than ${c.limit} creature${c.limit === 1 ? '' : 's'} this combat (${c.source})`] : [])));
}

export function declareAttackers(view: EngineView, behaviourOf: BehaviourOf, decl: AttackDecl[], chars?: CharsOf): CombatResult {
  const ctx = ctxOf(view, behaviourOf, chars);
  const out = empty();
  const { table } = view;
  const seat = table.activeSeat;
  const seen = new Set<string>();
  for (const a of decl) {
    const n = ctx.name(a.iid);
    if (seen.has(a.iid)) { out.problems.push(`${n} is declared twice`); continue; }
    seen.add(a.iid);
    const r = attackCheck(ctx, a, out.warnings);
    out.problems.push(...r.problems);
    // 508.1h-i: a cost to attack is paid as attackers are declared; the table driver asks for it.
    if (!a.paid) for (const t of r.taxes) out.warnings.push(`${t.words}: pay it by hand`);
    const rule = aloneRule(ctx, a.iid, 'attack', out.warnings);
    if (has(ctx.chars(a.iid), 'banding')) out.warnings.push(BANDING(n));
    if (rule.alone && decl.length === 1) out.problems.push(`${n} can't attack alone (${ctx.name(rule.alone.sourceIid)})`);
    if (rule.unlessAlone && decl.length > 1) out.problems.push(`${n} can only attack alone (${ctx.name(rule.unlessAlone.sourceIid)})`);
  }
  out.problems.push(...attackCapProblems(ctx, decl));
  // 508.1d: the declaration obeys as many requirements as it can without breaking a restriction.
  if (!out.problems.length) for (const u of unmetAttackRequirements(ctx, decl, out.warnings)) {
    const withIt = [...decl.filter((a) => a.iid !== u.iid), { iid: u.iid, ...u.option }];
    // A cap ("no more than one creature can attack you") stops it joining: it must still take the place of an
    // attacker when that declaration obeys more requirements (508.1d's own example).
    const fits = (d: typeof withIt) => !attackCapProblems(ctx, d).length;
    if (fits(withIt) || decl.some((x) => x.iid !== u.iid && fits(withIt.filter((a) => a.iid !== x.iid)) && attackRequirementsObeyed(ctx, withIt.filter((a) => a.iid !== x.iid)) > attackRequirementsObeyed(ctx, decl))) out.problems.push(...u.words);
  }
  if (out.problems.length) return out;

  // 508.1f: attacking creatures without vigilance become tapped.
  const tap = decl.filter((a) => !has(ctx.chars(a.iid), 'vigilance')).map((a) => a.iid);
  if (tap.length) out.tableEvents.push({ type: 'tap', seat, iids: tap, tapped: true });
  // 508.1g, 701.43d: the creatures exerted as they attack; "when you do" triggers now, as attackers are declared.
  for (const a of decl) if (a.exert) out.tableEvents.push({ type: 'choose', seat, iid: a.iid, key: 'exerted', value: String(table.turn) }, { type: 'choose', seat, iid: a.iid, key: 'exertedBy', value: String(seat) });
  const combat: CombatState = {
    attackingSeat: seat,
    attackers: decl.map((a) => ({ iid: a.iid, defender: a.defender, ...(a.planeswalker ? { planeswalker: a.planeswalker } : {}), blockedBy: [], blocked: false })),
    blockers: {}, struckFirst: [], damageSteps: 0,
  };
  out.overlayEvents.push({ type: 'combat', combat });
  if (decl.length) {
    const defenders = [...new Set(decl.map((a) => a.defender))];
    out.gameEvents.push({ kind: 'attack_declared', seat, count: decl.length, power: decl.reduce((n, a) => n + (ctx.chars(a.iid)?.power ?? 0), 0), defenders, attackers: decl.map((a) => a.iid), players: [...new Set(decl.filter((a) => !a.planeswalker).map((a) => a.defender))] });
    for (const a of decl) out.gameEvents.push({ kind: 'attacks', obj: ctx.chars(a.iid)!, defender: a.defender, ...(a.planeswalker ? { planeswalker: a.planeswalker, ...(isBattle(ctx.chars(a.planeswalker)?.typeLine) ? { battle: true as const } : {}) } : {}), alone: decl.length === 1 });
    for (const a of decl) if (a.exert) out.gameEvents.push({ kind: 'keyword_action', seat, name: 'exert', obj: ctx.chars(a.iid)! });
  }
  return out;
}

/**
 * A declaration made legal (the last resort after asking again): attacks that break a restriction
 * are dropped, creatures that must attack do, where their requirements say (508.1c-d).
 */
export function legalAttack(view: EngineView, behaviourOf: BehaviourOf, decl: AttackDecl[], chars?: CharsOf): AttackDecl[] {
  const ctx = ctxOf(view, behaviourOf, chars);
  const warn: string[] = [];
  const seen = new Set<string>();
  let out = decl.filter((a) => !seen.has(a.iid) && !!seen.add(a.iid) && !attackCheck(ctx, a, warn).problems.length);
  for (const u of unmetAttackRequirements(ctx, out, warn)) {
    out = [...out.filter((a) => a.iid !== u.iid), { iid: u.iid, defender: u.option.defender, ...(u.option.planeswalker ? { planeswalker: u.option.planeswalker } : {}) }];
  }
  // Over a cap ("no more than one creature can attack you"): the later ones don't attack that player;
  // creatures that must attack come first (508.1d).
  const caps = attackCaps(ctx);
  if (caps.length) { const must = new Set(out.filter((a) => attackRequirements(ctx, a.iid, warn).length).map((a) => a.iid)); out = [...out.filter((a) => must.has(a.iid)), ...out.filter((a) => !must.has(a.iid))]; }
  for (const c of caps) {
    let n = 0;
    out = out.filter((a) => !underCap(c, a) || ++n <= c.limit);
  }
  for (let guard = 0; guard < 4; guard++) {
    const n = out.length;
    out = out.filter((a) => {
      const rule = aloneRule(ctx, a.iid, 'attack', warn);
      return !(rule.alone && n === 1) && !(rule.unlessAlone && n > 1);
    });
    if (out.length === n) break;
  }
  return out;
}

// ─── Blockers (509) ───────────────────────────────────────────────────────────

/** Landwalk (702.14c): can't be blocked while the defending player controls a land of that kind. */
function landwalk(ctx: Ctx, attacker: Chars, defender: SeatId): string | null {
  const walks = attacker.keywords.filter((k) => /walk$/.test(k));
  if (!walks.length) return null;
  const lands = ctx.view.table.players.flatMap((p) => p.zones.battlefield).map((iid) => ctx.chars(iid)).filter((c): c is Chars => !!c && c.controller === defender && /\bland\b/i.test(c.typeLine.split(' — ')[0]));
  for (const k of walks) {
    const what = k.replace(/\s*land\s*walk$|walk$/, '').trim();
    const fits = (c: Chars) => (what === '' ? true : what === 'nonbasic' ? !/\bbasic\b/i.test(c.typeLine) : new RegExp(`\\b${what.replace(/[^a-z' -]/g, '')}\\b`, 'i').test(c.typeLine));
    if (lands.some(fits)) return k;
  }
  return null;
}

/** Why `blocker` can't block `attacker` on its own, or null. */
function blockProblem(ctx: Ctx, blocker: Chars, attacker: Chars, warn: string[]): string | null {
  const b = ctx.name(blocker.iid), a = ctx.name(attacker.iid);
  if (has(blocker, 'decayed')) return `${b} can't block: it has decayed (702.147a)`;
  if (has(attacker, 'flying') && !has(blocker, 'flying') && !has(blocker, 'reach')) return `${b} can't block ${a}: it has flying (702.9b)`;
  if (has(attacker, 'shadow') !== has(blocker, 'shadow')) return `${b} can't block ${a}: shadow (702.28b)`;
  if (has(attacker, 'horsemanship') && !has(blocker, 'horsemanship')) return `${b} can't block ${a}: horsemanship (702.31b)`;
  if (has(attacker, 'fear') && !/\bartifact\b/i.test(blocker.typeLine) && !blocker.colors.includes('B')) return `${b} can't block ${a}: fear (702.36b)`;
  if (has(attacker, 'intimidate') && !/\bartifact\b/i.test(blocker.typeLine) && !blocker.colors.some((x) => attacker.colors.includes(x))) return `${b} can't block ${a}: intimidate (702.13b)`;
  if (has(attacker, 'skulk') && (blocker.power ?? 0) > (attacker.power ?? 0)) return `${b} can't block ${a}: skulk (702.118b)`;
  const walk = landwalk(ctx, attacker, blocker.controller);
  if (walk) return `${b} can't block ${a}: ${walk} (702.14c)`;
  // 702.16f: a creature with protection can't be blocked by creatures with the quality.
  const prot = qualityHit(permanentQualities(ctx.view, attacker.keywords, attacker.iid, 'protection', { behaviourOf: ctx.behaviourOf, chars: ctx.chars }), sourceOf(blocker), attacker.controller);
  if (prot) return `${b} can't block ${a}: protection from ${qualityWords(prot)} (702.16f)`;
  for (const s of staticsOn(ctx, attacker.iid, (s) => s.effect.kind === 'cant' && s.effect.action === 'be_blocked', warn)) {
    if (s.effect.kind !== 'cant' || !inForce(s.effect.during, s, ctx.view)) continue;
    if (s.effect.detail === 'more_than_one') continue; // judged over the whole declaration
    if (s.effect.unless) { warn.push(`${s.sourceName ?? ctx.name(s.sourceIid)}: ${a} can't be blocked unless ${costWords(s.effect.unless)} is paid — the engine doesn't ask for it (509.1d): pay it by hand as ${b} blocks, or don't block`); continue; }
    if (!s.effect.by) return `${a} can't be blocked (${s.sourceName ?? ctx.name(s.sourceIid)})`;
    const m = coversNow(ctx, s.effect.by, blocker, s, attacker.iid);
    if (m === null) warn.push(`${s.sourceName ?? ctx.name(s.sourceIid)}: check whether ${b} may block ${a}`);
    // "Can't be blocked except by creatures with haste" (Gingerbrute, Tin Street Dodger): the exception is the reason.
    else if (m) return `${a} can't be blocked ${s.effect.by.lacksKeyword ? `except by creatures with ${s.effect.by.lacksKeyword}, and ${b} has no ${s.effect.by.lacksKeyword}` : `by ${b}`} (${s.sourceName ?? ctx.name(s.sourceIid)})`;
  }
  for (const s of staticsOn(ctx, blocker.iid, (s) => s.effect.kind === 'cant' && s.effect.action === 'block', warn)) {
    if (s.effect.kind !== 'cant' || !inForce(s.effect.during, s, ctx.view)) continue;
    if (s.effect.detail === 'alone' || s.effect.detail === 'unless_alone' || s.effect.limit !== undefined) continue; // judged over the whole declaration
    if (s.effect.unless) { warn.push(`${s.sourceName ?? ctx.name(s.sourceIid)}: ${b} can't block unless ${costWords(s.effect.unless)} is paid — the engine doesn't ask for it (509.1d): pay it by hand as it blocks, or don't block`); continue; }
    if (!s.effect.whom) return `${b} can't block (${s.sourceName ?? ctx.name(s.sourceIid)})`;
    const m = coversNow(ctx, s.effect.whom, attacker, s);
    if (m === null) warn.push(`${s.sourceName ?? ctx.name(s.sourceIid)}: check whether ${b} may block ${a}`);
    else if (m) return `${b} can't block ${a} (${s.sourceName ?? ctx.name(s.sourceIid)})`;
  }
  return null;
}

/**
 * The player defending against an attacker: whom it attacks, or who controlled the planeswalker it
 * attacks when it was declared (508.5: still that player once the planeswalker is removed from combat).
 */
const defendingSeat = (_ctx: Ctx, a: CombatState['attackers'][number]) => a.defender;
/** 506.4, 506.4c: the planeswalker an attacker was sent at is still being attacked: on the battlefield, still a planeswalker, still that player's. */
function attackedPlaneswalker(ctx: Ctx, a: CombatState['attackers'][number]): string | null {
  const pw = a.planeswalker && !a.lost ? ctx.chars(a.planeswalker) : null;
  return pw && /\b(planeswalker|battle)\b/i.test(pw.typeLine.split(' — ')[0]) && attackedSeat(ctx.view.table, a.planeswalker!, pw.typeLine) === a.defender ? pw.iid : null;
}

/** The attackers of one declaration by id (asked for every blocker with every attacker). */
const attackersById = new WeakMap<CombatState['attackers'], Map<string, CombatState['attackers'][number]>>();
function attackerIn(combat: CombatState, iid: string) {
  let by = attackersById.get(combat.attackers);
  if (!by || by.size !== combat.attackers.length) {
    by = new Map();
    for (const a of combat.attackers) if (!by.has(a.iid)) by.set(a.iid, a);
    attackersById.set(combat.attackers, by);
  }
  return by.get(iid);
}

/** Why this creature can't block that attacker, the two of them alone (509.1a-b), or null when it can. */
function pairProblem(ctx: Ctx, combat: CombatState, blocker: string, attacker: string, warn: string[]): string | null {
  const bc = ctx.chars(blocker);
  const n = ctx.name(blocker);
  if (!bc || !isCreature(bc) || !ctx.view.table.players.some((p) => p.zones.battlefield.includes(blocker))) return `${n} isn't a creature on the battlefield`;
  if (bc.tapped) return `${n} is tapped (509.1a)`;
  const a = attackerIn(combat, attacker);
  const ac = ctx.chars(attacker);
  if (!a || !ac) return `${ctx.name(attacker)} isn't attacking`;
  if (bc.controller !== defendingSeat(ctx, a)) return `${n} can't block ${ctx.name(attacker)}: it isn't attacking ${seatName(ctx.view, bc.controller)} or their planeswalker`;
  return blockProblem(ctx, bc, ac, warn);
}

/** Why `blocker` can't block `attacker`, the two of them alone (509.1a-b), or null when it can. */
export function blockRestriction(view: EngineView, behaviourOf: BehaviourOf, blocker: string, attacker: string, chars?: CharsOf, /** Kept by a caller that asks about many pairs of the very same view: what is worked out once. */ kept?: { ctx?: unknown }): string | null {
  const combat = view.overlay.combat;
  if (!combat) return 'Nobody is attacking';
  const ctx = (kept?.ctx as Ctx | undefined) ?? ctxOf(view, behaviourOf, chars);
  if (kept) kept.ctx = ctx;
  return pairProblem(ctx, combat, blocker, attacker, []);
}

/** The creatures of `defender` that could block, each with the attackers it could block on its own (509.1a-b). */
export function blockChoices(view: EngineView, behaviourOf: BehaviourOf, defender: SeatId, chars?: CharsOf): Map<string, string[]> {
  const combat = view.overlay.combat;
  return combat ? ableBlockers(ctxOf(view, behaviourOf, chars), combat, [defender], []) : new Map();
}

/**
 * The untapped creatures of `defender` that can block none of the attackers, each with why (the first attacker's
 * reason: "Bear can't block (Void Winnower)"), so the block question can show them greyed out with the reason.
 */
export function blockersLeftOut(view: EngineView, behaviourOf: BehaviourOf, defender: SeatId, chars?: CharsOf): Map<string, string> {
  const combat = view.overlay.combat;
  const out = new Map<string, string>();
  if (!combat) return out;
  const ctx = ctxOf(view, behaviourOf, chars);
  const able = ableBlockers(ctx, combat, [defender], []);
  const ats = combat.attackers.filter((a) => defendingSeat(ctx, a) === defender);
  for (const iid of controlledBy(view.table, defender)) {
    const c = ctx.chars(iid);
    if (!c || !isCreature(c) || c.tapped || able.has(iid) || !ats.length) continue;
    const why = pairProblem(ctx, combat, iid, ats[0].iid, []);
    if (why) out.set(iid, why);
  }
  return out;
}

/** How many attackers a creature may block: one, plus "can block an additional creature"; Infinity for "any number". */
function blockCapacity(ctx: Ctx, blocker: string, warn: string[]): number {
  let n = 1;
  for (const s of staticsOn(ctx, blocker, (s) => s.effect.kind === 'extra_block', warn)) {
    if (s.effect.kind !== 'extra_block') continue;
    n = s.effect.amount === 'any' ? Infinity : n + s.effect.amount;
  }
  return n;
}

/** Why `blocker` couldn't block all of these attackers, costs to block aside (509.1b), or null; with none of them there is nothing in the way. */
export function blockAllRestriction(view: EngineView, behaviourOf: BehaviourOf, blocker: string, attackers: string[], chars?: CharsOf): string | null {
  const combat = view.overlay.combat;
  if (!combat || !attackers.length) return null;
  const ctx = ctxOf(view, behaviourOf, chars);
  for (const at of attackers) { const why = pairProblem(ctx, combat, blocker, at, []); if (why) return why; }
  const cap = blockCapacity(ctx, blocker, []);
  return attackers.length > cap ? `${ctx.name(blocker)} can block only ${cap} creature${cap > 1 ? 's' : ''}` : null;
}

/** How many attackers `blocker` may block (509.1b). */
export function blocksAllowed(view: EngineView, behaviourOf: BehaviourOf, blocker: string, chars?: CharsOf): number {
  return blockCapacity(ctxOf(view, behaviourOf, chars), blocker, []);
}

/** Rules about a whole block declaration, per attacker and per blocker (menace, "more than one", "alone"). */
interface WholeRules {
  menace: Set<string>;
  onlyOne: Map<string, string>;
  /** Blockers that can't block alone / can only block alone, with the source's name. */
  notAlone: Map<string, string>;
  onlyAlone: Map<string, string>;
}

function wholeRules(ctx: Ctx, combat: CombatState, blockers: string[], warn: string[]): WholeRules {
  const r: WholeRules = { menace: new Set(), onlyOne: new Map(), notAlone: new Map(), onlyAlone: new Map() };
  for (const a of combat.attackers) {
    if (has(ctx.chars(a.iid), 'menace')) r.menace.add(a.iid);
    const one = staticsOn(ctx, a.iid, (s) => s.effect.kind === 'cant' && s.effect.action === 'be_blocked' && s.effect.detail === 'more_than_one', warn)[0];
    if (one) r.onlyOne.set(a.iid, ctx.name(one.sourceIid));
  }
  for (const b of blockers) {
    const rule = aloneRule(ctx, b, 'block', warn);
    if (rule.alone) r.notAlone.set(b, ctx.name(rule.alone.sourceIid));
    if (rule.unlessAlone) r.onlyAlone.set(b, ctx.name(rule.unlessAlone.sourceIid));
  }
  return r;
}

/** The whole-declaration restrictions a set of blocks breaks (702.111b menace and the like), in words. */
function wholeProblems(ctx: Ctx, rules: WholeRules, perBlocker: Map<string, string[]>): string[] {
  const out: string[] = [];
  const by = new Map<string, string[]>();
  for (const [b, ats] of perBlocker) for (const at of ats) by.set(at, [...(by.get(at) ?? []), b]);
  for (const [at, bs] of by) {
    // Menace (702.111b): blocked only by two or more creatures.
    if (rules.menace.has(at) && bs.length < 2) out.push(`${ctx.name(at)} has menace: it needs two or more blockers`);
    if (rules.onlyOne.has(at) && bs.length > 1) out.push(`${ctx.name(at)} can't be blocked by more than one creature (${rules.onlyOne.get(at)})`);
  }
  // "Can't block alone": counted among the blockers of the same player.
  const perSeat = new Map<SeatId, number>();
  for (const b of perBlocker.keys()) { const s = ctx.chars(b)?.controller ?? -9; perSeat.set(s, (perSeat.get(s) ?? 0) + 1); }
  for (const b of perBlocker.keys()) {
    const n = perSeat.get(ctx.chars(b)?.controller ?? -9) ?? 1;
    if (rules.notAlone.has(b) && n === 1) out.push(`${ctx.name(b)} can't block alone (${rules.notAlone.get(b)})`);
    if (rules.onlyAlone.has(b) && n > 1) out.push(`${ctx.name(b)} can only block alone (${rules.onlyAlone.get(b)})`);
  }
  return out;
}

interface BlockRequirement { words: string; ok: (blocks: Map<string, string[]>) => boolean }

/**
 * Blocking requirements (509.1c) for these defending players: "blocks each combat if able",
 * "must be blocked if able" (one blocker is enough), "all creatures able to block it do so".
 * `able`: for each creature that could block, the attackers it could block on its own.
 */
function blockRequirements(ctx: Ctx, combat: CombatState, able: Map<string, string[]>, warn: string[]): BlockRequirement[] {
  const out: BlockRequirement[] = [];
  for (const [b, ats] of able) {
    if (!ats.length) continue;
    for (const s of staticsOn(ctx, b, (s) => s.effect.kind === 'must' && s.effect.action === 'block', warn)) {
      out.push({ words: `${ctx.name(b)} blocks each combat if able (${s.sourceIid === b && !s.sourceName ? '509.1c' : (s.sourceName ?? ctx.name(s.sourceIid))})`, ok: (m) => (m.get(b)?.length ?? 0) > 0 });
    }
  }
  for (const a of combat.attackers) {
    const could = [...able].filter(([, ats]) => ats.includes(a.iid)).map(([b]) => b);
    if (!could.length) continue;
    for (const s of staticsOn(ctx, a.iid, (s) => s.effect.kind === 'must' && s.effect.action === 'be_blocked', warn)) {
      if (s.effect.kind !== 'must') continue;
      const src = s.sourceIid === a.iid && !s.sourceName ? '509.1c' : (s.sourceName ?? ctx.name(s.sourceIid));
      if (s.effect.all) for (const b of could) out.push({ words: `${ctx.name(b)} must block ${ctx.name(a.iid)} if able (${src})`, ok: (m) => !!m.get(b)?.includes(a.iid) });
      else out.push({ words: `${ctx.name(a.iid)} must be blocked if able (${src})`, ok: (m) => [...m.values()].some((ats) => ats.includes(a.iid)) });
    }
  }
  return out;
}

/** The creatures of these players that could block, each with the attackers it could block on its own. */
function ableBlockers(ctx: Ctx, combat: CombatState, defenders: SeatId[] | undefined, warn: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const iid of ctx.view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = ctx.chars(iid);
    if (!c || !isCreature(c) || c.tapped || (defenders && !defenders.includes(c.controller))) continue;
    const ats = combat.attackers.filter((a) => defendingSeat(ctx, a) === c.controller && !pairProblem(ctx, combat, iid, a.iid, warn)).map((a) => a.iid);
    if (ats.length) out.set(iid, ats);
  }
  return out;
}

const SEARCH_LIMIT = 4000;

/**
 * The blocks that obey the most requirements without breaking a restriction (509.1c), searched
 * over the attackers each blocker could take (several for "can block an additional creature").
 * Null when there is too much to search (said as a warning).
 */
function bestBlocks(ctx: Ctx, rules: WholeRules, reqs: BlockRequirement[], able: Map<string, string[]>): { score: number; blocks: Map<string, string[]> } | null {
  const blockers = [...able.keys()];
  // What each blocker could block at once: one attacker, or any group up to its capacity (509.1b).
  const sets = new Map<string, string[][]>();
  let combos = 1;
  for (const b of blockers) {
    const ats = able.get(b)!;
    const cap = Math.min(ats.length, blockCapacity(ctx, b, []));
    if (cap > 1 && ats.length > 10) return null;
    let groups: string[][] = ats.map((at) => [at]);
    if (cap > 1) {
      groups = [];
      for (let mask = 1; mask < 1 << ats.length; mask++) { const g = ats.filter((_, k) => mask & (1 << k)); if (g.length <= cap) groups.push(g); }
    }
    sets.set(b, groups);
    combos *= groups.length + 1;
    if (combos > SEARCH_LIMIT) return null;
  }
  let best = { score: -1, blocks: new Map<string, string[]>() };
  const cur = new Map<string, string[]>();
  const go = (k: number) => {
    if (best.score === reqs.length) return;
    if (k === blockers.length) {
      if (wholeProblems(ctx, rules, cur).length) return;
      const score = reqs.filter((r) => r.ok(cur)).length;
      if (score > best.score) best = { score, blocks: new Map(cur) };
      return;
    }
    const b = blockers[k];
    for (const g of sets.get(b)!) { cur.set(b, g); go(k + 1); }
    cur.delete(b);
    go(k + 1);
  };
  go(0);
  return best.score < 0 ? null : best;
}

/** Requirements these blocks fail although a legal declaration obeys more (509.1c), and that declaration. */
function unmetBlockRequirements(ctx: Ctx, combat: CombatState, perBlocker: Map<string, string[]>, defenders: SeatId[] | undefined, warn: string[]): { words: string[]; blocks: Map<string, string[]> } | null {
  // Nothing says "must block" or "must be blocked": nothing to search (the usual case, kept cheap).
  if (!ctx.statics.some((s) => s.effect.kind === 'must' && s.effect.action !== 'attack')) return null;
  const able = ableBlockers(ctx, combat, defenders, warn);
  const reqs = blockRequirements(ctx, combat, able, warn);
  if (!reqs.length) return null;
  const rules = wholeRules(ctx, combat, [...able.keys()], warn);
  const best = bestBlocks(ctx, rules, reqs, able);
  if (!best) { warn.push('Some creatures must block or be blocked if able: check the blocks by hand (509.1c)'); return null; }
  const score = reqs.filter((r) => r.ok(perBlocker)).length;
  if (score >= best.score) return null;
  return { words: reqs.filter((r) => !r.ok(perBlocker) && r.ok(best.blocks)).map((r) => r.words), blocks: best.blocks };
}

/** The declared attackers their controller may exert as they attack (701.43d, 508.1g). */
export function mayExert(view: EngineView, behaviourOf: BehaviourOf, decl: AttackDecl[], chars?: CharsOf): string[] {
  const ctx = ctxOf(view, behaviourOf, chars);
  if (!ctx.statics.some((s) => s.effect.kind === 'may_exert')) return [];
  return decl.filter((a) => staticsOn(ctx, a.iid, (s) => s.effect.kind === 'may_exert', []).length).map((a) => a.iid);
}

/**
 * Declare blockers (509.1). `opts.defenders`: judge the requirements of these defending players
 * only (each player declares in turn; the others' blocks aren't in yet).
 */
export function declareBlockers(view: EngineView, behaviourOf: BehaviourOf, decl: BlockDecl[], chars?: CharsOf, opts: { defenders?: SeatId[] } = {}): CombatResult {
  const ctx = ctxOf(view, behaviourOf, chars);
  const out = empty();
  const combat = view.overlay.combat;
  if (!combat) { out.problems.push('Nobody is attacking'); return out; }
  const perBlocker = new Map<string, string[]>();
  for (const d of decl) if (!perBlocker.get(d.blocker)?.includes(d.attacker)) perBlocker.set(d.blocker, [...(perBlocker.get(d.blocker) ?? []), d.attacker]);
  for (const b of perBlocker.keys()) if (has(ctx.chars(b), 'banding')) out.warnings.push(BANDING(ctx.name(b)));
  for (const b of perBlocker.keys()) { const c = ctx.chars(b); if (c && isCreature(c) && c.power === undefined) out.warnings.push(`${ctx.name(b)}: the engine doesn't know its power and toughness — set them by hand (the card's menu) or it deals no combat damage`); }

  for (const [blocker, attackers] of perBlocker) {
    const n = ctx.name(blocker);
    const cap = blockCapacity(ctx, blocker, out.warnings);
    if (attackers.length > cap) out.problems.push(`${n} can block only ${cap} creature${cap > 1 ? 's' : ''}`);
    const seen = new Set<string>();
    for (const at of attackers) {
      const p = pairProblem(ctx, combat, blocker, at, out.warnings);
      if (p && !seen.has(p)) { seen.add(p); out.problems.push(p); }
    }
  }
  out.problems.push(...wholeProblems(ctx, wholeRules(ctx, combat, [...perBlocker.keys()], out.warnings), perBlocker));
  out.problems.push(...blockCapProblems(ctx, [...perBlocker.keys()]));
  // 509.1c: the blocks obey as many requirements as they can without breaking a restriction.
  if (!out.problems.length) out.problems.push(...(unmetBlockRequirements(ctx, combat, perBlocker, opts.defenders, out.warnings)?.words ?? []));
  if (out.problems.length) return out;

  const by = new Map<string, string[]>();
  for (const [b, ats] of perBlocker) for (const at of ats) by.set(at, [...(by.get(at) ?? []), b]);
  const next: CombatState = {
    ...combat,
    attackers: combat.attackers.map((a) => ({ ...a, blockedBy: by.get(a.iid) ?? [], blocked: (by.get(a.iid) ?? []).length > 0 })),
    blockers: Object.fromEntries(perBlocker),
  };
  out.overlayEvents.push({ type: 'combat', combat: next });
  // 509.3a-b: one event per attacker blocked; the ones after a blocker's first are marked, for "whenever this blocks" (once).
  for (const [blocker, attackers] of perBlocker) attackers.forEach((at, k) => out.gameEvents.push({ kind: 'blocks', obj: ctx.chars(blocker)!, attacker: ctx.chars(at)!, ...(k ? { first: false } : {}) }));
  for (const [at, bs] of by) out.gameEvents.push({ kind: 'becomes_blocked', obj: ctx.chars(at)!, by: bs.map((b) => ctx.chars(b)!) });
  // 509.1h: an attacker with no blockers is an unblocked creature ("attacks and isn't blocked" triggers now).
  for (const a of next.attackers) { const o = a.blocked ? null : ctx.chars(a.iid); if (o) out.gameEvents.push({ kind: 'unblocked', obj: o, defender: a.defender, ...(a.planeswalker ? { planeswalker: a.planeswalker } : {}) }); }
  return out;
}

/** "No more than one creature can block each combat": how many more may block after `before` (the other players' blocks), and what says so. */
function wholeRoom(ctx: Ctx, defender: SeatId, before: BlockDecl[]): { left: number; source: string } | null {
  const least = blockCaps(ctx, defender).filter((c) => c.whole).sort((x, y) => x.limit - y.limit)[0];
  return least ? { left: Math.max(0, least.limit - new Set(before.map((b) => b.blocker)).size), source: least.source } : null;
}
export const blockRoom = (view: EngineView, behaviourOf: BehaviourOf, defender: SeatId, before: BlockDecl[], chars?: CharsOf) => wholeRoom(ctxOf(view, behaviourOf, chars), defender, before);

/**
 * Blocks made legal for one defending player (the last resort after asking again): blocks that
 * break a restriction are dropped, and when a requirement is still unmet the blocks that obey
 * the most requirements are taken (509.1b-c).
 */
export function legalBlocks(view: EngineView, behaviourOf: BehaviourOf, decl: BlockDecl[], defender: SeatId, chars?: CharsOf, before: BlockDecl[] = []): BlockDecl[] {
  const combat = view.overlay.combat;
  if (!combat) return [];
  const ctx = ctxOf(view, behaviourOf, chars);
  const warn: string[] = [];
  const toDecl = (m: Map<string, string[]>) => [...m].flatMap(([blocker, ats]) => ats.map((attacker) => ({ blocker, attacker })));
  const per = new Map<string, string[]>();
  for (const d of decl) {
    if (pairProblem(ctx, combat, d.blocker, d.attacker, warn)) continue;
    const mine = per.get(d.blocker) ?? [];
    if (!mine.includes(d.attacker) && mine.length < blockCapacity(ctx, d.blocker, warn)) per.set(d.blocker, [...mine, d.attacker]);
  }
  /** Takes away the blocks that aren't legal together (menace, "can't block alone", …). */
  const settle = () => { for (let guard = 0; guard < 6; guard++) {
    const rules = wholeRules(ctx, combat, [...per.keys()], warn);
    const by = new Map<string, string[]>();
    for (const [b, ats] of per) for (const at of ats) by.set(at, [...(by.get(at) ?? []), b]);
    let changed = false;
    const drop = (b: string, at?: string) => { changed = true; const left = at ? (per.get(b) ?? []).filter((x) => x !== at) : []; if (left.length) per.set(b, left); else per.delete(b); };
    for (const [at, bs] of by) {
      if (rules.menace.has(at) && bs.length < 2) for (const b of bs) drop(b, at);
      if (rules.onlyOne.has(at) && bs.length > 1) for (const b of bs.slice(1)) drop(b, at);
    }
    for (const b of [...per.keys()]) if ((rules.notAlone.has(b) && per.size === 1) || (rules.onlyAlone.has(b) && per.size > 1)) drop(b);
    if (!changed) break;
  } };
  settle();
  // "Can't block with more than one creature": the first blockers stay.
  // ("No more than one creature can block each combat": the other defending players' blockers, declared before, count too.)
  const cap = Math.min(...blockCaps(ctx, defender).map((c) => c.limit), wholeRoom(ctx, defender, before)?.left ?? Infinity);
  if (per.size > cap) {
    for (const b of [...per.keys()].slice(cap)) per.delete(b);
    settle(); // (one blocker left on a creature with menace is no block at all: the step could never go on)
  }
  const unmet = unmetBlockRequirements(ctx, combat, per, [defender], warn);
  const fixed = unmet ? unmet.blocks : per;
  return toDecl(fixed.size > cap ? per : fixed);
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
  /** What would kill each creature among the options, in their order (none for what lies past the blockers), counted as `lethal` is; only to be shown, it forbids nothing. */
  kills: number[];
  trample: boolean;
  /** The engine's division when the player doesn't change it. */
  preset: number[];
  /** "As though it weren't blocked": all of it may go to the player or planeswalker it attacks. */
  free?: boolean;
  /** (With `free`: it tramples too, so it may also be divided as a trampler's.) */
  tramples?: boolean;
}

export interface DamagePlan {
  /** This step is the first-strike combat damage step (510.4). */
  firstStrike: boolean;
  lines: DamageLine[];
  choices: DamageChoice[];
  problems: string[];
  /** The same by creature. */
  refused: Record<string, string>;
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
  const plan: DamagePlan = { firstStrike: false, lines: [], choices: [], problems: [], refused: {}, warnings: [] };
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
  // Damage each attacker assigns to each permanent this step: 702.19b counts the OTHER creatures'
  // assignments toward lethal, and 702.2c makes any nonzero amount from a deathtouch source lethal.
  // The whole step is assigned at once (510.1), so the attackers are walked again with every other
  // attacker's division from the walk before, until nothing changes: the order doesn't matter.
  type Given = Record<string, Record<string, { amount: number; deathtouch: boolean }>>; // source → target → given
  let given: Given = {};
  let prior: Given | null = null;
  const othersOn = (target: string, self: string) => {
    let amount = 0;
    let deathtouch = false;
    for (const [src, to] of Object.entries(prior ?? given)) {
      if (src === self || !to[target]) continue;
      amount += to[target].amount;
      deathtouch ||= to[target].deathtouch;
    }
    return { amount, deathtouch };
  };
  /** What `source` must still assign to `target` before any of its damage goes past (702.19b, 702.2c). */
  const lethal = (target: string, self: string, source: Chars, o = othersOn(target, self)) => {
    const t = ctx.chars(target);
    if (!t || t.toughness === undefined) return 1;
    const left = t.toughness - (view.overlay.damage[target] ?? 0) - o.amount;
    if (o.deathtouch || left <= 0) return 0; // already lethal: marked, or assigned by others this step
    return has(source, 'deathtouch') ? 1 : left; // 702.2c
  };
  const amountOf = (c: Chars) => damageAmount(ctx, c, plan.warnings);
  const push = (line: DamageLine) => {
    if (line.amount <= 0) return;
    plan.lines.push(line);
    if ('iid' in line.to && line.kind !== 'blocker') {
      const mine = (given[line.source] ??= {});
      const was = mine[line.to.iid];
      mine[line.to.iid] = { amount: (was?.amount ?? 0) + line.amount, deathtouch: !!was?.deathtouch || has(ctx.chars(line.source)!, 'deathtouch') };
    }
  };
  /** Check a chosen division against its options; the problem in words, or null. */
  const check = (ch: DamageChoice, asg: Assignment, name: string): string | null => {
    const total = asg.reduce((t, x) => t + x.amount, 0);
    if (asg.some((x) => x.amount < 0 || !Number.isInteger(x.amount))) return `${name}: damage comes in whole amounts`;
    if (total !== ch.power) return `${name} must assign exactly ${ch.power} damage (510.1a)`;
    if (asg.some((x) => x.amount > 0 && !ch.options.some((o) => sameTo(o, x.to)))) return `${name} can only assign damage to ${ch.trample || ch.free ? 'its blockers and whom it attacks' : 'the creatures blocking it'} (510.1c)`;
    // 510.1c: "as though it weren't blocked" is all of it to what it attacks; else it is divided among its blockers as usual.
    if (ch.free) {
      const past = asg.filter((x) => x.amount > 0 && sameTo(x.to, ch.options[ch.options.length - 1])).reduce((t, x) => t + x.amount, 0);
      if (past > 0 && past < ch.power && !ch.tramples) return `${name}: all of its damage goes to what it attacks, or none of it (510.1c)`;
      if (past > 0 && past < ch.power && ch.lethal.some((need, i) => asg.filter((x) => sameTo(x.to, ch.options[i])).reduce((t, x) => t + x.amount, 0) < need)) return `${name}: trample needs lethal damage on each blocker before any goes past them (702.19b)`;
    }
    if (ch.trample) {
      const past = asg.filter((x) => x.amount > 0 && !('iid' in x.to && ch.options.slice(0, ch.lethal.length).some((o) => sameTo(o, x.to)))).reduce((t, x) => t + x.amount, 0);
      const short = ch.lethal.some((need, i) => asg.filter((x) => sameTo(x.to, ch.options[i])).reduce((t, x) => t + x.amount, 0) < need);
      if (past > 0 && short) return `${name}: trample needs lethal damage on each blocker before any goes past them (702.19b)`;
    }
    return null;
  };

  const attackerPass = () => { for (const a of combat.attackers) {
    const src = ctx.chars(a.iid);
    if (!src || !dealsNow(a.iid)) continue;
    const power = amountOf(src);
    if (power <= 0) continue; // 510.1a
    // 506.4c: the planeswalker it attacked is gone: it is still attacking, but nothing; unblocked, it deals no damage.
    // 800.4e: combat damage isn't assigned to a player who has left the game (they lost in the first-strike step).
    const pw = attackedPlaneswalker(ctx, a);
    const defenderTarget: DamageTo | null = a.planeswalker ? (pw ? { iid: pw } : null) : view.table.players[a.defender]?.lost ? null : { seat: a.defender };
    const blockers = a.blockedBy.filter((b) => ctx.chars(b) && b in combat.blockers);
    const trample = has(src, 'trample');
    if (!a.blocked) { if (defenderTarget) push({ source: a.iid, to: defenderTarget, amount: power, kind: 'unblocked' }); continue; }
    // "You may have it assign its combat damage as though it weren't blocked" (510.1c).
    const through = defenderTarget !== null && staticsOn(ctx, a.iid, (s) => s.effect.kind === 'assign_as_unblocked', plan.warnings).length > 0;
    if (!blockers.length) {
      // 510.1c: blocked, its blockers gone: no damage. 702.19e: a trampler's goes to the player.
      if ((trample || through) && defenderTarget) push({ source: a.iid, to: defenderTarget, amount: power, kind: 'trample' });
      continue;
    }
    const need = blockers.map((b) => lethal(b, a.iid, src));
    // Preset: lethal to each blocker in the order declared, the rest past them with trample, else on the last blocker.
    const preset: number[] = [];
    let left = power;
    blockers.forEach((_, k) => {
      const give = through ? 0 : k === blockers.length - 1 && !(trample && defenderTarget) ? left : Math.min(left, need[k]);
      preset.push(give);
      left -= give;
    });
    const options: DamageTo[] = blockers.map((iid) => ({ iid }));
    if ((trample || through) && defenderTarget) { options.push(defenderTarget); preset.push(left); }
    // As though it weren't blocked: all of it may go past, no lethal first (so not the trample rule).
    const choice: DamageChoice = { iid: a.iid, seat: src.controller, power, options, lethal: through && !trample ? [] : need, kills: need, trample: trample && !through && !!defenderTarget, preset, ...(through ? { free: true, ...(trample ? { tramples: true } : {}) } : {}) };
    // A real choice: two or more blockers, a trampler with damage beyond lethal, or "as though it weren't blocked".
    if (blockers.length > 1 || through || (trample && defenderTarget && power > need[0])) plan.choices.push(choice);
    let asg: Assignment = options.map((to, i) => ({ to, amount: preset[i] }));
    const chosen = opts.assign?.[a.iid];
    if (chosen) {
      const p = check(choice, chosen, ctx.name(a.iid));
      if (p) { plan.problems.push(p); plan.refused[a.iid] = p; } else asg = chosen;
    }
    for (const x of asg) push({ source: a.iid, to: x.to, amount: x.amount, kind: 'iid' in x.to && blockers.includes(x.to.iid) ? 'blocked' : 'trample' });
  } };
  // First walk: in order, each attacker sees the ones before it. Then again with all the others.
  const key = (g: Given) => JSON.stringify(g);
  attackerPass();
  for (let k = 0; k < 4; k++) {
    if (prior && key(prior) === key(given)) break;
    prior = given;
    given = {};
    plan.lines.length = 0; plan.choices.length = 0; plan.problems.length = 0; plan.refused = {}; plan.warnings.length = 0;
    attackerPass();
  }
  const blocking: DamageChoice[] = [];
  for (const [b, attackers] of Object.entries(combat.blockers)) {
    const src = ctx.chars(b);
    if (!src || !dealsNow(b)) continue;
    const power = amountOf(src);
    const live = attackers.filter((x) => ctx.chars(x) && combat.attackers.some((at) => at.iid === x)); // 510.1d: removed from combat, it isn't blocked any more
    if (power <= 0 || !live.length) continue; // 510.1d
    const options: DamageTo[] = live.map((iid) => ({ iid }));
    const preset = live.map((_, i) => (i === 0 ? power : 0));
    const choice: DamageChoice = { iid: b, seat: src.controller, power, options, lethal: [], kills: [], trample: false, preset };
    if (live.length > 1) { plan.choices.push(choice); blocking.push(choice); }
    let asg: Assignment = options.map((to, i) => ({ to, amount: preset[i] }));
    const chosen = opts.assign?.[b];
    if (chosen) {
      const p = check(choice, chosen, ctx.name(b));
      if (p) { plan.problems.push(p); plan.refused[b] = p; } else asg = chosen;
    }
    for (const x of asg) push({ source: b, to: x.to, amount: x.amount, kind: 'blocker' });
  }
  // What the other blockers of the same attacker assign to it counts, as for the attackers above.
  for (const c of blocking) c.kills = c.options.map((to) => {
    if (!('iid' in to)) return 1;
    const others = plan.lines.filter((l) => l.kind === 'blocker' && l.source !== c.iid && 'iid' in l.to && l.to.iid === to.iid);
    return lethal(to.iid, c.iid, ctx.chars(c.iid)!, { amount: others.reduce((n, l) => n + l.amount, 0), deathtouch: others.some((l) => has(ctx.chars(l.source)!, 'deathtouch')) });
  });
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

/** The same line as data (rules/stack/ask.ts). */
export function damageAsk(l: Pick<DamageLine, 'source' | 'to' | 'amount' | 'kind'>, name: (iid: string) => string, seatName: (seat: SeatId) => string): Ask {
  const to = 'seat' in l.to ? seatName(l.to.seat) : name(l.to.iid);
  return askKey(l.kind === 'unblocked' ? 'dealsUnblocked' : l.kind === 'trample' ? 'tramplesOver' : 'deals', { card: name(l.source), x: l.amount, to });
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
  const replace: ReplaceCtx = { view, behaviourOf, notes: out.warnings, overlayOut: [], used: [], shieldCounters: shieldCounters(out.tableEvents, 0, (iid) => view.table.cards[iid]?.counters.shield ?? 0), ...(opts.choose ? { choose: opts.choose } : {}) };
  const caps = shieldSplits(view, plan.lines, ctx, replace);
  // What each line really deals, after what changes or prevents it (120.4b): what the phones read once it is done.
  const amounts = plan.lines.map((h, i) => {
    replace.shieldCap = caps[i];
    const from = out.gameEvents.length;
    dealDamage(view, ctx.chars(h.source)!, h.to, h.amount, true, out, { chars: ctx.chars, replace });
    return out.gameEvents.slice(from).reduce((n, e) => n + (e.kind === 'damage' && e.source.iid === h.source ? e.amount : 0), 0);
  });
  delete replace.shieldCap;
  // "The next time a source would deal damage …": shields this damage used up end, and deal back what they say;
  // that damage uses up shields too (615.7), counted with this step's, and its player orders the effects (616.1).
  if (replace.used?.length) {
    const s = shieldEvents(view, replace.used, (src, toSeat, n) => modifyDamage(src, { seat: toSeat }, n, false, replace));
    out.tableEvents.push(...s.tableEvents); out.overlayEvents.push(...s.overlayEvents); out.gameEvents.push(...s.gameEvents); out.warnings.push(...s.notes);
  }
  // Prevention shields used up, and what a prevention effect does next (615.5, 615.7).
  out.overlayEvents.push(...(replace.overlayOut ?? []));
  const dealt = [...new Set(plan.lines.map((h) => h.source))];
  const step = combat.damageSteps + 1;
  out.overlayEvents.push({
    type: 'combat',
    // 510.4: every creature with first or double strike had its step, whether or not it dealt damage
    // (0 power, its blocker gone), so the second step happens and they don't deal damage again (702.7c).
    combat: {
      ...combat, damageSteps: step,
      struckFirst: plan.firstStrike ? [...new Set([...dealt, ...inCombat.filter((iid) => strikesFirst(ctx.chars(iid)))])] : combat.struckFirst,
      fought: [...(combat.fought ?? []), ...combat.attackers.filter((a) => !combat.fought?.some((f) => f.iid === a.iid))],
      // What was dealt, for every phone to read once it's done (names, in case a creature died of it).
      dealt: [...(combat.dealt ?? []), ...plan.lines.map((l, i) => ({ ...l, amount: amounts[i], step, firstStrike: plan.firstStrike, sourceName: ctx.name(l.source), ...('iid' in l.to ? { toName: ctx.name(l.to.iid) } : {}) }))],
    },
  });
  return out;
}

/** The damage of the step about to happen as it will be dealt (`damagePlan` has what is assigned, before "deals that much plus 2" and prevention, 120.4b). */
export function plannedDamage(view: EngineView, behaviourOf: BehaviourOf, opts: { chars?: CharsOf; assign?: Record<string, Assignment> } = {}): Pick<DamageLine, 'source' | 'to' | 'amount' | 'kind'>[] {
  const done = combatDamage(view, behaviourOf, opts);
  const combat = done.overlayEvents.flatMap((e) => (e.type === 'combat' && e.combat ? [e.combat] : []))[0];
  if (done.problems.length || !combat) return damagePlan(view, behaviourOf, opts).lines;
  return (combat.dealt ?? []).filter((d) => d.step === combat.damageSteps);
}

/**
 * 615.7: a shield with a number ("prevent the next 2 damage") that two or more sources would deal damage to at the
 * same time: the shielded player (the permanent's controller) chooses how much of each it prevents. Returns, per
 * damage line, what each such shield may prevent of it (by the shield's `seq`); lines without a split get none.
 */
function shieldSplits(view: EngineView, lines: DamageLine[], ctx: Ctx, replace: ReplaceCtx): (Record<number, number> | undefined)[] {
  const caps: (Record<number, number> | undefined)[] = lines.map(() => undefined);
  const key = (to: DamageTo) => ('seat' in to ? `p${to.seat}` : to.iid);
  for (const k of [...new Set(lines.map((l) => key(l.to)))]) {
    const idx = lines.flatMap((l, i) => (key(l.to) === k && l.amount > 0 ? [i] : []));
    if (new Set(idx.map((i) => lines[i].source)).size < 2) continue;
    const to = lines[idx[0]].to;
    const affected = 'seat' in to ? to.seat : ctx.chars(to.iid)?.controller ?? view.table.cards[to.iid]?.controller ?? 0;
    const byShield = new Map<number, { left: number; name: string; lines: number[] }>();
    for (const i of idx) for (const sh of numberedShields(view, ctx.chars(lines[i].source)!, to, true, affected)) {
      const g = byShield.get(sh.seq) ?? { left: sh.left, name: sh.name, lines: [] };
      g.lines.push(i);
      byShield.set(sh.seq, g);
    }
    for (const [seq, g] of byShield) {
      const sum = g.lines.reduce((n, i) => n + lines[i].amount, 0);
      if (g.lines.length < 2 || g.left <= 0 || g.left >= sum) continue;
      const total = g.left;
      // The plain answer: in the order of the plan (what the engine did before asking).
      let rest = total;
      const preset = g.lines.map((i) => { const n = Math.min(rest, lines[i].amount); rest -= n; return n; });
      const whom = 'seat' in to ? seatName(view, to.seat) : ctx.name(to.iid);
      const who = seatName(view, affected);
      const parts = g.lines.map((i) => ({ id: String(i), label: `${ctx.name(lines[i].source)} (${lines[i].amount} damage)` }));
      const a = view.table.players[affected] && !view.table.players[affected].lost ? replace.choose?.({ kind: 'divide', seat: affected, total, parts, preset, split: true, text: `${who}: ${g.name} prevents the next ${total} damage to ${whom}, and ${sum} is dealt at once — how much of each source's damage does it prevent? (615.7)`, ask: askKey('preventSplit', { card: g.name, x: total, whom, sum }) }) : undefined;
      const ok = Array.isArray(a) && a.length === g.lines.length && a.every((n, j) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= lines[g.lines[j]].amount) && (a as number[]).reduce((x, n) => x + n, 0) === total;
      const split = ok ? (a as number[]) : preset;
      if (!ok) replace.notes.push(`${g.name}: ${total} of the damage to ${whom} prevented, from ${g.lines.map((i, j) => `${ctx.name(lines[i].source)} ${split[j]}`).join(', ')} — ${who} chooses which damage it prevents (615.7)`);
      g.lines.forEach((i, j) => { caps[i] = { ...(caps[i] ?? {}), [seq]: split[j] }; });
    }
  }
  return caps;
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
    if (infect) out.tableEvents.push({ type: 'poison', seat: to.seat, delta: amount, by: source.controller }); // 702.90b
    else {
      // "Damage that would reduce your life total to less than 1 reduces it to 1 instead": of the total the damage dealt with it left.
      const floor = ctx?.replace ? damageLifeFloor(view, ctx.replace.behaviourOf, to.seat) : null;
      const off = floor === null ? amount : lifeOffWithFloor((table.players[to.seat]?.life ?? 0) + out.tableEvents.reduce((n, x) => n + (x.type === 'life' && x.seat === to.seat ? x.delta : 0), 0), amount, floor);
      if (off) out.tableEvents.push({ type: 'life', seat: to.seat, delta: -off });
    }
    // 702.164c: combat damage to a player from a creature with toxic also gives that many poison counters.
    const toxic = combat ? toxicValue(table, source) : 0;
    if (toxic) out.tableEvents.push({ type: 'poison', seat: to.seat, delta: toxic, by: source.controller });
    if (to.seat !== source.controller) out.overlayEvents.push({ type: 'hurt', seat: to.seat, by: source.controller });
    const card = table.cards[source.iid];
    if (combat && card?.commander) out.tableEvents.push({ type: 'commander_damage', seat: source.controller, to: to.seat, commander: commanderKey(card.owner, card.defId), delta: amount }); // 903.10a
    out.gameEvents.push({ kind: 'damage', source, combat, amount, toSeat: to.seat });
  } else {
    const target = ctx?.chars(to.iid) ?? null;
    const tl = (target?.typeLine ?? table.defs[table.cards[to.iid]?.defId]?.typeLine ?? '').toLowerCase();
    // 120.10: how much of it is excess, from the state as it is dealt (damage dealt just before it in this same step counted, 120.4a).
    const earlier = out.overlayEvents.filter((x) => x.type === 'damage' && x.iid === to.iid) as { amount: number; deathtouch?: boolean }[];
    const countersNow = (kind: string) => (table.cards[to.iid]?.counters?.[kind] ?? 0) + out.tableEvents.reduce((sum, x) => sum + (x.type === 'counter' && x.iid === to.iid && x.kind === kind ? x.delta : 0), 0);
    const excess = excessDamage(amount, { typeLine: tl, toughness: target?.toughness, marked: (view.overlay.damage[to.iid] ?? 0) + earlier.reduce((sum, x) => sum + x.amount, 0), deathtouched: earlier.some((x) => x.deathtouch), loyalty: countersNow('loyalty'), defense: countersNow('defense') }, has(source, 'deathtouch'));
    if (/\bplaneswalker\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: source.controller, iid: to.iid, kind: 'loyalty', delta: -amount }); // 120.3c
    if (/\bbattle\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: source.controller, iid: to.iid, kind: 'defense', delta: -amount }); // 120.3h, 310.6
    if (/\bcreature\b/.test(tl)) {
      if (infect || wither) out.tableEvents.push({ type: 'counter', seat: source.controller, iid: to.iid, kind: '-1/-1', delta: amount }); // 120.3d
      else out.overlayEvents.push({ type: 'damage', iid: to.iid, amount, ...(has(source, 'deathtouch') ? { deathtouch: true } : {}) });
      if ((infect || wither) && has(source, 'deathtouch')) out.overlayEvents.push({ type: 'damage', iid: to.iid, amount: 0, deathtouch: true });
    }
    out.gameEvents.push({ kind: 'damage', source, combat, amount, ...(target ? { toObj: target } : {}), ...(excess > 0 ? { excess } : {}) });
  }
  if (has(source, 'lifelink')) lifelinkGain(out.tableEvents, source.controller, source.iid, amount); // 702.15b; one gain per source (120.3f)
}

/** The player who last hurt `seat`, for "Killed by". */
export function killedBy(view: EngineView, seat: SeatId): SeatId | null {
  return view.overlay.hurtBy?.[seat] ?? null;
}
