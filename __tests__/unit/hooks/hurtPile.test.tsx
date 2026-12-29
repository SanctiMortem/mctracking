/**
 * A pile of identical tokens shows its first one's numbers for all of it. One that is hurt, or that an effect changed alone,
 * leaves the pile on every board, and among attackers; the same thing on all of them keeps them together. The engine's own
 * "how many attack each" goes on counting them as alike: the phone lists them so that the hurt one goes where it was sent.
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
import { snapshotOf, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import { rngOf } from '@/rules/ai/types';
import { arrangeField } from '@/components/table/fieldLayout';
import { layoutTable } from '@/components/table/tableLayout';
import { declared, followUp, readCombat } from '@/components/table/combatPick';
import { tokenGroups, twinsAmong } from '@/game/tokenGroups';
import { defOf, JudgeTable, type Spec } from '../rules/judgeSimTable';


const ME = 1;
const NAMES = Array.from({ length: 6 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const SOLDIER = { ...defOf('Soldier', ['Token Creature — Soldier', null, ['1', '3'], 'Haste']), id: 'token:soldier', oracleId: null, isToken: true };
const none = async () => [], undo = () => {}, dispatch = () => true, DECK = { name: 'D', commanders: [] };

function phone(at: number) {
  const t = new JudgeTable(CARDS, [0, 1, 2].map(() => ({ battlefield: [...NAMES, 'Forest', 'Forest'], hand: ['Forest'] })));
  t.manual(at, [{ type: 'token_create', seat: at, count: 8, def: SOLDIER } as unknown as TableEvent]);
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

const soldiers = (t: JudgeTable, seat: number) => t.t.players[seat].zones.battlefield.filter((x) => t.t.cards[x].isToken);
/** Said on the engine's own table, as a spell would have: the phone hears it with the next message. */
const mark = (t: JudgeTable, o: object) => { const s = t.snap; (t.engine as unknown as { state: TableState }).state = { ...t.t, rules: { ...s, overlay: { ...s.overlay, ...o } } as unknown as TableState['rules'] }; };
const pump = (iid: string, seq: number) => ({ iid, power: 2, toughness: 2, until: 'end_of_turn', seq });

it('piles on a board: hurt apart, changed alone apart, the same on all of them together', () => {
  const t = phone(0).t, all = soldiers(t, 0), piles = () => [...tokenGroups(t.t, 0).values()].map((g) => g.length);
  expect(piles()).toEqual([8]);
  mark(t, { damage: { [all[0]]: 1 } });
  expect(piles()).toEqual([7]);
  mark(t, { damage: { [all[0]]: 1, [all[1]]: 1 } });
  expect(piles()).toEqual([2, 6]);
  mark(t, { damage: {}, pumps: [pump(all[3], 9)] });
  expect(piles()).toEqual([7]);
  mark(t, { damage: {}, pumps: all.map((x, k) => pump(x, 10 + k)) });
  expect(piles()).toEqual([8]);
  // The engine's own questions are not about what a card looks like.
  mark(t, { damage: { [all[0]]: 1 }, pumps: [] });
  expect([...twinsAmong(t.t, all).values()].map((g) => g.length)).toEqual([8]);
  expect([...twinsAmong(t.t, all, true).values()].map((g) => g.length)).toEqual([1, 7]);
});

it.each([[2, 1], [3, 2]])('of %s tokens %s hurt, each its own way: the board lays none of them over another', (n, hurt) => {
  const t = new JudgeTable(CARDS, [{}, {}]);
  t.manual(0, [{ type: 'token_create', seat: 0, count: n, def: SOLDIER } as unknown as TableEvent]);
  const all = soldiers(t, 0), mat = layoutTable([0, 1], 0).mats.find((m) => m.seat === 0)!;
  mark(t, { damage: Object.fromEntries(all.slice(0, hurt).map((x, k) => [x, k + 1])) });
  const spots = arrangeField(t.t, mat).spots;
  expect(all.map((x) => spots.get(x)?.piled ?? false)).toEqual(all.map(() => false));
  expect(new Set(all.map((x) => spots.get(x)!.x)).size).toBe(n);
});

it.each([['your board', ME], ["another's board", 0]])('BUDGET, one of a pile of eight is hurt, on %s: only cards of that pile are drawn', async (_w, at) => {
  const p = phone(at);
  await p.settle();
  const beast = p.t.field(2, 'Beast 5');
  const alone = p.step(2, { type: 'tap', seat: 2, iids: [beast], tapped: true } as TableEvent) as unknown as number;
  mark(p.t, { damage: { [soldiers(p.t, at)[0]]: 1 } });
  const hurt = p.step(2, { type: 'tap', seat: 2, iids: [beast], tapped: false } as TableEvent) as unknown as number;
  expect(hurt - alone).toBeLessThanOrEqual(2);
});

it.each([['the hurt one first', true], ['the hurt one last', false]])('attacking: the hurt one at Cara, two at Ana, picked with %s: each goes where it was sent', (_w, first) => {
  const t = new JudgeTable(CARDS, [{}, {}, {}]);
  t.manual(0, [{ type: 'token_create', seat: 0, count: 3, def: SOLDIER } as unknown as TableEvent]);
  const [hurt, a, b] = soldiers(t, 0);
  mark(t, { damage: { [hurt]: 1 } });
  t.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
  for (let i = 0; i < 12 && t.question?.kind !== 'choose_objects'; i++) t.act(t.snap.stack.priority!, { kind: 'pass', seat: t.snap.stack.priority! });
  const ask = readCombat(t.view(0) as TableState, t.snap, t.catalog.behaviourOf)!;
  t.act(1, { kind: 'hold', seat: 1, on: true, mode: 'all' } as RulesAction);
  const at = (seat: number) => [ask.targets.find((x) => x.defender === seat)!.key];
  const list: [string, string[]][] = first ? [[hurt, at(2)], [a, at(1)], [b, at(1)]] : [[a, at(1)], [b, at(1)], [hurt, at(2)]];
  const plan = { kind: ask.kind, pairs: new Map(list), targets: ask.targets, options: ask.options, room: ask.room, used: new Set<string>() };
  t.act(0, { kind: 'answer', seat: 0, answer: declared(t.t, plan.pairs, ask) } as RulesAction);
  for (let i = 0; i < 5 && t.question; i++) { const r = followUp(t.t, plan, t.question)!; r.uses.forEach((x) => plan.used.add(x)); t.act(0, { kind: 'answer', seat: 0, answer: r.answer } as RulesAction); }
  expect(Object.fromEntries(t.snap.overlay.combat!.attackers.map((x) => [x.iid, x.defender]))).toEqual({ [hurt]: 2, [a]: 1, [b]: 1 });
});
