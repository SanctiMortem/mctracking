/**
 * Virtual table — the reducer. `apply(state, event)` is the only way the
 * table changes, on the phone and (Phase 2) on the server. It never mutates
 * its input: untouched cards and players keep their identity, so React can
 * skip re-rendering them.
 *
 * `apply` throws a TableError when an event is impossible (unknown card,
 * wrong zone, not a reordering of the library). It never checks Magic rules.
 */
import { FACE_DOWN_COPY_DEF } from './faceDown';
import { isPrepared, prepareCopyDef, preparedHost } from './prepared';
import { hiddenUnder } from './linkedLook';
import { autoPlace } from './layout';
import { STEPS } from './types';
import type {
  CardDef,
  CardInstance,
  PlayerState,
  SeatId,
  TableDeck,
  TableEvent,
  TableState,
  ZoneId,
} from './types';

/** 704.6c: combat damage from one commander that makes a player lose. */
export const COMMANDER_DAMAGE_TO_LOSE = 21;

export const STARTING_LIFE = 40;
export const OPENING_HAND = 7;

export class TableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TableError';
  }
}

function emptyZones(): Record<ZoneId, string[]> {
  return { library: [], hand: [], battlefield: [], graveyard: [], exile: [], command: [] };
}

function mint(state: { nextIid: number }): string {
  const id = `c${state.nextIid}`;
  state.nextIid += 1;
  return id;
}

function newInstance(iid: string, defId: string, seat: SeatId, isToken = false): CardInstance {
  return {
    iid,
    defId,
    owner: seat,
    controller: seat,
    tapped: false,
    faceDown: false,
    faceIndex: 0,
    counters: {},
    attachedTo: null,
    pos: null,
    isToken,
  };
}

/**
 * A fresh table: every library in deck order (not shuffled yet — shuffling
 * is an event, so its result is recorded), commanders in the command zone.
 */
export function createTable(seats: { name: string; deck: TableDeck }[]): TableState {
  const state: TableState = {
    defs: {},
    cards: {},
    players: [],
    phase: 'mulligan',
    turn: 0,
    activeSeat: 0,
    nextIid: 1,
    seq: 0,
  };
  seats.forEach(({ name, deck }, seat) => {
    const zones = emptyZones();
    for (const def of deck.commanders) {
      state.defs[def.id] = def;
      const iid = mint(state);
      state.cards[iid] = { ...newInstance(iid, def.id, seat), commander: true };
      zones.command.push(iid);
    }
    for (const { def, quantity } of deck.library) {
      state.defs[def.id] = def;
      for (let i = 0; i < quantity; i++) {
        const iid = mint(state);
        state.cards[iid] = newInstance(iid, def.id, seat);
        zones.library.push(iid);
      }
    }
    state.players.push({
      seat,
      name,
      life: STARTING_LIFE,
      poison: 0,
      zones,
      commanderCasts: {},
      topRevealed: false,
      mulligans: 0,
      kept: false,
      toBottom: 0,
    });
  });
  return state;
}

// ─── Lookup ───────────────────────────────────────────────────────────────────

export interface Location {
  seat: SeatId;
  zone: ZoneId;
  index: number;
}

export function locate(state: TableState, iid: string): Location | null {
  for (const p of state.players) {
    for (const zone of Object.keys(p.zones) as ZoneId[]) {
      const index = p.zones[zone].indexOf(iid);
      if (index >= 0) return { seat: p.seat, zone, index };
    }
  }
  return null;
}

export function player(state: TableState, seat: SeatId): PlayerState {
  const p = state.players[seat];
  if (!p) throw new TableError(`No seat ${seat}`);
  return p;
}

/** Commander tax for a commander card: 2 for every earlier cast. */
export function commanderTax(state: TableState, seat: SeatId, defId: string): number {
  return 2 * (player(state, seat).commanderCasts[defId] ?? 0);
}

// ─── Copy-on-write helpers ────────────────────────────────────────────────────

/** A draft that copies each player, zone and card the first time it is touched. */
class Draft {
  readonly next: TableState;
  private players = new Set<SeatId>();
  private zones = new Set<string>();
  private cardsCopied = false;
  private touchedCards = new Set<string>();

  constructor(state: TableState) {
    this.next = { ...state, players: [...state.players] };
  }

  player(seat: SeatId): PlayerState {
    if (!this.next.players[seat]) throw new TableError(`No seat ${seat}`);
    if (!this.players.has(seat)) {
      const p = this.next.players[seat];
      this.next.players[seat] = { ...p, zones: { ...p.zones }, commanderCasts: { ...p.commanderCasts } };
      this.players.add(seat);
    }
    return this.next.players[seat];
  }

  zone(seat: SeatId, zone: ZoneId): string[] {
    const p = this.player(seat);
    const key = `${seat}:${zone}`;
    if (!this.zones.has(key)) {
      p.zones[zone] = [...p.zones[zone]];
      this.zones.add(key);
    }
    return p.zones[zone];
  }

