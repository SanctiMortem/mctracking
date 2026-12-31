/**
 * The live show's spark is moved by the app's own thread, one message a part a frame (docs/PERFORMANCE.md): a part hears
 * of the clock only while it changes, and gets every value it had when all of them heard of every tick.
 */
const mockRoot = { x: 0, y: 0, width: 390, height: 700 };
jest.mock('@/components/table/showSpots', () => ({ ...jest.requireActual('@/components/table/showSpots'), measured: async () => mockRoot, playerBox: async () => ({ x: 10, y: 10, width: 80, height: 40 }) }));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));
jest.mock('@/components/table/BoardCard', () => ({ BoardCard: () => null, CARD_RATIO: 1.4 }));

import { act, render, renderHook, screen } from '@testing-library/react-native';
import { useRef } from 'react';
import { Animated, type View } from 'react-native';
import { Circle, Path } from 'react-native-svg';

import { BoardShow, type Places, useSpan } from '@/components/table/BoardShow';

test('a span follows the clock inside its two moments, stands still outside, and never misses its end', () => {
  const clock = new Animated.Value(0), told: number[] = [];
  const { result } = renderHook(() => useSpan(clock, 0.25, 0.5));
  result.current.addListener(({ value }) => told.push(value));
  for (const v of [0, 0.1, 0.3, 0.4, 0.7, 0.9, 1]) clock.setValue(v);
  expect(told).toEqual([0.3, 0.4, 0.5]);
});

test('six sparks (life a card gave to six players): well under half the messages of telling every part every frame, and all of them land', async () => {
  // (The other movements run on the screen's own thread; there is none here.)
  const timing = Animated.timing;
  const spy = jest.spyOn(Animated, 'timing').mockImplementation((v, c) => (c.useNativeDriver ? ({ start() {}, stop() {}, reset() {} } as Animated.CompositeAnimation) : timing(v, c)));
  jest.useFakeTimers();
  const N = 6, field = Array.from({ length: 2 * N }, (_, i) => `c${i}`);
  const state = { seq: 2, turn: 1, cards: Object.fromEntries(field.map((i) => [i, { iid: i, defId: i, controller: 1 }])), defs: Object.fromEntries(field.map((i) => [i, { id: i, name: i }])), players: Array.from({ length: N }, (_, seat) => ({ seat, name: `P${seat}`, zones: { battlefield: seat === 1 ? field : [] } })) };
  const places: Places = { strip: 300, board: () => ({ x: 0, y: 300, width: 390, height: 300 }), card: (iid) => { const n = Number(iid.slice(1)); return { x: 20 + (n % N) * 60, y: n < N ? 60 : 420, width: 50, height: 70 }; } };
  const moment = { id: 'm', kind: 'triggered', sources: [{ iid: 'c7', gone: false }], name: 'A', by: 1, times: 1, items: [], life: Array.from({ length: N }, (_, seat) => ({ seat, n: 3 })), hits: [], dies: [], leaves: [], aims: [], aimsAt: [] };
  const show = { now: { moment, before: state, after: state }, store: { subscribe: () => () => {}, version: () => 0 }, done: () => {}, gone: new Map(), aim: null, aimKey: 0 } as never;
  function Table() { const r = useRef<View>(null); return <BoardShow show={show} places={places} tableRef={r} bottom={60} />; }
  render(<Table />);
  await act(async () => { jest.advanceTimersByTime(300); for (let i = 0; i < 6; i++) await Promise.resolve(); });
  expect(screen.getByTestId('show-strokes')).toBeTruthy();
  type Part = { instance: { props: { strokeDashoffset?: number }; setNativeProps: (p: { strokeDashoffset?: number }) => void } };
  const parts = [Path, Circle].flatMap((C) => screen.UNSAFE_getAllByType(C as never)) as unknown as Part[];
  let messages = 0, ticks = 0;
  const dash = new Map<Part, number>();
  for (const p of parts) p.instance.setNativeProps = (x) => { messages++; if (x.strokeDashoffset !== undefined) dash.set(p, x.strokeDashoffset); };
  // (In a test Animated draws with React; as in the app, it sends each part its values.)
  const env = process.env as Record<string, string | undefined>, was = env.NODE_ENV;
  env.NODE_ENV = 'development';
  try { for (; ticks < 1700; ticks++) jest.advanceTimersByTime(1); } finally { env.NODE_ENV = was; }
  // 43 parts move, over 1,420 ticks of the test's clock: 61,000 if each heard of all; about 20,000 today.
  expect(messages).toBeGreaterThan(5_000);
  expect(messages).toBeLessThan(25_000);
  // Every line is drawn to its end. (The last one lands as the clock stops, a fraction of a point short, as it always did.)
  const ends = [...dash.values()].filter((v) => v >= 0);
  expect(ends).toHaveLength(2 * N);
  expect(Math.max(...ends)).toBeLessThan(0.5);
  spy.mockRestore();
  jest.useRealTimers();
});
