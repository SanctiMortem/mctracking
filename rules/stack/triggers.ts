/**
 * Trigger detection: turn what just happened on the table into the triggered
 * abilities it sets off (603.2), using the cards' behaviour records.
 *
 * - Leaves-the-battlefield triggers (dies, leaves, put into a graveyard from
 *   the battlefield) look back in time (603.10a): the listeners are the
 *   permanents on the battlefield BEFORE the event, so a Blood Artist dying in
 *   a Wrath sees itself and everything dying with it. Other triggers look at
 *   the table after the event (603.10).
 * - Abilities that work from another zone (a graveyard, a hand, the stack for
 *   "when you cast this spell") listen from there (113.6).
 * - "One or more …" triggers once per batch of simultaneous events (603.2c).
 * - Intervening "if" (603.4) is checked here through `condition`, and again on
 *   resolution (the condition rides on the stack item).
 * - "Only once each turn" and "for the first time each turn" use the turn's
 *   memory (`TurnMemory`), which the caller keeps.
 * - "Triggers an additional time" (Panharmonicon, Teysa) applies per trigger,
 *   for the controller's own permanents.
 * - A filter the engine can't check is reported in `unsure`, never guessed.
 */
import { conditionWords } from './words';
import type { CastInfo, SeatId, Step, TableState, ZoneId } from '@/game/types';
import type { Ability, Amount, CardBehaviour, Condition, ObjectSpec, StaticEffect, TriggerEvent } from '../behaviour/types';
import { defIdOf, enchantedPlayerOf, fitsObject, lastSize, objInfo, type ObjInfo } from '../engine/objects';
import type { TriggerContext } from './stack';
import { partOf, stepOf } from './parts';
import { tick } from '../engine/budget';
import { lastKnown, onceKey } from '../state/lastKnown';

export type GameEvent =
  | { kind: 'enters'; obj: ObjInfo; from: ZoneId | null }
  | { kind: 'dies'; obj: ObjInfo }
  /** Left the battlefield for any zone (null: a token that stopped existing on its way). */
  | { kind: 'leaves'; obj: ObjInfo; to: ZoneId | null }
  | { kind: 'to_graveyard'; obj: ObjInfo; from: ZoneId | 'stack'; /** From the battlefield: the permanent it was there (`obj` is the card it became). */ last?: ObjInfo }
  /** A step or phase began (the "at the beginning of …" triggers, 503.1, 504.2, 507.1, 513.1). */
  | { kind: 'step'; step: Step; activeSeat: SeatId; /** A main phase: which one of the turn it is (505.1b). */ mainNth?: number }
  | { kind: 'cast'; seat: SeatId; iid?: string; obj: ObjInfo; /** Type lines of spells this seat cast earlier this turn. */ priorCasts: string[]; /** How it was cast, when the table recorded it. */ info?: CastInfo }
  /** One card drawn (each card is its own event, 121.2). `index`: how many this seat drew this turn, this one included. */
  | { kind: 'draws'; seat: SeatId; index: number; firstInDrawStep: boolean; /** The card drawn: said to its owner only (game/view.ts). */ iid?: string }
  | { kind: 'life'; seat: SeatId; delta: number }
  /** Not an event: the moment the state triggers look at the board (603.8). Never remembered. */
  | { kind: 'state' }
  | { kind: 'token_created'; seat: SeatId; obj: ObjInfo }
  | { kind: 'tapped'; obj: ObjInfo; tapped: boolean; forMana?: boolean }
  | { kind: 'sacrificed'; seat: SeatId; obj: ObjInfo }
  /** Destroyed by an effect of `seat`'s spell or ability (701.8). */
  | { kind: 'destroyed'; seat: SeatId; obj: ObjInfo }
  | { kind: 'land_played'; seat: SeatId; obj: ObjInfo; /** Where it was played from. */ from?: ZoneId }
  /**
   * Counters were put on a permanent by one event (122.6): one per permanent, `amount` all it got,
   * `counts` by kind when it got several kinds at once.
   */
  | { kind: 'counter_placed'; obj: ObjInfo; counter: string; amount: number; by: SeatId; counts?: Record<string, number> }
  /** The last counter of a kind was removed from an object (702.62a: "when the last time counter is removed from this card"). */
  | { kind: 'last_counter_removed'; obj: ObjInfo; counter: string }
  /** A face-down permanent was turned face up (708.8, 116.2b). */
  | { kind: 'turned_face_up'; obj: ObjInfo }
  /** 709.5h: a Room's door got its unlocked designation (as it entered, or by the special action). */
  | { kind: 'unlocked'; obj: ObjInfo; door: number; /** 709.5i: this was its second unlocked designation: the Room is now fully unlocked. */ fully?: boolean }
  /** Counters were put on a player (poison, 122.1f): "on a permanent or player" triggers see it. */
  | { kind: 'player_counter_placed'; seat: SeatId; counter: string; amount: number; by: SeatId }
  /** A card went from a hand to a graveyard (discarding). */
  | { kind: 'discards'; seat: SeatId; obj: ObjInfo }
  /** A card was discarded to pay a cycling cost (702.29c): "when you cycle this", "whenever you cycle a card". */
  | { kind: 'cycled'; seat: SeatId; obj: ObjInfo; /** The X paid for it ("Cycling {X}{1}"). */ x?: number }
  // Combat (rules/engine/combat.ts).
  | { kind: 'attacks'; obj: ObjInfo; defender: SeatId; planeswalker?: string; /** `planeswalker` is a battle: attacked through the same field (508.5). */ battle?: true; alone: boolean }
  | { kind: 'attack_declared'; seat: SeatId; count: number; /** The attackers' powers added up, as they were declared. */ power?: number; defenders: SeatId[]; /** The creatures declared as attackers. */ attackers?: string[]; /** The players attacked themselves (not only a planeswalker of theirs). */ players?: SeatId[] }
  | { kind: 'blocks'; obj: ObjInfo; attacker: ObjInfo; /** false: not the first attacker this creature blocks in this declaration (509.3a). */ first?: boolean }
  | { kind: 'becomes_blocked'; obj: ObjInfo; by: ObjInfo[] }
  | { kind: 'damage'; source: ObjInfo; combat: boolean; amount: number; toSeat?: SeatId; toObj?: ObjInfo; /** How much of it was excess damage to that permanent (120.10), when any. */ excess?: number }
  /** A keyword action was done (701: investigate, proliferate, connive, explore, …; also 'monarch', 'initiative'). */
  | { kind: 'keyword_action'; seat: SeatId; name: string; obj?: ObjInfo; /** Saddle: the creatures tapped to pay for it (702.171c). */ by?: string[] }
  /** A Class became this level (716.2c: "When this Class becomes level N"). */
  | { kind: 'level'; obj: ObjInfo; level: number }
  /** A player's venture marker moved into a dungeon room (309.4c): the room's ability triggers. */
  | { kind: 'room'; seat: SeatId; dungeon: string; room: string }
  /** A card left a graveyard for another zone (null: it stopped existing). */
  | { kind: 'left_graveyard'; obj: ObjInfo; to: ZoneId | 'stack' | null }
  /** A card was milled (701.13): put from the top of `seat`'s library into their graveyard. */
  | { kind: 'milled'; seat: SeatId; obj: ObjInfo }
  /** A spell or ability chose this permanent or player as a target (601.2c, 603.3d). */
  | { kind: 'targeted'; obj?: ObjInfo; seat?: SeatId; by: 'spell' | 'ability'; bySeat: SeatId; stackId?: string }
  /** An ability of `obj` was activated (602.2); `mana`: a mana ability (605.1a). */
  | { kind: 'activated'; seat: SeatId; obj: ObjInfo; mana: boolean; stackId?: string }
  /** A triggered ability of `obj` triggered because `obj` attacked (508.3a), and is on the stack. */
  | { kind: 'ability_triggered'; seat: SeatId; obj: ObjInfo; cause: 'attacks'; stackId: string }
  /** A spell was copied (707.10): not cast, but "cast or copy" triggers see it. */
  | { kind: 'spell_copied'; seat: SeatId; obj: ObjInfo; stackId?: string }
  /** One player was attacked (508.1): derived from `attack_declared`, one per defending player. */
  | { kind: 'player_attacked'; seat: SeatId; by: SeatId }
  /** A card was put into the command zone from anywhere (903.9a: from a graveyard or exile; 903.9b: instead of going elsewhere). */
  | { kind: 'to_command'; obj: ObjInfo; from: ZoneId | null; last?: ObjInfo }
  /** A player searched a library (701.19): their own unless `of` says otherwise. */
  | { kind: 'searched'; seat: SeatId; of?: SeatId }
  /** Blockers were declared and this attacker has none (509.1h: it is an unblocked creature). */
  | { kind: 'unblocked'; obj: ObjInfo; defender: SeatId; planeswalker?: string }
  /** A mana ability of `obj` resolved (605.3): `amount` is how much mana it made. */
  | { kind: 'mana_ability'; seat: SeatId; obj: ObjInfo; amount: number }
  /** Mana from these permanents' abilities was spent to cast the spell `obj` (`sources`: their ids). */
  | { kind: 'mana_spent'; seat: SeatId; sources: string[]; obj: ObjInfo; stackId?: string };

