/**
 * The lane held after the damage, on the real table screen (docs/design/combat step 6c, the shared part), three players
 * with EMPTY hands, the first seat's phone fed as over the line, engine on: nobody can respond after blocks, so the
 * blocks and the damage reach this phone in one update. The lane must then show the combat AS IT WAS FOUGHT (the
 * blocker under the attacker it blocked), not the lane it last drew before the blocks; then close.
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

const ME = 0;
const NAMES = Array.from({ length: 14 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone() {
  const t = new JudgeTable(CARDS, [0, 1, 2].map(() => ({ battlefield: [...NAMES, 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: [] })));
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const s of [1, 2]) gate.welcome(s);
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

it('empty hands: blocks and damage arrive together, and the held lane shows the blocker under its attacker', async () => {
  const p = phone();
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const beasts = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((id) => /Beast/.test(p.t.t.defs[p.t.t.cards[id].defId].name));
  const [a1, a2] = beasts(ME);
  p.send(ME, { kind: 'advance', seat: ME, attackers: [{ iid: a1, defender: 1 }, { iid: a2, defender: 1 }] } as RulesAction);
  // The lane as it is drawn BEFORE the blocks: two attackers, nothing under them.
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  const shownAttackers = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers.map((x) => x.iid);
  expect(screen.getByTestId(`lane-through-${shownAttackers[0]}`)).toHaveTextContent('2');
  const blocker = beasts(1)[0];
  let ended = false;
  for (let i = 0; i < 30 && !ended; i++) {
    const q = snap().pending;
    if (q?.seat === 1 && q.kind === 'combat' && p.t.question?.kind === 'choose_objects') p.send(1, { kind: 'answer', seat: 1, answer: [blocker] } as RulesAction);
    else if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: p.t.question?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snap().overlay.combat && snap().stack.priority !== null) p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    ended = !snap().overlay.combat;
  }
  expect(ended).toBe(true);
  const fought = snap().overlay.lastCombat!.fought!;
  expect(fought.some((x) => x.blockedBy.length === 1)).toBe(true);
  // Held: the lane is there, with ONE fight blocked (a card under its attacker, no number) and the other's 2 getting through.
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  const through = shownAttackers.filter((iid) => screen.queryByTestId(`lane-through-${iid}`));
  expect(through.length).toBe(1);
  expect(screen.getByTestId('lane-total-p1')).toHaveTextContent('2');
  await act(async () => { await new Promise((r) => setTimeout(r, BEAT_MS.blocks + BEAT_MS.rest + 200)); });
  expect(screen.queryByTestId('combat-lane')).toBeNull();
});
