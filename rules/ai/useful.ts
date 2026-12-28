/**
 * "Would this do anything right now?" — the computer's check before it pays for an effect (an activated
 * ability, a non-permanent spell, a "you may pay …" or an "unless you pay …"). Pure; nothing is applied.
 *
 * Built from the engine's own evaluation, never from card names:
 *   - which objects a description fits: the engine's count (`evalAmount({ countOf })`, rules/engine/conditions.ts),
 *     which runs the one object matcher (`fitsObject`, rules/engine/objects.ts) on the characteristics after
 *     layers (`charsFor`, with "entered this turn", tapped, colours, counters…);
 *   - whether an "if …" holds: `evalCondition` (rules/engine/conditions.ts);
 *   - a library search: `searchCandidates` (rules/engine/search.ts), only when every card of the library is known.
 * Targets themselves are the caller's (`targetCheck`, rules/engine/live.ts): this check looks at the
 * board the effects would act on.
 *
 * The verdict is one of: the effect certainly does nothing now (a reason in words), or it may do something.
 * Whatever the check can't judge (an effect kind it doesn't know, a description the matcher can't decide,
 * "that creature", a hidden library) counts as useful: it never blocks what it doesn't understand.
 * A sequence of effects is useless only when every one of them does nothing.
 */
import { defManaValue } from '@/rules/engine/halves';
import type { SeatId, TableState } from '@/game/types';
import type { Amount, Condition, Cost, Effect, ObjectSpec, Who } from '@/rules/behaviour/types';
import type { CharsOf } from '@/rules/engine/characteristics';
import { evalAmount, evalCondition, type CondEnv } from '@/rules/engine/conditions';
import type { EngineView } from '@/rules/engine/run';
import { fitsObject, objInfo } from '@/rules/engine/objects';
import { searchCandidates } from '@/rules/engine/search';
import { isPlaceholder } from '@/game/view';

export interface UsefulCtx {
  /** The table as the computer's seat sees it, placeholders included (sizes of hidden zones). */
  view: TableState;
  /** The engine's view without placeholders (what the matcher can read). */
  ev: EngineView;
  /** Characteristics after layers (`charsFor(ev, behaviourOf)`). */
  chars: CharsOf;
  /** Who controls the effect ("you"). */
  seat: SeatId;
  /** The source of the effect (the permanent whose ability it is, the spell's card). */
  sourceIid: string | null;
  /**
   * The costs paid to get here. A cost that moves cards (sacrifice, discard, exile, mill, return to hand) may
   * put the very card into a zone a later effect looks at: such zones are then not judged (useful).
   */
  costs?: Cost[];
  /** May this seat still play a land this turn? (Unknown when left out.) */
  landPlay?: () => boolean;
}

/** Quantifiers whose objects are "any that fit" (each, a, up to, target…): none fitting → nothing to act on. */
const COUNTABLE = new Set(['each', 'another_each', 'a', 'another', 'target', 'up_to_target', 'another_target', 'up_to_another_target', 'any_number_target', 'up_to', 'any_number', 'one_or_more', 'chosen']);
/** Effects whose whole work is done to the objects of `what` (nothing fits → nothing happens). */
const ON_OBJECTS = new Set(['add_counters', 'pump', 'grant', 'destroy', 'exile', 'bounce', 'regenerate', 'phase_out', 'transform', 'gain_control', 'becomes', 'turn_face_up', 'turn_face_down', 'exile_if_dies', 'remove_from_combat', 'return_from_graveyard', 'move', 'random_counter']);
const HIDDEN_ZONES = new Set(['library', 'hand']);
const MOVING_COSTS = new Set(['sacrifice', 'discard', 'exile', 'mill', 'return_to_hand']);

const isSpec = (x: unknown): x is ObjectSpec => !!x && typeof x === 'object' && typeof (x as { quantifier?: unknown }).quantifier === 'string';

export function condEnv(cx: UsefulCtx): CondEnv {
  return { table: cx.ev.table, overlay: cx.ev.overlay, controller: cx.seat, sourceIid: cx.sourceIid, ...(cx.ev.overlay.memory ? { memory: cx.ev.overlay.memory } : {}), infoOf: cx.chars };
}

/**
 * Does this condition hold with `iid` as "that creature" / "it" ("destroy target creature if its mana value is 2 or
 * less"), or about its own board, by the engine's own evaluation? Null: it is about something else, or the engine can't tell.
 */
export function holdsFor(c: Condition, iid: string, cx: UsefulCtx): boolean | null {
  // (What it controls itself, "if you control three or more artifacts", is the same whatever the target.)
  if (!aboutThat(c) && !(typeof c !== 'string' && c.kind === 'controls' && c.who === 'you')) return null;
  try { return evalCondition(c, { ...condEnv(cx), context: { iid } }); } catch { return null; }
}
const aboutThat = (c: Condition) => JSON.stringify(c).includes('"quantifier":"that"');

