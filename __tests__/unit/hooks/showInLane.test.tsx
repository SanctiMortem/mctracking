/**
 * "Show what happens" while the combat lane is open, on the real table screen with the real engine: what it points at is lit
 * where the card is drawn (its copy in the lane, not its empty place on the board), and what dies in the lane is shown where
 * it stood there, never over another card. With one side wide, with "Whole table", with the board as a list.
 */
import { drawn, seen } from '../../helpers/renders';
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: ({ testID }: { testID?: string }) => require('react').createElement(require('react-native').View, { testID }) }));
const mockTaps: Record<string, (iid: string) => void> = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => { mockTaps[iid] = onTap; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
const mockCalm = { on: false };
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockCalm.on }));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
/** How long the phone takes to say where things are. */
const mockSlow = { ms: 0 };
// (The camera here never zooms out, so a card's place may fall outside its pane, which is then no place at all: here it is one.)
jest.mock('@/components/table/showSpots', () => { const real = jest.requireActual('@/components/table/showSpots'); const all = async () => { if (mockSlow.ms) await new Promise((r) => { setTimeout(r, mockSlow.ms); }); return { x: 0, y: 0, width: 750, height: 640 }; }; return { ...real, measured: all, playerBox: async () => null, onPane: (at: { x: number; y: number }, c: { width: number; height: number }, q: { box: { x: number; y: number } }) => real.onPane(at, c, q) ?? { x: q.box.x + at.x, y: q.box.y + at.y, ...c } }; });
const mockMode = { now: 'all' };
jest.mock('@/services/labs/boardShow', () => ({ ...jest.requireActual('@/services/labs/boardShow'), getBoardShow: async () => mockMode.now }));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); }, deleteItemAsync: async () => {} }));

import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Animated, StyleSheet } from 'react-native';

import { CARD_RATIO } from '@/components/table/BoardCard';
import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { SHOW } from '@/components/table/showTimes';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { rngOf } from '@/rules/ai/types';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(60_000);
beforeEach(() => { jest.useFakeTimers(); mockStore.clear(); mockMode.now = 'all'; mockCalm.on = false; mockSlow.ms = 0; });
afterEach(() => { jest.useRealTimers(); });
/** (Step by step: what a timer sets is drawn before the next one runs, as on a phone.) */
const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 100) await act(async () => { await jest.advanceTimersByTimeAsync(Math.min(100, left)); }); };

const ME = 0, W = 750;
const MINE = ['Bear 0', 'Bear 1', 'Bear 2'], HERS = ['Wolf 0', 'Wolf 1', 'Wolf 2'];
const CARDS: Record<string, Spec> = {
  ...Object.fromEntries([...MINE, ...HERS].map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']])),
  'Test Balm': ['Instant', '{0}', null, 'You gain 3 life.'],
  'Test Recall': ['Instant', '{0}', null, 'Return target creature to its owner\'s hand.'],
  'Test Growth': ['Instant', '{0}', null, 'Target creature gets +3/+3 until end of turn.'],
  'Test Wither': ['Instant', '{0}', null, 'Target creature gets -3/-3 until end of turn.'],
  'Test Dull': ['Instant', '{0}', null, 'Target creature gets -1/-0 until end of turn.'],
  'Test Freeze': ['Instant', '{0}', null, 'Tap target creature.'],
  'Test Exile': ['Instant', '{0}', null, 'Exile target creature.'],
  'Test Wings': ['Instant', '{0}', null, 'Target creature gains flying until end of turn.'],
  'Test Bolt': ['Instant', '{0}', null, 'Test Bolt deals 1 damage to target creature.'],
  'Test Sweep': ['Instant', '{0}', null, 'Test Sweep deals 2 damage to each creature.'],
  'Test Murder': ['Instant', '{0}', null, 'Destroy target creature.'],
};
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone(/** Whose. */ who = ME) {
  for (const id of Object.keys(mockTaps)) delete mockTaps[id];
  const t = new JudgeTable(CARDS, [0, 1, 2, 3].map((seat) => ({ battlefield: [...(seat ? HERS : MINE), 'Forest', 'Forest'], hand: ['Test Murder', 'Test Balm', 'Test Recall', 'Test Growth', 'Test Wither', 'Test Dull', 'Test Bolt', 'Test Freeze', 'Test Exile', 'Test Wings', 'Test Sweep', 'Forest'] })));
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const s of [0, 1, 2, 3]) if (s !== who) gate.welcome(s);
  let view = JSON.parse(JSON.stringify((gate.welcome(who) as Extract<ServerMessage, { t: 'welcome' }>).view)) as TableState;
  let shown: TableState = view;
  function Phone() {
    const s = swapSeats(view, who, 0), snap = snapshotOf(s);
    const state = snap ? { ...s, rules: swapSnapshotSeats(snap, who, 0) as unknown as TableState['rules'] } : s;
    shown = state;
    const game: BoardGame = { state, log: [], canUndo: false, undo, dispatch };
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={undo} searchTokens={none} rules={rules} />;
  }
  const s = render(<Phone />);
  const p = {
    t,
    get shown() { return shown; },
    get snap() { return t.t.rules as unknown as RulesSnapshot; },
    async settle() { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: W, x: 0, y: 0 } } }); },
    send(seat: number, action: RulesAction) {
      const names = gate.book[String(seat)];
      const said = JSON.parse(JSON.stringify({ kind: 'rules', action }).replace(/"(c\d+)"/g, (_m, id: string) => `"${names[id]?.name ?? id}"`));
      const { messages } = gate.handle(seat, said);
      const rej = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
      if (rej) throw new Error(`${rej.reason}: ${JSON.stringify(action)}`);
      const m = messages.get(who);
      if (m?.t === 'update') act(() => { view = applyPatch(view, JSON.parse(JSON.stringify(m.patch))); s.rerender(<Phone />); });
    },
    /** This card in the table's own ids, and in the phone's. */
    real: (seat: number, name: string, zone: 'battlefield' | 'hand' = 'battlefield') => t.t.players[seat].zones[zone].find((x) => t.t.defs[t.t.cards[x].defId].name === name)!,
    seen: (seat: number, name: string) => shown.players[seat].zones.battlefield.find((x) => shown.defs[shown.cards[x].defId]?.name === name)!,
    /** Everybody passes, and answers with `answer`, until `there`. */
    until(there: () => boolean, answer: (seat: number) => unknown = () => []) {
      for (let i = 0; i < 40; i++) {
        if (there()) return;
        const q = p.snap.pending;
        if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: answer(q.seat) } as RulesAction);
        else p.send(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
      }
      throw new Error(`never: ${JSON.stringify(p.snap.pending)}`);
    },
  };
  return p;
}
type P = ReturnType<typeof phone>;

