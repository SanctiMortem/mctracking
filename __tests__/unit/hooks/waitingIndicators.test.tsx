/**
 * Table games: the phone that must act gets a centred "Your priority" alert (Pass / Respond, folds
 * into a pill); the others see "Waiting for Ana…" at the bottom. Solo shows neither.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { PriorityAlert, WaitingBar } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
const controls = (g: LiveTable, actFn = jest.fn()) => ({ snap: g.snap, act: actFn } as unknown as RulesControls);

describe('waiting indicators at a table', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('the phone holding priority on an opponent\'s spell gets the alert; Respond folds it into a pill', () => {
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 }); // Ana gets priority in Gabo's main 1
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) }).act({ kind: 'pass', seat: 1 }); // her spell; priority to Gabo
    expect(g.snap.stack.priority).toBe(0);
    const pass = jest.fn();
    render(<PriorityAlert state={g.t} rules={controls(g, pass)} />);
    expect(screen.getByText('Your priority: respond or pass')).toBeTruthy();
    expect(screen.getByText(/Heal/)).toBeTruthy();
    fireEvent.press(screen.getByText('Respond'));
    expect(screen.queryByText('Your priority: respond or pass')).toBeNull();
    fireEvent.press(screen.getByText('Your priority · tap'));
    fireEvent.press(screen.getByText('Pass'));
    expect(pass).toHaveBeenCalledWith({ kind: 'pass', seat: 0 });
  });

  it('the other phones see "Waiting for Ana…" with moving dots', () => {
    // Ana holds an instant, so passing to her is a real stop (no auto-pass).
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
    render(<WaitingBar state={g.t} rules={controls(g)} />);
    expect(screen.getByText('Waiting for Ana')).toBeTruthy();
    const before = screen.getByText(/^•+\s*$/).props.children;
    act(() => { jest.advanceTimersByTime(450); });
    expect(screen.getByText(/^•+\s*$/).props.children).not.toBe(before);
    render(<PriorityAlert state={g.t} rules={controls(g)} />);
    expect(screen.queryByText('Your priority: respond or pass')).toBeNull();
  });

  it('solo: neither shows', () => {
    const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
    render(<><WaitingBar state={g.t} rules={controls(g)} /><PriorityAlert state={g.t} rules={controls(g)} /></>);
    expect(screen.queryByText(/Waiting for/)).toBeNull();
    expect(screen.queryByText(/Your priority/)).toBeNull();
  });
});
