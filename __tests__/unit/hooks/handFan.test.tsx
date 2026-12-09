/**
 * The open hand (HandFan) after Gabo's "too much empty space": no header row; the count and the
 * close button share the row under the cards, with the hint or with the lifted card's buttons.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-gesture-handler', () => ({ ScrollView: require('react-native').ScrollView }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { HandFan } from '@/components/table/HandFan';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };

describe('the open hand', () => {
  const g = new LiveTable(CARDS, [['Heal']]);
  const heal = g.hand('Heal');
  const props = () => ({ state: g.t, seat: 0, picks: null, locked: false, onSelect: jest.fn(), onPick: jest.fn(), onPlay: jest.fn(), onDiscard: jest.fn(), onMore: jest.fn(), onClose: jest.fn() });

  it('nothing lifted: the hint and the count with the close button share one row', () => {
    const p = props();
    render(<HandFan {...p} selected={null} />);
    expect(screen.getByText(/Tap a card to lift it/)).toBeTruthy();
    expect(screen.queryByText(/^Hand · /)).toBeNull();
    expect(screen.getByText('1')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Make the hand small again'));
    expect(p.onClose).toHaveBeenCalled();
    fireEvent.press(screen.getByTestId(`card-${heal}`));
    expect(p.onSelect).toHaveBeenCalledWith(heal);
  });

  it("a lifted card: its buttons, and the close button still beside them", () => {
    const p = props();
    render(<HandFan {...p} selected={heal} />);
    fireEvent.press(screen.getByText('Play'));
    expect(p.onPlay).toHaveBeenCalledWith(heal);
    fireEvent.press(screen.getByText('Discard'));
    expect(p.onDiscard).toHaveBeenCalledWith(heal);
    expect(screen.queryByText(/Tap a card to lift it/)).toBeNull();
    fireEvent.press(screen.getByLabelText('Make the hand small again'));
    expect(p.onClose).toHaveBeenCalled();
  });
});
