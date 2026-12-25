/**
 * M2 — the AI analysis of a recorded match (ANL-001 speaker mapping, ANL-002 attribution, ANL-003
 * narrative), run on the recording phone with the recording player's own Claude key.
 *
 * ADR-010 (docs/planning/07_ARCHITECTURE.md): one call does all three, as in the SPIKE-001 runs
 * that explained 89/90 and 18/18 log entries; `claude-opus-5-5` (the model the spike and the
 * existing stats report / roast code use), effort high, strict JSON schema output, validated here;
 * annotations below confidence 0.6 or for unknown causes are dropped.
 *
 * Input: the merged transcript text (from our server, deleted after the review), the match log,
 * players, decks, commanders, colours and decklists. Never audio.
 * The prompt asks for game facts only: no emotions, mood or identity from voices (R-A1), no
 * non-game talk (R-A3).
 *
 * Everything but `runAnalysis` is pure and unit-tested.
 */
import type { NarrationRulesDebate, NarrationSpeaker, TranscriptUtterance } from '@/db/schema';
import { PLAYS_SCHEMA, type Play, cardOwners, checkPlays, deckIndex, sanitizePlays } from '@/services/recording/plays';
import type { RecapInput, RecapPayload } from '@/services/recordings';

export const ANALYSIS_MODEL = 'claude-opus-5-5';
export const MIN_CONFIDENCE = 0.6;
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const TIMEOUT_MS = 10 * 60_000;

const DAMAGE = ['combat', 'commander', 'spell', 'ability', 'lifegain', 'other', 'unknown'] as const;

export const ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['speakers', 'events', 'plays', 'headline', 'narrative', 'key_moments', 'rules_debates'],
  properties: {
    plays: PLAYS_SCHEMA,
    speakers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'player', 'confidence', 'evidence'],
        properties: {
          label: { type: 'string' },
          player: { type: ['string', 'null'] },
          confidence: { type: 'number' },
          evidence: { type: 'string' },
        },
      },
    },
    events: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['event_id', 'attributed', 'source_player', 'source_card', 'damage_type', 'confidence', 'evidence_quote'],
        properties: {
          event_id: { type: 'string' },
          attributed: { type: 'boolean' },
          source_player: { type: ['string', 'null'] },
          source_card: { type: ['string', 'null'] },
          damage_type: { type: 'string', enum: [...DAMAGE] },
          confidence: { type: 'number' },
          evidence_quote: { type: 'string' },
        },
      },
    },
    headline: { type: 'string' },
    narrative: { type: 'string' },
    key_moments: { type: 'array', items: { type: 'string' } },
    rules_debates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'argued', 'outcome'],
        properties: { question: { type: 'string' }, argued: { type: 'string' }, outcome: { type: 'string' } },
      },
    },
  },
} as const;

export interface Analysis {
  speakers: NarrationSpeaker[];
  events: {
    event_id: string;
    attributed: boolean;
    source_player: string | null;
    source_card: string | null;
    damage_type: (typeof DAMAGE)[number];
    confidence: number;
    evidence_quote: string;
  }[];
  /** Raw from the model (match-clock `time`); cleaned and checked in analysisToRecap. Missing in older outputs. */
  plays?: unknown[];
  headline: string;
  narrative: string;
  key_moments: string[];
  rules_debates: NarrationRulesDebate[];
}

export type AnalysisLanguage = 'en' | 'es';

