/**
 * Unit tests — services/matchEvents.ts
 *
 * The database is a stand-in that answers in order and keeps what was written. Neon's HTTP driver has no
 * transactions, so the service writes one statement after another: the event first, then the player's counters.
 * Pure logic (event formatting in hooks/useEventLog.ts) can run without DB.
 *
 * TRACK-009 (EPIC-03)
 */

jest.mock('@/services/db', () => {
  const chainable = () => {
    const chain: any = {};
    const methods = ['select', 'insert', 'update', 'delete', 'from', 'where', 'set',
      'values', 'returning', 'innerJoin', 'leftJoin', 'orderBy', 'limit', 'desc'];
    methods.forEach((m) => { chain[m] = jest.fn().mockReturnValue(chain); });
    chain.then = undefined;
    return chain;
  };
  return {
    db: {
      select: jest.fn().mockReturnValue(chainable()),
      insert: jest.fn().mockReturnValue(chainable()),
      update: jest.fn().mockReturnValue(chainable()),
    },
  };
});

jest.mock('drizzle-orm', () => ({
  and: jest.fn((...args: any[]) => args),
  eq: jest.fn((a: any, b: any) => ({ eq: [a, b] })),
  desc: jest.fn((a: any) => ({ desc: a })),
  inArray: jest.fn((a: any, b: any) => ({ inArray: [a, b] })),
  isNotNull: jest.fn((a: any) => ({ isNotNull: a })),
  // As text, so a test can read what a counter is set to.
  sql: (parts: TemplateStringsArray, ...values: any[]) => parts.reduce((out, p, i) => `${out}${p}${i < values.length ? values[i] : ''}`, ''),
}));

jest.mock('@/db/schema', () => ({
  matchEvents: { id: 'matchEvents.id', matchId: 'matchEvents.matchId', participationId: 'matchEvents.participationId', eventType: 'matchEvents.eventType', delta: 'matchEvents.delta', commanderIdSource: 'matchEvents.commanderIdSource', isUndone: 'matchEvents.isUndone', createdAt: 'matchEvents.createdAt' },
  matches: { id: 'matches.id', status: 'matches.status' },
  participations: { id: 'participations.id', matchId: 'participations.matchId', lifeTotal: 'participations.lifeTotal', poisonCounters: 'participations.poisonCounters', commanderDamage: 'participations.commanderDamage' },
}));

import { db } from '@/services/db';
import { recordEvent, undoLastEvent } from '@/services/matchEvents';

const mockDb = db as any;

function mockChainResolves(data: any[]) {
  const chain: any = {};
  const methods = ['select', 'from', 'where', 'set', 'values', 'returning',
    'innerJoin', 'leftJoin', 'orderBy', 'limit'];
  methods.forEach((m) => {
    chain[m] = jest.fn().mockReturnValue(chain);
  });
  chain.then = (resolve: any) => resolve(data);
  return chain;
}

beforeEach(() => {
  mockDb.select.mockReset();
  mockDb.insert.mockReset();
  mockDb.update.mockReset();
});

/** The next reads answer these rows, in order. */
const reads = (...rows: any[][]) => rows.forEach((r) => mockDb.select.mockReturnValueOnce(mockChainResolves(r)));
/** The next insert gives back the row it was sent, as Postgres does; what it was sent is kept. */
function inserts(id: string) {
  const sent: any[] = [];
  mockDb.insert.mockImplementationOnce(() => {
    const chain = mockChainResolves([]);
    chain.values = jest.fn((rows: any[]) => { sent.push(...rows); chain.then = (resolve: any) => resolve(rows.map((r) => ({ id, ...r }))); return chain; });
    return chain;
  });
  return sent;
}
/** The next updates answer these rows, in order; what each one set is kept. */
function updates(...rows: any[][]) {
  const set: any[] = [];
  rows.forEach((r) => mockDb.update.mockImplementationOnce(() => {
    const chain = mockChainResolves(r);
    chain.set = jest.fn((v: any) => { set.push(v); return chain; });
    return chain;
  }));
  return set;
}
/** The statement fails. */
const failing = (why: string) => { const chain = mockChainResolves([]); chain.then = (_: any, reject: any) => reject(new Error(why)); return chain; };
const flat = (x: unknown) => String(x).replace(/\s+/g, ' ');

