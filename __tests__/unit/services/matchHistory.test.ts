/** History: whose win it was, dates in the app's language, the date filter, and nights as list rows. */
import { historyQuery } from '@/hooks/useMatchHistory';
import { historyNights, historyRows } from '@/services/historyNights';
import { dateToBound, dayLabel, edgeTone, headlineOf, headlineText, localDayBound, mayDeleteMatch, monthStart } from '@/services/matchHistory';

jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: jest.fn() }) }));

const t = ((key: string, v?: { name?: string }) => (v?.name ? `${key}:${v.name}` : key)) as never;

const game = (id: string, start: string, winner: 'me' | 'ana' | null, groupId: string | null = 'pod', status = 'completed') => {
  const players = ['me', 'ana'].map((p) => ({ id: `${id}-${p}`, playerId: p, player: { id: p, name: p }, result: winner === null ? null : p === winner ? 'win' : 'lose' }));
  return {
    match: { id, groupId, status, createdBy: 'user-1', createdAt: new Date(start), endedAt: new Date(new Date(start).getTime() + 3_600_000) },
    participations: players,
    result: winner ? { isDraw: false, winnerParticipationId: `${id}-${winner}`, winCondition: 'combo' } : null,
  } as never;
};

describe('headline and edge', () => {
  const say = (g: never, me: string | null) => headlineText(headlineOf(g, me), t);
  const tone = (g: any, me: string | null) => edgeTone(headlineOf(g, me), g.participations, me);

  it('says who won, and "you" only for my own win', () => {
    expect(say(game('1', '2026-12-18T20:00Z', 'me'), 'me')).toBe('nights.headline.you');
    expect(say(game('1', '2026-12-18T20:00Z', 'ana'), 'me')).toBe('nights.won:ana');
    expect(say(game('1', '2026-12-18T20:00Z', 'me'), null)).toBe('nights.won:me');
    expect(say(game('1', '2026-12-18T20:00Z', null, 'pod', 'abandoned'), 'me')).toBe('nights.headline.abandoned');
  });

  it('gold for my win, silver for my loss, dim for the rest', () => {
    expect(tone(game('1', '2026-12-18T20:00Z', 'me'), 'me')).toBe('won');
    expect(tone(game('1', '2026-12-18T20:00Z', 'ana'), 'me')).toBe('lost');
    expect(tone(game('1', '2026-12-18T20:00Z', 'ana'), 'somebody')).toBe('none');
    expect(tone(game('1', '2026-12-18T20:00Z', null, 'pod', 'abandoned'), 'me')).toBe('none');
  });
});

describe('dates', () => {
  it('the last day of the filter counts whole', () => {
    expect(dateToBound('2026-12-24').toISOString()).toBe('2026-12-24T23:59:59.999Z');
    expect(dateToBound('2026-12-25T05:59:59.999Z').toISOString()).toBe('2026-12-25T05:59:59.999Z');
  });

  it('sends this phone\'s day, and nothing for a date typed halfway', () => {
    expect(localDayBound('2026-12-24', 'end')).toBe(new Date(2026, 11, 24, 23, 59, 59, 999).toISOString());
    expect(localDayBound('2026-12', 'start')).toBeNull();
    expect(localDayBound('2026-02-31', 'start')).toBeNull();
    expect(historyQuery({ date_to: '2026-1', result: 'win' }, 'pod')).toBe('group_id=pod&result=win');
    expect(monthStart(new Date(2026, 2, 9))).toBe('2026-03-01');
  });

  it('labels days in the app\'s language', () => {
    const now = new Date(2026, 11, 25, 10);
    expect(dayLabel(new Date(2026, 11, 25, 1), t, 'en', now)).toBe('nights.today');
    expect(dayLabel(new Date(2026, 11, 24, 23), t, 'en', now)).toBe('nights.yesterday');
    expect(dayLabel(new Date(2026, 11, 18, 20), t, 'en', now)).toMatch(/Fri.*Dec/);
    expect(dayLabel(new Date(2026, 11, 18, 20), t, 'es', now)).toMatch(/^Vie.*dic/);
    expect(dayLabel(new Date(2025, 11, 18, 20), t, 'en', now)).toContain('2025');
  });
});

it('delete follows the server: creator or pod member, never an open match', () => {
  const m = { status: 'completed', createdBy: 'u1', groupId: 'pod' };
  expect(mayDeleteMatch(m, 'u1', [])).toBe(true);
  expect(mayDeleteMatch(m, 'u2', ['pod'])).toBe(true);
  expect(mayDeleteMatch(m, 'u2', ['other'])).toBe(false);
  expect(mayDeleteMatch({ ...m, status: 'in_progress' }, 'u1', ['pod'])).toBe(false);
});

describe('nights in the list', () => {
  const games = [
    game('g4', '2026-12-20T20:00Z', 'me'),
    game('g3', '2026-12-18T23:00Z', 'ana'), game('g2', '2026-12-18T21:30Z', 'me'), game('g1', '2026-12-18T20:00Z', 'ana'),
  ];

  it('numbers the games and scores whole nights', () => {
    const nights = historyNights(games, { hasMore: false, partial: false });
    expect(nights.map((n) => n.matches.length)).toEqual([1, 3]);
    expect(nights[1].score.map((s) => [s.playerId, s.wins])).toEqual([['ana', 2], ['me', 1]]);
    expect(nights[1].openWith).toBe('g3');
    const rows = historyRows(nights, 2);
    expect(rows.map((r) => (r.kind === 'night' ? 'night' : r.games.map((g) => g.number)))).toEqual(['night', [null], 'night', [3, 2], [1]]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('does not score or number a night that may go on in the next page', () => {
    const [whole, cut] = historyNights(games, { hasMore: true, partial: false });
    expect([whole.counted, cut.counted, cut.score]).toEqual(['all', 'more', []]);
  });

  it('the next page grows the same night, with the same key for what is already whole', () => {
    const first = historyNights(games.slice(0, 2), { hasMore: true, partial: false });
    const both = historyNights(games, { hasMore: false, partial: false });
    expect(both).toHaveLength(2);
    expect(both[0].key).toBe(first[0].key);
  });

  it('a filter leaves games out: no score', () => {
    expect(historyNights(games, { hasMore: false, partial: true }).every((n) => n.counted === 'some' && n.score.length === 0)).toBe(true);
  });
});
