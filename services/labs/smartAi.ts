/**
 * LABS "Smart AI": before a game against the computer, Claude studies the COMPUTER's deck once, with the
 * player's own key, straight from the phone (nothing goes through our server), and writes a game plan the
 * built-in opponent plays (rules/ai/plan.ts). The plan is kept on this phone per deck version (its content
 * key); "Study again" asks again. Neither the key nor the answer is ever logged.
 */
import type { CardDef, TableDeck } from '@/game/types';
import { deckKey, PLAN_SCHEMA, PLAN_VERSION, validatePlan, WAY_SUPPORT, type GamePlan } from '@/rules/ai/plan';
import { hasAiConsent } from '@/services/aiConsent';
import { ANALYSIS_MODEL } from '@/services/recording/analysis';
import { getAiKey, isLabsEnabled } from './aiKeys';

const URL = 'https://api.anthropic.com/v1/messages';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** The study waits at most this long; then the game starts with the normal opponent. */
export const STUDY_TIMEOUT_MS = 45_000;
const MAX_TOKENS = 8000;

export const STUDY_SYSTEM = `You are an expert Magic: The Gathering Commander player. You are given one Commander deck. Write the game plan a simple rules-following computer opponent will use to play THIS deck well in a one-on-one game.

The computer already plays sound basics: a land each turn, the best spell it can pay for, removal at the biggest threat, sensible attacks and blocks. Your plan adjusts that with data only:
- cards: the deck's important cards with a role and a priority from 1 (cast whenever) to 10 (the deck is built around it). Leave out lands and filler. Use the card names exactly as given.
- rules: "cast_before" (cast "card" before "other" when both are in hand), "only_with" (do not cast "card" unless "other" is on its battlefield), "hold_for_response" (keep "card", a counterspell, for the opponent's spell; other is null).
- mulligan: the land counts to keep in a 7-card opening hand, and the cards worth keeping a hand for.
- targets: what to remove first among the opponent's permanents, most important first.
- attack: aggressive, balanced or defensive. Creatures with defender that the deck lets attack ("as though it didn't have defender", often dealing damage equal to toughness) make it an attacking deck: never defensive. The computer attacks with them whenever the rules allow.
- ways: other ways to cast a card the deck relies on, with a card that must be out first (or null). The computer can do: ${(Object.keys(WAY_SUPPORT) as (keyof typeof WAY_SUPPORT)[]).filter((w) => WAY_SUPPORT[w].ai).join(', ')}. Use "other" for anything else, and say so in the strategy.
- strategy: two or three plain sentences for the player: how the computer will play this deck.
Keep it short: at most 25 cards and 10 rules.`;

const cardLine = (d: CardDef) => {
  const faces = d.faces?.length ? d.faces.map((f) => `${f.name} — ${f.typeLine ?? ''} ${f.manaCost ?? ''}: ${f.oracleText ?? ''}`).join(' // ') : `${d.typeLine ?? ''} ${d.manaCost ?? ''}: ${d.oracleText ?? ''}`;
  return `${d.name} | ${faces.replace(/\s+/g, ' ').trim()}`;
};

/** The deck in words for Claude: the commander, then each card once with its count. Pure. */
export function deckText(deck: TableDeck): string {
  const lands = deck.library.filter((l) => /\bBasic Land\b/.test(l.def.typeLine ?? ''));
  const rest = deck.library.filter((l) => !lands.includes(l));
  return [
    `Commander: ${deck.commanders.map(cardLine).join('\n')}`,
    '',
    'Cards:',
    ...rest.map((l) => `${l.quantity}x ${cardLine(l.def)}`),
    lands.length ? `Basic lands: ${lands.map((l) => `${l.quantity} ${l.def.name}`).join(', ')}` : '',
  ].join('\n');
}

/** The Messages API body (without the key). Pure. */
export function buildStudyRequest(deck: TableDeck, withFallback: boolean) {
  return {
    model: ANALYSIS_MODEL,
    max_tokens: MAX_TOKENS,
    system: STUDY_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
    ...(withFallback ? { fallbacks: 'default' } : {}),
    messages: [{ role: 'user', content: deckText(deck) }],
  };
}

export type StudyResult =
  | { ok: true; plan: GamePlan; unknown: string[]; ms: number; usage?: { input: number; output: number } }
  | { ok: false; kind: 'key' | 'consent' | 'timeout' | 'cancelled' | 'retry' | 'declined' | 'invalid'; status?: number };

let fallbackSupported = true;