// ─── recordEvent ─────────────────────────────────────────────────────────────

describe('recordEvent', () => {
  it('returns { notFound: true } for a non-existent matchId', async () => {
    const chain = mockChainResolves([]);
    mockDb.select.mockReturnValueOnce(chain);

    const result = await recordEvent({
      matchId: 'nonexistent', participationId: 'p1',
      eventType: 'life_change', delta: -3,
    });
    expect(result).toEqual({ notFound: true });
  });

  it('returns { notInProgress: true } when match.status is completed or abandoned', async () => {
    const chain = mockChainResolves([{ status: 'completed' }]);
    mockDb.select.mockReturnValueOnce(chain);

    const result = await recordEvent({
      matchId: 'm1', participationId: 'p1',
      eventType: 'life_change', delta: -3,
    });
    expect(result).toEqual({ notInProgress: true });
  });

  it('returns { missingCommander: true } when event_type=commander_damage and commander_id_source is absent', async () => {
    const result = await recordEvent({
      matchId: 'm1', participationId: 'p1',
      eventType: 'commander_damage', delta: 5,
    });
    expect(result).toEqual({ missingCommander: true });
  });

  it('returns { forbidden: true } when participationId does not belong to the match', async () => {
    // Match exists and is in_progress
    const matchChain = mockChainResolves([{ status: 'in_progress' }]);
    mockDb.select.mockReturnValueOnce(matchChain);

    // Participation not found
    const partChain = mockChainResolves([]);
    mockDb.select.mockReturnValueOnce(partChain);

    const result = await recordEvent({
      matchId: 'm1', participationId: 'wrong-p',
      eventType: 'life_change', delta: -3,
    });
    expect(result).toEqual({ forbidden: true });
  });

  const inMatch = [{ status: 'in_progress' }], seated = [{ id: 'p1' }];

  it('life_change: inserts MatchEvent and increments participation.life_total by delta', async () => {
    reads(inMatch, seated);
    const sent = inserts('ev1'), set = updates([]);
    const result = await recordEvent({ matchId: 'm1', participationId: 'p1', eventType: 'life_change', delta: 5 });
    expect(result).toMatchObject({ data: { id: 'ev1', eventType: 'life_change', delta: 5, isUndone: false } });
    expect(sent).toEqual([{ matchId: 'm1', participationId: 'p1', eventType: 'life_change', delta: 5, commanderIdSource: null, turnDurationSeconds: null, isUndone: false }]);
    expect(set).toEqual([{ lifeTotal: 'life_total + 5' }]);
  });

  it('life_change: inserts MatchEvent and decrements participation.life_total by |delta|', async () => {
    reads(inMatch, seated);
    inserts('ev2');
    const set = updates([]);
    const result = await recordEvent({ matchId: 'm1', participationId: 'p1', eventType: 'life_change', delta: -3 });
    expect(result).toMatchObject({ data: { delta: -3 } });
    expect(set).toEqual([{ lifeTotal: 'life_total + -3' }]);
  });

  it('poison_change: inserts MatchEvent and updates participation.poison_counters', async () => {
    reads(inMatch, seated);
    inserts('ev3');
    const set = updates([]);
    const result = await recordEvent({ matchId: 'm1', participationId: 'p1', eventType: 'poison_change', delta: 2 });
    expect('data' in result).toBe(true);
    expect(set).toEqual([{ poisonCounters: 'poison_counters + 2' }]);
  });

  it('commander_damage: inserts MatchEvent and updates JSONB commander_damage[commander_id], and the life it cost', async () => {
    reads(inMatch, seated);
    const sent = inserts('ev4'), set = updates([]);
    const result = await recordEvent({ matchId: 'm1', participationId: 'p1', eventType: 'commander_damage', delta: 7, commanderIdSource: 'cmd-x' });
    expect('data' in result).toBe(true);
    expect(sent[0].commanderIdSource).toBe('cmd-x');
    expect(Object.keys(set[0]).sort()).toEqual(['commanderDamage', 'lifeTotal']);
    expect(set[0].lifeTotal).toBe('life_total + -7');
    expect(flat(set[0].commanderDamage)).toContain('jsonb_build_object( cmd-x::text');
  });

  it('commander_damage: adds to existing JSONB key (accumulates across events)', async () => {
    reads(inMatch, seated);
    inserts('ev5');
    const set = updates([]);
    await recordEvent({ matchId: 'm1', participationId: 'p1', eventType: 'commander_damage', delta: 3, commanderIdSource: 'cmd-x' });
    // What is there already, or nothing, and this on top; the other commanders' damage stays.
    expect(flat(set[0].commanderDamage)).toMatch(/^commander_damage \|\| .*COALESCE\(\(commander_damage->>cast\(cmd-x as text\)\)::int, 0\) \+ 3/);
  });

  it('a participation update that fails is told to the caller, after the MatchEvent was written (no transactions on Neon HTTP)', async () => {
    reads(inMatch, seated);
    const sent = inserts('ev-fail');
    mockDb.update.mockReturnValueOnce(failing('DB write failed'));
    await expect(recordEvent({ matchId: 'm1', participationId: 'p1', eventType: 'life_change', delta: -5 })).rejects.toThrow('DB write failed');
    expect(sent).toHaveLength(1);
  });
});

