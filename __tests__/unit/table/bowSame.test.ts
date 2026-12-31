/** The bows are found the quick way (bowPaths.ts `bowOf`: no point is made, most cards are ruled out by where they lie): the very curves the rules give when written out plainly, for the recap and for a spell. */
import { type Bow, bowOf, type Point } from '@/components/table/bowPaths';
import { edge } from '@/components/table/stageArrows';

type Box = { x: number; y: number; width: number; height: number };
const mid = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const on = ({ from: a, ctl: c, to: b }: Bow, t: number): Point => { const s = 1 - t; return { x: s * s * a.x + 2 * s * t * c.x + t * t * b.x, y: s * s * a.y + 2 * s * t * c.y + t * t * b.y }; };
const along = (w: Bow) => Array.from({ length: 23 }, (_, k) => on(w, (k + 1) / 24));
const hits = (p: Point, c: Box) => p.x > c.x - 2 && p.x < c.x + c.width + 2 && p.y > c.y - 2 && p.y < c.y + c.height + 2;

/** The rules as the contracts write them (BOWED_ARROWS_CONTRACT.md, SPELL_ARROWS_CONTRACT.md section 4), every point and every card asked. */
function plainly(source: Box, to: Box | Point, way: Box[], table: Box, answers: boolean, board: Box[], inset: { out: number; into: number }): Bow {
  const card = 'width' in to ? to : null, a = mid(source), b = card ? mid(card) : (to as Point);
  const ends = (p: Point, q: Point) => ({ from: edge(source, p, inset.out), to: card ? edge(card, q, inset.into) : b });
  const e = ends(b, a), sx = e.to.x - e.from.x, sy = e.to.y - e.from.y, len = Math.hypot(sx, sy) || 1, side = (answers ? -sx : sx) >= 0 ? -1 : 1, bend = Math.min(26, 0.13 * len) * side;
  const spark: Bow = { ...e, ctl: { x: (e.from.x + e.to.x) / 2 - (sy / len) * bend, y: (e.from.y + e.to.y) / 2 + (sx / len) * bend } };
  const l = Math.min(table.x + 3, card ? Infinity : b.x), r = Math.max(table.x + table.width - 3, card ? -Infinity : b.x), top = Math.min(table.y + 3, card ? Infinity : b.y), foot = Math.max(table.y + table.height - 3, card ? -Infinity : b.y);
  const free = (w: Bow) => along(w).every((p) => p.x >= l && p.x <= r && p.y >= top && p.y <= foot && !way.some((c) => hits(p, c)));
  if (free(spark)) return spark;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const wide = (m: number): Bow => { const ctl = { x: (a.x + b.x) / 2 - (dy / d) * m, y: (a.y + b.y) / 2 + (dx / d) * m }; return { ...ends(ctl, ctl), ctl }; };
  const size = Math.max(1, ...board.filter((c) => along(spark).some((p) => hits(p, c))).map((c) => c.width / 36));
  for (let m = 32; m <= Math.min(110 * size, 0.6 * d); m += 6) for (const s of [side, -side]) {
    const w = wide(m * s);
    if (free(w)) return (answers && [16 * size, 16, 12, 6].map((more) => wide((m + more) * s)).find(free)) || w;
  }
  return spark;
}

let seed = 11;
const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
it.each([['the recap', { out: 3, into: 5 }, 88], ['a spell', { out: 3, into: 7 }, 21], ['a spell on a tablet', { out: 5.1, into: 11.9 }, 21]])('%s: the same curve in 1,500 random layouts', (_, inset, most) => {
  let plain = 0, wider = 0, answered = 0;
  for (let i = 0; i < 1500; i++) {
    const tablet = inset.out > 3 || R() < 0.3, W = tablet ? 1024 : 375, H = tablet ? 1100 : 640, w = tablet ? 50 + R() * 50 : 24 + R() * 24;
    const box = (): Box => ({ x: R() * (W - w), y: 60 + R() * (H - w * 1.4), width: w, height: w * 1.4 }), table = { x: 0, y: 60, width: W, height: H };
    const from = box(), to = R() < 0.3 ? { x: R() * W, y: 40 } : box(), board = Array.from({ length: Math.floor(R() * most) }, box), way = R() < 0.5 ? board : [...board, box()], answers = R() < 0.3;
    const want = plainly(from, to, way, table, answers, board, inset);
    expect(bowOf(from, to, way, table, answers, board, inset)).toEqual(want);
    const none = plainly(from, to, [], table, answers, [], inset);
    if (JSON.stringify(want) === JSON.stringify(none)) plain++; else { wider++; if (answers) answered++; }
  }
  // (All the ways of it came up.)
  expect(Math.min(plain, wider, answered)).toBeGreaterThan(50);
});
