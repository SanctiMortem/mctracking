/**
 * The open hand (HandFan) after Gabo's "the panel covers well over half the screen": it floats over
 * the bottom of the table with no panel and no buttons (they are in the bar), cards a readable size
 * that keeps the fan well under half the screen.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('@/components/table/HandTrack', () => ({
  useHandScroll: () => ({ scroll: {}, scrollTo: () => {} }),
  HandTrack: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { CARD_RATIO } from '@/components/table/BoardCard';
import { fanCardWidth, HandFan } from '@/components/table/HandFan';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };

describe('the open hand', () => {
  const g = new LiveTable(CARDS, [['Heal']]);
  const heal = g.hand('Heal');

  it('a tap lifts a card (and again puts it back); no buttons of its own', () => {
    const onSelect = jest.fn();
    const { rerender } = render(<HandFan state={g.t} seat={0} selected={null} picks={null} locked={false} onSelect={onSelect} onPick={jest.fn()} onMore={jest.fn()} />);
    fireEvent.press(screen.getByTestId(`card-${heal}`));
    expect(onSelect).toHaveBeenCalledWith(heal);
    rerender(<HandFan state={g.t} seat={0} selected={heal} picks={null} locked={false} onSelect={onSelect} onPick={jest.fn()} onMore={jest.fn()} />);
    fireEvent.press(screen.getByTestId(`card-${heal}`));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText('Discard')).toBeNull();
    expect(screen.queryByText('Cast')).toBeNull();
  });

  it('the fan stays well under half the screen, upright and sideways', () => {
    for (const [w, h, wide] of [[390, 844, false], [430, 932, false], [844, 390, true], [1180, 820, true]] as const) {
      const cardH = fanCardWidth(wide ? w - 280 : w, h, wide) * CARD_RATIO;
      expect(cardH + 26).toBeLessThan(h * (wide ? 0.45 : 0.33));
    }
    // Still readable on a phone held upright.
    expect(fanCardWidth(390, 844, false)).toBeGreaterThanOrEqual(110);
  });

  it('cards allowed from elsewhere sit in their own group after the hand, tagged, lifted like a hand card; none while choosing for the mulligan', () => {
    const t = new LiveTable(CARDS, [['Heal'], ['Heal']]);
    const mine = t.hand('Heal');
    const theirs = t.hand('Heal', 1);
    const onSelect = jest.fn();
    const others = [{ iid: theirs, tag: 'Ana · this turn' }];
    const { rerender } = render(<HandFan state={t.t} seat={0} selected={null} picks={null} locked={false} onSelect={onSelect} onPick={jest.fn()} onMore={jest.fn()} others={others} />);
    expect(screen.getByTestId(`card-${mine}`)).toBeTruthy();
    expect(screen.getByTestId(`hand-elsewhere-${theirs}`)).toBeTruthy();
    expect(screen.getByText('Ana · this turn')).toBeTruthy();
    expect(screen.queryByTestId(`hand-elsewhere-${mine}`)).toBeNull();
    fireEvent.press(screen.getByTestId(`card-${theirs}`));
    expect(onSelect).toHaveBeenCalledWith(theirs);
    rerender(<HandFan state={t.t} seat={0} selected={null} picks={[]} locked onSelect={onSelect} onPick={jest.fn()} onMore={jest.fn()} others={others} />);
    expect(screen.queryByTestId(`card-${theirs}`)).toBeNull();
  });
});