/** What this effect does with `iid` as its target: an "if" about the target replaced by the part that would happen to it. */
export function actsOn(e: Effect, iid: string, cx: UsefulCtx): Effect[] {
  if (e.kind !== 'if') return [e];
  const holds = holdsFor(e.condition as Condition, iid, cx);
  return holds === null ? [e] : (holds ? e.then : e.else ?? []).flatMap((x) => actsOn(x, iid, cx));
}

function liveSeats(cx: UsefulCtx): SeatId[] {
  return cx.view.players.filter((p) => !p.lost).map((p) => p.seat);
}

/** The players a `Who` names, when it names them without a choice; null: chosen later or about another object. */
export function seatsOf(who: Who | undefined, cx: UsefulCtx): SeatId[] | null {
  const live = liveSeats(cx);
  switch (who ?? 'you') {
    case 'you': return [cx.seat];
    case 'each_opponent': return live.filter((s) => s !== cx.seat);
    case 'each_player': return live;
    case 'each_other_player': return live.filter((s) => s !== cx.seat);
    default: return null;
  }
}

/** The seats whose zone a description looks in (controller / owner words), all live seats when it doesn't say. */
function zoneSeats(spec: ObjectSpec, cx: UsefulCtx): SeatId[] | null {
  const live = liveSeats(cx);
  const whose = spec.controller ?? spec.owner;
  if (!whose || whose === 'any') return live;
  if (whose === 'you') return [cx.seat];
  if (whose === 'opponent') return live.filter((s) => s !== cx.seat);
  return null;
}

/** The cards in graveyards that fit a description, whoever's they are. */
export const inYards = (spec: ObjectSpec, cx: Pick<UsefulCtx, 'view' | 'seat'>): string[] => cx.view.players.flatMap((p) => p.zones.graveyard).filter((i) => {
  const o = cx.view.cards[i] ? objInfo(cx.view, i) : null;
  return !!o && fitsObject({ ...spec, quantifier: 'a', zone: undefined, owner: undefined, controller: undefined, noun: undefined }, o, { controller: cx.seat }) !== false;
});

/**
 * How many objects fit `spec` now, by the engine's own count; null when it can't tell (a quantifier about a
 * particular object, a hidden zone that isn't empty, a description the matcher can't decide).
 */
export function fittingCount(spec: ObjectSpec, cx: UsefulCtx): number | null {
  if (!COUNTABLE.has(spec.quantifier)) return null;
  if (spec.zones) return spec.zones.every((z) => fittingCount({ ...spec, zones: undefined, zone: z }, cx) === 0) ? 0 : null;
  const zone = spec.zone ?? 'battlefield';
  if (zone === 'stack') return null;
  // "With total mana value 3 or less": each of them has that much or less, and that is all that matters for "none at all".
  const total = spec.totalManaValue;
  if (total) return fittingCount({ ...spec, totalManaValue: undefined, ...(total.op === '<=' && typeof total.value === 'number' ? { stats: [...(spec.stats ?? []), { stat: 'mana_value', op: '<=', value: total.value }] } : {}) } as ObjectSpec, cx) === 0 ? 0 : null;
  // A cost that moves cards can feed the zone this effect looks in (sacrifice a creature: return a creature card).
  if (zone !== 'battlefield' && (cx.costs ?? []).some((c) => MOVING_COSTS.has(c.kind) || c.kind === 'one_of')) return null;
  if (HIDDEN_ZONES.has(zone)) {
    const seats = zoneSeats(spec, cx);
    if (!seats) return null;
    const raw = seats.flatMap((s) => cx.view.players[s]?.zones[zone as 'library' | 'hand'] ?? []);
    if (!raw.length) return 0;
    // Only what the computer can see: its own hand (never a library, never another player's hand).
    if (zone !== 'hand' || seats.length !== 1 || seats[0] !== cx.seat || raw.some(isPlaceholder)) return null;
  }
  // "Creatures target player controls": not known whose, but none at all is none.
  if (/^(?:target_player|target_opponent|that_player)$/.test(String(spec.controller))) return fittingCount({ ...spec, controller: undefined }, cx) === 0 ? 0 : null;
  const quantifier = /another/.test(spec.quantifier) ? 'another' : 'a';
  // (Not about one object: how many to choose, and the "or a player" part. "Target … or player" can always hit a player.)
  if (spec.orPlayer) return null;
  // (702.18a: nothing with shroud is a target, its own included.)
  const seen = zone === 'battlefield' && /target/.test(spec.quantifier) && !spec.lacksKeyword ? { lacksKeyword: 'shroud' } : {};
  const n = evalAmount({ countOf: { ...spec, ...seen, quantifier, count: undefined, min: undefined, countAmount: undefined } as ObjectSpec }, condEnv(cx));
  // "Of the chosen type", not chosen yet: none of any type is none.
  if (n === null && spec.ofChosen) return fittingCount({ ...spec, ofChosen: undefined }, cx) === 0 ? 0 : null;
  return n;
}