/** Bear 0 and Bear 1 at Ana, Bear 2 at the next; Ana blocks Bear 0 with two of hers, one of them the first. */
async function fight(who = ME) {
  const p = phone(who);
  await p.settle();
  p.send(ME, { kind: 'advance', seat: ME, until: 'declare_attackers' } as RulesAction);
  p.until(() => p.snap.pending?.kind === 'combat' && p.snap.pending.seat === ME);
  p.send(ME, { kind: 'answer', seat: ME, answer: MINE.map((n) => p.real(0, n)) } as RulesAction);
  const first = () => p.snap.overlay.combat?.attackers.find((x) => x.iid === p.real(0, 'Bear 0'));
  p.until(() => first()?.blockedBy?.length === 2 && !p.snap.pending && p.snap.stack.priority === ME, (seat) => {
    const q = p.t.question as unknown as { kind: string; options: string[]; text: string }, pick = (re: RegExp) => Math.max(0, q.options.findIndex((o) => re.test(o)));
    if (seat === ME) return q.options.some((o) => /Split/.test(o)) ? pick(/Split/) : pick(new RegExp(p.t.t.players[q.text.includes('Bear 2') ? 2 : 1].name));
    if (seat !== 1) return [];
    return q.kind === 'choose_objects' ? [p.real(1, 'Wolf 0'), p.real(1, 'Wolf 1')] : pick(/^Bear 0/);
  });
  await pass(4000);
  return p;
}
/** `seat` casts Test Murder at this card; `resolve`: and it resolves. */
function murder(p: P, seat: number, target: string, resolve = false, card = 'Test Murder') {
  p.until(() => !p.snap.pending && p.snap.stack.priority === seat);
  p.send(seat, { kind: 'cast', seat, iid: p.real(seat, card, 'hand') } as RulesAction);
  for (let i = 0; i < 4 && p.snap.pending?.seat === seat; i++) p.send(seat, { kind: 'answer', seat, answer: p.t.question?.kind === 'choose_option' ? 0 : [target] } as unknown as RulesAction);
  expect(p.snap.stack.items).toHaveLength(1);
  p.until(() => (resolve ? !p.snap.stack.items.length : p.snap.stack.priority === ME));
}
interface R { x: number; y: number; w: number; h: number }
const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style) as { left: number; top: number; width: number; height: number; opacity?: number };
const picture = (id: string): R => { const s = styleOf(id); return { x: s.left + s.width / 2, y: s.top + s.height / 2, w: s.width, h: s.height }; };
/** A card of the lane, as it is drawn: Standing's scaled box. */
const inLane = (id: string): R => { const g = screen.getByTestId(`stage-card-${id}`, { includeHiddenElements: true }), s = styleOf(`stage-card-${id}`), w = (g.props as { at: { scale: number } }).at.scale * laneW(); return { x: s.left + w / 2, y: s.top + (w * CARD_RATIO) / 2, w, h: w * CARD_RATIO }; };
const laneW = () => 40 * 1.7;
const near = (a: R, b: R) => { expect(Math.abs(a.x - b.x)).toBeLessThan(1); expect(Math.abs(a.y - b.y)).toBeLessThan(1); };
const covers = (a: R, b: R) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1;
const wideNow = () => [1, 2, 3].find((s) => screen.queryByTestId(`lane-name-${s}`)?.props.accessibilityState.selected) ?? null;
const others = (p: P, not: string) => p.shown.players.flatMap((q) => q.zones.battlefield).filter((x) => x !== not && screen.queryByTestId(`stage-card-${x}`)).map(inLane);

it('a spell at an attacker of yours: it is lit in the lane, where it stands', async () => {
  const p = await fight(), bear = p.seen(0, 'Bear 0');
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1200);
  near(picture(`show-hit-${bear}`), inLane(bear));
});

it('an attacker that dies: the total it was part of changes as its death is seen, not before', async () => {
  const p = await fight(), sum = () => screen.queryAllByTestId(/^lane-(total|all)-/).map((n) => JSON.stringify(within(n).queryAllByText(/^\d+$/).map((x) => x.props.children))).join();
  const was = sum();
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1200);
  p.until(() => !p.snap.stack.items.length);
  await pass(100);
  expect(sum()).toBe(was);
  await pass(600);
  expect(sum()).not.toBe(was);
  expect(screen.getByTestId('show-stage')).toBeTruthy();
});

