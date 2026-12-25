/** Runs the recap fixes (recapFixes.ts, recapRewrite.ts) on this phone, with the user's Claude key. */
import { askClaude } from '@/services/labs/ask';
import {
  DERIVE_SCHEMA,
  DERIVE_SYSTEM_PROMPT,
  type Decks,
  TELL_SCHEMA,
  TELL_SYSTEM_PROMPT,
  type TellProposal,
  buildDeriveMessage,
  buildTellMessage,
  parseDerive,
  parseTell,
} from '@/services/labs/recapFixes';
import { REWRITE_SCHEMA, REWRITE_SYSTEM_PROMPT, type TextFix, buildRewriteMessage, parseRewrite } from '@/services/labs/recapRewrite';
import { DEBATE_SCHEMA, DEBATE_SYSTEM_PROMPT, type DebateProposal, buildDebateMessage, parseDebate } from '@/services/labs/debateFix';
import type { Recording } from '@/services/labs/evidence';
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { ReportFailure } from '@/services/labs/statsReport';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { Narration } from '@/services/narration';
import type { Play } from '@/services/recording/plays';
import type { RecapInput } from '@/services/recordings';

export type TellOutcome = { ok: true; proposal: TellProposal } | { ok: false; reason: ReportFailure };

export async function runTell(narration: Narration, log: RoastLogLine[], input: RecapInput, words: string, rec: Recording, language: ReportLanguage): Promise<TellOutcome> {
  const answer = await askClaude({
    system: TELL_SYSTEM_PROMPT,
    user: buildTellMessage(narration, log, input, words, rec, language),
    schema: TELL_SCHEMA,
    effort: 'medium',
    maxTokens: 8000,
  });
  if (!answer.ok) return answer;
  const proposal = parseTell(answer.text, narration, log, input, Date.now().toString(36), rec);
  return proposal ? { ok: true, proposal } : { ok: false, reason: 'bad_answer' };
}

export type DebateOutcome = { ok: true; proposal: DebateProposal | 'nothing' } | { ok: false; reason: ReportFailure };

export async function runDebateFix(narration: Narration, id: string | null, input: RecapInput, words: string, rec: Recording, language: ReportLanguage): Promise<DebateOutcome> {
  const answer = await askClaude({
    system: DEBATE_SYSTEM_PROMPT,
    user: buildDebateMessage(narration, id, input, rec, words, language),
    schema: DEBATE_SCHEMA,
    effort: 'medium',
    maxTokens: 6000,
  });
  if (!answer.ok) return answer;
  const proposal = parseDebate(answer.text, id, rec);
  return proposal ? { ok: true, proposal } : { ok: false, reason: 'bad_answer' };
}

export type DeriveOutcome = { ok: true; plays: Play[] } | { ok: false; reason: ReportFailure };

export async function runDerive(narration: Narration, log: RoastLogLine[], input: Decks): Promise<DeriveOutcome> {
  const answer = await askClaude({
    system: DERIVE_SYSTEM_PROMPT,
    user: buildDeriveMessage(narration, log, input),
    schema: DERIVE_SCHEMA,
    effort: 'medium',
    maxTokens: 12000,
  });
  if (!answer.ok) return answer;
  const plays = parseDerive(answer.text, input);
  return plays ? { ok: true, plays } : { ok: false, reason: 'bad_answer' };
}

export type RewriteOutcome = { ok: true; fixes: TextFix[] } | { ok: false; reason: ReportFailure };

export async function runRecapRewrite(narration: Narration, log: RoastLogLine[], language: ReportLanguage, only?: 'debates'): Promise<RewriteOutcome> {
  const answer = await askClaude({
    system: REWRITE_SYSTEM_PROMPT,
    user: buildRewriteMessage(narration, log, language, only),
    schema: REWRITE_SCHEMA,
    effort: 'low',
    maxTokens: 6000,
  });
  if (!answer.ok) return answer;
  const fixes = parseRewrite(answer.text, narration)?.filter((f) => !only || f.kind !== 'text');
  return fixes ? { ok: true, fixes } : { ok: false, reason: 'bad_answer' };
}