  card(iid: string): CardInstance {
    const c = this.next.cards[iid];
    if (!c) throw new TableError(`Unknown card ${iid}`);
    if (!this.cardsCopied) {
      this.next.cards = { ...this.next.cards };
      this.cardsCopied = true;
    }
    if (!this.touchedCards.has(iid)) {
      this.next.cards[iid] = { ...c, counters: { ...c.counters } };
      this.touchedCards.add(iid);
    }
    return this.next.cards[iid];
  }

  addCard(card: CardInstance) {
    if (!this.cardsCopied) {
      this.next.cards = { ...this.next.cards };
      this.cardsCopied = true;
    }
    this.next.cards[card.iid] = card;
    this.touchedCards.add(card.iid);
  }

  deleteCard(iid: string) {
    if (!this.cardsCopied) {
      this.next.cards = { ...this.next.cards };
      this.cardsCopied = true;
    }
    delete this.next.cards[iid];
  }

  addDef(def: CardDef) {
    if (this.next.defs[def.id]) return;
    this.next.defs = { ...this.next.defs, [def.id]: def };
  }
}

function requireLocation(state: TableState, iid: string): Location {
  const loc = locate(state, iid);
  if (!loc) throw new TableError(`Card ${iid} is not at the table`);
  return loc;
}

function requireOnBattlefield(state: TableState, iid: string): Location {
  const loc = requireLocation(state, iid);
  if (loc.zone !== 'battlefield') throw new TableError(`Card ${iid} is not on the battlefield`);
  return loc;
}

function assertSameCards(current: string[], order: string[], what: string) {
  if (current.length !== order.length) throw new TableError(`${what}: wrong number of cards`);
  const set = new Set(current);
  if (new Set(order).size !== order.length || order.some((id) => !set.has(id))) {
    throw new TableError(`${what}: not a reordering of the same cards`);
  }
}

/** A card leaving the battlefield forgets everything that happened to it there. */
function resetForZoneChange(card: CardInstance) {
  // 400.7: a new object; a copy effect doesn't follow it (707.2).
  delete card.copyOf;
  delete card.ownFace;
  delete card.monstrous;
  delete card.goadedBy;
  delete card.chosen;
  card.tapped = false;
  card.faceDown = false;
  delete card.faceNo;
  card.faceIndex = 0;
  card.counters = {};
  card.attachedTo = null;
  card.pos = null;
  card.controller = card.owner;
}

/** 708.6: a card just put face down gets a number of its own, so two of them can be told apart and a later one is never taken for it. */
function numberFaceDown(d: Draft, iid: string, where: 'field' | 'exile') {
  const so = d.next.faceDownCount ?? { field: 0, exile: 0 };
  d.next.faceDownCount = { ...so, [where]: so[where] + 1 };
  d.card(iid).faceNo = so[where] + 1;
}

/** 406.3: `seat` was allowed to look at the cards hidden under `host` (hideaway): it keeps that look while they stay in exile. */
function rememberLooker(d: Draft, host: string, seat: SeatId) {
  for (const x of hiddenUnder(d.next, host)) {
    const c = d.card(x);
    if (!(c.lookers ?? []).includes(seat)) c.lookers = [...(c.lookers ?? []), seat];
  }
}

/**
 * 110.2: a permanent lies on the battlefield of whoever controls it, in a free place there (one that is attached is drawn on
 * its host wherever that lies, and keeps its place). The same object: nothing about it resets.
 */
function lieWithController(d: Draft, iid: string): void {
  const card = d.card(iid), loc = requireLocation(d.next, iid);
  if (loc.zone !== 'battlefield' || loc.seat === card.controller) return;
  d.zone(loc.seat, 'battlefield').splice(loc.index, 1);
  if (!card.attachedTo) card.pos = autoPlace(d.next, card.controller, card.defId, { faceDown: card.faceDown, faceIndex: card.faceIndex, token: card.isToken, ...(card.copyOf ? { copyOf: card.copyOf } : {}) });
  d.zone(card.controller, 'battlefield').push(iid);
}

/** The seat whose battlefield (or phased-out cards) holds this card: the mat it is drawn on. */
function seatOfField(state: TableState, iid: string): SeatId | null {
  const p = state.players.find((x) => x.zones.battlefield.includes(iid) || (x.zones.phased ?? []).includes(iid));
  return p ? p.seat : null;
}

/**
 * 723.3c: the copy of a prepared permanent's prepare spell: in its controller's exile while the permanent is prepared and
 * on the battlefield (made again as it phases in prepared), nowhere otherwise.
 */
