/**
 * Solo against the computer (docs/ENGINE_HANDOFF.md, AI opponent): the phone holds the whole game, both
 * seats, every hidden card. The engine and the computer need all of it; the human's screen must not have
 * it. `useSeatView` gives the board what a table game's server would send seat 0: the state through
 * `viewFor` (the computer's hand, library, face-down cards and cards nobody may look at are not in it),
 * the engine's snapshot with only seat 0's own question and no hidden card, and a `peek` that works like the server's
 * (look at the top N, search: those library cards of yours are shown until the sheet closes).
 * The engine (`useRulesEngine`) and the computer (`useAiOpponent`) keep the full state.
 */
import { useCallback, useMemo, useState } from 'react';

import type { TableEvent } from '@/game';
import { mulliganEvent, shuffleEvent } from '@/game/actions';
import { snapshotFor, viewFor } from '@/game/view';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { BoardGame } from './GoldfishTable';

const SEAT = 0;

export function useSeatView(game: BoardGame, rules: RulesControls | null, on: boolean): { game: BoardGame; rules: RulesControls | null } {
  const [peek, setPeek] = useState<ReadonlySet<string> | null>(null);
  const state = game.state;
  const doPeek = useCallback((what: { top: number } | 'all' | null) => {
    const lib = state.players[SEAT]?.zones.library ?? [];
    setPeek(what === null ? null : new Set(what === 'all' ? lib : lib.slice(0, Math.max(0, what.top))));
    return Promise.resolve();
  }, [state]);
  const shown = useMemo(() => (on ? viewFor(state, SEAT, peek ?? undefined) : state), [on, state, peek]);
  // UX-01: the board's own library is placeholders in this view, so a mulligan or a shuffle it builds names
  // cards that aren't there and is refused. Those two are made again from the whole game (the phone has it).
  const dispatch = game.dispatch;
  const seatDispatch = useCallback<BoardGame['dispatch']>((events) => {
    const fix = (e: TableEvent): TableEvent => (e.type === 'mulligan' ? mulliganEvent(state, e.seat) : e.type === 'shuffle' ? shuffleEvent(state, e.seat) : e);
    return dispatch(events === null ? null : Array.isArray(events) ? events.map(fix) : fix(events));
  }, [dispatch, state]);
  const shownGame = useMemo<BoardGame>(() => (on ? { ...game, state: shown, peek: doPeek, dispatch: seatDispatch } : game), [on, game, shown, doPeek, seatDispatch]);
  const snap = rules?.snap;
  const shownRules = useMemo(() => (on && rules && snap ? { ...rules, snap: snapshotFor(snap, SEAT, state, shown) } : rules), [on, rules, snap, state, shown]);
  return { game: shownGame, rules: shownRules };
}
