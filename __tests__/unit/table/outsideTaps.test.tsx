/**
 * Tap outside closes (or folds) what floats on the table, with no layer over the board to do it: nothing that could
 * stay mounted unseen and eat every touch (outside.ts).
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Outside, OutsideTaps, useMark, useOutside, useOutsideTaps } from '@/components/table/outside';

describe('OutsideTaps', () => {
  let t = 0;
  const make = () => { const close = jest.fn(); const taps = new OutsideTaps(() => t); return { taps, close }; };
  const tap = (taps: OutsideTaps, marks: ('inside' | 'card' | 'table')[] = [], to = [0, 0], ms = 50, fingers = 1) => {
    marks.forEach((m) => taps.mark(m));
    taps.start(0, 0, fingers);
    t += ms;
    taps.end(to[0], to[1]);
  };

  it('a tap outside closes; one inside, a drag, a long press and a pinch do not', () => {
    const { taps, close } = make();
    taps.add('a', { close });
    tap(taps, ['inside']);
    tap(taps, [], [40, 0]);
    tap(taps, [], [0, 0], 900);
    tap(taps, [], [0, 0], 50, 2);
    expect(close).not.toHaveBeenCalled();
    tap(taps);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a touch the gesture layer took: a tap on a card counts, a drag starting does not', () => {
    const { taps, close } = make();
    taps.add('a', { close });
    taps.start(0, 0); taps.end(10, 0, true);
    expect(close).not.toHaveBeenCalled();
    taps.start(0, 0); taps.end(1, 1, true);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('the card panel stays for a tap on a card; the hand only closes from the table', () => {
    const { taps, close } = make();
    taps.add('hand', { close, keepOnCard: true, tableOnly: true });
    tap(taps, ['table', 'card']);
    tap(taps);
    expect(close).not.toHaveBeenCalled();
    tap(taps, ['table']);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('taken off again, nothing is left to answer a tap', () => {
    const { taps, close } = make();
    const off = taps.add('a', { close });
    off();
    expect(taps.size).toBe(0);
    tap(taps);
    expect(close).not.toHaveBeenCalled();
  });
});

function Pop({ onButton }: { onButton: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useOutside('pop', open, () => setOpen(false));
  return (
    <>
      <Pressable onPress={() => setOpen(true)}><Text>Open</Text></Pressable>
      <Pressable onPress={onButton}><Text>Button</Text></Pressable>
      {open ? <View testID="pop" {...box}><Text>In it</Text></View> : null}
    </>
  );
}
let live: OutsideTaps;
function Board({ onButton }: { onButton: () => void }) {
  const o = useOutsideTaps();
  live = o.taps;
  return <Outside.Provider value={o.taps}><View testID="root" onTouchStart={o.onTouchStart} onTouchEnd={o.onTouchEnd} onTouchCancel={o.onTouchCancel}><Pop onButton={onButton} /><Marked /></View></Outside.Provider>;
}
function Marked() { const m = useMark('card'); return <View testID="card" onTouchStart={m} />; }
const at = { nativeEvent: { pageX: 5, pageY: 5, touches: [1] } };

it('closed, it leaves no view and no listener behind, and the buttons under it answer', () => {
  const onButton = jest.fn();
  render(<Board onButton={onButton} />);
  const views = JSON.stringify(screen.toJSON());
  for (let i = 0; i < 3; i++) {
    fireEvent.press(screen.getByText('Open'));
    expect(live.size).toBe(1);
    // A tap inside keeps it.
    fireEvent(screen.getByTestId('pop'), 'touchStart', at);
    act(() => { screen.getByTestId('root').props.onTouchStart(at); screen.getByTestId('root').props.onTouchEnd(at); });
    expect(screen.getByTestId('pop')).toBeTruthy();
    act(() => { screen.getByTestId('root').props.onTouchStart(at); screen.getByTestId('root').props.onTouchEnd(at); });
    expect(screen.queryByTestId('pop')).toBeNull();
    expect(live.size).toBe(0);
    expect(JSON.stringify(screen.toJSON())).toBe(views);
  }
  fireEvent.press(screen.getByText('Button'));
  expect(onButton).toHaveBeenCalledTimes(1);
});
