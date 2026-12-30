/**
 * Gabo's report of 2026-12-29 on the phone's own path (useGoldfish + useRulesEngine + the pay sheet): the commander cast
 * from the command zone, a colour named for Path of Ancestry on the sheet, the Command Tower left to the game.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import RECORDS from '@/rules/data/records.json';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';

jest.setTimeout(60000);
const def = (name: string, typeLine: string, manaCost = '', manaValue = 0, pt?: [string, string], oracleText = ''): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const BOSS = def('Lab Warlord', 'Legendary Creature — Goblin Samurai', '{U}{B}{R}', 3, ['3', '4']);
const LANDS = [def('Path of Ancestry', 'Land'), def('Command Tower', 'Land'), def('Swamp', 'Basic Land — Swamp', '', 0, undefined, '({T}: Add {B}.)')];
const REAL = Object.fromEntries(Object.entries(RECORDS as unknown as Record<string, { name: string }>).filter(([, r]) => ['Path of Ancestry', 'Command Tower'].includes(r.name))) as never as CouncilRecords;

function phone() {
  const catalog = buildCatalog([{ seat: 0, defs: [BOSS, ...LANDS] }], REAL);
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [BOSS], library: LANDS.map((d) => ({ def: d, quantity: 12 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game, r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const z = g().state.players[0].zones, field = LANDS.map((d) => [...z.library, ...z.hand].find((x) => g().state.defs[g().state.cards[x].defId].name === d.name)!);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: field, to: 'battlefield' }); });
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: g().state.players[0].zones.hand, to: 'library', where: 'bottom' }); });
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  const boss = g().state.players[0].zones.command[0];
  return { g, r, boss, path: field[0], cast: () => act(() => { r().cardActions(boss).find((a) => /^Cast/.test(a.label))!.onPress(); }) };
}
const onStack = (t: ReturnType<typeof phone>) => t.r().snap.stack.items.map((i) => i.source.name);

it.each(['blue', 'red'])('Path of Ancestry named %s on the pay sheet: the commander is paid for and the scry triggers', (colour) => {
  const t = phone();
  t.cast();
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  // Its row, with the Tower's: one less, then again with a colour named.
  fireEvent.press(screen.getByLabelText('Use one less Command Tower'));
  fireEvent.press(screen.getByLabelText(/^Command Tower, Path of Ancestry: 1 of 2/));
  fireEvent.press(screen.getByLabelText(`Make ${colour}`));
  act(() => { fireEvent.press(screen.getByText('Tap 3 and cast')); });
  expect(t.g().state.cards[t.path].tapped).toBe(true);
  expect(onStack(t)).toEqual(['Lab Warlord', 'Path of Ancestry (mana spent)']);
  expect(t.r().snap.recent ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/doesn't cover/)]));
  expect([t.r().snap.pool?.['0'] ?? {}, t.r().snap.tied?.['0'] ?? []]).toEqual([{}, []]);
});

it('Path of Ancestry tapped first: its mana is on the sheet as paying, and pays', () => {
  const t = phone();
  const src = t.r().floatSources(t.path)[0];
  act(() => { t.r().floatMana(src, 'U'); });
  t.cast();
  expect(t.r().payAsk).toMatchObject({ total: 2, tied: [{ source: 'Path of Ancestry', pays: 'yes', used: 1 }] });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  act(() => { fireEvent.press(screen.getByText('Tap 2 and cast')); });
  expect(onStack(t)).toEqual(['Lab Warlord', 'Path of Ancestry (mana spent)']);
});
