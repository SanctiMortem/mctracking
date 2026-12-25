/**
 * useGoldfish — a solo game of one deck on this phone (virtual table Phase 1,
 * docs/VIRTUAL_TABLE_PLAN.md). Everything runs locally through the shared
 * game core; nothing is sent anywhere.
 *
 * Undo keeps the previous states (cheap: `apply` shares every untouched
 * card), so it can go back any number of steps.
 */
import type { GamePlan } from '@/rules/ai/plan';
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
import { SoloRecorder } from '@/components/table/soloLog';
import { clearSoloGame, saveSoloGame, type SavedSolo } from '@/components/table/soloSave';
import { withActor } from '@/game/describe';
import { logTextFor } from '@/game/logText';
import { waitingOn } from '@/rules/ai/driver';
import { snapshotOf } from '@/rules/engine/live';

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

/** A game and, against the computer, its debug log (components/table/soloLog.ts). */
interface Dealt {
  history: History;
  recorder: SoloRecorder | null;
}

/** Labs "Play against the computer": the computer's seat (seat 1), its deck and name. */
export interface SoloOpponent {
  deck: TableDeck;
  name: string;
  /** LABS "Smart AI": the computer's game plan for its deck (rules/ai/plan.ts), or none (the default opponent). */
  plan?: GamePlan | null;
}

function newGame(deck: TableDeck, name: string, opponent?: SoloOpponent | null): Dealt {
  const seats = opponent ? [{ name, deck }, { name: opponent.name, deck: opponent.deck }] : [{ name, deck }];
  const initial = createTable(seats);
  const events = startEvents(initial);
  let state = initial;
  for (const e of events) state = apply(state, e);
  return {
    history: { state, past: [], log: [{ seq: state.seq, turn: 0, text: 'Shuffled and drew 7' }] },
    recorder: opponent ? new SoloRecorder({ game: { seats, state, events } }) : null,
  };
}

export interface UseGoldfishReturn {
  state: TableState;
  log: LogLine[];
  canUndo: boolean;
  /** Apply one or more events as a single undoable step. Returns false if impossible. `line`: a log line before the events' own (the computer's move). */
  dispatch: (events: TableEvent | TableEvent[] | null, line?: string | null) => boolean;
  undo: () => void;
  restart: () => void;
  /** The debug log of a game against the computer (kept on this phone); null for any other game. */
  soloLog: SoloRecorder | null;
}

/** The computer's seat of a saved game against the computer, rebuilt from the table (its cards are all there). */
export function opponentOf(state: TableState | undefined): SoloOpponent | null {
  const p = state?.players[1];
  if (!state || !p) return null;
  const counts = new Map<string, number>();
  const commanders: TableDeck['commanders'] = [];
  for (const c of Object.values(state.cards)) {
    if (c.owner !== 1 || c.isToken || !state.defs[c.defId]) continue;
    if (c.commander) { if (!commanders.some((d) => d.id === c.defId)) commanders.push(state.defs[c.defId]); continue; }
    counts.set(c.defId, (counts.get(c.defId) ?? 0) + 1);
  }
  return { name: p.name, deck: { deckId: 'opponent', name: p.name, commanders, library: [...counts].map(([id, quantity]) => ({ def: state.defs[id], quantity })) } };
}

/** A solo game kept on this phone: saved as it goes under `deckId`, and maybe resumed from `saved`. */
export interface SoloPersist {
  deckId: string;
  saved?: SavedSolo | null;
}

/**
 * A table Undo may stop on. Against the computer, one where the game would only go on by itself is not: the computer
 * was about to pass or move, so it did the same thing again and the button seemed to do nothing. Undo goes on back to
 * where this player had something to decide.
 */
export function undoStop(s: TableState, now: TableState): boolean {
  if (s.players.length < 2) return true;
  const on = waitingOn(s);
  if (on !== null && on !== 0) return false;
  if (s.phase !== 'playing') return true;
  const snap = snapshotOf(s);
  // The engine starts by itself on the first turn, and sets this phone's pass level (useRulesEngine).
  if (!snap) return !(now.rules && s.turn <= 1 && s.step === undefined);
  return !!snap.pending || !!snap.stuck || snap.flow !== 'auto' || !!snap.passLevel?.['0'];
}

