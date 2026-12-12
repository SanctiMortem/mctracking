/**
 * When a touch on a card becomes a drag (Gabo, 2026-12-12: pinching a full board moved the card under the first
 * finger). A second finger always wins for the table; one finger drags after a clear move or a short hold.
 */
import { HOLD_MS, HOLD_MOVE_PX, MOVE_PX, dragIntent } from '@/components/table/dragIntent';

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

it('the zoomed hand: up drags, sideways scrolls the hand', () => {
  expect(dragIntent({ pointers: 1, elapsedMs: 10, dx: 0, dy: -12, upOnly: true })).toBe('activate');
  expect(dragIntent({ pointers: 1, elapsedMs: 10, dx: 30, dy: -2, upOnly: true })).toBe('fail');
  expect(dragIntent({ pointers: 1, elapsedMs: 10, dx: 4, dy: 8, upOnly: true })).toBe('wait');
  expect(dragIntent({ pointers: 2, elapsedMs: 10, dx: 0, dy: -20, upOnly: true })).toBe('fail');
});
