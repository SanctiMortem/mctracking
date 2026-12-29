/**
 * The combat lane's one way of moving (stageMotion.tsx), the real one: told a new place it goes there in the times of
 * combatTimes.ts, by transform and opacity; a touch puts it where it was going; with less motion nothing travels.
 */
import { render } from '@testing-library/react-native';

import { COMBAT_TIMES } from '@/components/table/combatTimes';
import { finishMotions, type Motions } from '@/components/table/stageClock';

jest.unmock('@/components/table/stageMotion');
const mockMoves: { to: number; ms: number }[] = [];
const mockValues: { value: unknown }[] = [];
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  Easing: { bezier: () => 'curve', linear: 'linear' },
  useSharedValue: (v: number) => { const r = require('react').useRef(null); if (!r.current) mockValues.push(r.current = { value: v }); return r.current; },
  useAnimatedStyle: (f: () => object) => f(),
  withTiming: (to: number, o: { duration: number }) => { mockMoves.push({ to, ms: o.duration }); return `going to ${to}`; },
}));
import { Go, type Pose, StageMotions, Turn } from '@/components/table/stageMotion';

const shown = (m: Motions, to: Pose, more: object = {}) => <StageMotions.Provider value={m}><Go to={to} {...more} /></StageMotions.Provider>;
const motions = (now: Motions['now'], still = false): Motions => ({ ends: new Set(), still, now });
const values = () => mockValues.slice(0, 5).map((v) => v.value);

beforeEach(() => { mockMoves.length = 0; mockValues.length = 0; jest.useFakeTimers(); });
afterEach(() => jest.useRealTimers());

it('comes from where it stood, in the time of the opening; only what changes moves', () => {
  render(shown(motions(COMBAT_TIMES.open), { x: 10, y: 20 }, { from: { x: 100, opacity: 0 } }));
  expect(mockMoves).toEqual([{ to: 10, ms: COMBAT_TIMES.open.cards }, { to: 1, ms: COMBAT_TIMES.open.fade }]);
});

it('without a "from" it is simply there', () => {
  render(shown(motions(COMBAT_TIMES.open), { x: 10, y: 20 }));
  expect(mockMoves).toEqual([]);
  expect(values()).toEqual([10, 20, 1, 1, 1]);
});

it('the edge of the lane takes the edge\'s time', () => {
  const m = motions(COMBAT_TIMES.close);
  const { rerender } = render(shown(m, { x: 0, y: 200 }, { edge: true }));
  rerender(shown(m, { x: 0, y: 300 }, { edge: true }));
  expect(mockMoves).toEqual([{ to: 300, ms: COMBAT_TIMES.close.edge }]);
});

it('a touch ends every motion where it was going, and there is nothing left to end after it is over', () => {
  const m = motions(COMBAT_TIMES.settle);
  render(shown(m, { x: 10, y: 20 }, { from: { x: 100 } }));
  expect(values()[0]).toBe('going to 10');
  finishMotions(m);
  expect(values()).toEqual([10, 20, 1, 1, 1]);
  expect(m.ends.size).toBe(0);
  render(shown(m, { x: 1, y: 2 }, { from: { x: 5 } }));
  expect(m.ends.size).toBe(1);
  jest.advanceTimersByTime(COMBAT_TIMES.settle.cards);
  expect(m.ends.size).toBe(0);
});

it('less motion: it is at its place at once and only comes up', () => {
  render(shown(motions(COMBAT_TIMES.open, true), { x: 10, y: 20 }, { from: { x: 100, y: 90 } }));
  expect(values().slice(0, 4)).toEqual([10, 20, 1, 1]);
  expect(mockMoves).toEqual([{ to: 1, ms: COMBAT_TIMES.still }]);
});

it('one that attacked turns to lie tapped while it walks, in the fade\'s time; a touch leaves it lying; with less motion it lies at once', () => {
  const el = (m: Motions, on: boolean, began?: boolean) => <StageMotions.Provider value={m}><Turn on={on} began={began} width={44} height={62} /></StageMotions.Provider>;
  const m = motions(COMBAT_TIMES.close);
  const { rerender } = render(el(m, false));
  expect([mockMoves, mockValues[0].value]).toEqual([[], 0]);
  rerender(el(m, true));
  expect(mockMoves).toEqual([{ to: 1, ms: 600 }]);
  finishMotions(m);
  expect([mockValues[0].value, m.ends.size]).toEqual([1, 0]);
  // Into the lane from where it lay tapped: the other way.
  render(el(m, false, true));
  expect(mockMoves[1]).toEqual({ to: 0, ms: 600 });
  const calm = motions(COMBAT_TIMES.close, true), v = render(el(calm, false));
  v.rerender(el(calm, true));
  expect(mockMoves).toHaveLength(2);
  expect(mockValues[2].value).toBe(1);
});

it('gone: it fades where it stands, told another place or not; out of sight it comes back at its place, sooner it walks there', () => {
  const m = motions(COMBAT_TIMES.settle), fade = COMBAT_TIMES.settle.fade, ms = COMBAT_TIMES.settle.cards;
  const { rerender } = render(shown(m, { x: 10, y: 20 }));
  const away = () => rerender(shown(m, { x: 90, y: 20, opacity: 0 }, { gone: true })), back = (x: number) => rerender(shown(m, { x, y: 20 }));
  away();
  expect(mockMoves).toEqual([{ to: 0, ms: fade }]);
  expect(values()[0]).toBe(10);
  // Called back while it can still be seen: from where it is.
  back(50);
  expect(mockMoves.slice(1)).toEqual([{ to: 50, ms }, { to: 1, ms: fade }]);
  jest.advanceTimersByTime(ms);
  mockMoves.length = 0;
  away();
  jest.advanceTimersByTime(fade);
  back(70);
  expect(values()[0]).toBe(70);
  expect(mockMoves).toEqual([{ to: 0, ms: fade }, { to: 1, ms: fade }]);
  expect(m.ends.size).toBe(1);
});
