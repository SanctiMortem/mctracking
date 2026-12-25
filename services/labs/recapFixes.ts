/**
 * LABS (M2) — two ways to get facts into a recap without its recording
 * (docs/ROAST_ACCURACY_DEC24.md §9). Both run on this phone with the user's own Claude key and work
 * from what the server still has: the recap text, the lines, the log causes and the decklists.
 *
 *  - "Tell it what really happened": a player writes it in their own words; Claude turns that into
 *    lines, each with its own player; the player confirms them; they are stored as fixes.
 *    Each line is held against the recording while its text exists, and against the log and the decks
 *    always (evidence.ts, services/recording/grounding.ts): what is contradicted needs "Apply anyway".
 *  - "Break the recap into lines": an older recap has only prose; Claude lists the plays the prose
 *    tells, marked as taken from the text. There the decklists do overrule (`checkPlays`): the prose
 *    is the AI's own earlier guess.
 *
 * Pure and unit-tested; recapFixesRun.ts makes the calls.
 */
import { CHECK_SCHEMA, EVIDENCE_RULES, type Recording, readCheck, recordingText } from '@/services/labs/evidence';
import { recapParts } from '@/services/labs/recapRewrite';
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { Narration, NarrationAnnotation } from '@/services/narration';
import type { FixCheck, SentFix } from '@/services/recording/grounding';
import {
  PLAY_ACTIONS,
  type Play,
  applyCorrections,
  cardOwners,
  checkPlays,
  deckIndex,
  playLine,
  sanitizePlays,
  tablePlayer,
} from '@/services/recording/plays';
import type { RecapInput } from '@/services/recordings';

export type Decks = Pick<RecapInput, 'players' | 'result'>;
export type NewFix = SentFix;

const nullable = { type: ['string', 'null'] } as const;
const LINE_FIELDS = {
  id: { type: 'string' },
  actor: nullable,
  action: { type: 'string', enum: [...PLAY_ACTIONS] },
  card: nullable,
  target_card: nullable,
  target_players: { type: 'array', items: { type: 'string' } },
  result_owner: nullable,
  responds_to: nullable,
} as const;

const obj = <P extends Record<string, unknown>>(properties: P) =>
  ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false }) as const;

/** How a line is built; the same rules as the analysis of a recording (services/recording/analysis.ts, step 3). */
const LINE_RULES = `How to write lines, in the order things happened:
- One line per action, each with its own actor. actor = the player who USED the card: cast it, countered with it, attacked with it, searched. action = one of the allowed words. card = the card they used.
- Keep the stack apart. A casts removal, B responds with a protection spell, C counters B's spell: that is three lines by three players, never one. Then one line for each token made and, if the first spell still happened, one "resolve" line for it by the player who cast it, and one "tutor" line for a player who searches their library because of it.
- responds_to = the id of the line this one answers on the stack, or the line that caused it: a counter → the spell it counters; a token → the spell that made it; a "resolve" → the cast it resolves; a search → the "resolve" line. Null only for the first line of a stack or a play on its own.
- result_owner = who GETS what is made or returned, read from the card's text; often not the actor. Swan Song gives its 2/2 Bird to the controller of the spell it countered; Path to Exile lets the controller of the exiled creature search for a basic land; Beast Within, Generous Gift, Pongify and Rapid Hybridization give the creature to the controller of what was destroyed. A "token" line has as actor the player whose card makes the token, as card that card, and as result_owner the player who gets it.
- A "tutor" line has as card the card that lets them search, and as target_card what they look for.
- card and target_card: the English name as in the decklists. When only a description is known ("a hexproof spell", "a basic land", "ninjas"), that description in lower case; null when there is not even that.`;

export function decksText(input: Decks): string[] {
  const r = input.result;
  return [
    '# Players and decks',
    ...input.players.map((p) => `- ${p.player}: commander ${p.commanders.join(' + ')}; decklist: ${p.decklist.length ? p.decklist.join('; ') : 'not available'}`),
    ...(r ? ['', `Result: ${r.isDraw ? 'draw' : `${r.winner ?? 'unknown'} won`}`] : []),
  ];
}

const recapText = (n: Narration) => ['# The recap as it stands', ...recapParts(n).map((p) => `[${p.part}] ${p.text}`)];

/** A log cause with its entry id; `description` is the log line as the app shows it. */
function causesText(log: RoastLogLine[]): string[] {
  const rows = log.filter((l) => l.event_id);
  return rows.length ? ['', '# Log entries and what the recap says caused them', ...rows.map((l) => `[${l.event_id}] ${l.description} — ${l.cause}`)] : [];
}

