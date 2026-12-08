/**
 * Preparation cards (CR 723): a permanent card with a smaller "prepare spell" (an instant or
 * sorcery) printed inside its text box. The card can't be cast as that spell (723.3). While the
 * permanent is *prepared* (a designation, 723.3a: "enters prepared", "becomes prepared"), its
 * controller may cast a copy of the prepare spell; the permanent stops being prepared as that copy
 * becomes cast (723.3c).
 *
 * The table's card data gives such a card two faces (the permanent, then the spell). The rules'
 * copy "created in exile" isn't made as an object here: the permanent itself carries the
 * designation (`chosen.prepared`), and casting from it puts a copy of the prepare spell on the stack.
 */
import type { CardDef, CardInstance } from '@/game/types';

export interface PrepareSpell { name: string; typeLine: string; manaCost: string; manaValue: number }

const SPELL = /^(Instant|Sorcery)\b/;

/** The prepare spell printed on a card (723.2), or null when it isn't a preparation card. */
export function prepareSpellOf(def: Pick<CardDef, 'faces' | 'oracleText'> | undefined | null): PrepareSpell | null {
  const f = def?.faces;
  if (!f || f.length !== 2 || SPELL.test(f[0].typeLine ?? '') || !SPELL.test(f[1].typeLine ?? '')) return null;
  // (A modal double-faced card with a spell on its back never speaks of being prepared.)
  if (!/\bprepared\b/i.test([def?.oracleText ?? '', f[0].oracleText ?? ''].join('\n'))) return null;
  const manaCost = (f[1] as { manaCost?: string | null }).manaCost ?? '';
  let manaValue = 0;
  for (const m of manaCost.matchAll(/\{([^}]+)\}/g)) manaValue += /^\d+$/.test(m[1]) ? Number(m[1]) : m[1] === 'X' ? 0 : 1;
  return { name: f[1].name, typeLine: f[1].typeLine ?? '', manaCost, manaValue };
}

/** 723.3a: does this permanent have the prepared designation? */
export const isPrepared = (card: Pick<CardInstance, 'chosen'> | undefined | null): boolean => card?.chosen?.prepared === '1';