it.each([0, 1])('an attacker that dies: those that blocked it leave in the same drawing its number goes in (phone of seat %i)', async (seat) => {
  const p = await fight(seat), bear = p.seen(seat ? 1 : 0, 'Bear 0'), wolves = ['Wolf 0', 'Wolf 1'].map((n) => p.seen(seat ? 0 : 1, n)), stood = wolves.map(inLane);
  const sum = () => screen.queryAllByTestId(/^lane-(total|all)-/).map((n) => JSON.stringify(within(n).queryAllByText(/^\d+$/).map((x) => x.props.children))).join(), was = sum();
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1200);
  p.until(() => !p.snap.stack.items.length);
  const there = () => wolves.every((id, i) => { const g = screen.queryByTestId(`stage-card-${id}`); return !!g && Math.abs(inLane(id).x - stood[i].x) < 1 && Math.abs(inLane(id).y - stood[i].y) < 1; });
  const went: [boolean, boolean][] = [];
  for (let i = 0; i < 30; i++) { went.push([there(), sum() === was]); if (!went[went.length - 1][1]) break; await pass(50); }
  expect(went.length).toBeGreaterThan(3);
  expect(went.filter(([stands, same]) => stands !== same)).toEqual([]);
  for (let i = 0; i < 5; i++) await pass(1000);
  expect(screen.queryByTestId(`show-dead-${bear}`)).toBeNull();
  expect(there()).toBe(false);
});

/** What one creature's numbers were on the show's card, one after another, while it was up. */
async function numbersOf(id: string, ms: number) {
  const said: string[] = [];
  for (let i = 0; i < ms; i += 50) {
    await pass(50);
    const at = screen.queryByTestId(`show-hit-${id}`), n = at && within(at).queryAllByText(/^\d+\/\d+$/).map((x) => [x.props.children].flat().join('')).join();
    if (n && n !== said[said.length - 1]) said.push(n);
  }
  return said;
}
it('one that lives of a spell nobody was stopped for: the table has shown its new number, the show never puts the old one back', async () => {
  const p = await fight(), wolf = p.seen(1, 'Wolf 2');
  murder(p, 0, p.real(1, 'Wolf 2'), true, 'Test Growth');
  for (let i = 0; i < 5; i++) await pass(1000);
  murder(p, 0, '', true, 'Test Sweep');
  expect(await numbersOf(wolf, 3000)).toEqual(['5/3']);
});

it.each(['up', 'on its way in', 'under a finger'])('…stopped for it, the show %s as it resolves: one change, never back', async (how) => {
  const p = await fight(), bear = p.seen(0, 'Bear 0');
  murder(p, 1, p.real(0, 'Bear 0'), false, 'Test Bolt');
  if (how !== 'on its way in') { await pass(1200); expect(await numbersOf(bear, 50)).toEqual(['2/2']); }
  if (how === 'under a finger') {
    act(() => { for (let n: ReturnType<typeof screen.getByTestId> | null = screen.getByTestId('table-wrap'); n; n = n.parent) if (typeof n.type === 'string') (n.props as { onTouchStart?: (e: unknown) => void }).onTouchStart?.({ nativeEvent: { touches: [{}], pageX: 5, pageY: 5 } }); });
    await pass(100);
  }
  p.until(() => !p.snap.stack.items.length);
  expect(await numbersOf(bear, 3000)).toEqual(how === 'up' ? ['2/2', '2/1'] : ['2/1']);
});

it('a creature of theirs that does not fight: it is lit in its small picture', async () => {
  const p = await fight(), wolf = p.seen(1, 'Wolf 2');
  murder(p, 2, p.real(1, 'Wolf 2'));
  await pass(1200);
  near(picture(`show-hit-${wolf}`), inLane(wolf));
});

it('a blocker that dies: shown where it stood, under its attacker, and over nobody', async () => {
  const p = await fight(), wolf = p.seen(1, 'Wolf 0'), stood = inLane(wolf);
  const mate = p.seen(1, 'Wolf 1'), was = inLane(mate);
  murder(p, 0, p.real(1, 'Wolf 0'), true);
  await pass(1200);
  const at = picture(`show-dead-${wolf}`);
  near(at, stood);
  expect(others(p, wolf).filter((o) => covers(at, o))).toEqual([]);
  // The other blocker stays where it is until that was told; then it closes up.
  near(inLane(mate), was);
  for (let i = 0; i < 5; i++) await pass(1000);
  expect(screen.queryByTestId(`show-dead-${wolf}`)).toBeNull();
  expect(inLane(mate).x).not.toBeCloseTo(was.x, 0);
});

it.each([1, 2])('one side wide (%i): lit where it is drawn; out of sight, everybody comes back for it', async (seat) => {
  const p = await fight(), bear = p.seen(0, 'Bear 0');
  fireEvent.press(screen.getByTestId(`lane-side-${seat}`));
  await pass(1000);
  expect(wideNow()).toBe(seat);
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1200);
  expect(wideNow()).toBe(seat === 1 ? 1 : null);
  expect(styleOf(`stage-card-${bear}`).opacity).toBe(1);
  near(picture(`show-hit-${bear}`), inLane(bear));
});

