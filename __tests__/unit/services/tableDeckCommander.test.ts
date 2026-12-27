/**
 * The deck the table plays with (services/tableDeck.ts): a commander its list leaves out carries the same card data as
 * the cards in the list. (It had no mana value, and the computer's Fatal Push took a five-drop, 2026-12-26.)
 *
 * The database is a Drizzle pg-proxy answered from small made-up tables; Scryfall is never asked.
 */
type Row = Record<string, unknown>;
const mockTables: Record<string, Row[]> = {};

/** The rows of the first table of a query, a joined card beside each; narrowed to the ids or name keys asked for. */
function mockSelect(sql: string, params: unknown[]): unknown[][] {
  const [, cols, from] = /^select (.+?) from "(\w+)"/s.exec(sql)!;
  const keys = [...cols.matchAll(/(?:"(\w+)"\.)?"(\w+)"/g)].map((m) => [m[1] ?? from, m[2]]);
  const asked = (r: Row) => !['cards', 'commanders'].includes(from) || params.includes(r.id) || params.includes(r.name_key);
  return (mockTables[from] ?? []).filter(asked).map((r) => {
    const card = mockTables.cards.find((c) => c.id === r.card_id);
    return keys.map(([t, k]) => (t === from ? r[k] : card?.[k]) ?? null);
  });
}
jest.mock('@/services/db', () => {
  const { drizzle } = jest.requireActual('drizzle-orm/pg-proxy');
  return { db: drizzle(async (sql: string, params: unknown[]) => ({ rows: sql.startsWith('select') ? mockSelect(sql, params) : [] })) };
});
jest.mock('@/services/scryfall', () => ({
  fetchCardsByNames: jest.fn(async () => []), fetchCardFuzzy: jest.fn(async () => null),
  fetchRulesFieldsByIds: jest.fn(async () => new Map()),
  fetchCardFacesByIds: jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, [{ name: 'Front', typeLine: 'Legendary Creature — God' }, { name: 'Back', typeLine: 'Legendary Enchantment' }]]))),
}));

import { getDeckCommanderCards, getDecklist } from '@/services/decklists';
import { getTableDeck } from '@/services/tableDeck';

const card = (id: string, name: string, cmc: number, mana: string): Row => ({
  id, scryfall_id: `s-${id}`, oracle_id: `o-${id}`, name, name_key: name.split(' // ')[0].toLowerCase(), oracle_text: 'text', type_line: 'Legendary Creature — Wolf',
  cmc, colors: ['G'], color_identity: ['G'], image_url: `https://x/normal/${id}.jpg`, mana_cost: mana, power: '5', toughness: '5', loyalty: null,
});
const at = '2026-12-26 00:00:00';
/** A deck with these commanders and these cards in its list. */
function deck(commanders: Row[], listed: Row[]) {
  const all = [...new Set([...commanders, ...listed])];
  mockTables.cards = all;
  mockTables.commanders = commanders.map((c) => ({ id: `c-${c.id}`, name: c.name, color_identity: ['G'] }));
  mockTables.decks = [{ id: 'deck', name: 'Deck', commander_id: `c-${commanders[0].id}`, commander_id_2: commanders[1] ? `c-${commanders[1].id}` : null, created_by: 'me', created_at: at }];
  mockTables.deck_versions = [{ id: 'v1', deck_id: 'deck', version_number: 1, created_by: 'me', created_at: at }];
  mockTables.deck_cards = listed.map((c) => ({ raw_name: c.name, quantity: 1, card_id: c.id }));
}
const tableDeck = async () => { const r = await getTableDeck('me', 'deck'); if (!('data' in r)) throw new Error(JSON.stringify(r)); return r.data; };

const WOLF = card('wolf', 'Big Wolf', 5, '{2}{R}{G}{W}');
const ELF = card('elf', 'Small Elf', 1, '{G}');
const PARTNER = card('mate', 'Second Wolf', 3, '{2}{G}');
const GOD = card('god', 'God of Trees // Bridge', 3, '{1}{G}{G}');

describe('a commander the decklist leaves out', () => {
  it('has every field a card of the list has', async () => {
    deck([WOLF], [ELF]);
    const cmd = await getDeckCommanderCards('me', 'deck'), list = await getDecklist('me', 'deck');
    if (!('data' in cmd) || !('data' in list)) throw new Error('no deck');
    expect(Object.keys(cmd.data.commanders[0].card!).sort()).toEqual(Object.keys(list.data.cards[0].card!).sort());
    expect(cmd.data.commanders[0].card!.cmc).toBe(5);
  });
  it('comes to the table with its mana value, cost and size, as a listed one does', async () => {
    deck([WOLF], [ELF]);
    const out = await tableDeck();
    expect(out.commanders).toHaveLength(1);
    expect(out.commanders[0]).toMatchObject({ name: 'Big Wolf', manaValue: 5, manaCost: '{2}{R}{G}{W}', power: '5', toughness: '5', oracleId: 'o-wolf' });
    deck([WOLF], [WOLF, ELF]);
    expect((await tableDeck()).commanders).toEqual(out.commanders);
  });
  it('is there beside a partner the list does name', async () => {
    deck([WOLF, PARTNER], [PARTNER, ELF]);
    const out = await tableDeck();
    expect(out.commanders.map((c) => [c.name, c.manaValue]).sort()).toEqual([['Big Wolf', 5], ['Second Wolf', 3]]);
    expect(out.library.map((c) => c.def.name)).toEqual(['Small Elf']);
  });
  it('has both faces and its mana value when it is double-faced', async () => {
    deck([GOD], [ELF]);
    const [god] = (await tableDeck()).commanders;
    expect(god.manaValue).toBe(3);
    expect(god.faces).toHaveLength(2);
  });
});
