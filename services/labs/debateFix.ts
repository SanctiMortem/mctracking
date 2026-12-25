/**
 * LABS (M2) — "This isn't what we argued": a player says in their own words what a rules debate
 * really was, or adds one that is missing; Claude puts it as question / positions / what the table
 * decided, held against the recording; the player confirms it; it is stored as a fix and checked
 * against the rules (docs/ROAST_ACCURACY_DEC24.md §12). Pure; recapFixesRun.ts makes the call.
 */
import { CHECK_SCHEMA, EVIDENCE_RULES, type Recording, readCheck, recordingText } from '@/services/labs/evidence';
import { type Decks, type NewFix, decksText } from '@/services/labs/recapFixes';
import { recapParts } from '@/services/labs/recapRewrite';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { Narration } from '@/services/narration';
import type { FixCheck } from '@/services/recording/grounding';
import { playLine } from '@/services/recording/plays';
import type { RecapInput } from '@/services/recordings';

export const MAX_DEBATE_CHARS = 1500;

export const DEBATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['understood', 'question', 'argued', 'outcome', 'check'],
  properties: {
    understood: { type: 'boolean' },
    question: { type: 'string' },
    argued: { type: 'string' },
    outcome: { type: 'string' },
    check: CHECK_SCHEMA,
  },
} as const;

export const DEBATE_SYSTEM_PROMPT = `A player of a Magic: The Gathering Commander game says what a rules debate at the table really was about, in their own words, in English or Spanish. The recap has it wrong, or missed it. Put what they say as a debate the rules can answer.

- "question": the one rules question they argued, with the situation it came up in: which spells or abilities, who controls them, what was still on the stack, what had already resolved. When the player says it was about timing (had it resolved already, could it still be countered or answered), that is the question: never replace it with what the spells do. Two sentences at most.
- "argued": what each side claimed, by player when the player's words or the transcript make it clear who. Empty when nobody says.
- "outcome": what the table decided and played. Take it from the player's words, else from the transcript. If neither says, write that it is not known what the table decided. Report it as it was: never say or hint whether it was right.
- Keep to what they say. The debate as the recap has it is what they are correcting: take the cards and players it names only where they fit the player's words, and do not carry its question or its outcome over. Do not add claims nobody made.
- "I", "me", "yo", "mi" are the writer, whose name is given. Match nicknames, misspelled and dictated names to the players and cards of this game ("Swansong", "fatal bush"). Card names in English as in the decklists; a card only described stays described.
- "understood" = false, with empty texts, when what they wrote holds no rules question, not even together with the debate it corrects.

${EVIDENCE_RULES}
One "check" for the whole debate: was there talk of this question at that moment? The debate being argued is what has to be there, not the answer. "refused" also when the game log makes the situation impossible.

Never quote anyone in question, argued or outcome. Game facts only, no profanity, nothing about the people. Write them in the language asked for.`;

export type DebateProposal = { id: string | null; question: string; argued: string; outcome: string; check: FixCheck | null };

export function buildDebateMessage(
  narration: Narration,
  id: string | null,
  input: Decks & Pick<RecapInput, 'match' | 'events'>,
  rec: Recording,
  words: string,
  language: ReportLanguage,
): string {
  const d = id === null ? undefined : narration.debates.find((x) => x.id === id);
  const plays = narration.plays ?? [];
  const others = narration.debates.filter((x) => x.id !== id);
  return [
    ...decksText(input),
    '',
    '# The recap as it stands',
    ...recapParts(narration).map((p) => p.text),
    '',
    '# Current lines',
    ...(plays.length ? plays.map((p) => `- ${playLine(p)}`) : ['none']),
    ...(others.length ? ['', '# Other debates of the recap (not this one)', ...others.map((x) => `- ${x.question}`)] : []),
    ...recordingText(input, rec, language),
    `Write question, argued and outcome in ${language === 'es' ? 'Spanish (Mexico)' : 'English'}.`,
    '',
    ...(d
      ? ['# The debate as the recap has it (the player says it is wrong)', `Question: ${d.question}`, ...(d.argued ? [`Argued: ${d.argued}`] : []), `The table agreed: ${d.outcome}`]
      : ['# The recap missed this debate']),
    '',
    `# What ${narration.me ?? 'a player of the match'} says the debate was${narration.me ? ` (the writer: "I" / "yo" is ${narration.me})` : ''}`,
    words.trim().slice(0, MAX_DEBATE_CHARS),
  ].join('\n');
}

/** The model's JSON → the debate to confirm. 'nothing' = no debate in those words; null = unreadable. */
export function parseDebate(text: string, id: string | null, rec: Recording): DebateProposal | 'nothing' | null {
  try {
    const a = JSON.parse(text) as Record<string, unknown>;
    if (!a || typeof a !== 'object') return null;
    const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const [question, argued, outcome] = [str(a.question), str(a.argued), str(a.outcome)];
    if (a.understood === false) return 'nothing';
    return question && outcome ? { id, question, argued, outcome, check: readCheck(a.check, rec) } : null;
  } catch {
    return null;
  }
}

/** What "That was it" stores. */
export function debateFix(p: DebateProposal, seed: string): NewFix {
  const patch = { question: p.question, argued: p.argued, outcome: p.outcome };
  return { kind: p.id === null ? 'debate_add' : 'debate', target: p.id ?? `d${seed}`, patch, ...(p.check ? { check: p.check } : {}) };
}
