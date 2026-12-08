/**
 * Virtual table — the roll for who goes first (103.1), in the app's language: "Ana goes first.
 * Rolls: Ana 17, You 12." A tie for the highest shows each round. On a phone the reader is seat 0.
 */
import type { SeatId, TableState } from '@/game/types';

import { tw } from './words';

export function firstRollWords(state: TableState, roll: { seat: SeatId; rounds: [SeatId, number][][] }, me: SeatId | null = 0): string {
  const name = (seat: SeatId) => state.players[seat]?.name ?? `${seat + 1}`;
  const list = (r: [SeatId, number][]) => [...r].sort((a, b) => b[1] - a[1]).map(([seat, n]) => `${name(seat)} ${n}`).join(', ');
  return [
    roll.seat === me ? tw('firstRoll.you') : tw('firstRoll.other', { name: name(roll.seat) }),
    ...roll.rounds.map((r, i) => tw(i === 0 ? 'firstRoll.rolls' : 'firstRoll.tie', { list: list(r) })),
  ].join(' ');
}
