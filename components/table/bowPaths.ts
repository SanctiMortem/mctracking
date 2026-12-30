/**
 * Where the arrows of the show without the lane lie (docs/design/combat/BOWED_ARROWS_CONTRACT.md, sections 2 to 5): the
 * lane's arrow on a curve that bows like the spark did, or wider, to pass beside the cards that stand between the two.
 * Points of the show. Pure, worked out once as a moment is laid out; bowArrows.tsx draws them.
 */
import { edge } from './stageArrows';
import type { Box } from './tableLayout';

export interface Point { x: number; y: number }
/** A quadratic curve: `from` to `to`, drawn towards `ctl`. */
export interface Bow { from: Point; ctl: Point; to: Point }

const OUT = 3, INTO = 5, SAYS = 0.56, TUCK = 5.9;
/** At most this many at once; they start this far apart, six of them closer. */
export const BOWS = { most: 6, wait: 140, step: 120, stepSix: 90 } as const;
export const startOf = (i: number, of: number) => BOWS.wait + i * (of >= BOWS.most ? BOWS.stepSix : BOWS.step);

const mid = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const on = ({ from: a, ctl: c, to: b }: Bow, t: number): Point => { const s = 1 - t; return { x: s * s * a.x + 2 * s * t * c.x + t * t * b.x, y: s * s * a.y + 2 * s * t * c.y + t * t * b.y }; };
/** The spark's bow, by the way from one end to the other. */
const bent = (from: Point, to: Point, side: number): Bow => {
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, bend = Math.min(26, 0.13 * len) * side;
  return { from, to, ctl: { x: (from.x + to.x) / 2 - (dy / len) * bend, y: (from.y + to.y) / 2 + (dx / len) * bend } };
};

/**
 * The arrow's way. `to`: a card, or the point by a player where it lands. `way`: the cards it must not cross. `table`: what
 * it must stay inside of (an arrow to a player leaves it only towards them). `answers`: its target hit its source, and
 * that arrow was made first.
 */
export function bowOf(source: Box, to: Box | Point, way: readonly Box[], table: Box, answers = false): Bow {
  const card = 'width' in to ? to : null, a = mid(source), b = card ? mid(card) : (to as Point);
  const ends = (p: Point, q: Point) => ({ from: edge(source, p, OUT), to: card ? edge(card, q, INTO) : b });
  const e = ends(b, a), dx0 = e.to.x - e.from.x;
  // (An answer turns as the first did, which from its own end is the other side. Also where one stands straight over the other.)
  const side = (answers ? -dx0 : dx0) >= 0 ? -1 : 1;
  const l = Math.min(table.x + 3, card ? Infinity : b.x), r = Math.max(table.x + table.width - 3, card ? -Infinity : b.x), top = Math.min(table.y + 3, card ? Infinity : b.y), foot = Math.max(table.y + table.height - 3, card ? -Infinity : b.y);
  const free = (w: Bow) => {
    for (let k = 1; k < 24; k++) {
      const p = on(w, k / 24);
      if (p.x < l || p.x > r || p.y < top || p.y > foot) return false;
      if (way.some((c) => p.x > c.x - 2 && p.x < c.x + c.width + 2 && p.y > c.y - 2 && p.y < c.y + c.height + 2)) return false;
    }
    return true;
  };
  const spark = bent(e.from, e.to, side);
  if (free(spark)) return spark;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const wide = (m: number): Bow => { const ctl = { x: (a.x + b.x) / 2 - (dy / d) * m, y: (a.y + b.y) / 2 + (dx / d) * m }; return { ...ends(ctl, ctl), ctl }; };
  for (let m = 32; m <= Math.min(110, 0.6 * d); m += 6) for (const s of [side, -side]) {
    const w = wide(m * s);
    if (!free(w)) continue;
    // (The two of a pair do not lie on each other.)
    const more = answers ? wide((m + 16) * s) : null;
    return more && free(more) ? more : w;
  }
  return spark;
}

export interface BowArrow {
  key: string;
  bow: Bow;
  red: boolean;
  n: number;
  /** When it starts, in ms from the moment's drawing. */
  at: number;
  /** The middle of its number. */
  says: Point;
  /** The way from start to tip, straight: everything of the line is drawn along it. */
  angle: number; length: number;
  /** The control point from the start, along that way and across it. */
  cx: number; cy: number;
  /** The line's drawing there: its corner, its size, and its path in it. */
  box: Box; d: string;
}

const n1 = (v: number) => Math.round(v * 100) / 100;
/** The same arrow as it is drawn. */
export function arrowOf(key: string, bow: Bow, o: { red: boolean; n: number; at: number }): BowArrow {
  const { from, to, ctl } = bow, dx = to.x - from.x, dy = to.y - from.y, length = Math.max(1, Math.hypot(dx, dy)), ux = dx / length, uy = dy / length;
  const cx = (ctl.x - from.x) * ux + (ctl.y - from.y) * uy, cy = (ctl.y - from.y) * ux - (ctl.x - from.x) * uy;
  const flat: Bow = { from: { x: 0, y: 0 }, ctl: { x: cx, y: cy }, to: { x: length, y: 0 } };
  // The line ends behind the head's notch: so far before the tip, along the curve.
  let t = 1, back = 0, p = flat.to;
  while (t > 0.1 && back < TUCK) { t -= 0.005; const q = on(flat, t); back += Math.hypot(q.x - p.x, q.y - p.y); p = q; }
  // (Where a bow leaves the straight way's two ends, its turning point is farther out than they are.)
  const turn = cx < 0 || cx > length ? on(flat, cx / (2 * cx - length)).x : 0;
  const x0 = Math.min(0, turn) - 2, x1 = Math.max(length, turn) + 2, y0 = Math.min(0, cy / 2) - 2, y1 = Math.max(0, cy / 2) + 2;
  const at = (q: Point) => `${n1(q.x - x0)} ${n1(q.y - y0)}`;
  return {
    key, bow, ...o, says: on(bow, SAYS), angle: Math.atan2(dy, dx), length, cx, cy,
    box: { x: x0, y: y0, width: Math.ceil(x1 - x0), height: Math.ceil(y1 - y0) }, d: `M${at(flat.from)}Q${at({ x: cx * t, y: cy * t })} ${at(p)}`,
  };
}