// ─── "Tell it what really happened" ──────────────────────────────────────────

export const MAX_TELL_CHARS = 2000;

export const TELL_SCHEMA = obj({
  lines: { type: 'array', items: obj({ ...LINE_FIELDS, replaces: nullable, check: CHECK_SCHEMA }) },
  remove: { type: 'array', items: obj({ id: { type: 'string' }, check: CHECK_SCHEMA }) },
  causes: { type: 'array', items: obj({ event_id: { type: 'string' }, source_player: nullable, source_card: nullable, check: CHECK_SCHEMA }) },
});

export const TELL_SYSTEM_PROMPT = `A player of a Magic: The Gathering Commander game corrects the AI-written recap of it, in their own words, in English or Spanish. Turn what they wrote into structured lines, as they say it, also where the recap or the current lines say something else.

${LINE_RULES}

Reading the player's words:
- "I", "me", "yo", "mi" are the writer, whose name is given. Match nicknames and misspelled names to the players at the table.
- Only lines for what they tell, plus what the rules make follow directly from it: a countered spell does nothing, so the spell it answered resolves; the resolved spell's own effect happens. Nothing else.
- card: name it when they name it, or when their description ("a hexproof spell", "un counter") fits exactly one card that this player could have used, going by the transcript, the recap, the current lines and that player's decklist together. Otherwise put their own short description in lower case, as they wrote it ("a hexproof spell", "a counterspell"), never a guess and never a card name used as a description. A player's name never goes in card.
- If what they describe only works with one card (a counterspell that gave the other player a 2/2 Bird is Swan Song) and that card is in that player's decklist, name it.
- actor null only when they do not say who and neither the transcript nor anything else settles it.
- Wrong on one point does not mean wrong on all: if they only say who did NOT do something, fix that one point and leave the actor null unless the decklists settle it.

Against the current lines (each has its id in brackets; there may be none):
- replaces = the id of the current line that tells the same moment, right or wrong; null when there is none. One current line is replaced at most once.
- remove = ids of current lines that, by what the player says, did not happen or tell the same moment a second time. Never remove a line the player says nothing about.
- Give your own lines new ids "n1", "n2", …. responds_to may point at your lines or at a current line you keep.

causes = log entries whose stated cause is wrong by what the player says, with the right player and card (null for what they do not say). Only entries listed in the input; usually none.

${EVIDENCE_RULES}
One "check" for each line, each removal (is it true that it did not happen?) and each cause. A line that only follows from another by the rules has that line's check.

If the text tells nothing about the game that can be made into a line, return empty lists.`;

export function buildTellMessage(
  narration: Narration,
  log: RoastLogLine[],
  input: Decks & Pick<RecapInput, 'match' | 'events'>,
  words: string,
  rec: Recording,
  language: ReportLanguage,
): string {
  const plays = narration.plays ?? [];
  return [
    ...decksText(input),
    '',
    ...recapText(narration),
    '',
    '# Current lines',
    ...(plays.length ? plays.map((p) => `[${p.id}] ${playLine(p)}`) : ['none']),
    ...causesText(log),
    ...recordingText(input, rec, language),
    '',
    `# What ${narration.me ?? 'a player of the match'} says really happened${narration.me ? ` (the writer: "I" / "yo" is ${narration.me})` : ''}`,
    words.trim().slice(0, MAX_TELL_CHARS),
  ].join('\n');
}

export type TellLine = Play & {
  /** The current line this one takes the place of; null = a new line. */
  replaces: string | null;
  /** The decks say otherwise: the players whose deck has the card, when the actor is not one of them. */
  deck_says?: string[];
};
export type TellProposal = {
  lines: TellLine[];
  remove: string[];
  causes: { event_id: string; source_player: string | null; source_card: string | null }[];
  /** What each fix rests on, by the line, removed line or log entry it is about. */
  checks: Record<string, FixCheck>;
};

/**
 * The model's JSON → what the player is asked to confirm. Null = unreadable. Ids are final here: a
 * line that replaces one keeps its id, a new one gets `t<seed><n>`, and links follow.
 */
