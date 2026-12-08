/** The counted-mana tests' table (records by name, useGoldfish + useRulesEngine), shared by countedMana and manaSheet tests. */
import { act, renderHook } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';

export const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
export const ARCHDRUID = def('Elvish Archdruid', 'Creature — Elf Druid', 'Other Elf creatures you control get +1/+1.\n{T}: Add {G} for each Elf you control.', ['2', '2'], '{1}{G}{G}');
export const MYSTIC = def('Elvish Mystic', 'Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], '{G}');
export const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');
export const MASKWOOD = def('Maskwood Nexus', 'Artifact', "Creatures you control are every creature type. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.\n{3}, {T}: Create a 2/2 blue Shapeshifter creature token with changeling.", null, '{4}');
export const CRADLE = def("Gaea's Cradle", 'Legendary Land', '{T}: Add {G} for each creature you control.', null, '');
export const ACOLYTE = def("Karametra's Acolyte", 'Creature — Human Druid', '{T}: Add an amount of {G} equal to your devotion to green. (Each {G} in the mana costs of permanents you control counts toward your devotion to green.)', ['1', '4'], '{3}{G}');
export const COFFERS = def('Cabal Coffers', 'Land', '{2}, {T}: Add {B} for each Swamp you control.', null, '');
export const SWAMP = def('Swamp', 'Basic Land — Swamp', '({T}: Add {B}.)', null, '');
export const NYKTHOS = def('Nykthos, Shrine to Nyx', 'Legendary Land', '{T}: Add {C}.\n{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color. (Your devotion to a color is the number of mana symbols of that color in the mana costs of permanents you control.)', null, '');
export const FOREST = def('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', null, '');
export const HASTE_ELF = def('Hasty Elf', 'Creature — Elf Warrior', 'Haste\n{T}: Add {G}.', ['1', '1'], '{G}');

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
  // The engine starts and turn 1 draws a card (504.1). These tests count from a hand of seven and a
  // library in deck order, so the drawn card goes back on top.
  act(() => { const hand = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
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