/** A number the engine counts now ("for each Elf you control") that is 0; false for one an earlier part of the same effect, or a cost, still makes. */
function countsNone(a: Amount | undefined, cx: UsefulCtx): boolean {
  if (a === undefined || (typeof a === 'object' && /"ref"|"quantifier":"(?:this|that|one_of_those|chosen_this_way)"/.test(JSON.stringify(a)))) return false;
  if (typeof a === 'object' && (cx.costs ?? []).some((c) => MOVING_COSTS.has(c.kind) || c.kind === 'one_of')) return false;
  return amountNow(a, cx) === 0;
}

/** A number the effect uses, when the engine knows it now (null: X, or something only the resolution knows). */
export function amountNow(a: Amount | undefined, cx: UsefulCtx): number | null {
  if (a === undefined) return null;
  if (typeof a === 'number') return a;
  // X is chosen as it is cast or activated (107.3): not known before (the engine would read a permanent's own cast X).
  if (a === 'X' || JSON.stringify(a).includes('"X"')) return null;
  try { return evalAmount(a, condEnv(cx)); } catch { return null; }
}

/** The raw size of these seats' zone (placeholders counted: a hidden card is still a card). */
function zoneSize(seats: SeatId[], zone: 'library' | 'hand' | 'graveyard', cx: UsefulCtx): number {
  return seats.reduce((n, s) => n + (cx.view.players[s]?.zones[zone]?.length ?? 0), 0);
}

/**
 * Why this effect certainly does nothing right now, in words; null when it may do something (or the check
 * can't tell).
 */
export function doesNothing(e: Effect, cx: UsefulCtx): string | null {
  try { return nothingOf(e, cx); } catch { return null; }
}

