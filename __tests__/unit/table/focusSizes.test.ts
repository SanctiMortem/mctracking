/**
 * Gabo, 2026-12-29, in combat before damage: "the "Activate" was almost all the way down could barely see it". The card's
 * menu fits the room it has: the picture gives way, then the buttons scroll, and the last row is never under the bar.
 */
import { panelMax, panelSizes, ROW_H, rowsOf } from '@/components/table/focusSizes';

const FRAME = 32;

test('a button with long words takes a row alone, and one left without a pair keeps its own', () => {
  expect(rowsOf([])).toBe(0);
  expect(rowsOf([false, false, false])).toBe(2);
  expect(rowsOf([true, false, false])).toBe(2);
  expect(rowsOf([false, true, false])).toBe(3);
  expect(rowsOf([true, true, false, false, false])).toBe(4);
});

test('the menu never takes more than the table has over the strip', () => {
  expect(panelMax(422, 0, false)).toBe(300);
  expect(panelMax(422, 180, false)).toBe(242);
  expect(panelMax(375, 230, true)).toBe(145);
  expect(panelMax(608, 44, false)).toBeCloseTo(361, 0);
});

// Table heights measured: 320x568, 375x812 with the home bar, a tall phone, iPad; with no strip, the lane's, a tall one.
describe.each([[320, 422], [375, 608], [430, 728], [1024, 1196]])('%i wide, a table %i tall', (screenW, tableH) => {
  test.each([0, 44, 100])('a strip of %i: picture and buttons fit, whatever the card can do', (lineH) => {
    const maxHeight = panelMax(tableH, lineH, false);
    for (let rows = 1; rows <= 12; rows++) {
      const { cardH, buttonsMax } = panelSizes({ maxHeight, rows, wide: false, screenW });
      expect(cardH + Math.min(rows * ROW_H, buttonsMax) + FRAME).toBeLessThanOrEqual(maxHeight + 0.01);
      // At least the main button and one more row are seen, and the picture is still there.
      expect(buttonsMax).toBeGreaterThanOrEqual(2 * ROW_H);
      expect(cardH).toBeGreaterThanOrEqual(120);
    }
  });
});
