/**
 * Where things are on the screen, for the live show (BoardShow.tsx). Cards on a board come from the board's own
 * numbers (its field and its camera), so nothing on the table has to report itself; the players' boxes are measured.
 */
import type { View } from 'react-native';

import type { Box } from './tableLayout';

const boxes = new Map<number, View>();
const refs = new Map<number, (v: View | null) => void>();
/** The ref of a player's box in the players row (the same one every time, so nothing is drawn again). */
export function boxRef(seat: number): (v: View | null) => void {
  let r = refs.get(seat);
  if (!r) refs.set(seat, (r = (v) => { if (v) boxes.set(seat, v); else boxes.delete(seat); }));
  return r;
}

export const measured = (v: View | null | undefined): Promise<Box | null> => new Promise((done) => {
  if (!v?.measureInWindow) return done(null);
  // (A view that went away never answers.)
  const late = setTimeout(() => done(null), 120);
  v.measureInWindow((x, y, width, height) => { clearTimeout(late); done(width > 0 && height > 0 ? { x, y, width, height } : null); });
});
export const playerBox = (seat: number) => measured(boxes.get(seat));

/** One board's part of the table and its camera now. */
export interface Pane { box: Box; tx: number; ty: number; scale: number }

/** A card's place in points from the table's corner; null: panned out of its board's part. */
export function onPane(at: { x: number; y: number }, card: { width: number; height: number }, p: Pane): Box | null {
  const b = { x: p.box.x + p.tx + at.x * p.scale, y: p.box.y + p.ty + at.y * p.scale, width: card.width * p.scale, height: card.height * p.scale };
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  return cx >= p.box.x && cx <= p.box.x + p.box.width && cy >= p.box.y && cy <= p.box.y + p.box.height ? b : null;
}

/** An arrow: a bent line from one point to another, its head, and how long the line is. */
export function arrow(from: { x: number; y: number }, to: { x: number; y: number }): { line: string; head: string; length: number } {
  const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1;
  const bend = Math.min(34, d * 0.16) * (dx >= 0 ? -1 : 1);
  const c = { x: (from.x + to.x) / 2 - (dy / d) * bend, y: (from.y + to.y) / 2 + (dx / d) * bend };
  const a = Math.atan2(to.y - c.y, to.x - c.x), cos = Math.cos(a), sin = Math.sin(a);
  const b = { x: to.x - cos * 9, y: to.y - sin * 9 };
  const n = (v: number) => Math.round(v * 10) / 10;
  return {
    line: `M${n(from.x)} ${n(from.y)}Q${n(c.x)} ${n(c.y)} ${n(b.x)} ${n(b.y)}`,
    head: `M${n(to.x)} ${n(to.y)}L${n(b.x - sin * 5 - cos * 2)} ${n(b.y + cos * 5 - sin * 2)}L${n(b.x + sin * 5 - cos * 2)} ${n(b.y - cos * 5 - sin * 2)}Z`,
    // (A little more than the bent line really is, so the dash always covers it.)
    length: Math.ceil(d * 1.12),
  };
}

/**
 * The way from the edge of one box to the edge of another (or to a point), one gentle curve: what a spark flies along and
 * the hairline it leaves (BoardShow.tsx). `flip`: bow the other way (the second
 * of two that answer each other). `line`: the curve; `length`: a little more than its true length; `tip`: where it ends
 * and the way it is going there (`angle`, radians).
 */
export function quill(from: { x: number; y: number; width: number; height: number }, to: { x: number; y: number; width?: number; height?: number }, flip = false): { line: string; length: number; tip: { x: number; y: number; angle: number }; start: { x: number; y: number }; /** The curve at 13 even steps, start to tip: where something travelling along it is. */ points: { x: number; y: number }[] } {
  const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const b = { x: to.x + (to.width ?? 0) / 2, y: to.y + (to.height ?? 0) / 2 };
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  // Off the edge of each box, a few points clear of it: the stroke does not lie on a card's picture.
  const off = (w: number, h: number) => Math.min(w / 2 / Math.max(Math.abs(ux), 0.001), h / 2 / Math.max(Math.abs(uy), 0.001)) + 3;
  const s0 = Math.min(off(from.width, from.height), d * 0.35), s1 = to.width === undefined || to.height === undefined ? 0 : Math.min(off(to.width, to.height), d * 0.35);
  const p = { x: a.x + ux * s0, y: a.y + uy * s0 }, q = { x: b.x - ux * s1, y: b.y - uy * s1 };
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const bend = Math.min(26, len * 0.13) * (dx >= 0 ? -1 : 1) * (flip ? -1 : 1);
  const c = { x: (p.x + q.x) / 2 - uy * bend, y: (p.y + q.y) / 2 + ux * bend };
  const n = (v: number) => Math.round(v * 10) / 10;
  const on = (t: number) => ({ x: n((1 - t) * (1 - t) * p.x + 2 * (1 - t) * t * c.x + t * t * q.x), y: n((1 - t) * (1 - t) * p.y + 2 * (1 - t) * t * c.y + t * t * q.y) });
  return {
    line: `M${n(p.x)} ${n(p.y)}Q${n(c.x)} ${n(c.y)} ${n(q.x)} ${n(q.y)}`, length: Math.ceil(len * 1.08), tip: { x: n(q.x), y: n(q.y), angle: Math.atan2(q.y - c.y, q.x - c.x) },
    start: { x: n(p.x), y: n(p.y) }, points: Array.from({ length: 13 }, (_, k) => on(k / 12)),
  };
}
