/**
 * The lines of the damage moment (stageBlow.tsx), the real ones. On Gabo's phone none showed: each was drawn a point wide
 * before its blow was known, then given its length as a new width, and on iOS and Android react-native-svg goes on showing
 * what it drew for the first size. A browser draws it again, so the frames had them. `mockSvg` keeps the first size too.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.unmock('@/components/table/stageBlow');
const mockClock: { value: number }[] = [];
const mockTimed: { to: number; ms: number }[] = [];
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  Easing: { bezier: () => 'curve' },
  useSharedValue: (v: number) => { const r = require('react').useRef(null); if (!r.current) mockClock.push(r.current = { value: v }); return r.current; },
  useAnimatedStyle: (f: () => object) => f(),
  withTiming: (to: number, o: { duration: number }) => { mockTimed.push({ to, ms: o.duration }); return 0.3; },
}));
/**
 * As the phone's: a length in percent is worked out from the size of the view around it the first time it is drawn, and
 * kept until a prop of the drawing itself changes (RNSVGNode canvasWidth and path; VirtualView the same).
 */
jest.mock('react-native-svg', () => {
  const React = require('react'), { View, StyleSheet: S } = require('react-native');
  const Room = React.createContext(0);
  const points = (w: number | string, room: number) => (typeof w === 'number' ? w : (parseFloat(w) / 100) * room);
  const Rect = ({ width }: { width: number | string }) => { const room = React.useContext(Room), first = React.useRef({ width, room }); if (first.current.width !== width) first.current = { width, room }; return React.createElement(View, { testID: 'painted', style: { width: points(width, first.current.room) } }); };
  const Svg = ({ width, children }: { width: number | string; children: unknown }) => { const around = React.useContext(Room); return React.createElement(Room.Provider, { value: points(width, around) }, children); };
  const none = () => null;
  return { __esModule: true, default: Svg, Rect, Defs: none, LinearGradient: none, Stop: none, mockRoom: Room, flat: S.flatten };
});
import * as mockSvg from 'react-native-svg';

import { BLOW_LINES, COMBAT_TIMES } from '@/components/table/combatTimes';
import { BlowLines, type BlowPath } from '@/components/table/stageBlow';

type Style = { left: number; top: number; width: number; height: number; opacity: number; transformOrigin: string; transform: Record<string, string | number>[] };
const styleOf = (n: { props: { style?: unknown } }) => StyleSheet.flatten(n.props.style as object) as Style;
const paths = () => screen.getAllByTestId('blow-path');
/** From where to where a line shows once it is stretched. */
const ends = (i: number) => {
  const s = styleOf(paths()[i]), painted = styleOf(screen.getAllByTestId('painted')[i]).width;
  const turn = parseFloat(String(s.transform.find((x) => 'rotate' in x)!.rotate)), stretch = Number(s.transform.find((x) => 'scaleX' in x)?.scaleX ?? 1);
  const long = painted * stretch, y = s.top + s.height / 2;
  return [s.left, y, s.left + long * Math.cos(turn), y + long * Math.sin(turn)].map((x) => Math.round(x * 10) / 10);
};
const P: BlowPath[] = [{ x1: 100, y1: 250, x2: 60, y2: 120 }, { x1: 200, y1: 250, x2: 200, y2: 40 }], Q: BlowPath[] = [{ x1: 10, y1: 20, x2: 310, y2: 20 }];
const Around = ({ children }: { children: React.ReactNode }) => { const { Provider } = (mockSvg as unknown as { mockRoom: React.Context<number> }).mockRoom; return <Provider value={1}>{children}</Provider>; };
const at = (beat: number, p: BlowPath[]) => <Around><BlowLines paths={p} beat={beat} color="gold" light="white" /></Around>;

it('made ready before the blow is known, a line goes all the way from the one that strikes to the one struck; the next beat too', () => {
  const { rerender } = render(at(-1, []));
  expect(paths()).toHaveLength(BLOW_LINES);
  expect(paths().every((n) => styleOf(n).opacity === 0)).toBe(true);
  expect(mockTimed).toEqual([]);
  rerender(at(0, P));
  P.forEach((p, i) => expect(ends(i)).toEqual([p.x1, p.y1, p.x2, p.y2]));
  expect(paths().map((n) => styleOf(n).opacity)).toEqual([1, 1, ...Array(BLOW_LINES - 2).fill(0)]);
  rerender(at(1, Q));
  expect(ends(0)).toEqual([10, 20, 310, 20]);
  expect(styleOf(paths()[1]).opacity).toBe(0);
  expect(mockTimed).toEqual([{ to: 1, ms: COMBAT_TIMES.line }, { to: 1, ms: COMBAT_TIMES.line }]);
});

it('no size changes on the way: a line is turned and stretched from its own end, nothing is laid out or drawn again', () => {
  const { rerender } = render(at(-1, []));
  const size = () => paths().map((n) => { const s = styleOf(n); return [s.width, s.height, s.transformOrigin]; });
  const before = size();
  rerender(at(0, P));
  expect(size()).toEqual(before);
  expect(new Set(before.map((x) => x[2]))).toEqual(new Set(['left center']));
});