function nothingOf(e: Effect, cx: UsefulCtx): string | null {
  const none = (spec: ObjectSpec, words: string) => (fittingCount(spec, cx) === 0 ? words : null);
  switch (e.kind) {
    case 'add_counters': {
      if (amountNow(e.amount, cx) === 0) return 'no counters to put';
      return isSpec(e.what) ? none(e.what, 'nothing to put the counters on') : null;
    }
    case 'pump': {
      if (amountNow(e.power, cx) === 0 && amountNow(e.toughness, cx) === 0) return 'a +0/+0 change';
      return none(e.what, 'nothing to pump');
    }
    case 'grant': return none(e.what, 'nothing to give it to');
    case 'untap': case 'tap': {
      const want = e.kind === 'untap' ? 'tapped' : 'untapped';
      const what = e.what;
      if (what.quantifier === 'this') {
        const c = cx.sourceIid ? cx.view.cards[cx.sourceIid] : undefined;
        if (!c || !cx.view.players.some((p) => p.zones.battlefield.includes(cx.sourceIid!))) return null;
        return (e.kind === 'untap' ? !c.tapped : c.tapped) ? `it is already ${e.kind === 'untap' ? 'untapped' : 'tapped'}` : null;
      }
      if (fittingCount(what, cx) === 0) return `nothing to ${e.kind}`;
      // Every object it could act on is already in that state ("untap each creature you control" with all untapped).
      const states = what.is ?? [];
      // One of mine to untap, one of theirs to tap: the other way round does nothing for it.
      if (!what.controller && /target/.test(what.quantifier) && fittingCount({ ...what, controller: e.kind === 'untap' ? 'you' : 'opponent', is: [...states, want] }, cx) === 0) return `none of ${e.kind === 'untap' ? 'mine' : 'theirs'} to ${e.kind}`;
      if (states.includes(want === 'tapped' ? 'untapped' : 'tapped')) return `nothing ${want} to ${e.kind}`;
      return fittingCount({ ...what, is: [...states, want] }, cx) === 0 ? `every one is already ${e.kind === 'untap' ? 'untapped' : 'tapped'}` : null;
    }
    case 'remove_counters': {
      if (fittingCount(e.what, cx) === 0) return 'nothing to remove counters from';
      return e.counter && e.counter !== 'any' && fittingCount({ ...e.what, hasCounter: e.counter }, cx) === 0 ? `no ${e.counter} counters to remove` : null;
    }
    case 'move_counters': {
      if (fittingCount(e.from, cx) === 0) return 'nothing to move counters from';
      if (/^(?:that|this)$/.test(e.from.quantifier)) return null;
      const named = typeof e.counter === 'string' && e.counter !== 'any' ? { hasCounter: e.counter } : {};
      return 'hasCounter' in named && fittingCount({ ...e.from, ...named }, cx) === 0 ? `no ${e.counter} counters to move` : null;
    }
    case 'damage': {
      if (amountNow(e.amount, cx) === 0) return 'no damage';
      return isSpec(e.to) ? none(e.to, 'nothing to deal the damage to') : null;
    }
    // The card worth more than what is given up (mine), or less than what they lose (theirs), by mana value.
    case 'trade_for_card': {
      const mv = (i: string) => defManaValue(cx.view.defs[cx.view.cards[i]?.defId]) ?? 0;
      const fields = cx.view.players.flatMap((p) => p.zones.battlefield).filter((i) => { const o = cx.chars(i); return !!o && fitsObject({ ...e.a, quantifier: 'a' }, o, { controller: cx.seat, sourceIid: cx.sourceIid }) !== false; });
      const yards = inYards(e.b, cx);
      const good = fields.some((x) => { const seat = cx.view.cards[x]?.controller; return yards.some((y) => cx.view.cards[y]?.owner === seat && (seat === cx.seat ? mv(y) > mv(x) : mv(x) > mv(y))); });
      return good ? null : 'no swap worth making';
    }
    case 'fight': return fittingCount(e.a, cx) === 0 || fittingCount(e.b, cx) === 0 ? 'nothing to fight' : null;
    case 'sacrifice': {
      // "Each opponent sacrifices a creature": the objects of those players that fit.
      const seats = seatsOf(e.who, cx);
      // "Sacrifice any number of lands": the computer gives up none.
      if (e.what.quantifier === 'any_number' && e.who === 'you') return 'it would give up nothing';
      if (e.what.quantifier === 'this' || e.what.quantifier === 'that' || !seats) return null;
      // (The description's own "you control" means the sacrificing player: the seats decide whose permanents count.)
      const live = liveSeats(cx);
      const controller = seats.length === 1 && seats[0] === cx.seat ? 'you'
        : !seats.includes(cx.seat) && seats.length === live.length - 1 ? 'opponent'
        : seats.length === live.length ? undefined : null;
      if (controller === null) return null;
      return none({ ...e.what, controller }, 'nothing to sacrifice');
    }
    case 'sacrifice_rest': return none(e.among, 'nothing to sacrifice');
    case 'keyword_action':
      // 701.46a: adapt does nothing with a +1/+1 counter already on it.
      if (e.name === 'adapt' && cx.sourceIid && (cx.view.cards[cx.sourceIid]?.counters?.['+1/+1'] ?? 0) > 0) return 'it has +1/+1 counters already';
      if (!isSpec(e.what)) return null;
      // 701.15: creatures goaded already gain nothing by it.
      if (e.name === 'goad' && ['each', 'target', 'up_to_target', 'any_number_target'].includes(e.what.quantifier)) {
        const n = fittingCount(e.what, cx);
        const free = cx.ev.table.players.flatMap((p) => p.zones.battlefield).filter((i) => cx.view.cards[i]?.controller !== cx.seat && /\bCreature\b/i.test(cx.chars(i)?.typeLine ?? '') && !cx.chars(i)?.goaded);
        if (n !== null && n > 0 && e.what.controller === 'opponent' && !free.length) return 'they are goaded already';
      }
      return none(e.what, `nothing to ${e.name}`);
    case 'create_token': {
      if (countsNone(e.amount, cx)) return 'makes no tokens';
      // A copy of a legendary permanent of its own: one of the two goes (704.5j).
      const of = e.token.copyOf;
      if (!of || e.token.exceptions?.notLegendary || !COUNTABLE.has(of.quantifier)) return null;
      const n = fittingCount(of, cx);
      if (n === 0) return 'nothing to copy';
      const who = seatsOf(e.who, cx);
      return n !== null && who?.length === 1 && who[0] === cx.seat && fittingCount({ ...of, controller: of.controller ?? 'you', supertypes: [...(of.supertypes ?? []), 'legendary'] }, cx) === n ? 'only legendary permanents of mine to copy' : null;
    }
    case 'add_mana': return countsNone(e.amount, cx) ? 'makes no mana' : null;
    case 'draw': {
      const n = amountNow(e.amount, cx);
      if (n === 0) return 'draws no cards';
      const seats = seatsOf(e.who, cx);
      // Drawing from an empty library does nothing but lose the game (704.5b).
      return seats && seats.includes(cx.seat) && seats.length === 1 && zoneSize(seats, 'library', cx) === 0 ? 'my library is empty' : null;
    }
    case 'mill': {
      if (amountNow(e.amount, cx) === 0) return 'mills no cards';
      const seats = seatsOf(e.who, cx);
      return seats && zoneSize(seats, 'library', cx) === 0 ? 'no cards in that library' : null;
    }
    case 'discard': {
      if (e.amount !== 'hand' && amountNow(e.amount, cx) === 0) return 'discards no cards';
      const seats = seatsOf(e.who, cx);
      return seats && zoneSize(seats, 'hand', cx) === 0 ? 'no cards in hand to discard' : null;
    }
    case 'scry': case 'surveil': {
      if (amountNow(e.amount, cx) === 0) return `${e.kind} 0`;
      const seats = seatsOf(e.who, cx);
      return seats && zoneSize(seats, 'library', cx) === 0 ? 'the library is empty' : null;
    }
    case 'dig': case 'reveal_until': {
      const seats = seatsOf(e.who, cx);
      return seats && zoneSize(seats, 'library', cx) === 0 ? 'the library is empty' : null;
    }
    case 'impulse': {
      const seats = seatsOf(e.from, cx);
      return seats && zoneSize(seats, 'library', cx) === 0 ? 'the library is empty' : null;
    }
    case 'search_library': return searchNothing(e, cx);
    case 'cast_free': return hiddenNothing(e, cx);
    case 'shuffle': return null;
    case 'counter_spell': case 'copy_spell': case 'change_targets':
      return (cx.view.rules as { stack?: { items?: unknown[] } } | undefined)?.stack?.items?.length ? null : 'nothing on the stack';
    case 'if': {
      // "If it's a combat …": the computer casts in its main phases.
      const holds = (e.condition as { kind: string }).kind === 'any_combat' && !cx.ev.overlay.combat ? false : evalCondition(e.condition as Condition, condEnv(cx));
      if (holds === true) return seqNothing(e.then, cx) ? `"if" holds, and ${seqNothing(e.then, cx)}` : null;
      if (holds === false) {
        if (!e.else?.length) return 'its condition is false now';
        const w = seqNothing(e.else, cx);
        return w ? `its condition is false, and ${w}` : null;
      }
      // Not known: nothing when neither way does anything.
      const then = seqNothing(e.then, cx);
      return then && (!e.else?.length || seqNothing(e.else, cx)) ? then : null;
    }
    case 'may': {
      // "If you don't, …" may still do something.
      if (e.ifNot?.length) return null;
      const w = seqNothing([...e.effects, ...(e.ifDo ?? [])].filter((x) => x.kind !== 'pay'), cx);
      return w;
    }
    case 'unless_pays': return seqNothing(e.effects, cx);
    case 'repeat': return amountNow(e.times, cx) === 0 ? 'repeated no times' : seqNothing(e.effects, cx);
    case 'reflexive': return seqNothing(e.effects, cx);
    case 'for_each': {
      if (isSpec(e.of)) return fittingCount(e.of, cx) === 0 ? 'nothing to do it for' : null;
      // "Each opponent chooses a card in their graveyard. Exile it": nothing with those graveyards empty.
      const pick = e.of === 'each_opponent' ? e.effects.find((x) => x.kind === 'choose') as { what?: ObjectSpec } | undefined : undefined;
      return pick?.what?.zone === 'graveyard' && zoneSize(liveSeats(cx).filter((x) => x !== cx.seat), 'graveyard', cx) === 0 ? 'no cards in their graveyards' : null;
    }
    case 'gain_life': case 'lose_life': return amountNow(e.amount, cx) === 0 ? 'no life' : null;
    case 'return_from_graveyard': {
      // "Up to X cards, X the number of black permanents that player controls": at most what all opponents have.
      const count = (e.what as { countAmount?: unknown }).countAmount;
      if (count && amountNow(JSON.parse(JSON.stringify(count).replace(/"(?:target_player|target_opponent|that_player)"/g, '"opponent"')), cx) === 0) return 'returns no cards';
      return fittingCount({ ...e.what, zone: e.what.zone ?? 'graveyard' }, cx) === 0 ? 'nothing fits (return from graveyard)' : null;
    }
    case 'choose_modes': return e.modes.length && e.modes.every((m) => seqNothing(m, cx)) ? 'no mode does anything' : null;
    case 'choose_one': return e.options.length && e.options.every((m) => seqNothing(m, cx)) ? 'no option does anything' : null;
    case 'becomes': {
      // A card type for the turn and nothing else ("target permanent becomes an artifact"): nothing the computer makes use of.
      const only = !!e.addTypes?.length && e.duration === 'end_of_turn' && !e.addTypes.some((t) => /creature/i.test(t))
        && [e.power, e.toughness, e.setTypes, e.addSubtypes, e.setSubtypes, e.colors, e.addColors, e.keywords, e.abilities, e.copyOf, e.name].every((x) => x === undefined || (Array.isArray(x) && !x.length)) && !e.loseAbilities;
      if (only) return 'only a card type for the turn';
      // A copy of a card exiled with it ("… with mana value X"): none there, or none of that size.
      if (isSpec(e.copyOf) && e.copyOf.zone === 'exile' && e.copyOf.exiledWith === 'this') {
        const size = e.copyOf.stat?.stat === 'mana_value' && e.copyOf.stat.op === '==' && typeof e.copyOf.stat.value === 'number' ? e.copyOf.stat.value : null;
        const held = exiledWith(cx);
        if (held && !held.some((i) => isPlaceholder(i) || size === null || (defManaValue(cx.view.defs[cx.view.cards[i]?.defId]) ?? size) === size)) return 'no such card is exiled with it';
      }
      return none(e.what, 'nothing fits (becomes)');
    }
    case 'rule': {
      if (e.rule.kind !== 'control') return null;
      const { who } = e.rule, what = e.rule.what;
      // "Each player gains control of all creatures they own" (Homeward Path): only for one of mine somebody else has.
      if (who === 'its_owner') {
        return fittingCount({ ...what, owner: 'you', controller: 'opponent' } as ObjectSpec, cx) === 0 ? 'nobody has one of mine' : null;
      }
      // Giving a permanent away, and nothing else: never.
      return who === undefined || who === 'you' ? null : 'it only gives a permanent away';
    }
    default:
      if (ON_OBJECTS.has(e.kind)) {
        const what = (e as { what?: unknown }).what;
        if (!isSpec(what)) return null;
        // "Move … from exile": the zone it comes from.
        const from = (e as { from?: string }).from;
        const spec = from && !what.zone ? { ...what, zone: from as ObjectSpec['zone'] } : what;
        return fittingCount(spec, cx) === 0 ? `nothing fits (${e.kind.replace(/_/g, ' ')})` : null;
      }
      // Mana, life, tokens, extra turns, anything else: may well do something.
      return null;
  }
}

