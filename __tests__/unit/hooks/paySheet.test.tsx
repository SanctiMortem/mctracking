/** The pay sheet: cost, floating mana, sources preselected by auto-pay; one tap pays; "I paid it myself". */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { parseCost } from '@/rules/engine/mana';
import { LiveTable } from '../rules/liveTable';

it('shows the cost and the floating mana, pays with the suggested sources in one tap', () => {
  const g = new LiveTable({ Forest: ['Basic Land — Forest', ''], 'Big Beast': ['Creature — Beast', '', ['4', '4'], 4, '{2}{G}{G}'] }, [['Big Beast', 'Forest', 'Forest']]).put(0, 'Forest', 'Forest').act({ kind: 'start' });
  const [f1, f2] = g.field('Forest');
  const pay = jest.fn();
  const ask = { kind: 'cast' as const, iid: g.hand('Big Beast'), cost: '{2}{G}{G}', parts: parseCost('{2}{G}{G}'),
    sources: [{ iid: f1, index: 0, makes: { G: 1 }, rank: 0 }, { iid: f2, index: 0, makes: { G: 1 }, rank: 0 }], suggested: [f1, f2], total: 4, lines: ['{2}{G}{G}'] };
  const rules = { snap: { ...g.snap, pool: { '0': { any: 2 } } }, payAsk: ask, pay, closePay: jest.fn() } as unknown as RulesControls;
  render(<PaySheet state={g.t} rules={rules} />);
  expect(screen.getByText('Pay 2 G G to cast Big Beast')).toBeTruthy();
  expect(screen.getByText('Floating: any 2 (used first)')).toBeTruthy();
  fireEvent.press(screen.getByText('Tap 2 and cast'));
  expect(pay).toHaveBeenCalledWith(ask, { sources: [f1, f2] });
  fireEvent.press(screen.getByText('I paid it myself'));
  expect(pay).toHaveBeenLastCalledWith(ask, { self: true });
});
