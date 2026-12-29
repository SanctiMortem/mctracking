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

/**
 * The table's safety net on the real board (Gabo, 2026-12-24: a dead screen with no word of why): something counts
 * as open, but a finger still reaches the board, so it is not on screen. The pill says so and brings it back; when
 * that doesn't help, it lets it go.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { SHEET_IN_MS } from '@/components/table/touchWatch';
import { game } from '../hooks/countedManaTable';

it('a sheet that never appeared: touch the board, "Something is waiting", Show it; a second time it is let go', async () => {
  const t = await game();
  t.onto('Forest');
  render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  const touch = () => fireEvent(screen.getByTestId('board'), 'touchStart', { nativeEvent: { touches: [{}] } });
  touch();
  wait(2000);
  expect(screen.queryByTestId('something-waiting')).toBeNull(); // nothing open: an ordinary touch
  fireEvent.press(screen.getByLabelText('More'));
  wait(SHEET_IN_MS + 100);
  expect(screen.queryByTestId('something-waiting')).toBeNull(); // open and untouched behind: fine
  touch();
  fireEvent.press(screen.getByTestId('something-waiting'));
  wait(1000); // it closes and comes back
  wait(SHEET_IN_MS + 100);
  touch();
  fireEvent.press(screen.getByTestId('something-waiting'));
  wait(2000);
  touch();
  wait(2000);
  expect(screen.queryByTestId('something-waiting')).toBeNull();
  jest.useRealTimers();
});

it('a sheet of the engine left open as the engine goes off draws nothing: it is let go, not left counting as open', async () => {
  const t = await game();
  t.onto('Forest');
  const board = (on: boolean) => <TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={on ? t.r() : null} />;
  const { rerender } = render(board(true));
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  fireEvent.press(screen.getByLabelText('More'));
  wait(1000);
  fireEvent.press(screen.getByText('Stack and history'));
  wait(1000);
  rerender(board(false));
  wait(SHEET_IN_MS + 100);
  fireEvent(screen.getByTestId('board'), 'touchStart', { nativeEvent: { touches: [{}] } });
  wait(1000);
  expect(screen.queryByTestId('something-waiting')).toBeNull();
  jest.useRealTimers();
});
