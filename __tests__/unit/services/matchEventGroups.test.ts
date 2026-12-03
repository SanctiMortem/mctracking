/**
 * Unit tests — grouped writes and id-explicit Undo on the server
 * (services/matchEventGroups.ts, services/matchEvents.ts, the undo route).
 *
 * The database is mocked: what is tested is the decision around each query —
 * Undo undoes exactly the ids it is given, the legacy id-less Undo takes the
 * newest whole group, and a database without migration 0018 falls back to the
 * pre-0018 SQL instead of failing.
 */

jest.mock('@/services/db', () => ({
  db: { select: jest.fn(), update: jest.fn(), insert: jest.fn() },
}));

jest.mock('@/services/auth', () => ({
  getAuth: jest.fn(),
}));

import { drizzle } from 'drizzle-orm/pg-proxy';

import { db } from '@/services/db';
import { getAuth } from '@/services/auth';
import { matchEventsCore, matchEventsGrouped } from '@/db/matchEventsCore';
import { participations } from '@/db/schema';
import {
  findGroupEvents,
  insertEventRows,
  isMissingGroupColumnError,
  loadGroupIds,
  loadNewestUndoGroup,
} from '@/services/matchEventGroups';
import { recordEventGroup, undoEvents, undoLastEvent } from '@/services/matchEvents';
import { POST as undoRoute } from '@/app/api/match-events/undo+api';
import { POST as eventsRoute } from '@/app/api/match-events+api';

const mockDb = db as unknown as { select: jest.Mock; update: jest.Mock; insert: jest.Mock };

const MATCH = '99999999-9999-4999-8999-999999999999';
const ANA = '11111111-1111-4111-8111-111111111111';
const GROUP = '44444444-4444-4444-8444-444444444444';
const CMD_X = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const E1 = 'e1e1e1e1-0000-4000-8000-000000000001';
const E2 = 'e1e1e1e1-0000-4000-8000-000000000002';
const E3 = 'e1e1e1e1-0000-4000-8000-000000000003';

/** What neon-http throws through Drizzle when a column is missing. */
function missingColumnError(column = 'debounce_group_id') {
  const cause = Object.assign(new Error(`column "${column}" does not exist`), { code: '42703' });
  return Object.assign(new Error(`Failed query: select "${column}" from "match_events"`), { cause });
}

type Chain = Record<string, jest.Mock> & { then: unknown };
/** A Drizzle-like chain that resolves to `rows`, or rejects with `error`. */
function chain(rows: unknown[], error?: unknown): Chain {
  const c = {} as Chain;
  for (const m of ['from', 'where', 'orderBy', 'limit', 'set', 'values', 'returning']) {
    c[m] = jest.fn(() => c);
  }
  c.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    error ? Promise.reject(error).then(resolve, reject) : Promise.resolve(rows).then(resolve, reject);
  return c;
}

function row(partial: Record<string, unknown>) {
  return {
    id: E1,
    matchId: MATCH,
    participationId: ANA,
    eventType: 'life_change',
    delta: -3,
    commanderIdSource: null,
    isUndone: false,
    turnDurationSeconds: null,
    createdAt: new Date('2026-12-02T20:00:00Z'),
    ...partial,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  (getAuth as jest.Mock).mockResolvedValue({ userId: 'user_1' });
});

// ─────────────────────────────────────────────
// SQL shape (real query builder, driver never called)
// ─────────────────────────────────────────────

describe('SQL the tracker sends', () => {
  const sqlDb = drizzle(async () => ({ rows: [] }));
  const KILLER = ['killer_participation_id', 'killer_commander_id', 'death_cause'];

  it('the pre-0018 paths (matchEventsCore) never name debounce_group_id', () => {
    const insert = sqlDb
      .insert(matchEventsCore)
      .values({ matchId: MATCH, participationId: ANA, eventType: 'life_change', delta: -1 })
      .returning()
      .toSQL().sql;
    const update = sqlDb.update(matchEventsCore).set({ isUndone: true }).returning().toSQL().sql;
    expect(insert).not.toContain('debounce_group_id');
    expect(update).not.toContain('debounce_group_id');
  });

  it('the grouped insert names debounce_group_id and no killer column', () => {
    const { sql } = sqlDb
      .insert(matchEventsGrouped)
      .values({ matchId: MATCH, participationId: ANA, eventType: 'life_change', delta: -1, debounceGroupId: GROUP })
      .returning()
      .toSQL();
    expect(sql).toContain('"debounce_group_id"');
    for (const c of KILLER) expect(sql).not.toContain(c);
  });
});

