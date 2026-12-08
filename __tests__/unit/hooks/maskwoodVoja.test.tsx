/**
 * Maskwood Nexus + Voja, Jaws of the Conclave, the way the phone runs it (records by name from the real
 * /api/table/records handler, useGoldfish + useRulesEngine, the board): with Maskwood out every
 * creature you control is every creature type (layer 4, like changeling), so Voja attacking with
 * three creatures puts 3 +1/+1 counters on each (three Elves) and draws 3 (three Wolves). Without it,
 * the same board gives 2 and 1, what Gabo saw. Off the battlefield too: a "Wolf card" search finds an Elf.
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
import { snapshotOf } from '@/rules/engine/live';

const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const VOJA = def('Voja, Jaws of the Conclave', 'Legendary Creature — Elf Wolf', "Vigilance, trample, ward {3}\nWhenever Voja, Jaws of the Conclave attacks, put X +1/+1 counters on each creature you control, where X is the number of Elves you control. Draw a card for each Wolf you control.", ['5', '5'], '{2}{G}{G}{W}');
const MASKWOOD = def('Maskwood Nexus', 'Artifact', 'Creatures you control are every creature type. The same is true for creature spells you control and creature cards you own that aren\'t on the battlefield.\n{3}, {T}: Create a 2/2 blue Shapeshifter creature token with changeling.', null, '{4}');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');
const ELF = def('Llanowar Elves', 'Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], '{G}');
const CALL = def('Call of the Pack', 'Sorcery', 'Search your library for a Wolf card, reveal it, put it into your hand, then shuffle.', null, '{G}');

async function game(withMaskwood: boolean) {
  const cards = [VOJA, MASKWOOD, BEAR, ELF, CALL];
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
  const records = ((await res.json()) as { data: CouncilRecords }).data;
  const catalog = buildCatalog([{ seat: 0, defs: cards }], records);
  const deck: TableDeck = { deckId: 'd', name: 'Voja', commanders: [VOJA], library: [MASKWOOD, BEAR, ELF, CALL].map((c) => ({ def: c, quantity: c === CALL ? 1 : 15 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  // Turn 1 draws a card (504.1); these tests count from a hand of seven, so it goes back on top.
  act(() => { const hand = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
  const s = g().state;
  const take = (name: string) => [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === name)!;
  const voja = s.players[0].zones.command[0];
  const on = [voja, take('Grizzly Bears'), take('Llanowar Elves'), ...(withMaskwood ? [take('Maskwood Nexus')] : [])];
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: on, to: 'battlefield' }); });
  // Next turn, so nothing is summoning sick; then on to combat.
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  return { g, r, voja, bear: on[1], elf: on[2], deck, catalog, records };
}

/** Attack with Voja alone (the phone's attack question), resolve its trigger. */
function attack(t: Awaited<ReturnType<typeof game>>) {
  for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[]; text: string };
  expect(q.text).toMatch(/attack/i);
  const hand = t.g().state.players[0].zones.hand.length;
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [t.voja] }); });
  for (let i = 0; i < 6 && (snapshotOf(t.g().state)?.stack.items.length ?? 0) > 0; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  return { drew: t.g().state.players[0].zones.hand.length - hand, counters: [t.voja, t.bear, t.elf].map((i) => t.g().state.cards[i].counters['+1/+1'] ?? 0) };
}

it('without Maskwood: two Elves (Voja, Llanowar) and one Wolf (Voja): 2 counters each, 1 card (what Gabo saw)', async () => {
  const t = await game(false);
  expect(t.catalog.behaviourOf(VOJA.id)?.source).toBe('council');
  expect(attack(t)).toEqual({ drew: 1, counters: [2, 2, 2] });
});

it('with Maskwood Nexus: all three are Elves and Wolves: 3 counters each, 3 cards; the board shows it', async () => {
  const t = await game(true);
  expect(t.catalog.behaviourOf(MASKWOOD.id)?.source).toBe('council');
  expect(attack(t)).toEqual({ drew: 3, counters: [3, 3, 3] });
  // The Bear 2/2 + 3 = 5/5, the Elf 1/1 + 3 = 4/4, Voja 5/5 + 3 = 8/8.
  render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  expect(screen.getByLabelText('5/5')).toBeTruthy();
  expect(screen.getByLabelText('4/4')).toBeTruthy();
  expect(screen.getByLabelText('8/8')).toBeTruthy();
});

it("Maskwood's second sentence: a Wolf card search in the library finds Grizzly Bears and Llanowar Elves", async () => {
  const t = await game(true);
  const s = t.g().state;
  const call = s.players[0].zones.library.find((i) => s.defs[s.cards[i].defId].name === 'Call of the Pack') ?? s.players[0].zones.hand.find((i) => s.defs[s.cards[i].defId].name === 'Call of the Pack')!;
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [call], to: 'hand' }); });
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: call }); });
  if (t.r().payAsk) act(() => { t.r().pay(t.r().payAsk!, { self: true }); });
  for (let i = 0; i < 4 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[]; unsure?: string[] };
  expect(q.kind).toBe('search');
  const names = new Set([...q.among].map((i) => t.g().state.defs[t.g().state.cards[i].defId].name));
  expect(names).toEqual(new Set(['Grizzly Bears', 'Llanowar Elves']));
});

it("tribal anthems see it: Beorn's 'Other Bears you control get +2/+2' pumps the Elf with Maskwood out", async () => {
  const BEORN = def('Beorn the Fierce', 'Legendary Creature — Bear Shapeshifter Warrior',
    "Trample\nOther Bears you control get +2/+2.\nAt the beginning of combat on your turn, put a trample counter on up to one target creature you control. It becomes a Bear in addition to its other types. Then if you control three or more Bears, draw two cards.", ['6', '6'], '{3}{G}{G}');
  const cards = [BEORN, MASKWOOD, ELF];
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
  const catalog = buildCatalog([{ seat: 0, defs: cards }], ((await res.json()) as { data: CouncilRecords }).data);
  const deck: TableDeck = { deckId: 'd', name: 'Beorn', commanders: [BEORN], library: [{ def: MASKWOOD, quantity: 10 }, { def: ELF, quantity: 20 }] };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  act(() => { h.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  // Turn 1 draws a card (504.1); these tests count from a hand of seven, so it goes back on top.
  act(() => { const hand = h.result.current.game.state.players[0].zones.hand; h.result.current.game.dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
  const s = h.result.current.game.state;
  const take = (name: string) => [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === name)!;
  act(() => { h.result.current.game.dispatch({ type: 'move', seat: 0, iids: [s.players[0].zones.command[0], take('Llanowar Elves'), take('Maskwood Nexus')], to: 'battlefield' }); });
  render(<TableBoard game={h.result.current.game} deck={deck} onExit={() => {}} searchTokens={async () => []} rules={h.result.current.rules} />);
  expect(screen.getByLabelText('3/3')).toBeTruthy(); // Llanowar Elves 1/1 + 2/+2: a Bear now
  expect(screen.getByLabelText('6/6')).toBeTruthy(); // Beorn: "other" Bears
});