/** What happened this turn, for "once each turn", "first time each turn" and "if … this turn". */
export interface TurnMemory {
  turn: number;
  events: GameEvent[];
  /** Abilities (`iid:face:index`) that triggered this turn. */
  fired: Record<string, true>;
  /** Matching events per ability this turn, for "the first time each turn". */
  seen: Record<string, number>;
  /** What entered the battlefield during the turn before this one ("if you had a creature enter under your control last turn"). */
  last?: { turn: number; events: GameEvent[] };
  /** For each player (by seat): the players they attacked during their most recent turn ("players who attacked you during their last turn"). */
  attackedLast?: Record<string, SeatId[]>;
}

export function emptyMemory(turn: number): TurnMemory {
  return { turn, events: [], fired: {}, seen: {} };
}

export interface Triggered {
  sourceIid: string;
  controller: SeatId;
  behaviour: CardBehaviour;
  face: number;
  index: number;
  event: GameEvent;
  /** Copy number from "triggers an additional time" (0 = the original). */
  copy: number;
  /** What "that player", "that creature", "that much" refer to. */
  context: TriggerContext;
  /** What the engine couldn't check about this trigger: the players should. */
  caveats: string[];
}

export interface Detection {
  triggered: Triggered[];
  /** Listeners whose filter uses something this detector can't check yet. */
  unsure: string[];
  /** Ability keys that triggered and matching-event counts, to add to the turn memory. */
  fired: string[];
  seen: Record<string, number>;
  /** Triggers a static ability stopped ("permanents entering don't cause abilities … to trigger"), said once per event. */
  stopped?: string[];
}

export interface Listener {
  iid: string;
  controller: SeatId;
  zone: ZoneId | 'stack';
  behaviour: CardBehaviour | null;
  /** For a spell being cast: how (kicked, X, from where), for "when you cast this spell, if it was kicked" (702.33d). */
  cast?: CastInfo;
  /** What it is attached to (Auras, Equipment), for "equipped / enchanted creature" triggers. */
  attachedTo?: string | null;
  /** A Class's level (716): abilities of a higher level don't work yet. */
  level?: number;
  /** A Room's choices (709.5c: which doors are unlocked): a locked door's abilities don't work. */
  doors?: Record<string, string>;
  /**
   * The face whose abilities it has: the face that is up on the battlefield (712.8d), the front face
   * in any other zone (712.8a), the face being cast for a spell (712.8c). Absent (old callers): every face.
   */
  face?: number;
  /** Which time it has been on the battlefield (`overlay.entered` seq), when that isn't what the overlay says now (it left in this batch). */
  entered?: number;
  /** The players chosen as it entered ("choose two players"). */
  chosenPlayers?: SeatId[];
  /** A permanent that is a copy of another (707.2): the kinds of choice it made itself as it entered. A linked ability about a choice it never made does nothing (607.2d). */
  copyChose?: string[];
  /** What was chosen for it ("as this enters, choose a creature type"), as it was on the battlefield: a leaves-the-battlefield trigger still knows it (603.10a, 607.2d). */
  chosen?: Record<string, string>;
}
/** @deprecated name kept for callers: a listener on the battlefield. */
export type Permanent = Listener;

/** Every card whose abilities may trigger from where it is: permanents, plus cards whose abilities work from their zone. */
/**
 * 113.6k: "when this card is put into a graveyard from anywhere" (or from a zone other than the
 * battlefield) can't always trigger from the battlefield: it works from the graveyard the card arrived in.
 */
const arrivesInYard = (a: Ability): boolean =>
  a.kind === 'triggered' && a.zone === undefined && a.event.on === 'put_into_graveyard' && a.event.what.quantifier === 'this' && (a.event.from ?? 'anywhere') !== 'battlefield';

export function listenersOf(table: TableState, behaviourOf: (defId: string) => CardBehaviour | null): Listener[] {
  const out: Listener[] = [];
  for (const p of table.players) {
    for (const zone of ['battlefield', 'graveyard', 'hand', 'exile', 'command'] as ZoneId[]) {
      for (const iid of p.zones[zone]) {
        const c = table.cards[iid];
        if (!c) continue; // hidden from this phone (a placeholder id)
        // 708.2: a face-down permanent has no abilities, so nothing of its hidden card triggers.
        if (zone === 'battlefield' && c.faceDown) continue;
        const b = behaviourOf(defIdOf(c));
        if (!b) continue;
        // 712.8a/d: only the face that is up on the battlefield; the front face anywhere else.
        const face = zone === 'battlefield' && b.faces[c.faceIndex] ? c.faceIndex : 0;
        if (zone !== 'battlefield' && !b.faces[face]?.abilities.some((a) => a.kind === 'triggered' && (a.zone === zone || (zone === 'graveyard' && arrivesInYard(a))))) continue;
        out.push({ iid, controller: zone === 'battlefield' ? c.controller : c.owner, zone, behaviour: b, face, ...(zone === 'battlefield' ? { attachedTo: c.attachedTo } : {}), ...(c.chosen?.level ? { level: Number(c.chosen.level) } : {}), ...(zone === 'battlefield' && c.chosen && (c.chosen.door0 || c.chosen.door1) ? { doors: c.chosen } : {}), ...(zone === 'battlefield' && c.chosen?.players ? { chosenPlayers: c.chosen.players.split(',').map(Number) } : {}), ...(zone === 'battlefield' && c.chosen ? { chosen: c.chosen } : {}), ...(zone === 'battlefield' && c.copyOf ? { copyChose: Object.keys(c.chosen ?? {}) } : {}) });
      }
    }
  }
  return out;
}
/** Battlefield listeners only (old name). */
export const permanentsOf = (table: TableState, behaviourOf: (defId: string) => CardBehaviour | null) =>
  listenersOf(table, behaviourOf).filter((l) => l.zone === 'battlefield');

export const STEP_OF: Record<string, Step> = {
  untap: 'untap', upkeep: 'upkeep', draw: 'draw', main1: 'main1', main2: 'main2',
  combat: 'beginning_of_combat', end_combat: 'end_of_combat', end: 'end',
};

const whoMatches = (who: string | undefined, seat: SeatId, listener: { controller: SeatId }): boolean | null =>
  who === undefined || who === 'any' ? true : who === 'you' ? seat === listener.controller : who === 'opponent' ? seat !== listener.controller : null;

/** A player given as a `Who` in an event ("whenever an opponent is dealt damage"): is `seat` one of them? null = can't tell. */
const whoIs = (who: string, seat: SeatId | undefined, listener: { controller: SeatId; chosenPlayers?: SeatId[] }): boolean | null => {
  if (seat === undefined) return false;
  switch (who) {
    // "One of the chosen players" (chosen as the source entered).
    case 'chosen_players': return !!listener.chosenPlayers?.includes(seat);
    case 'you': return seat === listener.controller;
    case 'opponent': case 'each_opponent': case 'any_opponent': case 'target_opponent': return seat !== listener.controller;
    case 'any': case 'each_player': case 'target_player': return true;
    case 'each_other_player': return seat !== listener.controller;
    default: return null;
  }
};

/** 714.2b: the chapter numbers a Saga reached when lore counters took it from `before` to `after`. */
export function chaptersReached(before: number, after: number, chapters: number[]): number[] {
  return chapters.filter((n) => before < n && n <= after);
}

/**
 * Events that follow from others in the same batch: each player attacked (from the attack
 * declaration), so "whenever a player is attacked" triggers once per player.
 */
export function withDerived(events: GameEvent[]): GameEvent[] {
  if (!events.some((e) => e.kind === 'attack_declared')) return events;
  return events.flatMap((e): GameEvent[] => (e.kind === 'attack_declared' ? [e, ...[...new Set(e.players ?? e.defenders)].map((d) => ({ kind: 'player_attacked' as const, seat: d, by: e.seat }))] : [e]));
}

