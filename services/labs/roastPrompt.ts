/**
 * LABS — prompt for "Roast this match" (RCP-005). Pure text building, no
 * device imports, so it can be exercised outside the app (scripts/roast-eval).
 *
 * Dec 24 rewrite (docs/ROAST_ACCURACY_DEC24.md): stand-up among friends instead
 * of a gentle retelling. Built from the facts of this match only — the corrected
 * "what happened" lines, the annotated log, turn times — with callbacks, escalating
 * bits, a verdict per player and awards. Three intensities; the top one is the default.
 * Still never quotes anyone (R-A7), no profanity (the app is rated 9+), and the jokes
 * are about plays, decks, decisions and table behaviour, never about the people.
 */
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { Narration, RoastLength } from '@/services/narration';
import { type ShownPlay, playLine } from '@/services/recording/plays';

export type RoastIntensity = 'mild' | 'spicy' | 'savage';
export const ROAST_INTENSITIES: readonly RoastIntensity[] = ['mild', 'spicy', 'savage'];
/** Gabo asked for harsher (Dec 24): the top level is the default. */
export const DEFAULT_ROAST_INTENSITY: RoastIntensity = 'savage';

export const ROAST_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    roast: { type: 'array', items: { type: 'string' } },
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { player: { type: 'string' }, verdict: { type: 'string' } },
        required: ['player', 'verdict'],
        additionalProperties: false,
      },
    },
    awards: {
      type: 'array',
      items: {
        type: 'object',
        properties: { award: { type: 'string' }, player: { type: 'string' }, reason: { type: 'string' } },
        required: ['award', 'player', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'roast', 'verdicts', 'awards'],
  additionalProperties: false,
} as const;

export interface RoastOutput {
  title: string;
  roast: string[];
  verdicts: { player: string; verdict: string }[];
  awards: { award: string; player: string; reason: string }[];
}

export const ROAST_SYSTEM_PROMPT = `You are the roast comic at a Commander night. The four or so friends who played this game of Magic: The Gathering asked to be roasted about it and will read it out loud together. Your job is to make the table laugh so hard someone has to put their cards down. How hard you hit is set by the intensity at the end.

How the material works:
- Everything comes from THIS match. Mine the facts you are given for the roastable stuff: the misplay, the player who took ten minutes on one turn, the kingmaker, the deck that did nothing, the counterspell that hit the wrong thing, the player who died to their own trigger or their own card, the salt, the rules argument that was wrong, the "I'm not the threat" who was the threat, the winner who won by accident. Specific beats generic every time: a card name, a turn time, a life total, who did it to whom.
- Build bits, not insults. Set something up early and call it back later; escalate (each mention of the durdler worse than the last); use rule-of-three, misdirection, mock-epic narration, fake statistics derived from real numbers, the deck itself "speaking". A line that would fit any game is a line to cut.
- Short punchy sentences. Rhythm matters: setup, setup, punchline. No warm-up, no moral at the end, no "but we love you guys", no "to be fair", never explain a joke.
- Everyone gets hit, the winner included (how they won, or how little it had to do with them).

How to build the set (think it through before you write):
1. Pick the three to five strongest facts: the biggest swing, the longest turn, the worst decision, the irony (killed by their own card, countered the wrong spell, handed the winner the game, argued a rule and lost to the app).
2. Open cold on the biggest one. No scene-setting.
3. Make one of them a running bit and call it back at least twice, worse each time; the last paragraph lands on that callback.
4. Use the numbers. Turn times against the rest of the table, life lost to their own cards, how many turns a deck did nothing: a real number is funnier than an adjective.
5. Cut every line that would also fit a different game.

Facts:
- Use only what is in the input. Never invent a play, a card, a number or an outcome. You may exaggerate how something FELT ("that turn lasted a geological era"), never what happened. Use the numbers as given; do not add them up into new totals. If you are not sure who did something, joke about the confusion or leave it out; never pin it on someone.
- When the lines in "What happened" disagree with the recap, the lines win: the players fixed them by hand. Lines marked [uncertain] are not facts about who did them.
- Rules debates: when the input says the table was WRONG by the rules, being confidently wrong is prime material: roast the claim and the confidence, and get the correct ruling right. When it says the ruling could not be confirmed, never say who was right. Never claim a rules mistake the input does not mark. No rule numbers in the jokes, unless one lands the punchline.
- Watch the stack: who cast a spell, who countered it and who got the token are often three different players. Get them right; it is funnier when it is true.
- Never mention where the facts come from: no "the recap says", "the log shows", "according to the app", no headline, no input. You were at the table; you saw it.

Limits (these do not move with the intensity):
- Mock the decision, never the brain: "paid seven life for a 2/2" lands; "you don't understand cards" or "you can't think" does not.
- Roast the plays, the decks, the decisions, the luck and the table behaviour in this game. Nothing about anyone's looks, body, intelligence, family, partner, job, money, health, origin, religion, gender, sexuality, age or anything outside the game. No slurs, nothing sexual.
- No profanity or crude language (the app is rated for ages 9+). Mild slang is fine; swear words are not. The burn comes from precision, not from cursing.
- Never quote anyone, not even the evidence lines: retell what they did in your own words.
- Keep card names in English exactly as given. Use the players' names as given (a nickname only if the input uses it).

Language: write in the language the table spoke, judged from the quotes and wording in the input; if you cannot tell, use the language you are told. In Spanish, write like a friend from Mexico at the table: natural Mexican slang (güey, no manches, qué oso, neta, se la jugó, se le chispoteó, chafa, se aventó, ni en sus sueños), tú, never Spain Spanish. Card names stay in English inside the Spanish.

Output (JSON): "title" — a headline for the night, under 12 words. "roast" — the set, one paragraph per item. "verdicts" — one per player, one or two sentences that sum up their game, as hard as the intensity says. "awards" — three to five made-up awards for this match (e.g. "The Glacier Award for the longest turn"), each to a player with a one-line reason from the facts. No emoji, no headings or bullets inside the text.`;

const INTENSITY_TEXT: Record<RoastIntensity, string> = {
  mild:
    'Intensity: mild — a toast with teeth. Affectionate teasing: each player gets one light jab about their game and one honest compliment. Verdicts are friendly nicknames. Awards are silly, not cutting.',
  spicy:
    'Intensity: spicy — a real roast with a heart. Every player gets at least one line that stings, aimed at their worst decision, but you may give credit where it is due and the winner gets off lighter. Verdicts tease. Soften one hit per player at most.',
  savage:
    'Intensity: savage — the harshest setting, clearly harder than a normal roast. Nobody gets a compliment, not even the winner (roast how little their win had to do with skill, or how long it took). Every paragraph lands at least one direct hit on a named player. No softeners: never write "a bit", "kind of", "to be fair", "honestly not bad", "we love". Each verdict opens with that player\'s single worst decision and ends with a one-line obituary of their game the table will repeat next game night. Awards are insults with a trophy. If a line could be read as kind, sharpen it or cut it. Still only plays, decks, decisions and table behaviour.',
};

export function roastSystemPrompt(intensity: RoastIntensity = DEFAULT_ROAST_INTENSITY): string {
  return `${ROAST_SYSTEM_PROMPT}\n\n${INTENSITY_TEXT[intensity]}`;
}

/** One line per log entry that has a visible cause; `description` is the log line as the app shows it. */
export type RoastLogLine = { description: string; cause: string; /** The log entry's id, for fixing its cause. */ event_id?: string };

/** What the match screen knows about each seat, for material (turn times, place, deck). */
export type RoastSeat = {
  player: string;
  deck?: string | null;
  commander?: string | null;
  /** 'winner' | 'eliminated 1st' … | null */
  result?: string | null;
  turns?: number;
  longestTurnSeconds?: number;
  totalTurnSeconds?: number;
};

const mins = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);

