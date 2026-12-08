/**
 * Turn and priority highlights, and watching another player's board: the turn player's mat and
 * strip card in the turn colour, whoever acts marked in violet (both when it's the same player),
 * a tap on an opponent's card looks at their board, the crosshair comes back.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (i: string) => void; onLongPress: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
const mockFit = jest.fn();
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: mockFit }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { layoutTable } from '@/components/table/tableLayout';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };

/** Gabo's turn; Ana holds an instant, so after Gabo passes she holds priority. */
function twoSeats() {
  const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
  return g;
}
const gameOf = (g: LiveTable): BoardGame => ({ state: g.t, log: [], canUndo: false, dispatch: () => true, undo: () => {} });

describe('turn and priority highlights', () => {
  it("the strip: Gabo's turn isn't Ana's; Ana is marked as the one to act", () => {
    const g = twoSeats();
    render(<OpponentStrip state={g.t} mySeat={0} connected={[0, 1]} onWatch={() => {}} />);
    expect(screen.getByLabelText(/^Ana, .*to act\. Show their board$/)).toBeTruthy();
    expect(screen.queryByLabelText(/their turn/)).toBeNull();
    expect(screen.getByText('to act')).toBeTruthy();
  });

  it("the mats: Gabo's in the turn colour, Ana's marked to act; both on one mat when it's the same player", () => {
    const g = twoSeats();
    render(<TableBoard game={gameOf(g)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />);
    expect(screen.getByLabelText("Gabo's board, their turn")).toBeTruthy();
    expect(screen.getByLabelText("Ana's board, to act")).toBeTruthy();
    const h = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    render(<TableBoard game={gameOf(h)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />);
    expect(screen.getByLabelText("Gabo's board, their turn, to act")).toBeTruthy();
  });

  it("a tap on Ana's card looks at her board; the crosshair comes back to yours", () => {
    const g = twoSeats();
    render(
      <TableBoard game={gameOf(g)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []}
        header={(api) => <OpponentStrip state={g.t} mySeat={0} connected={[0, 1]} onWatch={api.watch} />} />,
    );
    // The camera frames the cards on that battlefield (or the middle of an empty mat), inside that player's mat.
    const mats = layoutTable([0, 1], 0).mats;
    const inside = (seat: number) => {
      const m = mats.find((x) => x.seat === seat)!;
      const box = mockFit.mock.calls[mockFit.mock.calls.length - 1][0] as { x: number; y: number; width: number; height: number };
      return box.y >= m.y && box.y + box.height <= m.y + m.height && box.width < m.width;
    };
    mockFit.mockClear();
    fireEvent.press(screen.getByLabelText(/^Ana, .*Show their board$/));
    expect(inside(1)).toBe(true);
    fireEvent.press(screen.getByLabelText('Back to your board'));
    expect(inside(0)).toBe(true);
    void Pressable; void Text;
  });
});
