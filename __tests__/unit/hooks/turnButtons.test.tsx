/**
 * Item 14: on a phone whose player isn't active, End turn is greyed and the main button passes priority.
 * The two turn buttons live in the bottom bar (TurnButtons); the step line (RulesBar) says who holds a hand up.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { RulesBar, TurnButtons } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
const Bars = ({ g, c }: { g: LiveTable; c: RulesControls }) => <><RulesBar state={g.t} rules={c} onStack={() => {}} /><TurnButtons state={g.t} rules={c} /></>;
const controls = (g: LiveTable) => ({ snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn() } as unknown as RulesControls);

it("Ana's turn on Gabo's phone: End turn greyed, 'Pass' instead of Next step", () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' }).act({ kind: 'hold', seat: 0 }).act({ kind: 'pass', seat: 1 }); // Gabo raised a hand: he has priority in Ana's main 1
  render(<Bars g={g} c={controls(g)} />);
  expect(screen.getByLabelText('End turn').props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByLabelText('Pass').props.accessibilityState?.disabled).toBeFalsy();
  expect(screen.queryByLabelText('Next step')).toBeNull();
});

it("Gabo's own turn: End turn and Next step are his", () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  render(<Bars g={g} c={controls(g)} />);
  expect(screen.getByLabelText('End turn').props.accessibilityState?.disabled).toBeFalsy();
  expect(screen.getByLabelText('Next step')).toBeTruthy();
});

it('Hold: on another player\'s priority the small button is "hold my next priority" (End turn\'s place); the step line shows raised hands', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  const c = controls(g);
  render(<Bars g={g} c={c} />);
  expect(screen.queryByLabelText('End turn')).toBeNull();
  fireEvent.press(screen.getByLabelText(/Hold my next priority/));
  expect(c.act).toHaveBeenCalledWith({ kind: 'hold', seat: 0, on: true });
  // Raised: the button reads Holding and lowers the hand; Ana's raised hand shows to Gabo.
  screen.unmount();
  const h = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  h.t = { ...h.t, activeSeat: 1 };
  h.act({ kind: 'start' }).act({ kind: 'hold', seat: 0 });
  const r = render(<Bars g={h} c={controls(h)} />);
  expect(r.getByLabelText(/Holding your next priority/)).toBeTruthy();
  expect(r.getByText(/You'll get a stop at your next priority/)).toBeTruthy();
  r.unmount();
  const k = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  k.act({ kind: 'start' }).act({ kind: 'hold', seat: 1 });
  const r2 = render(<Bars g={k} c={controls(k)} />);
  expect(r2.getByText(/Hand raised: Ana/)).toBeTruthy();
});

it("the big button: Resolve for your own spell, Pass (in the priority colour's place) for someone else's; solo, a pile resolves with All", () => {
  // Gabo's Heal on his own turn: Resolve.
  const mine = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  mine.act({ kind: 'cast', seat: 0, iid: mine.hand('Heal') });
  const a = render(<Bars g={mine} c={controls(mine)} />);
  expect(a.getByLabelText('Resolve')).toBeTruthy();
  expect(a.queryByLabelText('Pass')).toBeNull();
  a.unmount();
  // Ana's Heal, priority back to Gabo: Pass, and it passes.
  const theirs = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
  theirs.act({ kind: 'cast', seat: 1, iid: theirs.hand('Heal', 1) }).act({ kind: 'pass', seat: 1 });
  const c = controls(theirs);
  const b = render(<Bars g={theirs} c={c} />);
  expect(b.queryByLabelText('Resolve')).toBeNull();
  fireEvent.press(b.getByLabelText('Pass'));
  expect(c.act).toHaveBeenCalledWith({ kind: 'pass', seat: 0 });
  b.unmount();
  // A question waits: Answer brings its sheet back.
  const asked = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  const q = { ...controls(asked), snap: { ...asked.snap, pending: { kind: 'resolve', seat: 0, text: 'Gabo: choose' } } } as unknown as RulesControls;
  const d = render(<Bars g={asked} c={q} />);
  fireEvent.press(d.getByLabelText('Answer'));
  expect(q.showPrompt).toHaveBeenCalledWith(true);
});
