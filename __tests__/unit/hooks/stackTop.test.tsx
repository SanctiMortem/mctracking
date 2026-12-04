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
