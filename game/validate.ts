/**
 * Virtual table — "is this possible for this seat?" (plan §3.3). Never "is
 * this legal in Magic": only that the card is where it should be and that a
 * seat touches its own things. `apply` then catches the rest (wrong zone,
 * unknown card).
 */
import { locate } from './core';
import { FACE_DOWN_COPY_DEF } from './faceDown';
import type { SeatId, TableEvent, TableState } from './types';
import { canSee, canTrack } from './view';

/** One refusal for a copy of a card that isn't at the table and of one this seat can't see: the answer never says which. */
export const COPY_UNSEEN = "You can't make it a copy of that";

/**
 * Becoming a copy (707.2) by hand: of a permanent this seat knows is there, of a card it can see now (the
 * nameless face-down 2/2 always). Ids it doesn't know, at the table or not, get the same refusal, so a phone can't
 * probe for what is in another player's hand or library (and the copied card's def would reach every phone).
 */
function copyRefusal(state: TableState, event: Extract<TableEvent, { type: 'become_copy' }>, seat: SeatId): string | null {
  if (typeof event.iid !== 'string' || !canTrack(state, event.iid, seat)) return COPY_UNSEEN;
  if (event.of === null || event.of === FACE_DOWN_COPY_DEF.id) return null;
  if (typeof event.of !== 'string') return COPY_UNSEEN;
  const seen = Object.values(state.cards).some((c) => (c.defId === event.of || (c.copyOf === event.of && !c.faceDown)) && canSee(state, c.iid, seat));
  return seen ? null : COPY_UNSEEN;
}

/**
 * A face-down card `seat` may not look at (another player's morph, a card exiled face down that only someone
 * else may play, one nobody may look at, 406.3): turning it, revealing it or making it a copy would say what
 * it is (or whether it has a back face), and so would taking it out of exile by hand. Never by hand.
 */
function blindTo(state: TableState, event: TableEvent, seat: SeatId): string | null {
  const ids: string[] = event.type === 'flip' || event.type === 'transform' || event.type === 'become_copy' ? [event.iid]
    : event.type === 'reveal' || event.type === 'move' ? event.iids : [];
  for (const iid of ids) {
    const c = state.cards[iid];
    if (!c?.faceDown || canSee(state, iid, seat)) continue;
    // (A face-down permanent may still be moved: it is revealed to everyone as it leaves the battlefield, 708.9.)
    if (event.type === 'move' && locate(state, iid)?.zone !== 'exile') continue;
    return 'That card is face down';
  }
  return null;
}

// Life and poison: anyone may change anyone's (damage). Next turn: the engine picks the seat.
// begin_turn names the next active player; the current one sends it.
const ANY_SEAT: ReadonlySet<TableEvent['type']> = new Set(['life', 'poison', 'next_turn', 'begin_turn']);

