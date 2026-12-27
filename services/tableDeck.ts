/**
 * Virtual table — a deck ready to play (docs/VIRTUAL_TABLE_PLAN.md, Phase 1).
 *
 * Built from the deck's current list (`getDecklist`) and, when the list
 * leaves the commander out, from the commander's card. Double-faced cards
 * get both faces from Scryfall at load time; nothing new is stored, so
 * Phase 1 needs no migration. If Scryfall is down those cards just can't be
 * turned over.
 */
import { eq, inArray } from 'drizzle-orm';

import { cards, decks } from '@/db/schema';
import type { CardDef, TableDeck } from '@/game/types';
import { db } from '@/services/db';
import { getDeckCommanderCards, getDecklist, type DecklistCard } from '@/services/decklists';
import { fetchCardFacesByIds, fetchRulesFieldsByIds, type ScryfallFaceData } from '@/services/scryfall';

/** Scryfall's `small` image (146×204) sits next to `normal` with the same path. */
export function smallImageUrl(normal: string | null): string | null {
  if (!normal) return null;
  return normal.includes('/normal/') ? normal.replace('/normal/', '/small/') : normal;
}

export type TableDeckResult =
  | { data: TableDeck & { unresolved: string[] } }
  | { notFound: true }
  | { forbidden: true }
  | { noList: true };

function toDef(card: NonNullable<DecklistCard['card']>, faces: ScryfallFaceData[] | undefined): CardDef {
  return {
    id: card.id,
    name: card.name,
    typeLine: card.type_line,
    oracleText: card.oracle_text,
    imageNormal: card.image_url,
    imageSmall: smallImageUrl(card.image_url),
    faces: faces ?? null,
    colors: card.colors,
    // 903.4: the commander's colour identity counts the back face and colour indicators; the card data knows it.
    ...(Array.isArray(card.color_identity) ? { colorIdentity: card.color_identity } : {}),
    // For "mana value 3 or less" searches; the table ignores it with the rules engine off.
    manaValue: card.cmc ?? null,
  };
}

async function loadFaces(cardIds: string[]): Promise<Map<string, ScryfallFaceData[]>> {
  if (cardIds.length === 0) return new Map();
  const rows = await db
    .select({ id: cards.id, scryfallId: cards.scryfallId })
    .from(cards)
    .where(inArray(cards.id, cardIds));
  try {
    const byScryfall = await fetchCardFacesByIds(rows.map((r) => r.scryfallId));
    const out = new Map<string, ScryfallFaceData[]>();
    for (const r of rows) {
      const faces = byScryfall.get(r.scryfallId);
      if (faces) out.set(r.id, faces);
    }
    return out;
  } catch (e) {
    console.error('[tableDeck] face lookup failed', e);
    return new Map();
  }
}

/**
 * What the rules engine needs beyond the picture: the oracle id (key of the card's record) and
 * printed power, toughness and loyalty. The P/T columns come with migration 0017; without it
 * (or on rows cached before it) only the oracle id is filled.
 */
