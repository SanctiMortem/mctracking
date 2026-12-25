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
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: mockFit }),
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
import { turnLabelWords } from '@/components/table/TurnLabel';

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
    expect(screen.getByLabelText('Your board, your turn')).toBeTruthy();
    expect(screen.getByLabelText("Ana's board, to act")).toBeTruthy();
    const h = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    render(<TableBoard game={gameOf(h)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />);
    expect(screen.getByLabelText('Your board, your turn, you act now')).toBeTruthy();
  });

  it("the table says it in words, top right (Gabo's pick over the glow): 'Your turn' and 'Ana to act'; then 'Your priority'", () => {
    const g = twoSeats();
    render(<TableBoard game={gameOf(g)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />);
    // One line with the turn and step (UX-02: three pills covered the opponent's cards), and who the table waits on.
    // (Gabo passed in main 1 with nothing to do, so the turn moved on to combat.)
    expect(screen.getByText('Your turn 1 · Beginning of combat')).toBeTruthy();
    expect(screen.getByText('Ana to act')).toBeTruthy();
    expect(screen.getByLabelText(/^Your turn, Ana to act, Turn 1 · Beginning of combat( ·|$)/)).toBeTruthy();
    expect(turnLabelWords(new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' }).t)).toEqual({ turn: 'Your turn', acting: 'Your priority', step: 'Turn 1 · Main 1 · next: Beginning of combat' });
    // Ana's turn, seen from Gabo's phone.
    const h = new LiveTable(CARDS, [[], ['Heal']]);
    h.t = { ...h.t, activeSeat: 1 };
    expect(turnLabelWords(h.t).turn).toBe("Ana's turn");
    // Solo: only the turn and step.
    expect(turnLabelWords(new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' }).t)).toEqual({ turn: null, acting: null, step: 'Turn 1 · Main 1 · next: Beginning of combat' });
    // Ana's hand raised shows with the step.
    const k = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' }).act({ kind: 'hold', seat: 1 });
    expect(turnLabelWords(k.t).step).toBe('Turn 1 · Main 1 · next: Beginning of combat · ✋ Ana');
  });

  it("the players row: a sharp violet border on the chip of the player the table waits on", () => {
    const g = twoSeats();
    render(<TableBoard game={gameOf(g)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} seats={{ mySeat: 0, connected: [0, 1] }} />);
    const chip = screen.getByLabelText(/^Ana, .*to act\. Show their board$/);
    const flat = (st: unknown): Record<string, unknown> => (Array.isArray(st) ? Object.assign({}, ...st.filter(Boolean).map(flat)) : (st as Record<string, unknown>) ?? {});
    const style = flat(typeof chip.props.style === 'function' ? chip.props.style({ pressed: false }) : chip.props.style);
    expect(style.borderWidth).toBe(2);
    expect(style.borderColor).toBe('#b388ff');
  });

  it("a tap on Ana's chip in the players row opens her zones beside her board; a second tap opens her details; the crosshair puts both boards back whole", () => {
    const g = twoSeats();
    render(<TableBoard game={gameOf(g)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} seats={{ mySeat: 0, connected: [0, 1] }} />);
    // Both boards are on the screen already (the split table), each framed inside its own mat.
    const m = layoutTable([0, 1], 0).mats[1];
    expect(screen.getByTestId('mat-0')).toBeTruthy();
    expect(screen.getByTestId('mat-1')).toBeTruthy();
    const rail = () => screen.queryByTestId('zone-rail-1');
    const chip = () => screen.getByLabelText(/^Ana, 40 life, 1 cards in hand, to act\. Show their board$/);
    mockFit.mockClear();
    fireEvent.press(chip());
    expect(rail()).toBeTruthy();
    // Her board makes room for the zones down its left edge.
    const [box, , , stays] = mockFit.mock.calls[mockFit.mock.calls.length - 1] as [{ x: number; width: number }, boolean, unknown, boolean];
    expect(box.x).toBeGreaterThanOrEqual(m.x);
    expect(box.width).toBeLessThan(m.width);
    expect(stays).toBe(true);
    // Again: her details (the counts the wide strip used to show, and the commander damage steppers).
    fireEvent.press(chip());
    expect(screen.getByText('Look at their board')).toBeTruthy();
    expect(screen.getByText('Commander damage dealt to Ana')).toBeTruthy();
    expect(screen.getByLabelText("Ana's graveyard")).toBeTruthy();
    fireEvent.press(screen.getByText('Look at their board'));
    expect(screen.queryByText('Commander damage dealt to Ana')).toBeNull();
    // The crosshair: both boards whole, her zones closed, and her chip opens them again on the next tap.
    mockFit.mockClear();
    fireEvent.press(screen.getByLabelText('Show both boards whole'));
    expect(mockFit.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(rail()).toBeNull();
    fireEvent.press(chip());
    expect(rail()).toBeTruthy();
    expect(screen.queryByText('Commander damage dealt to Ana')).toBeNull();
    void Pressable; void Text; void OpponentStrip;
  });
});
