/**
 * The screen turned (an iPad to portrait and back; owner, 2026-12-27: "the match layout changes, doesn't go back to
 * the regular one from the start"). What the table settles on by itself depends on how it got there (settleSize and
 * LINE_STEP keep small changes from moving the cards), so one memory for both orientations let portrait's leak into
 * landscape. Each orientation has its own: turning to one for the first time starts as if the game had been opened
 * that way, and turning back finds everything where it was.
 */
import { useRef } from 'react';

import type { Intent } from './cameraMath';
import { settleSize } from './splitLayout';

export type Turn = 'wide' | 'tall';
export const turnOf = (winW: number, winH: number): Turn => (winW > winH ? 'wide' : 'tall');

export interface Size { width: number; height: number }

/**
 * Was the table measured in this window? The window's new size and the table's reach React one after the other, in
 * either order: until both are here the measure is the other orientation's, and is too tall or too wide for this one.
 */
export const measuredHere = (at: Size, winW: number, winH: number) => at.width <= winW + 1 && at.height <= winH + 1;

/** The heights the cards were packed for, window by window. */
export type Packed = Map<string, number>;

/**
 * The table's height (`tableH`, 0 before the first measure) and the height its cards are packed for (`packed`: a banner
 * coming or going doesn't move them). `guess`: the height before anything was measured in this window.
 */
export function tableHeights(kept: Packed, win: Size, at: Size | null, guess: number): { tableH: number; packed: number } {
  const key = `${win.width}x${win.height}`;
  const before = kept.get(key) ?? guess;
  const here = !!at && at.height > 0 && measuredHere(at, win.width, win.height);
  const packed = settleSize(before, here ? at.height : at ? before : guess);
  kept.set(key, packed);
  return { tableH: here ? at.height : at ? packed : 0, packed };
}

export function useTableHeights(win: Size, at: Size | null, guess: number) {
  const kept = useRef<Packed>(new Map());
  return tableHeights(kept.current, win, at, guess);
}

/** The part of a board the player chose to look at (`null`: the whole board, followed), by orientation; `key`: which board. */
export type Views = Partial<Record<Turn, { key: string; intent: Intent } | null>>;

/** The screen turned from `from` to `to`: keeps what was looked at, and says what to look at now (null: the whole board). */
export function turnView(views: Views, from: { turn: Turn; key: string }, to: { turn: Turn; key: string }, now: Intent | null): Intent | null {
  views[from.turn] = now && { key: from.key, intent: now };
  const seen = views[to.turn];
  return seen && seen.key === to.key ? seen.intent : null;
}