// ─── undoLastEvent ────────────────────────────────────────────────────────────

describe('undoLastEvent', () => {
  it('returns { notFound: true } for a non-existent matchId', async () => {
    const chain = mockChainResolves([]);
    mockDb.select.mockReturnValueOnce(chain);

    const result = await undoLastEvent('nonexistent');
    expect(result).toEqual({ notFound: true });
  });

  it('returns { noEvents: true } when all events are already is_undone=true', async () => {
    // Match exists
    const matchChain = mockChainResolves([{ status: 'in_progress' }]);
    mockDb.select.mockReturnValueOnce(matchChain);

    // No non-undone events
    const eventChain = mockChainResolves([]);
    mockDb.select.mockReturnValueOnce(eventChain);

    const result = await undoLastEvent('m1');
    expect(result).toEqual({ noEvents: true });
  });

  const inMatch = [{ status: 'in_progress' }];
  const event = (over: Record<string, unknown> = {}) => ({ id: 'ev1', participationId: 'p1', eventType: 'life_change', delta: -5, isUndone: false, commanderIdSource: null, debounceGroupId: null, createdAt: '2026-12-02T20:00:00.000Z', ...over });
  /** One press of Undo: the match, its newest events, the match again, then the event is marked and the counters go back. */
  const undoing = (e: ReturnType<typeof event>) => { reads(inMatch, [e], inMatch); return updates([{ ...e, isUndone: true }], []); };

  it('marks the most recent non-undone event as is_undone=true', async () => {
    const set = undoing(event());
    const result = await undoLastEvent('m1');
    expect(result).toMatchObject({ data: { id: 'ev1', isUndone: true } });
    expect(set[0]).toEqual({ isUndone: true });
  });

  it('reverts participation.life_total by -delta for life_change undo', async () => {
    const set = undoing(event());
    await undoLastEvent('m1');
    expect(set).toEqual([{ isUndone: true }, { lifeTotal: 'life_total + 5' }]);
  });

  it('reverts participation.poison_counters for poison_change undo', async () => {
    const set = undoing(event({ eventType: 'poison_change', delta: 3 }));
    await undoLastEvent('m1');
    expect(set[1]).toEqual({ poisonCounters: 'poison_counters + -3' });
  });

  it('reverts participation.commander_damage JSONB key for commander_damage undo, and the life it cost', async () => {
    const set = undoing(event({ eventType: 'commander_damage', delta: 7, commanderIdSource: 'cmd-x' }));
    await undoLastEvent('m1');
    expect(set[1].lifeTotal).toBe('life_total + 7');
    expect(flat(set[1].commanderDamage)).toContain('::int, 0) + -7)');
  });

  it('repeated undo N times: all events undone, participation back to initial state', async () => {
    const back: any[] = [];
    for (const e of [event({ id: 'ev2', delta: 4 }), event()]) {
      const set = undoing(e);
      expect('data' in (await undoLastEvent('m1'))).toBe(true);
      back.push(set[1].lifeTotal);
    }
    // +4 and −5 were written: both are taken back, the newest first.
    expect(back).toEqual(['life_total + -4', 'life_total + 5']);
    reads(inMatch, []);
    expect(await undoLastEvent('m1')).toEqual({ noEvents: true });
  });

  it('a revert that fails is told to the caller, after the event was marked undone (no transactions on Neon HTTP)', async () => {
    reads(inMatch, [event()], inMatch);
    const set = updates([{ ...event(), isUndone: true }]);
    mockDb.update.mockReturnValueOnce(failing('Snapshot revert failed'));
    await expect(undoLastEvent('m1')).rejects.toThrow('Snapshot revert failed');
    expect(set).toEqual([{ isUndone: true }]);
  });
});

