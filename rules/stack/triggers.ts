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
import type { Ability, CardBehaviour, Condition, ObjectSpec, TriggerEvent } from '../behaviour/types';
import { defIdOf, fitsObject, objInfo, type ObjInfo } from '../engine/objects';
import type { TriggerContext } from './stack';
import { tick } from '../engine/budget';

export type GameEvent =
  | { kind: 'enters'; obj: ObjInfo; from: ZoneId | null }
  | { kind: 'dies'; obj: ObjInfo }
  /** Left the battlefield for any zone (null: a token that stopped existing on its way). */
  | { kind: 'leaves'; obj: ObjInfo; to: ZoneId | null }
  | { kind: 'to_graveyard'; obj: ObjInfo; from: ZoneId }
  /** A step or phase began (the "at the beginning of …" triggers, 503.1, 504.2, 507.1, 513.1). */
  | { kind: 'step'; step: Step; activeSeat: SeatId }
  | { kind: 'cast'; seat: SeatId; iid?: string; obj: ObjInfo; /** Type lines of spells this seat cast earlier this turn. */ priorCasts: string[]; /** How it was cast, when the table recorded it. */ info?: CastInfo }
  /** One card drawn (each card is its own event, 121.2). `index`: how many this seat drew this turn, this one included. */
  | { kind: 'draws'; seat: SeatId; index: number; firstInDrawStep: boolean }
  | { kind: 'life'; seat: SeatId; delta: number }
  | { kind: 'token_created'; seat: SeatId; obj: ObjInfo }
  | { kind: 'tapped'; obj: ObjInfo; tapped: boolean; forMana?: boolean }
  | { kind: 'sacrificed'; seat: SeatId; obj: ObjInfo }
  | { kind: 'land_played'; seat: SeatId; obj: ObjInfo }
  /**
   * Counters were put on a permanent by one event (122.6): one per permanent, `amount` all it got,
   * `counts` by kind when it got several kinds at once.
   */
  | { kind: 'counter_placed'; obj: ObjInfo; counter: string; amount: number; by: SeatId; counts?: Record<string, number> }
  /** A face-down permanent was turned face up (708.8, 116.2b). */
  | { kind: 'turned_face_up'; obj: ObjInfo }
  /** Counters were put on a player (poison, 122.1f): "on a permanent or player" triggers see it. */
  | { kind: 'player_counter_placed'; seat: SeatId; counter: string; amount: number; by: SeatId }
  /** A card went from a hand to a graveyard (discarding). */
  | { kind: 'discards'; seat: SeatId; obj: ObjInfo }
  /** A card was discarded to pay a cycling cost (702.29c): "when you cycle this", "whenever you cycle a card". */
  | { kind: 'cycled'; seat: SeatId; obj: ObjInfo }
  // Combat (rules/engine/combat.ts).
  | { kind: 'attacks'; obj: ObjInfo; defender: SeatId; planeswalker?: string; alone: boolean }
  | { kind: 'attack_declared'; seat: SeatId; count: number; defenders: SeatId[] }
  | { kind: 'blocks'; obj: ObjInfo; attacker: ObjInfo }
  | { kind: 'becomes_blocked'; obj: ObjInfo; by: ObjInfo[] }
  | { kind: 'damage'; source: ObjInfo; combat: boolean; amount: number; toSeat?: SeatId; toObj?: ObjInfo }
  /** A keyword action was done (701: investigate, proliferate, connive, explore, …; also 'monarch', 'initiative'). */
  | { kind: 'keyword_action'; seat: SeatId; name: string; obj?: ObjInfo }
  /** A Class became this level (716.2c: "When this Class becomes level N"). */
  | { kind: 'level'; obj: ObjInfo; level: number }
  /** A player's venture marker moved into a dungeon room (309.4c): the room's ability triggers. */
  | { kind: 'room'; seat: SeatId; dungeon: string; room: string };

/** What happened this turn, for "once each turn", "first time each turn" and "if … this turn". */
export interface TurnMemory {
  turn: number;
  events: GameEvent[];
  /** Abilities (`iid:face:index`) that triggered this turn. */
  fired: Record<string, true>;
  /** Matching events per ability this turn, for "the first time each turn". */
  seen: Record<string, number>;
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
}

