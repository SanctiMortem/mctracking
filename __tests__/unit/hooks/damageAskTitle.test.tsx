/**
 * The dividing bar's title (the real pictures of 2026-12-28: two attackers' names were cut at 375 wide, "Colossal
 * Dreadmaw: 6 to divide · Centaur…"): one attacker is named; several are counted, with the damage they share.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { render, screen } from '@testing-library/react-native';

import { DamageAskBar } from '@/components/table/DamageAskBar';
import type { DamageAsk } from '@/components/table/useDamageAsk';
import i18n from '@/services/i18n';

const row = (name: string, total: number, amounts: number[]) => ({ row: { iid: name, name, total, parts: amounts.map((_, k) => ({ id: `p${k}`, label: `B${k}` })), preset: amounts, trample: false }, amounts, problem: null });
const ask = (...rows: ReturnType<typeof row>[]) => ({ ask: null, active: true, rows, ok: true, sent: false, tap: () => {}, reset: () => {}, confirm: () => {}, openList: () => {} } as unknown as DamageAsk);
afterEach(async () => { await i18n.changeLanguage('en'); });

it('one attacker is named; several are counted with their damage, in one short line', async () => {
  const v = render(<DamageAskBar dmg={ask(row('Colossal Dreadmaw', 6, [4, 2]))} />);
  expect(screen.getByTestId('damage-title')).toHaveTextContent('Colossal Dreadmaw: 6 to divide');
  v.rerender(<DamageAskBar dmg={ask(row('Colossal Dreadmaw', 6, [4, 2]), row('Centaur Courser', 3, [2, 1]))} />);
  expect(screen.getByTestId('damage-title')).toHaveTextContent('2 attackers: 9 damage to divide');
  expect(screen.getByTestId('damage-title').props.numberOfLines).toBe(1);
  await i18n.changeLanguage('es');
  v.rerender(<DamageAskBar dmg={ask(row('Colossal Dreadmaw', 6, [4, 2]), row('Centaur Courser', 3, [2, 1]), row('Bear', 2, [1, 1]))} />);
  expect(screen.getByTestId('damage-title')).toHaveTextContent('3 atacantes: 11 de daño por repartir');
});