it.each([1, 2])('a blocker dies with a side wide (%i)', async (seat) => {
  const p = await fight(), wolf = p.seen(1, 'Wolf 0'), stood = inLane(wolf);
  fireEvent.press(screen.getByTestId(`lane-side-${seat}`));
  await pass(1000);
  const wide = seat === 1 ? inLane(wolf) : stood;
  murder(p, 0, p.real(1, 'Wolf 0'), true);
  await pass(1200);
  expect(wideNow()).toBe(seat === 1 ? 1 : null);
  const at = picture(`show-dead-${wolf}`);
  near(at, wide);
  expect(others(p, wolf).filter((o) => covers(at, o)).length).toBe(0);
});

it('"Whole table": whoever fights is at home, and is lit there', async () => {
  const p = await fight(), bear = p.seen(0, 'Bear 0'), lane = inLane(bear);
  fireEvent.press(screen.getByTestId('whole-table'));
  await pass(1500);
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(2500);
  const at = picture(`show-hit-${bear}`);
  expect(at.y).toBeGreaterThan(lane.y + lane.h / 2);
});

it('the lane closed since: on their board again', async () => {
  const p = await fight(), wolf = p.seen(1, 'Wolf 2'), lane = inLane(wolf);
  p.until(() => !p.snap.overlay.combat && !p.snap.pending, () => { const q = p.t.question as { all?: { preset: number[] }[]; preset?: number[] }; return q.all?.map((x) => x.preset) ?? q.preset ?? []; });
  // (The blow, then the close: second by second, so that each is drawn.)
  for (let i = 0; i < 6; i++) await pass(1000);
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  murder(p, 2, p.real(1, 'Wolf 2'));
  await pass(1500);
  const at = picture(`show-hit-${wolf}`);
  expect(Math.hypot(at.x - lane.x, at.y - lane.y)).toBeGreaterThan(5);
});

it('the show costs the table nothing: no card of the lane or the boards is drawn again as it begins', async () => {
  const p = await fight();
  murder(p, 1, p.real(0, 'Bear 0'));
  // (Counted once the time has passed: `drawn` itself only sees what happens at once.)
  drawn(() => {});
  await pass(1200);
  const all = seen();
  expect(all.of('ShowStage')).toBeGreaterThan(0);
  expect(['LightCard', 'FieldCard', 'Mat', 'TableBoard'].map((n) => [n, all.of(n)])).toEqual([['LightCard', 0], ['FieldCard', 0], ['Mat', 0], ['TableBoard', 0]]);
});

it('the board a list: there is no lane to look in, and the show stays away', async () => {
  mockStore.set('table_board_as_list', '1');
  const p = await fight();
  expect(screen.getByTestId('board-list')).toBeTruthy();
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1500);
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  expect(screen.queryByTestId(`show-hit-${p.seen(0, 'Bear 0')}`)).toBeNull();
});

it('the show off: a wide side stays wide, whatever a spell is aimed at and whoever dies out of sight', async () => {
  mockMode.now = 'off';
  const p = await fight();
  fireEvent.press(screen.getByTestId('lane-side-2'));
  await pass(1000);
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1200);
  expect(wideNow()).toBe(2);
  p.until(() => !p.snap.stack.items.length);
  await pass(1200);
  expect(p.seen(0, 'Bear 0')).toBeUndefined();
  expect(wideNow()).toBe(2);
});

it.each([
  ['the last of your attackers at a player', 0, 'Bear 2'], ['one of two attackers at a player', 0, 'Bear 1'],
  ['a blocked attacker', 0, 'Bear 0'], ['a creature of hers that does not fight', 1, 'Wolf 2'], ['another player\'s', 3, 'Wolf 1'],
])('%s dies: shown exactly where it stood, and nobody closes up into it meanwhile', async (_what, seat, name) => {
  const p = await fight(), id = p.seen(seat, name), stood = inLane(id);
  const fights = [p.seen(0, 'Bear 0'), p.seen(0, 'Bear 1'), p.seen(0, 'Bear 2'), p.seen(1, 'Wolf 0')].filter((x) => x !== id && (name !== 'Bear 0' || x !== p.seen(1, 'Wolf 0'))), were = fights.map(inLane);
  murder(p, 0, p.real(seat, name), true);
  await pass(1200);
  const at = picture(`show-dead-${id}`);
  near(at, stood);
  fights.forEach((x, i) => near(inLane(x), were[i]));
  expect(others(p, id).filter((o) => covers(at, o))).toEqual([]);
});

it('a touch cuts it short: the others close up at once; with the show off they never waited', async () => {
  for (const mode of ['all', 'off']) {
    mockMode.now = mode;
    const p = await fight(), mate = p.seen(0, 'Bear 0'), was = inLane(mate);
    murder(p, 0, p.real(0, 'Bear 1'), true);
    await pass(1200);
    if (mode === 'all') {
      near(inLane(mate), was);
      // (A finger comes down: everybody over the table hears of it.)
      act(() => { for (let n: ReturnType<typeof screen.getByTestId> | null = screen.getByTestId('table-wrap'); n; n = n.parent) if (typeof n.type === 'string') (n.props as { onTouchStart?: (e: unknown) => void }).onTouchStart?.({ nativeEvent: { touches: [{}], pageX: 5, pageY: 5 } }); });
      await pass(100);
    }
    expect([mode, Math.abs(inLane(mate).x - was.x) > 5]).toEqual([mode, true]);
    screen.unmount();
  }
});

