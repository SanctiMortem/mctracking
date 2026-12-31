/** The bowed arrows of the show without the lane (docs/design/combat/BOWED_ARROWS_CONTRACT.md): where they lie (bowPaths.ts) and how they are drawn (bowArrows.tsx, the real one). */
import { render, renderHook, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.unmock('@/components/table/bowArrows');
jest.unmock('@/components/table/stageBlow');
const mockClock = { value: 0 };
/** What was asked of the clock, and the phone's own setting: Reanimated puts a value at its end at once when that is on, unless told never to. */
const mockSystem = { less: false, asked: [] as { to: number; jumps: boolean; ms: number }[] };
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View, Text: require('react-native').Text },
  Easing: { linear: 'linear', bezierFn: () => (x: number) => x }, ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
  useSharedValue: () => mockClock, useAnimatedStyle: (f: () => object) => f(), withTiming: (to: number, o?: { duration: number; reduceMotion?: string }) => { if (o) mockSystem.asked.push({ to, ms: o.duration, jumps: mockSystem.less && o.reduceMotion !== 'never' }); return to; }, withDelay: (_: number, v: number) => v,
}));

import { BowArrows, OnLanding, useBowClock } from '@/components/table/bowArrows';
import { arrowOf, type Bow, bowOf, placeNumbers, startOf } from '@/components/table/bowPaths';
import { wordsBox } from '@/components/table/BoardShow';

const TABLE = { x: 0, y: 0, width: 390, height: 600 };
const card = (cx: number, cy: number, width = 40, height = 56) => ({ x: cx - width / 2, y: cy - height / 2, width, height });
const on = ({ from: a, ctl: c, to: b }: Bow, t: number) => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
const far = (w: Bow) => { const m = on(w, 0.5), x = (w.from.x + w.to.x) / 2; return m.x - x; };

describe('where it lies', () => {
  const a = card(200, 500), b = card(200, 100);
  it('nothing between them: the spark\'s bow, never more than 13 off the straight way; its answer to the other side', () => {
    const w = bowOf(a, b, [], TABLE), back = bowOf(b, a, [], TABLE, true);
    expect([w.from, w.to]).toEqual([{ x: 200, y: 475 }, { x: 200, y: 123 }]);
    expect(Math.abs(far(w))).toBeCloseTo(13);
    expect(Math.sign(far(back))).toBe(-Math.sign(far(w)));
  });
  it('a card between: it passes beside it, two points clear, inside the table; the answer 16 wider on its side', () => {
    const c = card(200, 300), w = bowOf(a, b, [c], TABLE);
    for (let k = 1; k < 24; k++) { const p = on(w, k / 24); expect(Math.abs(p.x - 200) > 22 || Math.abs(p.y - 300) > 30).toBe(true); expect(p.x).toBeGreaterThan(3); }
    expect(Math.abs(far(w))).toBeGreaterThan(13);
    const back = bowOf(b, a, [c], TABLE, true);
    expect(Math.abs(far(back) - far(w))).toBeGreaterThan(8);
  });
  it('no free way: the spark\'s bow, across the cards', () => {
    expect(bowOf(a, b, [card(200, 300, 380)], TABLE)).toEqual(bowOf(a, b, [], TABLE));
  });
  it('to a player over the table: leaving it towards them is no wall', () => {
    const w = bowOf(a, { x: 200, y: -8 }, [card(200, 300)], TABLE);
    expect(w.to).toEqual({ x: 200, y: -8 });
    expect(Math.abs(far(w))).toBeGreaterThan(13);
  });
  it.each([[60, 1024], [78, 1024], [92, 1024]])('cards %i wide on a tablet: it goes round them, and so does the answer, not on top of it', (w, W) => {
    const T = { x: 0, y: 0, width: W, height: 1000 }, k = 1.4, one = card(500, 850, w * 1.2, w * k * 1.2), two = card(500, 120, w * 1.2, w * k * 1.2), way = [card(500, 340, w, w * k), card(500, 560, w, w * k)];
    const clear = (b: Bow) => Array.from({ length: 23 }, (_, i) => on(b, (i + 1) / 24)).every((p) => way.every((c) => p.x < c.x - 1.9 || p.x > c.x + c.width + 1.9 || p.y < c.y - 1.9 || p.y > c.y + c.height + 1.9));
    const there = bowOf(one, two, way, T), back = bowOf(two, one, way, T, true);
    expect([clear(there), clear(back)]).toEqual([true, true]);
    expect(Math.abs(far(there) - far(back))).toBeGreaterThan(7);
  });
  it('a way as narrow as on the film (a blocked fight at 375): neither steps over it, and they do not lie on each other', () => {
    const at = ([x, y, width, height]: number[]) => ({ x, y, width, height }), T = at([0, 106, 375, 607]), giant = at([110.5, 252.77, 42, 58.52]), courser = at([236.74, 397.24, 36.04, 50.22]);
    const way = [[109.6, 240.5, 43.9, 61.1], [29.2, 309.5, 43.9, 61.1], [82.8, 309.5, 43.9, 61.1], [136.3, 309.5, 43.9, 61.1], [189.9, 309.5, 43.9, 61.1], [29.2, 375.1, 43.9, 61.1], [82.8, 375.1, 43.9, 61.1], [136.3, 375.1, 43.9, 61.1], [189.9, 375.1, 43.9, 61.1]].map(at);
    const there = bowOf(giant, courser, way, T), back = bowOf(courser, giant, way, T, true);
    for (const b of [there, back]) expect(Array.from({ length: 23 }, (_, i) => on(b, (i + 1) / 24)).filter((p) => way.some((c) => p.x > c.x - 2 && p.x < c.x + c.width + 2 && p.y > c.y - 2 && p.y < c.y + c.height + 2))).toEqual([]);
    expect(Math.abs(Math.abs(far(there)) - Math.abs(far(back)))).toBeGreaterThan(2.5);
    // (The way a hair narrower: 16 farther out no longer fits, and it does not fall back onto the first one's line.)
    const tight = way.map((c) => ({ x: c.x - 0.3, y: c.y - 0.3, width: c.width + 0.6, height: c.height + 0.6 }));
    expect(Math.abs(Math.abs(far(bowOf(giant, courser, tight, T))) - Math.abs(far(bowOf(courser, giant, tight, T, true))))).toBeGreaterThan(2.5);
  });
  it('small cards in its way, large ones elsewhere: no wider for those', () => {
    const c = card(200, 300);
    expect(bowOf(a, b, [c, card(60, 560, 92, 128)], TABLE)).toEqual(bowOf(a, b, [c], TABLE));
  });
  it('six start closer', () => { expect([startOf(2, 5), startOf(5, 6)]).toEqual([380, 590]); });
});