export function parseTell(text: string, narration: Pick<Narration, 'plays' | 'annotations'>, log: RoastLogLine[], input: Decks, seed: string, rec: Recording = { talk: [], state: 'gone' }): TellProposal | null {
  let a: { lines?: unknown; remove?: unknown; causes?: unknown };
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  if (!a || typeof a !== 'object' || !Array.isArray(a.lines)) return null;
  const names = input.players.map((p) => p.player);
  const current = new Set((narration.plays ?? []).map((p) => p.id));
  const raw = (a.lines as Record<string, unknown>[]).filter((l) => l && typeof l === 'object' && PLAY_ACTIONS.includes(l.action as Play['action'])).slice(0, 30);

  const taken = new Set<string>();
  const finalId = new Map<string, string>();
  const replaces = raw.map((l, i) => {
    const r = typeof l.replaces === 'string' && current.has(l.replaces) && !taken.has(l.replaces) ? l.replaces : null;
    if (r) taken.add(r);
    finalId.set(String(l.id), r ?? `t${seed}${i}`);
    return r;
  });
  const link = (v: unknown, self: string) => {
    if (typeof v !== 'string') return null;
    const id = finalId.get(v) ?? (current.has(v) ? v : null);
    return id === self ? null : id;
  };
  const clean = sanitizePlays(
    raw.map((l, i) => ({ ...l, id: replaces[i] ?? `t${seed}${i}`, responds_to: null, confidence: 1 })),
    names,
    null,
  );
  // What the player says wins; the decks fill a blank and warn.
  const idx = deckIndex(input.players);
  const checked = checkPlays(clean, idx);
  const lines = clean.map((p, i): TellLine => {
    const c = checked[i];
    const actor = p.actor ?? c.actor;
    return {
      ...p,
      actor,
      result_owner: p.result_owner ?? (p.action === 'token' ? actor : null),
      responds_to: link(raw[i].responds_to, p.id),
      replaces: replaces[i],
      ...(p.actor && c.actor !== p.actor ? { deck_says: cardOwners(idx, p.card) } : {}),
    };
  });
  const events = new Set(log.map((l) => l.event_id).filter(Boolean));
  const checks: Record<string, FixCheck> = {};
  const note = (target: unknown, c: unknown) => {
    const check = readCheck(c, rec);
    if (check && typeof target === 'string') checks[target] = check;
  };
  lines.forEach((l, i) => note(l.id, raw[i].check));
  const gone = (Array.isArray(a.remove) ? a.remove : []).map((r: any) => (typeof r === 'string' ? { id: r } : r)).filter((r: any) => current.has(r?.id) && !taken.has(r.id));
  for (const r of gone) note(r.id, r.check);
  for (const c of Array.isArray(a.causes) ? a.causes : []) if (events.has(c?.event_id)) note(c.event_id, c.check);
  return {
    checks,
    lines,
    remove: [...new Set<string>(gone.map((r: any) => r.id))],
    causes: (Array.isArray(a.causes) ? a.causes : [])
      .filter((c: any) => c && events.has(c.event_id))
      .map((c: any) => ({ event_id: c.event_id as string, source_player: tablePlayer(c.source_player, names), source_card: typeof c.source_card === 'string' && c.source_card.trim() ? c.source_card.trim() : null }))
      .filter((c) => c.source_player || c.source_card),
  };
}

export const isEmptyProposal = (p: TellProposal) => !p.lines.length && !p.remove.length && !p.causes.length;

/** What "That's right" stores: one list, so one undo takes it all back. A refused part is left out. */
export function proposalFixes(all: TellProposal, plays: Pick<Play, 'id'>[]): NewFix[] {
  const ok = (id: string) => all.checks[id]?.status !== 'refused';
  const p = { lines: all.lines.filter((l) => ok(l.id)), remove: all.remove.filter(ok), causes: all.causes.filter((c) => ok(c.event_id)) };
  const out: NewFix[] = [];
  const order = plays.map((x) => x.id);
  // New lines told before the first replaced one go right before it.
  const firstKept = p.lines.find((l) => l.replaces)?.id;
  let prev: string | null | undefined = firstKept ? order[order.indexOf(firstKept) - 1] ?? null : undefined;
  for (const l of p.lines) {
    const { actor, action, card, target_card, target_players, result_owner, responds_to } = l;
    const patch = { actor, action, card, target_card, target_players, result_owner, responds_to };
    if (l.replaces) out.push({ kind: 'play', target: l.id, patch });
    // A line needs a player or a card to say anything.
    else if (actor || card) out.push({ kind: 'add', target: l.id, patch: { ...patch, ...(prev === undefined ? {} : { after: prev }) } });
    else continue;
    prev = l.id;
  }
  const kept = new Set([...order.filter((id) => !p.remove.includes(id)), ...out.map((f) => f.target)]);
  for (const f of out) if (f.patch.responds_to && !kept.has(f.patch.responds_to)) f.patch.responds_to = null;
  for (const id of p.remove) out.push({ kind: 'delete', target: id, patch: {} });
  for (const c of p.causes) {
    out.push({
      kind: 'cause',
      target: c.event_id,
      patch: { ...(c.source_player ? { source_player: c.source_player } : {}), ...(c.source_card ? { source_card: c.source_card } : {}) },
    });
  }
  for (const f of out) if (all.checks[f.target]) f.check = all.checks[f.target];
  return out;
}

