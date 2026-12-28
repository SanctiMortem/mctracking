/**
 * When a touch on a card becomes a drag of that card (pure, runs on the UI thread as worklets).
 *
 * A pinch that starts with a finger on a card must zoom the table, not move the card (Gabo, 2026-12-12):
 * a second finger at any moment ends the drag (DragLayer). With one finger the drag starts after MOVE_PX, a
 * distance the gesture library itself watches; a tap stays a tap, a long press stays the card's menu.
 * The distances are declared on the gesture, never decided by hand (`manualActivation`): see DragLayer.
 */
/** Movement before a card on the table is dragged: past a tap's 12 pt. */
export const MOVE_PX = 13;
/** A card that can't be dragged now (the board is held, boardLock.ts; another player's card): a tap may slip this far and still be a tap. */
export const SLIP_PX = 24;
/** Movement that counts as the finger no longer being still. */
export const HOLD_MOVE_PX = 4;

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

/** This far down (and not sideways first) is neither a swipe through the hand nor a pull onto the table. */
export const HAND_DOWN_PX = 16;

export interface HandTouch {
  /** How long the finger stayed still (under HOLD_MOVE_PX) before it first moved. */
  stillMs: number;
  dx: number;
  dy: number;
}

/** The finger has moved past the slop, sideways or up: scroll the hand, or drag this card? */
export function handStart(t: HandTouch): 'scroll' | 'drag' {
  'worklet';
  if (t.stillMs >= HAND_HOLD_MS) return 'drag';
  return t.dy < 0 && Math.abs(t.dy) > Math.abs(t.dx) * PULL_RATIO ? 'drag' : 'scroll';
}

/** The hand's scroll position, kept inside the track. */
export function clampScroll(x: number, max: number): number {
  'worklet';
  return Math.min(Math.max(x, 0), Math.max(0, max));
}
