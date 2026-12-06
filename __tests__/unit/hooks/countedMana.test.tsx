/**
 * Counted mana abilities, the way the phone runs them (records by name from the real
 * /api/table/records handler, else the reader on the printed text; useGoldfish + useRulesEngine):
 *  - Elvish Archdruid "{T}: Add {G} for each Elf you control" counts every Elf, itself too, as it's
 *    activated; with Maskwood Nexus every creature is an Elf (non-Elf creatures count);
 *  - Elvish Mystic adds exactly one {G}; Gaea's Cradle counts creatures; Karametra's Acolyte counts
 *    devotion to green (700.5); Cabal Coffers pays {2} from the floating mana and counts Swamps;
 *    Nykthos asks the colour, then counts devotion to it;
 *  - mana abilities don't use the stack (605.3): straight into the floating pool, never "by hand";
 *  - a summoning-sick dork is refused with why (302.6); haste lifts it.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act, renderHook } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';
import { predefinedTokenDef } from '@/rules/engine/tokens';

const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
export const ARCHDRUID = def('Elvish Archdruid', 'Creature — Elf Druid', 'Other Elf creatures you control get +1/+1.\n{T}: Add {G} for each Elf you control.', ['2', '2'], '{1}{G}{G}');
export const MYSTIC = def('Elvish Mystic', 'Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], '{G}');
export const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');
export const MASKWOOD = def('Maskwood Nexus', 'Artifact', "Creatures you control are every creature type. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.\n{3}, {T}: Create a 2/2 blue Shapeshifter creature token with changeling.", null, '{4}');
const CRADLE = def("Gaea's Cradle", 'Legendary Land', '{T}: Add {G} for each creature you control.', null, '');
const ACOLYTE = def("Karametra's Acolyte", 'Creature — Human Druid', '{T}: Add an amount of {G} equal to your devotion to green. (Each {G} in the mana costs of permanents you control counts toward your devotion to green.)', ['1', '4'], '{3}{G}');
const COFFERS = def('Cabal Coffers', 'Land', '{2}, {T}: Add {B} for each Swamp you control.', null, '');
const SWAMP = def('Swamp', 'Basic Land — Swamp', '({T}: Add {B}.)', null, '');
const NYKTHOS = def('Nykthos, Shrine to Nyx', 'Legendary Land', '{T}: Add {C}.\n{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color. (Your devotion to a color is the number of mana symbols of that color in the mana costs of permanents you control.)', null, '');
const FOREST = def('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', null, '');
const HASTE_ELF = def('Hasty Elf', 'Creature — Elf Warrior', 'Haste\n{T}: Add {G}.', ['1', '1'], '{G}');

export async function game(extra: CardDef[] = []) {
  const cards = [ARCHDRUID, MYSTIC, BEAR, MASKWOOD, FOREST, ...extra];
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
  const records = ((await res.json()) as { data: CouncilRecords }).data;
  const catalog = buildCatalog([{ seat: 0, defs: cards }], records);
  const deck: TableDeck = { deckId: 'd', name: 'Elves', commanders: [], library: cards.map((c) => ({ def: c, quantity: c === FOREST || c === SWAMP ? 12 : 6 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const taken = new Set<string>();
  const take = (name: string) => {
    const s = g().state;
    const iid = [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === name && !taken.has(i))!;
    taken.add(iid);
    return iid;
  };
  const onto = (...names: string[]) => { const iids = names.map(take); act(() => { g().dispatch({ type: 'move', seat: 0, iids, to: 'battlefield' }); }); return iids; };
  /** On to the next turn: nothing that was there is summoning sick any more. */
  const nextTurn = () => act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  const tapFor = (iid: string, color?: 'W' | 'U' | 'B' | 'R' | 'G') => {
    const ab = r().tapAbilities(iid).find((x) => x.mana)!;
    let ok = false;
    act(() => { ok = r().act({ kind: 'activate', seat: 0, iid, index: ab.index, face: ab.face, ...(color ? { color } : {}) }); });
    return ok;
  };
  const pool = () => r().snap.pool?.['0'] ?? {};
  return { g, r, take, onto, nextTurn, tapFor, pool, catalog, deck };
}

const noByHand = (t: Awaited<ReturnType<typeof game>>) => expect(JSON.stringify(t.r().snap.notes ?? []) + JSON.stringify(t.r().recent)).not.toMatch(/by hand/);

