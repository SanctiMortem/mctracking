/**
 * When a player may cast, activate and play lands (CR 117, 305, 307, 601.3, 602.5, 606.3, 702.8).
 *
 *   timingProblem(...)   null when the action is allowed now, else one line saying why not
 *
 * Sorcery speed (307.1, 305.1, 606.3, "activate only as a sorcery"): your turn, a main phase,
 * the stack empty, and you have priority. Instant speed (117.1a, 702.8a flash, "as though it had
 * flash"): any time you have priority. Nobody has priority in the untap step (502.4) nor
 * normally in cleanup (514.3). One land per turn (305.2) plus "play an additional land" effects.
 * Mana abilities are the player's word at this table: never refused.
 *
 * The engine only proposes: moving a card by hand is never checked here.
 */
import { publicName } from '@/game/faceDown';
import type { SeatId, TableState } from '@/game/types';
import type { Ability, CardBehaviour } from '../behaviour/types';
import type { StackState } from '../stack/stack';
import { conditionWords } from '../stack/words';
import { evalAmount, evalCondition } from './conditions';
import { parseCost, partsText } from './mana';
import { hasCommander } from './identity';
import { charsFor } from './characteristics';
import { fitsObject, objInfo } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { liveStatics, covers } from './statics';
import { splitSecondOnStack, withAllGranted } from './keywordAbilities';
import { offeringChoices, reduceBy } from './costs';
import { halvesOf, partInfo, spellPart, type SpellPart } from './halves';
import { activateVerdict, castVerdict } from './restrictions';

export type TimedAction =
  /** `typeLine` / `half`: the half being cast of a split, adventurer or Room card, or the back face (its own type and flash decide the timing); `part`: the same, already worked out. */
  | { kind: 'cast'; typeLine?: string; half?: number; part?: SpellPart }
  | { kind: 'land' }
  | { kind: 'activate'; index: number; face?: number };

/**
 * Why nothing else is done while a question stands, in words that say what to do. During a declaration nobody has priority
 * (508.1, 509.1; it comes right after, 508.2, 509.2), so the player whose declaration it is is told to make it, or declare nothing.
 */
export function questionFirst(pending: unknown, seat?: SeatId): string {
  const p = pending as { kind?: string; seat?: SeatId; ask?: { key?: string } } | undefined;
  const key = p?.kind === 'combat' && p.seat === seat ? p.ask?.key ?? '' : '';
  return key.startsWith('block') ? 'Choose your blocks first, or declare none; you can respond after'
    : key.startsWith('attack') ? 'Choose your attackers first, or attack with nobody; you can respond after' : 'Answer the question first';
}

export interface TimingState {
  stack: StackState;
  pending?: unknown;
  cleanupAgain?: boolean;
}

const isMain = (step: TableState['step']) => step === 'main1' || step === 'main2';

function kw(b: CardBehaviour | null, face: number, name: string): boolean {
  return !!b?.faces[face]?.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === name);
}

/** Has the card flash, printed or given ("you may cast spells as though they had flash")? */
export function hasFlash(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, withoutOffering = false, /** 601.3b, 709.3b, 712.8c: the part of the card that is cast (a half, a back face; bestowed: an Aura, not a creature spell). */ part?: SpellPart): boolean {
  const card = view.table.cards[iid];
  if (!card) return false;
  const def = view.table.defs[card.defId];
  // (Cast face down it has none of its card's abilities, 708.4.)
  const b = part && part.face === undefined ? null : behaviourOf(card.copyOf ?? card.defId), face = part?.face ?? 0;
  // (Only the part cast: flash on a back face or on the other half gives this one none.)
  if (kw(b, face, 'flash') || /^flash\b/im.test(part?.text ?? def?.faces?.[0]?.oracleText ?? halvesOf(def)?.[0].text ?? def?.oracleText ?? '')) return true;
  // 702.48a: with something to offer, a spell with offering may be cast any time you could cast an instant.
  if (!withoutOffering && kw(b, face, 'offering') && offeringChoices(view, behaviourOf, seat, iid, charsFor(view, behaviourOf)).length) return true;
  const real = objInfo(view.table, iid);
  if (!real) return false;
  const me = part ? { ...real, ...partInfo(part) } : real;
  return liveStatics(view, behaviourOf).some((s) => s.effect.kind === 'cast_as_though_flash' && s.controller === seat
    && (s.effect.who === 'you' || s.effect.who === 'each_player')
    && fitsObject({ ...s.effect.what, quantifier: 'a', zone: undefined, noun: undefined }, me, { controller: seat, sourceIid: s.sourceIid }) !== false);
}