// ─────────────────────────────────────────────
// Missing-column detection + fallbacks
// ─────────────────────────────────────────────

describe('isMissingGroupColumnError', () => {
  it('recognises undefined_column on the error or its cause', () => {
    expect(isMissingGroupColumnError(missingColumnError())).toBe(true);
    expect(isMissingGroupColumnError({ code: '42703' })).toBe(true);
    expect(isMissingGroupColumnError(new Error('column "debounce_group_id" does not exist'))).toBe(true);
  });

  it('does not swallow other failures', () => {
    expect(isMissingGroupColumnError(new Error('connection reset'))).toBe(false);
    expect(isMissingGroupColumnError(new Error('Failed query: select "debounce_group_id" does not exist'))).toBe(false);
    expect(isMissingGroupColumnError(null)).toBe(false);
  });
});

describe('without migration 0018', () => {
  it('insertEventRows falls back to the core insert', async () => {
    mockDb.insert
      .mockReturnValueOnce(chain([], missingColumnError()))
      .mockReturnValueOnce(chain([row({})]));
    const out = await insertEventRows(
      [{ matchId: MATCH, participationId: ANA, eventType: 'life_change', delta: -3, commanderIdSource: null, turnDurationSeconds: null }],
      GROUP,
    );
    expect(mockDb.insert).toHaveBeenNthCalledWith(1, matchEventsGrouped);
    expect(mockDb.insert).toHaveBeenNthCalledWith(2, matchEventsCore);
    expect(out).toHaveLength(1);
    expect(out[0].debounceGroupId).toBeNull();
  });

  it('insertEventRows rethrows any other failure', async () => {
    mockDb.insert.mockReturnValueOnce(chain([], new Error('boom')));
    await expect(
      insertEventRows(
        [{ matchId: MATCH, participationId: ANA, eventType: 'life_change', delta: -3, commanderIdSource: null, turnDurationSeconds: null }],
        GROUP,
      ),
    ).rejects.toThrow('boom');
  });

  it('a single (ungrouped) event goes straight to the core insert', async () => {
    mockDb.insert.mockReturnValueOnce(chain([row({})]));
    await insertEventRows(
      [{ matchId: MATCH, participationId: ANA, eventType: 'life_change', delta: -3, commanderIdSource: null, turnDurationSeconds: null }],
      null,
    );
    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    expect(mockDb.insert).toHaveBeenCalledWith(matchEventsCore);
  });

  it('findGroupEvents and loadGroupIds answer "nothing"', async () => {
    mockDb.select.mockReturnValueOnce(chain([], missingColumnError()));
    expect(await findGroupEvents(MATCH, GROUP)).toEqual([]);
    mockDb.select.mockReturnValueOnce(chain([], new Error('anything')));
    expect((await loadGroupIds(MATCH)).size).toBe(0);
  });

  it('loadNewestUndoGroup falls back to the newest single event', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([], missingColumnError()))
      .mockReturnValueOnce(chain([row({ id: E2 })]));
    const group = await loadNewestUndoGroup(MATCH);
    expect(group.map((e) => e.id)).toEqual([E2]);
  });
});

describe('loadNewestUndoGroup with the column', () => {
  it('returns the newest row and the rest of its group', async () => {
    mockDb.select.mockReturnValueOnce(
      chain([
        row({ id: E3, debounceGroupId: GROUP }),
        row({ id: E2, eventType: 'poison_change', delta: 1, debounceGroupId: GROUP }),
        row({ id: E1, debounceGroupId: null }),
      ]),
    );
    const group = await loadNewestUndoGroup(MATCH);
    expect(group.map((e) => e.id).sort()).toEqual([E2, E3]);
  });
});

// ─────────────────────────────────────────────
// recordEventGroup
// ─────────────────────────────────────────────