/** How long after a move the game is written (moves come in bursts); leaving the app writes at once. */
const SAVE_DELAY_MS = 600;

export function useGoldfish(deck: TableDeck, playerName: string, persist?: SoloPersist, opponent?: SoloOpponent | null): UseGoldfishReturn {
  const [dealt] = useState<Dealt>(() => (persist?.saved
    ? { history: { state: persist.saved.state, past: [], log: [...persist.saved.log, { seq: persist.saved.state.seq, turn: persist.saved.state.turn, text: 'Resumed the saved game' }] },
      recorder: persist.saved.state.players.length > 1 ? new SoloRecorder({ resume: { id: persist.saved.logId, state: persist.saved.state } }) : null }
    : newGame(deck, playerName, opponent)));
  const [history, setHistoryState] = useState<History>(dealt.history);
  const [soloLog, setSoloLog] = useState(dealt.recorder);
  const recorder = useRef(soloLog);
  // Latest history, read synchronously so dispatch can report success.
  const ref = useRef(history);
  const setHistory = useCallback((h: History) => {
    ref.current = h;
    setHistoryState(h);
  }, []);

  const dispatch = useCallback(
    (input: TableEvent | TableEvent[] | null, line?: string | null) => {
      if (!input) return false;
      const events = Array.isArray(input) ? input : [input];
      if (events.length === 0) { recorder.current?.failed(ref.current.state, 'nothing happened'); return false; }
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
      // A game against the computer holds the computer's hand and library too: the log reads as seat 0
      // may see it (hidden cards unnamed), and a line about another seat says whose it is.
      const others = state.players.length > 1;
      try {
        if (line) lines.push({ seq: state.seq + 1, turn: state.turn, text: line });
        for (const e of events) {
          const before = state;
          state = apply(state, e);
          let text = others ? logTextFor(before, state, e, 0) : describeEvent(before, e);
          const seat = (e as { seat?: number }).seat;
          if (text && others && typeof seat === 'number' && seat !== 0 && before.players[seat]) text = withActor(text, before.players[seat].name, before.players.map((p) => p.name));
          if (text) lines.push({ seq: state.seq, turn: state.turn, text }); // engine bookkeeping has no text
        }
      } catch (err) {
        // An impossible action (a card that already moved…): nothing happens.
        console.warn('[goldfish]', (err as Error).message);
        recorder.current?.failed(h.state, (err as Error).message);
        return false;
      }
      recorder.current?.applied(h.state, state, events);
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
    let at = h.past.length - 1;
    while (at >= 0 && !undoStop(h.past[at], h.state)) at--;
    const prev = h.past[at];
    if (!prev) return;
    // Undone actions leave the log.
    setHistory({ state: prev, past: h.past.slice(0, at), log: h.log.filter((l) => l.seq <= prev.seq) });
    // (The log takes back one step at a time.)
    for (let i = h.past.length - 1; i >= at; i--) recorder.current?.undone(h.past[i]);
  }, [setHistory]);

  // Abandoned for a new game: the old one's save goes (the new one saves itself as it's played).
  const deckId = persist?.deckId;
  // A new game keeps the same opponent (a resumed game against the computer: its deck is in the saved table).
  const opponentRef = useRef(opponent ?? opponentOf(persist?.saved?.state));
  const restart = useCallback(() => {
    if (deckId) clearSoloGame(deckId);
    recorder.current?.close();
    const next = newGame(deck, playerName, opponentRef.current);
    recorder.current = next.recorder;
    setSoloLog(next.recorder);
    setHistory(next.history);
  }, [deck, playerName, setHistory, deckId]);

  // Save as the game goes: shortly after each change, and at once when the app goes to the background.
  const dirty = useRef(false);
  const flush = useCallback(() => {
    if (!deckId || !dirty.current) return;
    dirty.current = false;
    saveSoloGame(deckId, ref.current.state, ref.current.log, recorder.current?.id);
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

  // The debug log is written in batches; at once when the app leaves the screen or the table closes.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') recorder.current?.flush(); });
    return () => { sub.remove(); recorder.current?.close(); };
  }, []);

  return useMemo(
    () => ({
      state: history.state,
      log: history.log,
      canUndo: history.past.some((s) => undoStop(s, history.state)),
      dispatch,
      undo,
      restart,
      soloLog,
    }),
    [history, dispatch, undo, restart, soloLog],
  );
}