/** Lands `seat` may still play this turn (305.2): one, plus "an additional land" effects. */
export function landsLeft(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): number {
  const { table, overlay } = view;
  const mem = overlay.memory?.turn === table.turn ? overlay.memory : undefined;
  const played = (mem?.events ?? []).filter((e) => e.kind === 'land_played' && e.seat === seat).length;
  const extra = liveStatics(view, behaviourOf)
    .filter((s) => s.effect.kind === 'extra_land' && (s.effect.who === 'each_player' || (s.controller === seat && s.effect.who === 'you')))
    .reduce((n, s) => n + (s.effect.kind === 'extra_land' ? s.effect.amount : 0), 0);
  // "You may play an additional land this turn" from a resolved spell or ability.
  const granted = (overlay.playerEffects ?? []).filter((e) => e.seat === seat).reduce((n, e) => n + (e.extraLands ?? 0), 0);
  return 1 + extra + granted - played;
}

/** The turn-memory key of one activated ability of one permanent (this time on the battlefield), for "activate only once each turn". */
export function activationKey(view: EngineView, iid: string, face: number, index: number): string {
  return `act:${iid}:${view.overlay.entered?.[iid]?.seq ?? 0}:${face}:${index}`;
}

/** How often this "only once each turn" ability was activated this turn (the second time and on are kept beside the first as `key#2`…). */
export function activationsThisTurn(view: EngineView, key: string): number {
  const m = view.overlay.memory;
  if (!m || m.turn !== view.table.turn || !m.fired[key]) return 0;
  let n = 1;
  while (m.fired[`${key}#${n + 1}`]) n++;
  return n;
}

/** How often an "only once each turn" ability may be activated each turn: once, unless a static says more ("can boast twice", 702.142a). */
export function activationsAllowed(view: EngineView, behaviourOf: BehaviourOf, iid: string, ability: Extract<Ability, { kind: 'activated' }>): number {
  if (!ability.keyword) return 1;
  const more = liveStatics(view, behaviourOf).filter((s) => s.effect.kind === 'activate_more' && s.effect.keyword === ability.keyword && s.certain && (s.effect.during !== 'your_turn' || view.table.activeSeat === s.controller));
  const me = more.length ? charsFor(view, behaviourOf)(iid) : null;
  return Math.max(1, ...(me ? more.map((s) => (s.effect.kind === 'activate_more' && covers(s.effect.what, me, s) === true ? s.effect.times : 1)) : []));
}

/** Does an "Activate only if …" restriction hold now (602.5b)? null = the engine can't tell. */
export function restrictionHolds(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, ability: Extract<Ability, { kind: 'activated' }>, x?: number): boolean | null {
  if (ability.restriction === undefined) return true;
  // A restriction about X ("X can't be 0") waits for X: before it's chosen there is nothing to refuse.
  if (x === undefined && JSON.stringify(ability.restriction).includes('"X"')) return true;
  const memory = view.overlay.memory?.turn === view.table.turn ? view.overlay.memory : { turn: view.table.turn, events: [], fired: {}, seen: {} };
  return evalCondition(ability.restriction, { table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory, infoOf: charsFor(view, behaviourOf), ...(x !== undefined ? { cast: { x } } : {}) });
}

/** Where a permanent remembers that one of its power-up abilities was activated (702.193a). */
export const powerUpKey = (face: number, index: number) => `powerup:${face}:${index}`;
/** Where a permanent remembers that one of its exhaust abilities was activated (702.177a). */
export const exhaustKey = (face: number, index: number) => `exhaust:${face}:${index}`;

