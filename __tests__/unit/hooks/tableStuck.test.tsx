/**
 * The phone never locks up: the solo screen's hooks (useGoldfish + useRulesEngine) and the real
 * board. A spell whose resolution loops forever stops with "The rules engine got stuck on …:
 * continue by hand" on the board, with "Try again"; the engine proposes nothing while stuck; moves
 * and Next turn by hand still go through. And a crash while drawing the table shows a way out.
 */jest.mock('react-native-safe-area-context', () => ({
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
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {}, keepAbove: () => {}, jump: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useState } from 'react';

import { TableBoard } from '@/components/table/GoldfishTable';
import { TableErrorBoundary } from '@/components/table/TableErrorBoundary';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { buildCatalog, type TableCatalog } from '@/rules/engine/catalog';

const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const LOOP = def('Endless Loop', 'Sorcery', 'You gain 1 life.', null, '{0}');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');
const deck: TableDeck = { deckId: 'd', name: 'Loop', commanders: [], library: [{ def: LOOP, quantity: 20 }, { def: BEAR, quantity: 20 }] };

/** The catalog the screen builds, with the sorcery repeating a billion times. */
function loopingCatalog(): TableCatalog {
  const base = buildCatalog([{ seat: 0, defs: [LOOP, BEAR] }], {});
  const b = base.behaviourOf(LOOP.id)!;
  const spell = b.faces[0].abilities.find((a) => a.kind === 'spell') as Extract<CardBehaviour['faces'][number]['abilities'][number], { kind: 'spell' }>;
  const effects: Effect[] = [{ kind: 'repeat', times: 1_000_000_000, effects: spell.effects }];
  const looping: CardBehaviour = { ...b, faces: [{ ...b.faces[0], abilities: [{ ...spell, effects }] }] };
  return { ...base, behaviourOf: (id: string) => (id === LOOP.id ? looping : base.behaviourOf(id)) };
}

it('solo: a looping spell gets the engine stuck, not the phone; by hand goes on; Try again resumes', () => {
  const catalog = loopingCatalog();
  const { result } = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => result.current.game;
  const r = () => result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const s = g().state;
  const find = (name: string) => [...s.players[0].zones.hand, ...s.players[0].zones.library].find((i) => s.defs[s.cards[i].defId].name === name)!;
  const [loop, bear] = [find('Endless Loop'), find('Grizzly Bears')];
  act(() => { g().dispatch([{ type: 'move', seat: 0, iids: [loop, bear], to: 'hand' }]); });
  act(() => { r().castOrActivate({ kind: 'cast', iid: loop }); });
  expect(r().snap.stack.items).toHaveLength(1);
  act(() => { r().act({ kind: 'pass', seat: 0 }); });
  expect(r().stuck).toMatch(/^The rules engine got stuck on resolving .*: continue by hand$/);
  // The engine proposes nothing while stuck.
  expect(r().cardActions(bear)).toEqual([]);
  // The board says so, with Try again.
  render(<TableBoard game={g()} deck={deck} onExit={() => {}} searchTokens={async () => []} rules={r()} />);
  expect(screen.getByText(r().stuck!)).toBeTruthy();
  expect(screen.getByText('Turn on')).toBeTruthy();
  // By hand: the Bear onto the battlefield, and Next turn.
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: [bear], to: 'battlefield' }); });
  expect(g().state.players[0].zones.battlefield).toContain(bear);
  const turn = g().state.turn;
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  expect(g().state.turn).toBe(turn + 1);
  // Try again: the engine runs again.
  act(() => { r().resume(); });
  expect(r().stuck).toBeNull();
});

it('a crash while drawing the table shows a way out, and Back to the table draws it again', () => {
  let broken = true;
  function Board() {
    if (broken) throw new Error('boom');
    return <Text>the table</Text>;
  }
  const onExit = jest.fn();
  function Screen() {
    const [k, setK] = useState(0);
    return <TableErrorBoundary onExit={onExit} onReset={() => { broken = false; setK(k + 1); }}><Board key={k} /></TableErrorBoundary>;
  }
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  render(<Screen />);
  expect(screen.getByText('The table hit a problem')).toBeTruthy();
  expect(screen.getByText('boom')).toBeTruthy();
  fireEvent.press(screen.getByText('Leave the table'));
  expect(onExit).toHaveBeenCalled();
  fireEvent.press(screen.getByText('Back to the table'));
  expect(screen.getByText('the table')).toBeTruthy();
});

it('solo: when you lose (an empty library, life 0), the board says so with New game instead of looking frozen', () => {
  const catalog = loopingCatalog();
  const { result } = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => result.current.game;
  const r = () => result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  act(() => { g().dispatch({ type: 'player_lost', seat: 0, reason: 'empty_library' }); });
  // The engine has nothing left to do, and says why.
  act(() => { r().act({ kind: 'pass', seat: 0 }); });
  expect(r().error).toBe('The game is over');
  const turn = g().state.turn;
  render(<TableBoard game={g()} deck={deck} onExit={() => {}} searchTokens={async () => []} rules={r()} />);
  expect(screen.getByText(`You lost: you had to draw from an empty library (turn ${turn}).`)).toBeTruthy();
  expect(screen.getByText('New game')).toBeTruthy();
});

it('against the computer, the engine off in its turn: Next turn works, and the menu switches the engine on again', () => {
  const catalog = buildCatalog([{ seat: 0, defs: [BEAR] }, { seat: 1, defs: [BEAR] }], {});
  const bears = (id: string): TableDeck => ({ deckId: id, name: id, commanders: [], library: [{ def: BEAR, quantity: 40 }] });
  function Solo() {
    const { game, rules } = useRulesEngine(useGoldfish(bears('a'), 'You', undefined, { deck: bears('b'), name: 'Computer' }), catalog);
    seen = { game, rules };
    return <TableBoard game={game} deck={bears('a')} onExit={() => {}} searchTokens={async () => []} rules={rules} />;
  }
  let seen = {} as ReturnType<typeof useRulesEngine>;
  render(<Solo />);
  act(() => { seen.game.dispatch([{ type: 'keep', seat: 0 }, { type: 'keep', seat: 1 }]); });
  act(() => { seen.rules!.act({ kind: 'stop' }); });
  if (seen.game.state.activeSeat === 0) act(() => { seen.game.dispatch({ type: 'next_turn', seat: 1 }); });
  expect([seen.rules, seen.game.state.activeSeat]).toEqual([null, 1]);
  fireEvent.press(screen.getByLabelText(/^Next turn/));
  expect(seen.game.state.activeSeat).toBe(0);
  fireEvent.press(screen.getAllByLabelText('More')[0]);
  fireEvent.press(screen.getByText('Switch the rules engine on'));
  expect(seen.rules).not.toBeNull();
});
