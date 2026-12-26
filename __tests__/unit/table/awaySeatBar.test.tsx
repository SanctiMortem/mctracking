/**
 * The table waits on Ana and her phone is closed (A-11): every phone says she is away; after the wait only the
 * host's phone offers to move the game on for her, and it sends only "act for Ana". Made-up cards.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { AwaySeatBar } from '@/components/table/AwaySeatBar';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { ACT_FOR_WAIT_MS } from '@/rules/engine/actFor';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Zap: ['Instant', 'Zap deals 2 damage to any target.'] as [string, string] };

function waitingOnAna() {
  const g = new LiveTable(CARDS, [['Zap'], []]);
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
  g.act({ kind: 'pass', seat: 0 });
  expect(g.snap.stack.priority).toBe(1);
  return g;
}

afterEach(() => jest.useRealTimers());

it('the host waits, then gets "Pass for Ana", which sends act_for', () => {
  jest.useFakeTimers();
  const g = waitingOnAna();
  const rules = { snap: g.snap, act: jest.fn() } as unknown as RulesControls;
  render(<AwaySeatBar state={g.t} rules={rules} act={rules.act} seats={{ mySeat: 0, connected: [0] }} />);
  expect(screen.getByText('Ana is away')).toBeTruthy();
  expect(screen.getByText(/In 60 s you can move the game on for them/)).toBeTruthy();
  expect(screen.queryByTestId('away-act')).toBeNull();
  act(() => { jest.advanceTimersByTime(ACT_FOR_WAIT_MS + 1000); });
  fireEvent.press(screen.getByLabelText('Pass for Ana'));
  expect(rules.act).toHaveBeenCalledWith({ kind: 'act_for', seat: 0, for: 1 });
});

it('another player only reads that the host can do it; nothing while Ana is connected and in the foreground', () => {
  jest.useFakeTimers();
  const g = waitingOnAna();
  const rules = { snap: g.snap, act: jest.fn() } as unknown as RulesControls;
  // This phone sits at server seat 2 (not the host); Ana is server seat 1, in the background.
  const { rerender } = render(<AwaySeatBar state={g.t} rules={rules} act={rules.act} seats={{ mySeat: 2, connected: [0, 1, 2], away: [1] }} />);
  act(() => { jest.advanceTimersByTime(ACT_FOR_WAIT_MS + 1000); });
  expect(screen.getByText('The table waits on them. The host can move the game on for them.')).toBeTruthy();
  expect(screen.queryByTestId('away-act')).toBeNull();
  rerender(<AwaySeatBar state={g.t} rules={rules} act={rules.act} seats={{ mySeat: 0, connected: [0, 1] }} />);
  expect(screen.queryByTestId('away-bar')).toBeNull();
});

it('the host is away too: the next player at the table is offered it, after both waits', () => {
  jest.useFakeTimers();
  const g = new LiveTable(CARDS, [['Zap'], [], []]);
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
  g.act({ kind: 'pass', seat: 0 });
  // This phone is server seat 1 (shown as seat 0), so board seat 1 is server seat 0: the host, whom the table waits on.
  const rules = { snap: g.snap, act: jest.fn() } as unknown as RulesControls;
  const now = Date.now();
  const seats = { mySeat: 1, connected: [1, 2], away: [0], awayAt: { 0: now - 20_000 } };
  render(<AwaySeatBar state={g.t} rules={rules} act={rules.act} seats={seats} />);
  expect(screen.getByText(/In 40 s you can move the game on for them/)).toBeTruthy();
  act(() => { jest.advanceTimersByTime(41_000); });
  expect(screen.getByText(/The host is away too/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('away-act'));
  expect(rules.act).toHaveBeenCalledWith({ kind: 'act_for', seat: 0, for: 1 });
});

it('before turn 1 and with the engine off: a hand to keep, a turn to pass', () => {
  const g = new LiveTable(CARDS, [[], []]);
  const send = jest.fn();
  const seats = { mySeat: 0, connected: [0], away: [1], awayAt: { 1: Date.now() - ACT_FOR_WAIT_MS - 1000 } };
  const hands = { ...g.t, phase: 'mulligan' as const, players: g.t.players.map((p) => ({ ...p, kept: p.seat === 0 })) };
  const { rerender } = render(<AwaySeatBar state={hands} rules={null} act={send} seats={seats} />);
  fireEvent.press(screen.getByLabelText('Keep the hand for Ana'));
  expect(send).toHaveBeenCalledWith({ kind: 'act_for', seat: 0, for: 1 });
  rerender(<AwaySeatBar state={{ ...g.t, phase: 'playing', activeSeat: 1 }} rules={null} act={send} seats={seats} />);
  expect(screen.getByLabelText("Pass Ana's turn")).toBeTruthy();
  rerender(<AwaySeatBar state={{ ...g.t, phase: 'playing', activeSeat: 0 }} rules={null} act={send} seats={seats} />);
  expect(screen.queryByTestId('away-bar')).toBeNull();
});
