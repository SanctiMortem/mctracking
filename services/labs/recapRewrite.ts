/**
 * LABS (M2) — the recap text brought in line with the players' fixes, on this phone with the
 * user's own Claude key. Works on a draft and on a published recap, with or without a transcript.
 *
 * Only the parts that contradict the fixed lines come back, each by its id, and they are stored as
 * 'text' fixes over the original (services/recording/plays.ts): the rest of the recap cannot
 * change, undo brings the old words back, and a hidden part (never sent) stays hidden.
 *
 * Pure and unit-tested; recapFixesRun.ts makes the call.
 */
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { Narration } from '@/services/narration';
import { type Correction, playLine } from '@/services/recording/plays';

export const REWRITE_SCHEMA = {
  type: 'object',
  properties: {
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { part: { type: 'string' }, text: { type: 'string' } },
        required: ['part', 'text'],
        additionalProperties: false,
      },
    },
    debates: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, happened: { type: 'boolean' }, question: { type: 'string' }, argued: { type: 'string' }, outcome: { type: 'string' } },
        required: ['id', 'happened', 'question', 'argued', 'outcome'],
        additionalProperties: false,
      },
    },
  },
  required: ['changes', 'debates'],
  additionalProperties: false,
} as const;

export const REWRITE_SYSTEM_PROMPT = `You correct the recap of a Magic: The Gathering Commander game after the players fixed who did what.

You get the current recap split into parts, each with its id in brackets, the list of what happened with the players' fixes, and the annotated log. The lines marked "fixed by a player" are the truth: a part contradicts them when it gives a play to the wrong player, gives a token or other result to the wrong player, swaps who responded to whom, or tells something that did not happen. Lines marked [uncertain] are not facts about who did them: do not name a player for them.

Return in "changes" only the parts that contradict the fixed lines, with their id and their full new text. A part that agrees, or that only says less than the lines do, is not a contradiction: leave it out. If nothing contradicts them, return an empty list.

Return in "debates" only the rules debates that contradict the fixed lines or rest on something they changed (who cast or countered what, what was still on the stack, whose token it was), with their id. Write each one again from the fixed lines: "question" = the rules question with its situation, "argued" = what each side claimed (keep what still fits; empty when nothing does), "outcome" = what the table decided and played. Keep the question the table argued about; change the facts around it. Never say or hint whether the table was right, and never invent a new argument. "happened" = false, with empty texts, only when the fixed lines leave nothing that could have been argued about. A debate that still fits is left out; if there are none, return an empty list.

Rules for a changed part:
- Change as little as you can: keep every sentence that does not conflict, and the length, the order and the tone. Carry the fix through: a fixed line about what a card left behind also settles who used that card; and if the recap builds on the wrong claim later ("Salomon's Bird finished the job"), that part changes too. Never change who won.
- Never add a play, card, number or outcome that is not in the input. When a fixed line gives a card only in words ("a hexproof spell"), use those words (translated if the recap is in the other language), do not name a card.
- A key moment that did not happen at all gets the empty text "". Never empty a paragraph or the headline.
- One part is one paragraph: no blank lines inside it.
- Never quote anyone, in the debates either. No profanity, slurs or crude language. Game facts only: nothing about anyone's emotions or personal traits.
- Card names stay in English. Write in the same language as the current recap. Never mention that anything was corrected.`;

/** `only: 'debates'` = after a tap on one line: the recap text waits for the player to ask. */
export function buildRewriteMessage(narration: Narration, log: RoastLogLine[], language: ReportLanguage, only?: 'debates'): string {
  const lines = [
    `If the recap's language is unclear, write in ${language === 'es' ? 'Spanish (Mexico)' : 'English'}.`,
    '',
    '# Current recap',
    ...(only ? ['(not part of this request)'] : recapParts(narration).map((p) => `[${p.part}] ${p.text}`)),
  ];
  if (narration.debates?.length) {
    lines.push('', '# Rules debates', ...narration.debates.map((d) => `[${d.id}] Question: ${d.question}${d.argued ? ` Argued: ${d.argued}` : ''} The table agreed: ${d.outcome}`));
  }
  const plays = narration.plays ?? [];
  if (plays.length) lines.push('', '# What happened (the players fixed the marked lines)', ...plays.map((p) => `- ${playLine(p)}`));
  if (log.length) lines.push('', '# Annotated log', ...log.map((l) => `- ${l.description} — ${l.cause}`));
  return lines.join('\n');
}

/** The visible recap text by part id, as the 'text' fixes name them. */
export function recapParts(narration: Pick<Narration, 'headline' | 'paragraphs' | 'moments'>): { part: string; text: string }[] {
  return [
    { part: 'headline', text: narration.headline },
    ...narration.paragraphs.map((p) => ({ part: `paragraph:${p.id}`, text: p.text })),
    ...narration.moments.map((m) => ({ part: `moment:${m.id}`, text: m.text })),
  ];
}

type Rewritten = Pick<Narration, 'headline' | 'paragraphs' | 'moments'> & Partial<Pick<Narration, 'debates'>>;
export type TextFix = Pick<Correction, 'kind' | 'target' | 'patch'>;

/** The model's JSON → the text fixes to store. Unknown parts and parts left as they were are dropped. Null = unreadable. */
export function parseRewrite(text: string, narration: Rewritten): TextFix[] | null {
  let changes: unknown;
  let debates: unknown;
  try {
    ({ changes, debates } = JSON.parse(text) ?? {});
  } catch {
    return null;
  }
  if (!Array.isArray(changes)) return null;
  const now = new Map(recapParts(narration).map((p) => [p.part, p.text]));
  const out = new Map<string, TextFix>();
  for (const c of changes as { part?: unknown; text?: unknown }[]) {
    if (typeof c?.part !== 'string' || typeof c.text !== 'string') continue;
    const part = c.part.replace(/^\[|\]$/g, '');
    const next = c.text.replace(/\s*\n\s*/g, ' ').trim();
    if (!now.has(part) || next === now.get(part) || (!next && !part.startsWith('moment'))) continue;
    out.set(part, { kind: 'text', target: part, patch: { text: next } });
  }
  // A debate the plays changed under: written again, or gone with them.
  const argued = new Map((narration.debates ?? []).map((d) => [d.id, d]));
  for (const d of (Array.isArray(debates) ? debates : []) as Record<string, unknown>[]) {
    const id = typeof d?.id === 'string' ? d.id.replace(/^\[|\]$/g, '') : '';
    const old = argued.get(id);
    if (!old) continue;
    const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const next = { question: str(d.question), argued: str(d.argued), outcome: str(d.outcome) };
    if (d.happened === false) out.set(`debate:${id}`, { kind: 'debate_delete', target: id, patch: { follows: true } });
    else if (next.question && next.outcome && (next.question !== old.question || next.argued !== (old.argued ?? '') || next.outcome !== old.outcome)) {
      out.set(`debate:${id}`, { kind: 'debate', target: id, patch: { ...next, follows: true } });
    }
  }
  return [...out.values()];
}
