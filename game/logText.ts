/**
 * The log line of one event as one seat may read it, for a table kept whole on one phone (a game
 * against the computer): the same rules as the table server's log (game/engine.ts), so a card that
 * stays hidden (the computer's draws, a search to its hand) is never named. Peeks are not modelled:
 * the phone's own seat sees what its view shows.
 */
import { describe } from './describe';
import type { SeatId, TableEvent, TableState } from './types';
import { redact, viewFor } from './view';

export function logTextFor(before: TableState, next: TableState, event: TableEvent, viewer: SeatId): string {
  const vb = viewFor(before, viewer);
  const va = viewFor(next, viewer);
  const known = { ...vb, cards: { ...va.cards, ...vb.cards }, defs: { ...va.defs, ...vb.defs } };
  const name = (iid: string) => {
    const c = before.cards[iid];
    if (c && !c.faceDown) { known.cards = { ...known.cards, [iid]: c }; if (before.defs[c.defId]) known.defs = { ...known.defs, [c.defId]: before.defs[c.defId] }; }
  };
  // A revealed card (701.20), and a search that reveals what it found, are named to everyone.
  if (event.type === 'reveal') event.iids.forEach(name);
  if (event.type === 'search_library' && event.reveal) event.found.forEach((f) => name(f.iid));
  let seen = redact(event, viewer, before);
  // A card moved from a hidden zone into a public one (a land played, a spell cast) is named: everyone sees it now.
  if (seen.type === 'move' && event.type === 'move') {
    const was = seen.iids;
    const ids = was.map((x, k) => (x === '?' && va.cards[event.iids[k]] && !va.cards[event.iids[k]].faceDown ? event.iids[k] : x));
    if (ids.some((x, k) => x !== was[k])) seen = { ...seen, iids: ids };
  }
  return describe(known, seen);
}
