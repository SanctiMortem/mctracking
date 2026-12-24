/**
 * LABS (M2) — "Rewrite the recap with the fixes": once the players corrected who did what, the
 * recap text (headline, paragraphs, key moments) is rewritten on this phone with the user's own
 * Claude key so it agrees with the corrected lines. Only the visible parts go in, so a hidden part
 * cannot come back; the transcript is not needed (it may already be deleted).
 *
 * `buildRewriteMessage` / `parseRewrite` are pure (unit-tested); `runRecapRewrite` makes the call.
 */
import { hasAiConsent } from '@/services/aiConsent';
import { getAiKey } from '@/services/labs/aiKeys';
import { type AnthropicMessage, type ReportFailure, callClaude } from '@/services/labs/statsReport';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { Narration } from '@/services/narration';
import { playLine } from '@/services/recording/plays';

export const REWRITE_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    narrative: { type: 'string' },
    key_moments: { type: 'array', items: { type: 'string' } },
  },
  required: ['headline', 'narrative', 'key_moments'],
  additionalProperties: false,
} as const;

export const REWRITE_SYSTEM_PROMPT = `You correct the recap of a Magic: The Gathering Commander game after the players fixed who did what.

You get the current recap (headline, paragraphs, key moments), the list of what happened with the players' fixes, and the annotated log. The lines marked "fixed by a player" are the truth: wherever the recap disagrees with them (a play given to the wrong player, a token given to the wrong player, a card that was not played), change the recap so it agrees. Lines marked [uncertain] are not facts about who did them: do not name a player for them.

Rules:
- Change as little as you can. Keep everything that does not conflict, keep the length, the order and the tone, keep the same winner.
- Never add a play, card, number or outcome that is not in the input.
- Never quote anyone. No profanity, slurs or crude language. Game facts only: nothing about anyone's emotions or personal traits.
- Card names stay in English. Write in the same language as the current recap.
- "narrative" is the paragraphs separated by a blank line; at most six key moments, one line each.`;

export function buildRewriteMessage(narration: Narration, log: RoastLogLine[], language: ReportLanguage): string {
  const lines = [
    `If the recap's language is unclear, write in ${language === 'es' ? 'Spanish (Mexico)' : 'English'}.`,
    '',
    '# Current recap',
    `Headline: ${narration.headline}`,
    '',
    ...narration.paragraphs.map((p) => p.text),
  ];
  if (narration.moments.length) lines.push('', '# Key moments', ...narration.moments.map((m) => `- ${m.text}`));
  const plays = narration.plays ?? [];
  if (plays.length) lines.push('', '# What happened (the players fixed the marked lines)', ...plays.map((p) => `- ${playLine(p)}`));
  if (log.length) lines.push('', '# Annotated log', ...log.map((l) => `- ${l.description} — ${l.cause}`));
  return lines.join('\n');
}

export type Rewrite = { headline: string; narrative: string; key_moments: string[] };

export function parseRewrite(text: string): Rewrite | null {
  try {
    const a = JSON.parse(text) as Record<string, unknown>;
    if (typeof a.headline !== 'string' || !a.headline.trim() || typeof a.narrative !== 'string' || !a.narrative.trim()) return null;
    const km = Array.isArray(a.key_moments) ? a.key_moments.filter((k): k is string => typeof k === 'string' && !!k.trim()) : [];
    return { headline: a.headline.trim(), narrative: a.narrative.trim(), key_moments: km.slice(0, 6).map((k) => k.trim()) };
  } catch {
    return null;
  }
}

export type RewriteOutcome = { ok: true; rewrite: Rewrite } | { ok: false; reason: ReportFailure };

export async function runRecapRewrite(narration: Narration, log: RoastLogLine[], language: ReportLanguage): Promise<RewriteOutcome> {
  if (!(await hasAiConsent())) return { ok: false, reason: 'no_consent' };
  const key = await getAiKey('anthropic');
  if (!key) return { ok: false, reason: 'no_key' };
  let res: Response;
  try {
    res = await callClaude(key, {
      system: REWRITE_SYSTEM_PROMPT,
      user: buildRewriteMessage(narration, log, language),
      schema: REWRITE_SCHEMA,
      effort: 'low',
      maxTokens: 6000,
    });
  } catch {
    return { ok: false, reason: 'network' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'key_rejected' };
  if (res.status === 429) return { ok: false, reason: 'rate_limited' };
  if (!res.ok) return { ok: false, reason: res.status >= 500 ? 'network' : 'bad_answer' };
  let message: AnthropicMessage;
  try {
    message = (await res.json()) as AnthropicMessage;
  } catch {
    return { ok: false, reason: 'bad_answer' };
  }
  if (message.stop_reason === 'refusal') return { ok: false, reason: 'declined' };
  if (message.stop_reason === 'max_tokens') return { ok: false, reason: 'cut_off' };
  const text = message.content?.find((b) => b.type === 'text')?.text;
  const parsed = text ? parseRewrite(text) : null;
  return parsed ? { ok: true, rewrite: parsed } : { ok: false, reason: 'bad_answer' };
}
