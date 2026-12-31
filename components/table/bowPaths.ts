/**
 * Where the bowed arrows lie: those of the show without the lane (docs/design/combat/BOWED_ARROWS_CONTRACT.md, sections 2
 * to 5) and a spell's (SPELL_ARROWS_CONTRACT.md, section 4), one way of bowing for both: the
 * lane's arrow on a curve that bows like the spark did, or wider, to pass beside the cards that stand between the two.
 * Points of the show. Pure, worked out once as a moment is laid out; bowArrows.tsx draws them.
 */
import { edge } from './stageArrows';
import type { Box } from './tableLayout';

export interface Point { x: number; y: number }
/** A quadratic curve: `from` to `to`, drawn towards `ctl`. */
export interface Bow { from: Point; ctl: Point; to: Point }

const INSET = { out: 3, into: 5 }, TUCK = 5.9;
/** Where on its curve a number may stand, the first choice first; its bead is this tall, and this clear of what it must not touch. */
const SAYS = [0.56, 0.44, 0.68, 0.32, 0.8, 0.2], BEAD = 16, CLEAR = 2;
/** A card of the size the wider bows are meant for: they grow with the cards. */
const CARD = 36;
/** At most this many at once; they start this far apart, six of them closer. */
export const BOWS = { most: 6, wait: 140, step: 120, stepSix: 90 } as const;
export const startOf = (i: number, of: number) => BOWS.wait + i * (of >= BOWS.most ? BOWS.stepSix : BOWS.step);

/** A curve's points as it is looked at, one curve at a time: nothing is made for each. */
const STEPS = 23, XS = new Float64Array(STEPS), YS = new Float64Array(STEPS);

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
 * that arrow was made first. `board`: those of `way` that lie on the table (not lifted by the show): how wide the ones
 * between the two are says how wide to bow. `inset`: how far inside the edge of what it leaves it begins, and of the card
 * it goes to its tip ends.
 */
export function bowOf(source: Box, to: Box | Point, way: readonly Box[], table: Box, answers = false, board: readonly Box[] = way, inset: { out: number; into: number } = INSET): Bow {
  const card = 'width' in to ? to : null, a = mid(source), b = card ? mid(card) : (to as Point);
  const ends = (p: Point, q: Point) => ({ from: edge(source, p, inset.out), to: card ? edge(card, q, inset.into) : b });
  const e = ends(b, a), dx0 = e.to.x - e.from.x;
  // (An answer turns as the first did, which from its own end is the other side. Also where one stands straight over the other.)
  const side = (answers ? -dx0 : dx0) >= 0 ? -1 : 1;
  const l = Math.min(table.x + 3, card ? Infinity : b.x), r = Math.max(table.x + table.width - 3, card ? -Infinity : b.x), top = Math.min(table.y + 3, card ? Infinity : b.y), foot = Math.max(table.y + table.height - 3, card ? -Infinity : b.y);
  const hits = (p: Point, c: Box) => p.x > c.x - 2 && p.x < c.x + c.width + 2 && p.y > c.y - 2 && p.y < c.y + c.height + 2;
  const along = (w: Bow) => Array.from({ length: 23 }, (_, k) => on(w, (k + 1) / 24));
  /** What stopped the bows before this one: it mostly stops this one too, so it is asked first (a full table has many cards, and few are ever in the way). */
  const stops: Box[] = [];
  const meets = (c: Box) => { const x0 = c.x - 2, x1 = c.x + c.width + 2, y0 = c.y - 2, y1 = c.y + c.height + 2; for (let k = 0; k < STEPS; k++) if (XS[k] > x0 && XS[k] < x1 && YS[k] > y0 && YS[k] < y1) return true; return false; };
  const free = ({ from: p, ctl: c, to: q }: Bow) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < STEPS; k++) {
      const t = (k + 1) / 24, u = 1 - t, x = (XS[k] = u * u * p.x + 2 * u * t * c.x + t * t * q.x), y = (YS[k] = u * u * p.y + 2 * u * t * c.y + t * t * q.y);
      if (x < l || x > r || y < top || y > foot) return false;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    for (const s of stops) if (meets(s)) return false;
    // (Most cards are nowhere near it.)
    for (const s of way) if (s.x - 2 < x1 && s.x + s.width + 2 > x0 && s.y - 2 < y1 && s.y + s.height + 2 > y0 && meets(s)) { stops.push(s); return false; }
    return true;
  };
  const spark = bent(e.from, e.to, side);
  if (free(spark)) return spark;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const wide = (m: number): Bow => { const ctl = { x: (a.x + b.x) / 2 - (dy / d) * m, y: (a.y + b.y) / 2 + (dx / d) * m }; return { ...ends(ctl, ctl), ctl }; };
  // (Boards are drawn at different sizes: it goes by the widest card that is in this arrow's way.)
  const line = along(spark), size = Math.max(1, ...board.filter((c) => line.some((p) => hits(p, c))).map((c) => c.width / CARD));
  // (Only how far out it may go is by the cards' size: larger steps would step over a narrow way. The contract, section 11.)
  for (let m = 32; m <= Math.min(110 * size, 0.6 * d); m += 6) for (const s of [side, -side]) {
    const w = wide(m * s);
    // (The two of a pair do not lie on each other.)
    if (free(w)) return (answers && [16 * size, 16, 12, 6].map((more) => wide((m + more) * s)).find(free)) || w;
  }
  return spark;
}