/** A cast spell as an object for filters: where it was cast from and which permanents' mana paid for it, when the table recorded that. */
export function spellInfo(ev: Extract<GameEvent, { kind: 'cast' }>): ObjInfo {
  const i = ev.info;
  return {
    ...ev.obj, iid: undefined,
    ...(i ? { castFrom: i.from ?? 'hand' } : {}),
    // (118.9: cast without paying its mana cost, for nothing: 0 was spent, which is known.)
    ...(i?.manaSpent !== undefined ? { manaSpent: i.manaSpent } : i?.free ? { manaSpent: 0 } : {}),
    // No mana spent at all (free, or a cost of nothing): mana from nothing.
    ...(i?.manaFrom ? { manaFrom: i.manaFrom, ...(i.manaFromUnsure ? { manaFromUnsure: true } : {}) } : i && (i.free || i.manaSpent === 0) ? { manaFrom: [] } : {}),
  };
}

/** Does trigger event `te` match game event `ev` for this listener? null = can't tell. */
export function matches(
  te: TriggerEvent, ev: GameEvent, listener: { iid: string; controller: SeatId; attachedTo?: string | null; /** "That creature" in the event, when something names it ("if that creature died this turn"). */ thatIid?: string; chosen?: Record<string, string>; /** For a delayed trigger: the player its effect was about ("that player"). */ thatPlayer?: SeatId }, memory?: TurnMemory,
  /** Works out a number a filter compares with ("with power greater than this creature's power"), when the caller can. */
  amountOf?: (a: Amount) => number | null,
): boolean | null {
  const view = {
    controller: listener.controller, sourceIid: listener.iid, ...(listener.thatIid !== undefined ? { thatIid: listener.thatIid } : {}), ...(listener.thatPlayer !== undefined ? { thatPlayer: listener.thatPlayer } : {}), ...(listener.attachedTo !== undefined ? { attachedTo: listener.attachedTo } : {}), ...(listener.chosen ? { chosen: listener.chosen } : {}), ...(amountOf ? { amount: amountOf } : {}),
    // "the first spell you cast from exile each turn": the spells that player cast earlier this turn.
    ...(ev.kind === 'cast' && memory ? { earlierSpells: memory.events.flatMap((e) => (e.kind === 'cast' && e.seat === ev.seat ? [spellInfo(e)] : [])) } : {}),
  };
  const fits = (spec: ObjectSpec, obj: ObjInfo) => fitsObject({ ...spec, quantifier: spec.quantifier === 'one_or_more' ? 'a' : spec.quantifier }, obj, view);
  switch (te.on) {
    case 'any_of': {
      let unsure = false;
      for (const sub of te.events) {
        const m = matches(sub, ev, listener, memory, amountOf);
        if (m) return true;
        if (m === null) unsure = true;
      }
      return unsure ? null : false;
    }
    case 'enters':
      if (ev.kind !== 'enters') return false;
      // "enters untapped": as it is once it has entered (614.1c: entering tapped is part of the event).
      if (te.untapped && ev.obj.tapped !== false) return ev.obj.tapped === undefined ? null : false;
      if (te.from && te.from !== ev.from) return false;
      // "from anywhere other than your hand": a token (from nowhere) counts.
      if (te.notFrom && te.notFrom === ev.from) return false;
      return fits(te.what, ev.obj);
    case 'landfall':
      if (ev.kind !== 'enters' || !/\bland\b/i.test(ev.obj.typeLine.split(' — ')[0])) return false;
      return whoMatches(te.who, ev.obj.controller, listener);
    case 'dies':
      return ev.kind === 'dies' ? fits(te.what, ev.obj) : false;
    case 'leaves':
      if (ev.kind !== 'leaves') return false;
      if (te.withoutDying && ev.to === 'graveyard' && /\bcreature\b/i.test(ev.obj.typeLine.split(' — ')[0])) return false;
      if (te.to && !(ev.to && te.to.includes(ev.to))) return false;
      return fits(te.what, ev.obj);
    case 'put_into_graveyard': {
      if (ev.kind !== 'to_graveyard') return false;
      const from = te.from ?? 'anywhere';
      if (from === 'not_battlefield' ? ev.from === 'battlefield' : from !== 'anywhere' && from !== ev.from) return false;
      // 111.6: a token isn't a card: "whenever a creature card is put into a graveyard" doesn't see one.
      if (te.what.noun === 'card' && ev.obj.isToken) return false;
      // 603.10a: "an artifact you control is put into a graveyard from the battlefield": what it was there, not the card it became.
      return fits({ ...te.what, noun: te.what.noun === 'card' ? undefined : te.what.noun }, from === 'battlefield' && te.what.noun !== 'card' ? ev.last ?? ev.obj : ev.obj);
    }
    case 'step': {
      if (ev.kind !== 'step' || STEP_OF[te.step] !== ev.step) return false;
      // 505.1b: "your second main phase" counts the turn's main phases: a third one (after an added combat phase) isn't it.
      if (te.second && ev.mainNth !== undefined && ev.mainNth !== 2) return false;
      switch (te.whose) {
        case 'your': return ev.activeSeat === listener.controller;
        case 'each': return true;
        case 'opponent': return ev.activeSeat !== listener.controller;
        // "the next end step" on a permanent's own ability: every such step while it's there.
        case 'next': return true;
        case 'your_next': case 'that_turn': return ev.activeSeat === listener.controller;
        // "enchanted player's upkeep": the player this Aura is attached to (303.4, remembered on the Aura).
        case 'enchanted_player': { const p = enchantedPlayerOf(listener.iid); return p === null ? null : ev.activeSeat === p; }
        default: return null;
      }
    }
    case 'cast': {
      // Magecraft ("cast or copy"): a copy made on the stack counts too (707.10).
      if (ev.kind === 'spell_copied') {
        if (!te.orCopy) return false;
        const w = whoMatches(te.who, ev.seat, listener);
        if (w !== true) return w;
        return fits({ ...te.what, quantifier: 'a', noun: undefined }, { ...ev.obj, iid: undefined });
      }
      if (ev.kind !== 'cast') return false;
      if (te.alt && ev.info?.alt !== te.alt) return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      if (te.what.quantifier === 'this') return ev.iid === listener.iid;
      // "other spells you've cast this turn": the spell itself is known by its card (the filter sees no iid).
      if (te.what.notThis && ev.iid === listener.iid) return false;
      const spellFits = (typeLine: string) => fits({ ...te.what, quantifier: 'a', noun: undefined }, { ...spellInfo(ev), typeLine });
      const now = spellFits(ev.obj.typeLine);
      if (!now) return now;
      // "their Nth <kind of> spell each turn": count matching spells this seat cast this turn.
      if (te.nth !== undefined) return ev.priorCasts.filter((t) => spellFits(t)).length + 1 === te.nth;
      return true;
    }
    case 'draws': {
      if (ev.kind !== 'draws') return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      if (te.exceptFirstInDrawStep && ev.firstInDrawStep) return false;
      return te.nth === undefined || ev.index === te.nth;
    }
    case 'gains_life':
    case 'loses_life':
      if (ev.kind !== 'life' || (te.on === 'gains_life' ? ev.delta <= 0 : ev.delta >= 0)) return false;
      return whoMatches(te.who, ev.seat, listener);
    case 'token_created':
      if (ev.kind !== 'token_created') return false;
      if (whoMatches(te.who, ev.seat, listener) !== true) return whoMatches(te.who, ev.seat, listener);
      return te.what ? fits(te.what, ev.obj) : true;
    case 'sacrifices': {
      if (ev.kind !== 'sacrificed') return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      return fits({ ...te.what, noun: te.what.noun === 'permanent' ? undefined : te.what.noun }, ev.obj);
    }
    case 'destroyed': {
      if (ev.kind !== 'destroyed') return false;
      const w = whoMatches(te.by ?? 'any', ev.seat, listener);
      if (w !== true) return w;
      return fits({ ...te.what, noun: te.what.noun === 'permanent' ? undefined : te.what.noun }, ev.obj);
    }
    case 'tapped_for_mana':
      if (ev.kind !== 'tapped' || !ev.tapped || !ev.forMana) return false;
      if (te.forMana) return null; // which mana it made isn't part of the event: the mana engine judges it (manaBoost.ts)
      return fits(te.what, ev.obj);
    case 'turned_face_up':
      if (ev.kind !== 'turned_face_up') return false;
      return fits(te.what, ev.obj);
    case 'unlocked':
      if (ev.kind !== 'unlocked' || (te.door !== undefined && te.door !== ev.door) || (te.fully && !ev.fully)) return false;
      return fits(te.what, ev.obj);
    case 'land_played': {
      if (ev.kind !== 'land_played') return false;
      if (te.from && ev.from && te.from !== ev.from) return false;
      if (te.what?.exiledWith && ev.from !== undefined && ev.from !== 'exile') return false;
      if (te.what && fits(te.what, ev.obj) !== true) return fits(te.what, ev.obj);
      return whoMatches(te.who, ev.seat, listener);
    }
    case 'becomes_tapped':
    case 'untaps':
      if (ev.kind !== 'tapped' || ev.tapped !== (te.on === 'becomes_tapped')) return false;
      return fits(te.what, ev.obj);
    case 'counter_placed': {
      if (ev.kind === 'player_counter_placed') {
        // "on a permanent or player" / "on a player": the player part.
        if (ev.amount <= 0 || (te.counter && te.counter !== ev.counter)) return false;
        if (te.by && whoMatches(te.by, ev.by, listener) !== true) return whoMatches(te.by, ev.by, listener);
        if (typeof te.what === 'string') return whoIs(te.what, ev.seat, listener);
        const orPlayer = (te.what as ObjectSpec & { orPlayer?: string }).orPlayer;
        return orPlayer ? whoMatches(orPlayer, ev.seat, listener) : false;
      }
      if (ev.kind !== 'counter_placed' || ev.amount <= 0) return false;
      if (te.counter && te.counter !== ev.counter && !ev.counts?.[te.counter]) return false;
      // "When the twelfth hour counter is put on this": there were fewer before these, and there are that many now.
      if (te.nth !== undefined) {
        const kind = te.counter ?? ev.counter, now = ev.obj.counters?.[kind];
        if (now === undefined) return null;
        if (now < te.nth || now - (ev.counts?.[kind] ?? ev.amount) >= te.nth) return false;
      }
      if (te.by && whoMatches(te.by, ev.by, listener) !== true) return whoMatches(te.by, ev.by, listener);
      if (typeof te.what === 'string') return false; // "on a player": a permanent isn't one
      return fits(te.what, ev.obj);
    }
    case 'discards': {
      if (ev.kind !== 'discards') return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      return te.what ? fits({ ...te.what, noun: undefined }, ev.obj) : true;
    }
    case 'cycles': {
      // 702.29c-d: "cycle or discard" triggers once for a cycled card (on the cycling, not again on its discard).
      // (a cycled card is discarded too, so "cycle or discard" listens for the discard alone).
      if (ev.kind !== (te.orDiscard ? 'discards' : 'cycled')) return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      if (te.what.quantifier === 'this') return ev.obj.iid === listener.iid;
      return fits({ ...te.what, noun: undefined, zone: undefined }, ev.obj);
    }
    case 'attacks': {
      if (ev.kind !== 'attacks') return false;
      // "attacks an opponent / you": whom it attacks is the event's defender, not part of the object.
      const { attackingWhom, ...what } = te.what as ObjectSpec & { attackingWhom?: string };
      if (attackingWhom === 'opponent' && ev.defender === listener.controller) return false;
      if (attackingWhom === 'you' && ev.defender !== listener.controller) return false;
      // 508.3a: a creature attacking a planeswalker isn't attacking that player.
      if ((attackingWhom === 'opponent' || attackingWhom === 'you') && ev.planeswalker && (!te.orPlaneswalker || ev.battle)) return false;
      if (te.how === 'alone') return ev.alone ? fits(what as ObjectSpec, ev.obj) : false;
      // "attacks a player" (not a planeswalker or battle).
      if (te.how && /^(a )?player$/i.test(te.how)) return ev.planeswalker ? false : fits(what as ObjectSpec, ev.obj);
      if (te.how && /planeswalker/i.test(te.how)) return ev.planeswalker && !ev.battle ? fits(what as ObjectSpec, ev.obj) : false;
      if (te.how) return null;
      if (te.target === 'player' && ev.planeswalker) return false;
      return fits(what as ObjectSpec, ev.obj);
    }
    case 'attack_declared': {
      // "Whenever you attack a player" (once for each player attacked): the derived per-player events.
      if (te.perPlayerAttacked) return ev.kind === 'player_attacked' ? whoMatches(te.who, ev.by, listener) : false;
      if (ev.kind !== 'attack_declared') return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      // "Whenever this and at least three other creatures attack": this one is among the attackers.
      if (te.withThis && !(ev.attackers ?? []).includes(listener.iid)) return ev.attackers ? false : null;
      if (te.totalPower !== undefined && (ev.power === undefined || ev.power < te.totalPower)) return ev.power === undefined ? null : false;
      return ev.count >= (te.min ?? 1);
    }
    case 'player_attacked':
      // One event per player attacked (see withDerived).
      if (ev.kind !== 'player_attacked') return false;
      if (te.who === 'you') return ev.seat === listener.controller;
      if (te.who === 'opponent') return ev.seat !== listener.controller;
      if (te.who === 'any') return true;
      // "enchanted player is attacked": the player this Aura is attached to.
      { const p = enchantedPlayerOf(listener.iid); return p === null ? null : ev.seat === p; }
    case 'blocks':
      // 509.3a: "blocks" triggers once for that creature however many it blocks; 509.3b: "blocks a creature" once for each.
      return ev.kind === 'blocks' && (te.perAttacker || ev.first !== false) ? fits(te.what, ev.obj) : false;
    case 'becomes_blocked':
      // 509.3d: "becomes blocked by a creature": once for each creature blocking it.
      if (te.by) { const at = ev.kind === 'blocks' ? fits(te.what, ev.attacker) : false; const by = at === false || ev.kind !== 'blocks' ? false : fits(te.by, ev.obj); return at === false || by === false ? false : at === null || by === null ? null : true; }
      return ev.kind === 'becomes_blocked' ? fits(te.what, ev.obj) : false;
    case 'deals_combat_damage_to_player': {
      if (ev.kind !== 'damage' || !ev.combat || ev.amount <= 0) return false;
      if (ev.toSeat === undefined && !(ev.toObj && ((te.orPlaneswalker && /planeswalker/i.test(ev.toObj.typeLine)) || (te.orBattle && /\bbattle\b/i.test(ev.toObj.typeLine.split(' — ')[0]))))) return false;
      if (te.player === 'opponent' && ev.toSeat === listener.controller) return false;
      // "… to that player" / "… to target player" (a delayed trigger about one player): the caller knows who.
      if ((te.player === 'that_player' || te.player === 'target_player') && ev.toSeat !== undefined) {
        const p = listener.thatPlayer;
        if (p === undefined) return null;
        if (p !== ev.toSeat) return false;
      }
      return fits(te.what, ev.source);
    }
    case 'deals_damage': {
      if (ev.kind !== 'damage' || ev.amount <= 0) return false;
      if (te.combat === true && !ev.combat) return false;
      if (te.combat === false && ev.combat) return false; // "noncombat damage" (Niv-Mizzet, Visionary)
      if (te.excess && !((ev.excess ?? 0) > 0)) return false; // 120.10: "deals excess damage"
      const to = te.to ?? 'any';
      if (to === 'player' && ev.toSeat === undefined) return false;
      if (to === 'opponent' && (ev.toSeat === undefined || ev.toSeat === listener.controller)) return false;
      if (to === 'you' && ev.toSeat !== listener.controller) return false;
      if (to === 'creature' && !(ev.toObj && /creature/i.test(ev.toObj.typeLine))) return false;
      return fits(te.what, ev.source);
    }
    case 'dealt_damage': {
      if (ev.kind !== 'damage' || ev.amount <= 0) return false;
      // "is dealt combat damage" / "is dealt noncombat damage".
      if (te.combat !== undefined && te.combat !== ev.combat) return false;
      if (te.excess && !((ev.excess ?? 0) > 0)) return false; // 120.10: "is dealt excess damage"
      if (typeof te.what === 'string') return whoIs(te.what, ev.toSeat, listener);
      return ev.toObj ? fits(te.what, ev.toObj) : false;
    }
    // 603.8: whether the state holds is judged by `detectTriggers` (it needs the board, not an event).
    case 'state': return ev.kind === 'state';
    case 'level_reached':
      return ev.kind === 'level' && ev.obj.iid === listener.iid && ev.level === te.level;
    case 'leaves_graveyard': {
      if (ev.kind !== 'left_graveyard') return false;
      // "from your graveyard": whose graveyard it was is the card's owner (400.3).
      const { controller, zone: _zone, ...what } = te.what;
      void _zone;
      if (controller && controller !== 'any') {
        const mine = ev.obj.owner === listener.controller;
        if (controller === 'you' ? !mine : controller === 'opponent' ? mine : false) return false;
      }
      return fits({ ...(what as ObjectSpec), noun: what.noun === 'card' ? undefined : what.noun }, ev.obj);
    }
    case 'mills': {
      if (ev.kind !== 'milled') return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      return te.what ? fits({ ...te.what, noun: undefined, zone: undefined, controller: undefined }, ev.obj) : true;
    }
    case 'becomes_target': {
      if (ev.kind !== 'targeted' || (!ev.obj && ev.seat === undefined)) return false;
      if (te.by && te.by !== 'spell_or_ability' && te.by !== ev.by) return false;
      const w = whoMatches(te.of, ev.bySeat, listener);
      if (w !== true) return w;
      // "Whenever you or another permanent you control becomes the target": the player part.
      if (!ev.obj) { const orPlayer = (te.what as ObjectSpec).orPlayer; return orPlayer ? whoMatches(orPlayer === 'that_player' ? 'any' : orPlayer, ev.seat!, listener) : false; }
      return fits(te.what, ev.obj);
    }
    case 'ability_triggers':
      return ev.kind === 'ability_triggered' && ev.cause === te.cause ? fits(te.what, ev.obj) : false;
    case 'activates': {
      if (ev.kind !== 'activated') return false;
      // `manaAbility: false` = "that isn't a mana ability"; true = only mana abilities; absent = either.
      if (te.manaAbility !== undefined && te.manaAbility !== ev.mana) return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      return te.what ? fits(te.what, ev.obj) : true;
    }
    case 'last_counter_removed':
      if (ev.kind !== 'last_counter_removed' || ev.counter !== te.counter) return false;
      return te.what.quantifier === 'this' ? ev.obj.iid === listener.iid : fits(te.what, ev.obj);
    case 'chapter': {
      // 714.2b: lore counters on this Saga reached (or passed) one of the chapter numbers.
      if (ev.kind !== 'counter_placed' || ev.obj.iid !== listener.iid) return false;
      const got = ev.counts ? ev.counts.lore ?? 0 : ev.counter === 'lore' ? ev.amount : 0;
      if (got <= 0) return false;
      const after = ev.obj.counters?.lore ?? got;
      return chaptersReached(after - got, after, te.chapters).length > 0;
    }
    case 'keyword_action':
      if (ev.kind !== 'keyword_action' || ev.name !== te.name.toLowerCase()) return false;
      if (te.what) return ev.obj ? fits(te.what, ev.obj) : false;
      return whoMatches(te.who, ev.seat, listener);
    // "When that mana is spent to cast …": the live table notes which permanents' mana paid for a spell
    // (rules/engine/live.ts `manaFrom`); this card's mana was among it.
    case 'mana_spent':
      if (ev.kind !== 'mana_spent' || !ev.sources.includes(listener.iid)) return false;
      return te.what ? fits({ ...te.what, quantifier: 'a', noun: undefined, controller: undefined }, { ...ev.obj, iid: undefined }) : true;
    case 'put_into_command_zone': {
      if (ev.kind !== 'to_command') return false;
      const from = te.from ?? 'anywhere';
      if (from !== 'anywhere' && from !== ev.from) return false;
      // Off the battlefield a card has an owner, not a controller: "your commander", "a creature you control" (as it last was).
      return fits({ ...te.what, noun: te.what.noun === 'card' ? undefined : te.what.noun }, ev.obj);
    }
    case 'searches_library':
      // "searches their library": their own.
      if (ev.kind !== 'searched' || (ev.of !== undefined && ev.of !== ev.seat)) return false;
      return whoMatches(te.who, ev.seat, listener);
    case 'becomes_unblocked':
      if (ev.kind !== 'unblocked') return false;
      if (te.attacking === 'player' && ev.planeswalker) return false;
      return fits(te.what, ev.obj);
    case 'mana_ability_resolves':
      return ev.kind === 'mana_ability' ? fits(te.what, ev.obj) : false;
    default:
      // Kinds this detector doesn't see happen yet: no match, no guess.
      return false;
  }
}