async function loadRulesFields(cardIds: string[]): Promise<Map<string, Partial<CardDef>>> {
  const out = new Map<string, Partial<CardDef>>();
  if (cardIds.length === 0) return out;
  let rows: { id: string; scryfallId: string; oracleId: string | null; power: string | null; toughness: string | null; loyalty: string | null; manaCost: string | null }[] = [];
  try {
    rows = await db
      .select({ id: cards.id, scryfallId: cards.scryfallId, oracleId: cards.oracleId, power: cards.power, toughness: cards.toughness, loyalty: cards.loyalty, manaCost: cards.manaCost })
      .from(cards)
      .where(inArray(cards.id, cardIds));
  } catch {
    try {
      const only = await db.select({ id: cards.id, oracleId: cards.oracleId }).from(cards).where(inArray(cards.id, cardIds));
      for (const r of only) out.set(r.id, { oracleId: r.oracleId });
    } catch (e) {
      console.error('[tableDeck] rules fields', e);
    }
    return out;
  }
  // Rows cached before these columns were kept have none of them (a filled row has a mana cost, '' for
  // a land): fetch them now, so creatures have their power and toughness, and keep them for next time.
  const missing = rows.filter((r) => r.manaCost === null);
  if (missing.length) {
    try {
      const fresh = await fetchRulesFieldsByIds(missing.map((r) => r.scryfallId));
      const filled = missing.flatMap((r) => { const f = fresh.get(r.scryfallId); return f ? [{ r, f }] : []; });
      for (const { r, f } of filled) Object.assign(r, f);
      // Kept in the card cache (best effort; a failure only means fetching again next time).
      const CHUNK = 20;
      for (let i = 0; i < filled.length; i += CHUNK) {
        await Promise.all(filled.slice(i, i + CHUNK).map(({ r, f }) =>
          db.update(cards).set({ manaCost: f.manaCost, power: f.power, toughness: f.toughness, loyalty: f.loyalty }).where(eq(cards.id, r.id)).catch((e) => console.error('[tableDeck] keep rules fields', e))));
      }
    } catch (e) {
      console.error('[tableDeck] rules fields refetch failed', e);
    }
  }
  for (const r of rows) out.set(r.id, { oracleId: r.oracleId, power: r.power, toughness: r.toughness, loyalty: r.loyalty, manaCost: r.manaCost });
  return out;
}

export async function getTableDeck(userId: string, deckId: string): Promise<TableDeckResult> {
  const listResult = await getDecklist(userId, deckId);
  if ('notFound' in listResult) return { notFound: true };
  if ('forbidden' in listResult) return { forbidden: true };
  const list = listResult.data;
  if (!list.version || list.cards.length === 0) return { noList: true };

  // "Front // Back" names are the only cards that can have a second face.
  const multiFaced = list.cards
    .map((c) => c.card)
    .filter((c): c is NonNullable<DecklistCard['card']> => !!c && c.name.includes(' // '));

  const listed = list.cards.filter((c) => c.is_commander && c.card);
  let commanderCards: NonNullable<DecklistCard['card']>[] = listed.map((c) => c.card!);
  // (All of them: of two partners the list may name one only.)
  if (commanderCards.length < Math.max(1, list.commander_count)) {
    const cmd = await getDeckCommanderCards(userId, deckId);
    if ('data' in cmd) {
      const have = new Set(commanderCards.map((c) => c.id));
      commanderCards = [...commanderCards, ...cmd.data.commanders.map((c) => c.card).filter((c): c is NonNullable<typeof c> => !!c && !have.has(c.id))];
    }
  }
  for (const c of commanderCards) if (c.name.includes(' // ')) multiFaced.push(c);

  const [faces, [deckRow]] = await Promise.all([
    loadFaces([...new Set(multiFaced.map((c) => c.id))]),
    db.select({ name: decks.name }).from(decks).where(eq(decks.id, deckId)).limit(1),
  ]);

  const rules = await loadRulesFields([...new Set([...list.cards.flatMap((c) => (c.card ? [c.card.id] : [])), ...commanderCards.map((c) => c.id)])]);
  const def = (c: NonNullable<DecklistCard['card']>) => ({ ...toDef(c, faces.get(c.id)), ...(rules.get(c.id) ?? {}) });

  // A commander listed with quantity 1 goes to the command zone, not the library.
  const commanderIds = new Set(commanderCards.map((c) => c.id));
  const library = list.cards
    .filter((c) => c.card)
    .map((c) => ({
      def: def(c.card!),
      quantity: c.is_commander && commanderIds.has(c.card!.id) ? c.quantity - 1 : c.quantity,
    }))
    .filter((c) => c.quantity > 0);

  return {
    data: {
      deckId,
      name: deckRow?.name ?? '',
      library,
      commanders: commanderCards.map(def),
      unresolved: list.cards.filter((c) => !c.card).map((c) => c.raw_name),
    },
  };
}