function keepPreparedCopy(d: Draft, host: string): void {
  const card = d.next.cards[host];
  const there = Object.values(d.next.cards).find((x) => x.chosen?.preparedBy === host);
  const def = card && isPrepared(card) && d.next.players.some((p) => p.zones.battlefield.includes(host)) ? prepareCopyDef(d.next.defs[card.copyOf ?? card.defId]) : null;
  if (!def === !there) return;
  if (there) {
    const loc = locate(d.next, there.iid);
    if (loc) { const list = d.zone(loc.seat, loc.zone); list.splice(list.indexOf(there.iid), 1); }
    d.deleteCard(there.iid);
    return;
  }
  d.addDef(def!);
  const iid = mint(d.next);
  d.addCard({ ...newInstance(iid, def!.id, card.controller, true), chosen: { preparedBy: host } });
  d.zone(card.controller, 'exile').push(iid);
}

/** Move one card. A token leaving the battlefield stops existing. Library moves are collected in `libraryBatch`. */
function moveOne(
  d: Draft,
  iid: string,
  actor: SeatId,
  to: ZoneId,
  pos: { x: number; y: number } | null,
  libraryBatch: string[],
  keepCounters = false,
  put = false,
  faceDown = false,
): void {
  const loc = requireLocation(d.next, iid);
  const from = loc.zone;
  const fromList = d.zone(loc.seat, from);
  fromList.splice(fromList.indexOf(iid), 1);

  const card = d.card(iid);
  delete card.unseen; // 406.3: only while it stays in exile
  delete card.lookers;
  // A phased-out permanent moved by hand leaves like any permanent (a token stops existing).
  const leavingBattlefield = (from === 'battlefield' || (from as string) === 'phased') && to !== 'battlefield';
  // 406.3: a hideaway permanent leaving: whoever controlled it keeps looking at the card hidden under it.
  if (leavingBattlefield) rememberLooker(d, iid, card.controller);
  if (leavingBattlefield && isPrepared(card)) keepPreparedCopy(d, iid);
  // 704.5e: the copy itself is nowhere but in exile.
  if (preparedHost(card)) { d.deleteCard(iid); return; }

  if (from === 'battlefield' || (from as string) === 'phased') {
    // Anything attached to this card falls off but stays in play.
    for (const other of Object.values(d.next.cards)) {
      if (other.attachedTo === iid) {
        const o = d.card(other.iid);
        o.attachedTo = null;
        // Its own slot (several attachments would all land on the host's spot otherwise).
        o.pos = autoPlace(d.next, seatOfField(d.next, o.iid) ?? o.controller, o.defId, { faceDown: o.faceDown, faceIndex: o.faceIndex, token: o.isToken, ignore: [iid] });
      }
    }
  }

  if (card.isToken && leavingBattlefield) {
    d.deleteCard(iid);
    return;
  }

  // (Put there by an effect — commander ninjutsu, 702.49d — it wasn't cast: no tax for it, 903.8.)
  if (from === 'command' && to === 'battlefield' && !put) {
    const owner = d.player(card.owner);
    owner.commanderCasts[card.defId] = (owner.commanderCasts[card.defId] ?? 0) + 1;
  }

  // Skullbriar: its counters stay as it moves, except to a hand or library (the rules engine sets this).
  const kept = keepCounters && to !== 'hand' && to !== 'library' ? { ...card.counters } : null;
  if (to === 'battlefield') {
    if (from !== 'battlefield') {
      resetForZoneChange(card);
      card.controller = actor;
      if (kept) card.counters = kept;
    }
    card.attachedTo = null;
    // Placed as it will be seen: face down it is a nameless creature, so its real type must not pick the row.
    card.pos = pos ?? card.pos ?? autoPlace(d.next, card.controller, card.defId, { faceDown: faceDown || card.faceDown, faceIndex: card.faceIndex, token: card.isToken, ...(card.copyOf ? { copyOf: card.copyOf } : {}) });
    d.zone(card.controller, 'battlefield').push(iid);
    return;
  }

  resetForZoneChange(card);
  if (kept) card.counters = kept;
  if ((to === 'library' || to === 'hand') && d.next.hiddenIds && from !== 'library' && from !== 'hand') {
    iid = remint(d, iid);
  }
  if (to === 'library') {
    libraryBatch.push(iid);
    return;
  }
  // Graveyard and exile: the last card is the one on top.
  d.zone(card.owner, to).push(iid);
}

/** A card entering a hidden zone gets a new id (multiplayer only, plan §3.4). */
function remint(d: Draft, iid: string): string {
  const card = d.next.cards[iid];
  const next = mint(d.next);
  d.deleteCard(iid);
  d.addCard({ ...card, iid: next });
  return next;
}

function placeLibraryBatch(d: Draft, batch: string[], where: 'top' | 'bottom', under = 0) {
  // Group by owner; within one owner keep the order given (first ends highest).
  const byOwner = new Map<SeatId, string[]>();
  for (const iid of batch) {
    const owner = d.next.cards[iid].owner;
    byOwner.set(owner, [...(byOwner.get(owner) ?? []), iid]);
  }
  for (const [owner, ids] of byOwner) {
    const lib = d.zone(owner, 'library');
    if (where === 'top') lib.splice(Math.min(under, lib.length), 0, ...ids);
    else lib.push(...ids);
  }
}

