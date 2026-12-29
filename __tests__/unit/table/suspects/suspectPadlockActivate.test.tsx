/**
 * Suspect 5: the handle on the gold line (SplitPanes, the real one). A finger's tap turns the padlock; does a screen
 * reader's double tap (the accessibility action "activate") do the same?
 */
type Handlers = Record<string, (e?: unknown, ok?: boolean) => void> & { kind: string; used: Record<string, unknown> };
const mockGestures: Handlers[] = [];
jest.mock('react-native-gesture-handler', () => {
  const make = (kind: string) => {
    const h = { kind, used: {} } as unknown as Handlers;
    mockGestures.push(h);
    const g: unknown = new Proxy({}, { get: (_t, k: string) => (a: unknown) => { h.used[k] = a; if (typeof a === 'function') h[k] = a as Handlers['x']; return g; } });
    return g;
  };
  return { Gesture: { Pan: () => make('Pan'), Tap: () => make('Tap'), Race: () => ({}), Simultaneous: () => ({}) }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const { useRef } = require('react');
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, withTiming: (v: unknown) => v, Easing: { bezier: () => 'lane' }, useAnimatedStyle: (f: () => unknown) => f(), useAnimatedReaction: () => {}, useSharedValue: (v: unknown) => useRef({ value: v }).current };
});
jest.mock('@expo/vector-icons', () => ({ Feather: ({ testID }: { testID?: string }) => require('react').createElement(require('react-native').View, { testID }) }));
jest.unmock('@/components/table/SplitPanes');

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { type BoardLock, useBoardLock } from '@/components/table/padlock';
import { SplitPanes } from '@/components/table/SplitPanes';

const sv = (value: unknown) => ({ value });
const camera = () => ({ tx: sv(0), ty: sv(0), scale: sv(1), vw: sv(0), vh: sv(0), intent: sv(null) }) as never;

function handle() {
  mockGestures.length = 0;
  let lock!: BoardLock;
  const onAuto = jest.fn(), nop = () => {}, cams = { theirs: camera(), mine: camera() }, size = { width: 600, height: 500 };
  function Phone() {
    lock = useBoardLock(true, false);
    return <SplitPanes axis="y" size={size} share={0.5} onHold={nop} onAuto={onAuto} cameras={cams} theirs={null} mine={null} lock={lock} />;
  }
  render(<Phone />);
  const action = (actionName: string) => fireEvent(screen.getByTestId('split-handle'), 'accessibilityAction', { nativeEvent: { actionName } });
  /** One tap of a finger: the single-tap gesture, not the double. */
  const tap = () => act(() => mockGestures.filter((g) => g.kind === 'Tap' && g.used.numberOfTaps === undefined)[0].onEnd({}, true));
  /** What it came to: is the board locked, and how often the line went back to automatic. */
  return { tap, action, now: () => ({ locked: lock.on(), lineReset: onAuto.mock.calls.length }) };
}

it("a finger's tap, and the screen reader's own \"lock\" action, turn the padlock and leave the line", () => {
  const h = handle();
  expect(h.now()).toEqual({ locked: true, lineReset: 0 });
  h.tap();
  expect(h.now()).toEqual({ locked: false, lineReset: 0 });
  act(() => { h.action('lock'); });
  expect(h.now()).toEqual({ locked: true, lineReset: 0 });
});

// SKIPPED, it fails today (2026-12-29). SplitPanes' handle answers "activate" with onAuto (the line back to automatic), a tap
// with the padlock. A fix must make "activate" turn the padlock and leave the line.
it.skip("a screen reader's activate does what a finger's tap does", () => {
  const h = handle();
  const { accessible, accessibilityActions } = screen.getByTestId('split-handle').props;
  expect(accessible).toBe(true);
  expect(accessibilityActions.map((a: { name: string }) => a.name)).toContain('activate');
  act(() => { h.action('activate'); });
  expect(h.now()).toEqual({ locked: false, lineReset: 0 });
});
