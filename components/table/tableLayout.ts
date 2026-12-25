/**
 * Virtual table — each player's mat, in world units. Every mat is a world of its own with a camera over it
 * (TableCamera; the split table shows two at a time, splitLayout.ts); the cards on a mat are packed by
 * fieldLayout.ts. Saved positions stay fractions (0–1) of a mat (game/layout.ts), so the events and saved
 * games do not change; only the drawing does.
 */
import type { TableState } from '@/game';

import { CARD_RATIO } from './BoardCard';
import { arrangeField, type Field, type FieldView, frame, PEEK, PHONE_VIEW } from './fieldLayout';
import { CARD_H, CARD_W, MAT_H, MAT_W } from './tableSizes';

export { CARD_H, CARD_W, MAT_H, MAT_W };
/** Space around a mat. */
export const GAP = 140;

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

/** A mat per seat, all in the same place: each is looked at through its own camera. Mine is the only one not mirrored. */
export function layoutTable(seats: number[], mySeat: number): TableLayout {
  return {
    mats: seats.map((seat) => ({ seat, x: GAP, y: GAP, width: MAT_W, height: MAT_H, mirrored: seat !== mySeat })),
    width: MAT_W + GAP * 2,
    height: MAT_H + GAP * 2,
  };
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * How tall a pane must be for this board's cards to come out as large as its width allows (`insets`: what floats over
 * the pane's top and bottom). More than that is empty table.
 */
export function neededHeight(state: TableState, mat: MatRect, view: FieldView, insets: number, tokensGrouped = true, engine?: Parameters<typeof arrangeField>[4]): number {
  const tall = { ...view, height: 1e6 };
  const box = battlefieldBox(state, mat, tall, arrangeField(state, mat, tall, tokensGrouped, engine));
  return (box.height * view.width) / box.width + insets;
}

/** What the camera frames for a seat: the cards drawn on that player's battlefield, with a little margin (fieldLayout.ts). */
export function battlefieldBox(state: TableState, mat: MatRect, view: FieldView = PHONE_VIEW, field: Field = arrangeField(state, mat, view)): Box {
  return frame(field.bounds, mat, view);
}

/** The open hand's card width: readable, and well under half the screen's height with the fan. */
/**
 * The tablet hand's two numbers, to nudge (Gabo, 2026-12-12: 1.0 / 1.4 were too big):
 * TABLET_HAND_SIZE scales the screen-based card size (about 170 pt wide on an iPad in landscape);
 * TABLET_LIFT_SCALE is how much bigger the selected card is drawn (only that one; the others stay at rest).
 */
export const TABLET_HAND_SIZE = 0.85;
export const TABLET_LIFT_SCALE = 1.2;

export function fanCardWidth(width: number, screenH: number, wide: boolean, tablet = false): number {
  const fit = Math.min(width * 0.34, (screenH * (wide ? 0.36 : 0.24)) / CARD_RATIO);
  // A tablet's hand from the screen (a phone's cap of 150 left them small on an iPad); a phone's as before.
  return Math.round(tablet ? Math.min(230, fit * TABLET_HAND_SIZE) : Math.min(150, fit));
}

/** How much bigger the lifted card of the hand is: on a tablet enough to read its name, cost and text. */
export const liftScale = (tablet: boolean) => (tablet ? TABLET_LIFT_SCALE : 1);

/** The opening hand's card width: big enough to read its rules, two and a bit across, in the table's height. */
export const openingCardWidth = (usual: number, screenW: number, height: number) =>
  Math.round(Math.max(usual, Math.min(screenW * 0.58, (height - 60) / CARD_RATIO, 260)));

/** One card of the closed hand's fan: where it sits (top-left, before turning) and how far it turns. */
export interface ArcSlot {
  left: number;
  top: number;
  rotate: number;
}

/**
 * The closed hand as cards held in a hand: an arc, each card turned along it, the middle one highest.
 * The spread is at most ±24°, so a big hand overlaps more instead of growing wider. Returns the slots
 * and the width the fan takes (from the left edge of the first card's reach to the last's).
 */
export function handArc(n: number, cardW: number, cardH: number): { slots: ArcSlot[]; width: number } {
  if (n === 0) return { slots: [], width: 0 };
  const step = n > 1 ? Math.min(8, 48 / (n - 1)) : 0;
  const r = cardH * 2.4;
  const mid = (n - 1) / 2;
  const max = (mid * step * Math.PI) / 180;
  // Half the fan's width: the outermost card's centre plus its turned half-width.
  const half = r * Math.sin(max) + (cardW / 2) * Math.cos(max) + (cardH / 2) * Math.sin(max);
  const slots = Array.from({ length: n }, (_, i) => {
    const deg = (i - mid) * step;
    const a = (deg * Math.PI) / 180;
    const cx = half + r * Math.sin(a);
    const cy = cardH / 2 + r * (1 - Math.cos(a));
    return { left: Math.round(cx - cardW / 2), top: Math.round(cy - cardH / 2), rotate: Math.round(deg * 10) / 10 };
  });
  return { slots, width: Math.ceil(half * 2) };
}

/**
 * What the camera frames to show some permanents (a question's choices), on any players' mats: a box
 * around those cards (an attachment: its host). Null when none of them is on a battlefield.
 */
export function cardsBox(state: TableState, mats: MatRect[], iids: string[], view: FieldView = PHONE_VIEW, fields?: Map<number, Field>): Box | null {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const ids = new Set(iids.map((id) => state.cards[id]?.attachedTo ?? id));
  for (const m of mats) {
    const field = fields?.get(m.seat) ?? arrangeField(state, m, view);
    for (const [id, s] of field.spots) {
      if (!ids.has(id)) continue;
      const turn = state.cards[id].tapped ? (CARD_H - CARD_W) / 2 : 0;
      x0 = Math.min(x0, s.x - turn);
      x1 = Math.max(x1, s.x + CARD_W + turn);
      y0 = Math.min(y0, s.y - (m.mirrored ? 0 : PEEK));
      y1 = Math.max(y1, s.y + CARD_H + (m.mirrored ? PEEK : 0));
    }
  }
  return x0 === Infinity ? null : frame({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, mats[0], view);
}

/** The stack card's width at the top left; the turn pill and the combat chip keep to the right of it. */
export const stackCardWidth = (winW: number) => Math.min(260, Math.round((winW - 24) * 0.55));