describe('recordEventGroup', () => {
  const changes = [
    { eventType: 'life_change' as const, delta: -2 },
    { eventType: 'commander_damage' as const, delta: 3, commanderIdSource: CMD_X },
  ];

  it('writes all changes in one insert and updates the snapshot once', async () => {
    const update = chain([]);
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([{ id: ANA }]))
      .mockReturnValueOnce(chain([])); // no existing group
    mockDb.insert.mockReturnValueOnce(
      chain([
        row({ id: E1, delta: -2, debounceGroupId: GROUP }),
        row({ id: E2, eventType: 'commander_damage', delta: 3, commanderIdSource: CMD_X, debounceGroupId: GROUP }),
      ]),
    );
    mockDb.update.mockReturnValue(update);

    const result = await recordEventGroup({ matchId: MATCH, participationId: ANA, debounceGroupId: GROUP, changes });

    expect('data' in result && result.data.map((e) => e.debounceGroupId)).toEqual([GROUP, GROUP]);
    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    const values = (mockDb.insert.mock.results[0].value as Chain).values.mock.calls[0][0];
    expect(values).toHaveLength(2);
    expect(values.every((v: { debounceGroupId: string }) => v.debounceGroupId === GROUP)).toBe(true);
    expect(mockDb.update).toHaveBeenCalledTimes(1);
    expect(mockDb.update).toHaveBeenCalledWith(participations);
    expect(Object.keys(update.set.mock.calls[0][0]).sort()).toEqual(['commanderDamage', 'lifeTotal']);
  });

  it('a retried flush returns what the group already wrote and writes nothing', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([{ id: ANA }]))
      .mockReturnValueOnce(chain([row({ id: E1, debounceGroupId: GROUP })]));
    const result = await recordEventGroup({ matchId: MATCH, participationId: ANA, debounceGroupId: GROUP, changes });
    expect('data' in result && result.data.map((e) => e.id)).toEqual([E1]);
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it('rejects commander damage without a source before touching the DB', async () => {
    const result = await recordEventGroup({
      matchId: MATCH,
      participationId: ANA,
      debounceGroupId: GROUP,
      changes: [{ eventType: 'commander_damage', delta: 1 }],
    });
    expect(result).toEqual({ missingCommander: true });
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it('refuses a match that is not in progress', async () => {
    mockDb.select.mockReturnValueOnce(chain([{ status: 'completed' }]));
    expect(await recordEventGroup({ matchId: MATCH, participationId: ANA, debounceGroupId: GROUP, changes })).toEqual({
      notInProgress: true,
    });
  });
});

// ─────────────────────────────────────────────
// undoEvents — exactly these ids
// ─────────────────────────────────────────────

describe('undoEvents', () => {
  it('undoes exactly the ids it is given and reverts their counters in one update', async () => {
    const flip = chain([
      row({ id: E1, delta: -2, debounceGroupId: GROUP, isUndone: true }),
      row({ id: E2, eventType: 'poison_change', delta: 1, debounceGroupId: GROUP, isUndone: true }),
    ]);
    const revert = chain([]);
    mockDb.select.mockReturnValueOnce(chain([{ status: 'in_progress' }]));
    mockDb.update.mockReturnValueOnce(flip).mockReturnValueOnce(revert);

    const result = await undoEvents(MATCH, [E1, E2, E1]);

    expect(mockDb.update).toHaveBeenNthCalledWith(1, matchEventsCore);
    expect(mockDb.update).toHaveBeenNthCalledWith(2, participations);
    expect(mockDb.update).toHaveBeenCalledTimes(2);
    expect(Object.keys(revert.set.mock.calls[0][0]).sort()).toEqual(['lifeTotal', 'poisonCounters']);
    expect('data' in result && result.data.undone.map((e) => e.id)).toEqual([E1, E2]);
    expect('data' in result && result.data.alreadyUndone).toEqual([]);
    // Every id was flipped, so no follow-up read.
    expect(mockDb.select).toHaveBeenCalledTimes(1);
  });

  it('reports ids another phone already undid, and reverts nothing for them', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([{ id: E1 }])); // E1 exists (already undone); E3 unknown
    mockDb.update.mockReturnValueOnce(chain([]));

    const result = await undoEvents(MATCH, [E1, E3]);

    expect(mockDb.update).toHaveBeenCalledTimes(1); // the flip only — no counter revert
    expect('data' in result && result.data).toEqual({ undone: [], alreadyUndone: [E1], unknown: [E3] });
  });

  it('match not found', async () => {
    mockDb.select.mockReturnValueOnce(chain([]));
    expect(await undoEvents(MATCH, [E1])).toEqual({ notFound: true });
  });
});

// ─────────────────────────────────────────────
// undoLastEvent — the legacy, id-less request
// ─────────────────────────────────────────────

