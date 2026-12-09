/**
 * useGoldfish — a solo game of one deck on this phone (virtual table Phase 1,
 * docs/VIRTUAL_TABLE_PLAN.md). Everything runs locally through the shared
 * game core; nothing is sent anywhere.
 *
 * Undo keeps the previous states (cheap: `apply` shares every untouched
 * card), so it can go back any number of steps.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  apply,
  createTable,
  describeEvent,
  startEvents,
  type TableDeck,
  type TableEvent,
  type TableState,
} from '@/game';
import { clearSoloGame, saveSoloGame, type SavedSolo } from '@/components/table/soloSave';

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

/** A solo game kept on this phone: saved as it goes under `deckId`, and maybe resumed from `saved`. */
export interface SoloPersist {
  deckId: string;
  saved?: SavedSolo | null;
}

/** How long after a move the game is written (moves come in bursts); leaving the app writes at once. */
const SAVE_DELAY_MS = 600;

export function useGoldfish(deck: TableDeck, playerName: string, persist?: SoloPersist): UseGoldfishReturn {
  const [history, setHistoryState] = useState<History>(() => (persist?.saved
    ? { state: persist.saved.state, past: [], log: [...persist.saved.log, { seq: persist.saved.state.seq, turn: persist.saved.state.turn, text: 'Resumed the saved game' }] }
    : newGame(deck, playerName)));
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
      // A token's picture (token_art) is looks only: no undo step, and the earlier states get it too, so undo keeps it.
      if (events.every((e) => e.type === 'token_art')) {
        try {
          const paint = (st: TableState) => events.reduce((acc, e) => (e.type === 'token_art' && acc.defs[e.defId] ? { ...apply(acc, e), seq: acc.seq } : acc), st);
          setHistory({ ...h, state: paint(h.state), past: h.past.map(paint) });
          return true;
        } catch (err) {
          console.warn('[goldfish]', (err as Error).message);
          return false;
        }
      }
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

  // Abandoned for a new game: the old one's save goes (the new one saves itself as it's played).
  const deckId = persist?.deckId;
  const restart = useCallback(() => {
    if (deckId) clearSoloGame(deckId);
    setHistory(newGame(deck, playerName));
  }, [deck, playerName, setHistory, deckId]);

  // Save as the game goes: shortly after each change, and at once when the app goes to the background.
  const dirty = useRef(false);
  const flush = useCallback(() => {
    if (!deckId || !dirty.current) return;
    dirty.current = false;
    saveSoloGame(deckId, ref.current.state, ref.current.log);
  }, [deckId]);
  const first = useRef(true);
  useEffect(() => {
    if (!deckId) return;
    if (first.current) { first.current = false; if (persist?.saved) return; }
    dirty.current = true;
    const t = setTimeout(flush, SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [history, deckId, flush]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!deckId) return;
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') flush(); });
    return () => { sub.remove(); flush(); };
  }, [deckId, flush]);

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