export function systemPrompt(language: AnalysisLanguage): string {
  const lang = language === 'es' ? 'Spanish (Mexico)' : 'English';
  return `You analyse a recording of a Magic: The Gathering Commander game played in person.

You are given two things:
1. The match log from a life-tracking app. It is the source of truth for WHAT happened and WHEN: life changes, poison, commander damage, eliminations and turn passes, each with a time on the match clock. Never change, add or remove log entries.
2. A speech-to-text transcript of the table, with a speaker label per line and times on the same match clock. Speaker labels are arbitrary: they are not player names. The transcript has errors, may mix Spanish and English, and contains talk that is not about the game. Gaps in the times are pauses: nothing was recorded then.

Your job is to explain WHY each log entry happened, using only what was said.

Step 1 — work out who is speaking. The speaker labels come from an automatic diarizer and are a weak hint only: one label often contains two or three people, and one person is often split across labels. The decks are the strong evidence:
- Each player's commander, deck colours (W U B R G) and decklist are given. A card that someone casts, plays, activates, holds or reveals belongs to the player whose decklist contains it. If it is in nobody's list, use its colours: a card can only be in a deck whose colour identity includes it.
- Also use: whose turn it is, who is addressed by name right before reacting, who reacts right after their own life total changes, and anyone who says their own name.
- When the label and the deck evidence disagree, the deck evidence wins.
In "speakers", give the player each label MOSTLY is, with lower confidence when the label is mixed, and say so in the evidence line. Use only what was said and the game facts: never voice characteristics.

Step 2 — for every life_change, poison_change, commander_damage and player_died entry in the log, find the cause in the talk from roughly 60 seconds before to 15 seconds after the entry. Give the player who caused it, the card if one is named, and the kind of damage. Skip turn_passed entries.

Step 3 — list the plays ("plays"): every card cast, countered, resolved, activated or triggered, every token made, every attack that mattered, every removal, steal, copy, tutor and concession that the talk supports, in time order, ids "p1", "p2", …. One play per action, each with its own actor:
- actor = the player who USED the card: cast it, countered with it, attacked with it, controls the permanent whose ability it is. card = that card. target_card / target_players = what it was aimed at.
- Keep the stack apart. If A casts a removal spell, B answers with a protection spell and C counters B's spell, that is three plays (cast by A; cast by B, responds_to the first; counter by C, responds_to the second), then one more for each token made (responds_to the play that made it) and one if the first spell resolves (responds_to that spell). Never merge them, never give one player's play to another because they are talked about together.
- result_owner = the player who GETS what the play makes or returns, read from the card's text: tokens, stolen or copied cards, cards returned to hand. It is often not the actor: Swan Song, Beast Within, Generous Gift, Pongify and every "target player creates / draws / gains control" effect give the result to another player. For Swan Song the Bird goes to the controller of the countered spell.
- Who said it is not who did it. "Rulo just cast Cyclonic Rift" said by Faisan is Rulo's play. Set actor_is_speaker = true only when the quote is the actor speaking about their own play ("I cast…", "bajo…", "le pego con…", "respondo con…"), and give the quote's speaker label in "speaker".
- The decks decide: the actor of a cast, counter, activation, attack or token must be a player whose decklist or commanders hold the card, unless an earlier steal or copy gave it to them. If the talk names a card that only one deck holds, that deck's player is the actor, whatever the speaker label says.
- If you cannot tell who did it, set actor = null and a low confidence. Never guess the subject from who was speaking or whose turn it was alone. A blank is better than a wrong name: the players fix blanks in one tap.
- time = the match-clock time of the supporting line. quote = one short game sentence at most, repaired, never personal talk (null when none fits).

Reading the transcript: it is machine speech-to-text and it mishears. Read it for meaning. Repair what the context makes obvious (a word that sounds like a game term next to a matching log entry is that game term; a garbled name that sounds like a card in the speaker's decklist is that card). Do not repair into something the log or the decks contradict.

Rules:
- Only attribute what the transcript supports. If the cause is not clear, set attributed = false, damage_type = "unknown", and leave the rest null. A wrong guess is worse than a blank.
- Confidence is your honest estimate that the attribution is correct.
- Name a card only when it is in a decklist, or is said clearly and fits that player's colours. Never swap in a better-known card with a similar effect.
- Evidence quotes are one short sentence at most, about the game only, with obvious mishearings repaired. Never quote personal conversation.
- Describe game facts only. Never describe or guess anyone's emotions, mood, health, identity or any personal trait.
- Ignore everything that is not about the game: do not summarise, quote or refer to it.
- Quotes go only in evidence_quote and the speakers' evidence lines. The headline, narrative, key moments and rules debates never quote anyone: tell what happened in your own words.
- No profanity, slurs or crude language anywhere, even if the table used it: leave it out or say it plainly.
- If players argue or ask about a rule, add it to rules_debates: "question" = the rules question with the situation it came up in (the cards, who controls them, what was on the stack or in combat), "argued" = what each side claimed, by player when it is clear who, "outcome" = what the table agreed on and played, or that it was left open. Report the table's agreement as it was, even if you think it is wrong: never say or hint there whether it was correct, a separate step checks it against the rules. If what the table said it did disagrees with the log, the log wins.
- The narrative is short: two or three paragraphs separated by a blank line, 150 words at most in total. Tell the arc of the game and the turning point. Key moments: six at most, one line each.
- Write the headline, narrative, key moments, evidence lines and rules debates in ${lang}. Card names always stay in English, spelled as in the decklists.

The <result> block is the recorded outcome and is final: the narrative must end with that winner.

Return one entry in "events" for every non-turn log entry, using its event_id. The narrative and key moments must agree with "plays": the same player did the same thing in both.`;
}

