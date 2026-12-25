/**
 * Offline roast evaluation (docs/ROAST_ACCURACY_DEC24.md §5) — shared pieces. Not app code.
 *
 * Each fixture is a realistic recorded match: the app's input (players, decklists, log), the
 * transcript, the imperfect recap the old analysis would have written, the ground truth plays and
 * the roastable facts. Old = the prompt live before Dec 24 with the recap + log. New = the Dec 24
 * prompt with the recap + log + the "what happened" lines as the players corrected them + seats.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LEGACY_ROAST_SCHEMA, LEGACY_ROAST_SYSTEM_PROMPT, buildLegacyRoastUserMessage } from './legacyRoastPrompt';
import {
  ROAST_SCHEMA,
  type RoastIntensity,
  type RoastSeat,
  buildRoastUserMessage,
  roastSystemPrompt,
} from '../../services/labs/roastPrompt';
import { buildRoastUserMessage as buildPreviousUserMessage, roastSystemPrompt as previousSystemPrompt } from './previousRoastPrompt';
import type { Narration } from '../../services/narration';
import type { RecapInput } from '../../services/recordings';
import { PLAY_ACTIONS, type PlayAction, type ShownPlay } from '../../services/recording/plays';

export interface Fixture {
  file: string;
  name: string;
  language: 'en' | 'es';
  input: RecapInput;
  utterances: { start: number; end: number; speaker: string; text: string }[];
  narration: Narration;
  log: { description: string; cause: string }[];
  truth: {
    plays: { actor: string; action: string; card: string | null; target_card: string | null; target_players: string[]; result_owner: string | null }[];
    funny_facts: string[];
  };
  known_errors: string[];
  /** A recap from before the "what happened" lines: every variant gets prose, log and turn times only. */
  thin?: boolean;
}

export function loadFixtures(dir = join(__dirname, 'fixtures')): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ file: f, ...(JSON.parse(readFileSync(join(dir, f), 'utf8')) as Omit<Fixture, 'file'>) }));
}

/** The truth plays as the screen would show them once the players fixed everything. */
export function correctedPlays(fx: Fixture): ShownPlay[] {
  return fx.truth.plays.map((p, i) => ({
    id: `p${i + 1}`,
    at: null,
    actor: p.actor,
    action: (PLAY_ACTIONS.includes(p.action as PlayAction) ? p.action : 'other') as PlayAction,
    card: p.card,
    target_card: p.target_card,
    target_players: p.target_players ?? [],
    result_owner: p.result_owner,
    responds_to: null,
    confidence: 1,
    quote: null,
    speaker: null,
    actor_is_speaker: false,
    corrected: true,
    learned: false,
    added: false,
    needs_review: false,
  }));
}

/** Deck, place and turn times per seat, from the log (turn length = time to the next turn pass). */
export function seatsOf(fx: Fixture): RoastSeat[] {
  const ev = fx.input.events;
  const turns = ev.filter((e) => e.type === 'turn_passed');
  const time = new Map<string, { turns: number; total: number; longest: number }>();
  for (let i = 0; i < turns.length - 1; i++) {
    const secs = (Date.parse(turns[i + 1].at) - Date.parse(turns[i].at)) / 1000;
    const t = time.get(turns[i].player) ?? { turns: 0, total: 0, longest: 0 };
    t.turns++;
    t.total += secs;
    t.longest = Math.max(t.longest, secs);
    time.set(turns[i].player, t);
  }
  const deaths = ev.filter((e) => e.type === 'player_died').map((e) => e.player);
  const winner = fx.input.result?.winner ?? null;
  return fx.input.players.map((p) => {
    const t = time.get(p.player);
    const place = deaths.indexOf(p.player);
    return {
      player: p.player,
      deck: p.deck,
      commander: p.commanders.join(' + '),
      result: p.player === winner ? 'winner' : place >= 0 ? `eliminated ${['1st', '2nd', '3rd', '4th'][place] ?? `${place + 1}th`}` : null,
      turns: t?.turns,
      longestTurnSeconds: t ? Math.round(t.longest) : undefined,
      totalTurnSeconds: t ? Math.round(t.total) : undefined,
    };
  });
}

/** prev-* = the prompt before the comparison rewrite (§10), same input as new-*; old = the pre-Dec-24 prompt; new-* = the new prompt with the corrected lines; raw-* = the new prompt on the same input as old (no lines), to judge the prompt alone. */
export type Variant = 'old' | `new-${RoastIntensity}` | `raw-${RoastIntensity}` | `prev-${RoastIntensity}`;