/**
 * 702.193a: what a power-up ability's cost is reduced by during the turn its permanent entered: that permanent's
 * mana cost ("{2}{G}"), or null when nothing comes off.
 */
export function powerUpOff(view: EngineView, iid: string, ability: Extract<Ability, { kind: 'activated' }>): string | null {
  if (ability.keyword !== 'power-up' || view.overlay.entered?.[iid]?.turn !== view.table.turn) return null;
  const card = view.table.cards[iid];
  const def = card ? view.table.defs[card.copyOf ?? card.defId] : undefined;
  const off = def?.faces?.[card!.faceIndex] && 'manaCost' in (def.faces[card!.faceIndex] as object) ? ((def.faces[card!.faceIndex] as { manaCost?: string }).manaCost ?? def.manaCost) : def?.manaCost;
  const full = ability.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
  return !off || !full || /\{X\}/.test(full + off) ? null : off;
}

/**
 * What an activated ability's mana costs right now, when that differs from what is printed (602.2b, 601.2f): its
 * mana cost plus every increase, then minus every reduction, whoever makes them: "this ability costs {1} less to
 * activate for each …" of its own, other permanents ("activated abilities of artifact tokens you control cost {1}
 * less to activate": a `cost_change` whose `what` is an ability, judged by the ability's source) and power-up the
 * turn its permanent entered. Never below zero. `x`: the X chosen. A change the engine can't apply is said, to be
 * paid by hand. Null when nothing changes.
 */
export function activationTotal(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, ability: Extract<Ability, { kind: 'activated' }>, x = 0): { mana: string; why: string } | null {
  const full = ability.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
  const parts = parseCost(full || '{0}', x);
  const infoOf = charsFor(view, behaviourOf);
  const changes: { sign: 1 | -1; n: number; words: (n: number) => string }[] = [];
  const byHand: string[] = [];
  // Its own words.
  const cc = ability.costChange;
  const m = cc?.delta.match(/^([+-])\{(\d+)\}$/);
  if (cc && m && full) {
    const env = { table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory: view.overlay.memory, infoOf, cast: { x } };
    const per = cc.condition !== undefined && evalCondition(cc.condition, env) !== true ? 0 : cc.per === undefined ? 1 : evalAmount(cc.per, env);
    const plus = m[1] === '+';
    if (per && per > 0) changes.push({ sign: plus ? 1 : -1, n: Number(m[2]) * per, words: (n) => `it costs {${n}} ${plus ? 'more' : 'less'} to activate` });
  }
  // Other permanents.
  const src = infoOf(iid) ?? objInfo(view.table, iid);
  const onBattlefield = view.table.players.some((p) => p.zones.battlefield.includes(iid));
  for (const s of src ? liveStatics(view, behaviourOf) : []) {
    const e = s.effect;
    if (e.kind !== 'cost_change' || e.what.noun !== 'ability' || (e.what.abilityKind && e.what.abilityKind !== 'activated')) continue;
    if (e.who === 'opponent' ? s.controller === seat : e.who !== 'any' && s.controller !== seat) continue;
    if ((e.what.zone ?? 'battlefield') === 'battlefield' && !onBattlefield) continue;
    const env = { table: view.table, overlay: view.overlay, controller: s.controller, sourceIid: s.sourceIid, memory: view.overlay.memory, infoOf };
    if (fitsObject({ ...e.what, quantifier: e.what.quantifier === 'this' ? 'this' : 'a', noun: undefined, abilityKind: undefined, zone: undefined }, src!, { controller: s.controller, sourceIid: s.sourceIid }) !== true) continue;
    if (e.condition !== undefined && evalCondition(e.condition, env) !== true) continue;
    const from = s.sourceName ?? publicName(view.table, s.sourceIid, 'an effect');
    const d = e.delta.match(/^([+-])\{(\d+)\}$/);
    const per = e.per === undefined ? 1 : evalAmount(e.per, { ...env, context: { iid, player: seat } });
    if (!d || per === null || e.extraCosts?.length || e.minimum) { byHand.push(`${from} changes what it costs to activate — work that part out by hand`); continue; }
    if (Number(d[2]) * per > 0) changes.push({ sign: d[1] === '+' ? 1 : -1, n: Number(d[2]) * per, words: (n) => `${d[1] === '+' ? '+' : '−'} ${n} (${from})` });
  }
  const why: string[] = [];
  for (const c of changes) if (c.sign > 0) { parts.generic += c.n; why.push(c.words(c.n)); }
  for (const c of changes) {
    if (c.sign > 0) continue;
    const off = Math.min(parts.generic, c.n);
    if (off) { parts.generic -= off; why.push(c.words(off)); }
  }
  // (118.7c: generic from generic, each colour from that colour, the excess from generic.)
  const power = powerUpOff(view, iid, ability);
  if (power) { reduceBy(parts, power); why.push(`power-up — it entered this turn, so its cost is reduced by its mana cost ${power}`); }
  return why.length || byHand.length ? { mana: partsText(parts), why: [...why, ...byHand].join(', ') } : null;
}