/** The object or player an event is about, for "that creature" / "that player". */
export function contextOf(ev: GameEvent): TriggerContext {
  switch (ev.kind) {
    // "That spell's mana value" (the spell as cast, its X included; 202.3).
    case 'cast': return { player: ev.seat, ...(ev.iid ? { castIid: ev.iid } : {}), ...(ev.obj.manaValue !== undefined ? { lki: { manaValue: ev.obj.manaValue + (ev.obj.hasXInCost ? ev.info?.x ?? 0 : 0) } } : {}), spell: spellInfo(ev) };
    case 'step': return { player: ev.activeSeat };
    case 'state': return {};
    case 'draws': return { player: ev.seat };
    case 'life': return { player: ev.seat, amount: Math.abs(ev.delta) };
    case 'attack_declared': return { player: ev.seat, amount: ev.count };
    case 'attacks': return { player: ev.defender, iid: ev.obj.iid };
    case 'blocks': return { player: ev.attacker.controller, iid: ev.attacker.iid };
    case 'becomes_blocked': return { player: ev.obj.controller, iid: ev.obj.iid, ...(ev.by[0] ? { defender: ev.by[0].controller } : {}) };
    // Damage to a player: "that creature" / "its controller" is the creature that dealt it (Gix).
    case 'damage': return { player: ev.toSeat ?? ev.toObj?.controller, iid: ev.toObj?.iid ?? ev.source.iid, amount: ev.amount };
    case 'token_created': return { player: ev.seat, iid: ev.obj.iid };
    case 'counter_placed': return { player: ev.obj.controller, iid: ev.obj.iid, amount: ev.amount };
    case 'last_counter_removed': return { player: ev.obj.owner ?? ev.obj.controller, iid: ev.obj.iid };
    case 'player_counter_placed': return { player: ev.seat, amount: ev.amount };
    case 'discards': return { player: ev.seat, iid: ev.obj.iid };
    case 'cycled': return { player: ev.seat, iid: ev.obj.iid, ...(ev.x !== undefined ? { x: ev.x } : {}) }; // 107.3e
    case 'destroyed': case 'sacrificed': return { player: ev.seat, iid: ev.obj.iid, lki: lastKnown(ev.obj) };
    case 'land_played': return { player: ev.seat, iid: ev.obj.iid };
    case 'keyword_action': return { player: ev.seat, iid: ev.obj?.iid };
    case 'room': return { player: ev.seat };
    case 'milled': return { player: ev.seat, iid: ev.obj.iid };
    case 'targeted': return { player: ev.bySeat, iid: ev.obj?.iid, ...(ev.stackId ? { stackId: ev.stackId } : {}) };
    case 'activated': return { player: ev.seat, iid: ev.obj.iid, ...(ev.stackId ? { stackId: ev.stackId } : {}) };
    case 'ability_triggered': return { player: ev.seat, iid: ev.obj.iid, stackId: ev.stackId };
    case 'spell_copied': return { player: ev.seat, ...(ev.stackId ? { stackId: ev.stackId } : {}) };
    case 'player_attacked': return { player: ev.seat };
    case 'searched': return { player: ev.seat };
    case 'unblocked': return { player: ev.defender, iid: ev.obj.iid };
    case 'mana_ability': return { player: ev.seat, iid: ev.obj.iid, amount: ev.amount };
    case 'mana_spent': return { player: ev.seat, iid: ev.obj.iid, ...(ev.stackId ? { stackId: ev.stackId } : {}) };
    default: return {
      player: ev.obj.controller, iid: ev.obj.iid,
      // It left the battlefield: what it was as it last existed there (603.10a, 608.2h).
      ...(ev.kind === 'dies' || ev.kind === 'leaves' ? { lki: lastKnown(ev.obj) }
        : ev.kind === 'to_graveyard' || ev.kind === 'to_command' ? (ev.last ? { lki: lastKnown(ev.last) } : { lki: { ...lastSize(ev.obj), ...(ev.obj.manaValue !== undefined ? { manaValue: ev.obj.manaValue } : {}) } }) : {}),
    };
  }
}

