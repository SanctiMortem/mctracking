/**
 * When a touch on a card becomes a drag of that card (pure, runs on the UI thread as a worklet).
 *
 * A pinch that starts with a finger on a card must zoom the table, not move the card (Gabo, 2026-12-12):
 *  - a second finger at any moment ends it: a drag waiting to start fails, a drag under way is cancelled
 *    (the card snaps back) and the table's pinch / pan takes over;
 *  - with one finger, the drag starts after a clear move (MOVE_PX), or after a short hold (HOLD_MS) and
 *    a small move (HOLD_MOVE_PX) — a tap stays a tap, a long press without moving stays the card's menu.
 *  - the open hand has its own rule (handIntent): one gesture per card decides between scrolling the hand
 *    and dragging the card, so no scroll view competes with the drag.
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
}

export function dragIntent(t: Touch): DragIntent {
  'worklet';
  if (t.pointers > 1) return 'fail';
  const d = Math.sqrt(t.dx * t.dx + t.dy * t.dy);
  if (d >= MOVE_PX) return 'activate';
  if (t.elapsedMs >= HOLD_MS && d >= HOLD_MOVE_PX) return 'activate';
  return 'wait';
}

// ─── The open hand (HandFan) ─────────────────────────────────────────────────
//
// Gabo, 2026-12-13: swiping the hand sideways sometimes did not scroll, and a card dragged out of it
// lost its drop targets half-way. The hand was a native scroll view, which on iOS starts on movement
// in any direction and, once started, cancels every other gesture (react-native-gesture-handler's
// ScrollView has disallowInterruption): it raced each card's drag, and a slightly upward swipe
// started a drag instead. Now one gesture per card decides, once, from the first clear movement:
//  - sideways (or mostly sideways, even a little upward) scrolls the hand;
//  - a clear upward pull drags the card;
//  - a hold (the finger still for HAND_HOLD_MS) then any move drags the card;
// and that decision holds until the finger lifts.

/** Movement before a decision. */
export const HAND_SLOP_PX = 8;
/** The finger still this long first: the move that follows drags the card, whatever its direction. */
export const HAND_HOLD_MS = 260;
/** Upward counts as a pull only when it beats sideways by this much (|dy| > |dx| * ratio). */
export const PULL_RATIO = 1.25;

export type HandIntent = 'wait' | 'scroll' | 'drag' | 'fail';

export interface HandTouch {
  pointers: number;
  /** How long the finger stayed still (under HOLD_MOVE_PX) before it first moved; so far, if still now. */
  stillMs: number;
  dx: number;
  dy: number;
}

export function handIntent(t: HandTouch): HandIntent {
  'worklet';
  if (t.pointers > 1) return 'fail';
  const ax = Math.abs(t.dx);
  const ay = Math.abs(t.dy);
  const d = Math.sqrt(t.dx * t.dx + t.dy * t.dy);
  if (t.stillMs >= HAND_HOLD_MS && d >= HOLD_MOVE_PX) return 'drag';
  if (d < HAND_SLOP_PX) return 'wait';
  if (t.dy < 0 && ay > ax * PULL_RATIO) return 'drag';
  if (ax >= ay) return 'scroll';
  // Mostly downward: not a swipe through the hand and not a pull onto the table.
  return 'fail';
}

/** The hand's scroll position, kept inside the track. */
export function clampScroll(x: number, max: number): number {
  'worklet';
  return Math.min(Math.max(x, 0), Math.max(0, max));
}
