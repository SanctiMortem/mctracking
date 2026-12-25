/**
 * The cards of the decks at the table, read from our own card cache (table `cards`, filled by the
 * decklist imports), so a debate about "the discount" can find the card that gives one although
 * nobody named it. Server only. Optional: without it the check still works from the names given.
 */
import { inArray, or } from 'drizzle-orm';

import { cards } from '@/db/schema';
import { db } from '@/services/db';
import type { CardExcerpt } from '@/services/rulesCheck/types';

export async function cachedCards(names: string[]): Promise<CardExcerpt[]> {
  if (!names.length) return [];
  try {
    const rows = await db
      .select({ name: cards.name, type: cards.typeLine, oracle: cards.oracleText, cost: cards.manaCost, manaValue: cards.cmc })
      .from(cards)
      .where(or(inArray(cards.name, names), inArray(cards.nameKey, names.map((n) => n.toLowerCase()))));
    const one = new Map<string, CardExcerpt>();
    for (const r of rows) {
      if (!r.oracle) continue;
      one.set(r.name, { name: r.name, type: r.type ?? '', oracle: r.oracle, rulings: [], cost: r.cost, manaValue: r.manaValue });
    }
    return [...one.values()];
  } catch (e) {
    console.warn('[rules] deck cards unavailable', e instanceof Error ? e.message : 'unknown');
    return [];
  }
}
