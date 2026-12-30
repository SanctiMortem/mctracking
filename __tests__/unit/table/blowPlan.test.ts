/** The arrows of a blow (blowPlan.ts, stageArrows.ts): which, in what order, when each lands and what waits for it; where they lie, and the frames. */
import { landsAt, planOf } from '@/components/table/blowPlan';
import type { Beat, Stroke } from '@/components/table/combatBlow';
import { framesOf, laneArrows } from '@/components/table/stageArrows';
import type { StageLayout } from '@/components/table/stageLayout';
import type { StageCardInfo, StageModel } from '@/components/table/stageModel';
import type { TableState } from '@/game';

type Fight = [string | string[], (string | string[])[]?];
const ids = (x: string | string[]) => (Array.isArray(x) ? x : [x]);
/** Attackers from left to right, by the player they are at; `me`: the seat whose they are. Ids starting with "m" are mine. */
function model(parts: [number, Fight[]][], pictures: string[] = []): StageModel {
  const cards = new Map<string, StageCardInfo>();
  const put = (x: string | string[], role: StageCardInfo['role'], of?: string) => { const iids = ids(x); cards.set(iids[0], { key: iids[0], iids, role, mine: iids[0][0] === 'm', ...(of ? { of } : {}) }); return iids[0]; };
  const input = { parts: parts.map(([seat, fights]) => ({ seat, groups: [{ fights: fights.map(([a, b = []]) => { const key = put(a, 'attacker'); return { key, blockers: b.map((x) => put(x, 'blocker', key)) }; }) }] })) };
  pictures.forEach((x) => put(x, 'picture'));
  return { cards, input } as unknown as StageModel;
}
const table = { cards: new Proxy({}, { get: (_, id: string) => ({ controller: id[0] === 'm' ? 0 : 1 }) }) } as unknown as TableState;
const hit = (from: string, to: string | number, n: number, attack = true, planeswalker = false): Stroke => ({ from, to: typeof to === 'number' ? `p${to}` : to, ...(typeof to === 'number' ? { seat: to } : {}), n, attack, ...(planeswalker ? { planeswalker } : {}) });
const beat = (strokes: Stroke[]): Beat => ({ firstStrike: false, strokes, dead: new Set(), lives: [], hurt: {} }) as unknown as Beat;
const plan = (m: StageModel, s: Stroke[], last = true) => planOf(beat(s), m, table, last);
const said = (p: ReturnType<typeof plan>) => p.arrows.map((a) => `${a.from ?? 'all'}>${a.to ?? a.seat}${a.red ? ' red' : ''}${a.says ? ` ${a.n}` : ''}`);

it('in order: each attacker from left to right, its blockers first, then the player; then what comes back', () => {
  const m = model([[1, [['m1', ['b1']], ['m2'], ['m3', ['b2', 'b3']]]]]);
  const p = plan(m, [hit('b3', 'm3', 1, false), hit('m3', 1, 2), hit('m3', 'b3', 2), hit('b1', 'm1', 2, false), hit('m2', 1, 5), hit('m3', 'b2', 1), hit('m1', 'b1', 3)]);
  // (A number: at a player, and where the damage was divided. Red: at mine.)
  expect(said(p)).toEqual(['m1>b1', 'm2>1 5', 'm3>b2 1', 'm3>b3 2', 'm3>1 2', 'b1>m1 red', 'b3>m3 red']);
  expect(p.arrows.map((a) => a.pair)).toEqual([true, false, false, true, false, true, true]);
  expect([p.cards.get('b1'), p.cards.get('m1'), p.cards.get('m3')]).toEqual([1, 6, 7]);
  expect(p.lives.get(1)).toEqual([{ at: 2, n: 5 }, { at: 5, n: 2 }]);
  expect(p.arrows.map((_, i) => landsAt(i, p.step))).toEqual([200, 320, 440, 560, 680, 800, 920]);
});

