import {
  currentNight, elapsed, playAgainMatch, splitRunning, tableTurns, turnNumber, type RunningMatch,
} from '@/services/homeLogic';
import { groupIntoNights } from '@/services/playNight';
import { parseSelectedPod } from '@/services/selectedPod';

const NOW = Date.parse('2026-12-25T22:00:00Z');
const ago = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const run = (id: string, group_id: string | null, h: number): RunningMatch => ({ id, group_id, started_at: ago(h), host_name: null });

describe('splitRunning', () => {
  it('shows a match of any pod, the selected pod first, and keeps every other one', () => {
    const list = [run('new', 'B', 0.1), run('mine', 'A', 2), run('solo', null, 1)];
    expect(splitRunning(list, 'A', NOW)).toMatchObject({ main: { id: 'mine' }, others: [{ id: 'new' }, { id: 'solo' }] });
    expect(splitRunning(list, 'personal', NOW).main?.id).toBe('solo');
    expect(splitRunning(list, 'C', NOW).main?.id).toBe('new');
  });

  it('a match left open for days is listed but does not take the card', () => {
    const old = run('old', 'A', 72);
    expect(splitRunning([old], 'A', NOW)).toEqual({ main: null, others: [old] });
    expect(splitRunning([old, run('new', 'B', 1)], 'A', NOW).main?.id).toBe('new');
  });
});

describe('playAgainMatch', () => {
  const game = (status: string, h: number) => ({ match: { status, createdAt: ago(h + 1), endedAt: ago(h) } });
  it('is the last finished game, not an abandoned one, and not one from long ago', () => {
    const done = game('completed', 5);
    expect(playAgainMatch([game('abandoned', 1), done], NOW)).toBe(done);
    expect(playAgainMatch([game('completed', 24 * 15)], NOW)).toBeNull();
    expect(playAgainMatch([], NOW)).toBeNull();
  });
});

describe('currentNight', () => {
  const game = (id: string, groupId: string | null, h: number) => ({ id, groupId, createdAt: ago(h + 1), endedAt: ago(h) });
  it('is the session that ended less than 6 hours ago', () => {
    const nights = groupIntoNights([game('a', 'A', 1), game('b', 'A', 3), game('c', 'A', 30)]);
    expect(currentNight(nights, [], NOW)?.matches.map((m) => m.id)).toEqual(['a', 'b']);
    expect(currentNight(groupIntoNights([game('c', 'A', 30)]), [], NOW)).toBeNull();
  });
  it('goes on while a match of the same pod is running', () => {
    const nights = groupIntoNights([game('a', 'A', 7)]);
    expect(currentNight(nights, [run('r', 'A', 6.5)], NOW)).not.toBeNull();
    expect(currentNight(nights, [run('r', 'B', 6.5)], NOW)).toBeNull();
  });
});

it('tableTurns: only tables where it is somebody’s turn, yours first', () => {
  const seat = (n: number, isMe: boolean) => ({ seat: n, name: `P${n}`, deckName: 'd', isMe });
  const table = (matchId: string, turn: { seat: number; number: number; step: null } | null) =>
    ({ matchId, createdAt: ago(1), url: null, seats: [seat(0, true), seat(1, false)], turn });
  const turns = tableTurns([
    table('theirs', { seat: 1, number: 2, step: null }),
    table('unstarted', null),
    table('mine', { seat: 0, number: 4, step: null }),
  ]);
  expect(turns.map((x) => [x.table.matchId, x.name, x.mine, x.turn])).toEqual([['mine', 'P0', true, 4], ['theirs', 'P1', false, 2]]);
});

it('turnNumber and elapsed', () => {
  expect(turnNumber({ a: 7, b: 6 })).toBe(7);
  expect(turnNumber({})).toBeNull();
  expect(elapsed(ago(0.5), NOW)).toEqual({ key: 'minutes', n: 30, m: 0 });
  expect(elapsed(ago(2.25), NOW)).toEqual({ key: 'hours', n: 2, m: 15 });
  expect(elapsed(ago(50), NOW)).toEqual({ key: 'days', n: 2, m: 0 });
});

it('a remembered pod only counts for the account that chose it', () => {
  expect(parseSelectedPod('u1|pod', 'u1')).toBe('pod');
  expect(parseSelectedPod('u1|pod', 'u2')).toBeNull();
  expect(parseSelectedPod(null, 'u1')).toBeNull();
});
