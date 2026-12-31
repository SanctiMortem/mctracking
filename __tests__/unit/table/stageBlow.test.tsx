/**
 * The arrows of the damage moment (stageBlow.tsx) and the frames around the fights (stageFrames.tsx), the real ones. On
 * Gabo's phone the lines before them never showed: made ready a point wide, then given their length as a new width, and
 * react-native-svg goes on showing what it drew for the first size. So: no drawing changes its size, only its place.
 */
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.unmock('@/components/table/stageBlow');
jest.unmock('@/components/table/stageFrames');
const mockTimed: { to: number; ms: number; delay?: number }[] = [];
let mockAt = 1;
/** The phone's less motion: Reanimated then ends a value at once, and a waiting one where it stood or at its end, unless told never to. What it did so. */
const mockLess = { on: false, jumped: 0 };
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View, Text: require('react-native').Text },
  Easing: { linear: 'linear', bezierFn: () => (x: number) => x }, ReduceMotion: { System: 'system', Never: 'never' },
  useSharedValue: (v: number) => { const r = require('react').useRef(null); if (!r.current) r.current = { value: v }; return r.current; },
  useAnimatedStyle: (f: () => object) => f(),
  withDelay: (delay: number, v: number, r?: string) => { if (mockLess.on && r !== 'never') mockLess.jumped++; mockTimed[mockTimed.length - 1].delay = delay; return v; },
  withTiming: (to: number, o: { duration: number; reduceMotion?: string }) => { if (mockLess.on && o.reduceMotion !== 'never') mockLess.jumped++; mockTimed.push({ to, ms: o.duration }); return to * mockAt; },
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));

import type { ArrowPath, Frame } from '@/components/table/stageArrows';
import { BlowArrows, usePlanOut } from '@/components/table/stageBlow';
import { StageFrames } from '@/components/table/stageFrames';
import { BLOW_LINES } from '@/components/table/combatTimes';
import { setFightFrame } from '@/services/labs/fightFrame';

type Style = Record<string, number | string> & { transform: Record<string, string | number>[] };
const styleOf = (n: { props: { style?: unknown } }) => StyleSheet.flatten(n.props.style as object) as Style;
const P = (o: Partial<ArrowPath> = {}): ArrowPath => ({ x: 10, y: 20, angle: 0, length: 111, k: 1, red: false, n: null, nx: 0, ny: 0, s: 1, under: false, at: 0, ...o });
const draw = (arrows: ArrowPath[], run: string | null, next?: number) => <BlowArrows arrows={arrows} run={run} next={next} calm={false} />;
beforeEach(() => { mockTimed.length = 0; mockAt = 1; jest.useFakeTimers(); });
afterEach(() => jest.useRealTimers());

it('made ready beforehand, eight of them, none to be seen', () => {
  render(draw([], null));
  expect([screen.getAllByTestId('blow-shaft').length, screen.getAllByTestId('blow-head').length]).toEqual([BLOW_LINES, BLOW_LINES]);
  expect(screen.getAllByTestId('blow-head').every((n) => styleOf(n).opacity === 0)).toBe(true);
  expect(mockTimed).toEqual([]);
});

it('one clock for all of them; the way to a player is under the cards, its head over them; before another beat they leave by themselves', () => {
  const s = render(draw([], null));
  s.rerender(draw([P(), P({ under: true, at: 120, n: 4 })], '1:0', 1200));
  expect(mockTimed).toEqual([{ to: 400, ms: 400 }, { to: 0, ms: 150, delay: 1050 }]);
  expect(styleOf(screen.getByTestId('blow-under')).zIndex).toBe(0);
  expect(screen.getByTestId('blow-under').children).toHaveLength(1);
  expect(screen.getByText('4')).toBeTruthy();
  const shaft = styleOf(screen.getAllByTestId('blow-shaft')[1]);
  expect([shaft.left, shaft.width]).toEqual([10, 105.1]);
  // At the end they fade as they stand, and then are ready again.
  mockTimed.length = 0;
  s.rerender(draw([], null));
  expect(mockTimed).toEqual([{ to: 0, ms: 200 }]);
  expect(screen.getByText('4')).toBeTruthy();
  act(() => { jest.advanceTimersByTime(210); });
  expect(screen.queryByText('4')).toBeNull();
});

it('less motion on the phone: the arrows, the change between two beats, the leave and the totals keep their times', () => {
  mockLess.on = true; mockLess.jumped = 0;
  const calm = (run: string | null, next?: number) => <BlowArrows arrows={[P(), P({ at: 120, n: 4 })]} run={run} next={next} calm />;
  const s = render(calm(null));
  s.rerender(calm('1:0', 1200));
  s.rerender(calm(null));
  const plan = renderHook(({ out }: { out: number | boolean | null }) => usePlanOut(out, true), { initialProps: { out: false } as { out: number | boolean | null } });
  plan.rerender({ out: 150 });
  expect(mockTimed).toEqual([{ to: 400, ms: 400 }, { to: 0, ms: 150, delay: 1050 }, { to: 0, ms: 200 }, { to: 0, ms: 120, delay: 150 }]);
  expect(mockLess.jumped).toBe(0);
  mockLess.on = false;
});

