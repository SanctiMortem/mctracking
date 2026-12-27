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
  const b = { x: to.x - cos * 11, y: to.y - sin * 11 };
  const n = (v: number) => Math.round(v * 10) / 10;
  return {
    line: `M${n(from.x)} ${n(from.y)}Q${n(c.x)} ${n(c.y)} ${n(b.x)} ${n(b.y)}`,
    head: `M${n(to.x)} ${n(to.y)}L${n(b.x - sin * 8 - cos * 4)} ${n(b.y + cos * 8 - sin * 4)}L${n(b.x + sin * 8 - cos * 4)} ${n(b.y - cos * 8 - sin * 4)}Z`,
    // (A little more than the bent line really is, so the dash always covers it.)
    length: Math.ceil(d * 1.12),
  };
}
