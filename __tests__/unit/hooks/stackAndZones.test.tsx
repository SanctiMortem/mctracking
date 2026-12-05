/**
 * Item 12 on screen: stack items show their card and open it; another player's graveyard opens
 * read-only; the pay sheet shows the cost arithmetic and asks before paying short.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { PaySheet, StackSheet } from '@/components/table/RulesPanel';
import { ZoneBrowser } from '@/components/table/TableSheets';
import { apply } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { parseCost } from '@/rules/engine/mana';
import { LiveTable } from '../rules/liveTable';

const CARDS = {
  Forest: ['Basic Land — Forest', ''] as [string, string],
  Heal: ['Instant', 'You gain 5 life.'] as [string, string],
  Bear: ['Creature — Bear', '', ['2', '2']] as [string, string, [string, string]],
};

it("a stack item shows its card; tapping it opens the card", () => {
  const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal'), pay: { self: true } });
  const showPeek = jest.fn();
  const rules = { snap: g.snap, act: jest.fn(), showPeek, abilitiesOf: () => [] } as unknown as RulesControls;
  render(<StackSheet visible state={g.t} rules={rules} onClose={() => {}} />);
  fireEvent.press(screen.getByLabelText('Heal: show the card'));
  expect(showPeek).toHaveBeenCalledWith(expect.objectContaining({ iid: g.hand('Heal') }));
});

it("Ana's graveyard opens read-only, newest first, tap to read", () => {
  const g = new LiveTable(CARDS, [[], ['Bear', 'Heal']]);
  g.t = apply(g.t, { type: 'move', seat: 1, iids: [g.hand('Bear', 1), g.hand('Heal', 1)], to: 'graveyard' });
  render(<ZoneBrowser state={g.t} zone="graveyard" seat={1} dispatch={() => true} onClose={() => {}} commanderDefIds={new Set()} />);
  expect(screen.getByText("Ana's graveyard")).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Heal'));
  expect(screen.getByText('You gain 5 life.')).toBeTruthy();
  expect(screen.queryByText('Hand')).toBeNull(); // no move targets
});

it('the pay sheet shows the arithmetic and asks before paying short', () => {
  const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  const pay = jest.fn();
  const ask = { kind: 'cast' as const, iid: g.hand('Heal'), cost: '{2}{R}', parts: parseCost('{1}{R}'), sources: [], suggested: null, total: 2, lines: ['{2}{R}', '− 1 (Electro Lite)', '= 2'] };
  const rules = { snap: { ...g.snap, pool: { '0': { any: 1 } } }, payAsk: ask, pay, closePay: jest.fn() } as unknown as RulesControls;
  render(<PaySheet state={g.t} rules={rules} />);
  expect(screen.getByText('{2}{R} − 1 (Electro Lite) = 2')).toBeTruthy();
  fireEvent.press(screen.getByText('Use the floating mana and cast'));
  expect(pay).not.toHaveBeenCalled();
  expect(screen.getByText('Paid 1 of 2. Continue anyway?')).toBeTruthy();
  fireEvent.press(screen.getByText('Continue'));
  expect(pay).toHaveBeenCalledWith(ask, { sources: [], colors: {}, short: { paid: 1, expected: 2 } });
});
