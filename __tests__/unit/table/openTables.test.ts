/**
 * GET /api/tables: the open table games of one player, started or still at their opening hands.
 * The database is a stand-in that gets the real SQL; the event rows are what the table server writes
 * (`tableEventRows`) from games played with the real table engine.
 */
type Row = Record<string, unknown>;
const mockQueries: { sql: string; params: unknown[]; rows: number }[] = [];
let mockAnswer: (sql: string, params: unknown[]) => unknown[][] = () => [];
jest.mock('@/services/db', () => {
  const { drizzle } = require('drizzle-orm/pg-proxy');
  return {
    db: drizzle(async (sql: string, params: unknown[]) => {
      const rows = mockAnswer(sql, params);
      mockQueries.push({ sql, params, rows: rows.length });
      return { rows };
    }),
  };
});
jest.mock('@/services/matches', () => ({ createMatch: jest.fn() }));
jest.mock('@/services/tableDeck', () => ({ getTableDeck: jest.fn() }));
jest.mock('@/services/tableInvites', () => ({ sendTableInvites: jest.fn() }));

import { TableEngine } from '@/game/engine';
import type { TableEvent } from '@/game/types';
import { listOpenTables } from '@/services/tables';
import { tableEventRows } from '@/table-server/src/neon';

const NAMES = ['Gabo', 'Ana', 'Beto'];
const card = (id: string) => ({ id, name: id, typeLine: 'Creature — Bear', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });

/** A table of three; `play` acts for the seats, and what the server would have written comes back. */
function game(play: (act: (seat: number, event: TableEvent) => void, engine: TableEngine) => void): Row[] {
  let n = 1;
  const engine = TableEngine.create(
    NAMES.map((name, i) => ({
      name,
      deck: { deckId: `d${i}`, name: `Deck ${i}`, commanders: [card(`c${i}`)], library: Array.from({ length: 30 }, (_, k) => ({ def: card(`${i}-${k}`), quantity: 1 })) },
    })),
    () => ((n = (n * 1103515245 + 12345) % 2 ** 31) / 2 ** 31),
  );
  engine.start(new Date(0));
  play((seat, event) => {
    const m = engine.handle(seat, { kind: 'events', events: [event] }).messages.get(seat);
    if (m?.t === 'reject') throw new Error(m.reason);
  }, engine);
  return tableEventRows(engine.log) as Row[];
}
const keep = (seat: number): TableEvent => ({ type: 'keep', seat });
const mulligan = (seat: number): TableEvent => ({ type: 'mulligan', seat, order: [] });

let games: Record<string, { status: string; events: Row[] }>;
beforeEach(() => {
  mockQueries.length = 0;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockAnswer = (sql, params) => {
    const asked = Object.keys(games).filter((id) => params.includes(id));
    if (sql.includes('distinct on')) {
      return asked.flatMap((id) => {
        const r = games[id].events.filter((e) => !e.undone_at && params.includes(e.type)).pop();
        const pub = r?.public as { event: Row; text: string } | undefined;
        return r ? [[id, r.turn, r.type, pub!.event.seat, pub!.text]] : [];
      });
    }
    if (sql.includes('jsonb_array_length')) {
      return asked.flatMap((id) =>
        games[id].events.flatMap((r) => {
          const e = (r.public as { event: Row }).event;
          const move = r.type === 'move';
          if (r.undone_at || !params.includes(r.type) || (move && !(e.to === 'library' && e.where === 'bottom'))) return [];
          return [[id, r.type, r.turn, e.seat, move ? (e.iids as string[]).length : null]];
        }),
      );
    }
    if (sql.includes('from "table_seats"')) {
      return asked.flatMap((id) => NAMES.map((name, seat) => [id, '2026-12-27 10:00:00', seat, name, `u${seat}`, `Deck ${seat}`]));
    }
    // The viewer's own table games, by the status the query asks for.
    expect(sql).toMatch(/"matches"\."mode" = \$\d.*"matches"\."status" = \$\d/);
    expect(params).toEqual(expect.arrayContaining(['table']));
    return Object.keys(games).filter((id) => params.includes(games[id].status)).map((id) => [id]);
  };
});
afterEach(() => jest.restoreAllMocks());

const list = async (user = 'u0') => new Map((await listOpenTables(user)).map((t) => [t.matchId, t]));

