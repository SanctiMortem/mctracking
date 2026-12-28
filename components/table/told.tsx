/**
 * Something that belongs to a few cards at a time (a damage number, the gold ring), told to those cards only. Handed
 * down as a prop or a plain context it draws every card on the table each time it moves from one card to the next.
 */
import { createContext, type ReactNode, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react';

interface Board<T> { now: T; tell: Set<() => void>; listen: (f: () => void) => () => void }
function boardOf<T>(now: T): Board<T> {
  const tell = new Set<() => void>();
  return { now, tell, listen: (f) => { tell.add(f); return () => { tell.delete(f); }; } };
}

/** `Provider` around the table; `useTold(pick)` draws its component again only when `pick`'s answer is another one (so it must give the same object for the same thing). */
export function createTold<T>(nothing: T) {
  const Told = createContext<Board<T>>(boardOf(nothing));
  function Provider({ value, children }: { value: T; children: ReactNode }) {
    const [board] = useState(() => boardOf(value));
    // (Before the screen shows this draw: it comes and goes together with what else changed.)
    useLayoutEffect(() => {
      if (Object.is(board.now, value)) return;
      board.now = value;
      for (const f of [...board.tell]) f();
    }, [board, value]);
    return <Told.Provider value={board}>{children}</Told.Provider>;
  }
  function useTold<R>(pick: (now: T) => R): R {
    const board = useContext(Told);
    return useSyncExternalStore(board.listen, () => pick(board.now));
  }
  return { Provider, useTold };
}