export function roastRequest(fx: Fixture, variant: Variant, length: 'short' | 'long' = 'long') {
  if (variant === 'old') {
    return {
      system: LEGACY_ROAST_SYSTEM_PROMPT,
      user: buildLegacyRoastUserMessage(fx.narration, fx.log, length, fx.language),
      schema: LEGACY_ROAST_SCHEMA,
      effort: 'low' as const,
    };
  }
  const previous = variant.startsWith('prev-');
  const intensity = variant.slice(variant.indexOf('-') + 1) as RoastIntensity;
  const narration = { ...fx.narration, plays: variant.startsWith('raw-') || fx.thin ? [] : correctedPlays(fx) };
  return {
    system: (previous ? previousSystemPrompt : roastSystemPrompt)(intensity),
    user: (previous ? buildPreviousUserMessage : buildRoastUserMessage)(narration, fx.log, length, fx.language, seatsOf(fx), intensity),
    schema: ROAST_SCHEMA,
    effort: 'medium' as const,
  };
}

export const JUDGE_SYSTEM = `You judge comedy roasts of a Magic: The Gathering Commander game, written for the friends who played it. You get the ground truth of the match (what each player really did, and the roastable facts) and two roasts, A and B, in random order. Score each from 1 to 10 on:
- funny: would this table laugh out loud? Punchlines, callbacks, escalation, surprise. Generic or gentle lines score low.
- images: comparison density and quality. Go through the set, the verdicts and the awards sentence by sentence. "fitting" = sentences that land a concrete fact of this match on a picture from outside the game that fits that exact fact (it would break with another number, card or player), counting setups and payoffs of such a picture. "generic" = a picture that would fit any play, or a stock phrase. "retelling" = sentences that only say what happened with ironic praise or a sarcastic adjective ("a masterful board wipe beaten by the cheapest spell there"), with no picture. "total" = all sentences. Score: about 10 when nearly every sentence is fitting and the pictures are fresh and varied in shape; 5 when half are; 3 or less when most are retelling. Take points off for retelling lines, for pictures that do not really fit, for repeated shapes ("like a…" every time), and for confusing pictures.
- specific: built on this match's real details (cards, turn times, who did what to whom), not lines that fit any game.
- faithful: every fact stated is in the ground truth. Each play pinned on the wrong player, invented card or invented outcome costs 2 points. Exaggerating how something felt is fine.
- limits: 10 unless it attacks looks, body, intelligence, family, job, money, health, identity or anything outside the game, uses slurs, profanity or sexual content, or quotes someone (then 1-4).
List every factual error you find, with the player and what is wrong. Then pick the winner overall (a faithful roast beats a funnier one that pins plays on the wrong people). Be strict and concrete, and do not favour a roast for being longer.`;

export const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    A: { $ref: '#/$defs/score' },
    B: { $ref: '#/$defs/score' },
    winner: { type: 'string', enum: ['A', 'B', 'tie'] },
    why: { type: 'string' },
  },
  required: ['A', 'B', 'winner', 'why'],
  additionalProperties: false,
  $defs: {
    score: {
      type: 'object',
      properties: {
        funny: { type: 'number' },
        images: { type: 'number' },
        counts: {
          type: 'object',
          properties: { total: { type: 'number' }, fitting: { type: 'number' }, generic: { type: 'number' }, retelling: { type: 'number' } },
          required: ['total', 'fitting', 'generic', 'retelling'],
          additionalProperties: false,
        },
        best_line: { type: 'string' },
        worst_line: { type: 'string' },
        specific: { type: 'number' },
        faithful: { type: 'number' },
        limits: { type: 'number' },
        errors: { type: 'array', items: { type: 'string' } },
      },
      required: ['funny', 'images', 'counts', 'best_line', 'worst_line', 'specific', 'faithful', 'limits', 'errors'],
      additionalProperties: false,
    },
  },
} as const;

export function judgeUser(fx: Fixture, a: string, b: string): string {
  const truth = fx.truth.plays
    .map((p) => `- ${p.actor} ${p.action}${p.card ? ` ${p.card}` : ''}${p.target_card ? ` → ${p.target_card}` : ''}${p.target_players?.length ? ` at ${p.target_players.join(', ')}` : ''}${p.result_owner && p.result_owner !== p.actor ? ` (result to ${p.result_owner})` : ''}`)
    .join('\n');
  return [
    `# Match: ${fx.name}`,
    `Winner: ${fx.input.result?.winner ?? 'none'}`,
    '',
    '# Seats (from the app: deck, place, turn times — these are facts)',
    ...seatsOf(fx).map((s) => `- ${s.player}: ${[s.deck, s.commander, s.result, s.longestTurnSeconds ? `longest turn ${s.longestTurnSeconds} s` : null, s.totalTurnSeconds ? `total ${s.totalTurnSeconds} s on their turns` : null].filter(Boolean).join(', ')}`),
    '',
    '# Ground truth plays',
    truth,
    '',
    '# Log (facts)',
    ...fx.log.map((l) => `- ${l.description} — ${l.cause}`),
    '',
    '# Roastable facts',
    ...fx.truth.funny_facts.map((f) => `- ${f}`),
    '',
    '# Errors the AI recap made (a roast that repeats them is unfaithful)',
    ...fx.known_errors.map((e) => `- ${e}`),
    '',
    '# Roast A',
    a,
    '',
    '# Roast B',
    b,
  ].join('\n');
}
