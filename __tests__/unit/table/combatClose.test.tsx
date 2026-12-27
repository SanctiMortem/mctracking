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
 * The combat's big card (Gabo, 2026-12-26): it can be closed to see the board, when you are knocked out and at the end of the
 * game. Closed while watching it stays closed, the line under the board opens it; the end of the game shows its own once more.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import type { TableState } from '@/game';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Ogre: ['Creature — Ogre', '', ['4', '4']] };

it('closes, stays closed for the players still playing, and comes back once as the game ends', async () => {
  jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 2, fontScale: 1 });
  const g = new LiveTable(CARDS, [[], ['Ogre'], [], []]).put(1, 'Ogre').act({ kind: 'start' });
  const [ogre] = g.field('Ogre', 1);
  let seq = g.t.seq;
  /** The Ogre hit `defender`; these are out. */
  const after = (defender: number, lost: number[]) => ({
    ...g.t, seq: ++seq, activeSeat: 1, step: 'main2', players: g.t.players.map((p) => ({ ...p, kept: true, lost: lost.includes(p.seat) ? 'life' : null })),
    rules: { ...g.snap, pending: undefined, overlay: { ...g.snap.overlay, combat: undefined, lastCombat: { attackingSeat: 1, attackers: [{ iid: ogre, defender, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 1, dealt: [{ source: ogre, sourceName: 'Ogre', to: { seat: defender }, amount: 4 }] } } },
  }) as unknown as TableState;
  const catalog = { behaviourOf: g.behaviourOf, index: { listeners: [], statics: [] }, understood: 0, distinct: 0 } as never;
  const play = (state: TableState) => ({ state, log: [], canUndo: false, dispatch: () => true, undo: () => {}, rules: () => true }) as unknown as BoardGame;
  const hook = renderHook(({ s }: { s: TableState }) => useRulesEngine(play(s), catalog), { initialProps: { s: after(0, [0]) } });
  const board = () => <TableBoard game={hook.result.current.game} rules={hook.result.current.rules} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />;
  const v = render(board());
  const show = (s: TableState) => { hook.rerender({ s }); v.rerender(board()); };
  await act(async () => {});

  fireEvent.press(screen.getByTestId('combat-close'));
  expect(screen.queryByTestId('combat-over')).toBeNull();
  expect(screen.queryByTestId('combat-panel')).toBeNull();
  // The others fight on: the board stays in sight.
  show(after(2, [0]));
  expect(screen.queryByTestId('combat-over')).toBeNull();
  // The end of the game: its last combat, and that closes too.
  show(after(2, [0, 2, 3]));
  fireEvent.press(screen.getByLabelText('Close the combat and see the board'));
  expect(screen.queryByTestId('combat-over')).toBeNull();
  // Undone back into the game, and out again: a new end, a new card.
  show(after(0, []));
  expect(screen.queryByTestId('combat-over')).toBeNull();
  show(after(0, [0]));
  expect(screen.getByTestId('combat-over')).toBeTruthy();
});
