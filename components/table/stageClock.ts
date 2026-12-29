/**
 * What the combat stage's motions share (stageMotion.tsx moves, CombatStage.tsx says how fast), and which of your
 * creatures are still on their way home: those keep their empty place in the row until they arrive (GoldfishTable's
 * mat), told to the row only.
 */
import { useSyncExternalStore } from 'react';

import type { Motion } from './combatTimes';

export interface Motions { ends: Set<() => void>; still: boolean; now: Motion }
/** The gold line's own (SplitPanes): your board hangs from it, so it ends with the cards or they stand off their rows. */
export const lineEnds = new Set<() => void>();
/** Everything under way goes to where it was going, now: a touch never waits for a motion. */
export const finishMotions = (m: Motions) => { for (const f of [...m.ends, ...lineEnds]) f(); };

let onTheWay: ReadonlySet<string> = new Set();
const tell = new Set<() => void>();
const listen = (f: () => void) => { tell.add(f); return () => { tell.delete(f); }; };
export function setHoming(ids: ReadonlySet<string>): void {
  if (ids.size === onTheWay.size && [...ids].every((x) => onTheWay.has(x))) return;
  onTheWay = ids;
  for (const f of [...tell]) f();
}
/** "Whole table": the lane is folded, so whoever fights stands at home with a gold edge. Told to the rows alone (GoldfishTable's mat): no card is drawn for it. */
let folded = false;
const hear = new Set<() => void>();
const hearing = (f: () => void) => { hear.add(f); return () => { hear.delete(f); }; };
export function setFolded(on: boolean): void { if (folded !== on) { folded = on; for (const f of [...hear]) f(); } }
export const useFolded = (): boolean => useSyncExternalStore(hearing, () => folded);
const NOBODY: ReadonlySet<string> = new Set();
/** Those still travelling, for your row (`mine`); another player's row has none and is never told. */
export const useHoming = (mine: boolean): ReadonlySet<string> => useSyncExternalStore(listen, () => (mine ? onTheWay : NOBODY));

/** The cards with the gold edge while the lane is folded, by board, with that board's zoom: told to those cards alone. */
interface Edged<Z> { on: ReadonlySet<string>; zoom: Z }
const edged = new Map<number, Edged<unknown>>();
const tellEdged = new Set<() => void>();
const listenEdged = (f: () => void) => { tellEdged.add(f); return () => { tellEdged.delete(f); }; };
export function setEdged<Z>(seat: number, at: Edged<Z> | null): void {
  if (at ? edged.get(seat) === at : !edged.has(seat)) return;
  if (at) edged.set(seat, at); else edged.delete(seat);
  for (const f of [...tellEdged]) f();
}
/** This card's: its board's zoom (`true`: it has none to follow); null: no edge. */
export function useEdged<Z>(iid: string): Z | true | null {
  return useSyncExternalStore(listenEdged, () => { for (const b of edged.values()) if (b.on.has(iid)) return (b.zoom ?? true) as Z | true; return null; });
}