export interface BowArrow {
  key: string;
  bow: Bow;
  red: boolean;
  /** Said on it; null: nothing is. */
  n: number | null;
  /** The table's scale: how thick it is drawn. */
  k: number;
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
export function arrowOf(key: string, bow: Bow, o: { red: boolean; n: number | null; at: number; k?: number }): BowArrow {
  const { from, to, ctl } = bow, k = o.k ?? 1, room = 2 * k, dx = to.x - from.x, dy = to.y - from.y, length = Math.max(1, Math.hypot(dx, dy)), ux = dx / length, uy = dy / length;
  const cx = (ctl.x - from.x) * ux + (ctl.y - from.y) * uy, cy = (ctl.y - from.y) * ux - (ctl.x - from.x) * uy;
  const flat: Bow = { from: { x: 0, y: 0 }, ctl: { x: cx, y: cy }, to: { x: length, y: 0 } };
  // The line ends behind the head's notch: so far before the tip, along the curve.
  let t = 1, back = 0, p = flat.to;
  while (t > 0.1 && back < TUCK * k) { t -= 0.005; const q = on(flat, t); back += Math.hypot(q.x - p.x, q.y - p.y); p = q; }
  // (Where a bow leaves the straight way's two ends, its turning point is farther out than they are.)
  const turn = cx < 0 || cx > length ? on(flat, cx / (2 * cx - length)).x : 0;
  const x0 = Math.min(0, turn) - room, x1 = Math.max(length, turn) + room, y0 = Math.min(0, cy / 2) - room, y1 = Math.max(0, cy / 2) + room;
  const at = (q: Point) => `${n1(q.x - x0)} ${n1(q.y - y0)}`;
  return {
    key, bow, ...o, k, says: on(bow, SAYS[0]), angle: Math.atan2(dy, dx), length, cx, cy,
    box: { x: x0, y: y0, width: Math.ceil(x1 - x0), height: Math.ceil(y1 - y0) }, d: `M${at(flat.from)}Q${at({ x: cx * t, y: cy * t })} ${at(p)}`,
  };
}

/** The bead a number stands on: as wide as its digits need. */
const bead = (p: Point, n: number, k: number): Box => { const width = Math.max(BEAD, String(n).length * 6 + 8) * k, height = BEAD * k; return { x: p.x - width / 2, y: p.y - height / 2, width, height }; };
const shared = (a: Box, b: Box, by = 0) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + by) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + by);
/**
 * Each number where it can be read: on its own curve, clear of `keep` (the words; a spell's own card and its plate) and of the numbers placed before it (the contract,
 * section 11.2); where no place is, the one with the least of it covered.
 */
export function placeNumbers(arrows: readonly BowArrow[], keep: readonly Box[]): BowArrow[] {
  const taken: Box[] = [...keep];
  return arrows.map((a) => {
    if (a.n === null) return a;
    const n = a.n, at = SAYS.map((t) => on(a.bow, t)), covered = (p: Point) => taken.reduce((v, b) => v + shared(bead(p, n, a.k), b), 0);
    const p = at.find((q) => taken.every((b) => !shared(bead(q, n, a.k), b, CLEAR))) ?? at.reduce((best, q) => (covered(q) < covered(best) ? q : best));
    taken.push(bead(p, n, a.k));
    return { ...a, says: p };
  });
}
