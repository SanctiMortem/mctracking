/**
 * One opponent's side at the full width (question K of the playing board), on the real table screen with the real engine:
 * four players, thirteen different attackers at one of them and a pile split across two. What each step draws again: no
 * card, on any board or in the lane.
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
const mockFits: unknown[] = [], mockGlides: unknown[] = [];
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: (b: unknown) => { mockFits.push(b); }, glide: (b: unknown) => { mockGlides.push(b); } }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
// (The camera here never zooms out, so a card's place may fall outside its pane, which is then no place at all: here it is one.)
jest.mock('@/components/table/showSpots', () => { const real = jest.requireActual('@/components/table/showSpots'); return { ...real, onPane: (at: { x: number; y: number }, c: { width: number; height: number }, q: { box: { x: number; y: number } }) => real.onPane(at, c, q) ?? { x: q.box.x + at.x, y: q.box.y + at.y, ...c } }; });
const mockDrawn = { cards: 0 };
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen } from '@testing-library/react-native';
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
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

/** The test's own clock: a wait is exactly as long as it says however busy the machine is; and the drawing itself has time. */
jest.setTimeout(60_000);
beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

const ME = 0;
const NAMES = Array.from({ length: 13 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries([...NAMES, 'Goblin'].map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone(goblins = 4) {
  for (const id of Object.keys(mockTaps)) delete mockTaps[id];
  const t = new JudgeTable(CARDS, [0, 1, 2, 3].map((seat) => ({ battlefield: [...(seat ? NAMES.slice(0, 3 + seat) : [...NAMES, ...Array.from({ length: goblins }, () => 'Goblin')]), 'Forest', 'Forest'], hand: ['Forest'] })));
  // (Identical tokens are one card with a count.)
  for (const c of Object.values(t.t.cards)) if (t.t.defs[c.defId].name === 'Goblin') (c as { isToken?: boolean }).isToken = true;
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const s of [1, 2, 3]) gate.welcome(s);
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


const W = 750, rect = { x: 0, y: 50, width: W, height: 640 };
type P = ReturnType<typeof phone>;
const snapOf = (p: P) => p.t.t.rules as unknown as RulesSnapshot;
async function choosing(goblins?: number) {
  const p = phone(goblins);
  await p.settle();
  for (let i = 0; i < 20 && !(snapOf(p).pending?.kind === 'combat' && snapOf(p).pending?.seat === ME); i++) {
    const q = snapOf(p).pending;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction);
    else if (i === 0) p.send(ME, { kind: 'advance', seat: ME, until: 'declare_attackers' } as RulesAction);
    else p.send(snapOf(p).stack.priority!, { kind: 'pass', seat: snapOf(p).stack.priority! });
  }
  await pass(COMBAT_TIMES.open.edge + 60);
  return p;
}
const nameOf = (p: P, id: string) => p.shown.defs[p.shown.cards[id].defId]?.name ?? '';
const mine = (p: P, re: RegExp) => p.shown.players[0].zones.battlefield.filter((id) => re.test(nameOf(p, id)));
const at = (id: string) => StyleSheet.flatten(screen.getByTestId(`stage-card-${id}`, { includeHiddenElements: true }).props.style);
const press = (id: string) => { mockDrawn.cards = 0; const all = drawn(() => fireEvent.press(screen.getByTestId(id))); return { cards: mockDrawn.cards, small: all.by.LightCard ?? 0, parts: all.total }; };
const drop = (iid: string, x: number, y: number) => { mockDrawn.cards = 0; const all = drawn(() => act(() => mockDrag.onDrop!({ iid, zone: 'battlefield', x, y: y + 50, rect, aim: true, carried: { x, y: y + 50, width: 57, height: 80 } }))); return { cards: mockDrawn.cards, small: all.by.LightCard ?? 0, parts: all.total }; };
const wideNow = () => [1, 2, 3].find((s) => screen.queryByTestId(`lane-name-${s}`)?.props.accessibilityState.selected) ?? null;
const sentAt = (s: number) => screen.queryByTestId(`lane-sent-${s}`)?.props.children ?? 0;

it('thirteen at one: wide, each has room; across, back, a drop, a split pile, lifted creatures; and nothing is drawn again', async () => {
  const p = await choosing(), beasts = mine(p, /Beast/), goblins = mine(p, /Goblin/), log: Record<string, unknown> = {};
  beasts.forEach((id) => p.tap(id));
  fireEvent.press(screen.getByTestId('lane-place-p1'));
  expect(wideNow()).toBeNull();
  expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Attack with 13/);
  const lefts = () => beasts.map((id) => at(id).left as number).sort((a, b) => a - b);
  const crowded = lefts();
  await pass(1000);
  log.wide = press('lane-place-p1');
  expect(wideNow()).toBe(1);
  expect(sentAt(1)).toBe(26);
  const now = lefts();
  expect(Math.min(...now.slice(1).map((x, i) => x - now[i]))).toBeGreaterThan(2 * Math.min(...crowded.slice(1).map((x, i) => x - crowded[i])));
  // A pile split: two dropped on the wide side one by one, wherever over it, the rest at the next player.
  log.drop = drop(goblins[0], W - 20, 120);
  drop(goblins[0], 30, 120);
  const there = sentAt(1);
  expect(there).toBeGreaterThan(26);
  // Lifted, then another name: they stay lifted, and a tap there sends them.
  p.tap(`lane:${beasts[0]}`);
  p.tap(beasts[0]);
  log.across = press('lane-name-2');
  expect(wideNow()).toBe(2);
  expect(screen.queryByTestId(`lane-card-${beasts[1]}`)).toBeNull();
  expect(at(beasts[1]).opacity).toBe(0);
  fireEvent.press(screen.getByTestId('lane-place-p2'));
  expect([wideNow(), sentAt(2)]).toEqual([2, 2]);
  expect(at(beasts[0]).opacity).toBe(1);
  drop(goblins[3], W / 2, 120);
  expect(sentAt(2)).toBeGreaterThan(2);
  await pass(1000);
  log.back = press('lane-name-all');
  expect(screen.queryByTestId('lane-name-1')).toBeNull();
  expect([at(beasts[0]).opacity, at(beasts[1]).opacity]).toEqual([1, 1]);
  // eslint-disable-next-line no-console
  console.log('LANE WIDE REDRAWS', JSON.stringify(log));
  for (const k of ['wide', 'across', 'back', 'drop']) expect([k, (log[k] as { cards: number }).cards]).toEqual([k, 0]);
  for (const [k, small, most] of [['wide', 0, 300], ['across', 0, 255], ['back', 0, 320], ['drop', 1, 410]] as const) { const n = log[k] as { small: number; parts: number }; expect([k, n.small, n.parts <= most]).toEqual([k, small, true]); }
});

it('declared while wide, folded and back, blocks while wide, the screen opened again, and the damage', async () => {
  const p = await choosing(1), [a, b, c] = mine(p, /Beast/);
  p.tap(a); p.tap(b);
  fireEvent.press(screen.getByTestId('lane-place-p1'));
  p.tap(c);
  fireEvent.press(screen.getByTestId('lane-place-p2'));
  await pass(1000);
  fireEvent.press(screen.getByTestId('lane-place-p1'));
  expect(wideNow()).toBe(1);
  // Declared as the engine asks it: who attacks, then each at whom.
  const real = (id: string) => p.t.t.players[ME].zones.battlefield.find((x) => p.t.t.defs[p.t.t.cards[x].defId].name === nameOf(p, id))!;
  p.send(ME, { kind: 'answer', seat: ME, answer: [a, b, c].map(real) } as RulesAction);
  // (While it still asks at whom each goes the lane stands as it was sent: it never closes in between.)
  expect(snapOf(p).pending!.text).toMatch(/attack whom/);
  expect([wideNow(), sentAt(1), sentAt(2), at(a).opacity, at(b).opacity]).toEqual([1, 4, 2, 1, 1]);
  const third = p.shown.players[2].name;
  for (let i = 0; i < 6 && snapOf(p).pending?.seat === ME; i++) {
    const q = p.t.question as unknown as { options: string[]; text: string }, find = (re: RegExp) => q.options.findIndex((o) => re.test(o));
    p.send(ME, { kind: 'answer', seat: ME, answer: find(/Split/) >= 0 ? find(/Split/) : q.text.includes(nameOf(p, c)) ? find(new RegExp(third)) : 0 } as RulesAction);
  }
  expect(snapOf(p).overlay.combat?.attackers).toHaveLength(3);
  expect([wideNow(), sentAt(1), sentAt(2)]).toEqual([1, 4, 2]);
  // "Whole table" folds it; the same link brings it back as it was.
  fireEvent.press(screen.getByTestId('whole-table'));
  expect(screen.queryByTestId('lane-name-1')).toBeNull();
  fireEvent.press(screen.getByTestId('whole-table'));
  expect(wideNow()).toBe(1);
  // Ana blocks the first with two of hers: everybody is there again, whoever blocks; and its damage is divided.
  const name = (id: string) => p.t.t.defs[p.t.t.cards[id].defId].name;
  for (let i = 0; i < 12 && snapOf(p).pending?.seat !== ME; i++) {
    const q = snapOf(p).pending;
    if (q?.seat === 1) {
      p.send(1, { kind: 'answer', seat: 1, answer: p.t.t.players[1].zones.battlefield.filter((x) => /Beast/.test(name(x))).slice(0, 2) } as RulesAction);
      for (let j = 0; j < 4 && snapOf(p).pending?.seat === 1; j++) p.send(1, { kind: 'answer', seat: 1, answer: Math.max(0, (p.t.question as { options?: string[] }).options?.findIndex((o) => o.startsWith(nameOf(p, a))) ?? 0) } as RulesAction);
    } else if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction);
    else p.send(snapOf(p).stack.priority!, { kind: 'pass', seat: snapOf(p).stack.priority! });
  }
  const foes = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers.find((x) => x.iid === a)!.blockedBy;
  expect(foes).toHaveLength(2);
  expect(wideNow()).toBeNull();
  expect(at(c).opacity ?? 1).toBe(1);
  // A tap on her side again: read wide, blockers and all.
  await pass(1000);
  fireEvent.press(screen.getByTestId('lane-side-1'));
  expect(wideNow()).toBe(1);
  for (const f of foes) {
    expect(at(f).opacity ?? 1).toBe(1);
    expect(at(f).top as number).toBeLessThan((at(a).top as number) - 30);
  }
  expect(screen.getByTestId(`lane-amount-${a}-0`)).toBeTruthy();
  // The screen opened again in the middle of it: everybody.
  p.again();
  await p.settle();
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(wideNow()).toBeNull();
  // The damage divided is Ana's: another side can't take the width from it, hers can.
  fireEvent.press(screen.getByTestId('lane-side-2'));
  expect(wideNow()).toBeNull();
  expect(screen.getByTestId(`lane-amount-${a}-0`)).toBeTruthy();
  fireEvent.press(screen.getByTestId('lane-side-1'));
  expect(wideNow()).toBe(1);
  // The damage itself is seen with everybody there: each line ends at somebody in sight.
  p.send(ME, { kind: 'answer', seat: ME, answer: (p.t.question as { all?: { preset: number[] }[]; preset: number[] }).all?.map((r) => r.preset) ?? [2, 0] } as unknown as RulesAction);
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(wideNow()).toBeNull();
  expect([a, b, c].map((x) => at(x).opacity ?? 1)).toEqual([1, 1, 1]);
  await pass(COMBAT_TIMES.blowIn + 40);
  expect(screen.queryAllByTestId('blow-line').length).toBeGreaterThanOrEqual(4);
});
