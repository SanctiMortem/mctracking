/**
 * The bar's Hold and Pass at a table game with the table's auto-pass (AUTO_PASS_DESIGN §9): Hold
 * opens Next / All (and Off when on) and shows which is on; with Hold: All, "Pass once" keeps it and
 * Pass ends it; the chevron (or a long press on Pass) sets the pass level, kept for the game.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { RulesBar } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { CardSpec } from '../rules/liveTable';
import { LiveTable } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Heal: ['Instant', 'You gain 5 life.'] };
const controls = (g: LiveTable, act = jest.fn()) => ({ snap: g.snap, act, catalog: { behaviourOf: g.behaviourOf }, openManaSheet: jest.fn() } as unknown as RulesControls);
const table = () => new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start', flow: 'auto' });

it('Hold opens Next and All; the choice is sent; the button shows which one is on, with Off to lower it', () => {
  const g = table();
  const act = jest.fn();
  const view = render(<RulesBar state={g.t} rules={controls(g, act)} onStack={() => {}} />);
  fireEvent.press(screen.getByText('✋ Hold'));
  expect(screen.getByText('Stop at my next priority, then back to normal')).toBeTruthy();
  fireEvent.press(screen.getByText('All'));
  expect(act).toHaveBeenCalledWith({ kind: 'hold', seat: 0, mode: 'all' });
  view.unmount();

  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  render(<RulesBar state={g.t} rules={controls(g, act)} onStack={() => {}} />);
  expect(screen.getByText('✋ All')).toBeTruthy();
  fireEvent.press(screen.getByText('✋ All'));
  fireEvent.press(screen.getByText('Off'));
  expect(act).toHaveBeenCalledWith({ kind: 'hold', seat: 0, on: false });
});

it('with Hold: All and my priority: "Pass once" keeps it, Pass ends it', () => {
  const g = table();
  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal'), pay: { self: true } });
  const act = jest.fn();
  render(<RulesBar state={g.t} rules={controls(g, act)} onStack={() => {}} />);
  fireEvent.press(screen.getByText('Pass once'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass', seat: 0, keep: true });
  fireEvent.press(screen.getByText('Pass'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass', seat: 0 });
});

it('the pass level: the chevron and a long press on Pass open it; the choice is sent', () => {
  const g = table();
  const act = jest.fn();
  render(<RulesBar state={g.t} rules={controls(g, act)} onStack={() => {}} />);
  fireEvent.press(screen.getByLabelText('What the table passes for you'));
  fireEvent.press(screen.getByText('Pass until something targets me'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass_level', seat: 0, level: 'targeted' });
  fireEvent(screen.getByText('Next step'), 'longPress');
  expect(screen.getByText('Pass all casts and triggers')).toBeTruthy();
});

it('without the table auto-pass (older games, solo) there is no pass level and the stack button still reads Resolve', () => {
  const g = new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal'), pay: { self: true } });
  render(<RulesBar state={g.t} rules={controls(g)} onStack={() => {}} />);
  expect(screen.queryByLabelText('What the table passes for you')).toBeNull();
  expect(screen.getByText('Resolve')).toBeTruthy();
});