it.each(['Bear 0', 'Bear 2'])('the combat ends while a place is still held: the lane closes as ever, and %s closes up once at most (Bear 2 lives, and walks home)', async (name) => {
  const p = await fight(), mate = p.seen(0, name), stood = inLane(mate);
  murder(p, 0, p.real(0, 'Bear 1'), true);
  await pass(300);
  near(inLane(mate), stood);
  p.until(() => !p.snap.overlay.combat && !p.snap.pending, () => { const q = p.t.question as { all?: { preset: number[] }[]; preset?: number[] }; return q.all?.map((x) => x.preset) ?? q.preset ?? []; });
  // Where it is on its way to, every 100 ms, for as long as the lane is there.
  const went: number[] = [Math.round(stood.x)];
  for (let i = 0; i < 80; i++) {
    await pass(100);
    if (!screen.queryByTestId('combat-lane')) break;
    if (!screen.queryByTestId(`stage-card-${mate}`)) continue;
    const x = Math.round(inLane(mate).x);
    if (x !== went[went.length - 1]) went.push(x);
  }
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  // (Closing up once, then home.)
  expect({ went, ok: went.length <= (name === 'Bear 2' ? 3 : 2) }).toEqual({ went, ok: true });
  expect(p.shown.players[0].zones.battlefield.includes(mate)).toBe(name === 'Bear 2');
});

/** Everything of the table that is not the show's own: none of it is drawn when the show comes or goes. */
const TABLE = ['TableBoard', 'Table', 'BoardPane', 'TableViewport', 'Mat', 'FieldCard', 'LightCard', 'DraggableCard', 'PlayersRow', 'EventLine', 'CombatPanel'];
const tableDrawn = () => { const n = seen(); return Object.fromEntries(TABLE.filter((x) => n.of(x)).map((x) => [x, n.of(x)])); };

it.each(['no combat', 'the lane open'])('BUDGET, %s: entering draws nothing of the table, leaving only the board a card left, once', async (where) => {
  let p: P;
  if (where === 'no combat') { p = phone(); await p.settle(); await pass(1000); } else p = await fight();
  murder(p, 1, p.real(0, 'Bear 0'));
  const id = p.seen(0, 'Bear 0');
  drawn(() => {});
  await pass(1200);
  expect(screen.getByTestId(`show-hit-${id}`)).toBeTruthy();
  expect(tableDrawn()).toEqual({});
  // It resolves. (The news itself draws the table, the show's coming does not; the event line says its own a second later.)
  p.until(() => !p.snap.stack.items.length);
  const news = tableDrawn().LightCard ?? 0;
  drawn(() => {});
  await pass(900);
  expect(screen.getByTestId(`show-dead-${id}`)).toBeTruthy();
  // (In the lane its two blockers turn into small pictures now, as its death is seen, where they did with the news: those two cards, no more than before in all.)
  expect(tableDrawn()).toEqual(where === 'no combat' ? {} : { LightCard: 2 });
  if (where !== 'no combat') expect(news + 2).toBeLessThanOrEqual(4);
  await pass(900);
  drawn(() => {});
  for (let i = 0; i < 12; i++) await pass(250);
  expect(screen.queryByTestId(`show-dead-${id}`)).toBeNull();
  // (In the lane the others now close up into the held place, laneHold.ts: the lane moves them, no card in it is drawn.)
  const { DraggableCard: moved = 0, ...rest } = tableDrawn();
  // (And the board the card left closes up behind it: that one alone, once.)
  expect(rest).toEqual({ BoardPane: 1, TableViewport: 1, Mat: 1 });
  expect(moved).toBeLessThanOrEqual(where === 'no combat' ? 0 : p.shown.players[0].zones.battlefield.length);
});

/** Where a card's place on its board is, and the small pictures of one. */
const slot = (iid: string) => { const s = StyleSheet.flatten(screen.getByTestId(`slot-${iid}`).props.style) as { left?: number; top?: number }, p = screen.getByTestId(`slot-${iid}`).props as { x?: number; y?: number }; return [p.x ?? s.left, p.y ?? s.top]; };

it('a creature of yours dies, no combat: the others stay where they lay until it was told, then that board alone is drawn, once', async () => {
  const p = phone();
  await p.settle();
  await pass(1000);
  murder(p, 1, p.real(0, 'Bear 0'));
  await pass(1200);
  const mates = [p.seen(0, 'Bear 1'), p.seen(0, 'Bear 2')], were = mates.map(slot);
  p.until(() => !p.snap.stack.items.length);
  expect(mates.map(slot)).toEqual(were);
  await pass(1200);
  expect(mates.map(slot)).toEqual(were);
  drawn(() => {});
  for (let i = 0; i < 12; i++) await pass(250);
  expect(mates.map(slot)).not.toEqual(were);
  // (The line under the table goes on to its own next words meanwhile.)
  const { EventLine: _own, ...board } = tableDrawn();
  expect(board).toEqual({ BoardPane: 1, TableViewport: 1, Mat: 1 });
});