it('lists started and not-started tables, says whose hands are missing, and leaves out ended ones', async () => {
  games = {
    fresh: { status: 'in_progress', events: [] }, // created seconds ago: nothing copied to the database yet
    some: { status: 'in_progress', events: game((act) => { act(0, keep(0)); act(1, mulligan(1)); }) },
    notMe: { status: 'in_progress', events: game((act) => { act(1, keep(1)); act(2, keep(2)); }) },
    playing: { status: 'in_progress', events: game((act) => { [0, 1, 2].forEach((s) => act(s, keep(s))); act(0, { type: 'next_turn', seat: 1 }); }) },
    completed: { status: 'completed', events: [] },
    abandoned: { status: 'abandoned', events: [] },
  };
  const t = await list();
  expect([...t.keys()].sort()).toEqual(['fresh', 'notMe', 'playing', 'some']);
  expect(t.get('fresh')).toMatchObject({ turn: null, started: false, opening: { kept: [], waiting: [0, 1, 2] } });
  expect(t.get('some')).toMatchObject({ turn: null, started: false, opening: { kept: [0], waiting: [1, 2] } });
  expect(t.get('notMe')).toMatchObject({ started: false, opening: { kept: [1, 2], waiting: [0] } });
  expect(t.get('playing')).toMatchObject({ turn: { seat: 1, number: 2 }, started: true, opening: null });
  expect(t.get('some')!.seats.map((s) => [s.name, s.isMe])).toEqual([['Gabo', true], ['Ana', false], ['Beto', false]]);
});

it('every hand kept is a started table even before anybody has a turn on record', async () => {
  games = { a: { status: 'in_progress', events: game((act) => [0, 1, 2].forEach((s) => act(s, keep(s)))) } };
  expect((await list()).get('a')).toMatchObject({ turn: null, started: true, opening: null });
});

it('a kept hand that still owes cards to the bottom is waited for; one that paid, or left, is not', async () => {
  const twice = (act: (seat: number, e: TableEvent) => void) => { act(0, mulligan(0)); act(0, mulligan(0)); act(0, keep(0)); };
  const bottom = (engine: TableEngine): TableEvent => ({ type: 'move', seat: 0, iids: [engine.state.players[0].zones.hand[0]], to: 'library', where: 'bottom' }) as TableEvent;
  games = {
    owes: { status: 'in_progress', events: game((act) => twice(act)) },
    paid: { status: 'in_progress', events: game((act, engine) => { twice(act); act(0, bottom(engine)); }) },
    left: { status: 'in_progress', events: game((act) => { act(1, keep(1)); act(2, { type: 'player_lost', seat: 2, reason: 'conceded' }); }) },
  };
  const t = await list();
  expect(t.get('owes')!.opening).toEqual({ kept: [], waiting: [0, 1, 2] });
  expect(t.get('paid')!.opening).toEqual({ kept: [0], waiting: [1, 2] });
  expect(t.get('left')!.opening).toEqual({ kept: [1], waiting: [0] });
});

it('reads the opening hands only for tables without a turn, and only the fields used', async () => {
  const kept = game((act) => { [0, 1, 2].forEach((s) => act(s, keep(s))); act(0, { type: 'next_turn', seat: 1 }); });
  games = { playing: { status: 'in_progress', events: kept } };
  await list();
  expect(mockQueries).toHaveLength(3);
  games = { playing: { status: 'in_progress', events: kept }, some: { status: 'in_progress', events: game((act) => act(0, keep(0))) } };
  mockQueries.length = 0;
  await list();
  expect(mockQueries).toHaveLength(4);
  const q = mockQueries[3];
  expect(q.params).not.toContain('playing');
  expect(q.rows).toBe(1);
  expect(q.sql).toContain(`"public"->'event'->'seat'`);
  expect(q.sql).not.toMatch(/"private"|"public"[,\s]/);
});

it('when the hands cannot be read the table is still listed, as not started', async () => {
  games = { some: { status: 'in_progress', events: [] } };
  const answer = mockAnswer;
  mockAnswer = (sql, params) => { if (sql.includes('jsonb_array_length')) throw new Error('down'); return answer(sql, params); };
  expect((await list()).get('some')).toMatchObject({ turn: null, started: false, opening: null });
});
