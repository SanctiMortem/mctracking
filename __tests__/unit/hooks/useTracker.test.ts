/** The live tracker against a server that goes away and comes back. */
const mockGetToken = jest.fn(async () => 'token');
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: mockGetToken }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));

import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { useTracker } from '@/hooks/useTracker';
import { apiFetch } from '@/services/api';

const mockApi = apiFetch as jest.Mock;
const ANA = 'ana';
const BEN = 'ben';

/** A tiny server: counters, events, group ids, and a switch for the signal. */
function server() {
  const s = {
    online: true,
    life: { ana: 40, ben: 40 } as Record<string, number>,
    events: [] as Record<string, any>[],
    writes: 0,
  };
  let clock = 0;
  const event = (e: Record<string, any>) => {
    const row = {
      id: `e${s.events.length + 1}`, isUndone: false, commanderIdSource: null, turnDurationSeconds: null,
      createdAt: new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString(), ...e,
    };
    s.events.push(row);
    return row;
  };
  const apply = (e: Record<string, any>, sign: number) => {
    if (e.eventType === 'life_change') s.life[e.participationId] += sign * e.delta;
    if (e.eventType === 'commander_damage') s.life[e.participationId] -= sign * e.delta;
  };
  const live = () => s.events.filter((e) => !e.isUndone);
  const parts = () => ['ana', 'ben'].map((id) => ({
    id, playerId: id, lifeTotal: s.life[id], poisonCounters: 0, commanderDamage: {}, player: { name: id },
  }));
  mockApi.mockImplementation(async (path: string, method: string, body: any) => {
    if (!s.online) throw new TypeError('Network request failed');
    if (path.includes('/sync')) {
      const l = live();
      const last = l[l.length - 1];
      return { success: true, data: {
        status: 'in_progress', participations: parts(), turnCounts: {}, elapsed: {}, lastActorId: null,
        lastTurnPassedAt: null, deadParticipationIds: l.filter((e) => e.eventType === 'player_died').map((e) => e.participationId),
        undoableEventCount: l.length,
        ...(last ? { undoTarget: l.filter((e) => e.debounceGroupId === last.debounceGroupId) } : {}),
        syncedAt: new Date().toISOString(),
      } };
    }
    if (path.includes('/undo')) {
      const undone = live().filter((e) => body.event_ids.includes(e.id));
      undone.forEach((e) => { e.isUndone = true; apply(e, -1); });
      return { success: true, data: { undone, alreadyUndone: [], unknown: [] } };
    }
    if (method === 'POST') {
      s.writes++;
      const have = s.events.filter((e) => e.debounceGroupId === body.debounce_group_id);
      if (have.length) return { success: true, data: body.changes ? have : have[0] };
      if (body.event_type === 'player_revived') {
        live().forEach((e) => { if (e.eventType === 'player_died' && e.participationId === body.participation_id) e.isUndone = true; });
        Object.assign(body, { event_type: 'life_change', delta: 0 });
      }
      const rows = (body.changes ?? [body]).map((c: any) => event({
        participationId: body.participation_id, eventType: c.event_type, delta: c.delta,
        commanderIdSource: c.commander_id_source ?? null, debounceGroupId: body.debounce_group_id,
      }));
      rows.forEach((e: any) => apply(e, 1));
      return { success: true, data: body.changes ? rows : rows[0] };
    }
    return { success: true, data: { match: { id: 'm', status: 'in_progress' }, participations: parts(), result: null, events: s.events.map((e) => ({ ...e })) } };
  });
  return { ...{ s }, event, apply, live };
}

const advance = async (ms: number) => {
  for (let left = ms; left > 0; left -= 200) {
    await act(async () => {
      jest.advanceTimersByTime(Math.min(200, left));
      for (let i = 0; i < 12; i++) await Promise.resolve();
    });
  }
};

let n = 0;
async function open(matchId = `match-${++n}`) {
  const view = renderHook(() => useTracker(matchId));
  await advance(200);
  const life = (id: string) => view.result.current.participations.find((p) => p.id === id)!.lifeTotal;
  // A plain object: a spread would freeze the getter at its first value.
  return { unmount: view.unmount, life, matchId, get now() { return view.result.current; } };
}

