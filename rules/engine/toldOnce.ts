/**
 * The log says a thing once and where it happens: what the events of one step leave to say after they are known in order.
 * Nothing here changes what the events do.
 */
import type { TableEvent } from '../../game/types';

/**
 * - A permanent that enters tapped (614.1d, 110.5b) is said to in the line of its entering; nothing tapped it.
 * - A card that moves on in the same step (903.9a: a countered commander, from the graveyard) left the stack before.
 */
export function toldOnce(events: TableEvent[]): TableEvent[] {
  let out = events;
  const change = (k: number, e: TableEvent) => { if (out === events) out = [...events]; out[k] = e; };
  const moved = new Set<string>();
  /** Where each card entered, and which of them are known to enter tapped. */
  const entered = new Map<string, number>(), tapped = new Map<number, Set<string>>(), taps = new Map<number, Set<number>>();
  events.forEach((e, k) => {
    if (e.type === 'move') {
      if (e.iids.length && e.iids.every((x) => moved.has(x)) && !e.resolved) change(k, { ...e, again: true });
      for (const x of e.iids) { moved.add(x); if (e.to === 'battlefield') entered.set(x, k); else entered.delete(x); }
    } else if (e.type === 'search_library') {
      for (const f of e.found) if (f.to === 'battlefield') entered.set(f.iid, k);
    } else if (e.type === 'tap' && e.tapped && e.enters) {
      const at = e.iids.map((x) => entered.get(x));
      if (at.some((j) => j === undefined)) return;
      e.iids.forEach((x, n) => tapped.set(at[n]!, new Set([...(tapped.get(at[n]!) ?? []), x])));
      taps.set(k, new Set(at as number[]));
    }
  });
  if (!tapped.size) return out;
  const said = new Set<number>(), found = new Set<string>();
  for (const [j, iids] of tapped) {
    const e = out[j];
    // (The search itself puts them there tapped then.)
    if (e.type === 'search_library') { change(j, { ...e, found: e.found.map((f) => (iids.has(f.iid) ? { ...f, tapped: true } : f)) }); iids.forEach((x) => found.add(x)); }
    // (Only some of the cards of one move enter tapped: those have a line of their own.)
    else if (e.type === 'move' && e.iids.every((x) => iids.has(x))) change(j, { ...e, entersTapped: true });
    else continue;
    said.add(j);
  }
  for (const [k, at] of taps) {
    const e = out[k] as Extract<TableEvent, { type: 'tap' }>, iids = e.iids.filter((x) => !found.has(x));
    if (iids.length < e.iids.length || [...at].every((j) => said.has(j))) change(k, { ...e, iids, ...([...at].every((j) => said.has(j)) ? { told: true as const } : {}) });
  }
  if (found.size) out = out.filter((e, k) => !(taps.has(k) && e.type === 'tap' && !e.iids.length));
  return out;
}
