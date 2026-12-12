/**
 * Account deletion: every table that points at a personal match is emptied
 * before the match itself, so the delete never fails on a foreign key.
 */
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '@/db/schema';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';

const mockQueries: unknown[] = [];
jest.mock('@/services/db', () => ({
  db: { execute: jest.fn(async (q: unknown) => { mockQueries.push(q); return { rows: [] }; }) },
}));

const mockDeleteRecordingRows = jest.fn(async (..._args: unknown[]) => {});
jest.mock('@/services/recordings', () => ({
  deleteRecordingRows: (...args: unknown[]) => mockDeleteRecordingRows(...args),
}));

import { deleteAccount, PERSONAL_MATCH_CHILDREN } from '@/services/account';
import { FORMER_PLAYER, replaceName, scrubNarration } from '@/services/recording/formerPlayer';

const dialect = new PgDialect();
const text = (q: unknown) => dialect.sqlToQuery(q as never).sql.replace(/\s+/g, ' ').trim();

describe('deleteAccount', () => {
  beforeEach(() => {
    mockQueries.length = 0;
    process.env.CLERK_SECRET_KEY = 'test';
    (global as any).fetch = jest.fn(async () => ({ ok: true, text: async () => '' }));
  });

  it('lists every table with a foreign key to matches', () => {
    const tables = Object.values(schema).filter((v) => v instanceof PgTable) as PgTable[];
    const pointing = tables
      .map((t) => getTableConfig(t))
      .filter((c) => c.foreignKeys.some((fk) => getTableConfig(fk.reference().foreignTable).name === 'matches'))
      .map((c) => c.name);
    expect(pointing.length).toBeGreaterThan(5);
    for (const name of pointing) expect(PERSONAL_MATCH_CHILDREN).toContain(name);
  });

  it('empties children before parents, then the matches, then Clerk', async () => {
    await deleteAccount('user_1');
    const sqls = mockQueries.map(text);
    const at = (needle: string) => sqls.findIndex((s) => s.includes(needle));
    const matchDelete = at('DELETE FROM matches');
    expect(matchDelete).toBeGreaterThan(0);
    for (const t of PERSONAL_MATCH_CHILDREN) {
      const i = at(`DELETE FROM ${t} WHERE match_id IN`);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(matchDelete);
    }
    expect(at('DELETE FROM match_event_annotations')).toBeLessThan(at('DELETE FROM match_events'));
    expect(at('DELETE FROM table_seats')).toBeLessThan(at('DELETE FROM participations'));
    expect(at('DELETE FROM match_events')).toBeLessThan(at('DELETE FROM participations'));
    expect(at('DELETE FROM stats_reports WHERE user_id')).toBeGreaterThan(-1);
    expect((global as any).fetch).toHaveBeenCalledTimes(1);
    expect(mockDeleteRecordingRows).toHaveBeenCalledWith('user_1', []);
    expect(at('DELETE FROM recap_reports WHERE user_id')).toBeGreaterThan(-1);
    // Quotes are scrubbed before the account player is renamed.
    expect(at('UPDATE match_event_annotations SET evidence_quote = NULL')).toBe(-1); // no players in the mock
    expect(at('SELECT id, name FROM players')).toBeLessThan(at("SET name = 'Former player'"));
  });
});

describe('Former player (R-D6)', () => {
  it('replaces the whole name only, any case', () => {
    expect(replaceName('Ana attacked Anabel; ana won.', 'Ana')).toBe(`${FORMER_PLAYER} attacked Anabel; ${FORMER_PLAYER} won.`);
    expect(replaceName('Über-Jo hit Jo.', 'Jo')).toBe(`Über-${FORMER_PLAYER} hit ${FORMER_PLAYER}.`);
    expect(replaceName('nothing', '')).toBe('nothing');
  });

  it('blanks their speaker evidence and renames them everywhere, idempotently', () => {
    const n = {
      headline: 'Ana takes it',
      narrative: 'Ana swung at Bo.',
      keyMoments: ['Ana cast Wrath'],
      rulesDebates: [{ question: 'Could Ana block?', outcome: 'No' }],
      speakers: [
        { label: 'r1:0', player: 'Ana', confidence: 0.8, evidence: 'says "my Sliver"' },
        { label: 'r1:1', player: 'Bo', confidence: 0.7, evidence: 'answers Ana' },
      ],
    };
    const once = scrubNarration(n, 'Ana');
    expect(JSON.stringify(once)).not.toMatch(/\bAna\b/);
    expect(once.speakers[0]).toEqual({ label: 'r1:0', player: FORMER_PLAYER, confidence: 0.8, evidence: '' });
    expect(once.speakers[1].evidence).toBe(`answers ${FORMER_PLAYER}`);
    expect(scrubNarration(once, 'Ana')).toEqual(once);
  });
});
