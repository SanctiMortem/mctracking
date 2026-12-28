/**
 * Choosing out of a pile of identical tokens (drawn as one card with a count) for a question: a tap is ONE of them, the
 * next one not chosen yet, up to what the question allows. Never the whole pile because it was tapped.
 */
import { groupOf } from '@/game/tokenGroups';
import type { TableState } from '@/game/types';

/** Of the pile this card stands for, those the question offers (the card drawn on top may not be one of them). */
export function offeredOf(state: TableState | undefined, among: string[], iid: string): string[] {
  const pile = state?.cards[iid] ? groupOf(state, iid).filter((x) => among.includes(x)) : [];
  return pile.length ? pile : among.includes(iid) ? [iid] : [];
}

/** The picks after one more tap on this pile; as they were when all of it, or all the question allows, is picked. */
export function oneMoreOf(pile: string[], picked: string[], max: number): string[] {
  const next = pile.find((x) => !picked.includes(x));
  if (next === undefined) return picked;
  if (max === 1) return pile.some((x) => picked.includes(x)) ? picked : [next];
  return picked.length < max ? [...picked, next] : picked;
}
