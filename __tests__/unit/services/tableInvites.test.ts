/**
 * "X started a table with you": who gets an invite, who does not, the words, dedupe, dead tokens,
 * the missing table (migration 0021 not applied), and the push-devices route.
 *
 * The database is a Drizzle pg-proxy whose answers the test chooses by the SQL it sees, so the
 * real mockQueries are built and checked. The push endpoint is a fake: nothing is ever sent.
 */
type Query = { sql: string; params: unknown[] };
const mockQueries: Query[] = [];
let mockAnswer: (q: Query) => unknown[][] | Error = () => [];

jest.mock('@/services/db', () => {
  const { drizzle } = jest.requireActual('drizzle-orm/pg-proxy');
  return {
    db: drizzle(async (sql: string, params: unknown[]) => {
      const q = { sql, params };
      mockQueries.push(q);
      const r = mockAnswer(q);
      if (r instanceof Error) throw r;
      return { rows: r };
    }),
  };
});
jest.mock('@/services/auth', () => ({ getAuth: jest.fn() }));

import { getAuth } from '@/services/auth';
import { tableFromNotification } from '@/services/push';
import {
  inviteMessage,
  inviteRecipients,
  inviteText,
  postInvites,
  sendTableInvites,
  type InviteMessage,
} from '@/services/tableInvites';
import { isMissingPushTable, pruneStaleDevices, registerDevice, unregisterDevice } from '@/services/pushDevices';
import { DELETE as deleteRoute, POST as postRoute } from '@/app/api/push-devices+api';

jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

const MATCH = '3825a377-c05c-45a2-afff-2a4bd1eccc11';
const ALICE = 'user_alice'; // the creator
const BOB = 'user_bob';
const CARL = 'user_carl';
const T_BOB = 'ExponentPushToken[bobbobbobbob]';
const T_CARL = 'ExponentPushToken[carlcarlcarl]';

function missingTable() {
  const cause = Object.assign(new Error('relation "push_devices" does not exist'), { code: '42P01' });
  return Object.assign(new Error('Failed query: select ... from "push_devices"'), { cause });
}

/** A fake Expo endpoint: records what it was given and answers with `tickets`. */
function fakeExpo(tickets: (to: string) => { status: string; details?: { error?: string } }) {
  const calls: InviteMessage[][] = [];
  const post = jest.fn(async (_url: string, init: RequestInit) => {
    const msgs = JSON.parse(String(init.body)) as InviteMessage[];
    calls.push(msgs);
    return new Response(JSON.stringify({ data: msgs.map((m) => tickets(m.to)) }), { status: 200 });
  });
  return { post, calls };
}

const devicesRows = () => [
  [BOB, T_BOB, 'en'],
  [CARL, T_CARL, 'es'],
];

beforeEach(() => {
  mockQueries.length = 0;
  mockAnswer = (q) => (q.sql.includes('from "push_devices"') ? devicesRows() : []);
});

describe('who is invited', () => {
  it('never the creator, never a seat without an account, each account once', () => {
    expect(inviteRecipients([ALICE, BOB, null, undefined, BOB, CARL], ALICE, new Set())).toEqual([BOB, CARL]);
  });
  it('not someone the creator invited a moment ago', () => {
    expect(inviteRecipients([ALICE, BOB, CARL], ALICE, new Set([CARL]))).toEqual([BOB]);
  });
});

describe('the words', () => {
  it('name the inviter only, in the recipient language', () => {
    expect(inviteText('en', 'Gabo')).toEqual({ title: 'Gabo started a table with you', body: 'Tap to take your seat.' });
    expect(inviteText('es', 'Gabo')).toEqual({ title: 'Gabo empezó una mesa contigo', body: 'Toca para sentarte.' });
  });
  it('a tap opens that table (the same routing as "your turn")', () => {
    const m = inviteMessage(MATCH, { userId: BOB, token: T_BOB, locale: 'en' }, 'Gabo');
    expect(tableFromNotification(m.data)).toBe(MATCH);
    expect(m.data.url).toBe(`/table/live/${MATCH}`);
    expect(m.collapseId).toBe(`invite-${MATCH}`);
    expect(JSON.stringify(m)).not.toMatch(/deck|card/i);
  });
});