it('less motion on the phone: the clock still runs, so each arrow comes at its own time and none is there from the start', () => {
  mockSystem.less = true; mockSystem.asked = [];
  const two = [140, 260].map((at, k) => arrowOf(`${k}`, bowOf(card(200, 500), card(80, 100), [], TABLE), { red: true, n: 1, at }));
  const { result } = renderHook(() => useBowClock(two));
  result.current.leave(160);
  expect(mockSystem.asked).toEqual([{ to: 660, ms: 660, jumps: false }, { to: 0, ms: 160, jumps: false }]);
  mockSystem.less = false; mockClock.value = 0;
  // (And what is drawn at a time, less motion on: the first whole, the second not yet begun.)
  mockClock.value = 260;
  const r = render(<BowArrows arrows={two} t={mockClock as never} calm />), seen = (r.toJSON() as { props: { style: object } }[]).map((n) => (StyleSheet.flatten(n.props.style) as { opacity: number }).opacity);
  expect([seen[0], seen[1], seen[2], seen[3]]).toEqual([1, 0, 1, 0]);
  mockClock.value = 0;
});

describe('where its number stands', () => {
  const up = (x: number, n = 3) => arrowOf(`${x}`, bowOf(card(x, 500), card(x, 100), [], TABLE), { red: true, n, at: 0 });
  const box = (a: { says: { x: number; y: number }; n: number | null }) => { const w = Math.max(16, String(a.n).length * 6 + 8); return { x: a.says.x - w / 2, y: a.says.y - 8, width: w, height: 16 }; };
  const apart = (p: ReturnType<typeof box>, q: ReturnType<typeof box>) => p.x >= q.x + q.width + 2 || q.x >= p.x + p.width + 2 || p.y >= q.y + q.height + 2 || q.y >= p.y + p.height + 2;
  it('nothing in its way: a little past the middle, as ever', () => { const a = up(200); expect(placeNumbers([a], [])[0].says).toEqual(on(a.bow, 0.56)); });
  it('never under the words: the next place on its own curve that is clear', () => {
    const a = up(200), says = { x: 50, y: on(a.bow, 0.56).y - 12, width: 300, height: 32 }, [p] = placeNumbers([a], [says]);
    expect(p.says).toEqual(on(a.bow, 0.44));
    expect(apart(box(p), says)).toBe(true);
  });
  it('three close together: none touches another, the first keeps its place', () => {
    const all = placeNumbers([up(190, 6), up(200, 3), up(210, 12)], []);
    expect(all[0].says).toEqual(on(all[0].bow, 0.56));
    for (let i = 0; i < 3; i++) for (let k = 0; k < i; k++) expect(apart(box(all[i]), box(all[k]))).toBe(true);
  });
  it('no place is clear: the one least covered', () => {
    const a = up(200), low = on(a.bow, 0.2).y, [p] = placeNumbers([a], [{ x: 0, y: 0, width: 390, height: low }]);
    expect(p.says).toEqual(on(a.bow, 0.2));
  });
  it('the room of the words, with their shade: a line, several, and the phone\'s larger letters', () => {
    const strip = { y: 300, left: 8, width: 304 };
    expect(wordsBox(strip, { text: '', scale: 1 })).toBeNull();
    const one = wordsBox(strip, { text: 'Combate mueren 2 criaturas', scale: 1 })!, two = wordsBox(strip, { text: 'Prodigal Pyromancer (Ana) muere Savannah Lions', scale: 1 })!;
    expect([one.y, one.height, two.height, two.width]).toEqual([276, 32, 50, 300]);
    expect(one.width).toBeLessThan(260);
    expect(one.x + one.width / 2).toBeCloseTo(160);
    expect(wordsBox(strip, { text: 'Combate', scale: 2 })!.height).toBeCloseTo(18 * 1.3 + 14);
  });
});