beforeEach(() => {
  jest.useFakeTimers();
  // The tracker only polls while someone is looking.
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

it('a change made without signal stays, says so, and is saved when it returns', async () => {
  const { s } = server();
  const h = await open();
  s.online = false;
  act(() => h.now.applyLifeChange(ANA, -5));
  await advance(12_000);
  expect(h.life(ANA)).toBe(35);
  expect(h.now.unsavedCount).toBe(1);
  expect(s.life.ana).toBe(40);

  s.online = true;
  await advance(13_000);
  expect(h.life(ANA)).toBe(35);
  expect(s.life.ana).toBe(35);
  expect(h.now.unsavedCount).toBe(0);
  h.unmount();
});

it('other players keep syncing while one has an unsent change', async () => {
  const { s } = server();
  const h = await open();
  const real = mockApi.getMockImplementation()!;
  mockApi.mockImplementation((p: string, m: string, b: any) =>
    m === 'POST' ? Promise.reject(new TypeError('Network request failed')) : real(p, m, b));
  act(() => h.now.applyLifeChange(ANA, -5));
  s.life.ben = 31;
  await advance(9000);
  expect(h.life(ANA)).toBe(35);
  expect(h.life(BEN)).toBe(31);
  h.unmount();
});

it('says what Undo takes back: taps being entered, then unsent, then saved', async () => {
  const { s } = server();
  const h = await open();
  expect(h.now.nextUndo).toEqual([]);
  act(() => { h.now.applyLifeChange(ANA, -1); h.now.applyLifeChange(ANA, -1); });
  expect(h.now.nextUndo).toMatchObject([{ participationId: ANA, delta: -2 }]);
  await advance(2000);
  expect(s.life.ana).toBe(38);
  act(() => { void h.now.recordEvent({ participationId: BEN, eventType: 'turn_passed' }); });
  expect(h.now.nextUndo).toMatchObject([{ participationId: BEN, eventType: 'turn_passed' }]);
  await advance(1000);
  let undone: any;
  act(() => { undone = h.now.undoLastEvent(); });
  expect(undone).toMatchObject([{ participationId: BEN, eventType: 'turn_passed' }]);
  expect(h.now.nextUndo).toMatchObject([{ participationId: ANA, delta: -2 }]);
  act(() => { h.now.undoLastEvent(); });
  expect(h.life(ANA)).toBe(40);
  await advance(6000);
  expect(s.life.ana).toBe(40);
  expect(h.life(ANA)).toBe(40);
  expect(h.now.nextUndo).toEqual([]);
  h.unmount();
});

it('undo works without signal, for saved and unsaved changes', async () => {
  const { s } = server();
  const h = await open();
  act(() => h.now.applyLifeChange(ANA, -3));
  await advance(1000);
  s.online = false;
  act(() => h.now.applyLifeChange(BEN, -4));
  await advance(3000);
  act(() => { h.now.undoLastEvent(); });
  act(() => { h.now.undoLastEvent(); });
  expect([h.life(ANA), h.life(BEN)]).toEqual([40, 40]);
  s.online = true;
  await advance(20_000);
  expect(s.life).toEqual({ ana: 40, ben: 40 });
  expect([h.life(ANA), h.life(BEN)]).toEqual([40, 40]);
  h.unmount();
});

it('leaving and reopening the tracker keeps unsent changes on screen', async () => {
  const { s } = server();
  const h = await open();
  const real = mockApi.getMockImplementation()!;
  mockApi.mockImplementation((p: string, m: string, b: any) =>
    m === 'POST' ? Promise.reject(new TypeError('Network request failed')) : real(p, m, b));
  act(() => h.now.applyLifeChange(ANA, -5));
  act(() => { void h.now.recordEvent({ participationId: BEN, eventType: 'player_died' }); });
  await advance(2000);
  h.unmount();
  const again = await open(h.matchId);
  expect(again.life(ANA)).toBe(35);
  expect(again.now.events.some((e) => e.eventType === 'player_died' && !e.isUndone)).toBe(true);
  mockApi.mockImplementation(real);
  await advance(13_000);
  expect(s.life.ana).toBe(35);
  expect(again.life(ANA)).toBe(35);
  again.unmount();
});

it('a poll sent before a death was saved does not speak for deaths', async () => {
  server();
  const h = await open();
  await advance(4200);
  expect(h.now.syncCovers('player_died')).toBe(true);
  act(() => { void h.now.recordEvent({ participationId: BEN, eventType: 'player_died' }); });
  expect(h.now.syncCovers('player_died')).toBe(false);
  await advance(1000);
  expect(h.now.syncCovers('player_died')).toBe(false);
  await advance(4200);
  expect(h.now.syncCovers('player_died')).toBe(true);
  expect(h.now.remoteSync?.deadParticipationIds).toEqual([BEN]);
  h.unmount();
});

it('what another phone undid is not offered again', async () => {
  const { live, apply } = server();
  const h = await open();
  act(() => h.now.applyLifeChange(ANA, -3));
  await advance(1000);
  act(() => h.now.applyLifeChange(BEN, -4));
  await advance(1000);
  const last = live()[1];
  last.isUndone = true;
  apply(last, -1);
  await advance(8000);
  expect(h.life(BEN)).toBe(40);
  expect(h.now.nextUndo).toMatchObject([{ participationId: ANA, delta: -3 }]);
  h.unmount();
});

it('lowering commander damage gives the life back, never past 0', async () => {
  server();
  const h = await open();
  act(() => h.now.applyCommanderDamage(ANA, 'krenko', 7));
  expect(h.life(ANA)).toBe(33);
  act(() => h.now.applyCommanderDamage(ANA, 'krenko', -10));
  expect(h.life(ANA)).toBe(40);
  expect(h.now.participations[0].commanderDamage).toEqual({ krenko: 0 });
  h.unmount();
});

describe('a dead player comes back', () => {
  const deaths = (s: { events: Record<string, any>[] }) =>
    s.events.filter((e) => e.eventType === 'player_died' && !e.isUndone).length;

  it('right after the tap it was a mistake: the death is taken back and nothing else is logged', async () => {
    const { s, live } = server();
    const h = await open();
    act(() => void h.now.recordEvent({ participationId: ANA, eventType: 'player_died' }));
    await advance(2000);
    act(() => h.now.revive(ANA));
    await advance(1000);
    expect(deaths(s)).toBe(0);
    expect(live()).toHaveLength(0);
  });

  it('later it is a comeback: logged, the changes since stay, and Undo names it', async () => {
    const { s, live } = server();
    const h = await open();
    act(() => void h.now.recordEvent({ participationId: ANA, eventType: 'player_died' }));
    await advance(1000);
    act(() => h.now.applyLifeChange(BEN, -7));
    await advance(20_000);
    act(() => h.now.revive(ANA));
    await advance(1000);
    expect(deaths(s)).toBe(0);
    expect(s.life.ben).toBe(33);
    expect(live().map((e) => [e.eventType, e.delta])).toEqual([['life_change', -7], ['life_change', 0]]);
    expect(h.now.nextUndo).toEqual([expect.objectContaining({ participationId: ANA, eventType: 'life_change', delta: 0 })]);
  });

  it('without signal it waits its turn behind the death, and Undo never offers that death again', async () => {
    const { s } = server();
    const h = await open();
    s.online = false;
    act(() => void h.now.recordEvent({ participationId: ANA, eventType: 'player_died' }));
    await advance(15_000);
    act(() => h.now.revive(ANA));
    await advance(1000);
    s.online = true;
    await advance(12_000);
    expect(deaths(s)).toBe(0);
    let undone: { eventType: string }[] = [];
    act(() => { undone = h.now.undoLastEvent(); });
    expect(undone).toEqual([expect.objectContaining({ eventType: 'life_change', delta: 0 })]);
    await advance(1000);
    act(() => { undone = h.now.undoLastEvent(); });
    expect(undone).toEqual([]);
  });
});

describe('how often it asks', () => {
  /** The same tiny server, answering like one that knows versions. */
  function versioned() {
    const h = server();
    const plain = mockApi.getMockImplementation()!;
    const asked: string[] = [];
    const now = { status: 'in_progress' };
    mockApi.mockImplementation(async (path: string, method: string, body: any) => {
      const res = await plain(path, method, body);
      if (!path.includes('/sync')) return res;
      asked.push(path);
      const { syncedAt, ...state } = { ...res.data, status: now.status };
      const version = JSON.stringify(state).length + ':' + h.s.events.map((e) => e.isUndone).join();
      if (path.endsWith(`since=${version}`)) return { success: true, data: { unchanged: true, version, syncedAt } };
      return { success: true, data: { ...state, syncedAt, version } };
    });
    return { ...h, asked, now };
  }

  it('names the state it has, and still adopts it after a change of its own', async () => {
    const { asked } = versioned();
    const h = await open();
    await advance(8400);
    expect(asked[0]).not.toContain('since=');
    expect(asked[1]).toContain('since=');
    const first = h.now.remoteSyncRequestedAtMs;
    await advance(4200);
    // "Unchanged" is news too: the state is confirmed as of now.
    expect(h.now.remoteSync?.participations).toHaveLength(2);
    expect(h.now.remoteSyncRequestedAtMs).toBeGreaterThan(first);
    h.unmount();
  });

  it('slows down while nothing happens; a tap, or a change elsewhere, brings the pace back', async () => {
    const { asked, event, apply } = versioned();
    const h = await open();
    await advance(5 * 60_000);
    const count = async (ms: number) => { const n = asked.length; await advance(ms); return asked.length - n; };
    expect(await count(60_000)).toBeLessThanOrEqual(7);
    act(() => h.now.applyLifeChange(ANA, -1));
    expect(await count(60_000)).toBeGreaterThanOrEqual(13);
    await advance(5 * 60_000);
    apply(event({ participationId: BEN, eventType: 'life_change', delta: -5, debounceGroupId: 'other' }), 1);
    await advance(11_000);
    expect(h.life(BEN)).toBe(35);
    expect(await count(60_000)).toBeGreaterThanOrEqual(13);
    h.unmount();
  });

  it('stops once the match has ended', async () => {
    const { asked, now } = versioned();
    const h = await open();
    await advance(4400);
    now.status = 'completed';
    await advance(4400);
    expect(h.now.match?.status).toBe('completed');
    const n = asked.length;
    await advance(60_000);
    expect(asked).toHaveLength(n);
    h.unmount();
  });
});
