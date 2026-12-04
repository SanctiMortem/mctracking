/** Item 14: on a phone whose player isn't active, End turn is greyed and the main button passes priority. */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { render, screen } from '@testing-library/react-native';

import { RulesBar } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
const controls = (g: LiveTable) => ({ snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn() } as unknown as RulesControls);

it("Ana's turn on Gabo's phone: End turn greyed, 'Pass' instead of Next step", () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' }).act({ kind: 'pass', seat: 1 }); // Gabo holds priority in Ana's main 1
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
