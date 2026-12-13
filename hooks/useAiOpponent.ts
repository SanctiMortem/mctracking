/**
 * Labs "Play against the computer": the computer's seat of a game on this phone. Whenever the table
 * waits on that seat, one move (rules/ai/driver.ts `aiStep`) is played after a short pause, so each
 * one can be followed on the board and in the game log; then the next. Nothing leaves the phone.
 *
 * After an undo the computer waits longer before it moves again, so the player can keep undoing.
 * If the computer has no move the engine accepts (the engine is stuck), it waits: the table shows
 * the engine's own "stuck" message and the player carries on by hand.
 *
 * Watchdog (Gabo's iPad, 2026-12-12: a game froze): when the table has waited on the computer for
 * AI_WATCHDOG_MS with nothing changing — its move refused or thrown, the table refusing the events, a
 * timer lost, or nobody asked to act on its turn — the state is logged (console and `aiStalls()`, which
 * "Copy game state" includes) and the plain choice is forced (rules/ai/driver.ts aiFallback), with a
 * line in the game log. It checks again after each try, so a game never waits on the computer for good.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { SeatId, TableEvent, TableState } from '@/game';
import { aiFallback, aiStep, aiToMove, stallReport, waitsOnComputer } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Opponent } from '@/rules/ai/types';
import type { GamePlan } from '@/rules/ai/plan';
import type { TableCatalog } from '@/rules/engine/catalog';

/** Pause before a move worth watching (a land, a spell, an attack, an answer). */
export const AI_SHOWN_MS = 900;
/** Pause before a pass or moving the turn on. */
export const AI_QUIET_MS = 250;
/** Pause after the player undid something. */
export const AI_AFTER_UNDO_MS = 3000;
/** Nothing changed while the table waited on the computer this long: log it and force the plain choice. */
export const AI_WATCHDOG_MS = 10_000;

/** The last few watchdog reports on this phone (newest last), for "Copy game state". */
const stalls: string[] = [];
export const aiStalls = (): readonly string[] => stalls;
function noteStall(line: string) {
  stalls.push(`${new Date().toISOString()} ${line}`);
  if (stalls.length > 10) stalls.shift();
  console.warn('[ai-watchdog]', line);
}

interface Game {
  state: TableState;
  dispatch: (events: TableEvent | TableEvent[] | null, line?: string | null) => boolean;
}

export function useAiOpponent(game: Game, catalog: TableCatalog | null, seat: SeatId | null, plan: GamePlan | null = null): void {
  // LABS "Smart AI": with a plan (rules/ai/plan.ts) the computer plays it; without, the default opponent.
  const ai = useMemo<Opponent | null>(() => (catalog && seat !== null ? new AiPlayer(seat, catalog.behaviourOf, { plan }) : null), [catalog, seat, plan]);
  const gameRef = useRef(game);
  gameRef.current = game;
  const lastSeq = useRef(game.state.seq);
  const undone = useRef(false);
  /** What the computer last did (for the watchdog's report). */
  const lastMove = useRef<string | null>(null);
  /** The watchdog's own tries in a row on an unchanged game: it waits longer each time, and says so. */
  const kicks = useRef(0);
  /** Re-arms the watchdog when its try changed nothing (up to 3 times on one position). */
  const [rearm, setRearm] = useState(0);
  const { state } = game;
  if (state.seq < lastSeq.current) undone.current = true;
  lastSeq.current = state.seq;

  useEffect(() => {
    if (!ai || !catalog || seat === null || !aiToMove(state, seat)) return;
    // The move is worked out now (cheap) to know how long to wait; it is re-checked when the timer fires.
    let planned: ReturnType<typeof aiStep>;
    try {
      planned = aiStep(state, seat, ai, catalog.behaviourOf);
    } catch (e) {
      lastMove.current = `threw: ${(e as Error).message}`;
      console.warn('[ai]', (e as Error).message);
      return; // the watchdog below takes over
    }
    if (!planned) { lastMove.current = 'no accepted move'; return; }
    const wait = undone.current ? AI_AFTER_UNDO_MS : planned.shown ? AI_SHOWN_MS : AI_QUIET_MS;
    const t = setTimeout(() => {
      undone.current = false;
      const g = gameRef.current;
      // The table moved on meanwhile (the player acted, or undid): this effect runs again for the new table.
      if (g.state !== state) return;
      const ok = g.dispatch(planned!.events, planned!.text);
      lastMove.current = `${planned!.why}${ok ? '' : ' (the table refused it)'}`;
    }, wait);
    return () => clearTimeout(t);
  }, [state, ai, catalog, seat]);

  useEffect(() => {
    if (!catalog || seat === null || !waitsOnComputer(state, seat)) { kicks.current = 0; return; }
    const t = setTimeout(() => {
      const g = gameRef.current;
      if (g.state !== state) return; // it moved on
      noteStall(stallReport(state, seat, lastMove.current));
      let step: ReturnType<typeof aiFallback> = null;
      try {
        step = aiFallback(state, seat, catalog.behaviourOf);
      } catch (e) {
        noteStall(`fallback threw: ${(e as Error).message}`);
      }
      kicks.current += 1;
      const again = () => { if (kicks.current < 3) setRearm((n) => n + 1); };
      if (!step) { noteStall('fallback: the engine accepted nothing'); again(); return; }
      const ok = g.dispatch(step.events, `${state.players[seat]?.name ?? 'The computer'} was stuck: ${step.why.replace('watchdog: ', '')}`);
      lastMove.current = `${step.why}${ok ? '' : ' (the table refused it)'}`;
      if (!ok) { noteStall('fallback: the table refused the events'); again(); }
    }, AI_WATCHDOG_MS * Math.min(3, 1 + kicks.current));
    return () => clearTimeout(t);
  }, [state, catalog, seat, rearm]);
}
