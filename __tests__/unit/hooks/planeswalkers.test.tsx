/**
 * Planeswalkers, the way the phone runs them (records by name, useGoldfish + useRulesEngine), with
 * Freyalise, Llanowar's Fury:
 *  - it enters with its printed loyalty (306.5b); it used to enter with none, so +2 then −2 put it
 *    in the graveyard (the long sims' 'sba' flags);
 *  - one loyalty ability per planeswalker per turn, at sorcery speed (606.3): the second is greyed
 *    with why and refused; next turn it's back; Oath of Teferi allows two;
 *  - at 0 loyalty it goes to the graveyard (704.5i).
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

import { act, renderHook } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';

const def = (name: string, typeLine: string, oracleText: string, manaCost: string, loyalty?: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: null, toughness: null, manaCost, ...(loyalty ? { loyalty } : {}) });
const FREYALISE = def("Freyalise, Llanowar's Fury", 'Legendary Planeswalker — Freyalise', '+2: Create a 1/1 green Elf Druid creature token with "{T}: Add {G}."\n−2: Destroy target artifact or enchantment.\n−6: Draw a card for each green creature you control.\nFreyalise, Llanowar\'s Fury can be your commander.', '{3}{G}{G}', '3');
const OATH = def('Oath of Teferi', 'Legendary Enchantment', 'When Oath of Teferi enters, exile another target permanent you control. Return it to the battlefield under its owner\'s control at the beginning of the next end step.\nYou may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once.', '{3}{W}{U}');
const FOREST = def('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');

async function game(extra: CardDef[] = []) {
  const cards = [FREYALISE, FOREST, ...extra];
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
  const catalog = buildCatalog([{ seat: 0, defs: cards }], ((await res.json()) as { data: CouncilRecords }).data);
  const deck: TableDeck = { deckId: 'd', name: 'F', commanders: [FREYALISE], library: [{ def: FOREST, quantity: 30 }, ...extra.map((d) => ({ def: d, quantity: 1 }))] };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  // Turn 1 draws a card (504.1); these tests count from a hand of seven, so it goes back on top.
  act(() => { const hand = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
  const frey = g().state.players[0].zones.command[0];
  for (const d of extra) {
    const s = g().state;
    const x = [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === d.name)!;
    act(() => { g().dispatch({ type: 'move', seat: 0, iids: [x], to: 'battlefield' }); });
    for (let i = 0; i < 4 && r().snap.pending; i++) act(() => { r().act({ kind: 'answer', seat: 0, answer: [] }); });
    for (let i = 0; i < 4 && r().snap.stack.items.length; i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  }
  // Cast from the command zone (paid by hand), and it resolves.
  act(() => { r().castOrActivate({ kind: 'cast', iid: frey }); });
  if (r().payAsk) act(() => { r().pay(r().payAsk!, { self: true }); });
  for (let i = 0; i < 4 && r().snap.stack.items.length; i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  const loyalty = () => g().state.cards[frey].counters.loyalty;
  const plus = () => {
    const a = r().cardActions(frey).filter((x) => x.label === 'Activate')[0];
    return a;
  };
  const resolve = () => { for (let i = 0; i < 4 && r().snap.stack.items.length; i++) act(() => { r().act({ kind: 'pass', seat: 0 }); }); };
  return { g, r, frey, loyalty, plus, resolve };
}

it("Freyalise enters with 3 loyalty (306.5b); +2 makes 5", async () => {
  const t = await game();
  expect(t.g().state.players[0].zones.battlefield).toContain(t.frey);
  expect(t.loyalty()).toBe(3);
  act(() => { t.plus().onPress(); });
  t.resolve();
  expect(t.loyalty()).toBe(5);
});

it('one loyalty ability a turn (606.3): the second is greyed with why and refused; next turn it is back', async () => {
  const t = await game();
  act(() => { t.plus().onPress(); });
  t.resolve();
  const again = t.r().cardActions(t.frey).filter((x) => x.label === 'Activate');
  expect(again.every((a) => /has already used a loyalty ability this turn \(606\.3\)/.test(a.disabled ?? ''))).toBe(true);
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: t.frey, index: 0 }); });
  expect(t.r().error).toMatch(/606\.3/);
  expect(t.loyalty()).toBe(5);
  act(() => { t.g().dispatch({ type: 'next_turn', seat: 0 }); });
  expect(t.plus().disabled).toBeUndefined();
});

it('Oath of Teferi: twice each turn', async () => {
  const t = await game([OATH]);
  act(() => { t.plus().onPress(); });
  t.resolve();
  expect(t.plus().disabled).toBeUndefined();
  act(() => { t.plus().onPress(); });
  t.resolve();
  expect(t.loyalty()).toBe(7);
  expect(t.plus().disabled).toMatch(/already used 2 loyalty abilities this turn/);
});

it('at 0 loyalty it goes to the graveyard (704.5i)', async () => {
  const t = await game();
  act(() => { t.g().dispatch({ type: 'counter', seat: 0, iid: t.frey, kind: 'loyalty', delta: -3 }); });
  // Freyalise is the commander: the SBA puts it in the graveyard, and its owner is asked about the command zone (903.9a).
  expect(t.r().snap.pending?.text).toMatch(/Freyalise, Llanowar's Fury from your graveyard to the command zone\? \(903\.9a\)/);
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: false }); });
  expect(t.g().state.players[0].zones.battlefield).not.toContain(t.frey);
  expect(t.g().state.players[0].zones.graveyard).toContain(t.frey);
});
