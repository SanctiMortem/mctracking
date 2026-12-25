/**
 * LABS (M2) — a fix is held against what is known before it is stored (docs/ROAST_ACCURACY_DEC24.md §12).
 *
 * Two readers. Claude, on the phone, reads the player's words against the recording (while its text
 * exists) and the log, and says per line: supported (with the words heard), compatible, contradicted
 * or refused. The server then checks what code can check, for every fix, whoever sent it:
 *
 *  - a quote counts only when those words are in the transcript; the time shown is the transcript's;
 *  - the match log, the result and the decklists: they do not depend on anyone's memory;
 *  - a card nobody mentions in the recording;
 *  - "Apply anyway" is needed for a contradiction; a refused fix is never stored.
 *
 * Only the outcome is stored with the fix (`basis`, `heard_at`), never the words: the transcript goes
 * when the review ends and nothing of it may stay behind in a fix. Pure.
 */
import type { TranscriptUtterance } from '@/db/schema';
import { type Correction, type Play, type ShownPlay, applyCorrections, cardOwners, checkPlays, deckIndex, normalizeCard } from '@/services/recording/plays';
import type { RecapInput } from '@/services/recordings';

export const FIX_STATUSES = ['supported', 'compatible', 'contradicted', 'refused', 'memory', 'unchecked'] as const;
export type FixStatus = (typeof FIX_STATUSES)[number];

/** What was found about one fix, for the confirm step. Never stored. */
export interface FixCheck {
  status: FixStatus;
  /** Words from the recording, and when ("12:34" on the match clock). */
  quote?: string;
  time?: string;
  /** Why, in the player's language (from Claude). */
  why?: string;
  /** Why, found by code: a key of `ground.reason.*` in the locales. */
  reason?: { key: string; params?: Record<string, string> };
}

/** What a stored fix rests on. */
export type FixBasis = 'heard' | 'fits' | 'insisted' | 'memory' | 'unchecked';

/** A fix as a phone sends it. */
export type SentFix = Pick<Correction, 'kind' | 'target' | 'patch'> & { check?: FixCheck };

export type Facts = Pick<RecapInput, 'match' | 'result' | 'players' | 'events'>;

/** Model output → a check. Null when it is not one. */
export function parseCheck(raw: unknown): FixCheck | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || !FIX_STATUSES.includes(r.status as FixStatus)) return null;
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const quote = text(r.quote, 400);
  const why = text(r.why, 300);
  return { status: r.status as FixStatus, ...(quote ? { quote } : {}), ...(why ? { why } : {}) };
}

// ─── The transcript ──────────────────────────────────────────────────────────

const wordsOf = (s: string) => normalizeCard(s).split(' ').filter(Boolean);

/** Edit distance, given up once it passes `max`. */
function near(a: string, b: string, max: number): boolean {
  if (a === b) return true;
  if (!max || Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= max;
}

/** Where these words were said: one line, or two that follow each other. Null when they were not. */
export function findQuote(quote: string, talk: TranscriptUtterance[]): TranscriptUtterance | null {
  const want = wordsOf(quote);
  if (want.length < 2) return null;
  let best: TranscriptUtterance | null = null;
  let most = 0;
  talk.forEach((u, i) => {
    const one = wordsOf(u.text);
    for (const [have, bonus] of [[one, 0.01], [[...one, ...wordsOf(talk[i + 1]?.text ?? '')], 0]] as const) {
      const left = [...have];
      const hit = want.filter((w) => {
        const at = left.indexOf(w);
        if (at >= 0) left.splice(at, 1);
        return at >= 0;
      }).length;
      const score = hit / want.length + (hit ? bonus : 0);
      if (score > most) [best, most] = [u, score];
    }
  });
  return most >= 0.75 ? best : null;
}

const SMALL_WORDS = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'your', 'you']);

/** The first line that names a card, allowing for how speech-to-text spells it ("suan song"). */
export function findMention(card: string, talk: TranscriptUtterance[]): TranscriptUtterance | null {
  const names = card.split('//').flatMap((f) => (f.includes(',') ? [f, f.split(',')[0]] : [f]));
  for (const name of names) {
    const want = wordsOf(name).filter((w) => w.length > 2 && !SMALL_WORDS.has(w));
    if (!want.length) continue;
    const need = want.length <= 2 ? want.length : Math.ceil(want.length * 0.6);
    const hit = talk.find((u) => {
      const have = wordsOf(u.text);
      return want.filter((w) => have.some((h) => near(w, h, w.length > 7 ? 2 : w.length > 3 ? 1 : 0))).length >= need;
    });
    if (hit) return hit;
  }
  return null;
}

