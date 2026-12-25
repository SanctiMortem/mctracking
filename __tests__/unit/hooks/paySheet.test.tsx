/**
 * The pay sheet as mana: the cost and the floating pool as pips, sources grouped by what they make
 * ("G × 2 Forest"), tap a group to use one more, a dual asks which colour; auto-pay preselects;
 * one tap pays; "I paid it myself".
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { parseCost } from '@/rules/engine/mana';
import { LiveTable } from '../rules/liveTable';

const CARDS = {
  Forest: ['Basic Land — Forest', ''],
  Swamp: ['Basic Land — Swamp', ''],
  Grove: ['Land', ''],
  'Big Beast': ['Creature — Beast', '', ['4', '4'], 4, '{2}{G}{G}'],
} as const;

function sheet(pool: Record<string, number> | undefined) {
  const g = new LiveTable(CARDS as never, [['Big Beast', 'Forest', 'Forest', 'Forest', 'Swamp', 'Grove']]).put(0, 'Forest', 'Forest', 'Forest', 'Swamp', 'Grove').act({ kind: 'start' });
  const forests = g.field('Forest');
  const [swamp] = g.field('Swamp');
  const [grove] = g.field('Grove');
  const pay = jest.fn();
  const ask = { kind: 'cast' as const, iid: g.hand('Big Beast'), cost: '{2}{G}{G}', parts: parseCost('{2}{G}{G}'),
    sources: [...forests.map((iid) => ({ iid, index: 0, makes: { G: 1 }, rank: 0 })), { iid: swamp, index: 0, makes: { B: 1 }, rank: 0 }, { iid: grove, index: 0, makes: { any: 1 }, options: ['B', 'G'] as ('B' | 'G')[], rank: 0 }],
    suggested: forests.slice(0, 2), total: 4, lines: ['{2}{G}{G}'] };
  const rules = { snap: { ...g.snap, pool: pool ? { '0': pool } : undefined }, payAsk: ask, pay, closePay: jest.fn() } as unknown as RulesControls;
  render(<PaySheet state={g.t} rules={rules} />);
  return { g, ask, pay, forests, swamp, grove };
}

it('the cost and the floating pool as pips; sources grouped with counts; auto-pay pays in one tap', () => {
  // (The guard below counts real milliseconds since the sheet opened: a busy machine must not use them up.)
  const t0 = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(t0);
  const { ask, pay, forests } = sheet({ any: 2 });
  expect(screen.getByLabelText('Cost {2}{G}{G}')).toBeTruthy();
  expect(screen.getByText('Floating')).toBeTruthy();
  expect(screen.getByText('× 3')).toBeTruthy();
  expect(screen.getByLabelText('Forest: 1 of 3 untapped, 2 used')).toBeTruthy();
  expect(screen.getByLabelText('Swamp: 1 of 1 untapped')).toBeTruthy();
  expect(screen.getByLabelText('Grove: 1 of 1 untapped')).toBeTruthy();
  fireEvent.press(screen.getByText('Tap 2 and cast'));
  expect(pay).toHaveBeenCalledWith(ask, { sources: forests.slice(0, 2), colors: {} });
  // UX-07: the row that skips the payment ignores the second half of a double tap on Cast.
  fireEvent.press(screen.getByText('I paid it myself'));
  expect(pay).toHaveBeenCalledTimes(1);
  clock.mockReturnValue(t0 + 1000);
  fireEvent.press(screen.getByText('I paid it myself'));
  clock.mockRestore();
  expect(pay).toHaveBeenLastCalledWith(ask, { self: true });
});

it('tap a group to use one more; "−" uses one less', () => {
  const { forests } = sheet(undefined);
  fireEvent.press(screen.getByLabelText('Forest: 1 of 3 untapped, 2 used'));
  expect(screen.getByLabelText('Forest: 0 of 3 untapped, 3 used')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Use one less Forest'));
  expect(screen.getByLabelText('Forest: 1 of 3 untapped, 2 used')).toBeTruthy();
  void forests;
});

it('a dual asks which colour, and the colour goes with the payment', () => {
  const { ask, pay, forests, grove } = sheet(undefined);
  fireEvent.press(screen.getByLabelText('Grove: 1 of 1 untapped'));
  expect(screen.getByText('Which colour?')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Make green'));
  fireEvent.press(screen.getByLabelText('Swamp: 1 of 1 untapped'));
  fireEvent.press(screen.getByText('Tap 4 and cast'));
  expect(pay).toHaveBeenCalledWith(ask, { sources: [...forests.slice(0, 2), grove, expect.any(String)], colors: { [grove]: 'G' } });
});

it("short: asks before paying less than the engine's total", () => {
  const { pay } = sheet(undefined);
  fireEvent.press(screen.getByLabelText('Use one less Forest'));
  fireEvent.press(screen.getByText('Tap 1 and cast'));
  expect(screen.getByText('Paid 1 of 4. Continue anyway?')).toBeTruthy();
  expect(pay).not.toHaveBeenCalled();
});

it('a spell with {X}: the sheet has an X stepper; Tap pays with that X', () => {
  const g = new LiveTable({ Forest: ['Basic Land — Forest', ''], Hydra: ['Creature — Hydra', '', ['0', '0'], 1, '{X}{G}'] } as never, [['Hydra', 'Forest', 'Forest']]).put(0, 'Forest', 'Forest').act({ kind: 'start' });
  const pay = jest.fn();
  const setPayX = jest.fn();
  const forests = g.field('Forest');
  const ask = { kind: 'cast' as const, iid: g.hand('Hydra'), cost: '{X}{G}', parts: parseCost('{X}{G}', 1), x: 1,
    sources: forests.map((iid) => ({ iid, index: 0, makes: { G: 1 }, rank: 0 })), suggested: forests, total: 2, lines: ['{X}{G}'] };
  const rules = { snap: g.snap, payAsk: ask, pay, setPayX, closePay: jest.fn() } as unknown as RulesControls;
  render(<PaySheet state={g.t} rules={rules} />);
  expect(screen.getByLabelText('X is 1')).toBeTruthy();
  fireEvent.press(screen.getByText('+'));
  expect(setPayX).toHaveBeenCalledWith(2);
  fireEvent.press(screen.getByText('Tap 2 and cast'));
  expect(pay).toHaveBeenCalledWith(ask, { sources: forests, colors: {} });
});

it("UX-04: the button that pays sits in the sheet's fixed footer, not at the end of the scrolled list", () => {
  sheet(undefined);
  const footer = within(screen.getByTestId('panel-footer'));
  expect(footer.getByText('Tap 2 and cast')).toBeTruthy();
  expect(footer.queryByText('I paid it myself')).toBeNull();
});
