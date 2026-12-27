/**
 * Triggered mana abilities and mana replacements, the way the phone runs them (records by name from
 * the real /api/table/records handler, useGoldfish + useRulesEngine, the pay sheet, the board):
 *  - Mirari's Wake: a land tapped for mana adds one more of that type (605.1b: no stack), creatures
 *    get +1/+1 (its Oracle text has no trample); a Treasure is not a land, so no extra;
 *  - Zendikar Resurgent and Heartbeat of Spring likewise; Mana Reflection doubles, Nyxbloom Ancient
 *    triples what a permanent (Treasures too) makes;
 *  - the pay sheet counts the extra mana: one Forest pays {1}{G} with the Wake out.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act, render, renderHook, screen } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import { TableBoard } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';
import { predefinedTokenDef } from '@/rules/engine/tokens';

// As the app's deck builds them, without oracle ids (records found by name); Scryfall's printed text.
const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const WAKE = def("Mirari's Wake", 'Enchantment', 'Creatures you control get +1/+1.\nWhenever you tap a land for mana, add one mana of any type that land produced.', null, '{3}{G}{W}');
const RESURGENT = def('Zendikar Resurgent', 'Enchantment', 'Whenever you tap a land for mana, add one mana of any type that land produced. (The types of mana are white, blue, black, red, green, and colorless.)\nWhenever you cast a creature spell, draw a card.', null, '{5}{G}{G}');
const HEARTBEAT = def('Heartbeat of Spring', 'Enchantment', 'Whenever a player taps a land for mana, that player adds one mana of any type that land produced.', null, '{2}{G}');
const REFLECTION = def('Mana Reflection', 'Enchantment', 'If you tap a permanent for mana, it produces twice as much of that mana instead.', null, '{4}{G}{G}');
const NYXBLOOM = def('Nyxbloom Ancient', 'Enchantment Creature — Elemental', 'Trample\nIf you tap a permanent for mana, it produces three times as much of that mana instead.', ['5', '5'], '{4}{G}{G}{G}');
const FOREST = def('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', null, '');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');

async function game(extra: CardDef[]) {
  const cards = [...extra, FOREST, BEAR];
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
  const records = ((await res.json()) as { data: CouncilRecords }).data;
  const catalog = buildCatalog([{ seat: 0, defs: cards }], records);
  const deck: TableDeck = { deckId: 'd', name: 'Mana', commanders: [], library: cards.map((c) => ({ def: c, quantity: c === FOREST ? 20 : 5 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const take = (name: string) => {
    const s = g().state;
    return [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === name && !s.players[0].zones.battlefield.includes(i))!;
  };
  const onto = (...names: string[]) => { const iids = names.map(take); act(() => { g().dispatch({ type: 'move', seat: 0, iids, to: 'battlefield' }); }); return iids; };
  /** Long-press → the {T} mana ability (the phone's tap picker). */
  const tapForMana = (iid: string) => {
    const ab = r().tapAbilities(iid).find((x) => x.mana)!;
    act(() => { r().act({ kind: 'activate', seat: 0, iid, index: ab.index, face: ab.face }); });
  };
  /** An "any colour" source asks which as it makes the mana (106.1b). */
  const colour = (sym: string) => {
    const q = r().snap.private['0']?.question as { kind: string; options: string[] };
    expect(q.kind).toBe('choose_option');
    expect(q.options).toContain(sym);
    act(() => { r().act({ kind: 'answer', seat: 0, answer: q.options.indexOf(sym) }); });
  };
  const pool = () => r().snap.pool?.['0'] ?? {};
  return { g, r, take, onto, tapForMana, colour, pool, catalog, deck };
}

