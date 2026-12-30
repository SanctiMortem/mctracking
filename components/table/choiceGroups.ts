/**
 * A question's choices by where they are (Gabo, 2026-12-29: targets "divided on battlefields … not on the same line"), one
 * group with its heading each, like the cards exiled from several libraries (reveals.tsx): the players themselves, every
 * battlefield (yours, then the others in turn order), then the stack, graveyards, exile and the rest.
 */
import type { SeatId, TableState } from '@/game';

import { inTurnOrder } from './reveals';
import { tw } from './words';

const SEAT: SeatId = 0;
const ZONES = ['battlefield', 'hand', 'graveyard', 'exile', 'library', 'command'] as const;
type Place = 'players' | 'battlefield' | 'stack' | 'graveyard' | 'exile' | 'hand' | 'library' | 'command' | /** In a hidden zone: whose it is, no more. */ 'cards' | 'other';
const PLACES: Place[] = ['players', 'battlefield', 'stack', 'graveyard', 'exile', 'hand', 'library', 'command', 'cards', 'other'];

export interface ChoiceGroup { key: string; seat: SeatId; place: Place; title: string; ids: string[] }

type Stack = { stack?: { items?: { id: string; controller: SeatId }[] } } | undefined;
const nameOf = (state: TableState, seat: SeatId) => state.players[seat]?.name ?? tw('feed.someone');

/** Where a choice is and whose. */
function placeOf(state: TableState, id: string): { place: Place; seat: SeatId } {
  const player = /^p(-?\d+)$/.exec(id);
  if (player) return { place: 'players', seat: Number(player[1]) };
  for (const p of state.players) {
    for (const z of ZONES) if (p.zones[z].includes(id)) return { place: z, seat: z === 'battlefield' ? state.cards[id]?.controller ?? p.seat : p.seat };
  }
  const item = (state.rules as unknown as Stack)?.stack?.items?.find((i) => i.id === id);
  if (item) return { place: 'stack', seat: item.controller };
  return state.cards[id] ? { place: 'cards', seat: state.cards[id].owner } : { place: 'other', seat: SEAT };
}

/** "Computer's battlefield", "your graveyard": whose card it is and where, under a choice. */
export function whereOf(state: TableState, id: string): string {
  const { place, seat } = placeOf(state, id);
  return place === 'players' || place === 'cards' || place === 'other' ? '' : titleOf(state, place, seat);
}

function titleOf(state: TableState, place: Place, seat: SeatId): string {
  if (place === 'other') return '';
  if (place === 'players' || place === 'stack') return tw(`where.${place}`);
  return seat === SEAT ? tw(`where.${place}`) : tw(`where.${place}Of`, { name: nameOf(state, seat) });
}

/** The groups in the order to show them, each in the order given; null when all of it is one player's: no headings then. */
export function choiceGroups(state: TableState, ids: readonly string[]): ChoiceGroup[] | null {
  const groups = new Map<string, ChoiceGroup>(), seats = new Set<SeatId>();
  for (const id of ids) {
    const { place, seat } = placeOf(state, id);
    if (place !== 'other') seats.add(seat);
    const key = place === 'players' || place === 'stack' || place === 'other' ? place : `${place}-${seat}`;
    const g = groups.get(key);
    if (g) g.ids.push(id);
    else groups.set(key, { key, seat, place, title: titleOf(state, place, seat), ids: [id] });
  }
  if (seats.size < 2) return null;
  return inTurnOrder(state, [...groups.values()]).sort((a, b) => PLACES.indexOf(a.place) - PLACES.indexOf(b.place));
}
