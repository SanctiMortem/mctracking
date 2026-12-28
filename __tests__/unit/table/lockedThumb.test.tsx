/**
 * A real thumb on a card of yours (Gabo, 2026-12-28: "if you hit a card it still grabs the card … wherever you touch you
 * pick something"): with the board locked it moves the view, however the touch begins; open, the card is moved as ever.
 * The real card layer and the real camera, driven as a phone does (helpers/thumb.ts).
 */
jest.mock('react-native-gesture-handler', () => require('../../helpers/thumb').gestureMock());
jest.mock('react-native-reanimated', () => require('../../helpers/thumb').reanimatedMock());
jest.mock('@/components/table/BoardCard', () => ({ BoardCard: () => null, CARD_RATIO: 1.4 }));
jest.mock('@/components/table/outside', () => ({ useMark: () => () => {} }));
jest.mock('@/components/table/touchWatch', () => ({ noteCardTouch: () => {} }));

import { render } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { DraggableCard, DragProvider, type Drop } from '@/components/table/DragLayer';
import { useDraggedCard } from '@/components/table/dragged';
import { BoardHeld } from '@/components/table/padlock';
import { type Camera, TableViewport, useCamera } from '@/components/table/TableCamera';
import { forget, gestures, onUiThread, type Step, thumb } from '../../helpers/thumb';

const WORLD = { width: 1000, height: 1000 };
const lock = { value: true } as SharedValue<boolean>;
let camera: Camera, lifted: (string | null)[] = [];
const drops: Drop[] = [], tapped = jest.fn(), hold = jest.fn();
/** Who opens the piles to drop a card on: whatever is being dragged (dragged.ts). */
function Zones() { lifted.push(useDraggedCard()); return null; }
function Table({ mine = true, aim = false }: { mine?: boolean; aim?: boolean }) {
  camera = useCamera(WORLD);
  return (
    <BoardHeld.Provider value={lock}>
      <DragProvider lookup={() => ({ def: undefined, card: undefined })} onDrop={(d) => drops.push(d)}>
        <Zones />
        <TableViewport camera={camera} world={WORLD} home={{ x: 0, y: 0, width: 1000, height: 1000 }}>
          <DraggableCard iid="bear" width={60} lockable draggable={mine} aim={aim} onTap={tapped} onLongPress={hold}><Text>bear</Text></DraggableCard>
        </TableViewport>
      </DragProvider>
    </BoardHeld.Provider>
  );
}
function touch(steps: Step[], o: { locked: boolean; mine?: boolean; aim?: boolean }) {
  forget(); lifted = []; drops.length = 0; tapped.mockClear(); hold.mockClear();
  lock.value = o.locked;
  render(<Table mine={o.mine} aim={o.aim} />);
  Object.assign(camera.vw, { value: 400 }); Object.assign(camera.vh, { value: 400 }); camera.scale.value = 1; camera.tx.value = 0; camera.ty.value = 0;
  // (The card's own three first: pan, hold and tap are made in the card.)
  thumb(gestures, steps);
  return { moved: Math.round(Math.hypot(camera.tx.value, camera.ty.value)), lifted: lifted.some(Boolean), dropped: drops.length, tap: tapped.mock.calls.length, hold: hold.mock.calls.length };
}
/** From (100, 100) down the screen, `by` points in steps of `each` ms. */
const go = (rest: number, each: number, by = 120, n = 20): Step[] => [{ ms: 0, x: 100, y: 100 }, { ms: rest, x: 100, y: 100 }, ...Array.from({ length: n }, (_, i) => ({ ms: each, x: 100, y: 100 - ((i + 1) * by) / n }))];
const THUMBS: [string, Step[]][] = [['fast', go(0, 5)], ['slow', go(0, 60)], ['after a rest of 350 ms', go(350, 16)], ['after a long rest', go(900, 16)], ['a rest that trembles', [{ ms: 0, x: 100, y: 100 }, { ms: 200, x: 103, y: 98 }, { ms: 200, x: 101, y: 95 }, ...go(0, 16).slice(2)]]];

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it('every gesture here runs on the UI thread: from JS a phone hears no `fail`', () => {
  forget();
  render(<Table />);
  expect(gestures.map((g) => [g.kind, onUiThread(g)])).toEqual(gestures.map((g) => [g.kind, true]));
});

describe('the board locked: a drag that begins on a card of yours', () => {
  it.each(THUMBS)('%s: the view moves; nothing is picked up, tapped or dropped', (_what, steps) => {
    const r = touch(steps, { locked: true });
    expect(r).toMatchObject({ lifted: false, dropped: 0, tap: 0, hold: 0 });
    expect(r.moved).toBeGreaterThan(85);
  });
  it.each(THUMBS)('%s: the same from a card that cannot be moved at all (theirs)', (_what, steps) => {
    const r = touch(steps, { locked: true, mine: false });
    expect(r).toMatchObject({ lifted: false, dropped: 0, tap: 0, hold: 0 });
    expect(r.moved).toBeGreaterThan(85);
  });
  it('a tap selects, one that slips a little too; a still hold does what it did, as the finger lifts', () => {
    const still = (ms: number, slip = 0): Step[] => [{ ms: 0, x: 100, y: 100 }, { ms, x: 100, y: 100 + slip }];
    expect(touch(still(90), { locked: true })).toEqual({ moved: 0, lifted: false, dropped: 0, tap: 1, hold: 0 });
    expect(touch(still(500), { locked: true })).toEqual({ moved: 0, lifted: false, dropped: 0, tap: 0, hold: 1 });
    expect(touch(still(500, 6), { locked: true })).toMatchObject({ moved: 0, hold: 1 });
  });
});

describe('the board open: as it was', () => {
  it.each(THUMBS.slice(0, 1))('%s: the card is lifted and dropped, the view stays', (_what, steps) => {
    expect(touch(steps, { locked: false })).toEqual({ moved: 0, lifted: true, dropped: 1, tap: 0, hold: 0 });
  });
  it('a rest of 350 ms is its hold, at once; the move that follows does nothing (as before the lock)', () => {
    expect(touch(go(350, 16), { locked: false })).toEqual({ moved: 0, lifted: false, dropped: 0, tap: 0, hold: 1 });
  });
  it('a line drawn from a creature in a combat is still a line, locked or not', () => {
    for (const locked of [true, false]) expect(touch(go(0, 5), { locked, mine: false, aim: true })).toMatchObject({ moved: 0, dropped: 1 });
  });
});
