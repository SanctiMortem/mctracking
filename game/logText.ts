/**
 * The log line of one event as one seat may read it, for a table kept whole on one phone (a game
 * against the computer): the same rules as the table server's log (game/engine.ts), so a card that
 * stays hidden (the computer's draws, a search to its hand) is never named. Peeks are not modelled:
 * the phone's own seat sees what its view shows.
 */
import { locate } from './core';
import { describe } from './describe';
import type { TableEvent, TableState } from './types';
import { bothViews, redact, viewFor, type Viewer } from './view';

/** The view after the last line written: the next event of the same step starts from it (one kept, not one per table). */
let last: { state: TableState; viewer: Viewer; view: TableState } | null = null;

/** What an event shows everyone is named to everyone, whatever each could see before: put into what is `known` for its line. */
export function nameShown(known: TableState, before: TableState, event: TableEvent): void {
  const name = (iid: string, turned = false) => {
    const c = before.cards[iid];
    if (c && (turned || !c.faceDown)) { known.cards = { ...known.cards, [iid]: c }; if (before.defs[c.defId]) known.defs = { ...known.defs, [c.defId]: before.defs[c.defId] }; }
  };
  // A revealed card (701.20), and a search that reveals what it found, though they stay in or go to a hidden zone.
  if (event.type === 'reveal') event.iids.forEach((x) => name(x));
  if (event.type === 'search_library' && event.reveal) event.found.forEach((f) => name(f.iid));
  // 708.8: turned face up, what it is.
  if (event.type === 'flip' && !event.faceDown) name(event.iid, true);
}

/**
 * A card that moved from a hidden zone into a public one (a land played, a spell cast) is named: everyone sees it now (`after`: the
 * viewer's table). Its id is hidden only while it's in the hand or library. Not cards put into a library together, though they were
 * just revealed and can be named: one by one they would be told in the order they lie (401.4).
 */
export function namedNow(seen: TableEvent, event: TableEvent, after: TableState): TableEvent {
  if (seen.type !== 'move' || event.type !== 'move' || (event.to === 'library' && event.iids.length > 1)) return seen;
  const was = seen.iids;
  const ids = was.map((x, k) => (x === '?' && !was.includes(event.iids[k]) && after.cards[event.iids[k]] && !after.cards[event.iids[k]].faceDown ? event.iids[k] : x));
  return ids.some((x, k) => x !== was[k]) ? { ...seen, iids: ids } : seen;
}

export function logTextFor(before: TableState, next: TableState, event: TableEvent, viewer: Viewer): string {
  const vb = last?.state === before && last.viewer === viewer ? last.view : viewFor(before, viewer);
  const va = viewFor(next, viewer);
  last = { state: next, viewer, view: va };
  const known = bothViews(vb, va);
  nameShown(known, before, event);
  const seen = namedNow(redact(event, viewer, before), event, va);
  return describe(known, seen, event.type === 'move' ? locate(before, event.iids[0]) : null);
}
