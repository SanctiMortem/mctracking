/**
 * The order your own hand is shown in, one of two (handOrderChoice.ts). By cost: lands first (by name), then the other cards
 * by mana value, lowest first, ties by name; face-down and unknown cards last. As drawn: the game's own order, where every
 * card that comes to a hand goes to the end (game/core.ts). Only how this phone draws it: the hand in the game keeps its own order,
 * nothing is sent, and the backs the other players see stay in the game's order (a count, nothing more).
 */
import type { CardDef, SeatId, TableState } from '@/game';
import { cardFront, defManaValue } from '@/rules/engine/halves';
import { useRef } from 'react';
import { useDraggedCard } from './dragged';
import { type HandOrder, useHandOrderChoice } from './handOrderChoice';

type Key = { group: 0 | 1 | 2; mv: number; name: string };

/**
 * A card in a hand is its front face (712.8a), its permanent half (716.4), or both halves of a split card together
 * (709.4b); X is 0 (202.3e). The card's own mana value says all that; without one it is counted from the cost.
 */
function keyOf(def: CardDef | undefined, faceDown: boolean): Key {
  if (!def || faceDown) return { group: 2, mv: 0, name: '' };
  const front = cardFront(def);
  if (/\bLand\b/.test(front.typeLine.split(' — ')[0])) return { group: 0, mv: 0, name: front.name };
  const mv = defManaValue(def) ?? Infinity;
  return { group: 1, mv, name: front.name };
}

/** These cards of a hand in the order to show them (a new list: the one given is never changed). */
export function orderHand(state: Pick<TableState, 'cards' | 'defs'>, iids: readonly string[]): string[] {
  const keys = new Map(iids.map((iid) => {
    const c = state.cards[iid];
    return [iid, keyOf(c && state.defs[c.defId], !!c?.faceDown)];
  }));
  return [...iids].sort((x, y) => {
    const a = keys.get(x)!, b = keys.get(y)!;
    if (a.group !== b.group) return a.group - b.group;
    if (a.mv !== b.mv) return a.mv < b.mv ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/** A whole hand in the order chosen. As drawn: the very list given. */
export const handIn = (order: HandOrder, state: TableState, hand: string[]): string[] => (order === 'drawn' ? hand : orderHand(state, hand));

/** A question's cards: in the hand's order when they are all in this player's hand, else as the question gives them. */
export function likeHand(state: TableState, seat: SeatId, iids: string[], order: HandOrder): string[] {
  const hand = state.players[seat]?.zones.hand ?? [];
  if (iids.length < 2 || !iids.every((iid) => hand.includes(iid))) return iids;
  return order === 'drawn' ? hand.filter((iid) => iids.includes(iid)) : orderHand(state, iids);
}

/** What was shown last, and the card that was lifted then. */
export interface Shown { ids: string[]; lifted: string | null }

/**
 * What to show now. While a card is dragged, or the same card stays lifted, the cards keep their places and new ones
 * wait at the end, so nothing moves under the finger; after that every card is in its sorted place.
 */
export function nextShown(last: Shown | null, sorted: string[], lifted: string | null, dragging: boolean): Shown {
  if (!last || !(dragging || (lifted !== null && lifted === last.lifted))) return { ids: sorted, lifted };
  const kept = last.ids.filter((iid) => sorted.includes(iid));
  return { ids: [...kept, ...sorted.filter((iid) => !kept.includes(iid))], lifted };
}

/** A player's own hand as it is shown now (`lifted`: the card raised in it, if any). */
export function useHandOrder(state: TableState, seat: SeatId, lifted: string | null = null): string[] {
  const hand = state.players[seat]?.zones.hand ?? [];
  const order = useHandOrderChoice();
  const dragged = useDraggedCard();
  const last = useRef<Shown | null>(null);
  // (New cards come at the end by themselves: nothing to hold still under a finger.)
  if (order === 'drawn') { last.current = null; return hand; }
  last.current = nextShown(last.current, orderHand(state, hand), lifted && hand.includes(lifted) ? lifted : null, dragged !== null);
  return last.current.ids;
}