/**
 * 113.6: where an activated ability works. The battlefield unless the record names another zone; an ability that
 * discards or returns its own card from a hand or graveyard works there (113.6m), also when no zone was written down.
 */
function worksFrom(a: Extract<Ability, { kind: 'activated' }>): string {
  if (a.zone) return a.zone;
  const own = (p: object) => (p as { what?: { quantifier?: string } }).what?.quantifier === 'this';
  if (a.costs.some((c) => c.kind === 'discard' && own(c))) return 'hand';
  return a.effects.some((e) => e.kind === 'return_from_graveyard' && own(e)) ? 'graveyard' : 'battlefield';
}

/**
 * Why this ability can't be activated now whatever the timing: its card isn't on the battlefield
 * where the ability works (113.6), or (602.5b) its "Activate only if …" doesn't hold, or it's "activate only once each turn" and was used. Null when it can (or the engine
 * can't tell: then the player is asked as they activate it).
 */
export function activationProblem(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, face: number, index: number, ability: Extract<Ability, { kind: 'activated' }>, name = 'This ability', x?: number): string | null {
  if (worksFrom(ability) === 'battlefield' && !view.table.players.some((p) => p.zones.battlefield.includes(iid))) return `${name}: that ability works only while it is on the battlefield (113.6)`;
  const used = ability.oncePerTurn ? activationsThisTurn(view, activationKey(view, iid, face, index)) : 0;
  if (used) {
    const allowed = activationsAllowed(view, behaviourOf, iid, ability);
    if (used >= allowed) return allowed > 1 ? `${name}: activate only ${allowed} times each turn (602.5b)` : `${name}: activate only once each turn (602.5b)`;
  }
  // 903.4f: a number read from a commander's color identity is undefined with no commander: a cost that asks for it can't be paid.
  if (ability.costs.some((c) => c.kind === 'pay_life' && typeof c.amount === 'object' && 'ref' in c.amount && c.amount.ref === 'commander_identity_colors') && !hasCommander(view.table, seat)) return `${name}: you have no commander, so its cost can't be paid (903.4f)`;
  if (ability.restriction !== undefined && restrictionHolds(view, behaviourOf, seat, iid, ability, x) === false) return `${name}: activate only if ${conditionWords(ability.restriction)} (602.5b)`;
  // 702.177a: an exhaust ability is activated only once (for as long as the permanent stays the same object).
  if (ability.keyword === 'exhaust' && view.table.cards[iid]?.chosen?.[exhaustKey(face, index)]) return `${name}: an exhaust ability can be activated only once (702.177a)`;
  // 702.193a: a power-up ability is activated only once (for as long as the permanent stays the same object).
  if (ability.keyword === 'power-up') {
    if (view.table.cards[iid]?.chosen?.[powerUpKey(face, index)]) return `${name}: a power-up ability can be activated only once (702.193a)`;
    if (view.overlay.noPowerUpTurn === view.table.turn) return `${name}: power-up abilities can't be activated this turn`;
  }
  return null;
}

