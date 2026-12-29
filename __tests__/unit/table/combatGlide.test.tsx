/**
 * The gap closes while the survivors walk home (question I): the real camera (TableCamera glide) and the real places of the
 * rows (stageMotion Place), stepped by hand. Every card goes in a straight line on the screen, though the view grows under
 * it; nothing is laid out anew on the way or at the end; a view moved by hand is left alone.
 */
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.unmock('@/components/table/stageMotion');
type SV = { value: unknown };
const mockReact: { read: () => unknown; run: (now: unknown, before: unknown) => void; last: unknown }[] = [];
const mockTimed: { to: unknown; ms: number }[] = [];
jest.mock('react-native-reanimated', () => {
  const { useRef } = require('react');
  return {
    __esModule: true, default: { View: require('react-native').View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0,
    Easing: { bezier: () => 'curve', linear: 'linear' },
    useSharedValue: (v: unknown) => { const r = useRef(null); if (!r.current) r.current = { value: v }; return r.current; },
    // (What is asked for is noted; the test moves the clock.)
    withTiming: (to: unknown, o: { duration: number }) => { mockTimed.push({ to, ms: o.duration }); return o.duration === 840 ? 0 : to; },
    // (Worked out when it is looked at, as on the UI thread: moving draws nothing.)
    useAnimatedStyle: (f: () => { transform: unknown }) => ({ get transform() { return f().transform; } }),
    useAnimatedReaction: (read: () => unknown, run: (n: unknown, b: unknown) => void) => { const r = useRef(null); if (!r.current) mockReact.push(r.current = { read, run, last: read() }); },
  };
});
jest.mock('react-native-gesture-handler', () => ({ Gesture: {}, GestureDetector: ({ children }: { children: unknown }) => children }));
import { fitTo, MAX_SCALE } from '@/components/table/cameraMath';
import { COMBAT_TIMES } from '@/components/table/combatTimes';
import { Place } from '@/components/table/stageMotion';
import { type Camera, useCamera } from '@/components/table/TableCamera';

const react = () => { for (const r of mockReact) { const now = r.read(), was = r.last; r.last = now; if (now !== was) r.run(now, was); } };
const to = (c: Camera, k: number) => { (c.k as SV).value = k; react(); };
const STEPS = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1];
// 667 points high: two rows become one, so the view grows a good deal.
const PANE = { width: 375, height: 230 }, INSET = { top: 16, bottom: 44 };
const TWO = { x: 100, y: 1000, width: 620, height: 330 }, ONE = { x: 130, y: 1030, width: 560, height: 170 };
const CARDS = [{ was: { x: 120, y: 1010 }, is: { x: 140, y: 1040 } }, { was: { x: 330, y: 1170 }, is: { x: 520, y: 1040 } }, { was: { x: 460, y: 1010 }, is: { x: 340, y: 1040 } }];

beforeEach(() => { jest.useFakeTimers(); mockReact.length = 0; mockTimed.length = 0; });
afterEach(() => jest.useRealTimers());

function camera() {
  const { result } = renderHook(() => useCamera({ width: 3000, height: 3000 }, INSET));
  const c = result.current;
  c.vw.value = PANE.width; c.vh.value = PANE.height;
  c.fit(TWO, false, undefined, true);
  return c;
}
const place = (c: Camera, i: number, at: { x: number; y: number }, glides: number) => <Place key={i} testID={`p${i}`} x={at.x} y={at.y} glides={glides} way={c.way} />;
const world = (i: number) => { const s = StyleSheet.flatten(screen.getByTestId(`p${i}`).props.style) as { left: number; top: number; transform: { translateX?: number; translateY?: number }[] }; return { left: s.left, top: s.top, x: s.left + s.transform[0].translateX!, y: s.top + s.transform[1].translateY! }; };
const onScreen = (c: Camera, i: number) => { const w = world(i); return { x: c.tx.value + w.x * c.scale.value, y: c.ty.value + w.y * c.scale.value }; };

