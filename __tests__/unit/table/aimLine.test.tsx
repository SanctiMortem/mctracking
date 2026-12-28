/**
 * A line drawn from a card in combat (DragLayer `aim`) against a card moved: the line reports itself as a line (so the
 * piles a moved card is dropped on stay shut, and the table reads where it ended instead of moving anything), and the
 * very next drag of a card that can be moved is a move again. The real drag layer, gestures driven by hand.
 */
type Handlers = Record<string, (e?: unknown, m?: unknown) => void> & { kind: string };
const mockGestures: Handlers[] = [];
jest.mock('react-native-gesture-handler', () => {
  const make = (kind: string) => {
    const h = { kind } as unknown as Handlers;
    mockGestures.push(h);
    const g: unknown = new Proxy({}, { get: (_t, k: string) => (a: unknown) => { if (typeof a === 'function') h[k] = a as Handlers['x']; return g; } });
    return g;
  };
  return { Gesture: { Pan: () => make('Pan'), Tap: () => make('Tap'), LongPress: () => make('LongPress'), Race: () => ({}), Exclusive: () => ({}) }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const { useRef } = require('react');
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0, useAnimatedStyle: (f: () => unknown) => f(), useSharedValue: (v: unknown) => useRef({ value: v }).current };
});
jest.mock('@/components/table/TableCamera', () => ({ FINGERS_FRESH_MS: 0, useCameraFingers: () => null, useCameraGestures: () => [], useCameraMoves: () => [] }));
jest.mock('@/components/table/BoardCard', () => ({ BoardCard: () => null, CARD_RATIO: 1.4 }));
jest.mock('@/components/table/outside', () => ({ useMark: () => () => {} }));
jest.mock('@/components/table/touchWatch', () => ({ noteCardTouch: () => {} }));

import type { SharedValue } from 'react-native-reanimated';
import { BoardHeld } from '@/components/table/padlock';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DraggableCard, DragProvider, useDrag, type Drop } from '@/components/table/DragLayer';

let drag: ReturnType<typeof useDrag>;
function Probe() { drag = useDrag(); return null; }
const finger = { fail: () => {}, end: () => {} };
/** One finger down on the card, a drag to (x, y), and up. */
function dragTo(pan: Handlers, x: number, y: number, during?: () => void) {
  act(() => { pan.onTouchesDown({ numberOfTouches: 1, allTouches: [{ absoluteX: 10, absoluteY: 20 }] }, finger); pan.onStart({ absoluteX: 24, absoluteY: 34, translationX: 14 }); });
  act(() => { pan.onUpdate({ absoluteX: x, absoluteY: y, translationX: x - 10 }); });
  during?.();
  act(() => { pan.onEnd({ absoluteX: x, absoluteY: y }, true); pan.onFinalize({}, true); });
}

it('a line, then a card moved: the line says so and moves nothing; the next drag is a move again', () => {
  mockGestures.length = 0;
  const drops: Drop[] = [];
  render(
    <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={(d) => drops.push(d)}>
      <Probe />
      {/* In a combat of yours: this creature can't be moved, a line can be drawn from it. */}
      <DraggableCard iid="attacker" width={60} draggable={false} aim><Text>attacker</Text></DraggableCard>
      {/* A card that can be moved (a main phase; a card in the hand). */}
      <DraggableCard iid="ring" width={60}><Text>ring</Text></DraggableCard>
      {/* Held, and not one the question is about: no drag at all. */}
      <DraggableCard iid="land" width={60} draggable={false}><Text>land</Text></DraggableCard>
    </DragProvider>,
  );
  const [attacker, ring] = mockGestures.filter((g) => g.kind === 'Pan');

  dragTo(attacker, 200, 300, () => {
    expect(drag.aimingLine.value).toBe(true);
    expect(drag.draggingId.value).toBe('attacker');
    expect(screen.getByTestId('aim-thread')).toBeTruthy();
  });
  expect(drops[0]).toMatchObject({ iid: 'attacker', aim: true, x: 200, y: 300 });
  expect(drag.draggingId.value).toBe('');
  expect(screen.queryByTestId('aim-thread')).toBeNull();

  // Right after it, a card that can be moved: a move, with nothing left of the line.
  dragTo(ring, 120, 90, () => {
    expect(drag.aimingLine.value).toBe(false);
    expect(drag.draggingId.value).toBe('ring');
    expect(screen.queryByTestId('aim-thread')).toBeNull();
  });
  expect(drops[1]).toMatchObject({ iid: 'ring', x: 120, y: 90 });
  expect(drops[1].aim).toBeUndefined();
  expect(drops.length).toBe(2);
});

it('the locked board: a drag of a card on it gives up as it touches down, one from the hand does not; open, both go', () => {
  mockGestures.length = 0;
  const held = { value: true } as SharedValue<boolean>;
  render(
    <BoardHeld.Provider value={held}>
      <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={() => {}}>
        <DraggableCard iid="onBoard" width={60} lockable><Text>on the board</Text></DraggableCard>
        <DraggableCard iid="inHand" width={60}><Text>in the hand</Text></DraggableCard>
        <DraggableCard iid="inCombat" width={60} lockable draggable={false} aim><Text>in a combat</Text></DraggableCard>
      </DragProvider>
    </BoardHeld.Provider>,
  );
  const pans = mockGestures.filter((g) => g.kind === 'Pan');
  const failed = (g: (typeof pans)[number]) => { const m = { fail: jest.fn(), end: jest.fn() }; (g.onTouchesDown as unknown as (e: unknown, m: unknown) => void)({ numberOfTouches: 1, allTouches: [{ absoluteX: 1, absoluteY: 1 }] }, m); return m.fail.mock.calls.length > 0; };
  expect(pans.map(failed)).toEqual([true, false, false]);
  held.value = false;
  expect(pans.map(failed)).toEqual([false, false, false]);
});
