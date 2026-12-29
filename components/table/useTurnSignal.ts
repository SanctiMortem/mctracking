/**
 * "It's your turn" (Gabo, 2026-12-26): when the table says it. Two moments that must not be confused:
 *
 * - your turn begins: the big one, once a turn (TurnSignal.tsx). It waits for the live show or the recap to finish, and
 *   gives way to anything waiting for an answer; too late, the quiet marks that stay all turn say it alone.
 * - the game waits for you during someone else's turn: one small beat of your life box, which is violet for as long.
 *
 * Nothing is news on a phone that was just opened: only a turn that began while this phone looked, or while its player
 * was away (useAwayRecap.ts `back`), is said.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';

import { turnMarks } from './turnMarks';
import type { ShowNews } from './BoardShow';
import type { Back } from './useAwayRecap';

const SEAT = 0;
/** Priority often only passes by (the engine passes it on by itself): it waits for you once it stays. */
export const STAYS_MS = 350;
/** Kept from saying it this long by a question or a sheet: by then you are playing it. */
export const LATE_MS = 6000;
/** The board keeps still this long first: a show about to start goes before it. */
export const SETTLE_MS = 150;
/** Cut off sooner than this it was not read: it is said again once the way is clear. */
const READ_MS = 500;
/** All of it, from the first frame to the last (TurnSignal.tsx). */
export const SAY_MS = 800;

/** The turn being played by this phone's player; null: someone else's, no game yet, a game alone, or out of it. */
export function myTurn(s: TableState): number | null {
  return s.players.length > 1 && !s.players[SEAT].lost && s.players.filter((p) => !p.lost).length > 1 && turnMarks(s).turn === SEAT ? s.turn : null;
}
/** The game waits for this player and it is not their turn. */
export const calledUpon = (s: TableState) => s.players.length > 1 && s.phase === 'playing' && !s.players[SEAT].lost && turnMarks(s).acting === SEAT && turnMarks(s).turn !== SEAT;

export function useTurnSignal(state: TableState, { catching = false, back = null, show, busy }: {
  catching?: boolean;
  back?: Back | null;
  /** The live show or the recap is on the board while it has something `now`. */
  show: ShowNews;
  /** A question, a sheet or the open hand. */
  busy: boolean;
}): { /** The turn to say now. */ say: number | null; /** It is still to be said. */ due: boolean; said: () => void; /** Goes up each time the game begins to wait for you in another's turn. */ beat: number } {
  const turn = myTurn(state);
  const [due, setDue] = useState<number | null>(null);
  // (Heard only while a turn is to be said: the show entering or leaving draws nothing here otherwise.)
  const showing = useSyncExternalStore(show.subscribe, () => due !== null && !!show.now);
  /** The last turn of yours this phone knew of, said or not. */
  const known = useRef<number | null | undefined>(undefined);
  const from = useRef<Back | null>(null);
  // (Before the turn is first drawn: its line is not there until it is said.)
  useLayoutEffect(() => {
    if (state.phase !== 'playing') { known.current = null; setDue(null); return; }
    if (catching) return;
    if (back && from.current !== back) {
      from.current = back;
      // (The app was closed: what this phone knew is where it was left.)
      known.current = myTurn(back.left.state) ?? (known.current === turn ? null : known.current ?? null);
    }
    if (known.current === undefined) { known.current = turn; return; }
    if (turn === null) { setDue(null); return; }
    // (An undo and the same turn again is not a new one.)
    if (known.current !== null && turn <= known.current) return;
    known.current = turn;
    setDue(turn);
  }, [state.phase, turn, catching, back]);

  useEffect(() => {
    if (due === null || !busy || showing) return;
    const t = setTimeout(() => setDue(null), LATE_MS);
    return () => clearTimeout(t);
  }, [due, busy, showing]);

  const said = useCallback(() => setDue(null), []);
  const clear = due !== null && due === turn && !busy && !showing && !catching;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!clear) return;
    let at = 0;
    const t = setTimeout(() => { at = Date.now(); setReady(true); }, SETTLE_MS);
    return () => { clearTimeout(t); setReady(false); if (at && Date.now() - at > READ_MS) setDue(null); };
  }, [clear, due]);
  const [beat, setBeat] = useState(0);
  const called = calledUpon(state) && !catching;
  // (A question that opens by itself needs no more than that.)
  const quiet = useRef(busy);
  quiet.current = busy;
  useEffect(() => {
    if (!called) return;
    const t = setTimeout(() => { if (!quiet.current && !show.now) setBeat((n) => n + 1); }, STAYS_MS);
    return () => clearTimeout(t);
  }, [called, show]);
  return { say: clear && ready ? due : null, due: due !== null, said, beat };
}