/** Why `seat` can't do this right now (one line, with the rule), or null when they can. */
export function timingProblem(view: EngineView, rules: TimingState, behaviourOf: BehaviourOf, seat: SeatId, iid: string, what: TimedAction): string | null {
  const { table } = view;
  const step = table.step;
  if (step === undefined) return null; // the engine isn't running the turn
  const card = table.cards[iid];
  if (!card) return null;
  const b = what.kind === 'activate' ? withAllGranted(view, behaviourOf, iid, behaviourOf(card.copyOf ?? card.defId)) : behaviourOf(card.copyOf ?? card.defId);
  const face = what.kind === 'activate' ? what.face ?? card.faceIndex : 0;
  // The part of the card being cast (709.3b, 712.8c): a half, or the back face of a double-faced card.
  const def0 = table.defs[card.defId];
  const part = what.kind !== 'cast' ? undefined : what.part ?? (what.half === undefined ? undefined : def0?.faces?.length ? spellPart(def0, { back: what.half === 1 }) : spellPart(def0, { half: what.half as 0 | 1 }));
  const ability = what.kind === 'activate' ? b?.faces[face]?.abilities[what.index] : undefined;
  // 101.2: a "can't" rule comes first ("your opponents can't cast spells during your turn", "its
  // activated abilities can't be activated"): said with the card that makes it.
  const barred = what.kind === 'cast' ? castVerdict(view, behaviourOf, seat, iid, undefined, part).refuse : what.kind === 'activate' ? activateVerdict(view, behaviourOf, seat, iid, ability).refuse : undefined;
  if (barred) return barred;
  // 708.2: a face-down permanent has no abilities to activate.
  if (what.kind === 'activate' && card.faceDown && ability?.kind !== 'activated' && table.players.some((p) => p.zones.battlefield.includes(iid))) return 'A face-down permanent has no abilities (708.2): turn it face up first';
  // 602.5b: "Activate only if …", "activate only once each turn" (mana abilities too).
  if (what.kind === 'activate' && ability?.kind === 'activated') {
    const p = activationProblem(view, behaviourOf, seat, iid, face, what.index, ability, b?.name);
    if (p) return p;
  }
  // 605.1 with 602.5d: a timing restriction written on a mana ability ("activate only as a sorcery") still applies.
  if (ability?.kind === 'activated' && ability.isManaAbility && ability.timing === 'sorcery' && (seat !== table.activeSeat || !isMain(step) || rules.stack.items.length > 0 || rules.stack.pendingTriggers.length > 0)) return 'Activate only as a sorcery: your main phase, with the stack empty (602.5d)';
  if (ability?.kind === 'activated' && ability.isManaAbility) return null; // 605.3a: the player's word
  if (rules.pending) return questionFirst(rules.pending, seat);
  if (step === 'untap') return 'Nobody gets priority in the untap step (502.4)';
  if (step === 'cleanup' && !rules.cleanupAgain) return 'Nobody gets priority in the cleanup step (514.3)';
  if (rules.stack.priority !== seat) return 'Wait until you have priority (117)';
  // 702.61a: while a spell with split second is on the stack, no other spells and no abilities that aren't mana abilities.
  const split = what.kind === 'land' ? null : splitSecondOnStack(table, rules.stack, behaviourOf);
  if (split) return `${split} has split second: no spells or abilities until it resolves (702.61a)`;

  const mine = seat === table.activeSeat;
  const empty = rules.stack.items.length === 0 && rules.stack.pendingTriggers.length === 0;
  const sorcery = (rule: string): string | null => {
    if (!mine) return `Only on your turn (${rule})`;
    if (!isMain(step)) return `Only in a main phase (${rule})`;
    if (!empty) return `Only when the stack is empty (${rule})`;
    return null;
  };

  if (what.kind === 'land') {
    const p = sorcery('305.1');
    if (p) return p;
    if (landsLeft(view, behaviourOf, seat) <= 0) {
      const mem = view.overlay.memory?.turn === table.turn ? view.overlay.memory : undefined;
      const played = (mem?.events ?? []).filter((e) => e.kind === 'land_played' && e.seat === seat).length;
      return played > 1 ? 'You already played all the lands you may play this turn (305.2)' : 'You already played your land this turn (305.2)';
    }
    return null;
  }
  if (what.kind === 'cast') {
    const def = table.defs[card.defId];
    const typeLine = what.typeLine ?? part?.typeLine ?? charsFor(view, behaviourOf)(iid)?.typeLine ?? def?.typeLine ?? '';
    if (/\bInstant\b/.test(typeLine.split(' — ')[0])) return null; // 117.1a
    if (hasFlash(view, behaviourOf, seat, iid, false, part)) return null; // 702.8a
    // (The rule of its own type: an artifact creature or an enchantment creature is a creature spell first.)
    const kinds = typeLine.split(' — ')[0];
    return sorcery(([['Sorcery', '307.1'], ['Creature', '302.1'], ['Planeswalker', '306.1'], ['Battle', '310.1'], ['Enchantment', '303.1']] as const).find(([t]) => new RegExp(`\\b${t}\\b`).test(kinds))?.[1] ?? '301.1');
  }
  // 702.49a: ninjutsu, once blockers are declared, with an unblocked attacker of yours.
  if (ability?.kind === 'activated' && ability.keyword === 'ninjutsu') {
    if (!['declare_blockers', 'combat_damage', 'end_of_combat'].includes(step)) return 'Only after blockers are declared (702.49a)';
    const combat = view.overlay.combat;
    if (!combat?.attackers.some((a) => !a.blocked && table.cards[a.iid]?.controller === seat)) return 'You need an unblocked attacker to return (702.49a)';
    return null;
  }
  if (ability?.kind === 'activated') {
    const loyalty = ability.costs.some((c) => c.kind === 'loyalty');
    if (loyalty) {
      const used = loyaltyUsedThisTurn(view, iid);
      const allowed = loyaltyAllowance(view, behaviourOf, seat);
      if (used >= allowed) return `${publicName(table, iid, 'This planeswalker')} has already used ${allowed > 1 ? `${allowed} loyalty abilities` : 'a loyalty ability'} this turn (606.3)`;
    }
    // "You may activate her loyalty abilities any time you could cast an instant" (while the static says so).
    const anyTime = loyalty && loyaltyAnyTime(view, behaviourOf, seat, iid);
    if (ability.timing === 'sorcery' || (loyalty && !anyTime)) return sorcery(loyalty ? '606.3' : '602.5d');
  }
  return null;
}