describe('undoLastEvent (older bundles)', () => {
  it('undoes the newest whole group', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }])) // undoLastEvent
      .mockReturnValueOnce(
        chain([row({ id: E3, debounceGroupId: GROUP }), row({ id: E2, debounceGroupId: GROUP }), row({ id: E1 })]),
      ) // loadNewestUndoGroup
      .mockReturnValueOnce(chain([{ status: 'in_progress' }])); // undoEvents
    const flip = chain([row({ id: E2, isUndone: true }), row({ id: E3, isUndone: true })]);
    mockDb.update.mockReturnValueOnce(flip).mockReturnValueOnce(chain([]));

    const result = await undoLastEvent(MATCH);

    const where = flip.where.mock.calls[0][0];
    expect(where).toBeDefined();
    expect('events' in result && result.events.map((e) => e.id)).toEqual([E2, E3]);
    expect('data' in result && result.data.id).toBe(E3);
  });

  it('nothing to undo', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([]));
    expect(await undoLastEvent(MATCH)).toEqual({ noEvents: true });
  });

  it('when a concurrent undo takes the group first, moves on to the next newest', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([row({ id: E2 })]))
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([{ id: E2 }])) // E2 was already undone
      .mockReturnValueOnce(chain([row({ id: E1 })]))
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]));
    mockDb.update
      .mockReturnValueOnce(chain([])) // lost the race on E2
      .mockReturnValueOnce(chain([row({ id: E1, isUndone: true })]))
      .mockReturnValueOnce(chain([]));
    const result = await undoLastEvent(MATCH);
    expect('data' in result && result.data.id).toBe(E1);
  });
});

// ─────────────────────────────────────────────
// Routes: request shapes
// ─────────────────────────────────────────────

function post(url: string, body?: unknown) {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('POST /api/match-events/undo', () => {
  const URL_ = `https://x/api/match-events/undo?match_id=${MATCH}`;

  it('with event_ids: undoes exactly those', async () => {
    mockDb.select.mockReturnValueOnce(chain([{ status: 'in_progress' }]));
    mockDb.update.mockReturnValueOnce(chain([row({ id: E1, isUndone: true })])).mockReturnValueOnce(chain([]));
    const res = await undoRoute(post(URL_, { event_ids: [E1] }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.undone.map((e: { id: string }) => e.id)).toEqual([E1]);
  });

  it('no body (older bundles): the legacy path, old response shape kept', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([row({ id: E1 })]))
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]));
    mockDb.update.mockReturnValueOnce(chain([row({ id: E1, isUndone: true })])).mockReturnValueOnce(chain([]));
    const res = await undoRoute(post(URL_));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.undone.id).toBe(E1);
    expect(json.data.undoneEvents).toHaveLength(1);
  });

  it('rejects bad event_ids', async () => {
    for (const event_ids of [[], ['nope'], 'x', Array.from({ length: 51 }, () => E1)]) {
      const res = await undoRoute(post(URL_, { event_ids }));
      expect(res.status).toBe(400);
    }
    expect(mockDb.select).not.toHaveBeenCalled();
  });
});

describe('POST /api/match-events (grouped)', () => {
  const URL_ = 'https://x/api/match-events';
  const base = { match_id: MATCH, participation_id: ANA, debounce_group_id: GROUP };

  it('validates the group id and the changes', async () => {
    const bad = [
      { ...base, debounce_group_id: 'nope', changes: [{ event_type: 'life_change', delta: -1 }] },
      { ...base, changes: [] },
      { ...base, changes: 'x' },
      { ...base, changes: [{ event_type: 'turn_passed', delta: 0 }] },
      { ...base, changes: [{ event_type: 'life_change', delta: 0 }] },
      { ...base, changes: [{ event_type: 'commander_damage', delta: 2 }] },
    ];
    for (const body of bad) {
      const res = await eventsRoute(post(URL_, body));
      expect(res.status).toBe(400);
    }
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it('records a valid flush and returns the events', async () => {
    mockDb.select
      .mockReturnValueOnce(chain([{ status: 'in_progress' }]))
      .mockReturnValueOnce(chain([{ id: ANA }]))
      .mockReturnValueOnce(chain([]));
    mockDb.insert.mockReturnValueOnce(chain([row({ id: E1, delta: -2, debounceGroupId: GROUP })]));
    mockDb.update.mockReturnValue(chain([]));
    const res = await eventsRoute(post(URL_, { ...base, changes: [{ event_type: 'life_change', delta: -2 }] }));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.data[0].debounceGroupId).toBe(GROUP);
  });
});