/** The cards in exile the engine links to the source; null when that can't be told. */
export function exiledWith(cx: UsefulCtx): string[] | null {
  const src = cx.sourceIid;
  // (Asked in the middle of a resolution: what that resolution exiled isn't on the table yet.)
  if (!src || (cx.view.rules as { pending?: unknown } | undefined)?.pending || !cx.view.players.some((p) => p.zones.battlefield.includes(src))) return null;
  const o = cx.ev.overlay;
  const linked = new Set([...(o.hidden?.[src] ? [o.hidden[src]] : []), ...Object.entries(o.exiledWith ?? {}).filter(([, s]) => s === src).map(([i]) => i)]);
  return cx.view.players.flatMap((p) => p.zones.exile).filter((i) => linked.has(i) || cx.view.cards[i]?.chosen?.exiledWith === src || (o.delayed ?? []).some((d) => d.source === src && d.objects.includes(i)));
}

/**
 * "You may play the exiled card" of a permanent that exiled one (hideaway, 702.75a): nothing once that card has left
 * exile, nor with a land there and no land play left (305.2b). What the engine links to the permanent is what counts.
 */
function hiddenNothing(e: Extract<Effect, { kind: 'cast_free' }>, cx: UsefulCtx): string | null {
  const src = cx.sourceIid;
  if (e.what.zone !== 'exile' || (e.what.quantifier !== 'that' && e.what.exiledWith !== 'this') || !src) return null;
  const held = exiledWith(cx);
  if (!held) return null;
  if (!held.length) return 'no card is exiled with it';
  const land = (i: string) => { const c = cx.view.cards[i], d = c && !isPlaceholder(i) ? cx.view.defs[c.defId] : undefined; return /\bLand\b/.test((d?.faces?.[0]?.typeLine ?? d?.typeLine ?? '').split(' // ')[0].split(' — ')[0]); };
  return held.every(land) && (e.mode !== 'play' || cx.landPlay?.() === false) ? 'the card exiled with it is a land it can\u2019t play now' : null;
}

