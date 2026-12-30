/**
 * Gabo's report of 2026-12-29: "some lands you have to pay to activate them, like Shadowblood Ridge" could not be used when
 * paying. The pay sheet now offers every mana ability with a cost of its own (605.3a, 601.2g): it is used first, its mana
 * floats, and the sheet comes back. The real board and hook, with sheets as an iPhone presents them (iosModal.tsx).
 */
jest.mock('react-native/Libraries/Modal/Modal', () => require('./iosModal'));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children, DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine, type RulesControls } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { rulesStep, type RulesAction } from '@/rules/engine/live';

import { dropped, freshScreen } from './iosModal';

const card = (name: string, typeLine: string, oracleText: string, manaCost = '', manaValue = 0, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const ALL = [
  card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)'),
  card('Lab Ridge', 'Land', '{1}, {T}: Add {B}{R}.'),
  card('Lab Grove', 'Land', '{T}: Add {C}.\n{G/U}, {T}: Add {G}{G}, {G}{U}, or {U}{U}.'),
  card('Lab Confluence', 'Land', '{T}, Pay 1 life: Add one mana of any color.'),
  card('Lab Raider', 'Creature — Orc', '', '{B}{R}', 2, ['2', '2']),
  card('Lab Shaman', 'Creature — Orc', '', '{2}{B}{R}', 4, ['4', '4']),
  card('Lab Hydra', 'Creature — Hydra', '', '{X}{B}{R}', 2, ['1', '1']),
  card('Lab Drake', 'Creature — Drake', '', '{U}{U}', 2, ['2', '2']),
];
const DECK: TableDeck = { deckId: 'd', name: 'D', commanders: [], library: ALL.map((def) => ({ def, quantity: 9 })) };
const catalog = buildCatalog([{ seat: 0, defs: ALL }], {});
const none = async () => [], exit = () => {};

