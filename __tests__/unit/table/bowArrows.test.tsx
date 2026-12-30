/** The bowed arrows of the show without the lane (docs/design/combat/BOWED_ARROWS_CONTRACT.md): where they lie (bowPaths.ts) and how they are drawn (bowArrows.tsx, the real one). */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.unmock('@/components/table/bowArrows');
jest.unmock('@/components/table/stageBlow');
const mockClock = { value: 0 };
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View, Text: require('react-native').Text },
  Easing: { linear: 'linear', bezierFn: () => (x: number) => x },
  useSharedValue: () => mockClock, useAnimatedStyle: (f: () => object) => f(), withTiming: (to: number) => to, withDelay: (_: number, v: number) => v,
}));

import { BowArrows, OnLanding } from '@/components/table/bowArrows';
import { arrowOf, type Bow, bowOf, startOf } from '@/components/table/bowPaths';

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
  it('six start closer', () => { expect([startOf(2, 5), startOf(5, 6)]).toEqual([380, 590]); });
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
