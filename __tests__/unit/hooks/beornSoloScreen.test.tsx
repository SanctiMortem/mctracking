/**
 * Beorn the Fierce, end to end the way the solo screen runs it (app/table/[deckId].tsx):
 *  - the deck's card defs as the app builds them, here WITHOUT oracle ids (older card rows);
 *  - the records from the real POST /api/table/records handler (oracle ids + names), so the
 *    catalog gets Beorn's council record by name;
 *  - useGoldfish + useRulesEngine (the screen's hooks), the engine started on Keep;
 *  - the real board (TableBoard) rendering the P/T badges and the Bear chip.
 * Beorn's trigger asks for its target; the target becomes a Bear; "other Bears you control get
 * +2/+2" shows on the natural Bear and the new one; three Bears draw two.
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

// As the app's deck builds them (services/tableDeck.ts), oracle id missing; Scryfall's printed text.
const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const BEORN = def('Beorn the Fierce', 'Legendary Creature — Bear Shapeshifter Warrior',
  "Trample\nOther Bears you control get +2/+2.\nAt the beginning of combat on your turn, put a trample counter on up to one target creature you control. It becomes a Bear in addition to its other types. Then if you control three or more Bears, draw two cards.", ['6', '6'], '{3}{G}{G}');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');
const ELF = def('Llanowar Elves', 'Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], '{G}');
const deck: TableDeck = { deckId: 'd', name: 'Beorn', commanders: [BEORN], library: [{ def: BEAR, quantity: 20 }, { def: ELF, quantity: 20 }] };

async function recordsFor(defs: CardDef[]): Promise<CouncilRecords> {
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(defs), names: namesWithoutOracleId(defs) }) }));
  return ((await res.json()) as { data: CouncilRecords }).data;
}

it('solo: Beorn asks for its target; the Elf becomes a Bear; both Bears get +2/+2 on the board; two cards drawn', async () => {
  const defs = [BEORN, BEAR, ELF];
  const records = await recordsFor(defs);
  expect(Object.values(records).map((r) => r.name)).toContain('Beorn the Fierce'); // found by name
  const catalog = buildCatalog([{ seat: 0, defs }], records);
  expect(catalog.behaviourOf('Beorn the Fierce')?.source).toBe('council');

  const { result } = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => result.current.game;
  const r = () => result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  expect(r()).toBeTruthy(); // the engine started
  // Beorn from the command zone, one Bears and one Elves from the library, onto the battlefield (by hand).
  const s = g().state;
  const find = (name: string) => s.players[0].zones.library.find((i) => s.defs[s.cards[i].defId].name === name) ?? s.players[0].zones.hand.find((i) => s.defs[s.cards[i].defId].name === name)!;
  const [beorn, bear, elf] = [s.players[0].zones.command[0], find('Grizzly Bears'), find('Llanowar Elves')];
  act(() => { g().dispatch([{ type: 'move', seat: 0, iids: [beorn], to: 'battlefield' }, { type: 'move', seat: 0, iids: [bear], to: 'battlefield' }, { type: 'move', seat: 0, iids: [elf], to: 'battlefield' }]); });
  // On to the beginning of combat: Beorn's trigger asks for its target.
  for (let i = 0; i < 6 && !r().snap.pending; i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  const q = r().snap.private['0']?.question as { kind: string; among: string[] } | undefined;
  expect(q?.kind).toBe('choose_objects');
  expect(q?.among).toContain(elf);
  const hand = g().state.players[0].zones.hand.length;
  act(() => { r().act({ kind: 'answer', seat: 0, answer: [elf] }); });
  for (let i = 0; i < 4 && (snapshotOf(g().state)?.stack.items.length ?? 0) > 0; i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  expect(g().state.players[0].zones.hand.length - hand).toBe(2);

  // The real board: P/T badges (the Bear 2/2 → 4/4, the Elf 1/1 → 3/3, Beorn 6/6) and the Bear chip.
  render(<TableBoard game={g()} deck={deck} onExit={() => {}} searchTokens={async () => []} rules={r()} />);
  expect(screen.getByLabelText('4/4')).toBeTruthy();
  expect(screen.getByLabelText('3/3')).toBeTruthy();
  expect(screen.getByLabelText('6/6')).toBeTruthy();
  expect(screen.getByLabelText('Llanowar Elves is also: Bear')).toBeTruthy();
});

it("table games: the server's catalog (bundled records.json) finds Beorn's record by name when the def has no oracle id", () => {
  const RECORDS = require('@/rules/data/records.json') as CouncilRecords;
  const catalog = buildCatalog([{ seat: 0, defs: [BEORN] }], RECORDS);
  const b = catalog.behaviourOf('Beorn the Fierce');
  expect(b?.source).toBe('council');
  expect(JSON.stringify(b?.faces[0].abilities)).toMatch(/pump_all.*Bear/);
});
