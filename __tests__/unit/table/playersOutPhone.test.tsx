jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (i: string) => void; onLongPress?: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress?.(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/** P16, P6: at a shared table, a player who goes out and the end of the game are said on the board; their chip has cards and poison. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import i18n from '@/constants/i18n';
import type { TableState } from '@/game';
import { game } from '../hooks/countedManaTable';
import { LiveTable } from '../rules/liveTable';

afterEach(async () => { await i18n.changeLanguage('en'); });

const out = (t: TableState, seats: Record<number, string>) => ({ ...t, players: t.players.map((p) => (seats[p.seat] ? { ...p, lost: seats[p.seat] } : p)) }) as unknown as TableState;

it('says who is out and why, then that you won, with the way to end it', async () => {
  const t = await game();
  const g = new LiveTable({ Forest: ['Basic Land — Forest', ''] }, [[], [], []]).act({ kind: 'start' });
  const base = { ...g.t, rules: undefined, players: g.t.players.map((p) => ({ ...p, kept: true, poison: p.seat === 2 ? 4 : 0 })) } as unknown as TableState;
  const onEnd = jest.fn();
  const board = (state: TableState) => <TableBoard game={{ ...t.g(), restart: undefined, state } as never} deck={t.deck} onExit={() => {}} onEnd={onEnd} searchTokens={async () => []} rules={null} />;
  const names = base.players.map((p) => p.name);
  const h = render(board(out(base, { 1: 'poison' })));
  expect(screen.getByText(`${names[1]} is out: ten poison counters`)).toBeTruthy();
  // Your turn: the line round your side (TurnSignal.tsx), until the game is over.
  expect(screen.getByTestId('turn-mine')).toBeTruthy();
  expect(screen.getAllByText(/^\d+ cards · 4 poison$/).length).toBeGreaterThan(0);
  await i18n.changeLanguage('es');
  h.rerender(board(out({ ...base, seq: base.seq + 1 }, { 1: 'poison' })));
  fireEvent.press(screen.getByText('OK'));
  expect(screen.queryByText(/queda fuera|is out/)).toBeNull();
  h.rerender(board(out({ ...base, seq: base.seq + 2 }, { 1: 'poison', 2: 'life' })));
  expect(screen.getByText(/^¡Ganaste!/)).toBeTruthy();
  expect(screen.queryByTestId('turn-mine')).toBeNull();
  fireEvent.press(screen.getByText('Terminar la partida…'));
  expect(onEnd).toHaveBeenCalled();
});