export interface Listener {
  iid: string;
  controller: SeatId;
  zone: ZoneId | 'stack';
  behaviour: CardBehaviour | null;
  /** What it is attached to (Auras, Equipment), for "equipped / enchanted creature" triggers. */
  attachedTo?: string | null;
  /** A Class's level (716): abilities of a higher level don't work yet. */
  level?: number;
}
/** @deprecated name kept for callers: a listener on the battlefield. */
export type Permanent = Listener;

/** Every card whose abilities may trigger from where it is: permanents, plus cards whose abilities work from their zone. */
export function listenersOf(table: TableState, behaviourOf: (defId: string) => CardBehaviour | null): Listener[] {
  const out: Listener[] = [];
  for (const p of table.players) {
    for (const zone of ['battlefield', 'graveyard', 'hand', 'exile', 'command'] as ZoneId[]) {
      for (const iid of p.zones[zone]) {
        const c = table.cards[iid];
        if (!c) continue; // hidden from this phone (a placeholder id)
        const b = behaviourOf(defIdOf(c));
        if (!b) continue;
        if (zone !== 'battlefield' && !b.faces.some((f) => f.abilities.some((a) => a.kind === 'triggered' && a.zone === zone))) continue;
        out.push({ iid, controller: zone === 'battlefield' ? c.controller : c.owner, zone, behaviour: b, ...(zone === 'battlefield' ? { attachedTo: c.attachedTo } : {}), ...(c.chosen?.level ? { level: Number(c.chosen.level) } : {}) });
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

/** Does trigger event `te` match game event `ev` for this listener? null = can't tell. */
export function matches(te: TriggerEvent, ev: GameEvent, listener: { iid: string; controller: SeatId; attachedTo?: string | null }, memory?: TurnMemory): boolean | null {
  const view = { controller: listener.controller, sourceIid: listener.iid, ...(listener.attachedTo !== undefined ? { attachedTo: listener.attachedTo } : {}) };
  const fits = (spec: ObjectSpec, obj: ObjInfo) => fitsObject({ ...spec, quantifier: spec.quantifier === 'one_or_more' ? 'a' : spec.quantifier }, obj, view);
  switch (te.on) {
    case 'any_of': {
      let unsure = false;
      for (const sub of te.events) {
        const m = matches(sub, ev, listener, memory);
        if (m) return true;
        if (m === null) unsure = true;
      }
      return unsure ? null : false;
    }
    case 'enters':
      if (ev.kind !== 'enters') return false;
      if (te.untapped) return null;
      if (te.from && te.from !== ev.from) return false;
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
      return fits({ ...te.what, noun: te.what.noun === 'card' ? undefined : te.what.noun }, ev.obj);
    }
    case 'step': {
      if (ev.kind !== 'step' || STEP_OF[te.step] !== ev.step) return false;
      switch (te.whose) {
        case 'your': return ev.activeSeat === listener.controller;
        case 'each': return true;
        case 'opponent': return ev.activeSeat !== listener.controller;
        default: return null; // "enchanted player's upkeep", "the next end step": not from a permanent's own record
      }
    }
    case 'cast': {
      if (ev.kind !== 'cast') return false;
      if (te.orCopy) return null;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      if (te.what.quantifier === 'this') return ev.iid === listener.iid;
      const spellFits = (typeLine: string) => fits({ ...te.what, quantifier: 'a', noun: undefined }, { ...ev.obj, iid: undefined, typeLine });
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
    case 'tapped_for_mana':
      if (ev.kind !== 'tapped' || !ev.tapped || !ev.forMana) return false;
      return fits(te.what, ev.obj);
    case 'turned_face_up':
      if (ev.kind !== 'turned_face_up') return false;
      return fits(te.what, ev.obj);
    case 'land_played': {
      if (ev.kind !== 'land_played') return false;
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
        if (typeof te.what === 'string') return whoMatches(te.what, ev.seat, listener);
        const orPlayer = (te.what as ObjectSpec & { orPlayer?: string }).orPlayer;
        return orPlayer ? whoMatches(orPlayer, ev.seat, listener) : false;
      }
      if (ev.kind !== 'counter_placed' || ev.amount <= 0) return false;
      if (te.counter && te.counter !== ev.counter && !ev.counts?.[te.counter]) return false;
      if (te.by && whoMatches(te.by, ev.by, listener) !== true) return whoMatches(te.by, ev.by, listener);
      if (typeof te.what === 'string') return null;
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
      if (attackingWhom === 'opponent' && ev.planeswalker) return false;
      if (te.how === 'alone') return ev.alone ? fits(what as ObjectSpec, ev.obj) : false;
      if (te.how) return null;
      return fits(what as ObjectSpec, ev.obj);
    }
    case 'attack_declared': {
      if (ev.kind !== 'attack_declared') return false;
      const w = whoMatches(te.who, ev.seat, listener);
      if (w !== true) return w;
      if (te.perPlayerAttacked) return null; // the caller expands per defender
      return ev.count >= (te.min ?? 1);
    }
    case 'player_attacked':
      if (ev.kind !== 'attack_declared') return false;
      if (te.who === 'you') return ev.defenders.includes(listener.controller);
      if (te.who === 'opponent' || te.who === 'any') return null;
      return null;
    case 'blocks':
      return ev.kind === 'blocks' ? fits(te.what, ev.obj) : false;
    case 'becomes_blocked':
      return ev.kind === 'becomes_blocked' ? fits(te.what, ev.obj) : false;
    case 'deals_combat_damage_to_player': {
      if (ev.kind !== 'damage' || !ev.combat || ev.amount <= 0) return false;
      if (ev.toSeat === undefined && !(te.orPlaneswalker && ev.toObj && /planeswalker/i.test(ev.toObj.typeLine))) return false;
      if (te.player === 'opponent' && ev.toSeat === listener.controller) return false;
      return fits(te.what, ev.source);
    }
    case 'deals_damage': {
      if (ev.kind !== 'damage' || ev.amount <= 0) return false;
      if (te.combat === true && !ev.combat) return false;
      if (te.combat === false && ev.combat) return false; // "noncombat damage" (Niv-Mizzet, Visionary)
      const to = te.to ?? 'any';
      if (to === 'player' && ev.toSeat === undefined) return false;
      if (to === 'opponent' && (ev.toSeat === undefined || ev.toSeat === listener.controller)) return false;
      if (to === 'creature' && !(ev.toObj && /creature/i.test(ev.toObj.typeLine))) return false;
      return fits(te.what, ev.source);
    }
    case 'dealt_damage': {
      if (ev.kind !== 'damage' || ev.amount <= 0) return false;
      if (typeof te.what === 'string') return te.what === 'you' ? ev.toSeat === listener.controller : null;
      return ev.toObj ? fits(te.what, ev.toObj) : false;
    }
    case 'level_reached':
      return ev.kind === 'level' && ev.obj.iid === listener.iid && ev.level === te.level;
    case 'keyword_action':
      if (ev.kind !== 'keyword_action' || ev.name !== te.name.toLowerCase()) return false;
      if (te.what) return ev.obj ? fits(te.what, ev.obj) : false;
      return whoMatches(te.who, ev.seat, listener);
    default:
      // Kinds this detector doesn't see happen yet: no match, no guess.
      return false;
  }
}

/** The object or player an event is about, for "that creature" / "that player". */
function contextOf(ev: GameEvent): TriggerContext {
  switch (ev.kind) {
    case 'cast': return { player: ev.seat };
    case 'step': return { player: ev.activeSeat };
    case 'draws': return { player: ev.seat };
    case 'life': return { player: ev.seat, amount: Math.abs(ev.delta) };
    case 'attack_declared': return { player: ev.seat };
    case 'attacks': return { player: ev.defender, iid: ev.obj.iid };
    case 'blocks': return { player: ev.attacker.controller, iid: ev.attacker.iid };
    case 'becomes_blocked': return { player: ev.obj.controller, iid: ev.obj.iid };
    // Damage to a player: "that creature" / "its controller" is the creature that dealt it (Gix).
    case 'damage': return { player: ev.toSeat ?? ev.toObj?.controller, iid: ev.toObj?.iid ?? ev.source.iid, amount: ev.amount };
    case 'token_created': return { player: ev.seat, iid: ev.obj.iid };
    case 'counter_placed': return { player: ev.obj.controller, iid: ev.obj.iid, amount: ev.amount };
    case 'player_counter_placed': return { player: ev.seat, amount: ev.amount };
    case 'discards': case 'cycled': return { player: ev.seat, iid: ev.obj.iid };
    case 'sacrificed': return { player: ev.seat, iid: ev.obj.iid, ...(ev.obj.power !== undefined ? { lki: { power: ev.obj.power, ...(ev.obj.toughness !== undefined ? { toughness: ev.obj.toughness } : {}), ...(ev.obj.manaValue !== undefined ? { manaValue: ev.obj.manaValue } : {}) } } : {}) };
    case 'land_played': return { player: ev.seat, iid: ev.obj.iid };
    case 'keyword_action': return { player: ev.seat, iid: ev.obj?.iid };
    case 'room': return { player: ev.seat };
    default: return {
      player: ev.obj.controller, iid: ev.obj.iid,
      // It left the battlefield: what it was as it last existed there (603.10a, 608.2h).
      ...((ev.kind === 'dies' || ev.kind === 'leaves' || ev.kind === 'to_graveyard') && (ev.obj.power !== undefined || ev.obj.manaValue !== undefined)
        ? { lki: { ...(ev.obj.power !== undefined ? { power: ev.obj.power } : {}), ...(ev.obj.toughness !== undefined ? { toughness: ev.obj.toughness } : {}), ...(ev.obj.manaValue !== undefined ? { manaValue: ev.obj.manaValue } : {}) } } : {}),
    };
  }
}

// 603.10a: leaves-the-battlefield abilities look back, and so does sacrificing a permanent (Korvold sacrificing itself).
const LOOKS_BACK = (ev: GameEvent) => ev.kind === 'dies' || ev.kind === 'leaves' || ev.kind === 'sacrificed' || (ev.kind === 'to_graveyard' && ev.from === 'battlefield');

/** Extra copies from "triggers an additional time" effects the listener's controller has. */
function additionalTimes(ev: GameEvent, listener: Listener, all: Listener[]): number {
  let extra = 0;
  for (const p of all) {
    if (p.zone !== 'battlefield' || p.controller !== listener.controller || !p.behaviour) continue;
    for (const f of p.behaviour.faces) for (const a of f.abilities) {
      if (a.kind !== 'replacement' || a.effect.kind !== 'multiply' || a.effect.what !== 'triggers') continue;
      const e = a.effect;
      if (e.cause && !matches(e.cause, ev, { iid: p.iid, controller: p.controller })) continue;
      extra += e.plus ?? ((e.factor ?? 2) - 1);
    }
  }
  return extra;
}

export interface DetectOptions {
  memory?: TurnMemory;
  /** Evaluate an intervening "if" for a listener (603.4); null = can't tell. */
  condition?: (c: Condition, listener: Listener, context: TriggerContext) => boolean | null;
  /** The spell just cast, when its own "when you cast this" abilities should listen (zone 'stack'). */
  spell?: Listener;
}

/**
 * Everything that triggers from one batch of simultaneous events.
 * `lookBack` / `lookForward`: listeners just before and just after the batch.
 */
export function detectTriggers(events: GameEvent[], lookBack: Listener[], lookForward: Listener[], opts: DetectOptions = {}): Detection {
  const out: Detection = { triggered: [], unsure: [], fired: [], seen: {} };
  const memory = opts.memory;
  const batchFired = new Map<string, Triggered>(); // "one or more": once per batch
  const firedNow = new Set<string>();

  for (const ev of events) {
    const back = LOOKS_BACK(ev);
    const listeners = [
      ...(back ? lookBack.filter((l) => l.zone === 'battlefield') : lookForward.filter((l) => l.zone === 'battlefield')),
      ...lookForward.filter((l) => l.zone !== 'battlefield'),
      ...(opts.spell && ev.kind === 'cast' && ev.iid === opts.spell.iid ? [opts.spell] : []),
    ];
    for (const l of listeners) {
      if (!l.behaviour) continue;
      l.behaviour.faces.forEach((f, face) => f.abilities.forEach((a: Ability, index) => {
        if (a.kind !== 'triggered') return;
        // A triggered mana ability (605.1b: on tapping for mana, only adds mana) doesn't use the stack:
        // the engine adds its mana as the mana ability resolves (rules/engine/manaBoost.ts).
        if (a.event.on === 'tapped_for_mana' && a.effects.length && a.effects.every((e) => e.kind === 'add_mana')) return;
        if ((a.zone ?? 'battlefield') !== l.zone) return;
        if (a.level !== undefined && a.level > (l.level ?? 1)) return; // 716.2a
        const m = matches(a.event, ev, l, memory);
        if (m === null) { out.unsure.push(`${l.behaviour!.name}: can't tell whether "${a.event.on.replace(/_/g, ' ')}" happened`); return; }
        if (!m) return;
        const key = `${l.iid}:${face}:${index}`;
        const context = contextOf(ev);
        const caveats: string[] = [];

        // "for the first time each turn": only the first matching event this turn counts.
        const seenBefore = (memory?.seen[key] ?? 0) + (out.seen[key] ?? 0);
        out.seen[key] = (out.seen[key] ?? 0) + 1;
        if (a.firstTimeEachTurn) {
          if (!memory) caveats.push('only the first time each turn');
          else if (seenBefore > 0) return;
        }
        // "This ability triggers only once each turn."
        if (a.oncePerTurn) {
          if (!memory) caveats.push('only once each turn');
          else if (memory.fired[key] || firedNow.has(key)) return;
        }
        // Intervening "if" (603.4): checked when it would trigger.
        if (a.condition !== undefined) {
          const ok = opts.condition ? opts.condition(a.condition, l, context) : null;
          if (ok === false) return;
          if (ok === null) caveats.push(`only if: ${conditionWords(a.condition)} (603.4)`);
        }
        if (a.optional) caveats.push('optional ("may")');

        const what = 'what' in a.event && a.event.what && typeof a.event.what === 'object' ? (a.event.what as ObjectSpec) : null;
        // "One or more creatures deal combat damage to a player": once per player dealt damage (603.2c).
        const batchKey = a.event.on === 'deals_combat_damage_to_player' && ev.kind === 'damage' ? `${key}:${ev.toSeat ?? ev.toObj?.iid}` : key;
        if (what?.quantifier === 'one_or_more') {
          const prev = batchFired.get(batchKey);
          // "One or more …": one trigger for the batch; "them" is every object in it (603.2c).
          if (prev) { prev.context.amount = (prev.context.amount ?? 1) + 1; if (context.iid) prev.context.iids = [...(prev.context.iids ?? []), context.iid]; delete prev.context.iid; return; }
        }
        const times = 1 + additionalTimes(ev, l, back ? lookBack : lookForward);
        firedNow.add(key);
        out.fired.push(key);
        for (let copy = 0; copy < times; copy++) {
          tick('triggered abilities');
          const t: Triggered = { sourceIid: l.iid, controller: l.controller, behaviour: l.behaviour!, face, index, event: ev, copy, context: { ...context, ...(what?.quantifier === 'one_or_more' ? { amount: 1, ...(context.iid ? { iids: [context.iid] } : {}) } : {}) }, caveats };
          if (copy === 0 && what?.quantifier === 'one_or_more') batchFired.set(batchKey, t);
          out.triggered.push(t);
        }
      }));
    }
  }
  // Copies of a "one or more" trigger share the batch's count.
  for (const t of out.triggered) {
    const first = batchFired.get(`${t.sourceIid}:${t.face}:${t.index}`);
    if (first && t !== first) t.context = { ...first.context };
  }
  out.unsure = [...new Set(out.unsure)];
  return out;
}

/** Add a detection's results and the batch's events to the turn memory. */
export function remember(memory: TurnMemory, events: GameEvent[], d: Pick<Detection, 'fired' | 'seen'>, turn: number): TurnMemory {
  const m = memory.turn === turn ? memory : emptyMemory(turn);
  const seen = { ...m.seen };
  for (const [k, n] of Object.entries(d.seen)) seen[k] = (seen[k] ?? 0) + n;
  return { turn, events: [...m.events, ...events], fired: { ...m.fired, ...Object.fromEntries(d.fired.map((k) => [k, true as const])) }, seen };
}

/** A snapshot for an event, from the table it happened on. */
export const snapshot = objInfo;

/** Type lines of the spells `seat` cast this turn, from the turn's memory (for "your second spell each turn", storm). */
export function castsThisTurn(memory: TurnMemory | undefined, turn: number, seat?: SeatId): string[] {
  if (!memory || memory.turn !== turn) return [];
  return memory.events.flatMap((e) => (e.kind === 'cast' && (seat === undefined || e.seat === seat) ? [e.obj.typeLine] : []));
}