// 603.10a: leaves-the-battlefield abilities look back, and so do sacrificing a permanent (Korvold sacrificing itself) and a card leaving a graveyard.
const LOOKS_BACK = (ev: GameEvent) => ev.kind === 'dies' || ev.kind === 'leaves' || ev.kind === 'sacrificed' || ev.kind === 'destroyed' || ev.kind === 'left_graveyard' || ((ev.kind === 'to_graveyard' || ev.kind === 'to_command') && ev.from === 'battlefield');

/**
 * 603.6c: an ability that triggers on a card being put into a zone "from anywhere" is never a leaves-the-battlefield
 * ability: it doesn't look back, even when the card came from the battlefield. (A card's own such ability works from
 * the graveyard, see `arrivesInYard`; a token stops existing there, so its own is still heard from where it was.)
 */
function fromAnywhere(te: TriggerEvent, ev: GameEvent): boolean {
  if (te.on === 'any_of') return te.events.every((e) => fromAnywhere(e, ev));
  if (te.on !== 'put_into_graveyard' && te.on !== 'put_into_command_zone') return false;
  return (te.from ?? 'anywhere') === 'anywhere' && !(te.what.quantifier === 'this' && 'obj' in ev && !!ev.obj?.isToken);
}

/** Do this listener's abilities of this level, or behind this door, work now (716.2a, 709.5)? Asked by every loop over a listener's abilities. */
const works = (a: Ability, l: Listener): boolean => {
  const t = a as { level?: number; door?: number };
  return !(t.level !== undefined && t.level > (l.level ?? 1)) && !(t.door !== undefined && l.zone === 'battlefield' && l.doors?.[`door${t.door}`] !== '1');
};

