/**
 * Virtual table — where each player's mat sits on the big table, in world
 * units. The camera (TableCamera) pans and zooms over this world.
 *
 * Card positions stay fractions (0–1) of a mat (game/layout.ts), so the
 * events and saved games do not change; only the drawing does.
 *
 * Sizes are picked so a card is 145 units wide: the width of Scryfall's
 * `small` image, so a card zoomed to 1× is drawn at the image's own size.
 */
import { CARD_WIDTH } from '@/game';

import { CARD_RATIO } from './BoardCard';

export const MAT_W = 1700;
export const MAT_H = 1050;
/** Space between mats and around the edge of the table. */
export const GAP = 140;
/** A battlefield card, in world units. */
export const CARD_W = CARD_WIDTH * MAT_W;
export const CARD_H = CARD_W * CARD_RATIO;
/** Card height as a fraction of the mat. */
export const CARD_H_FRAC = CARD_H / MAT_H;

export interface MatRect {
  seat: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Opponents' mats are mirrored top to bottom: their lands face the middle of the table's far edge. */
  mirrored: boolean;
}

export interface TableLayout {
  mats: MatRect[];
  width: number;
  height: number;
}

/**
 * Me at the bottom, opponents side by side along the top, like sitting
 * across a long table. One player: just my mat.
 */
export function layoutTable(seats: number[], mySeat: number): TableLayout {
  const opponents = seats.filter((s) => s !== mySeat);
  const cols = Math.max(1, opponents.length);
  const width = GAP + cols * (MAT_W + GAP);
  const mats: MatRect[] = [];

  let y = GAP;
  if (opponents.length > 0) {
    opponents.forEach((seat, i) => {
      mats.push({ seat, x: GAP + i * (MAT_W + GAP), y, width: MAT_W, height: MAT_H, mirrored: true });
    });
    y += MAT_H + GAP;
  }
  mats.push({ seat: mySeat, x: (width - MAT_W) / 2, y, width: MAT_W, height: MAT_H, mirrored: false });

  return { mats, width, height: y + MAT_H + GAP };
}

/** Top-left of a card on its mat, in world units. */
export function cardOrigin(mat: MatRect, pos: { x: number; y: number }) {
  const fy = mat.mirrored ? 1 - pos.y - CARD_H_FRAC : pos.y;
  return { x: mat.x + pos.x * mat.width, y: mat.y + fy * mat.height };
}