const clock = (seconds: number) => {
  const neg = seconds < 0;
  const s = Math.abs(Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${neg ? '-' : ''}${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
};

function describeEvent(e: RecapInput['events'][number]): string {
  const sign = e.delta > 0 ? '+' : '−';
  const n = Math.abs(e.delta);
  switch (e.type) {
    case 'life_change':
      if (e.delta === 0) return `${e.player} comes back into the game after being eliminated`;
      return `${e.player} ${sign}${n} life`;
    case 'poison_change':
      return `${e.player} ${sign}${n} poison`;
    case 'commander_damage':
      return `${e.player} takes ${n} commander damage from ${e.sourceCommander ?? 'unknown commander'}`;
    case 'player_died':
      return `${e.player} is eliminated`;
    case 'turn_passed':
      return `turn passes to ${e.player}`;
    default:
      return `${e.player} ${e.type}`;
  }
}

const onClock = (input: Pick<RecapInput, 'match'>) => {
  const start = new Date(input.match.createdAt).getTime();
  return (ms: number) => clock((ms - start) / 1000);
};

export function matchLogText(input: Pick<RecapInput, 'match' | 'events'>): string {
  const rel = onClock(input);
  return input.events.map((e) => `${rel(new Date(e.at).getTime())}  ${e.id}  ${e.type}  ${describeEvent(e)}`).join('\n');
}

export function talkText(input: Pick<RecapInput, 'match'>, utterances: TranscriptUtterance[]): string {
  const rel = onClock(input);
  return utterances.map((u) => `${rel(u.start)}  ${u.speaker}: ${u.text}`).join('\n');
}

/** The user message: players, result, log and transcript on one clock (seconds from match start). */
export function buildUserMessage(input: RecapInput, utterances: TranscriptUtterance[]): string {
  const players = input.players
    .map(
      (p) =>
        `- ${p.player} — deck "${p.deck}", commander ${p.commanders.join(' + ')}, colours ${p.colors.length ? p.colors.join('') : 'colourless'}` +
        (p.decklist.length ? `\n  decklist: ${p.decklist.join('; ')}` : '\n  decklist: not available'),
    )
    .join('\n');
  const log = matchLogText(input);
  const talk = talkText(input, utterances);
  const order = turnOrder(input);
  const r = input.result;
  const result = !r ? 'not recorded' : r.isDraw ? 'draw' : `${r.winner ?? 'unknown'} won (recorded as: ${r.winCondition ?? 'unknown'})`;
  return `<players>\n${players}\n</players>
${order.length ? `\n<turn_order>${order.join(' → ')} (from the turn passes in the log; the first player listed took the first turn)</turn_order>\n` : ''}
<result>${result}</result>

<match_log>
Times are minutes:seconds from the start of the match.
${log}
</match_log>

<transcript>
Same clock as the match log.
${talk}
</transcript>`;
}

/** Seat order as the turn passes show it: each player once, in the order they first took a turn. */
export function turnOrder(input: RecapInput): string[] {
  const out: string[] = [];
  for (const e of input.events) if (e.type === 'turn_passed' && !out.includes(e.player)) out.push(e.player);
  return out;
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const strOrNull = (v: unknown) => v === null || isStr(v);

/** Validates the model's JSON against the schema's shape. Null when it does not fit. */
export function parseAnalysis(text: string): Analysis | null {
  let a: any;
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  if (!a || typeof a !== 'object') return null;
  if (!isStr(a.headline) || !isStr(a.narrative) || !Array.isArray(a.speakers) || !Array.isArray(a.events)) return null;
  if (!Array.isArray(a.key_moments) || !Array.isArray(a.rules_debates)) return null;
  for (const s of a.speakers) {
    if (!s || !isStr(s.label) || !strOrNull(s.player) || !isNum(s.confidence) || !isStr(s.evidence)) return null;
  }
  for (const e of a.events) {
    if (!e || !isStr(e.event_id) || typeof e.attributed !== 'boolean' || !strOrNull(e.source_player)) return null;
    if (!strOrNull(e.source_card) || !DAMAGE.includes(e.damage_type) || !isNum(e.confidence) || !isStr(e.evidence_quote)) return null;
  }
  if (a.plays !== undefined && !Array.isArray(a.plays)) return null;
  if (!a.key_moments.every(isStr)) return null;
  if (!a.rules_debates.every((d: any) => d && isStr(d.question) && isStr(d.outcome))) return null;
  return a as Analysis;
}

/**
 * What the server stores: only attributed causes at or above the threshold, for entries that are
 * really in this match's log, from players really in the match.
 */
export function analysisToRecap(a: Analysis, input: RecapInput, model: string): RecapPayload {
  const events = new Set(input.events.filter((e) => e.type !== 'turn_passed').map((e) => e.id));
  const players = new Set(input.players.map((p) => p.player.toLowerCase()));
  const names = input.players.map((p) => p.player);
  const idx = deckIndex(input.players);
  const plays: Play[] = checkPlays(sanitizePlays(a.plays ?? [], names, new Date(input.match.createdAt).getTime()), idx);
  // Same deck rule for the log causes: a card only one deck holds was that player's.
  const causePlayer = (e: Analysis['events'][number]) => {
    const said = e.source_player && players.has(e.source_player.toLowerCase()) ? e.source_player : null;
    if (e.damage_type === 'other') return said;
    const owners = cardOwners(idx, e.source_card);
    return owners.length === 1 ? owners[0] : said;
  };
  return {
    model,
    plays,
    headline: a.headline,
    narrative: a.narrative,
    key_moments: a.key_moments.slice(0, 6),
    rules_debates: a.rules_debates,
    speakers: a.speakers.map((s) => ({
      ...s,
      player: s.player && players.has(s.player.toLowerCase()) ? s.player : null,
    })),
    annotations: a.events
      .filter(
        (e) =>
          e.attributed && e.damage_type !== 'unknown' && e.confidence >= MIN_CONFIDENCE && events.has(e.event_id),
      )
      .map((e) => ({
        event_id: e.event_id,
        source_player: causePlayer(e),
        source_card: e.source_card,
        damage_type: e.damage_type,
        confidence: e.confidence,
        evidence_quote: e.evidence_quote.trim() || null,
      })),
  };
}

/** The Messages API request body. Pure; the key is not part of it. */
export function buildAnalysisRequest(input: RecapInput, utterances: TranscriptUtterance[], language: AnalysisLanguage) {
  return {
    model: ANALYSIS_MODEL,
    max_tokens: 32000,
    system: systemPrompt(language),
    output_config: { effort: 'high', format: { type: 'json_schema', schema: ANALYSIS_SCHEMA } },
    messages: [{ role: 'user', content: buildUserMessage(input, utterances) }],
  };
}

export type AnalysisResult =
  | { ok: true; recap: RecapPayload }
  | { ok: false; kind: 'key' | 'retry' | 'declined' | 'invalid'; status?: number };

/** One call to Claude with the player's key, straight from the phone; invalid JSON is retried once. */
export async function runAnalysis(
  key: string,
  input: RecapInput,
  utterances: TranscriptUtterance[],
  language: AnalysisLanguage,
): Promise<AnalysisResult> {
  const body = JSON.stringify(buildAnalysisRequest(input, utterances, language));
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
        body,
      });
    } catch {
      return { ok: false, kind: 'retry' };
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401 || res.status === 403) return { ok: false, kind: 'key', status: res.status };
    if (!res.ok) return { ok: false, kind: 'retry', status: res.status };
    const msg = (await res.json().catch(() => null)) as { stop_reason?: string; content?: { type: string; text?: string }[] } | null;
    if (msg?.stop_reason === 'refusal') return { ok: false, kind: 'declined' };
    const text = msg?.content?.find((b) => b.type === 'text')?.text ?? '';
    const parsed = parseAnalysis(text);
    if (parsed) return { ok: true, recap: analysisToRecap(parsed, input, ANALYSIS_MODEL) };
  }
  return { ok: false, kind: 'invalid' };
}
