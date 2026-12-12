/**
 * Labs "Play against the computer": the computer's seat of a game on this phone. Whenever the table
 * waits on that seat, one move (rules/ai/driver.ts `aiStep`) is played after a short pause, so each
 * one can be followed on the board and in the game log; then the next. Nothing leaves the phone.
 *
 * After an undo the computer waits longer before it moves again, so the player can keep undoing.
 * If the computer has no move the engine accepts (the engine is stuck), it waits: the table shows
 * the engine's own "stuck" message and the player carries on by hand.
 */
import { useEffect, useMemo, useRef } from 'react';

import type { SeatId, TableEvent, TableState } from '@/game';
import { aiStep, aiToMove } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Opponent } from '@/rules/ai/types';
import type { TableCatalog } from '@/rules/engine/catalog';

/** Pause before a move worth watching (a land, a spell, an attack, an answer). */
export const AI_SHOWN_MS = 900;
/** Pause before a pass or moving the turn on. */
export const AI_QUIET_MS = 250;
/** Pause after the player undid something. */
export const AI_AFTER_UNDO_MS = 3000;

interface Game {
  state: TableState;
  dispatch: (events: TableEvent | TableEvent[] | null, line?: string | null) => boolean;
}

export function useAiOpponent(game: Game, catalog: TableCatalog | null, seat: SeatId | null): void {
  const ai = useMemo<Opponent | null>(() => (catalog && seat !== null ? new AiPlayer(seat, catalog.behaviourOf) : null), [catalog, seat]);
  const gameRef = useRef(game);
  gameRef.current = game;
  const lastSeq = useRef(game.state.seq);
  const undone = useRef(false);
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
      console.warn('[ai]', (e as Error).message);
      return;
    }
    if (!planned) return;
    const wait = undone.current ? AI_AFTER_UNDO_MS : planned.shown ? AI_SHOWN_MS : AI_QUIET_MS;
    const t = setTimeout(() => {
      undone.current = false;
      const g = gameRef.current;
      // The table moved on meanwhile (the player acted, or undid): this effect runs again for the new table.
      if (g.state !== state) return;
      g.dispatch(planned!.events, planned!.text);
    }, wait);
    return () => clearTimeout(t);
  }, [state, ai, catalog, seat]);
}
