/**
 * What a phone draws again during a combat at a busy three-player table (docs/design/combat steps 1 and 2): choosing a
 * blocker redraws the cards it changes, not the table; a combat of yours starting or ending draws what is in it, not your
 * other cards (they stop, then start, answering a drag), and a damage number only what it hit. The second seat's phone, fed as over the line, engine on.
 */
import { type Drawn, drawn, seen } from '../../helpers/renders';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap, draggable }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean }) => { mockTaps[iid] = onTap; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {}, glide: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
let heard: Drawn;
const mockDrawn = { cards: 0 };
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { BoardLock } from '@/components/table/padlock';
import { COMBAT_TIMES } from '@/components/table/combatTimes';
import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { rngOf } from '@/rules/ai/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

/** The test's own clock: a wait is exactly as long as it says however busy the machine is; and the drawing itself has time. */
jest.setTimeout(60_000);
beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

const ME = 1;
const NAMES = Array.from({ length: 14 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone() {
  const t = new JudgeTable(CARDS, [0, 1, 2].map(() => ({ battlefield: [...NAMES, 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: ['Forest', 'Island'] })));
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const s of [0, 2]) gate.welcome(s);
  let view = JSON.parse(JSON.stringify((gate.welcome(ME) as Extract<ServerMessage, { t: 'welcome' }>).view)) as TableState;
  let shown: TableState = view;
  function Phone() {
    const s = swapSeats(view, ME, 0), snap = snapshotOf(s);
    const state = snap ? { ...s, rules: swapSnapshotSeats(snap, ME, 0) as unknown as TableState['rules'] } : s;
    shown = state;
    const game: BoardGame = { state, log: [], canUndo: false, undo, dispatch };
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={undo} searchTokens={none} rules={rules} />;
  }
  const s = render(<Phone />);
  return {
    t,
    get shown() { return shown; },
    async settle() { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } }); },
    /** One action of `seat`, in the table's ids, as this phone hears of it: how many cards it drew again. */
    send(seat: number, action: RulesAction) {
      const names = gate.book[String(seat)];
      const said = JSON.parse(JSON.stringify({ kind: 'rules', action }).replace(/"(c\d+)"/g, (_m, id: string) => `"${names[id]?.name ?? id}"`));
      const { messages } = gate.handle(seat, said);
      const rej = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
      if (rej) throw new Error(rej.reason);
      const m = messages.get(ME);
      mockDrawn.cards = 0;
      if (m?.t === 'update') heard = drawn(() => act(() => { view = applyPatch(view, JSON.parse(JSON.stringify(m.patch))); s.rerender(<Phone />); }));
      return mockDrawn.cards;
    },
    /** A tap on a card of the phone's own view (its ids). */
    tap(iid: string) { mockDrawn.cards = 0; act(() => mockTaps[iid](iid)); return mockDrawn.cards; },
  };
}

