/**
 * The one-in-progress-match-per-deck rule (BR-MATCH-04) covers the live
 * tracker only. Virtual table games (mode 'table') are separate: a deck can
 * sit at any number of tables and be in a live match at the same time, and a
 * table game never counts against a live match.
 *
 * The database is mocked: each db.select() answers the next queued rows, in
 * the order createMatch asks (deck ownership, then any busy-deck checks, then
 * deck versions).
 */

jest.mock('@/services/db', () => ({
  db: { select: jest.fn(), insert: jest.fn(), update: jest.fn() },
}));

jest.mock('drizzle-orm', () => ({
  and: jest.fn((...args: any[]) => ({ and: args })),
  eq: jest.fn((a: any, b: any) => ({ eq: [a, b] })),
  ne: jest.fn((a: any, b: any) => ({ ne: [a, b] })),
  desc: jest.fn((a: any) => ({ desc: a })),
  asc: jest.fn((a: any) => ({ asc: a })),
  isNull: jest.fn((a: any) => ({ isNull: a })),
  inArray: jest.fn((a: any, b: any) => ({ inArray: [a, b] })),
  gte: jest.fn(),
  lte: jest.fn(),
  or: jest.fn((...args: any[]) => ({ or: args })),
  count: jest.fn(() => 'count'),
  sql: jest.fn(),
}));

jest.mock('drizzle-orm/pg-core', () => ({
  alias: jest.fn((_table: any, name: string) => ({ _aliasName: name })),
}));

jest.mock('@/db/schema', () => {
  const table = (name: string) =>
    new Proxy({}, { get: (_t, col) => `${name}.${String(col)}` });
  return {
    commanders: table('commanders'),
    decks: table('decks'),
    deckVersions: table('deckVersions'),
    groupMembers: table('groupMembers'),
    matchEvents: table('matchEvents'),
    matchResults: table('matchResults'),
    matches: table('matches'),
    participations: table('participations'),
    players: table('players'),
  };
});

jest.mock('@/db/matchEventsCore', () => ({
  matchEventsCore: { id: 'matchEvents.id', matchId: 'matchEvents.matchId', createdAt: 'matchEvents.createdAt' },
  withNoKiller: (row: any) => row,
}));

jest.mock('@/services/deathKillers', () => ({
  loadDeathKillers: jest.fn().mockResolvedValue({ status: 'unavailable' }),
}));

import { ne } from 'drizzle-orm';
import { db } from '@/services/db';
import { createMatch, deckRuleApplies, isDeckInActiveMatch } from '@/services/matches';

const mockDb = db as any;

function rows(data: any[]) {
  const chain: any = {};
  for (const m of ['from', 'where', 'values', 'returning', 'innerJoin', 'leftJoin', 'orderBy', 'limit']) {
    chain[m] = jest.fn().mockReturnValue(chain);
  }
  chain.then = (resolve: any, reject: any) => Promise.resolve(data).then(resolve, reject);
  return chain;
}

const twoDecks = [
  { player_id: 'p1', deck_id: 'd1' },
  { player_id: 'p2', deck_id: 'd2' },
];
const ownedDecks = [{ id: 'd1', createdBy: 'u1' }, { id: 'd2', createdBy: 'u1' }];

/** Queue db.select() answers in order; anything past the queue is an error. */
function selects(...answers: any[][]) {
  for (const a of answers) mockDb.select.mockReturnValueOnce(rows(a));
}

function insertsSucceed(mode: 'paper' | 'table') {
  mockDb.insert
    .mockReturnValueOnce(rows([{ id: 'm1', status: 'in_progress', createdBy: 'u1', mode }]))
    .mockReturnValueOnce(rows([
      { id: 'part1', matchId: 'm1', playerId: 'p1', deckId: 'd1' },
      { id: 'part2', matchId: 'm1', playerId: 'p2', deckId: 'd2' },
    ]));
}

beforeEach(() => {
  jest.resetAllMocks();
  mockDb.select.mockImplementation(() => { throw new Error('unexpected db.select()'); });
});

describe('deck rule: live matches and virtual tables are separate', () => {
  it('only a new live match is held to the rule', () => {
    expect(deckRuleApplies('paper')).toBe(true);
    expect(deckRuleApplies('table')).toBe(false);
  });

  it('the live-only check leaves table games out; the plain check (used to delete a deck) counts them', async () => {
    selects([]);
    await isDeckInActiveMatch('d1', { liveOnly: true });
    expect(ne).toHaveBeenCalledWith('matches.mode', 'table');

    (ne as jest.Mock).mockClear();
    selects([]);
    await isDeckInActiveMatch('d1');
    expect(ne).not.toHaveBeenCalled();
  });

  it('deck seated at a table game: a new live match is allowed', async () => {
    // Ownership, then live-only checks for d1 and d2 (the table game is
    // filtered out by mode, so nothing comes back), then deck versions.
    selects(ownedDecks, [], [], []);
    insertsSucceed('paper');

    const result = await createMatch('u1', twoDecks);
    expect(result).toHaveProperty('data');
    expect(ne).toHaveBeenCalledWith('matches.mode', 'table');
    expect(ne).toHaveBeenCalledTimes(2);
  });

  it('deck in a live match: a new table game is allowed (no busy-deck check at all)', async () => {
    selects(ownedDecks, []); // ownership, deck versions — nothing else is asked
    insertsSucceed('table');

    const result = await createMatch('u1', twoDecks, null, 40, null, true, 'table');
    expect(result).toHaveProperty('data');
    expect(mockDb.select).toHaveBeenCalledTimes(2);
  });

  it('same deck at two tables at once: both are allowed', async () => {
    for (let i = 0; i < 2; i++) {
      selects(ownedDecks, []);
      insertsSucceed('table');
      const result = await createMatch('u1', twoDecks, null, 40, null, true, 'table');
      expect(result).toHaveProperty('data');
    }
  });

  it('a table still takes each deck once', async () => {
    const result = await createMatch('u1', [
      { player_id: 'p1', deck_id: 'd1' },
      { player_id: 'p2', deck_id: 'd1' },
    ], null, 40, null, true, 'table');
    expect(result).toEqual({ duplicateDeck: true });
  });

  it('deck in a live match: a second live match is still refused', async () => {
    selects(ownedDecks, [{ id: 'live-participation' }]);

    const result = await createMatch('u1', twoDecks);
    expect(result).toEqual({ deckInActiveMatch: 'd1' });
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it('a live match still takes each deck once', async () => {
    const result = await createMatch('u1', [
      { player_id: 'p1', deck_id: 'd1' },
      { player_id: 'p2', deck_id: 'd1' },
    ]);
    expect(result).toEqual({ duplicateDeck: true });
  });
});
