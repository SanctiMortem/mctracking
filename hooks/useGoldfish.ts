/**
 * useGoldfish — a solo game of one deck on this phone (virtual table Phase 1,
 * docs/VIRTUAL_TABLE_PLAN.md). Everything runs locally through the shared
 * game core; nothing is sent anywhere.
 *
 * Undo keeps the previous states (cheap: `apply` shares every untouched
 * card), so it can go back any number of steps.
 */
import { useCallback, useMemo, useRef, useState } from 'react';

import {
  apply,
  createTable,
  describeEvent,
  startEvents,
  type TableDeck,
  type TableEvent,
  type TableState,
} from '@/game';

const MAX_UNDO = 300;

export interface LogLine {
  seq: number;
  turn: number;
  text: string;
}

interface History {
  state: TableState;
  past: TableState[];
  log: LogLine[];
}

function newGame(deck: TableDeck, name: string): History {
  const initial = createTable([{ name, deck }]);
  let state = initial;
  for (const e of startEvents(initial)) state = apply(state, e);
  return { state, past: [], log: [{ seq: state.seq, turn: 0, text: 'Shuffled and drew 7' }] };
}

export interface UseGoldfishReturn {
  state: TableState;
  log: LogLine[];
  canUndo: boolean;
  /** Apply one or more events as a single undoable step. Returns false if impossible. */
  dispatch: (events: TableEvent | TableEvent[] | null) => boolean;
  undo: () => void;
  restart: () => void;
}

export function useGoldfish(deck: TableDeck, playerName: string): UseGoldfishReturn {
  const [history, setHistoryState] = useState<History>(() => newGame(deck, playerName));
  // Latest history, read synchronously so dispatch can report success.
  const ref = useRef(history);
  const setHistory = useCallback((h: History) => {
    ref.current = h;
    setHistoryState(h);
  }, []);

  const dispatch = useCallback(
    (input: TableEvent | TableEvent[] | null) => {
      if (!input) return false;
      const events = Array.isArray(input) ? input : [input];
      if (events.length === 0) return false;
      const h = ref.current;
      let state = h.state;
      const lines: LogLine[] = [];
      try {
        for (const e of events) {
          const text = describeEvent(state, e);
          state = apply(state, e);
          if (text) lines.push({ seq: state.seq, turn: state.turn, text }); // engine bookkeeping has no text
        }
      } catch (err) {
        // An impossible action (a card that already moved…): nothing happens.
        console.warn('[goldfish]', (err as Error).message);
        return false;
      }
      setHistory({
        state,
        past: [...h.past.slice(-(MAX_UNDO - 1)), h.state],
        log: [...h.log, ...lines],
      });
      return true;
    },
    [setHistory],
  );

  const undo = useCallback(() => {
    const h = ref.current;
    const prev = h.past[h.past.length - 1];
    if (!prev) return;
    // Undone actions leave the log.
    setHistory({ state: prev, past: h.past.slice(0, -1), log: h.log.filter((l) => l.seq <= prev.seq) });
  }, [setHistory]);

  const restart = useCallback(() => setHistory(newGame(deck, playerName)), [deck, playerName, setHistory]);

  return useMemo(
    () => ({
      state: history.state,
      log: history.log,
      canUndo: history.past.length > 0,
      dispatch,
      undo,
      restart,
    }),
    [history, dispatch, undo, restart],
  );
}
