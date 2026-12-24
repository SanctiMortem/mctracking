/** The top of the stack on display: card and caption while it waits, a chip when folded, "Resolved" as it goes. */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { StackTop } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string], Bolt: ['Instant', 'Bolt deals 3 damage to any target.'] as [string, string] };
const controls = (g: LiveTable) => ({ snap: g.snap, act: jest.fn(), showPeek: jest.fn() } as unknown as RulesControls);

it("shows Ana's spell aimed at you until it resolves; folds to a chip; says Resolved as it goes", () => {
  jest.useFakeTimers();
  const g = new LiveTable(CARDS, [[], ['Bolt']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Bolt', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  const { rerender } = render(<StackTop state={g.t} rules={controls(g)} />);
  expect(screen.getByLabelText('On the stack: Bolt (Ana) → you')).toBeTruthy();
  expect(screen.getByText('Waiting to resolve')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Fold the stack display'));
  expect(screen.getByText('Stack: Bolt')).toBeTruthy();
  fireEvent.press(screen.getByText('Stack: Bolt'));
  g.act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 0 });
  rerender(<StackTop state={g.t} rules={controls(g)} />);
  expect(screen.getByText('Bolt · Resolved')).toBeTruthy();
  act(() => { jest.advanceTimersByTime(1500); });
  expect(screen.queryByText(/Bolt/)).toBeNull();
  jest.useRealTimers();
});

it('a tap anywhere on the stack card always shows it large; only the fold button folds it', () => {
  const g = new LiveTable(CARDS, [[], ['Bolt']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Bolt', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  const rules = { ...controls(g), abilitiesOf: () => [] } as unknown as RulesControls;
  render(<StackTop state={g.t} rules={rules} />);
  fireEvent.press(screen.getByTestId('stack-top-show'));
  expect(rules.showPeek).toHaveBeenLastCalledWith(expect.objectContaining({ iid: g.snap.stack.items[0].source.iid, name: 'Bolt', caption: 'Bolt (Ana) → you' }));
  // Still the full card: showing it doesn't fold it.
  expect(screen.getByLabelText('On the stack: Bolt (Ana) → you')).toBeTruthy();
  fireEvent.press(screen.getByTestId('stack-top-fold'));
  expect(screen.getByText('Stack: Bolt')).toBeTruthy();
});

it('an item with no card at the table (a copy, an ability whose source left) still opens, with its name and words', () => {
  const g = new LiveTable(CARDS, [[], ['Bolt']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Bolt', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  const top = g.snap.stack.items[0];
  const snap = { ...g.snap, stack: { ...g.snap.stack, items: [{ ...top, source: { ...top.source, iid: 'gone' }, copy: true }] } };
  const rules = { snap, act: jest.fn(), showPeek: jest.fn(), abilitiesOf: () => [] } as unknown as RulesControls;
  render(<StackTop state={g.t} rules={rules} />);
  fireEvent.press(screen.getByTestId('stack-top-show'));
  expect(rules.showPeek).toHaveBeenLastCalledWith(expect.objectContaining({ iid: '', name: 'Bolt', ability: top.text }));
});

it('UX-10: "Resolved" goes on its own time, even when the table changes again meanwhile (it stayed for turns)', () => {
  jest.useFakeTimers();
  const g = new LiveTable(CARDS, [[], ['Bolt']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Bolt', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  const { rerender } = render(<StackTop state={g.t} rules={controls(g)} />);
  g.act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 0 });
  rerender(<StackTop state={g.t} rules={controls(g)} />);
  act(() => { jest.advanceTimersByTime(600); });
  // Another state arrives inside the message's time: a new snapshot with new arrays.
  const next = { ...controls(g), snap: { ...g.snap, stack: { ...g.snap.stack, items: [...g.snap.stack.items], history: [...g.snap.stack.history] } } } as unknown as RulesControls;
  rerender(<StackTop state={{ ...g.t }} rules={next} />);
  expect(screen.getByText('Bolt · Resolved')).toBeTruthy();
  act(() => { jest.advanceTimersByTime(900); });
  expect(screen.queryByText(/Bolt/)).toBeNull();
  jest.useRealTimers();
});

it('UX-09: a spell that was countered is what the message says, not that the counterspell resolved', () => {
  const g = new LiveTable(CARDS, [['Bolt'], []]);
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Bolt'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
  const bolt = g.snap.stack.items[0];
  const counter = { ...bolt, id: 'counter', controller: 1, text: 'Nope', source: { ...bolt.source, iid: 'x', name: 'Nope' } };
  const at = (items: unknown[], history: unknown[]) => ({ snap: { ...g.snap, stack: { ...g.snap.stack, items, history } }, act: jest.fn(), showPeek: jest.fn(), abilitiesOf: () => [] }) as unknown as RulesControls;
  const { rerender } = render(<StackTop state={g.t} rules={at([bolt, counter], [])} />);
  rerender(<StackTop state={g.t} rules={at([], [{ item: bolt, outcome: 'countered' }, { item: counter, outcome: 'resolved' }])} />);
  expect(screen.getByText(/^Bolt · .*ountered/)).toBeTruthy();
});
