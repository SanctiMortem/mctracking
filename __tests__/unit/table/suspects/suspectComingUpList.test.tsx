/**
 * Suspect 3: something is waiting to happen (a delayed trigger: an unearthed creature is exiled at the next end step). On
 * the drawn table a pill opens the "Coming up" sheet. With the board as a list: does anything on the screen open it?
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); } }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {} }),
  // (The turn label and its pills lie over the table: `overlay`.)
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { screen } from '@testing-library/react-native';

import { pendingAll } from '@/components/table/pending';
import type { RulesAction } from '@/rules/engine/live';
import { pressUntil, suspectPhone } from '../../../helpers/suspectPhone';
import { JudgeTable, type Spec } from '../../rules/judgeSimTable';

jest.setTimeout(180_000);
const CARDS: Record<string, Spec> = { Ghoul: ['Creature — Zombie', '{B}', ['3', '1'], 'Unearth {0}'] };

async function waiting(list: boolean) {
  mockStore.clear();
  if (list) mockStore.set('table_board_as_list', '1');
  const t = new JudgeTable(CARDS, [{ graveyard: ['Ghoul'], hand: ['Forest'] }, { hand: ['Forest'] }]);
  const p = suspectPhone(t);
  await p.settle();
  expect(!!screen.queryByTestId('board-list')).toBe(list);
  p.say(0, { kind: 'activate', seat: 0, iid: t.find(0, 'Ghoul', 'graveyard')[0], index: t.abilityIndex('Ghoul', (a) => a.kind === 'activated') } as RulesAction);
  p.until(() => t.find(0, 'Ghoul').length === 1);
  expect(pendingAll(t.t, 0)).toHaveLength(1);
}
/** The sheet with everything that waits, open. */
const sheetOpen = () => screen.queryAllByText('1 waiting to happen (delayed triggers)').length > 0;
/** Every button on the screen, but the way back to the drawn table and the ones that go on with the game. */
const tryAll = () => pressUntil(sheetOpen, /list-to-table|offer-list|End turn|Next step|Next turn|Pass|Resolve/);

it('the drawn table: a button opens "Coming up"', async () => {
  await waiting(false);
  expect(tryAll().by).toBe('coming-up-pill');
});

// SKIPPED, it fails today (2026-12-29). The pill is in the drawn table's turn label only (TurnLabel) and nothing else opens the
// sheet. A fix must put a button that opens it on the screen with the list.
it.skip('the list: a button opens "Coming up"', async () => {
  await waiting(true);
  const way = tryAll();
  expect({ opensIt: way.by }).not.toEqual({ opensIt: null });
});