it('one drawn card at one target is one arrow with the sum; a pile that is struck says its number', () => {
  const m = model([[1, [[['m1', 'm2'], [['b1', 'b2']]]]]]);
  expect(said(plan(m, [hit('m1', 'b1', 2), hit('m2', 'b2', 2), hit('b1', 'm1', 1, false), hit('b2', 'm2', 1, false)]))).toEqual(['m1>b1 4', 'b1>m1 red 2']);
});

it('more than three creatures at one player share one, before the others, and a pile counts as many as it is', () => {
  const three = model([[1, [['m1'], ['m2'], ['m3']]]]);
  expect(plan(three, ['m1', 'm2', 'm3'].map((x) => hit(x, 1, 2))).arrows).toHaveLength(3);
  const m = model([[1, [['m0', ['b1']], [['m1', 'm2', 'm3']], ['m4']]]]);
  const p = plan(m, [hit('m0', 'b1', 1), ...['m1', 'm2', 'm3', 'm4'].map((x) => hit(x, 1, 2))]);
  expect(said(p)).toEqual(['all>1 8', 'm0>b1']);
  expect(p.arrows[0].crowd).toEqual(['m1', 'm4']);
  expect(p.lives.get(1)).toEqual([{ at: 1, n: 8 }]);
});

it('eight at most, the largest; what has none shows with the last', () => {
  const all = Array.from({ length: 10 }, (_, i) => i), m = model([[1, all.map((i): Fight => [`m${i}`, [`b${i}`]])]]);
  const p = plan(m, all.map((i) => hit(`m${i}`, `b${i}`, i < 2 ? 1 : 3)));
  expect(p.arrows.map((a) => a.from)).toEqual(all.slice(2).map((i) => `m${i}`));
  expect([p.cards.get('b0'), p.cards.get('b9')]).toEqual([8, 8]);
  // Before a second beat its last lands within 800.
  expect([6, 7, 8].map((n) => { const q = plan(m, all.slice(0, n).map((i) => hit(`m${i}`, `b${i}`, 3)), false); return landsAt(n - 1, q.step); })).toEqual([800, 800, 795]);
});

it('a planeswalker: to its card, with the number; out of sight, to whose it is', () => {
  const s = [hit('m1', 'bw', 3, true, true)];
  expect(said(plan(model([[1, [['m1']]]], ['bw']), s))).toEqual(['m1>bw 3']);
  const p = plan(model([[1, [['m1']]]]), s);
  expect(said(p)).toEqual(['m1>1 3']);
  expect([p.cards.get('bw'), p.lives.size]).toEqual([1, 0]);
});

const lay = (spots: Record<string, [number, number, number?]>, o: Partial<StageLayout> = {}) => ({
  geo: { f: 1, near: 300, far: 60, v: 1 }, spots: new Map(Object.entries(spots).map(([k, [x, y, w = 40]]) => [k, { x, y, w, z: 5 }])), more: [], doors: [{ seat: 1, x: 100, y: 10, width: 120 }], totals: new Map([['p1', { x: 100, y: 120 }]]), asides: new Map(), columns: new Map(), track: { x: 187, y: 0 }, ...o,
}) as unknown as StageLayout;
const tip = (a: { x: number; y: number; angle: number; length: number }) => [a.x + a.length * Math.cos(a.angle), a.y + a.length * Math.sin(a.angle)].map(Math.round);

it('where they lie: 7 inside a card, 1 under a name and never past its part; mine, at the gold line; pairs 10 apart', () => {
  const m = model([[1, [['m1', ['b1']], ['m2']]]]), l = lay({ m1: [20, 200], b1: [20, 80], m2: [300, 200] }), near = lay({ m2: [140, 200] });
  const [a, b, c] = laneArrows(plan(m, [hit('m1', 'b1', 1), hit('m2', 1, 5), hit('b1', 'm1', 1, false)]), l);
  const h = 40 * 1.4;
  expect(Math.abs(tip(a)[1] - (80 + h - 7))).toBeLessThan(2);
  expect(Math.abs(a.x - c.x)).toBeCloseTo(10);
  expect([tip(b), b.under, a.under, b.n]).toEqual([[320, 60], true, false, 5]);
  // Near enough it ends under the name; further to the side, straight up at the lane's top line.
  expect(tip(laneArrows(plan(m, [hit('m2', 1, 5)]), near)[0])).toEqual([148, 39]);
  expect([b.ny, b.s]).toEqual([81, 1]);
  const [d] = laneArrows(plan(model([[0, [['b1']]]]), [hit('b1', 0, 4)]), lay({ b1: [200, 150] }, { doors: [] }));
  expect([tip(d), d.red]).toEqual([[220, 300], true]);
});

