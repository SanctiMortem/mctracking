/**
 * LABS (M2) — "what happened": the plays of a recorded match as structured events, the checks
 * the app runs on them, and the players' corrections laid over them.
 *
 * Why structured (docs/ROAST_ACCURACY_DEC24.md): prose like "Salomon made a Bird" hides three
 * separate facts — who cast the spell, who countered it, who got the token — and the model would
 * often fold them onto the loudest voice. Here each is its own event with its own actor:
 *
 *   p1 Salomon  cast     Path to Exile   → Gabo's commander
 *   p2 Gabo     cast     Heroic Intervention (responds to p1)
 *   p3 Faisan   counter  Swan Song       → Heroic Intervention (responds to p2)
 *   p4 Faisan   token    Swan Song       result goes to Gabo (Swan Song gives the Bird to the countered spell's controller)
 *
 * `actor` is who used `card`; `result_owner` is who gets what it makes; they differ often.
 *
 * Corrections are an overlay (ADR: never lose the original). The analysis' plays are stored as
 * they came; each fix is its own row; what everyone sees is `applyCorrections(original, fixes)`.
 * A fix of "who said this" (a speaker label → player) is learned for the rest of the match:
 * every other first-person line from that voice follows it, unless a person fixed that line.
 *
 * Pure: no database, no network, no device imports (unit-tested in __tests__/unit/services/recording/plays.test.ts).
 */
import type { NarrationSpeaker, RulesRuling } from '@/db/schema';
import type { FixBasis } from '@/services/recording/grounding';
import { dropLongQuotes } from '@/services/recording/publishQuotes';

export const PLAY_ACTIONS = [
  'cast',
  'counter',
  'resolve',
  'token',
  'attack',
  'block',
  'destroy',
  'exile',
  'return',
  'draw',
  'tutor',
  'activate',
  'trigger',
  'play_land',
  'sacrifice',
  'copy',
  'steal',
  'concede',
  'other',
] as const;
export type PlayAction = (typeof PLAY_ACTIONS)[number];

/** Below this the line is shown with "Who did this?". Same threshold as the log causes. */
export const PLAY_REVIEW_CONFIDENCE = 0.6;
export const MAX_PLAYS = 300;
/** Fixes one request may carry: a whole stack told in words, plus the recap parts it changes. */
export const MAX_FIXES_PER_REQUEST = 60;
/** A part of the recap text a fix can change. */
export const PART_ID = /^(headline|(paragraph|moment):\d{1,2})$/;
const NEW_LINE_ID = /^t[a-z0-9]{2,40}$/;
const NEW_DEBATE_ID = /^d[a-z0-9]{2,40}$/;

export interface Play {
  /** Stable within one analysis run: "p1", "p2", … (added lines: "u<correction id>"). */
  id: string;
  /** Wall-clock ms of the talk it comes from (same clock as match_events), when known. */
  at: number | null;
  /** Who used `card` (cast it, countered with it, attacked with it, controls its ability). Null = not known. */
  actor: string | null;
  action: PlayAction;
  /** The card the actor used. English name. */
  card: string | null;
  /** The card it was aimed at or affected (the countered spell, the exiled creature). */
  target_card: string | null;
  /** Players it was aimed at or who lost something. */
  target_players: string[];
  /** Who gets what it makes or returns (token, stolen card, card back to hand). Often not the actor. */
  result_owner: string | null;
  /** Id of the play this one answers on the stack (a counter → the spell it counters). */
  responds_to: string | null;
  confidence: number;
  /** One short game sentence that supports it, as heard. */
  quote: string | null;
  /** Transcript speaker label of the quote. */
  speaker: string | null;
  /** The quote is the actor talking about their own play ("I cast…"), so the voice is the actor. */
  actor_is_speaker: boolean;
  /** Set by checkPlays: the actor was filled in or changed because only that player's deck has the card. */
  deck_fixed?: boolean;
  /** Players whose decks hold the card, when the actor could not be settled from it. */
  candidates?: string[];
  /**
   * Set by checkPlays when a deck holds the card: everyone who could have used it. A learned voice
   * never moves the line to a player who is not here (one speaker label often holds two people).
   */
  holders?: string[];
  /** 'recap' = read out of the stored recap text (an older recap), not heard in the recording. */
  source?: 'recap';
  /** With `source`: the part of the recap it was read from ("paragraph:0", "moment:2"). */
  part?: string;
}