// ─── useEventLog — formatEvent (pure helper) ──────────────────────────────────

// We test the formatEvent logic by importing from useEventLog
// Since formatEvent is not exported directly, we test via the useEventLog hook

describe('formatEvent (useEventLog)', () => {
  // Import renderHook at describe scope to avoid hook registration issues inside tests
  const { renderHook } = require('@testing-library/react-native');
  const { useEventLog } = require('@/hooks/useEventLog');

  // The log speaks the player's language, so the words come from the real English file.
  beforeAll(async () => {
    const i18n = require('i18next');
    await i18n.use(require('react-i18next').initReactI18next).init({
      lng: 'en',
      resources: { en: { translation: require('@/locales/en.json') } },
      interpolation: { escapeValue: false },
    });
  });

  const makeParticipations = () => [
    {
      id: 'p1',
      player: { id: 'pl1', name: 'Alice' },
      commander: { id: 'cmd1', name: 'Atraxa', colors: ['W', 'U', 'B', 'G'], isPartner: false },
      commander2: null,
    },
    {
      id: 'p2',
      player: { id: 'pl2', name: 'Bob' },
      commander: { id: 'cmd2', name: 'Krenko', colors: ['R'], isPartner: false },
      commander2: null,
    },
  ] as any[];

  it('life_change +5: returns "PlayerName: +5 life"', () => {
    const events = [{ id: 'e1', participationId: 'p1', eventType: 'life_change', delta: 5, isUndone: false, createdAt: new Date() }];
    const { result } = renderHook(() => useEventLog(events, makeParticipations()));
    expect(result.current.formatted[0].description).toBe('Alice: +5 life');
  });

  it('life_change -3: returns "PlayerName: -3 life"', () => {
    const events = [{ id: 'e2', participationId: 'p1', eventType: 'life_change', delta: -3, isUndone: false, createdAt: new Date() }];
    const { result } = renderHook(() => useEventLog(events, makeParticipations()));
    expect(result.current.formatted[0].description).toBe('Alice: −3 life');
  });

  it('poison_change +2: returns "PlayerName: +2 poison"', () => {
    const events = [{ id: 'e3', participationId: 'p1', eventType: 'poison_change', delta: 2, isUndone: false, createdAt: new Date() }];
    const { result } = renderHook(() => useEventLog(events, makeParticipations()));
    expect(result.current.formatted[0].description).toBe('Alice: +2 poison');
  });

  it('commander_damage +7: returns "PlayerName: +7 from CommanderName"', () => {
    const events = [{ id: 'e4', participationId: 'p1', eventType: 'commander_damage', delta: 7, commanderIdSource: 'cmd2', isUndone: false, createdAt: new Date() }];
    const { result } = renderHook(() => useEventLog(events, makeParticipations()));
    expect(result.current.formatted[0].description).toBe('Alice: +7 from Krenko');
  });

  it('commander_damage with unknown commander_id_source: falls back to "?"', () => {
    const events = [{ id: 'e5', participationId: 'p1', eventType: 'commander_damage', delta: 3, commanderIdSource: 'unknown-cmd', isUndone: false, createdAt: new Date() }];
    const { result } = renderHook(() => useEventLog(events, makeParticipations()));
    expect(result.current.formatted[0].description).toBe('Alice: +3 from ?');
  });

  it('unknown participationId: falls back to "?"', () => {
    const events = [{ id: 'e6', participationId: 'unknown-p', eventType: 'life_change', delta: 1, isUndone: false, createdAt: new Date() }];
    const { result } = renderHook(() => useEventLog(events, makeParticipations()));
    expect(result.current.formatted[0].description).toBe('?: +1 life');
  });
});