function drawCards(d: Draft, seat: SeatId, count: number) {
  const lib = d.zone(seat, 'library');
  const hand = d.zone(seat, 'hand');
  const missing = Math.max(0, count) - lib.length;
  const drawn = lib.splice(0, Math.max(0, count));
  hand.push(...drawn);
  // 704.5b: drawing from an empty library is recorded; the rules engine decides what it means.
  if (missing > 0) d.player(seat).failedDraws = (d.player(seat).failedDraws ?? 0) + 1;
}

/** The next seat in turn order that is still in the game (itself when nobody else is). */
export function seatAfter(state: TableState, seat: SeatId): SeatId {
  const n = state.players.length;
  for (let i = 1; i <= n; i++) if (!state.players[(seat + i) % n].lost) return (seat + i) % n;
  return (seat + 1) % n;
}

function maybeStartPlaying(d: Draft) {
  const s = d.next;
  if (s.phase !== 'mulligan') return;
  // Somebody who left without keeping a hand is not waited for.
  const live = s.players.filter((p) => !p.lost);
  if ((live.length > 1 || s.players.length === 1) && live.every((p) => p.kept && p.toBottom === 0)) {
    s.phase = 'playing';
    s.turn = 1;
  }
}

// ─── Reducer ──────────────────────────────────────────────────────────────────

