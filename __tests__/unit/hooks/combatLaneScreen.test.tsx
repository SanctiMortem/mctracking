/**
 * The combat lane on the real table screen (Gabo's pick, docs/design/combat steps 3 and 4), three players, the second
 * seat's phone fed as over the line, engine on: attacked, the lane stands between the boards with the attackers at you
 * and what gets through; a blocker picked stands under its attacker and the numbers follow; it goes with the combat.
 * And what it costs: how many cards a pick draws again.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
const mockAims: Record<string, boolean> = {};
const mockDrag: { onDrop?: (d: unknown) => void; carry?: unknown } = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children, onDrop, carry }: { children: unknown; onDrop: (d: unknown) => void; carry?: unknown }) => { mockDrag.onDrop = onDrop; mockDrag.carry = carry; return children; },
  DraggableCard: ({ children, iid, onTap, draggable, aim }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean; aim?: boolean }) => { mockTaps[iid] = onTap; mockAims[iid] = !!aim; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
const mockGlides = { n: 0 };
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {}, glide: () => { mockGlides.n++; } }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
const mockDrawn = { cards: 0 };
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { COMBAT_TIMES } from '@/components/table/combatTimes';
import type { BoardLock } from '@/components/table/padlock';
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
      if (m?.t === 'update') act(() => { view = applyPatch(view, JSON.parse(JSON.stringify(m.patch))); s.rerender(<Phone />); });
      return mockDrawn.cards;
    },
    /** A tap on a card of the phone's own view (its ids). */
    tap(iid: string) { mockDrawn.cards = 0; act(() => mockTaps[iid](iid)); return mockDrawn.cards; },
  };
}

it('attacked: the lane shows what comes at you, a block picked stands in front of its attacker, and it leaves with the combat', async () => {
  const p = phone();
  await p.settle();
  const field = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((id) => /Beast/.test(p.t.t.defs[p.t.t.cards[id].defId].name));
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  p.send(0, { kind: 'advance', seat: 0, attackers: field(0).slice(0, 2).map((iid) => ({ iid, defender: ME })) } as RulesAction);
  for (let i = 0; i < 12 && !(snap().pending?.seat === ME && snap().pending?.kind === 'combat'); i++) {
    const q = snap().pending;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction); else p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  }
  expect(snap().pending).toMatchObject({ seat: ME, kind: 'combat' });
  // On this phone its own player is seat 0: the group is "At you", two 2/2s coming.
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('At you4');
  expect(screen.getByText('At you')).toBeTruthy();
  const mine = p.shown.players[0].zones.battlefield.filter((id) => /Beast/.test(p.shown.defs[p.shown.cards[id].defId]?.name ?? ''));
  const theirs = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers.map((a) => a.iid);
  expect(screen.getByTestId(`lane-through-${theirs[0]}`)).toHaveTextContent('2');
  // Tap a creature of yours, then the attacker IN THE LANE: it stands under it, and 2 gets through.
  const log: Record<string, number> = {};
  log.pick = p.tap(mine[0]);
  mockDrawn.cards = 0;
  p.tap(`lane:${theirs[0]}`);
  log.laneTap = mockDrawn.cards;
  expect(screen.getByTestId(`lane-card-${mine[0]}`)).toBeTruthy();
  // (In front of it, nearest you: below it on the screen, in its column.)
  const at = (iid: string) => StyleSheet.flatten(screen.getByTestId(`stage-card-${iid}`).props.style);
  expect(at(mine[0]).top).toBeGreaterThan(at(theirs[0]).top + 30);
  expect(Math.abs(at(mine[0]).left - at(theirs[0]).left)).toBeLessThan(6);
  expect(screen.queryByTestId(`lane-through-${theirs[0]}`)).toBeNull();
  // (Over the lane stays what is coming; the line below says what gets through.)
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('At you4');
  expect(screen.getByTestId('pick-count')).toHaveTextContent(/4 coming.*2 gets through/);
  // A tap on the blocker in the lane takes it off again.
  p.tap(`lane:${mine[0]}`);
  expect(screen.queryByTestId(`lane-card-${mine[0]}`)).toBeNull();
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('At you4');
  // The same by a line: drawn from your creature to the attacker it steps in front of it, a second one beside it; to your side, home.
  expect(mockDrag.carry).toMatchObject({ line: true });
  const rect = { x: 0, y: 50, width: 750, height: 640 };
  const mid = (iid: string) => at(iid).left + 20;
  const line = (iid: string, x: number, y: number) => { mockDrawn.cards = 0; act(() => mockDrag.onDrop!({ iid, zone: 'battlefield', x, y: y + 50, rect, aim: true })); return mockDrawn.cards; };
  const row = at(theirs[1]).top + 60;
  log.line = line(mine[0], mid(theirs[1]), row);
  expect(Math.abs(at(mine[0]).left - at(theirs[1]).left)).toBeLessThan(6);
  log.second = line(mine[1], mid(theirs[1]), row);
  expect(at(mine[1]).left).toBeGreaterThan(at(mine[0]).left + 20);
  expect(at(mine[1]).top).toBe(at(mine[0]).top);
  // (Far above the lane, among their creatures, a line is at nobody.)
  line(mine[2], mid(theirs[0]), 60);
  expect(screen.queryByTestId(`lane-card-${mine[2]}`)).toBeNull();
  log.off = line(`lane:${mine[1]}`, 300, 600);
  expect(screen.queryByTestId(`lane-card-${mine[1]}`)).toBeNull();
  line(`lane:${mine[0]}`, 300, 600);
  // Your own step: a drag from a creature that can block is not refused (its line is drawn); from one that can't, said why.
  expect((mockDrag.carry as { not: (i: string) => boolean }).not(mine[0])).toBe(false);
  // No blocks; the combat is played out and the lane goes with it.
  p.send(ME, { kind: 'answer', seat: ME, answer: [] } as RulesAction);
  for (let i = 0; i < 40 && snap().overlay.combat; i++) {
    const q = snap().pending;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: q.kind === 'combat' ? [] : 0 } as RulesAction); else p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  }
  // The damage: the lane holds for the blow first (its two attackers at you, no blocks), then lets go.
  expect(screen.getByTestId('step-track')).toBeTruthy();
  await pass(COMBAT_TIMES.blowIn + COMBAT_TIMES.blow + 40);
  expect(screen.getByTestId('lane-says')).toHaveTextContent(/You 40 → 36.*Nothing dies/);
  await pass(COMBAT_TIMES.hold + 40);
  // It closes with its motion: still seen while its edge travels, no question asked in it, then gone.
  expect(screen.getByTestId('lane-hairline')).toBeTruthy();
  expect(screen.queryByTestId('step-track')).toBeNull();
  await pass(COMBAT_TIMES.close.edge + 100);
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  // Nobody died, so no row has a gap: nothing glides, and no clock runs.
  expect(mockGlides.n).toBe(0);
  expect(Math.max(...Object.values(log))).toBeLessThanOrEqual(1);
  // eslint-disable-next-line no-console
  console.log('LANE REDRAWS', JSON.stringify(log));
});

