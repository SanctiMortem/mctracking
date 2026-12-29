/**
 * "Show the board as a list" on. Asked who attacks, can the player send a creature at
 * somebody? Asked to divide combat damage, can they divide it any other way than the engine proposes? Every button on the
 * screen is tried. The same two things on the drawn table, to show that the test itself can do them.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); } }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { tw } from '@/components/table/words';
import type { RulesAction } from '@/rules/engine/live';
import { pressUntil, suspectPhone } from '../../../helpers/suspectPhone';
import { JudgeTable, type Spec } from '../../rules/judgeSimTable';

jest.setTimeout(180_000);
const NAMES = ['Beast A', 'Beast B', 'Beast C'];
const CARDS = Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
/** Not the way back to the drawn table, not the answers themselves, and no card of yours. */
const skip = (own: string[]) => new RegExp(`list-to-table|offer-list|Don't attack|^(row|card)-(${own.join('|')})$`);

async function phone(players: number, list: boolean) {
  mockStore.clear();
  if (list) mockStore.set('table_board_as_list', '1');
  const t = new JudgeTable(CARDS, Array.from({ length: players }, () => ({ battlefield: [...NAMES, 'Forest'], hand: ['Forest'] })));
  const p = suspectPhone(t);
  await p.settle();
  expect(!!screen.queryByTestId('board-list')).toBe(list);
  return p;
}
const picked = () => screen.queryAllByText('Attack with 1').length > 0;

/** Lift Beast A, then whatever sends it; the answer sent, and who is attacking after it. */
async function attack(players: number, list: boolean) {
  const p = await phone(players, list);
  p.askAttackers();
  expect(screen.getByTestId('pick-buttons')).toBeTruthy();
  const beast = p.t.field(0, 'Beast A');
  fireEvent.press(screen.getByTestId(`${list ? 'row' : 'card'}-${beast}`));
  const way = picked() ? { by: 'the tap itself', tried: [] } : pressUntil(picked, skip(p.t.t.players[0].zones.battlefield));
  expect({ sendsIt: way.by }).not.toEqual({ sendsIt: null });
  fireEvent.press(screen.getByText('Attack with 1'));
  expect(p.t.snap.overlay.combat?.attackers.map((a) => a.iid)).toEqual([beast]);
}

it.each([2, 3])('the drawn table, %i players: a creature is lifted, sent at somebody, and attacks', (n) => attack(n, false));

// (The list has no lane: it once counted as open there, and a tap only lifted the creature.)
it.each([2, 3])('the list, %i players: a creature is tapped, sent at somebody, and attacks', (n) => attack(n, true));

/** Ana blocks with two; you are asked to divide Beast A's 2 damage. */
async function asked(list: boolean) {
  const p = await phone(3, list);
  p.say(0, { kind: 'advance', seat: 0, attackers: [{ iid: p.t.field(0, 'Beast A'), defender: 1 }] } as RulesAction);
  p.until(() => p.t.snap.pending?.seat === 0 && p.t.question?.kind === 'divide', () => (p.t.snap.pending?.seat === 1 && p.t.question?.kind === 'choose_objects' ? [p.t.field(1, 'Beast A'), p.t.field(1, 'Beast B')] : p.t.question?.kind === 'choose_option' ? 0 : []));
  return p;
}

it('the drawn table: combat damage is divided another way than proposed', async () => {
  const p = await asked(false);
  // (One row per attacker.)
  const preset = [(p.t.question as { preset: number[] }).preset];
  // (What "Deal damage" would send is only written down, so that it can be asked after each tap.)
  p.line.cut = true;
  const deal = () => { p.sent.length = 0; fireEvent.press(screen.getAllByText('Deal damage').slice(-1)[0]); return JSON.stringify((p.sent.slice(-1)[0] as { answer?: unknown } | undefined)?.answer); };
  expect(deal()).toBe(JSON.stringify(preset));
  const other = () => { const d = deal(); return d !== undefined && d !== JSON.stringify(preset); };
  const way = pressUntil(other, /list-to-table|offer-list|Deal damage|Start over/);
  expect({ dividesOtherwise: way.by }).not.toEqual({ dividesOtherwise: null });
});

// (The question's sheet, as before the lane: a minus and a plus for each blocker.)
it('the list: combat damage is divided another way than proposed', async () => {
  const p = await asked(true);
  expect((p.t.question as { preset: number[] }).preset).toEqual([2, 0]);
  p.line.cut = true;
  fireEvent.press(screen.getByLabelText('Beast A (2/2) minus 1'));
  fireEvent.press(screen.getByLabelText('Beast B (2/2) plus 1'));
  fireEvent.press(screen.getByText('Deal combat damage'));
  expect((p.sent.slice(-1)[0] as { answer?: unknown }).answer).toEqual([1, 1]);
});

it('lifted in the lane, then the board made a list: nothing hangs, and a tap there sends it', async () => {
  // (With a screen reader on, the table itself offers the list.)
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  const p = await phone(3, false);
  p.askAttackers();
  const beast = p.t.field(0, 'Beast A');
  fireEvent.press(screen.getByTestId(`card-${beast}`));
  expect(screen.queryByText(tw('pick.tapWhom'))).toBeTruthy();
  fireEvent.press(screen.getByTestId('offer-list'));
  expect(screen.getByTestId('board-list')).toBeTruthy();
  expect(screen.queryByText(tw('pick.tapWhom'))).toBeNull();
  fireEvent.press(screen.getByTestId(`row-${beast}`));
  expect(picked()).toBe(true);
});
