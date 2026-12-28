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

it('choosing attackers the card itself goes under the finger, a little larger, from where it lay; its place there is empty meanwhile', () => {
  mockGestures.length = 0;
  const drops: Drop[] = [];
  const begun = jest.fn();
  const table = { measureInWindow: (f: (x: number, y: number, w: number, h: number) => void) => f(0, 100, 375, 560) } as never;
  const carry = { boxOf: (_id: string, r: { x: number; y: number }) => ({ x: r.x + 4, y: r.y + 300, width: 50, height: 70 }), draw: () => <Text>the card</Text>, whole: () => true };
  render(
    <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={(d) => drops.push(d)} carry={carry} onBegin={begun}>
      <Probe />
      <DraggableCard iid="attacker" width={60} draggable={false} aim><Text>attacker</Text></DraggableCard>
    </DragProvider>,
  );
  act(() => { drag.registerZone('battlefield', table); drag.measureZone('battlefield'); });
  const [attacker] = mockGestures.filter((g) => g.kind === 'Pan');
  dragTo(attacker, 200, 300, () => {
    expect(begun).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('aim-thread')).toBeNull();
    expect(screen.getByText('the card')).toBeTruthy();
    expect(drag.carrying.value).toBe(true);
    expect(drag.lifted.value).toBe('attacker');
  });
  // The finger came down at (10, 20): the card's corner keeps that distance, 8 points up, 1.14 times its size.
  expect(drops[0]).toMatchObject({ aim: true, x: 200, y: 300, rect: { x: 0, y: 100 } });
  expect(drops[0].carried!.width).toBeCloseTo(57);
  expect(drops[0].carried!.x).toBeCloseTo(200 - (10 - 4 + 3.5));
  expect(drops[0].carried!.y).toBeCloseTo(300 - (20 - 400 + 8));
  expect(drag.lifted.value).toBe('');
});

it('choosing blocks the card stays: a line from its middle to the finger, the card it comes from edged', () => {
  mockGestures.length = 0;
  const drops: Drop[] = [];
  const table = { measureInWindow: (f: (x: number, y: number, w: number, h: number) => void) => f(0, 100, 375, 560) } as never;
  const carry = { line: true, boxOf: (_id: string, r: { x: number; y: number }) => ({ x: r.x + 4, y: r.y + 300, width: 50, height: 70 }), draw: () => <Text>the card</Text>, whole: () => true };
  render(
    <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={(d) => drops.push(d)} carry={carry}>
      <Probe />
      <DraggableCard iid="blocker" width={60} draggable={false} aim><Text>blocker</Text></DraggableCard>
    </DragProvider>,
  );
  act(() => { drag.registerZone('battlefield', table); drag.measureZone('battlefield'); });
  const [blocker] = mockGestures.filter((g) => g.kind === 'Pan');
  dragTo(blocker, 200, 300, () => {
    expect(screen.getByTestId('aim-thread')).toBeTruthy();
    expect(screen.getByTestId('aim-from')).toHaveStyle({ width: 54, height: 74 });
    expect(screen.queryByText('the card')).toBeNull();
    expect(drag.carrying.value).toBe(false);
    expect(drag.lifted.value).toBe('');
  });
  expect(drops[0]).toMatchObject({ aim: true, x: 200, y: 300 });
  expect(drops[0].carried).toBeUndefined();
});

it('at the wrong step a drag is answered, and nothing is drawn, moved or dropped', () => {
  mockGestures.length = 0;
  const drops: Drop[] = [];
  const not = jest.fn(() => true);
  render(
    <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={(d) => drops.push(d)} carry={{ not, boxOf: () => null, draw: () => null, whole: () => true }}>
      <Probe />
      <DraggableCard iid="waiting" width={60} draggable={false} aim><Text>waiting</Text></DraggableCard>
    </DragProvider>,
  );
  const [waiting] = mockGestures.filter((g) => g.kind === 'Pan');
  dragTo(waiting, 200, 300, () => {
    expect(not).toHaveBeenCalledWith('waiting');
    expect(screen.queryByTestId('aim-thread')).toBeNull();
    expect(drag.draggingId.value).toBe('');
  });
  expect(drops).toEqual([]);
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