/** Match clock: "12:34", "1:02:03". */
export function clockAt(ms: number, matchStart: string): string {
  const s = Math.max(0, Math.round((ms - new Date(matchStart).getTime()) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${two(m)}` : m}:${two(s % 60)}`;
}

// ─── Facts nobody has to remember ────────────────────────────────────────────

/** After this long, a player who was out cannot be the one who did it (the log entry may come late). */
const OUT_MARGIN_MS = 2 * 60 * 1000;

/** The log, the result and the decklists against a line as it would read, or null. */
function againstFacts(fix: SentFix, line: ShownPlay | undefined, checked: Play | undefined, facts: Facts, heardAt: number | null): FixCheck | null {
  const { result, players, events } = facts;
  if (fix.kind === 'cause') {
    const e = events.find((x) => x.id === fix.target);
    if (e?.type !== 'commander_damage' || !e.sourceCommander) return null;
    const owner = players.find((p) => p.commanders.some((c) => normalizeCard(c) === normalizeCard(e.sourceCommander!)))?.player;
    const { source_card: card, source_player: who } = fix.patch;
    const wrongCard = card && normalizeCard(card) !== normalizeCard(e.sourceCommander);
    if (!wrongCard && !(who && owner && who !== owner)) return null;
    return { status: 'refused', reason: { key: 'logCommander', params: { card: e.sourceCommander } } };
  }
  if (!line || (fix.kind !== 'play' && fix.kind !== 'add')) return null;
  if (line.action === 'concede' && line.actor && result && !result.isDraw && result.winner === line.actor) {
    return { status: 'refused', reason: { key: 'winner', params: { player: line.actor } } };
  }
  const out = events.find((e) => e.type === 'player_died' && e.player === line.actor);
  const at = heardAt ?? line.at;
  if (out && at !== null && at > new Date(out.at).getTime() + OUT_MARGIN_MS) {
    return { status: 'contradicted', reason: { key: 'wasOut', params: { player: line.actor!, time: clockAt(new Date(out.at).getTime(), facts.match.createdAt) } } };
  }
  // The decks speak when this fix named the player or the card.
  if (!('actor' in fix.patch) && !('card' in fix.patch)) return null;
  const idx = deckIndex(players);
  const owners = cardOwners(idx, line.card);
  if (line.actor && checked && checked.actor !== line.actor && owners.length) {
    return { status: 'contradicted', reason: { key: 'deck', params: { card: line.card!, players: owners.join(', ') } } };
  }
  const isName = !!line.card && /^\p{Lu}/u.test(line.card);
  const played = ['cast', 'counter', 'play_land'].includes(line.action);
  if (isName && played && !owners.length && players.every((p) => p.decklist.length > 0)) {
    return { status: 'contradicted', reason: { key: 'noDeck', params: { card: line.card! } } };
  }
  return null;
}

// ─── One tap ─────────────────────────────────────────────────────────────────

export interface GroundInput {
  fixes: SentFix[];
  /** What everyone sees now. */
  plays: ShownPlay[];
  /** Every card the recap already tells of, for debates and lines alike. */
  known: string[];
  facts: Facts;
  /** Empty = its text is gone (or the match was never recorded). */
  talk: TranscriptUtterance[];
}

/** One answer per fix, in order. `heard_at` = when, for storing. */
export function groundFixes({ fixes, plays, known, facts, talk }: GroundInput): (FixCheck & { heard_at?: number })[] {
  const now = '9999';
  const over = applyCorrections(
    { plays, speakers: [], annotations: [] },
    fixes.map((f, i) => ({ kind: f.kind, target: f.target || `t-${i}`, patch: f.patch, id: String(i).padStart(3, '0'), created_by: '', created_at: now })),
  ).plays;
  const checked = new Map(checkPlays(over, deckIndex(facts.players)).map((p) => [p.id, p]));
  const lines = new Map(over.map((p) => [p.id, p]));
  const seen = new Set(known.map(normalizeCard));

  return fixes.map((f, i) => {
    const id = f.target || `t-${i}`;
    const claim = f.check;
    const said = claim?.quote && talk.length ? findQuote(claim.quote, talk) : null;
    const heard = (u: TranscriptUtterance) => ({ quote: u.text.slice(0, 300), time: clockAt(u.start, facts.match.createdAt), heard_at: u.start });
    if (claim?.status === 'refused') return { status: 'refused', ...(claim.why ? { why: claim.why } : {}), ...(claim.reason ? { reason: claim.reason } : {}) };

    const fact = againstFacts(f, lines.get(id), checked.get(id), facts, said?.start ?? null);
    if (fact) return { ...fact, ...(said ? heard(said) : {}) };
    if (claim?.status === 'contradicted') return { status: 'contradicted', ...(claim.why ? { why: claim.why } : {}), ...(claim.reason ? { reason: claim.reason } : {}), ...(said ? heard(said) : {}) };

    if (!talk.length) return { status: 'memory' };
    if (claim?.status === 'supported' && said) return { status: 'supported', ...heard(said) };
    if (claim?.status === 'supported' || claim?.status === 'compatible') {
      return { status: 'compatible', ...(claim.why ? { why: claim.why } : {}), ...(said ? heard(said) : {}) };
    }

    // Nobody read this fix against the recording: look for the card it names.
    const card = f.kind === 'cause' ? f.patch.source_card : f.kind === 'play' || f.kind === 'add' ? f.patch.card : null;
    if (!card || !/^\p{Lu}/u.test(card) || seen.has(normalizeCard(card))) return { status: 'unchecked' };
    const mention = findMention(card, talk);
    return mention ? { status: 'compatible', ...heard(mention) } : { status: 'contradicted', reason: { key: 'notHeard', params: { card } } };
  });
}

/** What is stored with an accepted fix. */
export function basisOf(c: FixCheck & { heard_at?: number }): { basis: FixBasis; heard_at?: number } {
  const basis: FixBasis =
    c.status === 'supported' ? 'heard' : c.status === 'compatible' ? 'fits' : c.status === 'memory' ? 'memory' : c.status === 'unchecked' ? 'unchecked' : 'insisted';
  return { basis, ...(basis === 'heard' && c.heard_at ? { heard_at: c.heard_at } : {}) };
}