/** A library search: nothing to find in an empty library, or in one whose every card the computer knows and none fits. */
function searchNothing(e: Extract<Effect, { kind: 'search_library' }>, cx: UsefulCtx): string | null {
  if (countsNone(e.countAmount, cx)) return 'searches for no cards';
  if (e.alsoFrom?.length) return null;
  const seats = seatsOf(e.who, cx);
  if (!seats || seats.length !== 1) return null;
  const lib = cx.view.players[seats[0]]?.zones.library ?? [];
  if (!lib.length) return 'the library is empty';
  // The library is hidden: only certain when every card in it is known to this seat.
  if (lib.some((i) => isPlaceholder(i) || !cx.view.cards[i])) return null;
  const got = searchCandidates(cx.ev.table, seats[0], e.what, ['library']);
  return !got.fit.length && !got.unsure.length ? 'no card in the library fits' : null;
}

/** Why every effect of this sequence does nothing (the first reason), or null when one of them may matter. */
export function seqNothing(effects: Effect[], cx: UsefulCtx): string | null {
  if (!effects.length) return null;
  let first: string | null = null;
  for (const e of effects) {
    // "Target opponent": only says who; what is done to them comes next.
    if (e.kind === 'target' && effects.length > 1) continue;
    // "Choose a creature type": what is done with it comes next.
    if (e.kind === 'choose' && e.choice !== 'object' && effects.length > 1) continue;
    // "… for each card exiled this way", after effects that all do nothing: none.
    const w: string | null = first && /"ref":"[a-z_]+_this_way"/.test(JSON.stringify(e)) && e.kind !== 'if' ? first
      // "Put a counter on one of them": of what the effects before it moved or made, which is nothing.
      : first && isSpec((e as { what?: unknown }).what) && ['one_of_those', 'chosen_this_way'].includes((e as { what: ObjectSpec }).what.quantifier) ? first : doesNothing(e, cx);
    if (w === null) return null;
    first ??= w;
  }
  return first;
}

/**
 * The computer's question: is paying for these effects worth it now? `{ useful: false, why }` only when every
 * effect certainly does nothing; anything it can't judge is useful.
 */
export function usefulNow(effects: Effect[], cx: UsefulCtx): { useful: boolean; why: string } {
  const w = seqNothing(effects, cx);
  return w === null ? { useful: true, why: '' } : { useful: false, why: w };
}