describe('counted mana abilities (605: no stack, counted as activated)', () => {
  it('Elvish Archdruid with 5 Elves (itself and 4 Mystics) adds {G}×5 straight to the floating pool', async () => {
    const t = await game();
    expect(t.catalog.behaviourOf(ARCHDRUID.id)?.source).toBe('council');
    const [druid] = t.onto('Elvish Archdruid', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic');
    t.nextTurn();
    expect(t.tapFor(druid)).toBe(true);
    expect(t.pool()).toEqual({ G: 5 });
    expect(t.r().snap.stack.items).toHaveLength(0);
    expect(t.g().state.cards[druid].tapped).toBe(true);
    noByHand(t);
  });

  it('under Maskwood Nexus the non-Elf creatures are Elves too: Archdruid + 2 Mystics + 2 Bears = {G}×5 (3 without it)', async () => {
    const t = await game();
    const [druid] = t.onto('Elvish Archdruid', 'Elvish Mystic', 'Elvish Mystic', 'Grizzly Bears', 'Grizzly Bears');
    t.nextTurn();
    expect(t.r().floatSources().find((s) => s.name === 'Elvish Archdruid')?.makes).toEqual({ G: 3 });
    t.onto('Maskwood Nexus');
    expect(t.r().floatSources().find((s) => s.name === 'Elvish Archdruid')?.makes).toEqual({ G: 5 });
    t.tapFor(druid);
    expect(t.pool()).toEqual({ G: 5 });
  });

  it('Elvish Mystic adds exactly one {G}', async () => {
    const t = await game();
    const [mystic] = t.onto('Elvish Mystic', 'Elvish Archdruid', 'Elvish Mystic');
    t.nextTurn();
    t.tapFor(mystic);
    expect(t.pool()).toEqual({ G: 1 });
  });

  it("a summoning-sick dork is refused, with why (302.6); one with haste isn't", async () => {
    const t = await game([HASTE_ELF]);
    const [mystic, hasty] = t.onto('Elvish Mystic', 'Hasty Elf');
    expect(t.tapFor(mystic)).toBe(false);
    expect(t.r().error).toMatch(/Elvish Mystic has summoning sickness, so it can't use \{T\} abilities yet \(302\.6\)/);
    expect(t.pool()).toEqual({});
    expect(t.g().state.cards[mystic].tapped).toBe(false);
    expect(t.r().floatSources().find((s) => s.name === 'Elvish Mystic')?.disabled).toMatch(/summoning sickness.*302\.6/);
    expect(t.tapFor(hasty)).toBe(true);
    expect(t.pool()).toEqual({ G: 1 });
  });

  it("Gaea's Cradle counts creatures; Karametra's Acolyte counts devotion to green", async () => {
    const t = await game([CRADLE, ACOLYTE]);
    const [cradle, acolyte] = t.onto("Gaea's Cradle", "Karametra's Acolyte", 'Elvish Archdruid', 'Grizzly Bears');
    t.nextTurn();
    t.tapFor(cradle);
    expect(t.pool()).toEqual({ G: 3 });
    // Devotion: Acolyte {3}{G} 1 + Archdruid {1}{G}{G} 2 + Bears {1}{G} 1 = 4.
    t.tapFor(acolyte);
    expect(t.pool()).toEqual({ G: 7 });
    noByHand(t);
  });

  it('Cabal Coffers pays {2} from the floating mana and adds {B} per Swamp; Nykthos asks the colour, then counts devotion', async () => {
    const t = await game([COFFERS, SWAMP, NYKTHOS]);
    const [coffers, s1, s2] = t.onto('Cabal Coffers', 'Swamp', 'Swamp', 'Swamp', 'Nykthos, Shrine to Nyx', 'Forest', 'Forest', 'Elvish Archdruid');
    t.nextTurn();
    t.tapFor(s1);
    t.tapFor(s2);
    expect(t.pool()).toEqual({ B: 2 });
    const coffersRow = t.r().floatSources().find((s) => s.name === 'Cabal Coffers')!;
    expect(coffersRow.makes).toEqual({ B: 3 });
    expect(coffersRow.cost).toBe('{2}');
    act(() => { t.r().floatMana(coffersRow); });
    expect(t.pool()).toEqual({ B: 3 });
    expect(t.g().state.cards[coffers].tapped).toBe(true);
    // Nykthos: two Forests float {G}{G} for its {2}; devotion to green is 2 (Archdruid).
    const forests = t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.defs[t.g().state.cards[i].defId].name === 'Forest');
    forests.forEach((f) => t.tapFor(f));
    const nyk = t.r().floatSources().find((s) => s.name === 'Nykthos, Shrine to Nyx' && s.cost)!;
    expect(nyk.perColor).toMatchObject({ G: 2, B: 0 });
    act(() => { t.r().floatMana(nyk); });
    // Asked which colour (no colour given): Green.
    const q = t.r().snap.private['0']?.question as { kind: string; options: string[] };
    expect(q.kind).toBe('choose_option');
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: q.options.indexOf('Green') }); });
    // {B}{B}{B} + {G}{G} floating, {2} paid (generic takes the colours in WUBRG order), + {G}{G}.
    expect(t.pool()).toEqual({ B: 1, G: 4 });
    expect(t.r().snap.stack.items).toHaveLength(0);
  });

  it('Treasures (sacrifice: any colour) make the colour picked', async () => {
    const t = await game();
    act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 2 }); });
    const row = t.r().floatSources().find((s) => s.name === 'Treasure')!;
    expect(row.iids).toHaveLength(2);
    expect(row.sacrifice).toBe(true);
    expect(row.options).toEqual(['W', 'U', 'B', 'R', 'G']);
    act(() => { t.r().floatMana(row, 'R'); });
    expect(t.pool()).toEqual({ R: 1 });
    expect(t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].isToken)).toHaveLength(1);
  });
});