describe("Mirari's Wake and friends: triggered mana abilities (605.1b)", () => {
  it("Mirari's Wake: a Forest tapped for mana makes {G}{G}; creatures get +1/+1 on the board", async () => {
    const t = await game([WAKE]);
    expect(t.catalog.behaviourOf(WAKE.id)?.faces[0].abilities.some((a) => a.kind === 'triggered' && a.event.on === 'tapped_for_mana')).toBe(true);
    const [, forest, bear] = t.onto("Mirari's Wake", 'Forest', 'Grizzly Bears');
    t.tapForMana(forest);
    expect(t.pool()).toEqual({ G: 2 });
    expect(t.r().snap.stack.items).toHaveLength(0); // no trigger on the stack
    render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
    expect(screen.getByLabelText('3/3')).toBeTruthy();
    void bear;
  });

  it("the pay sheet counts it: one Forest pays Grizzly Bears' {1}{G} with the Wake out", async () => {
    const t = await game([WAKE]);
    const [, forest] = t.onto("Mirari's Wake", 'Forest');
    const bear = t.take('Grizzly Bears');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [bear], to: 'hand' }); });
    act(() => { t.r().castOrActivate({ kind: 'cast', iid: bear }); });
    const ask = t.r().payAsk!;
    expect(ask.sources.find((s) => s.iid === forest)?.makes).toEqual({ G: 2 });
    expect(ask.suggested).toEqual([forest]);
    act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Grizzly Bears']);
    expect(t.pool()).toEqual({});
  });

  it("a Treasure isn't a land: no extra from the Wake; Nyxbloom Ancient triples it (a permanent)", async () => {
    const wake = await game([WAKE]);
    wake.onto("Mirari's Wake");
    act(() => { wake.g().dispatch({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 }); });
    const treasure = wake.g().state.players[0].zones.battlefield.find((i) => wake.g().state.cards[i].isToken)!;
    wake.tapForMana(treasure);
    wake.colour('{R}');
    expect(wake.pool()).toEqual({ R: 1 });

    const nyx = await game([NYXBLOOM]);
    const [, forest] = nyx.onto('Nyxbloom Ancient', 'Forest');
    nyx.tapForMana(forest);
    expect(nyx.pool()).toEqual({ G: 3 });
    act(() => { nyx.g().dispatch({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 }); });
    const t2 = nyx.g().state.players[0].zones.battlefield.find((i) => nyx.g().state.cards[i].isToken)!;
    nyx.tapForMana(t2);
    nyx.colour('{U}');
    expect(nyx.pool()).toEqual({ G: 3, U: 3 });
  });

  it('Zendikar Resurgent and Heartbeat of Spring add one; Mana Reflection doubles; with the Wake too, both apply', async () => {
    for (const [card, want] of [[RESURGENT, { G: 2 }], [HEARTBEAT, { G: 2 }], [REFLECTION, { G: 2 }]] as const) {
      const t = await game([card]);
      const [, forest] = t.onto(card.name, 'Forest');
      t.tapForMana(forest);
      expect(t.pool()).toEqual(want);
    }
    // Mana Reflection doubles the Forest's {G} (a replacement), then the Wake adds one of that type: {G}{G}{G}.
    const both = await game([REFLECTION, WAKE]);
    const [, , forest] = both.onto('Mana Reflection', "Mirari's Wake", 'Forest');
    both.tapForMana(forest);
    expect(both.pool()).toEqual({ G: 3 });
  });

  it('every land-mana trigger counts, in any number: Resurgent and the Wake give {G}{G}{G}; with Heartbeat too, {G}{G}{G}{G} (Gabo, 2026-12-12)', async () => {
    const two = await game([RESURGENT, WAKE]);
    const [, , forest] = two.onto('Zendikar Resurgent', "Mirari's Wake", 'Forest');
    two.tapForMana(forest);
    expect(two.pool()).toEqual({ G: 3 });
    const three = await game([RESURGENT, WAKE, HEARTBEAT]);
    const [, , , f3] = three.onto('Zendikar Resurgent', "Mirari's Wake", 'Heartbeat of Spring', 'Forest');
    three.tapForMana(f3);
    expect(three.pool()).toEqual({ G: 4 });
  });

  it('a land-enters mana trigger (made-up "Lotus Viper", landfall: one mana of any colour) and Resurgent: three mana from one land', async () => {
    const VIPER = def('Lotus Viper', 'Creature — Snake', 'Landfall — Whenever a land you control enters, add one mana of any color.', ['2', '1'], '{1}{G}');
    const t = await game([RESURGENT, VIPER]);
    t.onto('Zendikar Resurgent', 'Lotus Viper');
    // Play a Forest from the hand, as on the phone (the engine's play-land action).
    const forest = t.take('Forest');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [forest], to: 'hand' }); });
    act(() => { t.r().act({ kind: 'play_land', seat: 0, iid: forest } as never); });
    // The landfall trigger uses the stack (it isn't a mana ability: 605.1b); it resolves with a colour.
    for (let i = 0; i < 6 && (t.r().snap.stack.items.length || t.r().snap.pending); i++) {
      const s = t.r().snap;
      if (s.pending) act(() => { t.r().act({ kind: 'answer', seat: 0, answer: (s.private['0']?.question as { kind: string })?.kind === 'choose_option' ? 4 : true } as never); });
      else act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    }
    t.tapForMana(forest);
    const pool = t.pool() as Record<string, number>;
    expect(Object.values(pool).reduce((a, n) => a + n, 0)).toBe(3);
    expect(pool.G).toBeGreaterThanOrEqual(2);
  });

  it('the pay sheet with two doublers: one Forest is worth {G}{G}{G}, so it alone pays a three-mana spell', async () => {
    const OGRE = def('Hill Ogre', 'Creature — Ogre', '', ['3', '3'], '{1}{G}{G}');
    const t = await game([RESURGENT, WAKE, OGRE]);
    const [, , forest] = t.onto('Zendikar Resurgent', "Mirari's Wake", 'Forest');
    const ogre = t.take('Hill Ogre');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [ogre], to: 'hand' }); });
    act(() => { t.r().castOrActivate({ kind: 'cast', iid: ogre }); });
    const ask = t.r().payAsk!;
    expect(ask.sources.find((x) => x.iid === forest)?.makes).toEqual({ G: 3 });
    expect(ask.suggested).toEqual([forest]);
    act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toContain('Hill Ogre');
    expect(t.pool()).toEqual({});
  });
});

