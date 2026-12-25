/** Nothing entered in the tracker is lost for lack of signal. */
import { MatchOutbox, isPermanentError, type OutboxItem, type OutboxStore } from '@/services/matchOutbox';

type R = { ids: string[] };
const tick = async (n = 20) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
const write = (id: string, pid = 'ana', delta = -7): OutboxItem => ({
  kind: 'write', id, participationId: pid, changes: [{ eventType: 'life_change', delta }],
});
const turn = (id: string, pid = 'ana'): OutboxItem => ({ kind: 'write', id, participationId: pid, eventType: 'turn_passed' });
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

function memoryStore() {
  const data = new Map<string, string>();
  const store: OutboxStore = {
    read: async (k) => data.get(k) ?? null,
    write: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
  return { data, store };
}

function setup(store: OutboxStore | null = null) {
  const box = new MatchOutbox<R>('m1', store);
  const send = jest.fn<Promise<R>, [OutboxItem]>();
  const onSent = jest.fn();
  const onRejected = jest.fn();
  box.setHandlers({ send, eventIdsOf: (r) => r.ids, onSent, onRejected });
  return { box, send, onSent, onRejected };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('keeps retrying past three failures until the server answers, in order', async () => {
  const { box, send, onSent } = setup();
  send.mockRejectedValue(new TypeError('Network request failed'));
  box.start();
  void box.add(write('a'));
  void box.add(write('b', 'ben'));
  for (let i = 0; i < 8; i++) {
    await tick();
    jest.advanceTimersByTime(8000);
  }
  await tick();
  expect(send.mock.calls.length).toBeGreaterThan(6);
  expect(send.mock.calls.every(([i]) => i.id === 'a')).toBe(true);
  expect(box.stuck).toBe(true);
  expect(box.unsentCount).toBe(2);
  expect(box.covers('ana', Date.now() + 1)).toBe(false);

  send.mockReset();
  send.mockResolvedValue({ ids: ['e'] });
  box.kick();
  await tick();
  expect(onSent.mock.calls.map(([i]) => i.id)).toEqual(['a', 'b']);
  expect(box.unsentCount).toBe(0);
  expect(box.stuck).toBe(false);
});

it('a poll sent before our answer came back does not speak for that player', async () => {
  const { box, send } = setup();
  box.start();
  const before = Date.now();
  send.mockResolvedValue({ ids: ['e'] });
  void box.add(write('a'));
  await tick();
  expect(box.covers('ana', before)).toBe(false);
  expect(box.covers('ben', before)).toBe(true);
  jest.advanceTimersByTime(5);
  expect(box.covers('ana', Date.now())).toBe(true);
  expect(box.quietSince(Date.now())).toBe(true);
});

it('turns and deaths are guarded apart from counters', () => {
  const { box } = setup();
  void box.add(turn('t'));
  expect(box.covers('turn_passed', Date.now() + 1)).toBe(false);
  expect(box.covers('player_died', Date.now() + 1)).toBe(true);
});

it('survives the app closing', async () => {
  const { store, data } = memoryStore();
  const first = setup(store);
  first.send.mockRejectedValue(new Error('offline'));
  first.box.start();
  void first.box.add(write('a'));
  await tick();
  expect(data.size).toBe(1);

  const second = setup(store);
  second.send.mockResolvedValue({ ids: ['e'] });
  expect(await second.box.restore()).toEqual([write('a')]);
  second.box.start();
  await tick();
  expect(second.onSent).toHaveBeenCalledTimes(1);
  expect(data.size).toBe(0);
});

it('a refused change is dropped and reported, and the next one still goes', async () => {
  const { box, send, onSent, onRejected } = setup();
  box.start();
  send.mockRejectedValueOnce(httpError(400)).mockResolvedValue({ ids: ['e'] });
  void box.add(write('a'));
  void box.add(write('b'));
  await tick();
  expect(onRejected.mock.calls[0][0].id).toBe('a');
  expect(onSent.mock.calls.map(([i]) => i.id)).toEqual(['b']);
});

it('undoing a change never sent simply removes it', async () => {
  const { box, send } = setup();
  send.mockRejectedValue(new Error('offline'));
  box.start();
  void box.add(write('a'));
  void box.add(write('b'));
  await tick();
  expect(box.newestWrite()?.id).toBe('b');
  box.cancel('b');
  expect(box.all.map((i) => i.id)).toEqual(['a']);
});

it('undoing a change that may have arrived confirms it, then undoes exactly that', async () => {
  const { box, send, onSent } = setup();
  let answer!: (r: R) => void;
  send.mockImplementationOnce(() => new Promise((res) => (answer = res))).mockResolvedValue({ ids: [] });
  box.start();
  void box.add(write('a'));
  await tick();
  box.cancel('a');
  expect(box.unsentCount).toBe(0);
  expect(box.newestWrite()).toBeNull();
  answer({ ids: ['e1', 'e2'] });
  await tick();
  expect(send.mock.calls[1][0]).toMatchObject({ kind: 'undo', eventIds: ['e1', 'e2'] });
  expect(onSent.mock.calls.some(([i]) => i.id === 'a')).toBe(false);
  expect(box.all).toHaveLength(0);
});

it('reopening drops what the server already has', async () => {
  const { box } = setup();
  void box.add(write('a'));
  void box.add(write('b'));
  box.reconcile(new Map([['a', ['e1']]]));
  expect(box.all.map((i) => i.id)).toEqual(['b']);
});

it('a request that never answers is tried again', async () => {
  const { box, send } = setup();
  send.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue({ ids: ['e'] });
  box.start();
  void box.add(write('a'));
  await tick();
  jest.advanceTimersByTime(20_000);
  await tick();
  jest.advanceTimersByTime(400);
  await tick();
  expect(send).toHaveBeenCalledTimes(2);
  expect(box.all).toHaveLength(0);
});

it('drained resolves when empty, or gives up', async () => {
  const { box, send } = setup();
  send.mockRejectedValue(new Error('offline'));
  box.start();
  expect(await box.drained(1000)).toBe(true);
  void box.add(write('a'));
  const wait = box.drained(300);
  await tick();
  jest.advanceTimersByTime(300);
  expect(await wait).toBe(false);
});

it('only answers that cannot change are final', () => {
  expect([400, 403, 404].every((s) => isPermanentError(httpError(s)))).toBe(true);
  expect([401, 408, 429, 500, 503].some((s) => isPermanentError(httpError(s)))).toBe(false);
  expect(isPermanentError(new TypeError('Network request failed'))).toBe(false);
});
