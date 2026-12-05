/**
 * Virtual table — turning an intent into an event. Anything random happens
 * here (shuffles, dice, a random discard) and the outcome is written into
 * the event, so `apply` stays deterministic. In Phase 2 these run on the
 * server with a secure random source; the phone only asks.
 */
import { OPENING_HAND, player } from './core';
import type { CardDef, SeatId, TableEvent, TableState } from './types';

/** Returns a number in [0, 1). */
export type Rng = () => number;

/** Best random source available: crypto when present, Math.random otherwise. */
export const defaultRng: Rng = () => {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0] / 2 ** 32;
  }
  return Math.random();
};

/** Fisher–Yates on a copy. */
export function shuffled<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function shuffleEvent(state: TableState, seat: SeatId, rng: Rng = defaultRng): TableEvent {
  return { type: 'shuffle', seat, order: shuffled(player(state, seat).zones.library, rng) };
}

/** Shuffle every library and draw opening hands. */
export function startEvents(state: TableState, rng: Rng = defaultRng): TableEvent[] {
  return state.players.flatMap((p) => [
    { type: 'shuffle', seat: p.seat, order: shuffled(p.zones.library, rng) } as TableEvent,
    { type: 'draw', seat: p.seat, count: OPENING_HAND } as TableEvent,
  ]);
}

export function mulliganEvent(state: TableState, seat: SeatId, rng: Rng = defaultRng): TableEvent {
  const p = player(state, seat);
  return { type: 'mulligan', seat, order: shuffled([...p.zones.library, ...p.zones.hand], rng) };
}

export function discardRandomEvent(
  state: TableState,
  seat: SeatId,
  rng: Rng = defaultRng,
): TableEvent | null {
  const hand = player(state, seat).zones.hand;
  if (hand.length === 0) return null;
  const iid = hand[Math.floor(rng() * hand.length)];
  return { type: 'move', seat, iids: [iid], to: 'graveyard' };
}

export function diceEvent(seat: SeatId, sides: number, rng: Rng = defaultRng): TableEvent {
  return { type: 'dice', seat, sides, result: 1 + Math.floor(rng() * sides) };
}

/** A token made by hand: name, optional power/toughness, colors. */
export function customTokenDef(input: {
  name: string;
  power?: string | null;
  toughness?: string | null;
  colors?: string[];
  typeLine?: string | null;
  /** Keywords it's created with ("a 1/1 Thopter with flying"), lower case: kept in its id so every phone knows them. */
  keywords?: string[];
  /** Its other abilities (the rules engine's records), kept in its id too, as JSON. */
  abilities?: unknown[];
}): CardDef {
  const name = input.name.trim() || 'Token';
  const pt = input.power || input.toughness ? `${input.power ?? '0'}/${input.toughness ?? '0'}` : '';
  const colors = [...(input.colors ?? [])].sort();
  const kws = [...new Set((input.keywords ?? []).map((k) => k.toLowerCase().trim()).filter(Boolean))].sort();
  return {
    id: `token:custom:${name.toLowerCase()}:${pt}:${colors.join('')}${kws.length ? `:kw=${kws.join('|')}` : ''}${input.abilities?.length ? `:ab=${encodeURIComponent(JSON.stringify(input.abilities))}` : ''}`,
    name,
    typeLine: input.typeLine ?? 'Token Creature',
    oracleText: kws.length ? kws.map((k) => k[0].toUpperCase() + k.slice(1)).join('\n') : null,
    imageNormal: null,
    imageSmall: null,
    faces: null,
    power: input.power ?? null,
    toughness: input.toughness ?? null,
    colors,
  };
}