it('less motion in the lane: they go in the drawing the lane goes in; with motion, or over a spell, they fade as they stand', () => {
  for (const [calm, cut, stay] of [[true, true, false], [false, true, true], [true, false, true]]) {
    const at = (run: string | null) => <BlowArrows arrows={[P(), P({ at: 120, n: 4 })]} run={run} calm={calm} cut={cut} />;
    const s = render(at(null));
    s.rerender(at('1:0'));
    expect(screen.getByText('4')).toBeTruthy();
    mockTimed.length = 0;
    s.rerender(at(null));
    expect(!!screen.queryByText('4')).toBe(stay);
    expect(mockTimed).toEqual(stay ? [{ to: 0, ms: 200 }] : []);
    // And the next blow is seen again.
    act(() => { jest.advanceTimersByTime(210); });
    s.rerender(at('2:0'));
    expect(screen.getByText('4')).toBeTruthy();
    s.unmount();
  }
});

it.each([1, 0.7, 1.4])('fine, as picked (thickness B), at scale %s: the shaft meets the notch of its head, short of the tip', (k) => {
  const s = render(draw([], null));
  const drawnOut = (calm: boolean) => s.rerender(<BlowArrows arrows={[P({ k, s: k, n: 4 })]} run="1:0" calm={calm} />);
  // (The stand-in's clock is read when drawn: twice more, for its end.)
  drawnOut(false); drawnOut(true); drawnOut(false);
  const shaft = styleOf(screen.getAllByTestId('blow-shaft')[0]), head = styleOf(screen.getAllByTestId('blow-head')[0]), bead = styleOf(screen.getByTestId('blow-number'));
  const near = (a: unknown, b: number) => expect(a).toBeCloseTo(b, 6);
  near(shaft.height, 1.5 * k); near(head.width, 9 * k); near(head.height, 7 * k);
  expect([shaft.outlineWidth, bead.borderWidth]).toEqual([0.5, 1]);
  expect(styleOf(screen.getByText('4'))).toMatchObject({ fontWeight: '600', fontSize: 10 * k, lineHeight: 14 * k });
  // Both on the arrow's own line.
  near(Number(shaft.top) + Number(shaft.height) / 2, 20); near(Number(head.top) + Number(head.height) / 2, 20);
  // In the head's own measure: the notch is at 2.5, the tip at 8.2; the shaft's end is 0.4 from the notch, under the two dark edges.
  const at = head.transform.find((x) => 'translateX' in x)!.translateX as number;
  near((Number(shaft.width) - at) / k, 2.1); near(at + 8.2 * k, 111 + 0.2 * k);
});

it('the lane\'s plan gives way as the pause ends, once, and stays away; it is back only when more damage is to come', () => {
  const s = renderHook(({ out }: { out: number | boolean | null }) => usePlanOut(out, false), { initialProps: { out: false } as { out: number | boolean | null } });
  expect(mockTimed).toEqual([]);
  s.rerender({ out: 150 });
  expect(mockTimed).toEqual([{ to: 0, ms: 200, delay: 150 }]);
  s.rerender({ out: 150 });
  s.rerender({ out: true });
  s.rerender({ out: null });
  expect(mockTimed).toHaveLength(1);
  s.rerender({ out: false });
  expect(mockTimed.slice(1)).toEqual([{ to: 1, ms: 200 }]);
});

it('the frames: laid out once the cards stand, none drawn twice, corners at once when asked for', () => {
  const f: Frame[] = [{ key: 'a', x: 1, y: 2, width: 30, height: 90 }];
  const frame = (o: { frames?: Frame[]; ground?: string; final?: boolean }) => <StageFrames frames={o.frames ?? f} on final={!!o.final} k={1} ground={o.ground ?? 'g'} />;
  const s = render(frame({}));
  expect(screen.queryByTestId('fight-frame-a')).toBeNull();
  act(() => { jest.advanceTimersByTime(2000); });
  expect(styleOf(screen.getByTestId('fight-frame-a'))).toMatchObject({ left: 1, top: 2, width: 30, height: 90, borderRadius: 7 });
  expect(styleOf(screen.getByTestId('fight-frames')).opacity).toBe(0.5);
  act(() => setFightFrame('corners'));
  expect(screen.getByTestId('fight-frame-a').children).toHaveLength(4);
  act(() => setFightFrame('plate'));
  expect(screen.getByTestId('fight-frame-a').children).toHaveLength(0);
  // Elsewhere: gone at once, back where the cards then stand.
  s.rerender(frame({ frames: [{ ...f[0], x: 50 }], ground: 'h' }));
  s.rerender(frame({ frames: [{ ...f[0], x: 50 }], ground: 'h', final: true }));
  expect(styleOf(screen.getByTestId('fight-frame-a')).left).toBe(1);
  act(() => { jest.advanceTimersByTime(2000); });
  expect(styleOf(screen.getByTestId('fight-frame-a')).left).toBe(50);
});
