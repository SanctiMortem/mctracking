/**
 * When a touch on a card becomes a drag of that card (pure, runs on the UI thread as a worklet).
 *
 * A pinch that starts with a finger on a card must zoom the table, not move the card (Gabo, 2026-12-12):
 *  - a second finger at any moment ends it: a drag waiting to start fails, a drag under way is cancelled
 *    (the card snaps back) and the table's pinch / pan takes over;
 *  - with one finger, the drag starts after a clear move (MOVE_PX), or after a short hold (HOLD_MS) and
 *    a small move (HOLD_MOVE_PX) — a tap stays a tap, a long press without moving stays the card's menu.
 *  - the zoomed hand: only an upward move drags (sideways scrolls the hand).
 */
export const HOLD_MS = 170;
export const MOVE_PX = 14;
export const HOLD_MOVE_PX = 4;

export type DragIntent = 'wait' | 'activate' | 'fail';

export interface Touch {
  /** Fingers down now. */
  pointers: number;
  /** Since the first finger came down. */
  elapsedMs: number;
  /** The first finger's movement since it came down. */
  dx: number;
  dy: number;
  /** Upward-only drags (the zoomed hand). */
  upOnly?: boolean;
}

export function dragIntent(t: Touch): DragIntent {
  'worklet';
  if (t.pointers > 1) return 'fail';
  if (t.upOnly) {
    if (Math.abs(t.dx) > 24) return 'fail';
    return t.dy <= -10 ? 'activate' : 'wait';
  }
  const d = Math.sqrt(t.dx * t.dx + t.dy * t.dy);
  if (d >= MOVE_PX) return 'activate';
  if (t.elapsedMs >= HOLD_MS && d >= HOLD_MOVE_PX) return 'activate';
  return 'wait';
}
