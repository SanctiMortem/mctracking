/**
 * Modal spells (700.2a, 601.2c): a mode whose required target has no legal choice can't be chosen.
 * Collective Resistance through the phone's path (records by name, read from its text; useGoldfish +
 * useRulesEngine; the question sheet): with only a creature out, the artifact and enchantment modes
 * are greyed with why, choosing one is refused, the creature mode works; with nothing to target, it
 * can't be cast at all. The judge sim's seed 3 recast it 9,950 times when every mode was refused.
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

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import { QuestionPrompt } from '@/components/table/RulesPanel';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { SHEET_SETTLE_MS, useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';

const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const RESIST = def('Collective Resistance', 'Instant', 'Escalate {G} (Pay this cost for each mode chosen beyond the first.)\nChoose one or more —\n• Destroy target artifact.\n• Destroy target enchantment.\n• Target creature gains hexproof and indestructible until end of turn.', null, '{1}{G}');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');

async function game(withBear: boolean) {
  const cards = [RESIST, BEAR];
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
  const catalog = buildCatalog([{ seat: 0, defs: cards }], ((await res.json()) as { data: CouncilRecords }).data);
  const deck: TableDeck = { deckId: 'd', name: 'x', commanders: [], library: [{ def: RESIST, quantity: 5 }, { def: BEAR, quantity: 30 }] };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const s = g().state;
  const find = (name: string) => [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === name)!;
  const resist = find('Collective Resistance');
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: [resist], to: 'hand' }); });
  if (withBear) act(() => { g().dispatch({ type: 'move', seat: 0, iids: [find('Grizzly Bears')], to: 'battlefield' }); });
  const cast = () => {
    act(() => { r().castOrActivate({ kind: 'cast', iid: resist }); });
    if (r().payAsk) act(() => { r().pay(r().payAsk!, { self: true }); });
  };
  /** The question waits for the pay sheet's fade-out (iOS drops a Modal presented while another one closes). */
  const settle = () => act(() => new Promise<void>((res) => setTimeout(res, SHEET_SETTLE_MS + 30)));
  return { g, r, resist, cast, settle };
}

it('only a creature out: the artifact and enchantment modes are greyed with why; choosing one is refused; the creature mode goes', async () => {
  const t = await game(true);
  t.cast();
  const q = t.r().snap.private['0']?.question as { kind: string; unavailable?: Record<string, string> };
  expect(q.kind).toBe('choose_modes');
  expect(q.unavailable).toEqual({ 0: 'no legal target', 1: 'no legal target' });
  await t.settle();
  expect(t.r().promptBlocked).toBe(false);
  render(<QuestionPrompt state={t.g().state} rules={t.r()} />);
  expect(screen.getAllByText("Can't choose: no legal target")).toHaveLength(2);
  // A greyed row doesn't respond to a tap.
  const button = (label: string) => { let n = screen.getByText(label).parent; while (n && n.props.accessibilityRole !== 'button') n = n.parent; return n!; };
  expect(button('Destroy target artifact.').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
  expect(button('Target creature gains hexproof and indestructible until end of turn.').props.accessibilityState?.disabled).toBeFalsy();
  fireEvent.press(screen.getByText('Destroy target artifact.'));
  expect(button('Destroy target artifact.').props.accessibilityState).toEqual(expect.objectContaining({ selected: false }));
  // Answered anyway (an old phone): refused with why, and the question stays.
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: ['0'] }); });
  expect(t.r().error).toMatch(/has no legal target, choose another mode \(700\.2a, 601\.2c\)/);
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: ['2'] }); });
  expect(t.r().error).toBeNull();
  expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Collective Resistance']);
});

it("nothing to target in any mode: it can't be cast (601.2c), and says why", async () => {
  const t = await game(false);
  t.cast();
  expect(t.r().snap.stack.items).toHaveLength(0);
  expect(t.r().snap.pending).toBeUndefined();
  expect(t.r().error).toMatch(/Collective Resistance: every mode needs a legal target and none has one \(700\.2a, 601\.2c\)/);
});