/**
 * Why these costs (a spell's additional costs, an ability's) can't be paid now, or would lose the game, in words;
 * null when they may be paid. Sacrifice / tap another / exile / return to hand: something of the payer's must fit;
 * discard: enough other cards in hand; life: never all of it (119.4 lets it be paid, 704.5a then loses the game).
 */
export function costProblem(costs: Cost[] | undefined, cx: UsefulCtx): string | null {
  for (const c of costs ?? []) {
    switch (c.kind) {
      // "Choose a creature you control or reveal a creature card from your hand": one way that can be paid is enough.
      case 'one_of': {
        const why = c.options.map((o) => costProblem(o, cx));
        if (why.length && why.every(Boolean)) return why[0];
        break;
      }
      case 'choose': case 'reveal':
      case 'sacrifice': case 'tap_other': case 'untap_other': case 'return_to_hand': case 'exile': {
        const what = c.what;
        if (!what || what.quantifier === 'this' || what.quantifier === 'that') break;
        const zone = what.zone ?? 'battlefield';
        const spec = { ...what, quantifier: what.quantifier === 'another' ? 'another' : 'a', controller: zone === 'battlefield' ? 'you' : what.controller, ...(zone !== 'battlefield' && !what.owner && !what.controller ? { owner: 'you' } : {}) } as ObjectSpec;
        let n = fittingCount(spec, cx);
        // (The card itself, cast from that zone, is no part of its own cost; escape's "other cards" are counted without it.)
        if (n && spec.quantifier !== 'another' && zone !== 'battlefield' && cx.sourceIid && cx.view.players[cx.seat]?.zones[zone as 'graveyard']?.includes(cx.sourceIid)) n -= 1;
        const need = c.kind === 'exile' && c.amount !== undefined ? amountNow(c.amount, cx) ?? 1 : typeof what.count === 'number' ? what.count : what.quantifier === 'any_number' ? 0 : 1;
        if (n !== null && n < need) return `nothing to ${c.kind.replace(/_/g, ' ')} for its cost`;
        break;
      }
      case 'behold': {
        // 701.4a: one on the battlefield or, by its printed characteristics, in hand.
        const inHand = (cx.view.players[cx.seat]?.zones.hand ?? []).some((i) => { const o = i !== cx.sourceIid && cx.view.cards[i] ? objInfo(cx.view, i) : null; return !!o && fitsObject({ ...c.what, quantifier: 'a', noun: undefined, zone: undefined, controller: undefined }, o, { controller: cx.seat }) !== false; });
        if (!inHand && fittingCount({ ...c.what, quantifier: 'a', controller: 'you' }, cx) === 0) return 'nothing to behold for its cost';
        break;
      }
      case 'discard': {
        if (c.what?.quantifier === 'this') break;
        const n = amountNow(c.amount, cx);
        // ("Discard a land card", retrace: only cards of that type count.)
        const types = c.what?.types ?? [];
        const hand = (cx.view.players[cx.seat]?.zones.hand ?? []).filter((i) => i !== cx.sourceIid && (!types.length || types.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(cx.view.defs[cx.view.cards[i]?.defId]?.typeLine ?? '')))).length;
        if (n !== null && hand < n) return 'not enough cards to discard';
        break;
      }
      case 'pay_life': {
        const n = amountNow(c.amount, cx);
        if (n !== null && n >= (cx.view.players[cx.seat]?.life ?? 0)) return 'the life payment would lose the game';
        break;
      }
    }
  }
  return null;
}

const HARM_KINDS = new Set(['destroy', 'exile', 'damage', 'bounce', 'counter_spell', 'tap', 'gain_control', 'sacrifice', 'lose_life', 'discard', 'mill', 'exile_if_dies', 'remove_from_combat', 'turn_face_down', 'sacrifice_rest']);
const HELP_KINDS = new Set(['untap', 'regenerate', 'return_from_graveyard', 'prevent_damage', 'grant_player', 'gain_life', 'draw']);
const HARM_COUNTERS = /^(-1\/-1|stun|shield_?less|bribery)$/i;

/**
 * Whether an effect helps or harms what it acts on (its target): 'harm', 'help', or null when it can't tell.
 * Looks inside "if", "may", "unless … pays", "for each", "repeat", reflexive triggers and "choose one" (harm wins
 * over help). Harm: destroy, exile, damage, bounce, tap, control, sacrifice, shuffle or move away from the
 * battlefield, -N/-N, -1/-1 or stun counters, "can't attack / block / …", losing abilities or a smaller base
 * size. Help: +N/+N, keywords, +1/+1 counters, untap, regenerate, return from a graveyard, prevention.
 */
