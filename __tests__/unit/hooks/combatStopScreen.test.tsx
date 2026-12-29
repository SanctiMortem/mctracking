/**
 * The stop after combat damage and at end of combat (rules/engine/needsCombat.ts) inside the combat lane, on the real table
 * screen with the real engine: an attacker who controls Reconnaissance is asked while the attack still lasts. The lane stays
 * open for it and says what is true now; it closes when they pass, or as their creatures leave the combat.
 */
import { drawn } from '../../helpers/renders';
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: ({ testID }: { testID?: string }) => require('react').createElement(require('react-native').View, { testID }) }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
const mockDrag: { onDrop?: (d: unknown) => void; carry?: unknown } = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children, onDrop, carry }: { children: unknown; onDrop: (d: unknown) => void; carry?: unknown }) => { mockDrag.onDrop = onDrop; mockDrag.carry = carry; return children; },
  DraggableCard: ({ children, iid, onTap, draggable }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean }) => { mockTaps[iid] = onTap; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
const mockFits: unknown[] = [];
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: (b: unknown) => { mockFits.push(b); }, glide: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
// (The camera here never zooms out, so a card's place may fall outside its pane, which is then no place at all: here it is one.)
jest.mock('@/components/table/showSpots', () => { const real = jest.requireActual('@/components/table/showSpots'); return { ...real, onPane: (at: { x: number; y: number }, c: { width: number; height: number }, q: { box: { x: number; y: number } }) => real.onPane(at, c, q) ?? { x: q.box.x + at.x, y: q.box.y + at.y, ...c } }; });
const mockDrawn = { cards: 0 };
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { COMBAT_TIMES } from '@/components/table/combatTimes';
import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { rngOf } from '@/rules/ai/types';
import type { Ability } from '@/rules/behaviour/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

/** The test's own clock: a wait is exactly as long as it says however busy the machine is; and the drawing itself has time. */
jest.setTimeout(60_000);
beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

const ME = 0;
const NAMES = [...Array.from({ length: 5 }, (_, k) => `Beast ${k}`), 'Reconnaissance', 'Net', 'Reveille'];
/** "At end of combat, you gain 1 life", as a record (the reader has no words for it). */
const REVEILLE = { kind: 'triggered', event: { on: 'step', step: 'end_combat', whose: 'each' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as unknown as Ability;
const CARDS: Record<string, Spec> = { ...Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']])), Net: ['Enchantment', '{W}', undefined, '{0}: Tap target attacking creature.'], Reveille: ['Enchantment', '{W}', undefined, '{0}: You gain 1 life.'], Reconnaissance: ['Enchantment', '{W}', undefined, '{0}: Remove target attacking creature you control from combat and untap it.'] };
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone(has: Record<number, string>, more?: string) {
  for (const id of Object.keys(mockTaps)) delete mockTaps[id];
  const t = new JudgeTable(CARDS, [0, 1, 2].map((seat) => ({ battlefield: [...NAMES.slice(0, 5), ...(has[seat] ? [has[seat]] : []), ...(more && seat === ME ? [more] : []), 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: ['Forest', 'Island'] })));
  if (more) t.catalog.behaviourOf(`t:${more}`)!.faces[0].abilities = [REVEILLE];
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
  let s = render(<Phone />);
  return {
    /** The screen closed and opened again. */
    again() { s.unmount(); s = render(<Phone />); },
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
/** The attack: two at the second player, who blocks the first; on to the damage. */
async function dealt(more?: string) {
  const p = phone({ [ME]: 'Reconnaissance' }, more);
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const field = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((x) => /Beast/.test(p.t.t.defs[p.t.t.cards[x].defId].name));
  const [a, b] = field(ME);
  const step = () => {
    const q = snap().pending;
    if (!q) return p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    const o = (p.t.question as { options?: string[] } | null)?.options;
    return p.send(q.seat, { kind: 'answer', seat: q.seat, answer: o ? Math.max(0, o.findIndex((x) => /Ana|Beast 0/.test(x))) : /attack with/.test(q.text) ? [a, b] : [field(q.seat)[0]] } as RulesAction);
  };
  p.send(ME, { kind: 'advance', seat: ME, until: 'declare_attackers' } as RulesAction);
  for (let i = 0; i < 20 && p.t.t.step !== 'combat_damage'; i++) step();
  expect([p.t.t.step, snap().stack.priority, snap().overlay.combat?.attackers.length]).toEqual(['combat_damage', ME, 1]);
  // The blow is shown first, as ever, and the lane does not close after it: its player is being asked.
  await pass(COMBAT_TIMES.blowIn + COMBAT_TIMES.blow + 40);
  expect(screen.getByTestId('lane-says')).toHaveTextContent(/→ 38.*You lose Beast 0/);
  await pass(COMBAT_TIMES.hold + 60);
  // As soon as the lane is at rest its player is told what for; those that fell fade out where they stood meanwhile.
  await pass(COMBAT_TIMES.settle.edge);
  expect(screen.getByText(/^Use Reconnaissance, or pass to end combat · 2 to Ana/)).toBeTruthy();
  await pass(COMBAT_TIMES.close.edge + 120);
  const left = p.shown.players[0].zones.battlefield.find((x) => p.shown.defs[p.shown.cards[x].defId]?.name === 'Beast 1')!;
  return { p, snap, step, left };
}
/** The lane at such a stop: still there, on Damage, with nothing in it that says more is to come. */
function asked(left: string, what: RegExp) {
  expect(screen.getByTestId('step-track')).toBeTruthy();
  expect(screen.getByTestId(`stage-card-${left}`)).toBeTruthy();
  expect(screen.queryAllByTestId(/^lane-(through|total|fell|fading)-/).map((n) => n.props.testID)).toEqual([]);
  expect(screen.queryByText(/blocked|Gets through/)).toBeNull();
  expect(screen.queryByTestId('lane-says')).toBeNull();
  expect(screen.getByText(what)).toBeTruthy();
}

it('after the damage the lane waits with its player, says what the stop is for, and one pass ends the combat and closes it', async () => {
  const { p, step, left } = await dealt();
  asked(left, /^Use Reconnaissance, or pass to end combat · /);
  expect(screen.getByText('end combat')).toBeTruthy();
  // A creature dragged then: the damage is dealt, not "next: combat damage".
  act(() => { (mockDrag.carry as { not: (i: string) => boolean }).not(`lane:${left}`); });
  expect(screen.getByTestId('lane-note')).toHaveTextContent('The damage is dealt.');
  step();
  expect(p.t.t.step).toBe('main2');
  await pass(COMBAT_TIMES.close.edge + 120);
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  expect(p.shown.cards[left].tapped).toBe(true);
});

it('something happened in between (a trigger at end of combat): asked once more there, in the words of a last chance', async () => {
  const { p, snap, step, left } = await dealt('Reveille');
  asked(left, /^Use Reconnaissance, or pass to end combat · /);
  step();
  // The trigger waits on the stack, then resolves: that is what happened.
  expect([p.t.t.step, snap().stack.items.length]).toEqual(['end_of_combat', 1]);
  for (let i = 0; i < 6 && snap().stack.items.length; i++) step();
  expect([p.t.t.step, snap().stack.priority]).toEqual(['end_of_combat', ME]);
  await pass(COMBAT_TIMES.close.edge + 120);
  asked(left, /^Last chance to use Reconnaissance, or pass to main phase 2 · /);
  expect(screen.getByTestId('step-track')).toHaveTextContent(/End of combat$/);
  step();
  expect(p.t.t.step).toBe('main2');
});

/** Until the first stop after the damage, `from` attacking `at` with two and nobody blocking. */
async function hit(has: Record<number, string>, from: number, at: string) {
  const p = phone(has);
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const field = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((x) => /Beast/.test(p.t.t.defs[p.t.t.cards[x].defId].name));
  const step = () => {
    const q = snap().pending;
    if (!q) return p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    const o = (p.t.question as { options?: string[] } | null)?.options;
    return p.send(q.seat, { kind: 'answer', seat: q.seat, answer: o ? Math.max(0, o.findIndex((x) => x.includes(at))) : /attack with/.test(q.text) && q.seat === from ? field(from).slice(0, 2) : [] } as RulesAction);
  };
  for (let i = 0; i < 60 && p.t.t.step !== 'combat_damage'; i++) step();
  await pass(COMBAT_TIMES.blowIn + COMBAT_TIMES.blow + 40);
  await pass(COMBAT_TIMES.hold + 60);
  await pass(COMBAT_TIMES.close.edge + 120);
  return { p, snap, step };
}

it('attacked, with something of yours to use on their attackers: the same for you, and nothing asks for a blocker any more', async () => {
  const { p, snap, step } = await hit({ [ME]: 'Net' }, 1, 'Gabo');
  expect([p.t.t.activeSeat, p.t.t.step, snap().stack.priority]).toEqual([1, 'combat_damage', ME]);
  const left = p.shown.players[1].zones.battlefield.find((x) => p.shown.defs[p.shown.cards[x].defId]?.name === 'Beast 0')!;
  asked(left, /^Use Net, or pass to end combat · /);
  step(); step();
  expect(p.t.t.step).not.toMatch(/combat/);
  await pass(COMBAT_TIMES.close.edge + 120);
  expect(screen.queryByTestId('combat-lane')).toBeNull();
});

it('somebody else is asked: the lane waits there too, names them, and says nothing of what they could use', async () => {
  const { p, snap } = await hit({ 1: 'Net' }, ME, 'Ana');
  expect([p.t.t.step, snap().stack.priority]).toEqual(['combat_damage', 1]);
  expect(screen.getByTestId('step-track')).toBeTruthy();
  expect(screen.queryAllByTestId(/^lane-(through|total|fell|fading)-/)).toHaveLength(0);
  expect(screen.queryByText(/blocked|Gets through|, or pass to/)).toBeNull();
  expect(screen.getAllByText(/Waiting for Ana/).length).toBeGreaterThan(0);
});
