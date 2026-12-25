/**
 * LABS (M2) — how Claude holds a player's fix against what was recorded (docs/ROAST_ACCURACY_DEC24.md §12).
 * Shared by "Tell it what really happened" (recapFixes.ts) and "This isn't what we argued" (debateFix.ts).
 *
 * The transcript is sent only from the phone of the player who recorded, to their own Claude account
 * (public/privacy.html §8.6): it is the only phone the server gives it to. On any other phone, and
 * once the review is over, the same prompt runs without it. The server checks the answer either way
 * (services/recording/grounding.ts). Pure.
 */
import type { TranscriptUtterance } from '@/db/schema';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import { matchLogText, talkText } from '@/services/recording/analysis';
import { FIX_STATUSES, type FixCheck, parseCheck } from '@/services/recording/grounding';
import type { RecapInput } from '@/services/recordings';

/** What a phone could read of the recording. `none` = its text exists, but not for this phone. */
export type Recording = { talk: TranscriptUtterance[]; state: 'read' | 'none' | 'gone' };

export const CHECK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'quote', 'why'],
  properties: {
    status: { type: 'string', enum: FIX_STATUSES.filter((s) => s !== 'unchecked') },
    quote: { type: ['string', 'null'] },
    why: { type: 'string' },
  },
} as const;

export const EVIDENCE_RULES = `Hold it against what was recorded. The player may remember wrong, so write down what they say and then judge it, in "check":
- The evidence is the match log (always right about life totals, eliminations, commander damage and who won), the recorded result and, when it is given, the transcript. The recap, the current lines and the debates are an AI's reading of that recording: they are what the player is correcting, never evidence against them.
- The transcript is machine speech-to-text: it mishears, mixes languages, and its speaker labels are not names and often mix two people. Read it for meaning; a garbled name that sounds like a card of these decks is that card. Times are on the same clock as the log.
- "supported": the transcript or the log says it. quote = the words, copied letter by letter from one transcript line, mishearings included, at most 25 words.
- "compatible": the moment is there, but the talk is silent or unclear about this detail, or it falls in a pause of the recording, and nothing says otherwise. quote = the closest line, copied the same way, or null.
- "contradicted": the transcript or the log clearly says otherwise. quote = that line; why = what it says instead. A guess, a joke, or one side of an argument that the table later settled the player's way does not contradict them. A doubt is "compatible".
- "refused": it cannot be tied to this game: a card or a play that nothing in the transcript, the log or the player's words connects to any moment of it, or an outcome the log settles differently (another winner, other life totals, someone out who was not). why = the reason.
- When there is no transcript: "memory" for everything the log, the result and the decklists do not contradict; quote = null. Never "refused" only because it is not there to be found.
- why: one short plain sentence to the player, in the language asked for; empty for "supported" and "memory". It never quotes personal talk.
Use the transcript to fill in what the player left out: which card it was, what it answered, who did it. What they do say stays as they said it, also when it is contradicted.`;

export function recordingText(input: Pick<RecapInput, 'match' | 'events'>, rec: Recording, language: ReportLanguage): string[] {
  return [
    '',
    '# Match log (minutes:seconds from the start of the match)',
    matchLogText(input) || 'empty',
    '',
    '# Transcript (same clock)',
    rec.talk.length ? talkText(input, rec.talk) : rec.state === 'gone' ? 'There is no transcript: it was deleted after the review.' : 'There is no transcript here.',
    '',
    `Write every "why" in ${language === 'es' ? 'Spanish (Mexico)' : 'English'}.`,
  ];
}

/** The model's check, never better than what it was given to read. */
export function readCheck(raw: unknown, rec: Recording): FixCheck | null {
  const c = parseCheck(raw);
  if (!c) return null;
  if (!rec.talk.length) {
    const { quote: _quote, ...rest } = c;
    return rest.status === 'supported' || rest.status === 'compatible' ? { status: 'memory' } : rest;
  }
  return c.status === 'memory' ? { ...c, status: 'compatible' } : c;
}