describe('sendTableInvites', () => {
  it('sends one invite per invited phone, in its language, and none to the creator', async () => {
    const expo = fakeExpo(() => ({ status: 'ok' }));
    const r = await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB, CARL], post: expo.post });
    expect(r.sent).toBe(2);
    expect(expo.post).toHaveBeenCalledTimes(1);
    const [msgs] = expo.calls;
    expect(msgs.map((m) => [m.to, m.title])).toEqual([
      [T_BOB, 'Gabo started a table with you'],
      [T_CARL, 'Gabo empezó una mesa contigo'],
    ]);
    // The device query asks for the invitees only, with the switch on.
    const deviceQuery = mockQueries.find((q) => q.sql.includes('from "push_devices"'))!;
    expect(deviceQuery.sql).toContain('"table_invites" =');
    expect(deviceQuery.params).toEqual(expect.arrayContaining([BOB, CARL, true]));
    expect(deviceQuery.params).not.toContain(ALICE);
  });

  it('sends nothing when the creator sits alone with no other account', async () => {
    const expo = fakeExpo(() => ({ status: 'ok' }));
    expect((await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, null], post: expo.post })).sent).toBe(0);
    expect(expo.post).not.toHaveBeenCalled();
    expect(mockQueries).toHaveLength(0);
  });

  it('sends nothing when no invitee has a phone with invites on (switch off or no token)', async () => {
    mockAnswer = () => [];
    const expo = fakeExpo(() => ({ status: 'ok' }));
    expect((await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB], post: expo.post })).sent).toBe(0);
    expect(expo.post).not.toHaveBeenCalled();
  });

  it('skips a player the same creator invited to another table in the last minutes (re-creation)', async () => {
    mockAnswer = (q) => {
      if (q.sql.includes('from "push_devices"')) return devicesRows();
      if (q.sql.includes('from "matches"')) return [[CARL]];
      return [];
    };
    const expo = fakeExpo(() => ({ status: 'ok' }));
    await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB, CARL], post: expo.post });
    expect(expo.calls[0].map((m) => m.to)).toEqual([T_BOB]);
    const recent = mockQueries.find((q) => q.sql.includes('from "matches"'))!;
    // This table itself never counts as "already invited".
    expect(recent.sql).toContain('"matches"."id" <>');
    expect(recent.params).toContain(MATCH);
  });

  it('deletes a token Expo says is dead', async () => {
    const expo = fakeExpo((to) => (to === T_CARL ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' }));
    const r = await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB, CARL], post: expo.post });
    expect(r.sent).toBe(1);
    const del = mockQueries.find((q) => q.sql.startsWith('delete from "push_devices"'))!;
    expect(del.params).toEqual([T_CARL]);
  });

  it('is silently off before migration 0021, and never logs a token', async () => {
    const spies = [jest.spyOn(console, 'error').mockImplementation(() => {}), jest.spyOn(console, 'warn').mockImplementation(() => {}), jest.spyOn(console, 'log').mockImplementation(() => {})];
    mockAnswer = () => missingTable();
    const expo = fakeExpo(() => ({ status: 'ok' }));
    expect((await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB], post: expo.post })).sent).toBe(0);
    expect(expo.post).not.toHaveBeenCalled();
    // A failing endpoint is not fatal either.
    mockAnswer = (q) => (q.sql.includes('from "push_devices"') ? devicesRows() : []);
    await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB], post: async () => { throw new Error(`boom ${T_BOB}`); } });
    const logged = spies.flatMap((s) => s.mock.calls.flat().map(String)).join('\n');
    expect(logged).not.toMatch(/PushToken\[/);
    spies.forEach((s) => s.mockRestore());
  });

  it('PUSH_OFF sends nothing', async () => {
    process.env.PUSH_OFF = 'true';
    const expo = fakeExpo(() => ({ status: 'ok' }));
    await sendTableInvites({ matchId: MATCH, creatorUserId: ALICE, inviterName: 'Gabo', seatUserIds: [ALICE, BOB], post: expo.post });
    delete process.env.PUSH_OFF;
    expect(expo.post).not.toHaveBeenCalled();
  });

  it('postInvites with a non-2xx response counts nothing', async () => {
    const r = await postInvites([inviteMessage(MATCH, { userId: BOB, token: T_BOB, locale: 'en' }, 'G')], async () => new Response('no', { status: 500 }));
    expect(r).toEqual({ sent: 0, dead: [] });
  });
});

describe('push devices', () => {
  it('upserts by token (another account signing in on the phone takes it over)', async () => {
    expect(await registerDevice(BOB, { token: T_BOB, locale: 'es', tableInvites: true })).toBe(true);
    expect(mockQueries[0].sql).toMatch(/insert into "push_devices".*on conflict \("token"\) do update set "user_id" =/);
  });
  it('register says stored:false before the migration, instead of failing', async () => {
    mockAnswer = () => missingTable();
    expect(await registerDevice(BOB, { token: T_BOB, locale: 'en', tableInvites: true })).toBe(false);
    expect(isMissingPushTable(missingTable())).toBe(true);
    expect(isMissingPushTable(new Error('other'))).toBe(false);
  });
  it('sign-out deletes only this user\'s row for this token', async () => {
    await unregisterDevice(BOB, T_BOB);
    expect(mockQueries[0].sql).toMatch(/delete from "push_devices" where \("push_devices"."user_id" = \$1 and "push_devices"."token" = \$2\)/);
    expect(mockQueries[0].params).toEqual([BOB, T_BOB]);
  });
  it('prunes phones not opened for 30 days', async () => {
    const now = new Date('2026-12-31T00:00:00Z');
    await pruneStaleDevices(now);
    expect(mockQueries[0].sql).toContain('"last_seen_at" <');
    expect(String(mockQueries[0].params[0])).toContain('2026-12-01');
  });
});

describe('/api/push-devices', () => {
  const req = (method: string, body: unknown) => new Request('http://x/api/push-devices', { method, body: JSON.stringify(body) });
  beforeEach(() => (getAuth as jest.Mock).mockResolvedValue({ userId: BOB }));

  it('needs a session', async () => {
    (getAuth as jest.Mock).mockResolvedValue({ userId: null });
    expect((await postRoute(req('POST', { token: T_BOB }))).status).toBe(401);
  });
  it('refuses a malformed token', async () => {
    expect((await postRoute(req('POST', { token: 'hello' }))).status).toBe(400);
  });
  it('answers 200 stored:false before the migration (never 500)', async () => {
    mockAnswer = () => missingTable();
    const res = await postRoute(req('POST', { token: T_BOB, locale: 'en', table_invites: true }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.stored).toBe(false);
    expect((await deleteRoute(req('DELETE', { token: T_BOB }))).status).toBe(200);
  });
  it('stores the phone for the signed-in user', async () => {
    const res = await postRoute(req('POST', { token: T_BOB, locale: 'es', table_invites: true }));
    expect((await res.json()).data.stored).toBe(true);
    expect(mockQueries[0].params).toEqual(expect.arrayContaining([BOB, T_BOB, 'es']));
  });
});
