/**
 * What the player picked in a question so far, kept while the question is set aside to look at the table (or its
 * sheet is mounted anew), and added to by tapping a choice on the table itself. One question at a time.
 */
import type { RulesSnapshot } from '@/rules/engine/live';

const SEAT = 0;
export type Draft = { picked: string[]; away: string[]; num: string };
export const drafts = new Map<string, Draft>();
export function draftKeyOf(snap: RulesSnapshot): string | null {
  const p = snap.pending;
  // (Two targets of one spell, or two triggers alike, ask in the same words: a pick must not go on to the next question.)
  const nth = !p ? '' : 'slot' in p ? `${p.itemId}/${p.slot}` : 'answers' in p ? p.answers.length : '';
  return p && p.seat === SEAT ? `${p.kind}|${p.text}|${snap.stack.seq}|${nth}` : null;
}
export const draftPicks = (key: string | null): string[] | null => (key ? drafts.get(key)?.picked ?? null : null);
export function setDraftPicks(key: string | null, picked: string[]) {
  if (key) drafts.set(key, { away: [], num: '0', ...drafts.get(key), picked });
}

/** The amounts of a "how many at each?" question, kept the same way. Only the last question's. */
let split: { key: string; amounts: number[] } | null = null;
export const draftAmounts = (key: string | undefined): number[] | null => (key && split?.key === key ? split.amounts : null);
export function setDraftAmounts(key: string | null | undefined, /** null: answered, forget them. */ amounts: number[] | null) {
  if (key) split = amounts && { key, amounts };
}
