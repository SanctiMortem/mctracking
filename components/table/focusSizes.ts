/**
 * The card's menu at the foot of the table (FocusPanel): how tall it may be, how many rows its buttons take, and what is
 * left for the picture. The picture gives way first, then the buttons scroll; the last row, the gold button, is always on it.
 */
import { CARD_RATIO } from './BoardCard';

/** One row of buttons with its gap. */
export const ROW_H = 50;
/** The panel's own padding, gap and edge. */
const FRAME_H = 32;
/** Below this the card can't be read: with many buttons they scroll before it gets smaller. */
const MIN_CARD_H = 170;
/** The least it is ever drawn at, on a short phone. */
const LEAST_CARD_H = 120;

/** The room it may take of the table, over the event line or the lane's strip (`lineH`): never more than there is. */
export const panelMax = (tableH: number, lineH: number, wide: boolean): number => {
  const room = tableH - lineH;
  return Math.min(room, wide ? Math.max(180, room * 0.72) : Math.max(300, room * 0.64));
};

/** The rows that buttons take, two to a row, one with long words alone on its own (`full`, in the order drawn). */
export function rowsOf(full: readonly boolean[]): number {
  let rows = 0, half = false;
  for (const f of full) {
    if (f) { rows++; half = false; } else if (half) half = false;
    else { rows++; half = true; }
  }
  return rows;
}

export function panelSizes({ maxHeight, rows, wide, screenW }: { maxHeight: number; /** With the main button's. */ rows: number; wide: boolean; screenW: number }): { cardW: number; cardH: number; buttonsMax: number } {
  const buttonsMax = Math.max(2.5 * ROW_H, maxHeight - MIN_CARD_H - FRAME_H);
  const tall = wide ? Math.min(maxHeight - 20, 420) : Math.min(420, Math.max(LEAST_CARD_H, maxHeight - Math.min(rows * ROW_H, buttonsMax) - FRAME_H));
  const cardW = Math.min(tall / CARD_RATIO, wide ? screenW * 0.3 : Math.min(screenW * 0.48, 300));
  return { cardW, cardH: cardW * CARD_RATIO, buttonsMax };
}
