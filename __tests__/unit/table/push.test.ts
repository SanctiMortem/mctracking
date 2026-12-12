/**
 * Push for live table games (table-server/src/push.ts): whom the table waits on, whether and when
 * to notify, the words, and the sender's handling of Expo's answers.
 */
import type { TableState } from '@/game/types';
import {
  DELAY_MS,
  RATE_MS,
  decidePush,
  expoMessage,
  expoSender,
  parseRegistration,
  pushText,
  trackWait,
  waitOf,
  type PushInput,
  type SeatPush,
  type TrackedWait,
} from '@/table-server/src/push';

const TOKEN = 'ExponentPushToken[abcdefghijklmnop]';
const REG: SeatPush = { token: TOKEN, locale: 'en', enabled: true };

/** A table with just what waitOf reads. */
function table(over: Partial<TableState> & { rules?: unknown } = {}): TableState {
  return {
    phase: 'playing',
    turn: 3,
    activeSeat: 0,
    step: 'main1',
    players: [{ seat: 0, name: 'Gabo' }, { seat: 1, name: 'Ana' }, { seat: 2, name: 'Leo' }],
    ...over,
  } as unknown as TableState;
}

function snap(stack: Partial<{ priority: number | null; items: { id: string }[]; mustOrder: number[]; pendingTriggers: unknown[] }>, pending?: unknown) {
  return {
    v: 1,
    stack: { items: [], pendingTriggers: [], mustOrder: [], priority: 0, passed: [], activeSeat: 0, ...stack },
    overlay: {},
    notes: [],
    private: {},
    casts: {},
    ...(pending ? { pending } : {}),
  };
}

describe('waitOf: whom the table waits on', () => {
  it('nothing while hands are being kept', () => {
    expect(waitOf(table({ phase: 'mulligan' }))).toBeNull();
  });

  it('engine off: the active seat, once per turn', () => {
    const w = waitOf(table({ activeSeat: 1 }));
    expect(w).toMatchObject({ seat: 1, kind: 'turn', turn: 3 });
    expect(waitOf(table({ activeSeat: 1, turn: 4 }))!.key).not.toBe(w!.key);
  });

  it('engine on, your own turn and an empty stack: your turn (same wait across steps)', () => {
    const a = waitOf(table({ rules: snap({ priority: 0 }) }));
    const b = waitOf(table({ step: 'main2', rules: snap({ priority: 0 }) }));
    expect(a).toMatchObject({ seat: 0, kind: 'turn' });
    expect(b!.key).toBe(a!.key);
  });

  it('engine on, priority stopped on another seat: priority, a new wait for each stack item', () => {
    const a = waitOf(table({ rules: snap({ priority: 2, items: [{ id: 's1' }] }) }));
    const b = waitOf(table({ rules: snap({ priority: 2, items: [{ id: 's1' }, { id: 's2' }] }) }));
    expect(a).toMatchObject({ seat: 2, kind: 'priority' });
    expect(b!.key).not.toBe(a!.key);
  });

  it('a question for a seat wins over priority; blockers for the defending seat', () => {
    expect(waitOf(table({ rules: snap({ priority: 0 }, { kind: 'targets', seat: 1, itemId: 'x', slot: 't0', text: 'Choose a target' }) })))
      .toMatchObject({ seat: 1, kind: 'question' });
    expect(waitOf(table({ step: 'declare_attackers', rules: snap({ priority: null }, { kind: 'combat', seat: 2, text: 'Declare blockers', answers: [] }) })))
      .toMatchObject({ seat: 2, kind: 'blockers' });
    // Declaring attackers is the active player's own question.
    expect(waitOf(table({ rules: snap({ priority: null }, { kind: 'combat', seat: 0, text: 'Declare attackers', answers: [] }) })))
      .toMatchObject({ seat: 0, kind: 'question' });
  });

  it('triggers to order: the first seat that must order them', () => {
    expect(waitOf(table({ rules: snap({ priority: null, mustOrder: [2, 1], pendingTriggers: [{}, {}] }) }))).toMatchObject({ seat: 2, kind: 'question' });
    expect(waitOf(table({ rules: snap({ priority: null }) }))).toBeNull();
  });

  it('never a seat that lost', () => {
    const players = [{ seat: 0, name: 'Gabo' }, { seat: 1, name: 'Ana', lost: 'life' }];
    expect(waitOf(table({ players, rules: snap({ priority: 1, items: [{ id: 's' }] }) } as never))).toBeNull();
  });
});

describe('trackWait', () => {
  it('keeps the same wait (and its start) while the key is the same; a new key is a new epoch', () => {
    const w = { seat: 1, kind: 'priority' as const, turn: 3, key: 'k1' };
    const t1 = trackWait(null, w, 1000, 4)!;
    expect(t1).toMatchObject({ since: 1000, epoch: 5 });
    expect(trackWait(t1, { ...w }, 5000, 5)).toBe(t1);
    expect(trackWait(t1, { ...w, key: 'k2' }, 6000, 5)).toMatchObject({ since: 6000, epoch: 6 });
    expect(trackWait(t1, null, 7000, 5)).toBeNull();
  });
});