/** The "triggers an additional time" effects the listener's controller has that cover this event, each with its extra times (603.2d). */
function additionalTimes(ev: GameEvent, listener: Listener, all: Listener[], doubles?: DetectOptions['doubles'], /** The same happening under its other names: a creature that died also left the battlefield (rulings on "a creature dying causes …"). */ same: GameEvent[] = []): Map<string, number> {
  // 603.2d, 110.1: they all say "a triggered ability of a permanent (or creature) you control": one of a card in a
  // graveyard or hand, or of an emblem, isn't.
  const extra = new Map<string, number>();
  if (listener.zone !== 'battlefield') return extra;
  for (const p of all) {
    if (p.zone !== 'battlefield' || p.controller !== listener.controller || !p.behaviour) continue;
    for (const [k, f] of (p.face !== undefined ? [p.behaviour.faces[p.face]].filter(Boolean) : p.behaviour.faces).entries()) for (const [n, a] of f.abilities.entries()) {
      if (a.kind !== 'replacement' || a.effect.kind !== 'multiply' || a.effect.what !== 'triggers' || a.condition !== undefined || !works(a, p)) continue;
      const e = a.effect;
      if (e.cause && ![ev, ...same].some((x) => matches(e.cause!, x, { iid: p.iid, controller: p.controller }))) continue;
      // 603.2d: only abilities of the permanents the effect names ("a legendary creature you control") trigger again.
      if (e.filter && typeof e.filter === 'object' && doubles && doubles(e.filter, listener, p, ev) === false) continue;
      extra.set(`${p.iid}:${k}:${n}`, e.plus ?? ((e.factor ?? 2) - 1));
    }
  }
  return extra;
}
const totalOf = (m: Map<string, number>) => [...m.values()].reduce((n, x) => n + x, 0);

/** The static abilities on the battlefield that stop triggers, with the permanent each is of. */
type Quiet = { by: Listener; effect: Extract<StaticEffect, { kind: 'no_triggers' }> };
function quietOf(all: Listener[], condition?: DetectOptions['condition']): Quiet[] {
  const out: Quiet[] = [], looked = new Set<string>();
  for (const p of all) {
    if (p.zone !== 'battlefield' || !p.behaviour || looked.has(p.iid)) continue;
    looked.add(p.iid);
    for (const f of p.face !== undefined ? [p.behaviour.faces[p.face]].filter(Boolean) : p.behaviour.faces) for (const a of f.abilities) if (a.kind === 'static' && a.effect.kind === 'no_triggers' && (a.zone ?? 'battlefield') === 'battlefield' && works(a, p) && (a.condition === undefined || condition?.(a.condition, p, {}) === true)) out.push({ by: p, effect: a.effect });
  }
  return out;
}
/** Does this static ability keep the event from triggering abilities of that player's permanents? */
const silences = (q: Quiet, ev: GameEvent, seat: SeatId) => matches(q.effect.cause, ev, { iid: q.by.iid, controller: q.by.controller }) === true && (q.effect.whose === 'any' || (q.effect.whose === 'you') === (seat === q.by.controller));

/**
 * How many times a triggered ability no record carries (ward, evoke, offspring, squad, a permanent's gift) triggers for
 * this event: it is an ability of its permanent like any other, so what makes those trigger again (603.2d), or stops
 * them, covers it too. `stopper`: what keeps it from triggering at all.
 */
export function timesTriggered(ev: GameEvent, listener: Listener, all: Listener[], opts: Pick<DetectOptions, 'doubles' | 'condition'> = {}): { times: number; stopper?: Listener } {
  const stopper = quietOf(all, opts.condition).find((q) => silences(q, ev, listener.controller))?.by;
  return stopper ? { times: 0, stopper } : { times: 1 + totalOf(additionalTimes(ev, listener, all, opts.doubles)) };
}

/**
 * 603.2c: the batch of simultaneous events a trigger event counts this one in, or null when each event sets it off by
 * itself. `sum`: "that much" is all the batch's damage added up; else it is how many objects there were.
 */
export function batchIn(te: TriggerEvent, ev: GameEvent): { key: string; sum: boolean } | null {
  const what = 'what' in te && te.what && typeof te.what === 'object' ? (te.what as ObjectSpec) : null;
  const oneOrMore = what?.quantifier === 'one_or_more' || (te.on === 'dealt_damage' && !!te.oncePerBatch);
  // Two instructions of one resolution are two events (603.2c): the parts the resolution marked.
  const part = partOf(ev), of = part !== undefined ? `#${part}` : '';
  if (ev.kind === 'damage') {
    // "Whenever this deals damage": all it deals at the same time, to whatever, is one event of its.
    if (te.on === 'deals_damage' && (te.to ?? 'any') === 'any') return { key: `by${ev.source.iid}${of}`, sum: true };
    // "Whenever this is dealt damage": damage several sources deal it at the same time is one event (603.2c, 120.3): one trigger, all of it.
    if (te.on === 'dealt_damage' && !oneOrMore) return { key: `hurt${ev.toSeat ?? ev.toObj?.iid}${of}`, sum: true };
  }
  if (!oneOrMore) return null;
  // "One or more creatures deal combat damage to a player": once per player dealt damage.
  if (te.on === 'deals_combat_damage_to_player' && ev.kind === 'damage') return { key: `${te.oncePerBatch ? `by${ev.source.controller}` : ev.toSeat ?? ev.toObj?.iid}${of}`, sum: false };
  // "One or more … attack a player" (once for each player attacked): one batch per defending player.
  if (te.on === 'attacks' && te.perPlayerAttacked && ev.kind === 'attacks') return { key: `${ev.defender}${of}`, sum: false };
  // "Whenever an opponent discards one or more cards": each player's is an event of its own.
  if ('who' in te && te.who && te.who !== 'you' && 'seat' in ev) return { key: `p${ev.seat}${of}`, sum: false };
  return { key: of, sum: false };
}

export interface DetectOptions {
  memory?: TurnMemory;
  /** Which time a listener has been on the battlefield (400.7): part of what "only once each turn" is remembered by. */
  entered?: (listener: Listener) => number;
  /** Evaluate an intervening "if" for a listener (603.4); null = can't tell. */
  condition?: (c: Condition, listener: Listener, context: TriggerContext, ev?: GameEvent) => boolean | null;
  /** The spell just cast, when its own "when you cast this" abilities should listen (zone 'stack'). */
  spell?: Listener;
  /** Works out a number a listener's filter compares with (603.2: "a creature with power greater than this one's"). */
  amount?: (a: Amount, listener: Listener) => number | null;
  /** Is the listener one of the permanents a "triggers an additional time" effect of `by` names? null = can't tell. */
  doubles?: (filter: ObjectSpec, listener: Listener, by: Listener, ev: GameEvent) => boolean | null;
  /** The listeners just before instruction `step` of a resolution (608.2c): what the instructions before it changed counts. Null: as `lookBack`. */
  lookBackAt?: (step: number) => Listener[] | null;
}

/**
 * Everything that triggers from one batch of simultaneous events.
 * `lookBack` / `lookForward`: listeners just before and just after the batch.
 */
