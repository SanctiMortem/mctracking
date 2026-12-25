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
  return p && p.seat === SEAT ? `${p.kind}|${p.text}|${snap.stack.seq}` : null;
}
export const draftPicks = (key: string | null): string[] | null => (key ? drafts.get(key)?.picked ?? null : null);
export function setDraftPicks(key: string | null, picked: string[]) {
  if (key) drafts.set(key, { away: [], num: '0', ...drafts.get(key), picked });
}
