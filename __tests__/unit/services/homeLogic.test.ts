import {
  currentNight, elapsed, playAgainMatch, splitRunning, splitTables, openingWords, turnNumber, type RunningMatch,
} from '@/services/homeLogic';
import { groupIntoNights } from '@/services/playNight';
import { parseSelectedPod } from '@/services/selectedPod';
import type { OpenTable } from '@/services/tables';

import en from '../../../locales/en.json';
import es from '../../../locales/es.json';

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

describe('open table games', () => {
  const seats = ['Gabo', 'Ana', 'Inés', 'Beto'].map((name, seat) => ({ seat, name, deckName: 'd', isMe: seat === 0 }));
  const table = (matchId: string, more: Partial<OpenTable>): OpenTable =>
    ({ matchId, createdAt: ago(1), url: null, seats, turn: null, ...more });

  it('splits tables at their opening hands from the ones being played, what waits for you first', () => {
    const { shuffling, playing } = splitTables([
      table('theirs', { turn: { seat: 1, number: 2, step: null } }), // an older server: no `started`
      table('noTurnYet', { started: true, opening: null }),
      table('mine', { turn: { seat: 0, number: 4, step: null }, started: true }),
      table('oldServer', {}),
      table('waitsForAna', { started: false, opening: { kept: [0, 2, 3], waiting: [1] } }),
      table('waitsForMe', { started: false, opening: { kept: [1], waiting: [0, 2, 3] } }),
    ]);
    expect(playing.map((x) => [x.table.matchId, x.mine, x.turn?.name])).toEqual([
      ['mine', true, 'Gabo'], ['theirs', false, 'Ana'], ['noTurnYet', false, undefined],
    ]);
    expect(shuffling.map((x) => [x.table.matchId, x.mine, x.kept, x.of])).toEqual([
      ['waitsForMe', true, 1, 4], ['oldServer', false, 0, 0], ['waitsForAna', false, 3, 4],
    ]);
  });

  it('says what a table waits for, in both languages', () => {
    const say = (words: Record<string, string>) => (key: string, vars: Record<string, string | number> = {}) =>
      words[key].replace(/{{(\w+)}}/g, (_, n: string) => String(vars[n]));
    const line = (waiting: number[], words: Record<string, string>) => {
      const kept = [0, 1, 2, 3].filter((s) => !waiting.includes(s));
      return openingWords(splitTables([table('t', { started: false, opening: { kept, waiting } })]).shuffling[0], say(words));
    };
    expect(line([0, 1], en.table.openList)).toEqual({ line: 'Keep your hand', count: '2 of 4 hands kept' });
    expect(line([1], en.table.openList).line).toBe('Waiting for Ana');
    expect(line([1, 2, 3], en.table.openList).line).toBe('Waiting for Ana, Inés and Beto');
    expect(line([0], es.table.openList)).toEqual({ line: 'Confirma tu mano', count: '3 de 4 manos listas' });
    expect(line([1, 3], es.table.openList).line).toBe('Esperando a Ana y Beto');
    expect(line([1, 2], es.table.openList).line).toBe('Esperando a Ana e Inés');
    expect(line([], en.table.openList)).toEqual({ line: 'Not started yet', count: null });
  });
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