it("another player's attackers step, the padlock open: your creature is held all the same, and a drag of it is answered", async () => {
  const p = phone();
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const mine = p.shown.players[0].zones.battlefield.filter((id) => /Beast/.test(p.shown.defs[p.shown.cards[id].defId]?.name ?? ''));
  const padlock = () => screen.getByTestId('line-padlock').props as { locked: boolean; fixed: string | null; lock: BoardLock };
  act(() => padlock().lock.turn());
  expect({ on: padlock().lock.on(), locked: padlock().locked, drags: mockDrags[mine[0]] }).toEqual({ on: false, locked: false, drags: true });
  for (let i = 0; i < 20 && !(snap().pending?.seat === 0 && snap().pending?.kind === 'combat'); i++) {
    const q = snap().pending, who = snap().stack.priority;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction); else p.send(who ?? 0, { kind: 'pass', seat: who ?? 0 });
  }
  // They are choosing: nobody is attacked, so no combat of yours exists yet; but the lane is open.
  expect(snap().pending).toMatchObject({ seat: 0, kind: 'combat' });
  expect(snap().overlay.combat?.attackers.length ?? 0).toBe(0);
  expect(screen.getByTestId('step-track')).toBeTruthy();
  expect(padlock()).toMatchObject({ locked: true, fixed: 'Held during combat' });
  expect([mockDrags[mine[0]], mockAims[mine[0]]]).toEqual([false, true]);
  let stopped = false;
  act(() => { stopped = (mockDrag.carry as { not: (iid: string) => boolean }).not(mine[0]); });
  expect(stopped).toBe(true);
  expect(screen.getByTestId('lane-note')).toHaveTextContent(/^Not yet\..*still choosing attackers.*You block next/);
  // The padlock is as it was left, for afterwards.
  expect(padlock().lock.on()).toBe(false);
});