describe('how it is drawn', () => {
  const arrow = arrowOf('k', bowOf(card(200, 500), card(80, 100), [], TABLE), { red: true, n: 7, at: 100 });
  const show = (ms: number, calm = false) => { mockClock.value = ms; const e = <BowArrows arrows={[arrow]} t={mockClock as never} calm={calm} />; if (up) up.rerender(e); else up = render(e); };
  let up: ReturnType<typeof render> | null = null;
  afterEach(() => { up = null; });
  const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style) as { left: number; top: number; width: number; opacity: number; transform: Record<string, number | string>[] };
  const moved = (id: string, k: string) => style(id).transform.find((x) => k in x)![k] as number;
  it('seven views: three for the line, two for the head, two for the number', () => {
    show(1000);
    const count = (n: { type: string; children: unknown[] | null } | string | null): number => (!n || typeof n === 'string' ? 0 : (/^(View|Text|RNSVGSvgView)$/.test(n.type) ? 1 : 0) + ((n.children ?? []) as never[]).reduce((s: number, c) => s + count(c), 0));
    expect(([] as never[]).concat(screen.toJSON() as never).reduce((s: number, n) => s + count(n), 0)).toBe(7);
  });
  it('nothing before it starts; the window goes with the head and the drawing stays where it is; whole at its landing', () => {
    show(100);
    expect([style('bow-line').opacity, style('bow-head').opacity]).toEqual([0, 0]);
    let last = -Infinity;
    for (const ms of [140, 200, 260, 299]) {
      show(ms);
      const x = moved('bow-line', 'translateX'), inner = StyleSheet.flatten((screen.getByTestId('bow-line').children[0] as { props: { style: object } }).props.style) as { transform: { translateX: number }[] };
      expect(inner.transform[0].translateX).toBeCloseTo(-x);
      expect(x).toBeGreaterThan(last); expect(x).toBeLessThanOrEqual(0);
      last = x;
    }
    show(300);
    expect(moved('bow-line', 'translateX')).toBeCloseTo(0);
    // The head's tip is the curve's end, turned the way it goes there.
    const { from, ctl, to } = arrow.bow;
    expect([moved('bow-head', 'translateX') + from.x, moved('bow-head', 'translateY') + from.y]).toEqual([expect.closeTo(to.x), expect.closeTo(to.y)]);
    expect(parseFloat(String(moved('bow-head', 'rotate')))).toBeCloseTo(Math.atan2(to.y - ctl.y, to.x - ctl.x));
    expect(style('blow-number').opacity).toBeCloseTo(1 / 3);
  });
  it('less motion: it stands where it ends and only fades', () => {
    show(160, true);
    expect([style('bow-line').opacity, style('bow-head').opacity, moved('bow-line', 'translateX')]).toEqual([0.5, 0.5, expect.closeTo(0)]);
  });
  it('the red pool comes with its landing and leaves with the show', () => {
    const at = (ms: number, out: number) => { mockClock.value = ms; const r = render(<OnLanding t={mockClock as never} out={{ value: out } as never} at={100} from={0} to={0.28} calm={false}>{null}</OnLanding>), o = (StyleSheet.flatten((r.toJSON() as { props: { style: object } }).props.style) as { opacity: number }).opacity; r.unmount(); return o; };
    expect([at(299, 1), at(500, 1), at(500, 0.5), at(500, 0)]).toEqual([0, expect.closeTo(0.28), expect.closeTo(0.14), 0]);
  });
  it('what waits for a landing changes after it, not before', () => {
    for (const [ms, want] of [[299, 1], [400, 0.725], [500, 0.45]]) { mockClock.value = ms; const r = render(<OnLanding t={mockClock as never} at={100} from={1} to={0.45} calm={false}>{null}</OnLanding>); expect((StyleSheet.flatten((r.toJSON() as { props: { style: object } }).props.style) as { opacity: number }).opacity).toBeCloseTo(want); r.unmount(); }
  });
});
