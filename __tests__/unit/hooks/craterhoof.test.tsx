/**
 * Craterhoof Behemoth, the way the phone runs it (records by name from the real /api/table/records
 * handler, or the card read from its text when there is no record; useGoldfish + useRulesEngine; the
 * board): "creatures you control gain trample and get +X/+X until end of turn, where X is the number
 * of creatures you control". X is counted once as the trigger resolves (608.2h) and stays for the turn;
 * a creature arriving later gets nothing (611.2c). The P/T badge and the breakdown show it. And the
 * other "+X/+X where X is …" cards read the same way.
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
import { ptOf } from '@/components/table/pt';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { readEffects } from '@/rules/behaviour/read';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';

const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const HOOF = def('Craterhoof Behemoth', 'Creature — Beast', 'Haste\nWhen this creature enters, creatures you control gain trample and get +X/+X until end of turn, where X is the number of creatures you control.', ['5', '5'], '{5}{G}{G}{G}');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');

async function hoof(withRecords: boolean) {
  const cards = [HOOF, BEAR];
  let records: CouncilRecords = {};
  if (withRecords) {
    const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
    records = ((await res.json()) as { data: CouncilRecords }).data;
  }
  const catalog = buildCatalog([{ seat: 0, defs: cards }], records);
  expect(catalog.behaviourOf(HOOF.id)?.source).toBe(withRecords ? 'council' : 'reader');
  const deck: TableDeck = { deckId: 'd', name: 'Hoof', commanders: [], library: [{ def: HOOF, quantity: 5 }, { def: BEAR, quantity: 30 }] };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const s = g().state;
  const bears = [...s.players[0].zones.library, ...s.players[0].zones.hand].filter((i) => s.defs[s.cards[i].defId].name === 'Grizzly Bears');
  const crater = [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === 'Craterhoof Behemoth')!;
  // Five Bears out; Craterhoof cast (paid by hand) and its trigger resolved: six creatures, X = 6.
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: bears.slice(0, 5), to: 'battlefield' }); });
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: [crater], to: 'hand' }); });
  act(() => { r().castOrActivate({ kind: 'cast', iid: crater }); });
  if (r().payAsk) act(() => { r().pay(r().payAsk!, { self: true }); });
  for (let i = 0; i < 6 && (r().snap.stack.items.length || r().snap.pending); i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  return { g, r, deck, catalog, bears, crater };
}

for (const withRecords of [true, false]) {
  it(`${withRecords ? 'council record' : 'read from its text'}: six creatures get +6/+6 and trample until end of turn; X stays 6 when a seventh arrives`, async () => {
    const t = await hoof(withRecords);
    const engine = { overlay: t.r().snap.overlay, behaviourOf: t.catalog.behaviourOf };
    expect(ptOf(t.g().state, t.bears[0], engine)?.lines).toEqual(['printed 2/2', '+6/+6 from Craterhoof Behemoth · until end of turn', '= 8/8']);
    expect(ptOf(t.g().state, t.crater, engine)?.lines).toEqual(['printed 5/5', '+6/+6 from Craterhoof Behemoth · until end of turn', '= 11/11']);
    // A seventh creature now: the others keep +6/+6 (counted once, 608.2h); the new one gets nothing (611.2c).
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [t.bears[5]], to: 'battlefield' }); });
    const later = { overlay: t.r().snap.overlay, behaviourOf: t.catalog.behaviourOf };
    expect(ptOf(t.g().state, t.bears[0], later)?.power).toBe(8);
    expect(ptOf(t.g().state, t.bears[5], later)?.power).toBe(2);
    // On the board: five Bears at 8/8, Craterhoof 11/11, the late Bear 2/2; all six with trample.
    render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
    expect(screen.getAllByLabelText('8/8')).toHaveLength(5);
    expect(screen.getByLabelText('11/11')).toBeTruthy();
    expect(screen.getAllByLabelText(/^Grizzly Bears: .*Trample/)).toHaveLength(5);
  });
}

it('the other "+X/+X where X is …" pumps read the same way (Overrun-style, Triumph of the Hordes, greatest power, a count of Elves)', () => {
  const pump = (text: string) => readEffects(text).effects.find((e) => e.kind === 'pump') as { power: unknown; toughness: unknown; what: unknown } | undefined;
  const grants = (text: string) => readEffects(text).effects.flatMap((e) => (e.kind === 'grant' ? e.keywords : []));
  expect(pump('Creatures you control get +3/+3 and gain trample until end of turn.')?.power).toBe(3); // Overrun
  expect(pump('Until end of turn, creatures you control get +1/+1 and gain trample and infect.')?.power).toBe(1); // Triumph of the Hordes
  expect(grants('Until end of turn, creatures you control get +1/+1 and gain trample and infect.')).toEqual(['trample', 'infect']);
  const greatest = { aggregate: 'greatest', stat: 'power', among: { quantifier: 'each', controller: 'you', types: ['creature'] } };
  expect(pump('Until end of turn, creatures you control gain trample and get +X/+X, where X is the greatest power among creatures you control.')?.power).toEqual(greatest); // Overwhelming Stampede
  expect(pump('Creatures you control get +X/+X until end of turn, where X is the greatest power among creatures you control.')?.toughness).toEqual(greatest); // Tyvar, the Pummeler
  expect(pump('Target creature gets +X/+X until end of turn, where X is the number of Elves you control.')?.power).toEqual({ countOf: { quantifier: 'each', controller: 'you', subtypes: ['Elf'] } });
  expect(readEffects('creatures you control gain flying and get +X/+X until end of turn, where X is the number of creatures you control.').effects.map((e) => e.kind)).toEqual(['pump', 'grant']); // Moonshaker Cavalry
});
