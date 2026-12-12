/** Item 14: on a phone whose player isn't active, End turn is greyed and the main button passes priority. */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { RulesBar } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
const controls = (g: LiveTable) => ({ snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn() } as unknown as RulesControls);

it("Ana's turn on Gabo's phone: End turn greyed, 'Pass' instead of Next step", () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' }).act({ kind: 'hold', seat: 0 }).act({ kind: 'pass', seat: 1 }); // Gabo raised a hand: he has priority in Ana's main 1
  render(<RulesBar state={g.t} rules={controls(g)} onStack={() => {}} />);
  expect(screen.getByLabelText('End turn').props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByLabelText('Pass').props.accessibilityState?.disabled).toBeFalsy();
  expect(screen.queryByLabelText('Next step')).toBeNull();
});

it("Gabo's own turn: End turn and Next step are his", () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  render(<RulesBar state={g.t} rules={controls(g)} onStack={() => {}} />);
  expect(screen.getByLabelText('End turn').props.accessibilityState?.disabled).toBeFalsy();
  expect(screen.getByLabelText('Next step')).toBeTruthy();
});

it('Hold: on another player\'s priority the bar offers "hold my next priority" and shows raised hands', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  const c = controls(g);
  render(<RulesBar state={g.t} rules={c} onStack={() => {}} />);
  // Hold opens Next / All (AUTO_PASS_DESIGN §9).
  fireEvent.press(screen.getByLabelText(/Hold my next priority/));
  fireEvent.press(screen.getByText('Next'));
  expect(c.act).toHaveBeenCalledWith({ kind: 'hold', seat: 0, mode: 'next' });
  // Raised: the button says so; Ana's raised hand shows to Gabo.
  screen.unmount();
  const h = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  h.t = { ...h.t, activeSeat: 1 };
  h.act({ kind: 'start' }).act({ kind: 'hold', seat: 0 });
  const r = render(<RulesBar state={h.t} rules={controls(h)} onStack={() => {}} />);
  expect(r.getByLabelText(/Holding your next priority/)).toBeTruthy();
  expect(r.getByText(/You'll get a stop at your next priority/)).toBeTruthy();
  r.unmount();
  const k = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  k.act({ kind: 'start' }).act({ kind: 'hold', seat: 1 });
  const r2 = render(<RulesBar state={k.t} rules={controls(k)} onStack={() => {}} />);
  expect(r2.getByText(/Hand raised: Ana/)).toBeTruthy();
});