function phone(field: string[], hand: string, /** A table game: the server runs the engine, and what it did comes later. */ late?: (() => void)[]) {
  let game!: BoardGame, rules!: RulesControls;
  const now = { current: null as unknown as ReturnType<typeof useGoldfish> };
  function Phone() {
    const g = useGoldfish(DECK, 'You');
    const e = useRulesEngine(late ? { ...g, rules: (a: RulesAction) => { late.push(() => { const r = rulesStep(now.current.state, a, catalog.behaviourOf); now.current.dispatch(r.events); }); return true; } } as never : g, catalog);
    now.current = g;
    game = e.game; rules = e.rules!;
    return <TableBoard game={e.game} deck={DECK} onExit={exit} searchTokens={none} rules={e.rules} />;
  }
  render(<Phone />);
  const wait = (ms = 1000) => act(() => { jest.advanceTimersByTime(ms); });
  act(() => { (late ? now.current : game).dispatch({ type: 'keep', seat: 0 }); });
  if (late) act(() => { now.current.dispatch(rulesStep(game.state, { kind: 'start' }, catalog.behaviourOf).events); });
  const taken = new Set<string>();
  const put = (names: string[], to: 'battlefield' | 'hand') => {
    const iids = names.map((n) => { const i = game.state.players[0].zones.library.find((x) => game.state.cards[x].defId === n && !taken.has(x))!; taken.add(i); return i; });
    act(() => { (late ? now.current : game).dispatch({ type: 'move', seat: 0, iids, to }); });
    return iids;
  };
  const onField = put(field, 'battlefield'), [spell] = put([hand], 'hand');
  wait();
  // (Words with a mana symbol in them are drawn in parts, with the whole line as their label.)
  const press = (label: string | RegExp) => { fireEvent.press(screen.queryByText(label) ?? screen.getByLabelText(label)); wait(); };
  return {
    onField, spell, wait, press, r: () => rules, pool: () => rules.snap.pool?.['0'] ?? {}, life: () => game.state.players[0].life,
    cast: () => { act(() => { rules.cardActions(spell).find((a) => /^Cast/.test(a.label))!.onPress(); }); wait(); },
    stack: () => rules.snap.stack.items.map((i) => i.source.name), tapped: () => onField.filter((x) => game.state.cards[x].tapped).length,
  };
}
beforeEach(() => { jest.useFakeTimers(); freshScreen(); jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { expect(dropped.n).toBe(0); jest.useRealTimers(); jest.restoreAllMocks(); });

it('the land is the only way to its colours: offered with its {1}, paid with another land, both mana pay the spell', () => {
  const p = phone(['Forest', 'Lab Ridge'], 'Lab Raider');
  p.cast();
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', suggested: null });
  expect(screen.getByText(/make mana first below/)).toBeTruthy();
    p.press('Lab Ridge: pay {1} first');
  expect(p.r().payAsk).toMatchObject({ kind: 'activate', iid: p.onField[1], total: 1 });
  p.press(/^Tap 1 and /);
  // Back on the spell's sheet by itself, with the two mana floating.
  expect(p.pool()).toEqual({ B: 1, R: 1 });
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', iid: p.spell });
  p.press('Use the floating mana and cast');
  expect([p.stack(), p.pool(), p.tapped(), p.r().payAsk]).toEqual([['Lab Raider'], {}, 2, null]);
});

it('the rest is paid with other lands, and what was chosen on the sheet (X) is kept', () => {
  const p = phone(['Forest', 'Forest', 'Forest', 'Lab Ridge'], 'Lab Hydra');
  p.cast();
  act(() => { p.r().setPayX(2); });
  p.press('Lab Ridge: pay {1} first');
  p.press(/^Tap 1 and /);
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', x: 2, total: 4 });
  expect(p.r().payAsk!.suggested).toHaveLength(2);
  p.press('Tap 2 and cast');
  expect([p.stack(), p.pool(), p.tapped()]).toEqual([['Lab Hydra'], {}, 4]);
});

it('mana floating already pays the {1}: no sheet for it, straight back', () => {
  const p = phone(['Forest', 'Forest', 'Forest', 'Lab Ridge'], 'Lab Shaman');
  act(() => { p.r().floatMana(p.r().floatSources(p.onField[0])[0]); });
  p.wait();
  p.cast();
  p.press('Lab Ridge: pay {1} first');
  expect(p.pool()).toEqual({ B: 1, R: 1 });
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', total: 4 });
  p.press('Tap 2 and cast');
  expect([p.stack(), p.pool()]).toEqual([['Lab Shaman'], {}]);
});

it('closed without paying the {1}: back on the sheet, nothing tapped; closed again, it is gone', () => {
  const p = phone(['Forest', 'Lab Ridge'], 'Lab Raider');
  p.cast();
  p.press('Lab Ridge: pay {1} first');
  act(() => { p.r().closePay(); }); p.wait();
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', iid: p.spell });
  expect(p.tapped()).toBe(0);
  act(() => { p.r().closePay(); }); p.wait();
  expect(p.r().payAsk).toBeNull();
});

it('with nothing to pay its {1}, it is there and says so', () => {
  const p = phone(['Lab Ridge'], 'Lab Raider');
  p.cast();
  expect(screen.getByLabelText(/nothing else you have can pay its \{1\}/)).toBeTruthy();
  p.press('Lab Ridge: pay {1} first');
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', iid: p.spell });
});

it('a filter land that leaves a choice: which mana is asked, then the sheet comes back', () => {
  const p = phone(['Forest', 'Lab Grove'], 'Lab Drake');
  p.cast();
  p.press('Lab Grove: pay {G/U} first');
  p.press(/^Tap 1 and /);
  const q = p.r().snap.private['0']!.question as { options: string[] };
  act(() => { p.r().act({ kind: 'answer', seat: 0, answer: q.options.indexOf('{U}{U}') } as never); });
  p.wait();
  expect(p.pool()).toEqual({ U: 2 });
  p.press('Use the floating mana and cast');
  expect(p.stack()).toEqual(['Lab Drake']);
});

it('one that costs life: used first the same way, its colour asked', () => {
  const p = phone(['Lab Confluence', 'Lab Confluence'], 'Lab Raider');
  p.cast();
  for (const sym of ['{B}', '{R}']) {
    p.press(/^Lab Confluence: use it first/);
    const q = p.r().snap.private['0']!.question as { options: string[] };
    act(() => { p.r().act({ kind: 'answer', seat: 0, answer: q.options.indexOf(sym) } as never); });
    p.wait();
  }
  p.press('Use the floating mana and cast');
  expect([p.stack(), p.life()]).toEqual([['Lab Raider'], 38]);
});

it('at a table the server answers later: the sheet that is back takes in what was tapped once it does', () => {
  const late: (() => void)[] = [], serve = () => { act(() => { late.splice(0).forEach((f) => f()); }); };
  const p = phone(['Forest', 'Lab Ridge'], 'Lab Raider', late);
  p.cast();
  p.press('Lab Ridge: pay {1} first');
  p.press(/^Tap 1 and /);
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', suggested: null });
  serve(); p.wait();
  expect(p.pool()).toEqual({ B: 1, R: 1 });
  expect(p.r().payAsk).toMatchObject({ kind: 'cast', suggested: [] });
  p.press('Use the floating mana and cast');
  serve(); p.wait();
  expect(p.stack()).toEqual(['Lab Raider']);
});
