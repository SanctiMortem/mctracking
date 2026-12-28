/**
 * The combat lane on the real table screen (Gabo's pick, docs/design/combat steps 3 and 4), three players, the second
 * seat's phone fed as over the line, engine on: attacked, the lane stands between the boards with the attackers at you
 * and what gets through; a blocker picked stands under its attacker and the numbers follow; it goes with the combat.
 * And what it costs: how many cards a pick draws again.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap, draggable }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean }) => { mockTaps[iid] = onTap; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
const mockDrawn = { cards: 0 };
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { BEAT_MS } from '@/components/table/laneBeat';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { rngOf } from '@/rules/ai/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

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

it('attacked: the lane shows what comes at you, a block picked stands under its attacker, and it leaves with the combat', async () => {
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
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('4');
  expect(screen.getByText('At you')).toBeTruthy();
  const mine = p.shown.players[0].zones.battlefield.filter((id) => /Beast/.test(p.shown.defs[p.shown.cards[id].defId]?.name ?? ''));
  const theirs = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers.map((a) => a.iid);
  expect(screen.getByTestId(`lane-through-${theirs[0]}`)).toHaveTextContent('2');
  // Tap a creature of yours, then the attacker IN THE LANE: it stands under it, and 2 gets through.
  const log: Record<string, number> = {};
  log.pick = p.tap(mine[0]);
  mockDrawn.cards = 0;
  fireEvent.press(screen.getByTestId(`lane-card-${theirs[0]}`));
  log.laneTap = mockDrawn.cards;
  expect(screen.getByTestId(`lane-card-${mine[0]}`)).toBeTruthy();
  expect(screen.queryByTestId(`lane-through-${theirs[0]}`)).toBeNull();
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('2');
  // A tap on the blocker in the lane takes it off again.
  fireEvent.press(screen.getByTestId(`lane-card-${mine[0]}`));
  expect(screen.queryByTestId(`lane-card-${mine[0]}`)).toBeNull();
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('4');
  // No blocks; the combat is played out.
  p.send(ME, { kind: 'answer', seat: ME, answer: [] } as RulesAction);
  for (let i = 0; i < 40 && snap().overlay.combat; i++) {
    const q = snap().pending;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: q.kind === 'combat' ? [] : 0 } as RulesAction); else p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  }
  // The damage is dealt and the combat is over: the lane stays a moment, as it stood, then closes (useLaneBeat).
  expect(snap().overlay.combat ?? null).toBeNull();
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(screen.getByTestId('lane-total-p0')).toHaveTextContent('4');
  const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  // From one part of the moment to the next nothing is drawn again; closing draws the two attackers back in their row.
  const phase = BEAT_MS.rest + 150;
  mockDrawn.cards = 0;
  await wait(phase);
  log.beat1 = mockDrawn.cards;
  const held = !!screen.queryByTestId('combat-lane');
  mockDrawn.cards = 0;
  await wait(BEAT_MS.blocks + BEAT_MS.first + 150);
  log.beat2 = mockDrawn.cards;
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  // (Two parts when the blocks came with the damage: the first tick drew nothing.)
  if (held) expect(log.beat1).toBe(0);
  expect(log.beat1 + log.beat2).toBeLessThanOrEqual(2);
  expect(Math.max(log.pick, log.laneTap)).toBeLessThanOrEqual(3);
  // eslint-disable-next-line no-console
  console.log('LANE REDRAWS', JSON.stringify(log));
});
