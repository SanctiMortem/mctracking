/**
 * Searching a library by the card's own words (701.19): "a basic land card",
 * "a creature card with mana value 3 or less", "a card named X".
 *
 * `searchCandidates` filters a seat's library to the cards that fit; cards
 * the engine can't judge (no mana value known, a filter it doesn't read) are
 * listed apart so the player decides. The player always picks: the engine
 * never chooses a card for them, and finding nothing is always allowed
 * (701.19b), since the library is hidden.
 *
 * The table's search sheet uses the same function to show only legal picks.
 */
import { shuffleEvent, type Rng } from '@/game/actions';
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { Amount, ObjectSpec } from '../behaviour/types';
import { fitsObject, objInfo } from './objects';

export interface Candidates {
  /** Cards that fit the description. */
  fit: string[];
  /** Cards the engine can't judge; the player decides. */
  unsure: string[];
}

/**
 * `everyType`: cards an effect makes every creature type off the battlefield (Maskwood Nexus: a "Wolf card" search finds an Elf).
 * `amount`: works out a number the words name ("mana value less than the sacrificed creature's"), as the resolving item sees it.
 */
export function searchCandidates(table: TableState, seat: SeatId, spec: ObjectSpec, zones: ZoneId[] = ['library'], everyType?: Set<string>, amount?: (a: Amount) => number | null): Candidates {
  const out: Candidates = { fit: [], unsure: [] };
  // The cards are the player's own: "controller you" in a search means "in your library".
  const filter: ObjectSpec = { ...spec, quantifier: 'a', count: undefined, controller: undefined, owner: undefined, zone: undefined, noun: spec.noun === 'card' ? undefined : spec.noun };
  for (const zone of zones) {
    for (const iid of table.players[seat]?.zones[zone] ?? []) {
      const base = objInfo(table, iid);
      if (!base) continue;
      const o = everyType?.has(iid) ? { ...base, allCreatureTypes: true } : base;
      const m = fitsObject(filter, o, { controller: seat, ...(amount ? { amount } : {}) });
      if (m === true) out.fit.push(iid);
      else if (m === null) out.unsure.push(iid);
    }
  }
  return out;
}

/**
 * The shuffles a resolution asked for (`Resolution.shuffles`), as table events:
 * the shuffle (random order, recorded) and then any cards put on top.
 * Call with the table after the search's own events.
 */
export function shuffleEvents(table: TableState, shuffles: { seat: SeatId; thenTop?: string[] }[], rng?: Rng): TableEvent[] {
  const out: TableEvent[] = [];
  for (const s of shuffles) {
    out.push(shuffleEvent(table, s.seat, rng));
    if (s.thenTop?.length) out.push({ type: 'move', seat: s.seat, iids: s.thenTop, to: 'library', where: 'top' });
  }
  return out;
}