/** "You may activate her loyalty abilities any time you could cast an instant": does a static say so for this planeswalker now? */
export function loyaltyAnyTime(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): boolean {
  const me = charsFor(view, behaviourOf)(iid);
  return !!me && liveStatics(view, behaviourOf).some((s) => s.effect.kind === 'activate_loyalty_as_though_flash' && s.certain && s.controller === seat && covers(s.effect.what, me, s) === true);
}

/** How many loyalty abilities this planeswalker (this time on the battlefield) activated this turn (606.3). */
export function loyaltyUsedThisTurn(view: EngineView, iid: string): number {
  const u = view.overlay.loyaltyUsed?.[iid];
  const entered = view.overlay.entered?.[iid]?.seq ?? 0;
  return u && u.turn === view.table.turn && u.entered === entered ? u.n : 0;
}

/**
 * 606.3: once each turn per planeswalker, or twice with Oath of Teferi ("you may activate the loyalty
 * abilities of planeswalkers you control twice each turn rather than only once"). The Chain Veil's
 * one more activation is done by hand.
 */
export function loyaltyAllowance(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): number {
  const twice = view.table.players.flatMap((p) => p.zones.battlefield).some((x) => {
    const c = view.table.cards[x];
    // (708.2, 613.1f: not while it is face down or has lost its abilities.)
    return c?.controller === seat && !c.faceDown && !charsFor(view, behaviourOf)(x)?.noAbilities && /activate the loyalty abilities of planeswalkers you control twice each turn/i.test(view.table.defs[c.copyOf ?? c.defId]?.oracleText ?? '');
  });
  return twice ? 2 : 1;
}