/** The recap with fixes laid over it, before they are saved: what the rewrite is written from. */
export function withFixes(narration: Narration, log: RoastLogLine[], fixes: NewFix[], causeLabel: (a: NarrationAnnotation) => string) {
  const now = new Date().toISOString();
  const over = applyCorrections(
    { plays: narration.plays ?? [], speakers: [], annotations: narration.annotations },
    fixes.map((f, i) => ({ ...f, id: String(i).padStart(3, '0'), created_by: narration.me ?? '', created_at: now })),
  );
  const before = new Map((narration.plays ?? []).map((p) => [p.id, p]));
  const plays = over.plays.map((p) => {
    const b = before.get(p.id);
    return b?.corrected || b?.learned ? { ...p, corrected: b.corrected || p.corrected, learned: b.learned && !p.corrected, needs_review: false } : p;
  });
  const fixed = new Set(fixes.filter((f) => f.kind === 'cause').map((f) => f.target));
  const byEvent = new Map(over.annotations.map((a) => [a.event_id, a]));
  return {
    narration: { ...narration, plays, annotations: over.annotations },
    log: log.map((l) => (l.event_id && fixed.has(l.event_id) ? { ...l, cause: causeLabel(byEvent.get(l.event_id)!) } : l)),
  };
}

// ─── "Break the recap into lines" ────────────────────────────────────────────

export const DERIVE_SCHEMA = obj({
  lines: { type: 'array', items: obj({ ...LINE_FIELDS, confidence: { type: 'number' }, part: { type: 'string' } }) },
});

export const DERIVE_SYSTEM_PROMPT = `You break the recap of a Magic: The Gathering Commander game into its plays, so the players can check and fix them one by one. The recording is gone: the recap text and the causes written next to the log entries are all there is.

${LINE_RULES}

What to list:
- Every play the recap or a log cause tells: casts, counters, tokens, attacks that mattered, removal, steals, searches, concessions. The same play told in two places is one line.
- Only what the text says, also for who got a token or other result, even against the card's own text. Do not add steps it does not tell, even when the rules suggest them, and do not repair what looks wrong: if the text gives a play to a player whose deck does not hold the card, list it as the text says. The app checks the decks and the players fix the rest.
- Life totals, turns and who won are not plays.
- part = the id in brackets of the part of the recap it comes from ("paragraph:0", "moment:2"), or "log" when only a log cause tells it.
- confidence = how clearly the text says who did it: 0.8 when it names the player and the card for exactly this play; 0.5 or less when the text does not say who, lumps several players together, gives a result without saying whose card made it, or two places disagree. actor = null when it does not say.
- If there are current lines, do not list a play that is already in them.
- A play told in several parts: cite the first one that says who did it.
- ids "n1", "n2", … in the order things happened.`;

export function buildDeriveMessage(narration: Narration, log: RoastLogLine[], input: Decks): string {
  const plays = narration.plays ?? [];
  return [
    ...decksText(input),
    '',
    ...recapText(narration),
    ...causesText(log),
    ...(plays.length ? ['', '# Current lines (the players wrote these; do not repeat them)', ...plays.map((p) => `- ${playLine(p)}`)] : []),
  ].join('\n');
}

/** Lines read from prose are never surer than this: the prose is the AI's own earlier answer. */
const MAX_DERIVED_CONFIDENCE = 0.8;

/** The model's JSON → plays to store, checked against the decks. Null = unreadable. */
export function parseDerive(text: string, input: Decks): Play[] | null {
  let lines: unknown;
  try {
    lines = (JSON.parse(text) as { lines?: unknown })?.lines;
  } catch {
    return null;
  }
  if (!Array.isArray(lines)) return null;
  const id = (v: unknown) => (typeof v === 'string' && v ? `r-${v}` : v);
  const plays = sanitizePlays(
    lines.map((l: any) => ({ ...l, id: id(l?.id), responds_to: id(l?.responds_to), confidence: Math.min(Number(l?.confidence) || 0, MAX_DERIVED_CONFIDENCE), source: 'recap', quote: null, speaker: null })),
    input.players.map((p) => p.player),
    null,
  );
  // Where the decks caught the text naming the wrong player, who got the result is in doubt too: ask.
  return checkPlays(plays, deckIndex(input.players)).map((p) => (p.deck_fixed && p.result_owner ? { ...p, confidence: Math.min(p.confidence, 0.5) } : p));
}
