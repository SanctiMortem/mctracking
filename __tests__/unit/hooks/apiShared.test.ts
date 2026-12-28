/** Two parts of the app asking the same thing at the same moment: one request (services/api.ts). */
jest.mock('expo-constants', () => ({ __esModule: true, default: {} }));
import { apiFetch } from '@/services/api';

let answers: ((v: unknown) => void)[] = [];
const fetched = jest.fn((_url: string, _init?: unknown) => new Promise((r) => { answers.push((v) => r({ ok: true, json: async () => v })); }));
beforeEach(() => { answers = []; fetched.mockClear(); (globalThis as { fetch: unknown }).fetch = fetched; });

test('asked twice at once: one request, one answer for both; asked again later: a new one', async () => {
  const a = apiFetch('/api/groups', 'GET', undefined, 't'), b = apiFetch('/api/groups', 'GET', undefined, 't');
  expect(fetched).toHaveBeenCalledTimes(1);
  answers[0]('pods');
  expect(await Promise.all([a, b])).toEqual(['pods', 'pods']);
  void apiFetch('/api/groups', 'GET', undefined, 't');
  expect(fetched).toHaveBeenCalledTimes(2);
});

test('another account or address is never shared', () => {
  void apiFetch('/api/groups', 'GET', undefined, 'ana'); void apiFetch('/api/groups', 'GET', undefined, 'ben'); void apiFetch('/api/decks', 'GET', undefined, 'ana');
  expect(fetched).toHaveBeenCalledTimes(3);
});

test('what was asked before a write is not the answer after it', async () => {
  void apiFetch('/api/x', 'GET', undefined, 't');
  const w = apiFetch('/api/x', 'POST', {}, 't');
  void apiFetch('/api/x', 'GET', undefined, 't');
  expect(fetched).toHaveBeenCalledTimes(3);
  answers[1]('done');
  await w;
  void apiFetch('/api/x', 'GET', undefined, 't');
  expect(fetched).toHaveBeenCalledTimes(4);
});

test('a failure reaches everyone who asked, and is not kept', async () => {
  fetched.mockImplementationOnce(async () => { throw new Error('no signal'); });
  const a = apiFetch('/api/y', 'GET', undefined, 't'), b = apiFetch('/api/y', 'GET', undefined, 't');
  await expect(a).rejects.toThrow('no signal');
  await expect(b).rejects.toThrow('no signal');
  void apiFetch('/api/y', 'GET', undefined, 't');
  expect(fetched).toHaveBeenCalledTimes(2);
});