it('numbers: at a planeswalker a quarter of the way from the attacker, on a pile further along', () => {
  const part = (s: Stroke, m: StageModel) => { const [a] = laneArrows(plan(m, [s]), lay({ m1: [80, 200], bw: [0, 20], b1: [0, 20] })); return Math.round(((a.ny - a.y) / (tip(a)[1] - a.y)) * 100) / 100; };
  expect(part(hit('m1', 'bw', 3, true, true), model([[1, [['m1']]]], ['bw']))).toBeCloseTo(0.25, 1);
  expect(part(hit('m1', 'b1', 3), model([[1, [['m1', ['b1']]]]]))).toBeCloseTo(0.56, 1);
});

it('the shared one: from where the total stood, its sum in that place, all over the cards', () => {
  const names = ['m1', 'm2', 'm3', 'm4'], m = model([[1, names.map((x): Fight => [x])]]);
  const [a] = laneArrows(plan(m, names.map((x) => hit(x, 1, 2))), lay(Object.fromEntries(names.map((x, i) => [x, [i * 60, 200 + i]]))));
  expect([a.x, a.y, tip(a), a.under, a.n, a.nx, a.ny]).toEqual([100, 70, [100, 39], false, 8, 100, 81]);
  // (Between the step track, 70, and the row, 92: 2 clear of both.)
  expect([a.s, a.middle]).toEqual([1, true]);
});

it('a number in a tight lane: smaller, never under nine points, and its bead still in the gap', () => {
  const m = model([[1, [['m1']]]]), at = (row: number) => laneArrows(plan(m, [hit('m1', 1, 5)]), lay({ m1: [80, 200] }, { columns: new Map([['x', { far: row }]]) as unknown as StageLayout['columns'] }))[0];
  // (The gap begins at 70, under the step track.)
  expect(at(92).s).toBe(1);
  expect(at(91).s).toBeCloseTo(17 / 18);
  const least = at(88.8);
  expect([least.s, least.ny]).toEqual([0.9, 79.4]);
  // The figure is 10 at scale 1; the bead a line of 14 and its border.
  expect(10 * least.s).toBe(9);
  expect(14 * least.s + 2).toBeLessThan(18.8 - 2 * 2);
});

it('the frames: 4 around, 2 between two that stand close, none for an unblocked one', () => {
  const l = lay({ a: [10, 200], x: [10, 100], b: [60, 200], y: [60, 100], z: [105, 100], c: [250, 200] });
  const f = framesOf([{ key: 'a', blockers: ['x'] }, { key: 'b', blockers: ['y', 'z'] }, { key: 'c', blockers: [] }], l);
  expect(f.map((x) => x.key)).toEqual(['a', 'b']);
  expect([f[0].x, f[0].width, f[1].x, f[1].width]).toEqual([6, 48, 56, 93]);
  const near = framesOf([{ key: 'a', blockers: ['x'] }, { key: 'b', blockers: ['y'] }], lay({ a: [10, 200], x: [10, 100], b: [56, 200], y: [56, 100] }));
  expect(near[1].x - near[0].x - near[0].width).toBeCloseTo(2);
  const over = framesOf([{ key: 'a', blockers: ['x'] }, { key: 'b', blockers: ['y'] }], lay({ a: [10, 200], x: [10, 100], b: [40, 200], y: [40, 100] }));
  expect(over[1].x - over[0].x - over[0].width).toBeCloseTo(2);
});
