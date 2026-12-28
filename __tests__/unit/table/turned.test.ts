/** What each orientation keeps for itself (turned.ts). */
import { measuredHere, type Packed, tableHeights, turnOf, turnView, type Views } from '@/components/table/turned';

const WIDE = { width: 1180, height: 820 };
const TALL = { width: 820, height: 1180 };

it('the other orientation’s measure is not taken for this one, on a tablet or a phone', () => {
  expect(measuredHere({ width: 976, height: 776 }, 1180, 820)).toBe(true);
  expect(measuredHere({ width: 976, height: 776 }, 820, 1180)).toBe(false);
  expect(measuredHere({ width: 820, height: 1010 }, 1180, 820)).toBe(false);
  expect(measuredHere({ width: 390, height: 600 }, 844, 390)).toBe(false);
  expect(measuredHere({ width: 660, height: 390 }, 390, 844)).toBe(false);
});

it('landscape, portrait, landscape: the cards are packed for the same height as at the start', () => {
  const kept: Packed = new Map();
  const wide = (h: number) => tableHeights(kept, WIDE, { width: 976, height: h }, 776);
  expect(tableHeights(kept, WIDE, null, 776)).toEqual({ tableH: 0, packed: 776 });
  // The opening hand's bar: within a banner's size, so nothing moves.
  expect(wide(712).packed).toBe(776);
  const start = wide(795);
  expect(start).toEqual({ tableH: 795, packed: 776 });
  // Turned: first the window, with landscape's measure still there; then portrait's own.
  expect(tableHeights(kept, TALL, { width: 976, height: 795 }, 1010)).toEqual({ tableH: 1010, packed: 1010 });
  expect(tableHeights(kept, TALL, { width: 820, height: 1000 }, 1010)).toEqual({ tableH: 1000, packed: 1010 });
  // And back.
  expect(tableHeights(kept, WIDE, { width: 820, height: 1000 }, 776)).toEqual({ tableH: 776, packed: 776 });
  expect(wide(795)).toEqual(start);
});

it('a real change of the table’s size is still followed', () => {
  const kept: Packed = new Map();
  tableHeights(kept, WIDE, null, 776);
  expect(tableHeights(kept, WIDE, { width: 976, height: 500 }, 776).packed).toBe(500);
});

it('a view the player chose stays with its orientation and its board', () => {
  const views: Views = {};
  const at = (turn: 'wide' | 'tall', key = '1') => ({ turn, key });
  const mine = { x: 1, y: 2, width: 3, height: 4 };
  expect(turnView(views, at('wide'), at('tall'), mine)).toBeNull();
  expect(turnView(views, at('tall'), at('wide'), null)).toBe(mine);
  // Another opponent is drawn large by then: theirs starts whole.
  expect(turnView(views, at('wide'), at('tall'), mine)).toBeNull();
  expect(turnView(views, at('tall', '2'), at('wide', '2'), null)).toBeNull();
  expect(turnOf(1180, 820)).toBe('wide');
  expect(turnOf(820, 1180)).toBe('tall');
});
