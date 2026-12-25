/**
 * When a touch on a card becomes a drag (Gabo, 2026-12-12: pinching a full board moved the card under the first
 * finger), and what the open hand does with a swipe. The distances are watched by the gesture library itself.
 */
import { clampScroll, HAND_HOLD_MS, HAND_SLOP_PX, handStart, HOLD_MOVE_PX, MOVE_PX, PULL_RATIO } from '@/components/table/dragIntent';

it('a drag starts just past what still counts as a tap', () => {
  expect(MOVE_PX).toBeGreaterThan(12);
  expect(MOVE_PX).toBeLessThan(20);
});

describe('the open hand (one gesture per card: scroll the hand or drag the card)', () => {
  const hand = (stillMs: number, dx: number, dy: number) => handStart({ stillMs, dx, dy });

  it('a sideways swipe always scrolls, even drifting upward as a thumb does', () => {
    expect(hand(30, HAND_SLOP_PX, 0)).toBe('scroll');
    expect(hand(30, -20, 0)).toBe('scroll');
    // The old rule started a drag here (10 px up within 24 px sideways): the swipe was lost.
    expect(hand(30, 20, -10)).toBe('scroll');
    expect(hand(30, -16, -14)).toBe('scroll');
    expect(hand(30, 12, 9)).toBe('scroll');
  });

  it('a clear upward pull drags the card', () => {
    expect(hand(30, 0, -HAND_SLOP_PX)).toBe('drag');
    expect(hand(30, 4, -12)).toBe('drag');
    expect(hand(30, 8, -8 * PULL_RATIO - 1)).toBe('drag');
  });

  it('a hold, then a move in any direction, drags the card', () => {
    expect(hand(HAND_HOLD_MS, HOLD_MOVE_PX, 0)).toBe('drag');
    expect(hand(HAND_HOLD_MS + 100, 30, 0)).toBe('drag');
    // A short rest before the swipe is still a swipe.
    expect(hand(HAND_HOLD_MS - 60, 30, 0)).toBe('scroll');
  });

  it('the hand never scrolls past its ends', () => {
    expect(clampScroll(-40, 300)).toBe(0);
    expect(clampScroll(120, 300)).toBe(120);
    expect(clampScroll(500, 300)).toBe(300);
    expect(clampScroll(50, -10)).toBe(0); // a hand narrower than the screen does not scroll
  });
});