it('every card goes straight and evenly on the screen while the view grows, and nothing is laid out anew', () => {
  const c = camera(), draw = (key: 'was' | 'is', glides: number) => <>{CARDS.map((p, i) => place(c, i, p[key], glides))}</>;
  const { rerender } = render(draw('was', 0));
  const from = CARDS.map((_, i) => onScreen(c, i)), s0 = c.scale.value;
  rerender(draw('is', 1));
  act(() => c.glide(ONE));
  expect(mockTimed).toEqual([{ to: 1, ms: COMBAT_TIMES.close.cards }]);
  const end = fitTo(ONE, PANE.width, PANE.height, MAX_SCALE, INSET);
  expect(end.scale).toBeGreaterThan(s0 * 1.05);
  let swing = 0;
  for (const k of STEPS) {
    to(c, k);
    rerender(draw('is', 0));
    expect(c.scale.value).toBeCloseTo(s0 + (end.scale - s0) * k, 6);
    CARDS.forEach((p, i) => {
      const a = from[i], b = { x: end.tx + p.is.x * end.scale, y: end.ty + p.is.y * end.scale }, now = onScreen(c, i);
      expect(now.x).toBeCloseTo(a.x + (b.x - a.x) * k, 4);
      expect(now.y).toBeCloseTo(a.y + (b.y - a.y) * k, 4);
      // (In the layout it lies where it lay, from the first drawing to the last.)
      expect(world(i)).toMatchObject({ left: p.was.x, top: p.was.y });
      // What it would have been with each simply eased.
      const plain = { x: c.tx.value + (p.was.x + (p.is.x - p.was.x) * k) * c.scale.value, y: c.ty.value + (p.was.y + (p.is.y - p.was.y) * k) * c.scale.value };
      swing = Math.max(swing, Math.hypot(plain.x - now.x, plain.y - now.y));
    });
  }
  // eslint-disable-next-line no-console
  console.log('GLIDE', JSON.stringify({ zoom: [s0, end.scale].map((n) => +n.toFixed(3)), swingAvoided: +swing.toFixed(1) }));
  // Later the game moves one: simply there, wherever the clock stands.
  rerender(place(c, 0, { x: 700, y: 900 }, 0));
  rerender(place(c, 0, { x: 700, y: 900 }, 0));
  expect(world(0)).toMatchObject({ x: 700, y: 900 });
});

it('a view moved by hand stays as it is, before or on the way; the cards go on, and a touch puts all at the end', () => {
  const c = camera();
  c.follow.value = false;
  const at = [c.tx.value, c.ty.value, c.scale.value];
  act(() => c.glide(ONE));
  to(c, 0.5);
  expect([c.tx.value, c.ty.value, c.scale.value]).toEqual(at);
  expect(c.way.value).toBe(0.5);
  c.settle();
  react();
  expect(c.way.value).toBe(1);

  const d = camera();
  act(() => d.glide(ONE));
  to(d, 0.5);
  d.follow.value = false;
  const held = [d.tx.value, d.ty.value, d.scale.value];
  to(d, 0.8);
  expect([d.tx.value, d.ty.value, d.scale.value]).toEqual(held);
});

it('a place that never glided is laid out anew, as any view', () => {
  const c = camera();
  const { rerender } = render(place(c, 0, { x: 1, y: 2 }, 0));
  rerender(place(c, 0, { x: 30, y: 40 }, 0));
  expect(world(0)).toEqual({ left: 30, top: 40, x: 30, y: 40 });
});

it('one that went at the last closing and stays at this one stays, also when the two follow each other', () => {
  const c = camera();
  const { rerender } = render(place(c, 0, { x: 10, y: 20 }, 0));
  rerender(place(c, 0, { x: 90, y: 20 }, 1));
  act(() => c.glide(ONE));
  to(c, 1);
  rerender(place(c, 0, { x: 90, y: 20 }, 2));
  act(() => c.glide(TWO));
  to(c, 0.3);
  rerender(place(c, 0, { x: 90, y: 20 }, 2));
  expect(world(0)).toMatchObject({ x: 90, y: 20 });
});
