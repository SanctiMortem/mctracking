/**
 * Gabo, 2026-12-24: "the match sometimes gets stuck: it lets you interact with your hand … but can't tap on Cast,
 * or on hide hand, or on the battlefield". On iOS a gesture with `manualActivation` can leave a recognizer behind
 * that stops every button in the app while gestures go on (react-native-gesture-handler #2885, #4520). So no
 * gesture of the table uses it, and the board notices dead buttons and sheets that never appeared.
 */
const pans: Record<string, unknown>[] = [];
jest.mock('react-native-gesture-handler', () => {
  const make = (kind: string) => {
    const used: Record<string, unknown> = { kind };
    if (kind === 'Pan') pans.push(used);
    const g: unknown = new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => { used[k] = a.length > 1 ? a : a[0]; return g; } });
    return g;
  };
  return {
    Gesture: { Pan: () => make('Pan'), Tap: () => make('Tap'), LongPress: () => make('LongPress'), Pinch: () => make('Pinch'), Race: () => ({}), Exclusive: () => ({}), Simultaneous: () => ({}) },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const { useRef } = require('react');
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0, withTiming: (v: unknown) => v, useAnimatedStyle: () => ({}), useSharedValue: (v: unknown) => useRef({ value: v }).current };
});
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { act, render, renderHook } from '@testing-library/react-native';
import { Platform, View } from 'react-native';

import { DragProvider, DraggableCard, type HandScroll } from '@/components/table/DragLayer';
import { DEAD_AFTER, noteCardTouch, SHEET_IN_MS, TOUCH_MATCH_MS, touchReports } from '@/components/table/touchWatch';
import { useTouchNet } from '@/components/table/useTouchNet';

const shared = (value: number) => ({ value }) as never;

it('no card gesture is activated by hand: the thresholds are declared', () => {
  const hand: HandScroll = { offset: shared(0), max: shared(100), track: null };
  render(
    <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={() => {}}>
      <DraggableCard iid="a" width={50}><View /></DraggableCard>
      <DraggableCard iid="b" width={50} handScroll={hand}><View /></DraggableCard>
    </DragProvider>,
  );
  expect(pans).toHaveLength(2);
  for (const p of pans) expect(p).not.toHaveProperty('manualActivation');
  expect(pans[0]).toHaveProperty('minDistance');
  expect(pans[1]).toHaveProperty('activeOffsetX');
  expect(pans[1]).toHaveProperty('activeOffsetY');
  // Nor started by hand from a touch callback (that needs the same recognizer): only failed or ended.
  for (const p of pans) expect(String(p.onTouchesMove)).not.toMatch(/\.activate\(/);
});

describe('the safety net', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
  const later = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  const card = () => { act(() => noteCardTouch()); later(TOUCH_MATCH_MS + 1); };

  it('cards feel the finger but the buttons never hear of it: the board is made anew', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const { result } = renderHook(() => useTouchNet(null));
    for (let i = 0; i < 6; i++) { act(() => result.current.onTouchStart()); card(); later(500); }
    expect(result.current.viewKey).toBe(0); // heard every time: nothing to do
    later(1000);
    for (let i = 0; i < DEAD_AFTER; i++) { card(); later(1000); }
    expect(result.current.viewKey).toBe(1);
    expect(touchReports().at(-1)).toMatch(/buttons do not/);
  });

  it('a sheet that counts as open but is not on screen: touching the board says so; closing it clears that', () => {
    const { result, rerender } = renderHook(({ k }: { k: string | null }) => useTouchNet(k), { initialProps: { k: null as string | null } });
    act(() => result.current.onTouchStart());
    expect(result.current.covered).toBe(false);
    rerender({ k: 'question' });
    later(100);
    act(() => result.current.onTouchStart()); // still fading in
    expect(result.current.covered).toBe(false);
    later(SHEET_IN_MS);
    expect(result.current.covered).toBe(false); // thinking it over is fine
    act(() => result.current.onTouchStart());
    expect(result.current.covered).toBe(true);
    rerender({ k: null });
    expect(result.current.covered).toBe(false);
  });
});