export function polarity(e: Effect | undefined): 'help' | 'harm' | null {
  if (!e) return null;
  const all = (xs: (Effect[] | undefined)[]) => {
    const got = xs.flatMap((x) => x ?? []).map(polarity);
    return got.includes('harm') ? 'harm' : got.includes('help') ? 'help' : null;
  };
  switch (e.kind) {
    case 'if': return all([e.then, e.else]);
    case 'may': return all([e.effects, e.ifDo]);
    case 'unless_pays': case 'for_each': case 'repeat': case 'reflexive': return all([e.effects]);
    case 'choose_one': return all(e.options);
    case 'choose_modes': return all(e.modes);
    case 'pump': {
      const n = (a: Amount) => (typeof a === 'number' ? a : null);
      const p = n(e.power), t = n(e.toughness);
      if ((p !== null && p < 0) || (t !== null && t < 0)) return 'harm';
      return p === null && t === null ? null : 'help';
    }
    case 'add_counters': return HARM_COUNTERS.test(e.counter) ? 'harm' : 'help';
    case 'grant': return e.removeAll || (e.remove?.length && !e.keywords.length) ? 'harm' : 'help';
    case 'becomes': {
      if (e.loseAbilities) return 'harm';
      const small = [e.power, e.toughness].some((a) => typeof a === 'number' && a <= 1);
      if (small && !e.addTypes?.length) return 'harm';
      return e.copyOf ? null : e.power !== undefined || e.keywords?.length || e.addTypes?.length ? 'help' : null;
    }
    case 'shuffle': return e.what ? 'harm' : null;
    case 'move': return (e.from ?? e.what.zone ?? 'battlefield') === 'battlefield' && e.to !== 'battlefield' ? 'harm' : e.to === 'battlefield' ? 'help' : null;
    // "Can't be blocked" helps the creature it is about; any other "can't" hurts it.
    case 'rule': { const x = e.rule as { kind?: string; action?: string }; return x.kind !== 'cant' ? null : x.action === 'be_blocked' ? 'help' : 'harm'; }
    // Something the player itself gives up is a price, not harm aimed at anybody.
    case 'lose_life': case 'sacrifice': case 'discard': case 'mill': return e.who === 'you' ? null : 'harm';
    case 'damage': return e.to === 'you' ? null : 'harm';
    case 'phase_out': case 'attach': case 'fight': return null;
    default:
      if (HARM_KINDS.has(e.kind)) return 'harm';
      if (HELP_KINDS.has(e.kind)) return 'help';
      return null;
  }
}

/**
 * For required object targets: a harmful one needs an opponent's object it may hit, a helpful one an object of
 * mine (else the computer would aim its removal at itself, or its pump at an opponent). The reason, or null.
 * (Counts fitting objects with the engine's matcher; hexproof and the like are the engine's targetCheck.)
 */
export function targetSideProblem(slots: { effectIndex: number; kind: string; spec?: ObjectSpec; min: number }[], effects: Effect[], cx: UsefulCtx): string | null {
  for (const sl of slots) {
    if (sl.kind !== 'object' || !sl.spec || sl.min === 0) continue;
    const pol = polarity(effects[sl.effectIndex]);
    if (!pol) continue;
    const spec = sl.spec;
    if (spec.zone && spec.zone !== 'battlefield') continue;
    if (pol === 'harm') {
      if (spec.controller === 'you' || spec.orPlayer) continue;
      if (fittingCount({ ...spec, controller: 'opponent' }, cx) === 0) return 'its only targets are mine (harmful)';
    } else {
      if (spec.controller === 'opponent') continue;
      if (fittingCount({ ...spec, controller: 'you' }, cx) === 0) return 'its only targets are an opponent\u2019s (helpful)';
    }
  }
  return null;
}

/**
 * An Aura's or Equipment's effect on what it is attached to, from its static abilities about "enchanted / equipped"
 * objects: 'harm' ("can't attack or block", loses its abilities, -N/-N, a base 1/1 or less), 'help', or null.
 */
export function attachPolarity(abilities: { kind: string; effect?: unknown }[] | undefined): 'help' | 'harm' | null {
  let help = false;
  for (const a of abilities ?? []) {
    if (a.kind !== 'static' || !a.effect) continue;
    const e = a.effect as { kind: string; what?: ObjectSpec; power?: unknown; toughness?: unknown; removeAll?: boolean; keywords?: string[]; loseAbilities?: boolean };
    const q = e.what?.quantifier;
    if (q !== 'enchanted' && q !== 'equipped') continue;
    if (e.kind === 'cant' || e.removeAll || e.loseAbilities || e.kind === 'lose_abilities') return 'harm';
    const nums = [e.power, e.toughness].filter((x): x is number => typeof x === 'number');
    if (e.kind === 'pump_all' && nums.some((n) => n < 0)) return 'harm';
    if (e.kind === 'set_pt' && nums.some((n) => n <= 1)) return 'harm';
    if (e.kind === 'pump_all' || e.kind === 'grant_all') help = true;
  }
  return help ? 'help' : null;
}

/** Life it would lose by its own hand from these effects ("you lose N life", "deals N damage to you"), as far as known. */
export function ownLifeLoss(effects: Effect[], cx: UsefulCtx): number {
  let n = 0;
  for (const e of effects) {
    if (e.kind === 'lose_life' && e.who === 'you') n += amountNow(e.amount, cx) ?? 0;
    else if (e.kind === 'damage' && e.to === 'you') n += amountNow(e.amount, cx) ?? 0;
  }
  return n;
}