export function detectTriggers(events: GameEvent[], lookBack: Listener[], lookForward: Listener[], opts: DetectOptions = {}): Detection {
  const out: Detection = { triggered: [], unsure: [], fired: [], seen: {}, stopped: [] };
  const memory = opts.memory;
  const batchFired = new Map<string, Triggered>(); // "one or more": once per batch
  const batchOf = new Map<Triggered, string>(); // the batch each trigger belongs to
  const again = new Map<string, Map<string, number>>(); // what makes each batch's trigger trigger again (603.2d)
  const firedNow = new Set<string>();
  // Static abilities that stop triggers (see below), found once for the batch.
  const quiet = quietOf([...lookForward, ...lookBack], opts.condition);
  const seats = [...new Set([...lookForward, ...lookBack].map((l) => l.controller))];

  // Which instruction of the resolution each permanent first left the battlefield in, and last entered it in.
  const leftIn = new Map<string, number>(), enteredIn = new Map<string, number>();
  for (const e of events) {
    const n = stepOf(e);
    if (n === undefined || (e.kind !== 'leaves' && e.kind !== 'enters') || !e.obj.iid) continue;
    if (e.kind === 'enters') enteredIn.set(e.obj.iid, n);
    else if (!leftIn.has(e.obj.iid)) leftIn.set(e.obj.iid, n);
  }

  // 708.3: the permanents that entered face down in this batch (turned face up since, or not).
  const cameFaceDown = new Set(events.flatMap((e) => (e.kind === 'enters' && e.obj.iid && e.obj.faceDown ? [e.obj.iid] : [])));

  // The cards put into a graveyard, with the instruction that did it.
  const buried = new Set(events.flatMap((e) => ((e.kind === 'dies' || e.kind === 'to_graveyard') && e.obj.iid ? [`${e.obj.iid}:${stepOf(e) ?? ''}`] : [])));

  const all = withDerived(events);
  for (const ev of all) {
    const back = LOOKS_BACK(ev);
    const put = ev.kind === 'to_graveyard' || ev.kind === 'to_command';
    const step = stepOf(ev);
    // Each ability is heard from where 603.10 looks for it: the battlefield just before the event for the ones that look
    // back, the one just after it for the others. In a resolution of several instructions neither is the one before or
    // after the whole of it (603.2, 608.2c): an instruction may have taken a permanent away, or brought one, in between.
    // (With the board as the instructions before this one left it: a creature that lost its abilities a moment ago has none
    // to look back at, and one freed of whatever took them has them again, 603.10a.)
    const then = step !== undefined && (back || leftIn.size) ? opts.lookBackAt?.(step) ?? null : null;
    const past = then ?? lookBack;
    const before = back || (step !== undefined && leftIn.size) ? past.filter((l) => l.zone === 'battlefield') : [];
    const now = lookForward.filter((l) => l.zone === 'battlefield');
    /** Is this the wrong moment to hear that ability from (it is heard from the other list)? `at`: the listener's place in `listeners`. */
    const elsewhere = (a: Extract<Ability, { kind: 'triggered' }>, at: number) => {
      if (at >= before.length + now.length) return false;
      const old = at < before.length, looks = back && !(put && fromAnywhere(a.event, ev));
      if (step === undefined || (then && looks)) return old !== looks;
      const left = leftIn.get(listeners[at].iid), entered = enteredIn.get(listeners[at].iid);
      // It looks back: there before the event if it hadn't left in an earlier instruction, or entered in one.
      if (looks) return old ? left !== undefined && left < step : !(entered !== undefined && entered < step);
      // It doesn't: there after the event if it left in a later instruction, or didn't enter in a later one.
      return old ? !(left !== undefined && left > step) : entered !== undefined && entered > step;
    };
    const listeners: Listener[] = [
      ...before,
      ...now,
      // A card's own "when this leaves your graveyard" is on the card as it was there (603.10a).
      ...(ev.kind === 'left_graveyard' ? lookBack : lookForward).filter((l) => l.zone !== 'battlefield'),
      ...(opts.spell && ev.kind === 'cast' && ev.iid === opts.spell.iid ? [opts.spell] : []),
    ];
    // "Permanents entering don't cause abilities of permanents your opponents control to trigger" (Elesh Norn, Mother of
    // Machines): the controllers whose permanents this event triggers nothing of.
    const silenced = new Map<SeatId, Listener>();
    for (const q of quiet) {
      for (const seat of seats) if (!silenced.has(seat) && silences(q, ev, seat)) silenced.set(seat, q.by);
    }
    for (const [at, l] of listeners.entries()) {
      if (!l.behaviour) continue;
      const stopper = l.zone === 'battlefield' ? silenced.get(l.controller) : undefined;
      if (stopper) {
        // Said, so the player sees why nothing happened: each of this permanent's abilities that would have triggered.
        l.behaviour.faces.forEach((f, face) => f.abilities.forEach((a: Ability) => {
          if (a.kind !== 'triggered' || (l.face !== undefined && face !== l.face) || (a.zone ?? 'battlefield') !== 'battlefield' || !works(a, l)) return;
          if (elsewhere(a, at)) return;
          if (matches(a.event, ev, l, memory, opts.amount ? (x) => opts.amount!(x, l) : undefined) !== true) return;
          const why = ev.kind === 'enters' ? `${ev.obj.name || 'a permanent'} entering` : ev.kind === 'dies' ? `${ev.obj.name || 'a creature'} dying` : 'that event';
          const line = `${stopper.behaviour?.name ?? 'A static ability'} stops ${l.behaviour!.name}'s triggered ability: ${why} doesn't cause it to trigger`;
          if (!out.stopped!.includes(line)) out.stopped!.push(line);
        }));
        continue;
      }
      l.behaviour.faces.forEach((f, face) => f.abilities.forEach((a: Ability, index) => {
        if (a.kind !== 'triggered') return;
        // 712.8: only the face it has now (up on the battlefield, the front elsewhere, the one being cast).
        if (l.face !== undefined && face !== l.face) return;
        // A triggered mana ability (605.1b: on tapping for mana, only adds mana) doesn't use the stack:
        // the engine adds its mana as the mana ability resolves (rules/engine/manaBoost.ts).
        if (a.event.on === 'tapped_for_mana' && a.effects.length && a.effects.every((e) => e.kind === 'add_mana')) return;
        if ((a.zone ?? 'battlefield') !== l.zone && !(l.zone === 'graveyard' && ev.kind === 'to_graveyard' && ev.obj.iid === l.iid && arrivesInYard(a))) return;
        if (elsewhere(a, at)) return;
        // 603.10a: an ability that works from the graveyard looks back too: its card was there before the event, not put there by it.
        if (back && l.zone === 'graveyard' && !fromAnywhere(a.event, ev) && 'obj' in ev && ev.obj?.iid !== l.iid && buried.has(`${l.iid}:${step ?? ''}`)) return;
        if (!works(a, l)) return;
        // 708.3, 708.8: it entered with no text, so its own "when this enters" and what it hears entering with it never triggered;
        // turned face up later in the same resolution, it has its abilities, but nothing enters any more. (Face down still, all it
        // has is what it was given: that hears it.)
        if (ev.kind === 'enters' && l.zone === 'battlefield' && l.behaviour!.oracleId !== '' && cameFaceDown.has(l.iid)) return;
        const m = matches(a.event, ev, l, memory, opts.amount ? (x) => opts.amount!(x, l) : undefined);
        if (m && a.event.on === 'state') {
          const so = opts.condition ? opts.condition(a.event.condition, l, {}) : null;
          if (so === null) out.unsure.push(`${l.behaviour!.name}: can't tell whether ${conditionWords(a.event.condition)}`);
          if (!so) return;
        }
        // 607.2d, 707.2: a permanent that became a copy of a "choose as it enters" card made no choice: "of the chosen type" is nothing.
        const ofChosen = m === null && l.copyChose ? (a.event as { what?: ObjectSpec }).what?.ofChosen : undefined;
        if (ofChosen && !l.copyChose!.includes(ofChosen)) return;
        // ("Mana value equal to the chosen number" likewise: with no number there is no such spell.)
        if (m === null && l.copyChose && !l.copyChose.includes('number') && /"ref":"number_chosen"/.test(JSON.stringify(a.event))) return;
        if (m === null) { out.unsure.push(`${l.behaviour!.name}: can't tell whether "${a.event.on.replace(/_/g, ' ')}" happened`); return; }
        if (!m) return;
        // 400.7: with which time it has been on the battlefield: one that left and came back is a new object, whose
        // "only once each turn" and "for the first time each turn" start afresh.
        const key = `${l.iid}:${opts.entered?.(l) ?? l.entered ?? 0}:${face}:${index}`;
        // "Becomes blocked by a creature": that creature is the blocker (509.3d).
        const blockedBy = ev.kind === 'blocks' && (a.event.on === 'any_of' ? a.event.events : [a.event]).some((x) => x.on === 'becomes_blocked' && !!x.by);
        // "Whenever one or more … enter or attack": the half of it that happened says how it is counted.
        const te = (a.event.on === 'any_of' ? a.event.events.find((x) => matches(x, ev, l, memory, opts.amount ? (y) => opts.amount!(y, l) : undefined) === true) : undefined) ?? a.event;
        const context = blockedBy ? { player: ev.obj.controller, iid: ev.obj.iid } : contextOf(ev);
        // 122.6: "whenever one or more +1/+1 counters are put on …, that many": those of the kind it names, not every kind put on at once.
        if (te.on === 'counter_placed' && te.counter && ev.kind === 'counter_placed' && ev.counts) context.amount = ev.counts[te.counter] ?? 0;
        const caveats: string[] = [];

        const what = 'what' in te && te.what && typeof te.what === 'object' ? (te.what as ObjectSpec) : null;
        const batch = batchIn(te, ev);
        const batchKey = batch ? `${key}:${batch.key}` : '';
        const oneOrMore = !!batch && !batch.sum, adds = !!batch?.sum;
        // A later event of a "one or more" batch that already triggered is part of that same trigger (603.2c):
        // it is counted below, not a second "time" this turn.
        const joins = !!batch && batchFired.has(batchKey);
        // "for the first time each turn": only the first matching event this turn counts.
        const seenBefore = (memory?.seen[key] ?? 0) + (out.seen[key] ?? 0);
        out.seen[key] = (out.seen[key] ?? 0) + 1;
        if (a.firstTimeEachTurn) {
          if (!memory) caveats.push('only the first time each turn');
          else if (seenBefore > 0 && !joins) return;
          // (It happened this turn before this had the ability, or was there at all: it isn't the first time any more, 603.2c.)
          else if (!joins && memory.turn !== undefined && soFar(memory, te, l, all).some((was) => matches(a.event, was, { iid: l.iid, controller: l.controller }) === true)) return;
        }
        // "This ability triggers only once each turn."
        if (a.oncePerTurn) {
          if (!memory) caveats.push('only once each turn');
          else if (memory.fired[key] || (firedNow.has(key) && !joins)) return;
        }
        // "You may …. Do this only once each turn" as the whole ability: once it was done this turn, the ability
        // has nothing left to do and doesn't trigger again (ruling on Riveteers Ascendancy).
        if (a.effects.length === 1 && a.effects[0].kind === 'may' && a.effects[0].oncePerTurn && memory?.turn !== undefined && (memory.seen[onceKey('may', undefined, l.iid, `${face}:${index}`, opts.entered?.(l) ?? l.entered)] ?? 0) > 0) return;
        // Intervening "if" (603.4): checked when it would trigger.
        if (a.condition !== undefined) {
          const ok = opts.condition ? opts.condition(a.condition, l, context, ev) : null;
          if (ok === false) return;
          if (ok === null) caveats.push(`only if: ${conditionWords(a.condition)} (603.4)`);
        }
        // (An optional "you may" is asked as the ability resolves, 603.5: not a caveat.)

        const more = additionalTimes(ev, l, back ? past : lookForward, opts.doubles, ev.kind === 'leaves' || (ev.kind === 'to_graveyard' && ev.from === 'battlefield') ? all.filter((x) => x.kind === 'dies' && x.obj.iid === ev.obj.iid && stepOf(x) === step) : []);
        const prev = batch ? batchFired.get(batchKey) : undefined;
        if (prev) {
          if (adds) prev.context.amount = (prev.context.amount ?? 0) + (context.amount ?? 0);
          else {
            // "One or more …": one trigger for the batch; "them" is every object in it (603.2c).
            prev.context.amount = (prev.context.amount ?? 1) + 1;
            if (context.iid) { prev.context.iids = [...(prev.context.iids ?? []), context.iid]; if (context.lki) prev.context.lkis = { ...(prev.context.lkis ?? {}), [context.iid]: context.lki }; }
            delete prev.context.iid;
          }
          // 603.2d: the whole batch causes the trigger: what covers any object of it makes it trigger again, once, whichever came first.
          const had = again.get(batchKey)!;
          for (const [by, n] of more) {
            if (had.has(by)) continue;
            had.set(by, n);
            for (let k = 0; k < n; k++) { const t: Triggered = { ...prev, copy: totalOf(had) - n + k + 1 }; batchOf.set(t, batchKey); out.triggered.push(t); }
          }
          return;
        }
        const times = 1 + totalOf(more);
        if (batch) again.set(batchKey, more);
        firedNow.add(key);
        out.fired.push(key);
        for (let copy = 0; copy < times; copy++) {
          tick('triggered abilities');
          const t: Triggered = { sourceIid: l.iid, controller: l.controller, behaviour: l.behaviour!, face, index, event: ev, copy, context: { ...context, ...(oneOrMore ? { amount: 1, ...(context.iid ? { iids: [context.iid], ...(context.lki ? { lkis: { [context.iid]: context.lki } } : {}) } : {}) } : {}) }, caveats };
          if (batch) { if (copy === 0) batchFired.set(batchKey, t); batchOf.set(t, batchKey); }
          out.triggered.push(t);
        }
      }));
    }
  }
  // Copies of a "one or more" trigger share the batch's count.
  for (const t of out.triggered) {
    const first = batchFired.get(batchOf.get(t) ?? '');
    if (first && t !== first) t.context = { ...first.context };
  }
  out.unsure = [...new Set(out.unsure)];
  return out;
}

