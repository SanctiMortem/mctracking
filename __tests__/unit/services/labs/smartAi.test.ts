/**
 * LABS "Smart AI" (services/labs/smartAi.ts): the study call (a fake fetch: no network), its failures and
 * fallbacks, and the plan cache on the phone (an in-memory store), per deck version.
 */
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/services/aiConsent', () => ({ hasAiConsent: jest.fn(async () => true) }));
jest.mock('@/services/labs/aiKeys', () => ({ getAiKey: jest.fn(async () => 'sk-test'), isLabsEnabled: jest.fn(async () => true) }));

import type { CardDef, TableDeck } from '@/game/types';
import { hasAiConsent } from '@/services/aiConsent';
import { getAiKey, isLabsEnabled } from '@/services/labs/aiKeys';
import { buildStudyRequest, deckText, loadGamePlan, loadPlan, planFor, saveGamePlan, setPlanStore, smartAiGate, studyDeck, type PlanStore } from '@/services/labs/smartAi';

const def = (name: string, typeLine: string, oracleText = '', manaCost: string | null = null): CardDef => ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost });
const DECK: TableDeck = {
  deckId: 'deck-1',
  name: 'Faces',
  commanders: [def('Old Drummer', 'Legendary Creature — Centaur', 'Face-down creatures you control get +1/+1.', '{2}{G}{G}')],
  library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 30 }, { def: def('Lurker', 'Creature — Beast', 'Morph {1}{G}', '{4}{G}'), quantity: 1 }],
};
const PLAN = {
  strategy: 'Cast creatures face down with Old Drummer out.',
  cards: [{ name: 'Lurker', role: 'payoff', priority: 8 }],
  rules: [],
  mulligan: { minLands: 2, maxLands: 5, wants: [] },
  targets: ['creature'],
  attack: 'balanced',
  ways: [{ card: 'Lurker', way: 'face_down', needs: 'Old Drummer' }],
};

const reply = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const answer = (plan: unknown = PLAN, extra: object = {}) => reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: typeof plan === 'string' ? plan : JSON.stringify(plan) }], usage: { input_tokens: 4000, output_tokens: 900 }, ...extra });

let files: Map<string, string>;
beforeEach(() => {
  files = new Map();
  const mem: PlanStore = { read: async (n) => files.get(n) ?? null, write: (n, t) => void files.set(n, t), remove: (n) => void files.delete(n) };
  setPlanStore(mem);
  (hasAiConsent as jest.Mock).mockResolvedValue(true);
  (getAiKey as jest.Mock).mockResolvedValue('sk-test');
  (isLabsEnabled as jest.Mock).mockResolvedValue(true);
});

