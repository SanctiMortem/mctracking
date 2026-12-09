/**
 * Virtual table — "is this possible for this seat?" (plan §3.3). Never "is
 * this legal in Magic": only that the card is where it should be and that a
 * seat touches its own things. `apply` then catches the rest (wrong zone,
 * unknown card).
 */
import { locate } from './core';
import type { SeatId, TableEvent, TableState } from './types';

// Life and poison: anyone may change anyone's (damage). Next turn: the engine picks the seat.
// begin_turn names the next active player; the current one sends it.
const ANY_SEAT: ReadonlySet<TableEvent['type']> = new Set(['life', 'poison', 'next_turn', 'begin_turn']);

/** Returns why `seat` may not do this, or null if it may. */
export function validate(state: TableState, event: TableEvent, seat: SeatId): string | null {
  if (!state.players[event.seat]) return 'No such seat';
  if (!ANY_SEAT.has(event.type) && event.seat !== seat) return 'That is not your seat';
  // Next turn names the next player, but only the player whose turn it is ends it.
  if (event.type === 'next_turn' && state.phase === 'playing' && seat !== state.activeSeat) return 'Only the active player ends the turn';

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
    case 'counter':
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
    case 'monstrous':
    case 'become_copy':
      return mine(event.iid, { battlefield: true });
    case 'search_library':
      return first(event.found.map((f) => mine(f.iid)));
    case 'reveal':
      return first(event.iids.map((iid) => mine(iid)));
    case 'control':
      return 'Control changes come from the rules engine';
    case 'rules':
      return 'Only the table server runs the rules engine';
    case 'starting_player':
      return 'The roll for who goes first is made by the rules engine';
    default:
      return null;
  }
}
