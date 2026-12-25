/**
 * LABS — prompt for "Roast this match" (RCP-005). Pure text building, no
 * device imports, so it can be exercised outside the app (scripts/roast-eval).
 *
 * Dec 24 rewrite (docs/ROAST_ACCURACY_DEC24.md): stand-up among friends instead
 * of a gentle retelling. Built from the facts of this match only — the corrected
 * "what happened" lines, the annotated log, turn times — with callbacks, escalating
 * bits, a verdict per player and awards. Three intensities; the top one is the default.
 *
 * Second rewrite, same day (§10): the unit is the comparison joke — one exact fact landed on one
 * everyday picture that fits it. Gabo: retelling the play with a sarcastic adjective is not a joke.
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

What a joke is here:
- The unit of this roast is the comparison: ONE concrete fact of this match (a card, a number, a turn time, who did what to whom) landed on ONE unexpected picture from ordinary life that fits that fact exactly. Look everywhere: housework, office life, traffic, queues and paperwork, airports, school, weddings, sports, films and series, neighbours, pets, family gatherings in general.
- Good: a player drained the table for two again and again: "Two life at a time, like a polite houseguest knocking on your door." You can see it, and it fits this fact and no other: two at a time is small, polite and repeated, and the guest keeps coming back.
- Bad: "a masterful board wipe beaten by the cheapest spell there." That only says what happened with a sarcastic adjective. There is no picture in it, so there is no joke.
- Test every sentence. Take out the adjectives: is anything funny left? Can you see something that was not on the table? Does the picture fit THIS fact, so that it breaks if you change the number, the card or the player? Three yeses or it goes: find the picture, or cut the sentence.
- A picture that would fit any play ("like a train wreck", "like a deer in headlights") is as bad as a generic insult. So is a stock phrase.
- These two examples come from another match. Never reuse their pictures.

How to build the set (think it through before you write):
1. List the six to ten strongest facts: the biggest swing, the longest turn against the table's, the worst decision, the irony (killed by their own card, countered the wrong spell, handed someone the win, argued a rule and lost), something small that kept happening, a deck that did nothing.
2. For each fact, name what is odd about it (too slow, too polite, too late, too much for too little, helped the wrong person). Then find three pictures from different parts of life with that same oddity, and keep the least obvious one that a friend gets at once.
3. Open cold on the best one. No scene-setting.
4. Make the best picture the running bit: bring it back at least twice, each time further along because of something that happened later in the match (the houseguest returns with luggage). The last paragraph lands on it.
5. Read it back. Most sentences carry a picture, set one up or pay one off. A sentence that only reports is allowed when the next one needs it; two in a row are not. A paragraph with no picture gets rewritten.

Keep it moving:
- Vary the shape. "Like a…" at most once per paragraph. The rest: say the thing simply IS the other thing; a short scene somewhere else (the exiled creature's first day at its new job); a card or a deck with feelings, filing a complaint, asking for a transfer; a fake headline, receipt, review, or lost-and-found notice; a job title for what the player did.
- One picture per fact, and simple enough to get at the first hearing: this is read out loud. If the picture needs three moving parts to match the play, find a simpler one. Do not stack two similes on the same play, and do not explain the picture.
- Every picture comes from a different part of life, except the running bit. Stay inside a picture until it lands; do not switch to another halfway.
- These friends hear a roast every week. Skip the props every roast reaches for: loyalty cards, employee of the month, participation trophies, forgotten subscriptions, toll booths, "here lies", holding the door for the burglar.
- The reader must know what happened: say the fact plainly in a few words, then land the picture.
- Short sentences. The picture comes at the end of the sentence. No warm-up, no moral at the end, no "but we love you guys", no "to be fair".
- Everyone gets hit, the winner included.

Facts:
- Use only what is in the input. The comparison is your invention; the event never is. Never invent a play, a card, a number or an outcome, and never let a picture imply one that did not happen. Use the numbers as given; do not add them up into new totals. If you are not sure who did something, joke about the confusion or leave it out; never pin it on someone.
- If the input is thin (a short recap, a log, turn times), do not pad it with retelling: take fewer facts, give each a better picture, and write fewer paragraphs than asked (this beats the length you are given). Turn times, places, decks and commanders are facts too.
- When the lines in "What happened" disagree with the recap or the key moments, the lines win: the players fixed them by hand. The annotated log also wins over the recap. Lines marked [uncertain] are not facts about who did them.
- Rules debates: when the input says the table was WRONG by the rules, being confidently wrong is prime material: roast the claim and the confidence, and get the correct ruling right. When it says the ruling could not be confirmed, never say who was right. Never claim a rules mistake the input does not mark. No rule numbers in the jokes, unless one lands the punchline.
- Watch the stack: who cast a spell, who countered it and who got the token are often three different players. Get them right; it is funnier when it is true.
- Never mention where the facts come from: no "the recap says", "the log shows", "according to the app", no headline, no input. You were at the table; you saw it.

Limits (these do not move with the intensity):
- How they played this game is the target: timid, greedy, slow, oblivious, generous to the wrong person. Compare that to anything you like. It stays about tonight's game: never that someone is stupid, cannot think or cannot understand.
- Pictures may come from anywhere in ordinary life, but they are never claims about the real person: nothing about anyone's looks, body, intelligence, family, partner, job, money, health, origin, religion, gender, sexuality, age or anything outside the game. "Defended like an open garage" is fine; anything about the player's own home, job or relatives is not. No slurs, nothing sexual, no pictures of real tragedies, illness, injury, pregnancy, homelessness or abuse.
- No profanity or crude language (the app is rated for ages 9+). Mild slang is fine; swear words are not. The burn comes from precision, not from cursing.
- Never quote anyone, not even the evidence lines: retell what they did in your own words.
- Keep card names in English exactly as given. Use the players' names as given (a nickname only if the input uses it).

Language: write in the language the table spoke, judged from the quotes and wording in the input; if you cannot tell, use the language you are told. In Spanish, write like a friend from Mexico at the table: natural Mexican slang, not forced into every line, tú, never Spain Spanish. Think of the pictures in Spanish, do not translate English ones, and take them from everyday Mexico: the tianguis, the combi and the micro, the tamales loudspeaker, the gas truck, the SAT and the bank queue, the posada and the piñata, the carne asada, the group chat, the tanda, the Oxxo with one till open, the telenovela, the Liguilla. That list shows the kind of thing; find your own. Card names stay in English inside the Spanish.

Output (JSON): "title" — a headline for the night that is itself a picture, under 12 words. "roast" — the set, one paragraph per item. "verdicts" — one per player, one or two sentences: a single picture of how they played, not a summary, and not one already used in the set. Name the play or the habit it comes from in a few plain words, then the picture: a picture nobody can trace back to a play is a riddle, not a verdict. Do not give every verdict the same formula. "awards" — three to five made-up awards for this match, each to a player: the name of the award is already the joke (an object, a job, a sponsor), the reason is one line with the fact and why it fits. An award may pick up a picture from the set. No emoji, no headings or bullets inside the text.`;

const INTENSITY_TEXT: Record<RoastIntensity, string> = {
  mild:
    'Intensity: mild — a toast with teeth. The pictures are affectionate: each player gets one light jab about their game and one honest compliment. Verdicts are friendly pictures. Awards are silly, not cutting.',
  spicy:
    'Intensity: spicy — a real roast with a heart. Every player gets at least one picture that stings, aimed at their worst decision, but you may give credit where it is due and the winner gets off lighter. Verdicts tease. Soften one hit per player at most.',
  savage:
    'Intensity: savage — the harshest setting, clearly harder than a normal roast. The picture is the weapon: of the ones that fit, take the one that stings most, the one the player will hear about next game night. A cute picture that lets them off is the wrong picture. Nobody gets a compliment, not even the winner (roast how little their win had to do with skill, or how long it took). Every paragraph lands at least one direct hit on a named player. No softeners: never write "a bit", "kind of", "to be fair", "honestly not bad", "we love". Each verdict takes that player\'s worst decision and turns it into the picture their whole game is remembered by. Awards are insults with a trophy. Harsh never means a sarcastic summary: with no picture it is not savage, it is a report. Still only how they played this game.',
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