describe('the request', () => {
  it('the computer\'s deck in words (commander, cards with text and costs, basics counted), the key not in it', () => {
    const text = deckText(DECK);
    expect(text).toMatch(/^Commander: Old Drummer \| Legendary Creature — Centaur \{2\}\{G\}\{G\}: Face-down creatures/);
    expect(text).toMatch(/1x Lurker \| Creature — Beast \{4\}\{G\}: Morph \{1\}\{G\}/);
    expect(text).toMatch(/Basic lands: 30 Forest/);
    const body = buildStudyRequest(DECK, true);
    expect(body).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low', format: { type: 'json_schema' } }, fallbacks: 'default' });
    expect(JSON.stringify(body)).not.toMatch(/sk-test/);
  });

  it('sent with the player\'s key and the fallback beta', async () => {
    const f = jest.fn(async () => answer());
    await studyDeck(DECK, { fetchImpl: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toMatchObject({ 'x-api-key': 'sk-test', 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' });
  });
});

describe('the study', () => {
  const run = (f: jest.Mock, extra: object = {}) => studyDeck(DECK, { fetchImpl: f as unknown as typeof fetch, ...extra });

  it('a plan that fits the deck', async () => {
    const r = await run(jest.fn(async () => answer()));
    expect(r).toMatchObject({ ok: true, plan: { ways: [{ card: 'Lurker', way: 'face_down', needs: 'Old Drummer' }] }, usage: { input: 4000, output: 900 } });
  });

  it('a key refused, Claude declining, a plan that is not JSON or not a plan: no plan, and why', async () => {
    expect(await run(jest.fn(async () => reply({}, 401)))).toEqual({ ok: false, kind: 'key', status: 401 });
    expect(await run(jest.fn(async () => answer(PLAN, { stop_reason: 'refusal' })))).toEqual({ ok: false, kind: 'declined' });
    expect(await run(jest.fn(async () => answer('not json')))).toEqual({ ok: false, kind: 'invalid' });
    expect(await run(jest.fn(async () => answer({ strategy: 'x', cards: [{ name: 'Ghost', role: 'engine', priority: 3 }] })))).toEqual({ ok: false, kind: 'invalid' });
    expect(await run(jest.fn(async () => reply({}, 529)))).toEqual({ ok: false, kind: 'retry', status: 529 });
    expect(await run(jest.fn(async () => { throw new Error('offline'); }))).toEqual({ ok: false, kind: 'retry' });
  });

  it('no key on this phone: no call', async () => {
    (getAiKey as jest.Mock).mockResolvedValue(null);
    const f = jest.fn();
    expect(await run(f)).toEqual({ ok: false, kind: 'key' });
    expect(f).not.toHaveBeenCalled();
  });

  const hanging = () => jest.fn((_u: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))));

  it('too slow: timed out (the game starts with the normal computer)', async () => {
    expect(await run(hanging(), { timeoutMs: 20 })).toEqual({ ok: false, kind: 'timeout' });
  });

  it('cancelled by the player', async () => {
    const c = new AbortController();
    const p = run(hanging(), { signal: c.signal });
    c.abort();
    expect(await p).toEqual({ ok: false, kind: 'cancelled' });
  });

  it('an account that refuses the fallback beta: asked again without it', async () => {
    const f = jest.fn().mockResolvedValueOnce(reply({}, 400)).mockResolvedValueOnce(answer());
    expect((await run(f)).ok).toBe(true);
    expect((f.mock.calls[1][1] as RequestInit).headers).not.toHaveProperty('anthropic-beta');
    expect(JSON.parse((f.mock.calls[1][1] as RequestInit).body as string)).not.toHaveProperty('fallbacks');
  });
});

describe('the cache: on this phone, per deck version', () => {
  const f = () => jest.fn(async () => answer());

  it('studied once, then read from the phone; "Study again" asks again', async () => {
    const a = f();
    expect((await planFor(DECK, { fetchImpl: a as unknown as typeof fetch })).ok).toBe(true);
    const again = await planFor(DECK, { fetchImpl: a as unknown as typeof fetch });
    expect(again).toMatchObject({ ok: true, cached: true });
    expect(a).toHaveBeenCalledTimes(1);
    await planFor(DECK, { fetchImpl: a as unknown as typeof fetch, fresh: true });
    expect(a).toHaveBeenCalledTimes(2);
  });

  it('a new version of the deck (a card changed) is studied again', async () => {
    const a = f();
    await planFor(DECK, { fetchImpl: a as unknown as typeof fetch });
    const changed: TableDeck = { ...DECK, library: [...DECK.library, { def: def('Hill Brute', 'Creature — Giant', '', '{3}{G}'), quantity: 1 }] };
    expect(await loadPlan(changed)).toBeNull();
    await planFor(changed, { fetchImpl: a as unknown as typeof fetch });
    expect(a).toHaveBeenCalledTimes(2);
  });

  it('a plan from before the format grew: studied again, still used when that study fails, and by a game being resumed', async () => {
    const a = f();
    await planFor(DECK, { fetchImpl: a as unknown as typeof fetch });
    files.set('deck-1', JSON.stringify({ ...JSON.parse(files.get('deck-1')!), v: 1 }));
    expect(await loadPlan(DECK)).toBeNull();
    const offline = jest.fn(async () => { throw new Error('offline'); });
    expect(await planFor(DECK, { fetchImpl: offline as unknown as typeof fetch })).toMatchObject({ ok: true, cached: true, plan: { ways: [{ card: 'Lurker' }] } });
    expect(offline).toHaveBeenCalled();
    await planFor(DECK, { fetchImpl: a as unknown as typeof fetch });
    expect(a).toHaveBeenCalledTimes(2);
    expect(await loadPlan(DECK)).not.toBeNull();
    files.set('game-mine', JSON.stringify({ v: 1, plan: PLAN }));
    expect((await loadGamePlan('mine'))?.strategy).toMatch(/face down/);
    files.set('game-mine', JSON.stringify({ v: 99, plan: PLAN }));
    expect(await loadGamePlan('mine')).toBeNull();
  });

  it('an unreadable or tampered file: no plan, never a crash', async () => {
    files.set('deck-1', '{oops');
    expect(await loadPlan(DECK)).toBeNull();
    setPlanStore(null);
    expect(await loadPlan(DECK)).toBeNull();
  });

  it('without consent: no study, no call', async () => {
    (hasAiConsent as jest.Mock).mockResolvedValue(false);
    const a = f();
    expect(await planFor(DECK, { fetchImpl: a as unknown as typeof fetch })).toEqual({ ok: false, kind: 'consent' });
    expect(a).not.toHaveBeenCalled();
  });

  it('a game\'s plan is kept for Resume game, and cleared', async () => {
    const r = await studyDeck(DECK, { fetchImpl: f() as unknown as typeof fetch });
    saveGamePlan('mine', r.ok ? r.plan : null);
    expect((await loadGamePlan('mine'))?.strategy).toMatch(/face down/);
    saveGamePlan('mine', null);
    expect(await loadGamePlan('mine')).toBeNull();
  });
});

describe('who can switch it on', () => {
  it('AI features on, consent given and a Claude key: ok; else why not', async () => {
    expect(await smartAiGate()).toBe('ok');
    (getAiKey as jest.Mock).mockResolvedValue(null);
    expect(await smartAiGate()).toBe('key');
    (hasAiConsent as jest.Mock).mockResolvedValue(false);
    expect(await smartAiGate()).toBe('consent');
    (isLabsEnabled as jest.Mock).mockResolvedValue(false);
    expect(await smartAiGate()).toBe('ai_off');
  });
});