describe('decidePush: whether and when', () => {
  const wait = (over: Partial<TrackedWait> = {}): TrackedWait => ({ seat: 1, kind: 'priority', turn: 3, key: 'k', since: 0, epoch: 1, ...over });
  const input = (over: Partial<PushInput> = {}): PushInput => ({ now: DELAY_MS, wait: wait(), reg: REG, present: false, awaySince: undefined, last: undefined, ...over });

  it('turn change: "your turn" once the delay has passed', () => {
    expect(decidePush(input({ wait: wait({ kind: 'turn' }) }))).toEqual({ do: 'send', seat: 1, kind: 'turn' });
  });

  it('priority stop and question: sent after the delay, not before', () => {
    expect(decidePush(input({ now: DELAY_MS - 1 }))).toEqual({ do: 'later', at: DELAY_MS });
    expect(decidePush(input())).toMatchObject({ do: 'send', kind: 'priority' });
    expect(decidePush(input({ wait: wait({ kind: 'blockers' }) }))).toMatchObject({ do: 'send', kind: 'blockers' });
  });

  it('a quick auto-resolve sends nothing: the wait is gone before it is due', () => {
    expect(decidePush(input({ wait: null }))).toEqual({ do: 'nothing', why: 'no_wait' });
  });

  it('connected and in the foreground: nothing', () => {
    expect(decidePush(input({ present: true, now: 10 * DELAY_MS }))).toEqual({ do: 'nothing', why: 'present' });
  });

  it('just went to the background: waits the delay from then', () => {
    expect(decidePush(input({ now: 20_000, awaySince: 19_000 }))).toEqual({ do: 'later', at: 19_000 + DELAY_MS });
    expect(decidePush(input({ now: 19_000 + DELAY_MS, awaySince: 19_000 }))).toMatchObject({ do: 'send' });
  });

  it('one notification per wait', () => {
    expect(decidePush(input({ last: { at: 1, turn: 3, epoch: 1 } }))).toEqual({ do: 'nothing', why: 'sent' });
  });

  it('rate limit: a new wait within 30 s of the last push waits; a new turn does not', () => {
    const last = { at: 1000, turn: 3, epoch: 1 };
    const now = 1000 + RATE_MS - 5000;
    expect(decidePush(input({ now, wait: wait({ epoch: 2, since: 0 }), last }))).toEqual({ do: 'later', at: 1000 + RATE_MS });
    expect(decidePush(input({ now: 1000 + RATE_MS, wait: wait({ epoch: 2 }), last }))).toMatchObject({ do: 'send' });
    expect(decidePush(input({ now, wait: wait({ epoch: 2, kind: 'turn', turn: 4 }), last }))).toEqual({ do: 'send', seat: 1, kind: 'turn' });
  });

  it('the turn coming back to you later in the same turn says "waiting for you"', () => {
    const last = { at: 0, turn: 3, epoch: 1 };
    expect(decidePush(input({ now: RATE_MS + DELAY_MS, wait: wait({ kind: 'turn', epoch: 3, since: RATE_MS }), last }))).toMatchObject({ do: 'send', kind: 'priority' });
  });

  it('no token or notifications off: nothing', () => {
    expect(decidePush(input({ reg: undefined }))).toEqual({ do: 'nothing', why: 'no_token' });
    expect(decidePush(input({ reg: { ...REG, enabled: false } }))).toEqual({ do: 'nothing', why: 'off' });
  });
});

describe('words and registration', () => {
  it('English and Spanish, host in the title, no card names', () => {
    expect(pushText('turn', 'en', 'Gabo')).toEqual({ title: "Gabo's table", body: 'Your turn' });
    expect(pushText('blockers', 'es', 'Gabo')).toEqual({ title: 'Mesa de Gabo', body: 'Te están atacando: declara bloqueadores' });
    expect(pushText('priority', 'en', undefined).title).toBe('Your table');
  });

  it('accepts an Expo token, or an explicit off; refuses anything else', () => {
    expect(parseRegistration({ token: TOKEN, locale: 'es' })).toEqual({ token: TOKEN, locale: 'es', enabled: true });
    expect(parseRegistration({ enabled: false })).toEqual({ token: '', locale: 'en', enabled: false });
    expect(parseRegistration({ token: 'https://evil.example' })).toBeNull();
    expect(parseRegistration(null)).toBeNull();
  });

  it('one collapse id and tag per table, data that opens the table', () => {
    const m = expoMessage('m-1', REG, 'turn', 'Gabo');
    expect(m).toMatchObject({ to: TOKEN, collapseId: 'table-m-1', tag: 'table-m-1', channelId: 'table', data: { type: 'table', matchId: 'm-1', url: '/table/live/m-1' } });
  });
});

describe('expoSender', () => {
  const reply = (body: unknown, ok = true) => jest.fn(async () => ({ ok, json: async () => body }) as unknown as Response);

  it('ok ticket', async () => {
    const f = reply({ data: [{ status: 'ok', id: 'x' }] });
    expect(await expoSender(f as unknown as typeof fetch)(expoMessage('m', REG, 'turn', 'G'))).toBe('ok');
    const [url, init] = (f.mock.calls[0] as unknown) as [string, RequestInit];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
    expect(JSON.parse(String(init.body))[0].to).toBe(TOKEN);
  });

  it('DeviceNotRegistered → gone (the token is removed)', async () => {
    const f = reply({ data: [{ status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } }] });
    expect(await expoSender(f as unknown as typeof fetch)(expoMessage('m', REG, 'turn', 'G'))).toBe('gone');
  });

  it('other failures → error, never a throw', async () => {
    expect(await expoSender(reply({}, false) as unknown as typeof fetch)(expoMessage('m', REG, 'turn', 'G'))).toBe('error');
    const boom = jest.fn(async () => { throw new Error('offline'); });
    expect(await expoSender(boom as unknown as typeof fetch)(expoMessage('m', REG, 'turn', 'G'))).toBe('error');
  });
});