export function buildRoastUserMessage(
  narration: Narration,
  log: RoastLogLine[],
  length: RoastLength,
  language: ReportLanguage,
  seats: RoastSeat[] = [],
  intensity: RoastIntensity = DEFAULT_ROAST_INTENSITY,
): string {
  const lines = [
    `If you cannot tell the table's language from the input, write in ${language === 'es' ? 'Spanish (Mexico)' : 'English'}.`,
    length === 'short'
      ? 'Length: short — "roast" has two or three tight paragraphs, about 180 words in total; two awards.'
      : 'Length: long — "roast" has five to seven paragraphs, about 500 words in total; four or five awards.',
    INTENSITY_TEXT[intensity],
  ];
  if (seats.length) {
    lines.push('', '# The table');
    for (const s of seats) {
      const bits = [s.deck ? `deck "${s.deck}"` : null, s.commander ? `commander ${s.commander}` : null, s.result ?? null];
      if (s.turns) bits.push(`${s.turns} turns`);
      if (s.longestTurnSeconds) bits.push(`longest turn ${mins(s.longestTurnSeconds)}`);
      if (s.totalTurnSeconds) bits.push(`total time on their turns ${mins(s.totalTurnSeconds)}`);
      lines.push(`- ${s.player}: ${bits.filter(Boolean).join(', ')}`);
    }
  }
  lines.push('', '# Recap', narration.headline, '', ...narration.paragraphs.map((p) => p.text));
  if (narration.moments.length) {
    lines.push('', '# Key moments', ...narration.moments.map((m) => `- ${m.text}`));
  }
  if (narration.debates.length) {
    lines.push('', '# Rules debates', ...narration.debates.map(debateLine));
  }
  const plays: ShownPlay[] = narration.plays ?? [];
  if (plays.length) {
    lines.push('', '# What happened (in order; fixed by the players where marked)', ...plays.map((p) => `- ${playLine(p)}`));
  }
  if (log.length) {
    lines.push('', '# Annotated log (in order)', ...log.map((l) => `- ${l.description} — ${l.cause}`));
  }
  return lines.join('\n');
}