/**
 * What is kept of the turn before this one ("last turn"), by the event a condition asks about; a condition about any
 * other event can't be judged a turn later (rules/engine/conditions.ts says so instead of "it didn't happen").
 */
const KEPT_OF_LAST_TURN: Partial<Record<TriggerEvent['on'], GameEvent['kind']>> = { enters: 'enters', landfall: 'enters', cast: 'cast', dies: 'dies', gains_life: 'life', loses_life: 'life', attack_declared: 'attack_declared' };
const KEPT_KINDS = new Set<GameEvent['kind']>(Object.values(KEPT_OF_LAST_TURN));
export const keptOfLastTurn = (e: TriggerEvent): boolean => (e.on === 'any_of' ? e.events.every(keptOfLastTurn) : e.on in KEPT_OF_LAST_TURN);

/**
 * The memory of turn `turn`: the one given when it is that turn's, else a fresh one that keeps the
 * turn that just ended as "last turn" (only what conditions can ask about it: `KEPT_OF_LAST_TURN`).
 */
export function memoryFor(memory: TurnMemory | undefined, turn: number): TurnMemory {
  if (!memory) return emptyMemory(turn);
  if (memory.turn === turn) return memory;
  // Whose turn is ending, and whom they attacked in it: kept from turn to turn, one entry per player.
  const step = memory.events.find((e) => e.kind === 'step' || e.kind === 'attack_declared');
  const active = step?.kind === 'step' ? step.activeSeat : step?.kind === 'attack_declared' ? step.seat : undefined;
  const attackedLast = active === undefined ? memory.attackedLast
    : { ...(memory.attackedLast ?? {}), [String(active)]: [...new Set(memory.events.flatMap((e) => (e.kind === 'attack_declared' && e.seat === active ? e.players ?? e.defenders : [])))] };
  return { ...emptyMemory(turn), last: { turn: memory.turn, events: memory.events.filter((e) => KEPT_KINDS.has(e.kind)) }, ...(attackedLast ? { attackedLast } : {}) };
}

/** Add a detection's results and the batch's events to the turn memory. */
/**
 * This turn's events before now that "for the first time each turn" counts. What happened to the permanent itself counts
 * only since it entered: one that left and came back is a new object (400.7).
 */
function soFar(memory: TurnMemory, te: TriggerEvent, l: Listener, now: GameEvent[]): GameEvent[] {
  const what = 'what' in te && te.what && typeof te.what === 'object' ? (te.what as ObjectSpec) : null;
  if (what?.quantifier !== 'this') return memory.events;
  const came = (e: GameEvent) => e.kind === 'enters' && e.obj.iid === l.iid;
  // (What it entered with was put on it as it entered, 122.6a: it is part of that same moment.)
  return now.some(came) ? [] : memory.events.slice(memory.events.reduce((at, e, k) => (came(e) ? k + 1 : at), 0));
}

export function remember(memory: TurnMemory, events: GameEvent[], d: Pick<Detection, 'fired' | 'seen'>, turn: number): TurnMemory {
  const m = memoryFor(memory, turn);
  const seen = { ...m.seen };
  for (const [k, n] of Object.entries(d.seen)) seen[k] = (seen[k] ?? 0) + n;
  return { turn, events: [...m.events, ...events], fired: { ...m.fired, ...Object.fromEntries(d.fired.map((k) => [k, true as const])) }, seen, ...(m.last ? { last: m.last } : {}), ...(m.attackedLast ? { attackedLast: m.attackedLast } : {}) };
}

/** A snapshot for an event, from the table it happened on. */
export const snapshot = objInfo;

/** Type lines of the spells `seat` cast this turn, from the turn's memory (for "your second spell each turn", storm). */
export function castsThisTurn(memory: TurnMemory | undefined, turn: number, seat?: SeatId): string[] {
  if (!memory || memory.turn !== turn) return [];
  return memory.events.flatMap((e) => (e.kind === 'cast' && (seat === undefined || e.seat === seat) ? [e.obj.typeLine] : []));
}
