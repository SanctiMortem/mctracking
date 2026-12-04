/**
 * Battlefield layout in fractions of the battlefield (0–1), so a board looks
 * the same on a phone and a tablet. Rows are fixed. Cards put onto the
 * battlefield without a spot go to their lane: creatures in the top two
 * rows, other permanents (artifacts, enchantments, planeswalkers, battles)
 * in the middle two, lands in the bottom row.
 */
import type { CardDef, CardInstance, SeatId } from './types';

/** Top edge of each row. */
export const ROWS = [0.02, 0.215, 0.41, 0.605, 0.8] as const;
export const LAND_ROW = ROWS.length - 1;
/** Card width as a fraction of the battlefield width. */
export const CARD_WIDTH = 0.085;
/** Horizontal step between neighbouring cards. */
export const COL_STEP = 0.09;
export const COLUMNS = 11;
/** Offset for a card stacked on another (same land, full row). */
export const STACK_OFFSET = 0.014;

export function isLand(def: CardDef | undefined): boolean {
  return !!def?.typeLine && /\bLand\b/.test(def.typeLine.split('//')[0]);
}

export type Lane = 'creature' | 'other' | 'land';

/** Which lane a card goes to, by the front face's type line. A land creature (Dryad Arbor) counts as a land. */
export function laneOf(def: CardDef | undefined): Lane {
  if (isLand(def)) return 'land';
  const front = def?.typeLine?.split('//')[0] ?? '';
  return /\bCreature\b/.test(front) ? 'creature' : 'other';
}

/** Rows for each lane, best first; a full lane spills into the other non-land rows. */
const LANE_ROWS: Record<Lane, number[]> = {
  creature: [0, 1, 2, 3],
  other: [2, 3, 1, 0],
  land: [LAND_ROW],
};

/** Nearest neat spot: rows snap, columns snap to half a step. */
export function snapPosition(pos: { x: number; y: number }): { x: number; y: number } {
  const x = Math.min(Math.max(pos.x, 0), 1 - CARD_WIDTH);
  let row = 0;
  for (let i = 0; i < ROWS.length; i++) {
    if (Math.abs(ROWS[i] - pos.y) < Math.abs(ROWS[row] - pos.y)) row = i;
  }
  const half = COL_STEP / 2;
  return { x: Math.round(x / half) * half, y: ROWS[row] };
}

function close(a: number, b: number, tol: number) {
  return Math.abs(a - b) < tol;
}

/**
 * Where a card lands when it is put onto the battlefield without being
 * dragged to a spot: lands join a pile of the same land or the land row,
 * everything else takes the first free column of the upper rows.
 */
export function autoPlace(
  cards: Record<string, CardInstance>,
  defs: Record<string, CardDef>,
  seat: SeatId,
  defId: string,
): { x: number; y: number } {
  const mine = Object.values(cards).filter(
    (c) => c.controller === seat && c.pos && c.attachedTo === null,
  );
  const lane = laneOf(defs[defId]);
  const land = lane === 'land';

  if (land) {
    // Pile the same land (basics stack instead of filling the board).
    const pile = mine.filter((c) => c.defId === defId && close(c.pos!.y, ROWS[LAND_ROW], 0.06));
    if (pile.length > 0) {
      const top = pile.reduce((a, b) => (b.pos!.x > a.pos!.x ? b : a));
      return { x: Math.min(top.pos!.x + STACK_OFFSET, 1 - CARD_WIDTH), y: ROWS[LAND_ROW] };
    }
  }

  const rows = LANE_ROWS[lane];
  for (const r of rows) {
    for (let col = 0; col < COLUMNS; col++) {
      const x = col * COL_STEP;
      const taken = mine.some((c) => close(c.pos!.y, ROWS[r], 0.06) && close(c.pos!.x, x, COL_STEP * 0.6));
      if (!taken) return { x, y: ROWS[r] };
    }
  }
  // Board full: stack on the last column of the first row it belongs in.
  const r = rows[0];
  const count = mine.filter((c) => close(c.pos!.y, ROWS[r], 0.06)).length;
  return { x: Math.min((COLUMNS - 1) * COL_STEP + (count % 5) * STACK_OFFSET, 1 - CARD_WIDTH), y: ROWS[r] };
}
