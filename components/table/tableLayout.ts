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
import { CARD_HEIGHT, CARD_WIDTH, type TableState } from '@/game';

import { CARD_RATIO } from './BoardCard';
import { attachmentsByHost, drawnWithHost } from './attachments';

export const MAT_W = 1700;
export const MAT_H = 1050;
/** Space between mats and around the edge of the table. */
export const GAP = 140;
/** A battlefield card, in world units. */
export const CARD_W = CARD_WIDTH * MAT_W;
export const CARD_H = CARD_W * CARD_RATIO;
/** Card height as a fraction of the mat (the same number the placement rules use). */
export const CARD_H_FRAC = CARD_HEIGHT;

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

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * What the camera frames for a seat: the cards actually on that player's battlefield (tapped ones at
 * their turned size, Auras and Equipment peeking from their host), with a little margin, never
 * smaller than about five cards across (one card shouldn't fill the screen). An empty battlefield
 * frames the middle of the mat, where the first cards land.
 */
export function battlefieldBox(state: TableState, mat: MatRect, only?: Set<string>): Box {
  const zones = state.players[mat.seat]?.zones;
  const all = zones ? [...zones.battlefield, ...(zones.phased ?? [])] : [];
  const ids = only ? all.filter((id) => only.has(id) || (state.cards[id]?.attachedTo && only.has(state.cards[id]!.attachedTo!))) : all;
  // (Attachments from any player's side: your Aura on their creature peeks out from behind it.)
  const attached = new Map<string, number>();
  for (const [host, list] of attachmentsByHost(state, ids)) attached.set(host, list.length);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const id of ids) {
    const c = state.cards[id];
    if (!c?.pos || (c.attachedTo && drawnWithHost(state, id))) continue;
    const o = cardOrigin(mat, c.pos);
    const cx = o.x + CARD_W / 2;
    const cy = o.y + CARD_H / 2;
    // Turned 90° in place, about its centre.
    const w = c.tapped ? CARD_H : CARD_W;
    const h = c.tapped ? CARD_W : CARD_H;
    let top = cy - h / 2;
    let bottom = cy + h / 2;
    // Attachments peek out from behind the host: up on my mat, down on a mirrored one.
    const peek = (attached.get(id) ?? 0) * CARD_W * 0.3;
    if (mat.mirrored) bottom += peek;
    else top -= peek;
    x0 = Math.min(x0, cx - w / 2);
    x1 = Math.max(x1, cx + w / 2);
    y0 = Math.min(y0, top);
    y1 = Math.max(y1, bottom);
  }
  if (x0 === Infinity) {
    // Nothing yet: the middle band of the mat.
    const fy0 = mat.mirrored ? 1 - 0.82 : 0.2;
    return { x: mat.x + 0.2 * mat.width, y: mat.y + fy0 * mat.height, width: 0.6 * mat.width, height: 0.62 * mat.height };
  }
  // Half a card above and below; at the sides only a sliver, since a wide row is what makes cards small on a phone.
  const margin = CARD_W / 2;
  x0 -= CARD_W * 0.15;
  x1 += CARD_W * 0.15;
  y0 -= margin;
  y1 += margin;
  const minW = CARD_W * 5;
  const minH = CARD_H * 2.2;
  if (x1 - x0 < minW) {
    const c = (x0 + x1) / 2;
    x0 = c - minW / 2;
    x1 = c + minW / 2;
  }
  if (y1 - y0 < minH) {
    const c = (y0 + y1) / 2;
    y0 = c - minH / 2;
    y1 = c + minH / 2;
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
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
 * What the camera frames to show some permanents (a question's choices), on any players' mats: each
 * mat's box around those cards, joined. Null when none of them is on a battlefield.
 */
export function cardsBox(state: TableState, mats: MatRect[], iids: string[]): Box | null {
  const only = new Set(iids);
  const boxes = mats
    .filter((m) => state.players[m.seat]?.zones.battlefield.some((id) => only.has(id)))
    .map((m) => battlefieldBox(state, m, only));
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width));
  const y1 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The stack card's width at the top left; the turn pill and the combat chip keep to the right of it. */
export const stackCardWidth = (winW: number) => Math.min(260, Math.round((winW - 24) * 0.55));