/** A play as everyone sees it, after the corrections. */
export interface ShownPlay extends Play {
  /** A person fixed this line (any field). */
  corrected: boolean;
  /** The actor follows a voice a person named ("that voice is Faisan"). */
  learned: boolean;
  /** A person added this line. */
  added: boolean;
  /** Who made the newest fix of this line, as given in `Correction.created_by` (the server puts the player's name). */
  fixed_by?: string;
  /** What that fix rests on. Absent for fixes from before the app checked them. */
  basis?: FixBasis;
  /** The viewer may take that fix back: they made it, or it changed a play of theirs. */
  can_undo?: boolean;
  /** What the line said before the first fix. */
  was?: Pick<Play, 'actor' | 'action' | 'card' | 'result_owner'>;
  /** Show it highlighted, with "Who did this?". */
  needs_review: boolean;
}

// ─── Model output → plays ────────────────────────────────────────────────────

export const PLAYS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'time',
      'actor',
      'action',
      'card',
      'target_card',
      'target_players',
      'result_owner',
      'responds_to',
      'confidence',
      'quote',
      'speaker',
      'actor_is_speaker',
    ],
    properties: {
      id: { type: 'string' },
      time: { type: ['string', 'null'] },
      actor: { type: ['string', 'null'] },
      action: { type: 'string', enum: [...PLAY_ACTIONS] },
      card: { type: ['string', 'null'] },
      target_card: { type: ['string', 'null'] },
      target_players: { type: 'array', items: { type: 'string' } },
      result_owner: { type: ['string', 'null'] },
      responds_to: { type: ['string', 'null'] },
      confidence: { type: 'number' },
      quote: { type: ['string', 'null'] },
      speaker: { type: ['string', 'null'] },
      actor_is_speaker: { type: 'boolean' },
    },
  },
} as const;

/** "12:34" or "1:02:03" (match clock) → seconds. Null when it does not parse. */
export function parseClock(s: string | null | undefined): number | null {
  if (!s) return null;
  const parts = s.trim().replace(/^-/, '').split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  const [h, m, sec] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
  return h * 3600 + m * 60 + sec;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const clamp01 = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);

/** Exact player name at the table for `name` (case-insensitive), else null. */
export function tablePlayer(name: unknown, players: string[]): string | null {
  if (typeof name !== 'string') return null;
  const n = name.trim().toLowerCase();
  return players.find((p) => p.toLowerCase() === n) ?? null;
}

/**
 * Cleans plays from the model (`time` on the match clock) or from a phone (`at` in ms): unknown
 * actions dropped, names not at the table become null, ids made unique, at most MAX_PLAYS.
 */
