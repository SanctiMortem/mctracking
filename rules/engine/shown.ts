/**
 * What a step showed everyone, by whose cards they are, and where each card went (701.20a: a revealed card is shown to all
 * players). Worked out from the table events alone, so it can also be said while a question holds the step back: a
 * resolution is played whole before the table changes, and the order of what it set off, or a choice in the middle of it,
 * is asked before that.
 */
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { ShownHow } from '../stack/ask';

/**
 * Where a card shown went. `shuffled`: back into a library that was shuffled; `bottom`, `top`: put there in a library (never
 * in which order among the cards that went with it, 401.4); `stack`: being cast.
 */
export type ShownTo = Exclude<ZoneId, 'library'> | 'shuffled' | 'bottom' | 'top' | 'stack';
export interface ShownGroup { seat: SeatId; /** Who showed them. */ by: SeatId; how: ShownHow; iids: string[]; /** Where each went, for those that went anywhere (absent from older servers). */ to?: Record<string, ShownTo> }

/**
 * Where each of these cards went from the moment it was shown. Once shuffled into a library, or lying somewhere in it, what
 * becomes of a card is hidden again: drawn in the same step, it is not told.
 */
function wentTo(events: TableEvent[], before: TableState, iids: Set<string>): Record<string, ShownTo> {
  const at: Record<string, ShownTo> = {}, seen = new Set<string>();
  const inLibrary = new Set(before.players.flatMap((p) => p.zones.library));
  const lies = (x: string) => at[x] === 'shuffled' || at[x] === 'bottom' || at[x] === 'top';
  for (const e of events) {
    if (e.type === 'reveal') for (const x of e.iids) seen.add(x);
    if (e.type === 'move') for (const x of e.iids) {
      if (!iids.has(x)) continue;
      if (e.to === 'exile' && !e.faceDown) seen.add(x); // (exiled face up: that is how it was shown)
      if (!seen.has(x) || at[x] === 'shuffled' || (lies(x) && e.to === 'hand')) continue;
      if (e.faceDown) { delete at[x]; seen.delete(x); continue; } // (what lies face down is told to nobody)
      at[x] = e.cast || e.asSpell ? 'stack' : e.to === 'library' ? (e.shuffled ? 'shuffled' : e.where === 'bottom' ? 'bottom' : 'top') : e.to;
    }
    if (e.type === 'shuffle') for (const x of seen) if (iids.has(x) && before.cards[x]?.owner === e.seat && (lies(x) || (at[x] === undefined && inLibrary.has(x)))) at[x] = 'shuffled';
  }
  return at;
}

/** The cards a step showed everyone, by their owner (RulesSnapshot `shownBy`). A card exiled face down is nobody's to read (406.3). */
export function shownGroups(events: TableEvent[], before: TableState, after: TableState, milled: string[]): ShownGroup[] {
  const groups: ShownGroup[] = [];
  const put = new Set<string>();
  const add = (iid: string, how: ShownHow, by?: SeatId) => {
    const seat = after.cards[iid]?.owner ?? before.cards[iid]?.owner;
    if (seat === undefined || put.has(iid)) return;
    put.add(iid);
    const g = groups.find((x) => x.seat === seat && x.how === how && x.by === (by ?? seat));
    if (g) g.iids.push(iid); else groups.push({ seat, by: by ?? seat, how, iids: [iid] });
  };
  const several = (iids: Iterable<string>) => new Set([...iids].map((x) => before.cards[x]?.owner)).size > 1;
  const reveals = events.flatMap((e) => (e.type === 'reveal' ? [e] : []));
  const moves = events.some((e) => e.type === 'move' && e.to === 'exile');
  if (!reveals.length && !moves && !milled.length) return groups;
  const libraries = new Set(moves ? before.players.flatMap((p) => p.zones.library) : []);
  const exiled = new Set(events.flatMap((e) => (e.type === 'move' && e.to === 'exile' && !e.faceDown ? e.iids : [])).filter((x) => libraries.has(x) && !after.cards[x]?.faceDown));
  // ("Exile cards from the top of your library until …": all of them exiled, the reveal is only how everyone reads them.)
  for (const e of reveals) for (const iid of e.iids) add(iid, e.iids.every((x) => exiled.has(x)) ? 'exiled' : 'revealed', e.seat);
  if (several(exiled)) for (const iid of exiled) add(iid, 'exiled');
  if (several(milled)) for (const iid of milled) add(iid, 'milled');
  const to = wentTo(events, before, put);
  return groups.map((g) => { const own = Object.fromEntries(g.iids.flatMap((x) => (to[x] ? [[x, to[x]]] : []))); return Object.keys(own).length ? { ...g, to: own } : g; });
}

/** Are these the same cards (shown while a question was open, and again as the step is done)? */
export const sameShown = (a: ShownGroup[] | undefined, b: ShownGroup[]): boolean => {
  const ids = (l: ShownGroup[]) => l.flatMap((g) => g.iids).sort().join();
  return !!a && ids(a) === ids(b);
};
