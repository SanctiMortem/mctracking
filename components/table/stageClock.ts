/**
 * What the combat stage's motions share (stageMotion.tsx moves, CombatStage.tsx says how fast), and which of your
 * creatures are still on their way home: those keep their empty place in the row until they arrive (GoldfishTable's
 * mat), told to the row only.
 */
import { useSyncExternalStore } from 'react';

import type { Motion } from './combatTimes';

export interface Motions { ends: Set<() => void>; still: boolean; now: Motion }
/** Everything under way goes to where it was going, now: a touch never waits for a motion. */
export const finishMotions = (m: Motions) => { for (const f of [...m.ends]) f(); };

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