export function sanitizePlays(raw: unknown, players: string[], matchStartMs: number | null): Play[] {
  if (!Array.isArray(raw)) return [];
  const out: Play[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, MAX_PLAYS)) {
    if (!r || typeof r !== 'object') continue;
    const p = r as Record<string, unknown>;
    if (!PLAY_ACTIONS.includes(p.action as PlayAction)) continue;
    let id = str(p.id, 40) ?? `p${out.length + 1}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    let at: number | null = typeof p.at === 'number' && Number.isFinite(p.at) ? p.at : null;
    if (at === null && matchStartMs !== null) {
      const secs = parseClock(p.time as string);
      if (secs !== null) at = matchStartMs + secs * 1000;
    }
    out.push({
      id,
      at,
      actor: tablePlayer(p.actor, players),
      action: p.action as PlayAction,
      card: str(p.card, 200),
      target_card: str(p.target_card, 200),
      target_players: Array.isArray(p.target_players)
        ? [...new Set(p.target_players.map((t) => tablePlayer(t, players)).filter((t): t is string => !!t))]
        : [],
      result_owner: tablePlayer(p.result_owner, players),
      responds_to: str(p.responds_to, 40),
      confidence: clamp01(p.confidence),
      quote: str(p.quote, 300),
      speaker: str(p.speaker, 40),
      actor_is_speaker: p.actor_is_speaker === true,
      ...(p.deck_fixed === true ? { deck_fixed: true } : {}),
      ...(Array.isArray(p.candidates)
        ? { candidates: p.candidates.map((c) => tablePlayer(c, players)).filter((c): c is string => !!c) }
        : {}),
      ...(Array.isArray(p.holders)
        ? { holders: p.holders.map((c) => tablePlayer(c, players)).filter((c): c is string => !!c) }
        : {}),
      ...(p.source === 'recap' ? { source: 'recap' as const } : {}),
      ...(typeof p.part === 'string' && PART_ID.test(p.part) ? { part: p.part } : {}),
    });
  }
  // A reply to a play that is not there is no reply.
  const ids = new Set(out.map((p) => p.id));
  return out.map((p) => (p.responds_to && !ids.has(p.responds_to) ? { ...p, responds_to: null } : p));
}

// ─── Deck ownership ──────────────────────────────────────────────────────────

/** "Jötun Grunt", "jotun grunt!" → "jotun grunt". Both faces of "A // B" are indexed separately. */
export function normalizeCard(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type DeckIndex = Map<string, Set<string>>;

/** card (normalised) → the players whose decklist or command zone holds it. */
export function deckIndex(players: { player: string; commanders: string[]; decklist: string[] }[]): DeckIndex {
  const idx: DeckIndex = new Map();
  for (const p of players) {
    for (const card of [...p.commanders, ...p.decklist]) {
      for (const face of card.split('//')) {
        const k = normalizeCard(face);
        if (!k) continue;
        if (!idx.has(k)) idx.set(k, new Set());
        idx.get(k)!.add(p.player);
      }
    }
  }
  return idx;
}

export function cardOwners(idx: DeckIndex, card: string | null): string[] {
  if (!card) return [];
  const whole = idx.get(normalizeCard(card));
  if (whole) return [...whole];
  // "Swan Song" said for "Swan Song // …" or the other way round: try each face.
  const out = new Set<string>();
  for (const face of card.split('//')) for (const o of idx.get(normalizeCard(face)) ?? []) out.add(o);
  return [...out];
}

/**
 * Actions where the actor normally used a card of their own deck. Destroy / exile / return /
 * sacrifice / draw / concede and `other` are left alone: their `card` may be someone else's.
 */
const OWN_CARD_ACTIONS: ReadonlySet<PlayAction> = new Set(['cast', 'counter', 'play_land', 'activate', 'trigger', 'token', 'attack', 'block', 'copy', 'steal', 'tutor']);

/** What a player can do with a token or permanent that someone else's card gave them. */
const RESULT_ACTIONS: ReadonlySet<PlayAction> = new Set(['attack', 'block', 'activate', 'trigger', 'tutor']);

/**
 * The deck-ownership constraint (docs/ROAST_ACCURACY_DEC24.md §2): a card can only be used by a
 * player whose deck holds it, unless an earlier steal / copy handed it to someone else.
 *  - actor's deck has it → keep;
 *  - exactly one deck has it → that player is the actor (`deck_fixed`), even if the model said another;
 *  - several decks, none the actor's → actor unknown, `candidates` = those players (asks "Who did this?");
 *  - what a card left behind belongs to whoever got it: Gabo may attack with the Bird from Faisan's
 *    Swan Song, or search the land Salomon's Path to Exile gives;
 *  - no deck has it (unknown card, a mishearing, no decklists) → keep, unchanged.
 * Counters: a counter whose actor is the countered spell's actor is almost always a mix-up → review.
 */
export function checkPlays(plays: Play[], idx: DeckIndex): Play[] {
  const lentTo = new Map<string, Set<string>>(); // card → players it was stolen / copied for
  const gotFrom = new Map<string, Set<string>>(); // card → other players who got its token / result
  const aimedAt = new Map<string, Set<string>>(); // card → players it was used on (they may search)
  const add = (m: Map<string, Set<string>>, card: string, who: string) => {
    const k = normalizeCard(card);
    if (!m.has(k)) m.set(k, new Set());
    m.get(k)!.add(who);
  };
  const out: Play[] = [];
  for (const p0 of plays) {
    let p = p0;
    if (OWN_CARD_ACTIONS.has(p.action) && p.card) {
      const owners = cardOwners(idx, p.card);
      const k = normalizeCard(p.card);
      const borrowed = new Set([
        ...(lentTo.get(k) ?? []),
        ...(RESULT_ACTIONS.has(p.action) ? gotFrom.get(k) ?? [] : []),
        ...(p.action === 'tutor' ? aimedAt.get(k) ?? [] : []),
      ]);
      const allowed = new Set([...owners, ...borrowed]);
      if (owners.length > 0) p = { ...p, holders: [...allowed] };
      if (owners.length > 0 && !(p.actor && allowed.has(p.actor))) {
        if (owners.length === 1 && !borrowed.size) {
          p = { ...p, actor: owners[0], deck_fixed: true, confidence: Math.max(Math.min(p.confidence, 0.8), 0.7) };
        } else {
          p = { ...p, actor: null, candidates: [...allowed], confidence: Math.min(p.confidence, 0.4) };
        }
      }
    }
    if ((p.action === 'steal' || p.action === 'copy') && p.target_card) {
      const gets = p.result_owner ?? p.actor;
      if (gets) add(lentTo, p.target_card, gets);
    }
    if (p.action === 'counter' && p.responds_to && p.actor) {
      const countered = out.find((o) => o.id === p.responds_to);
      if (countered?.actor === p.actor) p = { ...p, confidence: Math.min(p.confidence, 0.4) };
    }
    if (p.action === 'token' && !p.result_owner && p.actor) p = { ...p, result_owner: p.actor };
    if (p.card) {
      if (p.result_owner && p.result_owner !== p.actor) add(gotFrom, p.card, p.result_owner);
      for (const t of p.target_players) if (t !== p.actor) add(aimedAt, p.card, t);
    }
    out.push(p);
  }
  return out;
}

// ─── Corrections overlay ─────────────────────────────────────────────────────

export const CORRECTION_KINDS = ['play', 'delete', 'add', 'speaker', 'cause', 'text', 'debate', 'debate_add', 'debate_delete'] as const;
export type CorrectionKind = (typeof CORRECTION_KINDS)[number];

/** Fields a person may change on a play. */
export interface PlayPatch {
  actor?: string | null;
  card?: string | null;
  action?: PlayAction;
  target_card?: string | null;
  target_players?: string[];
  result_owner?: string | null;
  at?: number | null;
  /** The line this one answers or results from. */
  responds_to?: string | null;
  /** New lines only: the line it goes right after; null = first. Absent = last (or by `at`). */
  after?: string | null;
}

/** A rules debate as a player says it was (services/recording/debates.ts). */
export interface DebatePatch {
  question?: string;
  argued?: string;
  outcome?: string;
  /** Written again because the plays it was about changed, not because a player said so. */
  follows?: boolean;
  /** What the rules say about this version of the debate. Set by the server only. */
  ruling?: RulesRuling;
}

/** What the fix rests on (services/recording/grounding.ts). Set by the server only. */
export interface BasisPatch {
  basis?: FixBasis;
  heard_at?: number;
}

export interface CausePatch {
  source_player?: string | null;
  source_card?: string | null;
}

export interface Correction {
  id: string;
  kind: CorrectionKind;
  /**
   * play id (play, delete), new line id chosen by the phone or '' (add), speaker label (speaker),
   * match event id (cause), recap part (text: "headline", "paragraph:0", "moment:2"),
   * debate id (debate, debate_delete), new debate id chosen by the phone (debate_add).
   */
  target: string;
  patch: PlayPatch & CausePatch & DebatePatch & BasisPatch & { player?: string | null; text?: string };
  created_by: string;
  created_at: string;
}

export interface CauseLike {
  event_id: string;
  source_player: string | null;
  source_card: string | null;
  damage_type: string;
  confidence: number;
  evidence_quote: string | null;
}

export interface KnownTargets {
  playIds: Set<string>;
  eventIds: Set<string>;
  /** Visible recap parts ("paragraph:0"). */
  partIds?: Set<string>;
  /** Debates everyone sees now. */
  debateIds?: Set<string>;
  /** Lines being added in the same request: they may be linked to. */
  newIds?: Set<string>;
}

/**
 * All the fixes of one tap. New lines may point at each other (`responds_to`, `after`), so they are
 * checked together: one bad fix refuses the lot, nothing is half stored.
 */
export function parseCorrections(
  body: unknown,
  players: string[],
  known: KnownTargets,
): Omit<Correction, 'id' | 'created_by' | 'created_at'>[] | string {
  const list = Array.isArray(body) ? body : [body];
  if (list.length === 0) return 'nothing to change';
  if (list.length > MAX_FIXES_PER_REQUEST) return `at most ${MAX_FIXES_PER_REQUEST} fixes at once`;
  const newIds = new Set<string>();
  for (const c of list) {
    if (c?.kind !== 'add' || typeof c.target !== 'string' || !c.target) continue;
    if (newIds.has(c.target)) return 'two new lines share an id';
    newIds.add(c.target);
  }
  const out: Omit<Correction, 'id' | 'created_by' | 'created_at'>[] = [];
  for (const c of list) {
    const clean = parseCorrection(c, players, { ...known, newIds });
    if (typeof clean === 'string') return clean;
    out.push(clean);
  }
  return out;
}

/**
 * Validates one correction a phone sends. `players` = names at the table; `known` = what it may
 * point at. Returns the clean correction (without id / author / time) or a reason.
 */
export function parseCorrection(
  body: unknown,
  players: string[],
  known: KnownTargets,
): Omit<Correction, 'id' | 'created_by' | 'created_at'> | string {
  if (!body || typeof body !== 'object') return 'correction must be an object';
  const b = body as Record<string, unknown>;
  const kind = b.kind as CorrectionKind;
  if (!CORRECTION_KINDS.includes(kind)) return 'unknown correction kind';
  const target = typeof b.target === 'string' ? b.target.trim().slice(0, 64) : '';
  const raw = (b.patch && typeof b.patch === 'object' ? b.patch : {}) as Record<string, unknown>;
  const name = (v: unknown): string | null | undefined | false => {
    if (v === undefined) return undefined;
    if (v === null) return null;
    return tablePlayer(v, players) ?? false;
  };
  const card = (v: unknown): string | null | undefined => (v === undefined ? undefined : str(v, 200));

  switch (kind) {
    case 'speaker': {
      if (!target) return 'speaker label is required';
      const player = name(raw.player);
      if (player === false || player === undefined) return 'player must be at the table (or null)';
      return { kind, target, patch: { player } };
    }
    case 'cause': {
      if (!known.eventIds.has(target)) return 'unknown log entry';
      const source_player = name(raw.source_player);
      if (source_player === false) return 'player must be at the table';
      const patch: CausePatch = {};
      if (source_player !== undefined) patch.source_player = source_player;
      if (raw.source_card !== undefined) patch.source_card = card(raw.source_card) ?? null;
      if (Object.keys(patch).length === 0) return 'nothing to change';
      return { kind, target, patch };
    }
    case 'text': {
      if (!PART_ID.test(target) || !known.partIds?.has(target)) return 'unknown part of the recap';
      if (typeof raw.text !== 'string') return 'text is required';
      // One part stays one part (a blank line would split it), and the recap never quotes anyone (R-A6).
      const max = target.startsWith('paragraph') ? 3000 : target === 'headline' ? 300 : 400;
      const text = dropLongQuotes(raw.text.replace(/\s*\n\s*/g, ' ').trim()).slice(0, max);
      // An empty key moment is a moment that did not happen; the rest always says something.
      if (!text && !target.startsWith('moment')) return 'text is required';
      return { kind, target, patch: { text } };
    }
    case 'debate_delete':
      if (!known.debateIds?.has(target)) return 'unknown debate';
      return { kind, target, patch: raw.follows === true ? { follows: true } : {} };
    case 'debate':
    case 'debate_add': {
      if (kind === 'debate' ? !known.debateIds?.has(target) : !NEW_DEBATE_ID.test(target) || known.debateIds?.has(target)) return 'unknown debate';
      const text = (v: unknown, max: number) => (typeof v === 'string' ? dropLongQuotes(v.replace(/\s+/g, ' ').trim()).slice(0, max) : '');
      const question = text(raw.question, 400);
      const outcome = text(raw.outcome, 600);
      if (!question || !outcome) return 'a debate needs a question and what the table decided';
      return { kind, target, patch: { question, argued: text(raw.argued, 800), outcome, ...(raw.follows === true ? { follows: true } : {}) } };
    }
    case 'delete':
      if (!known.playIds.has(target)) return 'unknown line';
      return { kind, target, patch: {} };
    case 'play':
    case 'add': {
      if (kind === 'play' && !known.playIds.has(target)) return 'unknown line';
      const patch: PlayPatch = {};
      for (const f of ['actor', 'result_owner'] as const) {
        const v = name(raw[f]);
        if (v === false) return `${f} must be at the table`;
        if (v !== undefined) patch[f] = v;
      }
      for (const f of ['card', 'target_card'] as const) if (raw[f] !== undefined) patch[f] = card(raw[f]) ?? null;
      if (raw.action !== undefined) {
        if (!PLAY_ACTIONS.includes(raw.action as PlayAction)) return 'unknown action';
        patch.action = raw.action as PlayAction;
      }
      if (Array.isArray(raw.target_players)) {
        patch.target_players = raw.target_players.map((t) => tablePlayer(t, players)).filter((t): t is string => !!t);
      }
      if (typeof raw.at === 'number' && Number.isFinite(raw.at)) patch.at = raw.at;
      const linkable = (v: unknown) => typeof v === 'string' && v !== target && (known.playIds.has(v) || !!known.newIds?.has(v));
      if (raw.responds_to !== undefined) {
        if (raw.responds_to !== null && !linkable(raw.responds_to)) return 'responds_to must be another line';
        patch.responds_to = raw.responds_to as string | null;
      }
      if (kind === 'add' && raw.after !== undefined) {
        if (raw.after !== null && !linkable(raw.after)) return 'after must be another line';
        patch.after = raw.after as string | null;
      }
      if (Object.keys(patch).length === 0) return 'nothing to change';
      if (kind === 'add') {
        if (!patch.actor && !patch.card) return 'a new line needs a player or a card';
        if (target && (!NEW_LINE_ID.test(target) || known.playIds.has(target))) return 'bad id for a new line';
      }
      return { kind, target, patch };
    }
  }
}

export interface Overlaid {
  plays: ShownPlay[];
  /** speaker label → player, the analysis' guess with every person's fix on top. */
  speakerMap: Map<string, string | null>;
  annotations: CauseLike[];
}

/** The fields of a line only: what the fix rests on is about the fix. */
function lineOf({ basis: _basis, heard_at: _at, ...patch }: Correction['patch']): PlayPatch {
  return patch as PlayPatch;
}

/** The decks do not rule `player` out for this line. */
export function canHold(p: Pick<Play, 'holders'>, player: string): boolean {
  return !p.holders?.length || p.holders.includes(player);
}

function needsReview(p: Play, corrected: boolean): boolean {
  if (corrected) return false;
  return !p.actor || p.confidence < PLAY_REVIEW_CONFIDENCE || (p.candidates?.length ?? 0) > 1;
}

/**
 * The order fixes were made. Those of one tap share their time and have random ids in the database,
 * so within a tap the new lines come first, each after the new line it follows (`after`).
 */
export function inOrder(corrections: Correction[]): Correction[] {
  const sorted = [...corrections].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const out: Correction[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j < sorted.length && sorted[j].created_at === sorted[i].created_at) j++;
    const tap = sorted.slice(i, j);
    let adds = tap.filter((c) => c.kind === 'add');
    while (adds.length) {
      const waiting = new Set(adds.map((c) => c.target).filter(Boolean));
      const ready = adds.filter((c) => !c.patch.after || !waiting.has(c.patch.after));
      const next = ready.length ? ready : adds; // Lines that follow each other in a circle: take them as they are.
      out.push(...next);
      adds = adds.filter((c) => !next.includes(c));
    }
    out.push(...tap.filter((c) => c.kind !== 'add'));
    i = j;
  }
  return out;
}

/**
 * The overlay. Corrections apply in the order they were made (later wins per field).
 * Never changes `original`.
 */
export function applyCorrections(
  original: { plays: Play[]; speakers: NarrationSpeaker[]; annotations: CauseLike[] },
  corrections: Correction[],
): Overlaid {
  const ordered = inOrder(corrections);

  // Voices: the analysis' guess, then what people said.
  const speakerMap = new Map<string, string | null>(original.speakers.map((s) => [s.label, s.player]));
  const learnedVoices = new Map<string, string | null>();
  for (const c of ordered) {
    if (c.kind === 'speaker') {
      speakerMap.set(c.target, c.patch.player ?? null);
      learnedVoices.set(c.target, c.patch.player ?? null);
    }
  }

  const fixedActor = new Set(ordered.filter((c) => c.kind === 'play' && 'actor' in c.patch).map((c) => c.target));
  const byId = new Map<string, ShownPlay>();
  const order: string[] = [];
  for (const p of original.plays) {
    const said = p.speaker && p.actor_is_speaker && !fixedActor.has(p.id) ? learnedVoices.get(p.speaker) : undefined;
    // The decks beat the voice: a label often mixes two people, so a card that player cannot hold stays put.
    const voice = said && canHold(p, said) ? said : undefined;
    const learned = voice !== undefined;
    byId.set(p.id, {
      ...p,
      ...(learned ? { actor: voice, confidence: 1, deck_fixed: false, candidates: undefined } : {}),
      corrected: false,
      learned,
      added: false,
      needs_review: false,
    });
    order.push(p.id);
  }

  const deleted = new Set<string>();
  /** New lines with no place of their own: last. */
  const loose = new Set<string>();
  for (const c of ordered) {
    if (c.kind === 'delete') deleted.add(c.target);
    else if (c.kind === 'play') {
      const p = byId.get(c.target);
      if (!p) continue;
      byId.set(c.target, {
        ...p,
        ...lineOf(c.patch),
        basis: c.patch.basis,
        // The decks were checked for the old card.
        ...('card' in c.patch && c.patch.card !== p.card ? { holders: undefined, candidates: undefined, deck_fixed: false } : {}),
        was: p.was ?? (p.added ? undefined : { actor: p.actor, action: p.action, card: p.card, result_owner: p.result_owner }),
        fixed_by: c.created_by,
        ...('actor' in c.patch ? { confidence: c.patch.actor ? 1 : 0, candidates: undefined, deck_fixed: false, learned: false } : {}),
        corrected: true,
      });
    } else if (c.kind === 'add') {
      const id = c.target || `u${c.id}`;
      byId.set(id, {
        id,
        at: c.patch.at ?? null,
        actor: c.patch.actor ?? null,
        action: c.patch.action ?? 'other',
        card: c.patch.card ?? null,
        target_card: c.patch.target_card ?? null,
        target_players: c.patch.target_players ?? [],
        result_owner: c.patch.result_owner ?? null,
        responds_to: c.patch.responds_to ?? null,
        confidence: 1,
        quote: null,
        speaker: null,
        actor_is_speaker: false,
        corrected: true,
        basis: c.patch.basis,
        learned: false,
        added: true,
        fixed_by: c.created_by,
        needs_review: false,
      });
      const after = c.patch.after;
      const at = after === null ? 0 : after === undefined ? -1 : order.indexOf(after) + 1;
      if (after === undefined || (after !== null && at === 0)) {
        order.push(id);
        loose.add(id);
      } else order.splice(at, 0, id);
    }
  }

  // Lines with a time stay in time order; one without sits right after the line before it.
  let last = -Infinity;
  const keyed = order.map((id, i) => {
    const p = byId.get(id)!;
    const key = p.at ?? (loose.has(id) ? Infinity : last);
    last = key;
    return { p, key, i };
  });
  keyed.sort((a, b) => (a.key === b.key ? a.i - b.i : a.key < b.key ? -1 : 1));
  const plays = keyed
    .filter(({ p }) => !deleted.has(p.id))
    .map(({ p }) => ({ ...p, needs_review: needsReview(p, p.corrected) }));

  const annotations = original.annotations.map((a) => ({ ...a }));
  for (const c of ordered) {
    if (c.kind !== 'cause') continue;
    let a = annotations.find((x) => x.event_id === c.target);
    if (!a) {
      a = { event_id: c.target, source_player: null, source_card: null, damage_type: 'other', confidence: 1, evidence_quote: null };
      annotations.push(a);
    }
    if ('source_player' in c.patch) a.source_player = c.patch.source_player ?? null;
    if ('source_card' in c.patch) a.source_card = c.patch.source_card ?? null;
    a.confidence = 1;
  }

  return { plays, speakerMap, annotations };
}

/** The recap parts people changed: part id → the newest text and who wrote it. The original stays stored. */
export function textEdits(corrections: Correction[]): Map<string, { text: string; by: string; at: string }> {
  const out = new Map<string, { text: string; by: string; at: string }>();
  for (const c of inOrder(corrections)) {
    if (c.kind === 'text' && typeof c.patch.text === 'string') out.set(c.target, { text: c.patch.text, by: c.created_by, at: c.created_at });
  }
  return out;
}

/**
 * What one tap on "this was X" stores: the fix of the line, plus — when the line is the voice
 * talking about its own play — "that voice is X", so every other line from it follows.
 */
export function actorFix(play: Pick<Play, 'id' | 'speaker' | 'actor_is_speaker'>, player: string | null) {
  const out: { kind: CorrectionKind; target: string; patch: PlayPatch & { player?: string | null } }[] = [
    { kind: 'play', target: play.id, patch: { actor: player } },
  ];
  if (play.speaker && play.actor_is_speaker && player) out.push({ kind: 'speaker', target: play.speaker, patch: { player } });
  return out;
}

/** How many other lines "that voice is `player`" really changes (for "Also fixed N lines from the same voice"). */
export function sameVoiceLines(plays: ShownPlay[], play: Pick<Play, 'id' | 'speaker' | 'actor_is_speaker'>, player: string | null): number {
  if (!play.speaker || !play.actor_is_speaker || !player) return 0;
  return plays.filter(
    (p) => p.id !== play.id && p.speaker === play.speaker && p.actor_is_speaker && !p.corrected && p.actor !== player && canHold(p, player),
  ).length;
}

// ─── Plays in words (roast and recap rewrite input) ──────────────────────────

const ACTION_WORDS: Record<PlayAction, string> = {
  cast: 'casts',
  counter: 'counters with',
  resolve: 'resolves',
  token: 'makes a token with',
  attack: 'attacks with',
  block: 'blocks with',
  destroy: 'destroys',
  exile: 'exiles',
  return: 'returns',
  draw: 'draws with',
  tutor: 'tutors with',
  activate: 'activates',
  trigger: 'triggers',
  play_land: 'plays the land',
  sacrifice: 'sacrifices',
  copy: 'copies',
  steal: 'steals',
  concede: 'concedes',
  other: 'does something with',
};

/** "Faisan counters with Swan Song → Heroic Intervention; result goes to Gabo [fixed by a player]". */
export function playLine(p: ShownPlay | Play, clock?: (ms: number) => string): string {
  const who = p.actor ?? 'someone (not sure who)';
  const parts = [`${clock && p.at !== null ? `${clock(p.at)}  ` : ''}${who} ${ACTION_WORDS[p.action]}${p.card ? ` ${p.card}` : ''}`];
  if (p.target_card) parts.push(`→ ${p.target_card}`);
  if (p.target_players.length) parts.push(`aimed at ${p.target_players.join(', ')}`);
  let line = parts.join(' ');
  if (p.result_owner && p.result_owner !== p.actor) line += `; the result goes to ${p.result_owner}`;
  const tags = [];
  if ('corrected' in p && p.corrected) tags.push('fixed by a player');
  else if ('needs_review' in p && p.needs_review) tags.push('uncertain');
  return line + (tags.length ? ` [${tags.join(', ')}]` : '');
}