export function apply(state: TableState, event: TableEvent): TableState {
  const d = new Draft(state);
  const s = d.next;
  s.seq = state.seq + 1;

  switch (event.type) {
    case 'shuffle': {
      const lib = d.zone(event.seat, 'library');
      assertSameCards(lib, event.order, 'Shuffle');
      lib.splice(0, lib.length, ...event.order);
      break;
    }

    case 'draw':
      drawCards(d, event.seat, event.count);
      break;

    case 'mill': {
      const lib = d.zone(event.seat, 'library');
      const milled = lib.splice(0, Math.max(0, event.count));
      d.zone(event.seat, 'graveyard').push(...milled);
      break;
    }

    case 'move': {
      if (event.iids.length === 0) break;
      if (event.positions && event.positions.length !== event.iids.length) {
        throw new TableError('Move: one position per card');
      }
      const where = event.where ?? 'top';
      const batch: string[] = [];
      const bottomingFromHand =
        s.phase === 'mulligan' && event.to === 'library' && where === 'bottom';
      if (bottomingFromHand) {
        const p = state.players[event.seat];
        if (event.iids.length > p.toBottom) throw new TableError('Too many cards to the bottom');
        if (event.iids.some((iid) => !p.zones.hand.includes(iid))) {
          throw new TableError('Only cards from your hand go to the bottom now');
        }
      }
      // 903.8 (rules engine only): a commander spell cast from the command zone that left the stack without
      // resolving (countered) was still cast: it counts for the tax, like one that reached the battlefield.
      if (event.resolved && event.to !== 'battlefield') {
        for (const iid of event.iids) {
          if (requireLocation(d.next, iid).zone !== 'command') continue;
          const c = d.next.cards[iid];
          const owner = d.player(c.owner);
          owner.commanderCasts[c.defId] = (owner.commanderCasts[c.defId] ?? 0) + 1;
        }
      }
      event.iids.forEach((iid, i) =>
        moveOne(d, iid, event.seat, event.to, event.positions?.[i] ?? null, batch, !!event.keepCounters, !!event.put, !!event.faceDown && event.to === 'battlefield'),
      );
      placeLibraryBatch(d, batch, where, event.under ?? 0);
      // Put onto the battlefield face down (manifest, 701.40): part of the move, so it enters face down.
      if (event.faceDown && (event.to === 'battlefield' || event.to === 'exile')) for (const iid of event.iids) { d.card(iid).faceDown = true; numberFaceDown(d, iid, event.to === 'exile' ? 'exile' : 'field'); }
      if (event.faceDown && event.unseen && event.to === 'exile') for (const iid of event.iids) d.card(iid).unseen = true;
      if (bottomingFromHand) {
        d.player(event.seat).toBottom -= event.iids.length;
        maybeStartPlaying(d);
      }
      break;
    }

    case 'tap':
      for (const iid of event.iids) {
        requireOnBattlefield(state, iid);
        d.card(iid).tapped = event.tapped;
      }
      break;

    case 'untap_all':
      // 502.3: the permanents the seat CONTROLS (by the card, not by the list: a table saved before 2026-12-29 kept a card somebody took in its owner's).
      for (const iid of state.players.flatMap((p) => p.zones.battlefield)) {
        if (state.cards[iid].controller === event.seat && state.cards[iid].tapped) d.card(iid).tapped = false;
      }
      break;

    case 'flip':
      requireLocation(state, event.iid);
      // (Not a card turned face down in a hand, as it is cast that way: that is nobody else's to know.)
      if (event.faceDown && !d.card(event.iid).faceDown) { const z = requireLocation(state, event.iid).zone; if (z === 'battlefield' || z === 'exile') numberFaceDown(d, event.iid, z === 'exile' ? 'exile' : 'field'); }
      else if (!event.faceDown) delete d.card(event.iid).faceNo;
      d.card(event.iid).faceDown = event.faceDown;
      break;

    case 'transform': {
      requireLocation(state, event.iid);
      const card = d.card(event.iid);
      const faces = s.defs[card.defId]?.faces;
      if (!faces || faces.length < 2) throw new TableError('This card has no back face');
      // 701.27d: a double-faced card that is a copy of something is turned over, and is still that copy: the face it has
      // when the copy ends is the other one.
      if (card.copyOf) { card.ownFace = ((card.ownFace ?? card.faceIndex) + 1) % faces.length; break; }
      card.faceIndex = (card.faceIndex + 1) % faces.length;
      break;
    }

    case 'counter': {
      // On a permanent, or on a card in exile (void counters, time counters: 122.1).
      const where = requireLocation(state, event.iid);
      if (where.zone !== 'battlefield' && where.zone !== 'exile') throw new TableError(`Card ${event.iid} is not on the battlefield`);
      const card = d.card(event.iid);
      const value = (card.counters[event.kind] ?? 0) + event.delta;
      // With the rules engine on, a counter at 0 stays, so "0 loyalty" (704.5i) is visible.
      if (value <= 0 && s.step === undefined) delete card.counters[event.kind];
      else card.counters[event.kind] = Math.max(0, value);
      break;
    }

    case 'begin_turn': {
      if (s.phase !== 'playing') throw new TableError('The game has not started');
      if (state.players[event.seat]?.lost) throw new TableError('That player is out of the game');
      s.turn += 1;
      s.activeSeat = event.seat;
      s.step = 'untap';
      // Goad lasts until the goading player's next turn (701.15a).
      for (const [iid, c] of Object.entries(state.cards)) {
        if (!c.goadedBy?.includes(event.seat)) continue;
        const left = c.goadedBy.filter((x) => x !== event.seat);
        const card = d.card(iid);
        if (left.length) card.goadedBy = left; else delete card.goadedBy;
      }
      // (A table saved before 2026-12-29 kept a permanent somebody had taken in its owner's list: put right as a turn begins.)
      for (const p of state.players) for (const iid of p.zones.battlefield) if (state.cards[iid].controller !== p.seat) lieWithController(d, iid);
      break;
    }

    case 'phase': {
      // 702.26: the permanents and everything attached to them (702.26h) move between the battlefield
      // and their controller's phased-out list, as they are: no zone change, nothing resets.
      const from = event.out ? 'battlefield' : 'phased';
      const here = new Set(state.players.flatMap((p) => (from === 'battlefield' ? p.zones.battlefield : p.zones.phased ?? [])));
      const going = new Set<string>();
      const add = (iid: string) => {
        if (going.has(iid) || !here.has(iid)) return;
        going.add(iid);
        for (const o of Object.values(state.cards)) if (o.attachedTo === iid) add(o.iid);
      };
      for (const iid of event.iids) add(iid);
      for (const iid of going) {
        const loc = requireLocation(d.next, iid);
        const list = d.zone(loc.seat, loc.zone);
        list.splice(list.indexOf(iid), 1);
        const owner = d.player(state.cards[iid].controller);
        if (event.out) {
          if (!owner.zones.phased) owner.zones.phased = [];
          d.zone(owner.seat, 'phased' as ZoneId).push(iid);
        // (With its controller. A control effect that ended meanwhile, 702.26f, moves it on when the engine next looks.)
        } else d.zone(owner.seat, 'battlefield').push(iid);
        if (isPrepared(state.cards[iid])) keepPreparedCopy(d, iid);
      }
      break;
    }

    case 'choose': {
      requireLocation(state, event.iid);
      const card = d.card(event.iid);
      const chosen = { ...(card.chosen ?? {}) };
      if (event.value === null) delete chosen[event.key]; else chosen[event.key] = event.value;
      if (Object.keys(chosen).length) card.chosen = chosen; else delete card.chosen;
      if (event.key === 'prepared') keepPreparedCopy(d, event.iid);
      break;
    }

    case 'goad': {
      for (const iid of event.iids) requireOnBattlefield(state, iid);
      for (const iid of event.iids) {
        const card = d.card(iid);
        if (event.end) {
          const left = (card.goadedBy ?? []).filter((x) => x !== event.seat);
          if (left.length) card.goadedBy = left; else delete card.goadedBy;
        } else if (!card.goadedBy?.includes(event.seat)) card.goadedBy = [...(card.goadedBy ?? []), event.seat];
      }
      break;
    }

    case 'monstrous': {
      requireOnBattlefield(state, event.iid);
      if (event.off) delete d.card(event.iid).monstrous;
      else d.card(event.iid).monstrous = true;
      break;
    }

    case 'designation': {
      if (!state.players[event.seat]) throw new TableError('No such seat');
      s[event.which] = event.seat;
      break;
    }

    case 'venture': {
      if (!state.players[event.seat]) throw new TableError('No such seat');
      d.player(event.seat).dungeon = { name: event.dungeon, room: event.room };
      break;
    }

    case 'dungeon_completed': {
      const p = state.players[event.seat];
      if (!p?.dungeon) throw new TableError('Not in a dungeon');
      const me = d.player(event.seat);
      me.dungeonsDone = [...(p.dungeonsDone ?? []), p.dungeon.name];
      delete me.dungeon;
      break;
    }

    case 'step': {
      if (s.phase !== 'playing') throw new TableError('The game has not started');
      if (event.seat !== s.activeSeat) throw new TableError('Steps belong to the active player');
      const from = s.step === undefined ? -1 : STEPS.indexOf(s.step);
      const to = STEPS.indexOf(event.step);
      // Steps only move forward; cleanup may repeat (514.3a), and so may combat damage after first strike (510.4).
      const repeats = ((event.step === 'cleanup' || event.step === 'combat_damage') && s.step === event.step)
        // 500.8: an additional combat phase starts again after the end of combat, or after a main phase.
        || (event.step === 'beginning_of_combat' && (s.step === 'end_of_combat' || s.step === 'main2'))
        // 500.8, 614.10: an additional main phase right after a main phase, the combat phase before it being skipped.
        || (event.step === 'main2' && s.step === 'main2')
        // 725.2d: a combat phase an effect ended goes straight to the next one when there is one.
        || (event.step === 'beginning_of_combat' && to < from && from <= STEPS.indexOf('end_of_combat'));
      if (to < 0 || (to <= from && !repeats)) {
        throw new TableError(`Can't go from ${s.step ?? 'no step'} to ${event.step}`);
      }
      s.step = event.step;
      break;
    }

    case 'player_lost': {
      const p = state.players[event.seat];
      if (!p) throw new TableError('No such seat');
      if (p.lost) throw new TableError('That player is already out');
      d.player(event.seat).lost = event.reason;
      maybeStartPlaying(d);
      break;
    }

    case 'search_library': {
      const lib = state.players[event.seat]?.zones.library;
      if (!lib) throw new TableError('No such seat');
      const seen = new Set<string>();
      for (const f of event.found) {
        if (!lib.includes(f.iid) || seen.has(f.iid)) throw new TableError('Search: that card is not in your library');
        seen.add(f.iid);
      }
      const batch: string[] = [];
      for (const f of event.found) {
        moveOne(d, f.iid, event.seat, f.to, null, batch);
        if (f.to === 'battlefield' && f.tapped) d.card(f.iid).tapped = true;
      }
      placeLibraryBatch(d, batch, 'top');
      break;
    }

    case 'reveal': {
      const p = state.players[event.seat];
      if (!p) throw new TableError('No such seat');
      for (const iid of event.iids) {
        if (!p.zones.hand.includes(iid) && !p.zones.library.includes(iid)) throw new TableError('Reveal: that card is not in your hand or library');
      }
      break;
    }

    case 'become_copy': {
      requireOnBattlefield(state, event.iid);
      // A copy of a face-down permanent (707.2, 708.2a): the nameless 2/2, which the table may not hold yet.
      if (event.of === FACE_DOWN_COPY_DEF.id) d.addDef(FACE_DOWN_COPY_DEF);
      else if (event.of !== null && !state.defs[event.of]) throw new TableError('Copy: unknown card');
      const card = d.card(event.iid);
      // 707.8: a copy of a double-faced permanent has the face that is up there; its own face comes back with the copy's end.
      const ownFace = card.ownFace;
      if (event.of === null || event.of === card.defId) {
        delete card.copyOf;
        if (ownFace !== undefined) { card.faceIndex = ownFace; delete card.ownFace; }
      } else {
        card.copyOf = event.of;
        // (What has one face only is that face, whichever side of its own card is up: no reader finds a second one.)
        const two = (state.defs[event.of]?.faces?.length ?? 0) > 1;
        const face = event.face === 1 && two ? 1 : event.face === 0 || ownFace !== undefined || !two ? 0 : undefined;
        if (face !== undefined && face !== card.faceIndex) { card.ownFace = ownFace ?? card.faceIndex; card.faceIndex = face; }
      }
      break;
    }

    case 'control': {
      requireOnBattlefield(state, event.iid);
      if (!state.players[event.controller]) throw new TableError('No such seat');
      // 406.3: the player losing a hideaway permanent keeps looking at the card hidden under it.
      if (state.cards[event.iid].controller !== event.controller) rememberLooker(d, event.iid, state.cards[event.iid].controller);
      // 701.54a: a Ring-bearer stops being one when another player gains control of it.
      if (state.cards[event.iid].controller !== event.controller && state.cards[event.iid].chosen?.ringBearer) {
        const { ringBearer: _r, ...chosen } = state.cards[event.iid].chosen!;
        void _r;
        if (Object.keys(chosen).length) d.card(event.iid).chosen = chosen; else delete d.card(event.iid).chosen;
      }
      const card = d.card(event.iid);
      card.controller = event.controller;
      lieWithController(d, event.iid);
      break;
    }

    case 'attach': {
      requireOnBattlefield(state, event.iid);
      const card = d.card(event.iid);
      if (event.to === null) {
        const host = card.attachedTo ? state.cards[card.attachedTo] : null;
        card.attachedTo = null;
        // Its own slot beside the others (on its host's spot it looked still attached).
        void host;
        card.pos = autoPlace(s, seatOfField(s, card.iid) ?? card.controller, card.defId, { faceDown: card.faceDown, faceIndex: card.faceIndex, token: card.isToken });
        break;
      }
      if (event.to === event.iid) throw new TableError('A card cannot attach to itself');
      requireOnBattlefield(state, event.to);
      const target = state.cards[event.to];
      if (state.step !== undefined) {
        // Rules engine on: exactly where it was told (303.4b, 301.5), what the host is itself attached to doesn't
        // matter, and what is attached to this card stays on it; the state-based check takes off what may not stay.
        for (let up: CardInstance | undefined = target; up; up = up.attachedTo ? state.cards[up.attachedTo] : undefined) {
          if (up.iid === event.iid) throw new TableError('A card cannot attach to its own attachment');
        }
        card.attachedTo = target.iid;
        break;
      }
      // By hand, no chains: attach to the host's host if the target is itself attached.
      const hostId = target.attachedTo ?? target.iid;
      if (hostId === event.iid) throw new TableError('A card cannot attach to its own attachment');
      card.attachedTo = hostId;
      // Cards attached to the moving card move along with it.
      for (const other of Object.values(state.cards)) {
        if (other.attachedTo === event.iid) d.card(other.iid).attachedTo = hostId;
      }
      break;
    }

    case 'arrange': {
      requireOnBattlefield(state, event.iid);
      const card = d.card(event.iid);
      card.pos = event.pos;
      break;
    }

    case 'token_create': {
      d.addDef(event.def);
      for (let i = 0; i < Math.max(1, event.count); i++) {
        const iid = mint(s);
        const token = newInstance(iid, event.def.id, event.seat, true);
        if (event.emblem) {
          // 114: an emblem lives in the command zone; it isn't a permanent or a card.
          d.addCard(token);
          d.zone(event.seat, 'command').push(iid);
          continue;
        }
        token.pos = event.positions?.[i] ?? autoPlace(s, event.seat, event.def.id, { token: true });
        if (event.tapped) token.tapped = true;
        if (event.faceIndex && event.def.faces?.[event.faceIndex]) token.faceIndex = event.faceIndex;
        d.addCard(token);
        d.zone(event.seat, 'battlefield').push(iid);
      }
      break;
    }

    case 'token_art': {
      // Replayed after an undo took the token away, the def may be gone: then nothing changes.
      const def = s.defs[event.defId];
      if (!def || !def.id.startsWith('token:')) break;
      s.defs = { ...s.defs, [def.id]: { ...def, imageNormal: event.imageNormal, imageSmall: event.imageSmall } };
      break;
    }

    case 'player_counter': {
      if (!state.players[event.seat]) throw new TableError('No such seat');
      const p = d.player(event.seat);
      const counters = { ...(p.counters ?? {}) };
      counters[event.kind] = Math.max(0, (counters[event.kind] ?? 0) + event.delta);
      if (!counters[event.kind]) delete counters[event.kind];
      p.counters = counters;
      break;
    }

    case 'copy': {
      requireOnBattlefield(state, event.iid);
      const source = state.cards[event.iid];
      const iid = mint(s);
      // A copy of a face-down permanent copies what it is face down: a nameless 2/2 (707.2, 708.2a), never the hidden card.
      if (source.faceDown) d.addDef(FACE_DOWN_COPY_DEF);
      const token = newInstance(iid, source.faceDown ? FACE_DOWN_COPY_DEF.id : source.defId, event.seat, true);
      if (!source.faceDown) token.faceIndex = source.faceIndex;
      // A copy of a copy copies what that one copies (707.3).
      if (source.copyOf && !source.faceDown) token.copyOf = source.copyOf;
      token.pos = event.pos ?? autoPlace(s, event.seat, token.defId, { token: true, faceDown: source.faceDown, faceIndex: token.faceIndex, ...(token.copyOf ? { copyOf: token.copyOf } : {}) });
      d.addCard(token);
      d.zone(event.seat, 'battlefield').push(iid);
      break;
    }

    case 'top_revealed':
      d.player(event.seat).topRevealed = event.on;
      break;

    case 'hand_shown': {
      const to = [...new Set(event.to)].sort((x, y) => x - y);
      if (to.some((s) => s === event.seat || !state.players[s])) throw new TableError('Show your hand to another player at the table');
      const p = d.player(event.seat);
      if (to.length) p.handShownTo = to;
      else delete p.handShownTo;
      break;
    }

    case 'life':
      d.player(event.seat).life += event.delta;
      break;

    case 'poison': {
      const p = d.player(event.seat);
      p.poison = Math.max(0, p.poison + event.delta);
      break;
    }

    case 'commander_damage': {
      if (!state.players[event.to]) throw new TableError('No such seat');
      const p = d.player(event.to);
      const now = Math.max(0, (p.commanderDamage?.[event.commander] ?? 0) + event.delta);
      p.commanderDamage = { ...(p.commanderDamage ?? {}), [event.commander]: now };
      if (!now) delete p.commanderDamage[event.commander];
      // 704.6c: 21 combat damage from one commander.
      if (now >= COMMANDER_DAMAGE_TO_LOSE && !p.lost && !event.noLoss) p.lost = 'commander_damage';
      break;
    }

    case 'mulligan': {
      if (s.phase !== 'mulligan') throw new TableError('Mulligans happen before turn 1');
      const p = state.players[event.seat];
      if (p.kept) throw new TableError('Hand already kept');
      const lib = d.zone(event.seat, 'library');
      const hand = d.zone(event.seat, 'hand');
      assertSameCards([...lib, ...hand], event.order, 'Mulligan');
      hand.length = 0;
      lib.splice(0, lib.length, ...event.order);
      drawCards(d, event.seat, OPENING_HAND);
      d.player(event.seat).mulligans += 1;
      break;
    }

    case 'keep': {
      if (s.phase !== 'mulligan') throw new TableError('Mulligans happen before turn 1');
      const p = d.player(event.seat);
      if (p.kept) throw new TableError('Hand already kept');
      p.kept = true;
      // The first mulligan is free (Commander); London rule after that.
      p.toBottom = Math.min(Math.max(0, p.mulligans - 1), p.zones.hand.length);
      maybeStartPlaying(d);
      break;
    }

    case 'rules':
      if (event.state === null) delete s.rules;
      else s.rules = event.state;
      break;

    case 'dice':
      if (event.result < 1 || event.result > event.sides) throw new TableError('Impossible roll');
      break;

    case 'starting_player':
      // 103.1: chosen before anyone has taken a turn.
      if (s.phase !== 'playing' || s.turn !== 1 || s.step !== undefined) throw new TableError('The starting player is chosen before the first turn');
      if (!state.players[event.seat] || state.players[event.seat].lost) throw new TableError('No such seat');
      s.activeSeat = event.seat;
      break;

    case 'next_turn': {
      if (s.phase !== 'playing') throw new TableError('The game has not started');
      s.turn += 1;
      s.activeSeat = event.seat;
      // Untapped and drew: with the engine on, that lands in the first main phase.
      if (s.step !== undefined) s.step = 'main1';
      // 502.3: the permanents the seat CONTROLS (by the card, not by the list: a table saved before 2026-12-29 kept a card somebody took in its owner's).
      for (const iid of state.players.flatMap((p) => p.zones.battlefield)) {
        if (state.cards[iid].controller === event.seat && state.cards[iid].tapped) d.card(iid).tapped = false;
      }
      drawCards(d, event.seat, 1);
      break;
    }

    case 'look_top':
    case 'search':
      // Log only: the server shows the cards to that seat alone.
      break;

    case 'hand_note':
      // Log only: what was done by hand, and by whom.
      break;

    case 'commander_casts': {
      const p = d.player(event.seat);
      const n = Math.max(0, (p.commanderCasts[event.defId] ?? 0) + event.delta);
      if (n) p.commanderCasts[event.defId] = n; else delete p.commanderCasts[event.defId];
      break;
    }

    case 'put_back': {
      for (const { card } of event.cards) {
        const loc = locate(d.next, card.iid);
        if (loc) { const list = d.zone(loc.seat, loc.zone); list.splice(list.indexOf(card.iid), 1); }
      }
      for (const { card, seat, zone, at } of [...event.cards].sort((a, b) => a.at - b.at)) {
        d.addCard({ ...card, counters: { ...card.counters } });
        const list = d.zone(seat, zone);
        list.splice(Math.min(at, list.length), 0, card.iid);
      }
      break;
    }

    default: {
      const never: never = event;
      throw new TableError(`Unknown event ${(never as { type: string }).type}`);
    }
  }
  return s;
}

/** Rebuild a table from its starting state and events (undo, rewind, reconnect). */
export function replay(initial: TableState, events: TableEvent[]): TableState {
  return events.reduce(apply, initial);
}