it('BUDGET, nobody left the table: leaving draws nothing of it', async () => {
  const p = phone();
  await p.settle();
  await pass(1000);
  p.until(() => !p.snap.pending && p.snap.stack.priority === 1);
  p.send(1, { kind: 'cast', seat: 1, iid: p.real(1, 'Test Balm', 'hand') } as RulesAction);
  p.until(() => p.snap.stack.priority === ME);
  await pass(1200);
  p.until(() => !p.snap.stack.items.length);
  await pass(900);
  expect(screen.getByTestId('show-n1')).toBeTruthy();
  drawn(() => {});
  for (let i = 0; i < 12; i++) await pass(250);
  expect(screen.queryByTestId('show-n1')).toBeNull();
  const { EventLine: _own, ...rest } = tableDrawn();
  expect(rest).toEqual({});
});

it('the show off: they close up with the news, as ever', async () => {
  mockMode.now = 'off';
  const p = phone();
  await p.settle();
  await pass(1000);
  const mates = [p.seen(0, 'Bear 1'), p.seen(0, 'Bear 2')], were = mates.map(slot);
  murder(p, 1, p.real(0, 'Bear 0'), true);
  expect(mates.map(slot)).not.toEqual(were);
});

it('a small board of theirs: the place of the one that died stays, empty, until it was told', async () => {
  const p = phone();
  await p.settle();
  await pass(1000);
  const small = [1, 2, 3].find((s) => screen.queryByTestId(`glance-${s}`))!, id = p.seen(small, 'Wolf 0');
  murder(p, 0, p.real(small, 'Wolf 0'), true);
  await pass(900);
  // (Its picture, which stood there until the show's copy covered it, is out of sight; its place is kept.)
  expect(StyleSheet.flatten(screen.getByTestId(`tile-${id}`, { includeHiddenElements: true }).props.style)).toMatchObject({ opacity: 0 });
  for (let i = 0; i < 14; i++) await pass(250);
  expect(screen.queryByTestId(`tile-${id}`, { includeHiddenElements: true })).toBeNull();
});

