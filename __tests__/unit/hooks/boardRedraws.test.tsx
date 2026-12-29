/**
 * What a phone draws again when one card changes at a busy three-player table: that card, not all of them. The second
 * seat's phone, fed as over the line (each seat's own names for cards, every message through JSON), the engine on.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({ DragProvider: ({ children }: { children: unknown }) => children, DraggableCard: ({ children }: { children: unknown }) => children, useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }) }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
const mockDrawn = { cards: 0 };
// (Every card asks this once each time it is drawn.)
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableEvent, TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { rngOf } from '@/rules/ai/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const ME = 1;
const NAMES = Array.from({ length: 14 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries(NAMES.map((n, k): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], k % 3 ? '' : 'Trample']]));
const none = async () => [];

function phone() {
  const t = new JudgeTable(CARDS, [0, 1, 2].map(() => ({ battlefield: [...NAMES, 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: ['Forest', 'Island'] })));
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const s of [0, 2]) gate.welcome(s);
  let view = JSON.parse(JSON.stringify((gate.welcome(ME) as Extract<ServerMessage, { t: 'welcome' }>).view)) as TableState;
  function Phone() {
    const s = swapSeats(view, ME, 0), snap = snapshotOf(s);
    const state = snap ? { ...s, rules: swapSnapshotSeats(snap, ME, 0) as unknown as TableState['rules'] } : s;
    const game: BoardGame = { state, log: [], canUndo: false, undo, dispatch };
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={undo} searchTokens={none} rules={rules} />;
  }
  const s = render(<Phone />);
  return {
    t,
    async settle() { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } }); },
    /** One step of `seat`, in the table's ids, as this phone hears of it. */
    step(seat: number, ...events: TableEvent[]) { return this.send(seat, { kind: 'manual', seat, events }); },
    send(seat: number, does: object) {
      const names = gate.book[String(seat)];
      const action = JSON.parse(JSON.stringify({ kind: 'rules', action: does }).replace(/"(c\d+)"/g, (_m, id: string) => `"${names[id]?.name ?? id}"`));
      const { messages } = gate.handle(seat, action);
      const m = messages.get(ME);
      if (m?.t !== 'update') throw new Error(JSON.stringify(messages.get(seat)));
      mockDrawn.cards = 0;
      act(() => { view = applyPatch(view, JSON.parse(JSON.stringify(m.patch))); s.rerender(<Phone />); });
      return mockDrawn.cards;
    },
  };
}
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

it('a change draws the cards it changed: before, all forty of them every time', async () => {
  const p = phone();
  await p.settle();
  const field = (seat: number) => p.t.t.players[seat].zones.battlefield;
  const tap = (seat: number, k: number) => p.step(seat, { type: 'tap', seat, iids: [field(seat)[k]], tapped: true });
  expect(tap(0, 0)).toBe(1);
  expect(tap(ME, 2)).toBe(1);
  // A life total: no card.
  expect(p.step(0, { type: 'life', seat: 0, delta: -1 } as TableEvent)).toBe(0);
  // A land played: itself, and the pile it joins.
  expect(p.step(0, { type: 'move', seat: 0, iids: [p.t.t.players[0].zones.hand[0]], to: 'battlefield' })).toBeLessThanOrEqual(3);
  expect(p.step(ME, { type: 'move', seat: ME, iids: [field(ME)[0]], to: 'hand' })).toBeLessThanOrEqual(2);
  // A permanent taken, and given back: itself, once each way, whichever board it is drawn on; the rest of both boards stays.
  const taken = field(0)[5], took = p.send(ME, { kind: 'by_hand', seat: ME, events: [], edit: { what: 'control', iid: taken, to: ME, until: 'permanent' } });
  expect(field(1)).toContain(taken);
  const back = p.send(ME, { kind: 'by_hand', seat: ME, events: [], edit: { what: 'control', iid: taken, to: 0, until: 'permanent' } });
  expect(field(0)).toContain(taken);
  expect([took, back]).toEqual([1, 1]);
});