it('a combat of yours: the start and the end draw your own cards once; a blocker picked draws what it changed', async () => {
  const p = phone();
  await p.settle();
  const field = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((id) => /Beast/.test(p.t.t.defs[p.t.t.cards[id].defId].name));
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const log: Record<string, number> = {};
  // Gabo (seat 0) attacks this phone's player with two Beasts.
  log.attack = p.send(0, { kind: 'advance', seat: 0, attackers: field(0).slice(0, 2).map((iid) => ({ iid, defender: ME })) } as RulesAction);
  for (let i = 0; i < 12 && !(snap().pending?.seat === ME && snap().pending?.kind === 'combat'); i++) {
    const q = snap().pending;
    const n = q ? p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction) : p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    log[`toBlocks${i}`] = n;
  }
  expect(snap().pending).toMatchObject({ seat: ME, kind: 'combat' });
  // This phone's own cards, in its own ids (it is seat 0 on its screen).
  const mine = p.shown.players[0].zones.battlefield.filter((id) => /Beast/.test(p.shown.defs[p.shown.cards[id].defId]?.name ?? ''));
  const theirs = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers.map((a) => a.iid);
  // 48 cards lie on the table (three players, 14 creatures and two piles of lands each).
  // The attack: the two attackers change (tapped, marked) and stand in the lane; your own cards stop answering a drag
  // without being drawn. (With the lane open your half stays plain, as the approved board has it: no rings round everybody.)
  expect(log.attack).toBeLessThanOrEqual(4);
  expect(mockDrags[mine[0]]).toBe(false);
  expect(screen.getByTestId('line-padlock').props).toMatchObject({ locked: true, fixed: 'Held during combat' });
  const rings = () => screen.queryAllByTestId('card-ring').length;
  expect(rings()).toBe(0);
  // Picking: the one a tap lifts is edged in gold until it is sent. (Budget 1 since 2026-12-28; it was 3 with the marks on the cards.)
  log.pick1 = p.tap(mine[0]);
  expect(rings()).toBe(1);
  log.pickAttacker = p.tap(theirs[0]);
  expect(rings()).toBe(0);
  log.pick2 = p.tap(mine[1]);
  log.pickAttacker2 = p.tap(theirs[1]);
  for (const k of ['pick1', 'pickAttacker', 'pick2', 'pickAttacker2']) expect([k, log[k] <= 1]).toEqual([k, true]);
  // The blocks go in, and the combat is played out: nothing on the way draws the whole table.
  const ids = (seatIds: string[]) => seatIds; // (table ids: the gate turns them into each seat's own)
  const blockers = p.t.t.players[ME].zones.battlefield.filter((id) => /Beast/.test(p.t.t.defs[p.t.t.cards[id].defId].name)).slice(0, 2);
  log.declare = p.send(ME, { kind: 'answer', seat: ME, answer: ids(blockers) } as RulesAction);
  let most = 0, last = 0, table = 0;
  for (let i = 0; i < 40 && snap().overlay.combat; i++) {
    const q = snap().pending;
    // (A question on the way: no blockers, the first option ("Deal combat damage"), or the engine's own division.)
    const answer = (x: unknown) => p.send(q!.seat, { kind: 'answer', seat: q!.seat, answer: x } as RulesAction);
    const asked = p.t.question as { kind?: string; preset?: number[] } | undefined;
    if (q) { if (asked?.kind === 'divide') last = answer(asked.preset); else { try { last = answer([]); } catch { last = answer(0); } } } else last = p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    most = Math.max(most, last);
    table = Math.max(table, heard.of('TableBoard'));
  }
  expect(snap().overlay.combat ?? null).toBeNull();
  log.most = most; log.last = last;
  // The damage moment: while the lane holds nothing on the table is drawn, whatever lands; all of it comes once, at the close.
  mockDrawn.cards = 0;
  drawn(() => {});
  await pass(COMBAT_TIMES.blowIn + COMBAT_TIMES.grow.edge + COMBAT_TIMES.blow + 200);
  log.held = mockDrawn.cards;
  expect(log.held).toBe(0);
  expect(seen().of('TableBoard')).toBe(0);
  drawn(() => {});
  await pass(COMBAT_TIMES.hold);
  log.end = mockDrawn.cards;
  expect(seen().of('TableBoard')).toBe(1);
  // The end: this phone's own cards answer the padlock again, not the combat.
  expect(mockDrags[mine[2]]).toBe(true);
  // The damage comes to the cards it changed, at the close (they were drawn once for the damage and once for the end).
  expect(log.end).toBeLessThanOrEqual(8);
  expect(most).toBeLessThanOrEqual(8);
  expect(table).toBe(1);
  // The padlock on the line opens the board for this game: nothing at all of the table is drawn for it (the handle hears it itself).
  const { locked, fixed, lock } = screen.getByTestId('line-padlock').props as { locked: boolean; fixed: string | null; lock: BoardLock };
  expect({ locked, fixed, on: lock.on(), held: lock.held.value }).toEqual({ locked: false, fixed: null, on: true, held: true });
  mockDrawn.cards = 0;
  drawn(() => act(() => lock.turn()));
  log.unlock = mockDrawn.cards;
  expect({ on: lock.on(), held: lock.held.value }).toEqual({ on: false, held: false });
  expect([seen().commits, log.unlock]).toEqual([0, 0]);
  act(() => lock.turn());
  expect(lock.held.value).toBe(true);
  // eslint-disable-next-line no-console
  console.log('REDRAWS', JSON.stringify(log));
});