// ─── useDebounce ─────────────────────────────────────────────────────────────

describe('useDebounce', () => {
  let renderHookFn: any;
  let actFn: any;

  beforeAll(() => {
    const rtl = require('@testing-library/react-native');
    renderHookFn = rtl.renderHook;
    actFn = rtl.act;
  });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('fires callback once after delay with the last triggered value', () => {
    const { useDebounce } = require('@/hooks/useDebounce');
    const callback = jest.fn();
    const { result } = renderHookFn(() => useDebounce(callback, 500));

    actFn(() => { result.current.trigger(42); });
    expect(callback).not.toHaveBeenCalled();

    actFn(() => { jest.advanceTimersByTime(500); });
    expect(callback).toHaveBeenCalledWith(42);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('does not fire callback when cancel() is called before delay expires', () => {
    const { useDebounce } = require('@/hooks/useDebounce');
    const callback = jest.fn();
    const { result } = renderHookFn(() => useDebounce(callback, 500));

    actFn(() => { result.current.trigger(42); });
    actFn(() => { result.current.cancel(); });
    actFn(() => { jest.advanceTimersByTime(600); });

    expect(callback).not.toHaveBeenCalled();
  });

  it('flush() fires the callback immediately with pending value', () => {
    const { useDebounce } = require('@/hooks/useDebounce');
    const callback = jest.fn();
    const { result } = renderHookFn(() => useDebounce(callback, 500));

    actFn(() => { result.current.trigger(99); });
    actFn(() => { result.current.flush(); });

    expect(callback).toHaveBeenCalledWith(99);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('flush() does nothing if no pending value', () => {
    const { useDebounce } = require('@/hooks/useDebounce');
    const callback = jest.fn();
    const { result } = renderHookFn(() => useDebounce(callback, 500));

    actFn(() => { result.current.flush(); });

    expect(callback).not.toHaveBeenCalled();
  });

  it('accumulates via trigger: last trigger value wins on flush', () => {
    const { useDebounce } = require('@/hooks/useDebounce');
    const callback = jest.fn();
    const { result } = renderHookFn(() => useDebounce(callback, 500));

    actFn(() => {
      result.current.trigger(1);
      result.current.trigger(2);
      result.current.trigger(3);
    });

    actFn(() => { result.current.flush(); });

    expect(callback).toHaveBeenCalledWith(3);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('cleanup on unmount: calls callback with pending value to avoid data loss', () => {
    const { useDebounce } = require('@/hooks/useDebounce');
    const callback = jest.fn();
    const { result, unmount } = renderHookFn(() => useDebounce(callback, 500));

    actFn(() => { result.current.trigger(77); });

    unmount();

    expect(callback).toHaveBeenCalledWith(77);
  });
});
