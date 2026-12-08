jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * "Modify creatures" (the More menu), the phone's path: counters on all your creatures at once go through
 * the engine as counter events, so All Will Be One triggers once per creature; +X/+Y until end of turn
 * ends in the cleanup; a keyword that "stays" (like an Aura, not a counter) is still there next turn.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ModifySheet } from '@/components/table/RulesPanel';
import { charsFor } from '@/rules/engine/characteristics';
import { def, game } from './countedManaTable';

const AWBO = def('All Will Be One', 'Enchantment', 'Whenever you put one or more counters on a permanent or player, All Will Be One deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.', null, '{3}{R}{R}');

type T = Awaited<ReturnType<typeof game>>;
const sheet = (t: T) => render(<ModifySheet state={t.g().state} rules={t.r()} visible onClose={() => {}} dispatch={(e) => t.g().dispatch(e)} />);
const chars = (t: T) => charsFor({ table: t.g().state, overlay: t.r().snap.overlay }, t.catalog.behaviourOf);

it('2 +1/+1 counters on each of my 3 creatures: three All Will Be One triggers of 2', async () => {
  const t = await game([AWBO]);
  const [, a, b, c] = t.onto('All Will Be One', 'Grizzly Bears', 'Grizzly Bears', 'Elvish Mystic');
  t.nextTurn();
  sheet(t);
  fireEvent.press(screen.getByText('+'));
  fireEvent.press(screen.getByText('Put 2 +1/+1 counters · 3 creatures'));
  for (const x of [a, b, c]) expect(t.g().state.cards[x].counters['+1/+1']).toBe(2);
  const trig = t.r().snap.stack.items.filter((i) => i.source.name === 'All Will Be One');
  expect(trig).toHaveLength(3);
  expect(trig.map((i) => i.context?.amount)).toEqual([2, 2, 2]);
});

it('+2/+2 until end of turn ends at cleanup; flying that stays is there next turn; neither is a counter', async () => {
  const t = await game();
  const [bear] = t.onto('Grizzly Bears');
  t.nextTurn();
  const s1 = sheet(t);
  fireEvent.press(screen.getByText('+X/+Y'));
  fireEvent.press(screen.getAllByText('+')[0]);
  fireEvent.press(screen.getAllByText('+')[1]);
  fireEvent.press(screen.getByText('+2/+2 · 1 creature'));
  expect(chars(t)(bear)).toMatchObject({ power: 4, toughness: 4 });
  expect(t.g().state.cards[bear].counters['+1/+1']).toBeUndefined();
  s1.unmount();
  sheet(t);
  fireEvent.press(screen.getByText('Keyword'));
  fireEvent.press(screen.getByText('flying'));
  fireEvent.press(screen.getByText('Stays (like an Aura)'));
  fireEvent.press(screen.getByText('flying · 1 creature'));
  expect(chars(t)(bear)?.keywords).toContain('flying');
  const turn = t.g().state.turn;
  act(() => { t.g().dispatch({ type: 'next_turn', seat: 0 }); });
  // Cleanup asks for the discard to hand size first (514.1).
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[]; min: number } | undefined;
  if (q?.kind === 'choose_objects') act(() => { t.r().act({ kind: 'answer', seat: 0, answer: q.among.slice(0, q.min) }); });
  expect(t.g().state.turn).toBe(turn + 1);
  expect(chars(t)(bear)).toMatchObject({ power: 2, toughness: 2 });
  expect(chars(t)(bear)?.keywords).toContain('flying');
});