/** One study: Claude reads the deck and answers with a plan, checked against the deck. Never throws. */
export async function studyDeck(deck: TableDeck, opts: { signal?: AbortSignal; key?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<StudyResult> {
  const t0 = Date.now();
  const key = opts.key ?? (await getAiKey('anthropic'));
  if (!key) return { ok: false, kind: 'key' };
  if (opts.signal?.aborted) return { ok: false, kind: 'cancelled' };
  const go = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, opts.timeoutMs ?? STUDY_TIMEOUT_MS);
  const onCancel = () => controller.abort();
  opts.signal?.addEventListener('abort', onCancel);
  const post = (withFallback: boolean) => go(URL, {
    method: 'POST',
    signal: controller.signal,
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', ...(withFallback ? { 'anthropic-beta': FALLBACK_BETA } : {}) },
    body: JSON.stringify(buildStudyRequest(deck, withFallback)),
  });
  try {
    let res = await post(fallbackSupported);
    if (res.status === 400 && fallbackSupported) {
      const again = await post(false);
      if (again.ok) fallbackSupported = false;
      res = again;
    }
    if (res.status === 401 || res.status === 403) return { ok: false, kind: 'key', status: res.status };
    if (!res.ok) return { ok: false, kind: 'retry', status: res.status };
    const msg = (await res.json().catch(() => null)) as { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } } | null;
    if (msg?.stop_reason === 'refusal') return { ok: false, kind: 'declined' };
    let raw: unknown = null;
    try { raw = JSON.parse(msg?.content?.find((b) => b.type === 'text')?.text ?? ''); } catch { raw = null; }
    const v = validatePlan(raw, deck);
    if (!v) return { ok: false, kind: 'invalid' };
    return { ok: true, plan: v.plan, unknown: v.unknown, ms: Date.now() - t0, ...(msg?.usage ? { usage: { input: msg.usage.input_tokens ?? 0, output: msg.usage.output_tokens ?? 0 } } : {}) };
  } catch {
    if (opts.signal?.aborted) return { ok: false, kind: 'cancelled' };
    return { ok: false, kind: timedOut ? 'timeout' : 'retry' };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onCancel);
  }
}

// ── Can the player use it? ──

export type SmartAiGate = 'ok' | 'ai_off' | 'consent' | 'key';

/** Shown only when AI features are on, consent is given and a Claude key is connected; else why not. */
export async function smartAiGate(): Promise<SmartAiGate> {
  if (!(await isLabsEnabled().catch(() => false))) return 'ai_off'; // the "AI features" switch (services/featureSwitches.ts)
  if (!(await hasAiConsent().catch(() => false))) return 'consent';
  if (!(await getAiKey('anthropic').catch(() => null))) return 'key';
  return 'ok';
}

// ── The cache: on this phone, per deck version ──

export interface SavedPlan { v: number; key: string; studiedAt: string; plan: GamePlan; unknown: string[] }

export interface PlanStore {
  read(name: string): Promise<string | null>;
  write(name: string, text: string): void;
  remove(name: string): void;
}

function fileStore(): PlanStore | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const dir = new Directory(Paths.document, 'deck-plans');
    const file = (n: string) => new File(dir, `${n.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
    return {
      async read(n) { const f = file(n); return f.exists ? f.text() : null; },
      write(n, text) {
        if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
        const f = file(n);
        if (!f.exists) f.create();
        f.write(text);
      },
      remove(n) { const f = file(n); if (f.exists) f.delete(); },
    };
  } catch {
    return null;
  }
}

let store: PlanStore | null | undefined;
const theStore = () => (store === undefined ? (store = fileStore()) : store);
/** Tests: use this store instead of files (null: no storage). */
export function setPlanStore(s: PlanStore | null | undefined) { store = s; }

/** The plan saved for this deck's current list, or null (none, another version, or unreadable). */
export async function loadPlan(deck: TableDeck): Promise<SavedPlan | null> {
  try {
    const text = await theStore()?.read(deck.deckId);
    if (!text) return null;
    const saved = JSON.parse(text) as SavedPlan;
    if (saved?.v !== PLAN_VERSION || saved.key !== deckKey(deck)) return null;
    // Checked again against the deck as it is (a plan file edited or from an older build).
    const v = validatePlan(saved.plan, deck);
    return v ? { ...saved, plan: v.plan } : null;
  } catch {
    return null;
  }
}

export function savePlan(deck: TableDeck, plan: GamePlan, unknown: string[] = []): void {
  try {
    const saved: SavedPlan = { v: PLAN_VERSION, key: deckKey(deck), studiedAt: new Date().toISOString(), plan, unknown };
    theStore()?.write(deck.deckId, JSON.stringify(saved));
  } catch {
    // Not saved: the next game studies again.
  }
}

/** The plan of the game being played with this (the player's) deck, kept for "Resume game". */
export function saveGamePlan(deckId: string, plan: GamePlan | null): void {
  try {
    if (plan) theStore()?.write(`game-${deckId}`, JSON.stringify({ v: PLAN_VERSION, plan }));
    else theStore()?.remove(`game-${deckId}`);
  } catch { /* the resumed game plays the default opponent */ }
}
export async function loadGamePlan(deckId: string): Promise<GamePlan | null> {
  try {
    const text = await theStore()?.read(`game-${deckId}`);
    const saved = text ? (JSON.parse(text) as { v: number; plan: GamePlan }) : null;
    return saved?.v === PLAN_VERSION && saved.plan?.strategy ? saved.plan : null;
  } catch {
    return null;
  }
}

export function forgetPlan(deckId: string): void {
  try { theStore()?.remove(deckId); } catch { /* nothing saved */ }
}

/** The saved plan, or a fresh study (saved when it works). `fresh`: study again even when one is saved. */
export async function planFor(deck: TableDeck, opts: { fresh?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch; key?: string; timeoutMs?: number } = {}): Promise<StudyResult & { cached?: boolean }> {
  if (!opts.fresh) {
    const saved = await loadPlan(deck);
    if (saved) return { ok: true, plan: saved.plan, unknown: saved.unknown, ms: 0, cached: true };
  }
  if (!(await hasAiConsent().catch(() => false))) return { ok: false, kind: 'consent' };
  const r = await studyDeck(deck, opts);
  if (r.ok) savePlan(deck, r.plan, r.unknown);
  return r;
}