/** Returns why `seat` may not do this, or null if it may. */
export function validate(state: TableState, event: TableEvent, seat: SeatId): string | null {
  if (!state.players[event.seat]) return 'No such seat';
  if (!ANY_SEAT.has(event.type) && event.seat !== seat) return 'That is not your seat';
  if (event.type === 'become_copy') { const why = copyRefusal(state, event, seat); if (why) return why; }
  // Next turn names the next player, but only the player whose turn it is ends it.
  if (event.type === 'next_turn' && state.phase === 'playing' && seat !== state.activeSeat && !state.players[state.activeSeat]?.lost) return 'Only the active player ends the turn';
  const blind = blindTo(state, event, seat);
  if (blind) return blind;

  const mine = (iid: string, opts: { battlefield?: boolean; anyController?: boolean } = {}) => {
    const loc = locate(state, iid);
    const card = state.cards[iid];
    if (!loc || !card) return 'That card is not at the table';
    if (opts.battlefield && loc.zone !== 'battlefield') return 'That card is not on the battlefield';
    if (loc.zone === 'hand' || loc.zone === 'library') {
      return loc.seat === seat ? null : 'That card is not yours';
    }
    if (opts.anyController) return null;
    return card.controller === seat || card.owner === seat ? null : 'That card is not yours';
  };
  const first = (errors: (string | null)[]) => errors.find((e) => e) ?? null;

  switch (event.type) {
    case 'move':
      // Face down onto the battlefield (manifest, 701.40) or into exile (hideaway 702.75, foretell).
      if (event.faceDown && event.to !== 'battlefield' && event.to !== 'exile') return 'Only the battlefield and exile take cards face down';
      return first(event.iids.map((iid) => mine(iid)));
    case 'tap':
      return first(event.iids.map((iid) => mine(iid, { battlefield: true })));
    case 'flip':
    case 'transform':
      return mine(event.iid);
    case 'counter': {
      // On a permanent, or on your card in exile (time counters for suspend 702.62, void counters: 122.1), as core allows.
      if ((locate(state, event.iid)?.zone as string | undefined) === 'exile') return mine(event.iid);
      return mine(event.iid, { battlefield: true });
    }
    case 'arrange':
      return mine(event.iid, { battlefield: true });
    case 'attach':
      return first([
        mine(event.iid, { battlefield: true }),
        event.to ? mine(event.to, { battlefield: true, anyController: true }) : null,
      ]);
    case 'copy':
      // Clones copy anyone's permanent.
      return mine(event.iid, { battlefield: true, anyController: true });
    case 'draw':
    case 'mill':
      return event.count >= 1 && event.count <= 99 ? null : 'Pick between 1 and 99 cards';
    case 'look_top':
      return event.count >= 1 && event.count <= 99 ? null : 'Pick between 1 and 99 cards';
    case 'token_create':
      return event.count >= 1 && event.count <= 50 ? null : 'Pick between 1 and 50 tokens';
    case 'token_art': {
      // Only Scryfall's own card pictures, only for a token kind this seat has face up on its battlefield.
      const pic = (u: unknown) => u === null || (typeof u === 'string' && u.length < 300 && /^https:\/\/cards\.scryfall\.io\//.test(u));
      if (!pic(event.imageNormal) || !pic(event.imageSmall)) return 'Not a card picture';
      if (typeof event.defId !== 'string' || !event.defId.startsWith('token:') || !state.defs[event.defId]) return 'Not a token';
      const field = state.players[seat]?.zones.battlefield ?? [];
      return field.some((iid) => { const c = state.cards[iid]; return c?.isToken && !c.faceDown && !c.copyOf && c.defId === event.defId && c.controller === seat; })
        ? null : 'You have no such token';
    }
    case 'dice':
      return event.sides >= 2 && event.sides <= 100 ? null : 'Dice have 2 to 100 sides';
    // Rules engine events a phone may send (the server's rules engine makes the others).
    case 'step':
    case 'begin_turn':
      return seat === state.activeSeat ? null : 'Only the active player moves through the turn';
    case 'commander_damage':
      if (!state.players[event.to]) return 'No such seat';
      return /^\d+:.+/.test(event.commander) && Number.isInteger(event.delta) && Math.abs(event.delta) <= 99 ? null : 'Not a commander';
    case 'player_lost':
      return event.reason === 'conceded' ? null : 'Only the rules engine decides that a player lost';
    case 'goad':
      return first(event.iids.map((iid) => mine(iid, { battlefield: true, anyController: true })));
    case 'phase': {
      // 702.26: only permanents phase out, only phased-out ones phase in.
      if (!Array.isArray(event.iids) || !event.iids.length || event.iids.length > 99) return 'Nothing to phase';
      const want = event.out ? 'battlefield' : 'phased';
      return first(event.iids.map((iid) => mine(iid) ?? ((locate(state, iid)?.zone as string) === want ? null : event.out ? 'That card is not on the battlefield' : 'That card is not phased out')));
    }
    case 'choose':
      // A choice remembered on a card: short words only (a type, a colour, a name, a number).
      if (typeof event.key !== 'string' || !event.key || event.key.length > 40) return 'Not a choice';
      if (event.value !== null && (typeof event.value !== 'string' || event.value.length > 80)) return 'Not a choice';
      return mine(event.iid);
    case 'player_counter':
      // Your own counters (energy, experience, rad…): a short kind, a whole number.
      return typeof event.kind === 'string' && event.kind.length > 0 && event.kind.length <= 24 && Number.isInteger(event.delta) && Math.abs(event.delta) <= 999 ? null : 'Not a counter';
    case 'designation':
      return event.which === 'monarch' || event.which === 'initiative' ? null : 'Not a designation';
    case 'hand_shown':
      // Only the hand's owner shows it (the seat check above), to other players at the table.
      if (!Array.isArray(event.to) || event.to.length > 6) return 'Show your hand to whom?';
      return event.to.every((s) => Number.isInteger(s) && s !== seat && !!state.players[s]) ? null : 'Show your hand to another player at the table';
    case 'monstrous':
    case 'become_copy':
      return mine(event.iid, { battlefield: true });
    case 'search_library':
      return first(event.found.map((f) => mine(f.iid)));
    case 'reveal':
      return first(event.iids.map((iid) => mine(iid)));
    case 'control':
      return 'Control changes come from the rules engine';
    case 'hand_note':
      return 'Only the rules engine writes that line';
    case 'commander_casts': {
      // Your own commander's tax, corrected by hand (903.8).
      if (!Number.isInteger(event.delta) || Math.abs(event.delta) > 20) return 'Not a number';
      const yours = Object.values(state.cards).some((c) => c.owner === event.seat && c.commander && c.defId === event.defId);
      return yours ? null : 'Not your commander';
    }
    case 'put_back':
    case 'rules':
      return 'Only the table server runs the rules engine';
    case 'starting_player':
      return 'The roll for who goes first is made by the rules engine';
    default:
      return null;
  }
}

/** Table events a player may make by hand on another player's things (inside a rules `by_hand` action, logged with who did it). */
const BY_HAND_TYPES: ReadonlySet<TableEvent['type']> = new Set([
  'move', 'tap', 'counter', 'attach', 'choose', 'goad', 'monstrous', 'become_copy', 'phase', 'transform', 'reveal',
  'life', 'poison', 'player_counter', 'designation', 'venture', 'dungeon_completed', 'commander_casts', 'commander_damage',
  // Your own hand shown to another player: yours alone (never in PLAYER_EVENTS, which would let anyone show anyone's).
  'hand_shown',
]);
/** Events about a player (their `seat` is that player, not the one acting). */
const PLAYER_EVENTS: ReadonlySet<TableEvent['type']> = new Set(['life', 'poison', 'player_counter', 'designation', 'venture', 'dungeon_completed', 'commander_casts']);

/**
 * What `seat` may do BY HAND to anything at the table, for what the rules engine missed (an effect you control
 * acts on another player's permanent; against the computer nobody else can do it). Wider than `validate`: another
 * player's public cards (battlefield, graveyard, exile, command zone), their life, counters, the monarch. Never
 * anything hidden: another player's hand or library, a card face down in exile, turning their card face up.
 * These events only come inside the rules engine's `by_hand` action, which writes who did it in the log.
 */
export function validateByHand(state: TableState, event: TableEvent, seat: SeatId): string | null {
  if (!BY_HAND_TYPES.has(event.type)) return "That can't be done by hand this way";
  if (!state.players[event.seat]) return 'No such seat';
  if (event.type === 'become_copy') { if (event.seat !== seat) return 'That is not your seat'; const why = copyRefusal(state, event, seat); if (why) return why; }
  // About a player: checked as that player would be checked doing it themselves.
  if (PLAYER_EVENTS.has(event.type)) return validate(state, event, event.seat);
  if (event.seat !== seat) return 'That is not your seat';
  const iids: string[] = 'iids' in event ? event.iids : 'iid' in event ? [event.iid] : [];
  const theirs = iids.filter((iid) => { const c = state.cards[iid]; return !c || (c.owner !== seat && c.controller !== seat); });
  if (!theirs.length) return validate(state, event, seat);
  const blind = blindTo(state, event, seat);
  if (blind) return blind;
  for (const iid of theirs) {
    const loc = locate(state, iid);
    const card = state.cards[iid];
    if (!loc || !card) return 'That card is not at the table';
    if (loc.zone === 'hand' || loc.zone === 'library') return 'That card is hidden';
    if (card.faceDown && loc.zone !== 'battlefield') return 'That card is face down';
  }
  const where = (iid: string) => locate(state, iid)?.zone as string | undefined;
  const onField = (ids: string[]) => (ids.every((iid) => where(iid) === 'battlefield') ? null : 'That card is not on the battlefield');
  switch (event.type) {
    case 'move':
      // Face down only your own cards (what it is stays known to its controller alone).
      return event.faceDown ? 'Only your own cards go face down' : null;
    case 'tap':
    case 'goad':
    case 'monstrous':
    case 'become_copy':
    case 'transform':
      return onField(theirs);
    case 'counter':
      return where(event.iid) === 'battlefield' || where(event.iid) === 'exile' ? null : 'That card is not on the battlefield or in exile';
    case 'choose':
      if (typeof event.key !== 'string' || !event.key || event.key.length > 40) return 'Not a choice';
      if (event.value !== null && (typeof event.value !== 'string' || event.value.length > 80)) return 'Not a choice';
      return onField(theirs);
    case 'attach':
      return onField([event.iid, ...(event.to ? [event.to] : [])]);
    case 'phase': {
      const want = event.out ? 'battlefield' : 'phased';
      return theirs.every((iid) => where(iid) === want) ? null : event.out ? 'That card is not on the battlefield' : 'That card is not phased out';
    }
    case 'reveal':
      return 'Only its owner reveals a card';
    default:
      return null;
  }
}
