/**
 * When a touch on a card becomes a drag (Gabo, 2026-12-12: pinching a full board moved the card under the first
 * finger). A second finger always wins for the table; one finger drags after a clear move or a short hold.
 */
import { clampScroll, dragIntent, HAND_HOLD_MS, HAND_SLOP_PX, handIntent, HOLD_MOVE_PX, HOLD_MS, MOVE_PX, PULL_RATIO } from '@/components/table/dragIntent';

const one = (elapsedMs: number, dx: number, dy = 0) => dragIntent({ pointers: 1, elapsedMs, dx, dy });

it('a tap or a finger resting still never drags', () => {
  expect(one(0, 0)).toBe('wait');
  expect(one(80, 2, 1)).toBe('wait');
  expect(one(600, 0)).toBe('wait'); // a long press stays the card's menu
});

it('a clear one-finger move drags at once; a small one only after a short hold', () => {
  expect(one(20, MOVE_PX)).toBe('activate');
  expect(one(20, 10, 10)).toBe('activate'); // diagonal: 14 px
  expect(one(HOLD_MS - 20, HOLD_MOVE_PX + 2)).toBe('wait');
  expect(one(HOLD_MS, HOLD_MOVE_PX)).toBe('activate');
});

it('a second finger — on this card or anywhere on the table — fails the drag, whatever the first finger did', () => {
  expect(dragIntent({ pointers: 2, elapsedMs: 30, dx: 3, dy: 0 })).toBe('fail');
  expect(dragIntent({ pointers: 2, elapsedMs: 400, dx: 40, dy: 40 })).toBe('fail');
  expect(dragIntent({ pointers: 3, elapsedMs: 0, dx: 0, dy: 0 })).toBe('fail');
});

describe('the open hand (one gesture per card: scroll the hand or drag the card)', () => {
  const hand = (stillMs: number, dx: number, dy: number, pointers = 1) => handIntent({ pointers, stillMs, dx, dy });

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

  it('waits under the slop (a tap, or the long press for the menu), and gives up on a downward pull', () => {
    expect(hand(30, 3, -3)).toBe('wait');
    expect(hand(600, 2, 1)).toBe('wait');
    expect(hand(30, 2, 20)).toBe('fail');
  });

  it('a second finger ends it', () => {
    expect(hand(30, 20, 0, 2)).toBe('fail');
    expect(hand(400, 0, -30, 2)).toBe('fail');
  });

  it('the hand never scrolls past its ends', () => {
    expect(clampScroll(-40, 300)).toBe(0);
    expect(clampScroll(120, 300)).toBe(120);
    expect(clampScroll(500, 300)).toBe(300);
    expect(clampScroll(50, -10)).toBe(0); // a hand narrower than the screen does not scroll
  });
});