describe('one story, from the stop to its result', () => {
  // (The stand-in for the native driver never moves a value: here they are driven where a test can read them.)
  const timing = Animated.timing;
  beforeEach(() => { jest.spyOn(Animated, 'timing').mockImplementation((v, c) => timing(v, { ...c, useNativeDriver: false })); });
  afterEach(() => { (Animated.timing as unknown as jest.SpyInstance).mockRestore(); });
  const drawnAs = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style) as unknown as { opacity: number; transform: Record<string, number>[] };
  const start = async () => { const p = phone(); await p.settle(); await pass(1000); return p; };
  const spell = () => screen.queryByTestId(/^show-spell-/);
  const touch = (id: string) => act(() => { for (let n: ReturnType<typeof screen.getByTestId> | null = screen.getByTestId(id); n; n = n.parent) if (typeof n.type === 'string') (n.props as { onTouchStart?: (e: unknown) => void }).onTouchStart?.({ nativeEvent: { touches: [{}], pageX: 5, pageY: 5 } }); });
  const lift = (id: string) => act(() => { for (let n: ReturnType<typeof screen.getByTestId> | null = screen.getByTestId(id); n; n = n.parent) if (typeof n.type === 'string') (n.props as { onTouchEnd?: (e: unknown) => void }).onTouchEnd?.({ nativeEvent: { touches: [], pageX: 5, pageY: 5 } }); });
  const opacity = () => drawnAs('show-stage').opacity;

  it('the stop: the table dims under the spell, the card and the words; the reason is in the line under the table', async () => {
    const p = await start(), bear = p.seen(0, 'Bear 0');
    murder(p, 1, p.real(0, 'Bear 0'));
    await pass(1200);
    expect(drawnAs('show-dim').opacity).toBeCloseTo(0.62);
    // Arrived: in its place, at its size.
    const at = drawnAs(spell()!.props.testID as string);
    expect(at.opacity).toBe(1);
    expect(at.transform.map((t) => Object.values(t)[0])).toEqual([0, 0, 1]);
    expect(screen.getByTestId(`show-hit-${bear}`)).toBeTruthy();
    expect(screen.getByTestId('show-aim')).toHaveTextContent(/^\S+'s Test Murder will destroy your Bear 0$/);
    expect(screen.getByText(/Stopped for you: it targets your card/)).toBeTruthy();
  });

  it('you pass and it resolves: the same spell in the same place tells it, then goes', async () => {
    const p = await start(), bear = p.seen(0, 'Bear 0');
    murder(p, 1, p.real(0, 'Bear 0'));
    await pass(1200);
    const was = spell()!.props.testID, place = styleOf(was);
    p.until(() => !p.snap.stack.items.length);
    await pass(600);
    expect(styleOf(was).left).toBe(place.left);
    expect(screen.getByTestId(`show-dead-${bear}`)).toBeTruthy();
    expect(screen.getByTestId('show-words')).toHaveTextContent(/Bear 0 dies/);
    await pass(2200);
    expect(screen.queryByTestId('show-stage')).toBeNull();
  });

  it('the others still think: it stays 1.5 s after your pass, goes back, and comes again with the result', async () => {
    const p = await start(), bear = p.seen(0, 'Bear 0');
    // (Hers comes to you first: two more are to pass after you.)
    murder(p, 3, p.real(0, 'Bear 0'));
    await pass(1200);
    p.send(ME, { kind: 'pass', seat: ME });
    expect(p.snap.stack.items).toHaveLength(1);
    await pass(1300);
    expect(spell()).toBeTruthy();
    await pass(1000);
    expect(spell()).toBeNull();
    p.until(() => !p.snap.stack.items.length);
    await pass(1500);
    expect(spell()).toBeTruthy();
    expect(screen.getByTestId(`show-dead-${bear}`)).toBeTruthy();
  });

  it('a finger on the table hides it, and it is back where it was 0.9 s after; one on the buttons does not', async () => {
    const p = await start();
    murder(p, 1, p.real(0, 'Bear 0'));
    await pass(1200);
    touch('bottom-bar');
    lift('bottom-bar');
    await pass(100);
    expect(opacity()).toBe(1);
    touch('table-wrap');
    await pass(100);
    expect(opacity()).toBe(0);
    lift('table-wrap');
    await pass(700);
    expect(opacity()).toBe(0);
    await pass(300);
    // Coming back: it fades in where it stands, with no second travel.
    expect(opacity()).toBeLessThan(1);
    expect(drawnAs(spell()!.props.testID as string).transform.map((t) => Object.values(t)[0])).toEqual([0, 0, 1]);
    await pass(400);
    expect(opacity()).toBe(1);
  });

  it('a finger on the table ends a result at once', async () => {
    const p = await start();
    murder(p, 1, p.real(0, 'Bear 0'));
    await pass(1200);
    p.until(() => !p.snap.stack.items.length);
    await pass(600);
    touch('table-wrap');
    await pass(100);
    expect(screen.queryByTestId('show-stage')).toBeNull();
  });

  it.each([['Test Recall', true, null], ['Test Bolt', true, null], ['Test Growth', false, 'show-mark-good'], ['Test Dull', true, null], ['Test Wither', true, 'show-mark-dies'], ['Test Murder', true, 'show-mark-dies']])('%s at your creature: harm has the red edge (%s), and its mark is %s', async (card, harm, mark) => {
    const p = await start(), bear = p.seen(0, 'Bear 0');
    murder(p, 1, p.real(0, 'Bear 0'), false, card);
    await pass(1200);
    expect(!!screen.queryByTestId(`show-edge-${bear}`)).toBe(harm);
    expect(screen.queryAllByTestId(/^show-mark-/).map((n) => n.props.testID)).toEqual(mark ? [mark] : []);
  });

  it.each([[ME, 1, 'Wolf 0'], [1, ME, 'Bear 0']])('a spell nobody was stopped for (seat %i\'s): the same story, and no longer than it took before', async (by, of, name) => {
    const p = await start(), id = p.seen(of, name);
    act(() => { murder(p, by, p.real(of, name), true); });
    await pass(1200);
    expect(screen.getByTestId('show-dim')).toBeTruthy();
    expect(spell()).toBeTruthy();
    expect(screen.getByTestId(`show-dead-${id}`)).toBeTruthy();
    await pass(1700);
    expect(screen.queryByTestId('show-stage')).toBeNull();
  });

  it('BUDGET, its whole time: a spell nobody was stopped for is told in no more than it took before the story (2700 ms), counted from the news to the line under the table gone again', async () => {
    const p = await start(), frame = 1000 / 60;
    // (Whatever a step waits for a measurement or a drawing is in the sum: three frames each time.)
    // (In Ana's turn: once it has resolved the game waits for her, and nothing else has the line.)
    p.until(() => p.t.t.activeSeat === 1 && p.t.t.step === 'main1' && p.snap.stack.priority === 1 && !p.snap.pending, () => { const q = p.t.question as { among?: string[]; min?: number }; return q.among?.slice(0, q.min ?? 0) ?? 0; });
    await pass(12000);
    mockSlow.ms = 50;
    // (Cast, with its line under the table; you are not asked: the next table this phone hears of has it resolved.)
    p.send(1, { kind: 'cast', seat: 1, iid: p.real(1, 'Test Murder', 'hand') } as RulesAction);
    for (let i = 0; i < 4 && p.snap.pending?.seat === 1; i++) p.send(1, { kind: 'answer', seat: 1, answer: p.t.question?.kind === 'choose_option' ? 0 : [p.real(0, 'Bear 0')] } as unknown as RulesAction);
    await pass(1000);
    expect(screen.queryByTestId('board-show')).toBeNull();
    expect(screen.getByTestId('event-stack-item')).toBeTruthy();
    const t0 = Date.now();
    act(() => { p.until(() => !p.snap.stack.items.length); });
    let seenIt = 0, over = 0;
    while (!over && Date.now() - t0 < 4000) { await act(async () => { await jest.advanceTimersByTimeAsync(frame); }); const on = !!screen.queryByTestId('board-show') || !!screen.queryByTestId('event-line'); if (on) seenIt++; else if (seenIt) over = Date.now() - t0; }
    // (Before: 300 to settle, 2200 to read and 170 to go, and its own frames between them.)
    expect(over).toBeGreaterThan(2400);
    expect(over).toBeLessThanOrEqual(2700);
  });

  it('the line under the table stays up for as long as the result is told, then goes down', async () => {
    const p = await start();
    murder(p, 1, p.real(0, 'Bear 0'));
    await pass(1200);
    p.until(() => !p.snap.stack.items.length);
    let told = 0;
    for (let i = 0; i < 40 && screen.queryByTestId('show-stage'); i++) { await pass(100); if (screen.queryByTestId('show-stage')) { told++; expect(screen.getByTestId('event-line')).toBeTruthy(); } }
    expect(told).toBeGreaterThan(10);
    await pass(6000);
    expect(screen.queryByTestId('event-stack-item')).toBeNull();
  });

  it.each([['Test Recall', 'left', 'Bear 0 returns to its owner\'s hand'], ['Test Bolt', 'hit', 'Bear 0 takes 1 damage'], ['Test Growth', 'hit', 'Bear 0 gets +3/+3'], ['Test Dull', 'hit', 'Bear 0 gets −1/−0'], ['Test Freeze', 'hit', 'Bear 0 is tapped'], ['Test Exile', 'left', 'Bear 0 is exiled'], ['Test Wings', 'hit', null]])('%s resolves: the same picture tells what came of it, with one line to the card', async (card, now, says) => {
    const p = await start(), bear = p.seen(0, 'Bear 0');
    murder(p, 1, p.real(0, 'Bear 0'), false, card);
    await pass(1200);
    expect(screen.queryAllByTestId('spell-arrow')).toHaveLength(0);
    p.until(() => !p.snap.stack.items.length);
    await pass(600);
    expect(screen.getByTestId(`show-${now}-${bear}`)).toBeTruthy();
    expect(screen.getAllByTestId('spell-arrow')).toHaveLength(1);
    // (Never what it was going to do, once it has.)
    expect(screen.queryByTestId('show-aim')).toBeNull();
    if (says) expect(screen.getByTestId('show-words')).toHaveTextContent(new RegExp(`${says.replace(/\+/g, '\\+')}$`)); else expect(screen.queryByTestId('show-words')).toBeNull();
    await pass(2200);
    expect(screen.queryByTestId('show-stage')).toBeNull();
  });

  it('bounced to your hand: the hand takes the card as it arrives, not before', async () => {
    const p = await start();
    murder(p, 1, p.real(0, 'Bear 0'), false, 'Test Recall');
    await pass(1200);
    const count = () => Number(/(\d+)/.exec(within(screen.getByTestId('hand-row')).getByText(/^Hand · \d+$/).props.children as string)![1]), had = count();
    p.until(() => !p.snap.stack.items.length);
    expect(count()).toBe(had);
    await pass(400);
    expect(count()).toBe(had);
    // (It lands 330 after, and is as good as there 230 later: the picture is still up, and fades.)
    await pass(300);
    expect(count()).toBe(had + 1);
    expect(screen.getByTestId('show-stage')).toBeTruthy();
  });

  it('a finger while it is on its way: the hand has it at once', async () => {
    const p = await start();
    murder(p, 1, p.real(0, 'Bear 0'), false, 'Test Recall');
    await pass(1200);
    const n = screen.getByTestId('hand-arc').children.length;
    p.until(() => !p.snap.stack.items.length);
    await pass(300);
    expect(screen.getByTestId('hand-arc').children).toHaveLength(n);
    touch('table-wrap');
    await pass(100);
    expect(screen.getByTestId('hand-arc').children).toHaveLength(n + 1);
  });

  it('words of two lines: spell and plate go up together, and the plate stays 8 over the gold line', async () => {
    const p = await start();
    murder(p, 1, p.real(0, 'Bear 0'));
    await pass(1200);
    const plate = screen.getByTestId('show-aim').parent!.parent!.parent!, top = () => drawnAs('show-lift').transform[0].translateY;
    expect(top()).toBe(0);
    let n: typeof plate | null = screen.getByTestId('show-aim');
    while (n && !n.props.onLayout) n = n.parent;
    const laidOut = (height: number) => act(() => { (n!.props.onLayout as (e: unknown) => void)({ nativeEvent: { layout: { height, width: 359, x: 0, y: 0 } } }); });
    laidOut(31);
    await pass(300);
    const one = top();
    laidOut(48);
    await pass(300);
    expect(top()).toBeLessThanOrEqual(one);
    // (One place: not down again when the next words are shorter.)
    const two = top();
    laidOut(31);
    await pass(300);
    expect(top()).toBe(two);
  });

  it('reduce motion: nothing travels or grows, the same picture fades in', async () => {
    mockCalm.on = true;
    const p = await start(), bear = p.seen(0, 'Bear 0');
    murder(p, 1, p.real(0, 'Bear 0'), false, 'Test Recall');
    await pass(700);
    expect(drawnAs(spell()!.props.testID as string)).toMatchObject({ opacity: 1, transform: [] });
    p.until(() => !p.snap.stack.items.length);
    await pass(500);
    expect(screen.getByTestId(`show-left-${bear}`)).toBeTruthy();
    expect(drawnAs(`show-left-${bear}`).transform).toEqual([{ scale: 1.2 }]);
    // (Its arrow too: whole where it goes, bowArrows.tsx `calm`.)
    expect(screen.queryAllByTestId('spell-arrow')).toHaveLength(1);
  });

  it('BUDGET, the show itself: few drawings from its start to its end, and every motion on the native driver', async () => {
    (Animated.timing as unknown as jest.SpyInstance).mockRestore();
    const p = await start(), moves = jest.spyOn(Animated, 'timing');
    drawn(() => {});
    murder(p, 1, p.real(0, 'Bear 0'));
    drawn(() => {});
    await pass(1200);
    const first = seen().of('ShowStage');
    p.until(() => !p.snap.stack.items.length);
    drawn(() => {});
    await pass(3000);
    // In: its frame, its picture, "arrived". The result: said, placed, landed, leaving (the news and the line's height may each add one).
    expect(first).toBeLessThanOrEqual(5);
    expect(seen().of('ShowStage')).toBeLessThanOrEqual(8);
    expect(moves.mock.calls.length).toBeGreaterThan(5);
    expect(moves.mock.calls.every(([, c]) => c.useNativeDriver)).toBe(true);
  });
});
