import { createContext, createElement, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';

import { type FingerFlag, useFingerFlag } from './fingerFlag';

/**
 * The padlock on the gold line. It is told to the handle only (SplitPanes), and to the fingers on the UI thread: a drag of
 * a card on your battlefield gives up as it touches down (DragLayer), so opening or closing it draws no card.
 */
export interface BoardLock { on: () => boolean; turn: () => void; listen: (f: () => void) => () => void; /** Read by the cards' drags. */ held: FingerFlag }

/** `here`: the table has the line with its padlock (one board alone has none, and moves its cards as ever). `fresh`: a new game is being dealt, which starts locked. */
export function useBoardLock(here: boolean, fresh: boolean): BoardLock {
  const held = useFingerFlag(here);
  const [lock] = useState(() => {
    let on = true, used = here;
    const tell = new Set<() => void>();
    const set = (now: boolean) => { held.value = now && used; if (now === on) return; on = now; for (const f of [...tell]) f(); };
    return { on: () => on, turn: () => set(!on), lock: () => set(true), use: (h: boolean) => { used = h; held.value = on && h; }, listen: (f: () => void) => { tell.add(f); return () => { tell.delete(f); }; }, held };
  });
  useEffect(() => { lock.use(here); }, [here, lock]);
  useEffect(() => { if (fresh) lock.lock(); }, [fresh, lock]);
  return lock;
}
const nobody = () => () => {};
/** For the handle: closed or open; null where there is no padlock. */
export const useLocked = (lock: BoardLock | undefined): boolean | null => useSyncExternalStore(lock ? lock.listen : nobody, () => (lock ? lock.on() : null));

/** For the cards of your battlefield. */
export const BoardHeld = createContext<FingerFlag | null>(null);
export const HeldBoard = ({ lock, children }: { lock: BoardLock; children: ReactNode }) => createElement(BoardHeld.Provider, { value: lock.held }, children);