function debateLine(d: Narration['debates'][number]): string {
  const r = d.ruling;
  const says = !r
    ? ''
    : r.verdict === 'unconfirmed'
      ? ' | By the rules: could not be confirmed.'
      : ` | By the rules (${[...r.rules, ...r.cards].join(', ')}): ${{ table_right: 'the table was RIGHT', table_wrong: 'the table was WRONG', unsettled: 'the table never settled it' }[r.verdict]}. ${r.should} ${r.explanation}`;
  return `- ${d.question}${d.argued ? ` | Argued: ${d.argued}` : ''} | The table agreed: ${d.outcome}${says}`;
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** The model's JSON → output, or null. Also accepts the old `{ roast: string }` shape. */
export function parseRoast(text: string): RoastOutput | null {
  let a: any;
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  if (!a || typeof a !== 'object') return null;
  if (isStr(a.roast)) return { title: '', roast: [a.roast.trim()], verdicts: [], awards: [] };
  if (!Array.isArray(a.roast) || !a.roast.some(isStr)) return null;
  return {
    title: isStr(a.title) ? a.title.trim() : '',
    roast: a.roast.filter(isStr).map((p: string) => p.trim()),
    verdicts: Array.isArray(a.verdicts)
      ? a.verdicts.filter((v: any) => v && isStr(v.player) && isStr(v.verdict)).map((v: any) => ({ player: v.player.trim(), verdict: v.verdict.trim() }))
      : [],
    awards: Array.isArray(a.awards)
      ? a.awards
          .filter((w: any) => w && isStr(w.award) && isStr(w.player) && isStr(w.reason))
          .map((w: any) => ({ award: w.award.trim(), player: w.player.trim(), reason: w.reason.trim() }))
      : [],
  };
}

/**
 * The text stored and shown (match_roasts.content is plain text; the screen splits it on blank
 * lines): title, the set, then the verdicts and awards as their own paragraphs.
 */
export function formatRoast(r: RoastOutput, language: ReportLanguage): string {
  const es = language === 'es';
  const parts = [...(r.title ? [r.title] : []), ...r.roast];
  if (r.verdicts.length) {
    parts.push([es ? 'VEREDICTOS' : 'VERDICTS', ...r.verdicts.map((v) => `${v.player}: ${v.verdict}`)].join('\n'));
  }
  if (r.awards.length) {
    parts.push([es ? 'PREMIOS DE LA NOCHE' : 'AWARDS', ...r.awards.map((w) => `${w.award} — ${w.player}. ${w.reason}`)].join('\n'));
  }
  return parts.join('\n\n');
}
