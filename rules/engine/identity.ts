/**
 * Colour identity (903.4): a card's colours plus every mana symbol in its mana cost and rules text
 * (reminder text aside), over all its faces; a player's commanders' identities together.
 */
import type { CardDef, SeatId, TableState } from '@/game/types';

export type Colour = 'W' | 'U' | 'B' | 'R' | 'G';
const FIVE: readonly Colour[] = ['W', 'U', 'B', 'R', 'G'];
const BY_NAME: Record<string, Colour> = { w: 'W', u: 'U', b: 'B', r: 'R', g: 'G', white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };

export function identityOf(def: Pick<CardDef, 'colors' | 'manaCost' | 'oracleText' | 'faces' | 'colorIdentity'> | undefined): Colour[] {
  const out = new Set<Colour>();
  if (!def) return [];
  // 903.4, 903.4d: the card data's own colour identity, when the table has it (it counts a back face's colour indicator).
  for (const c of def.colorIdentity ?? []) { const k = BY_NAME[c.toLowerCase()]; if (k) out.add(k); }
  for (const c of def.colors ?? []) { const k = BY_NAME[c.toLowerCase()]; if (k) out.add(k); }
  const text = [def.manaCost ?? '', def.oracleText ?? '', ...(def.faces ?? []).flatMap((f) => [f.manaCost ?? '', f.oracleText ?? ''])].join(' ').replace(/\([^)]*\)/g, '');
  for (const m of text.matchAll(/\{([^}]+)\}/g)) for (const part of m[1].toUpperCase().split('/')) if ((FIVE as readonly string[]).includes(part)) out.add(part as Colour);
  return FIVE.filter((k) => out.has(k));
}

/** Does this seat have a commander at the table at all? */
export const hasCommander = (table: TableState, seat: SeatId): boolean => Object.values(table.cards).some((c) => c.commander && c.owner === seat);

/** The colours in the colour identity of `seat`'s commanders (903.4), in WUBRG order. */
export function commanderColours(table: TableState, seat: SeatId): Colour[] {
  const out = new Set<Colour>();
  for (const c of Object.values(table.cards)) if (c.commander && c.owner === seat) for (const k of identityOf(table.defs[c.defId])) out.add(k);
  return FIVE.filter((k) => out.has(k));
}
