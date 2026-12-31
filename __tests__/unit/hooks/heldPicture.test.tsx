/**
 * A card that a result nobody was stopped for took off the table is drawn where it lay until the show's own copy covers it
 * (rowHold.ts `ghosts`, laneHold.ts `pictured`): on the real table screen with the real engine, frame by frame.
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
import { CARD_W } from '@/components/table/tableSizes';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { rngOf } from '@/rules/ai/types';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { defOf, JudgeTable, type Spec } from '../rules/judgeSimTable';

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
  'Test Sword': ['Artifact — Equipment', '{0}', null, ''],
  'Test Hide': ['Enchantment — Aura', '{0}', null, ''],
};
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone(/** Before anybody sees it: more on every battlefield, and what is done to it. */ first?: { field?: string[]; does?: (t: JudgeTable) => void }) {
  for (const id of Object.keys(mockTaps)) delete mockTaps[id];
  const t = new JudgeTable(CARDS, [0, 1, 2, 3].map((seat) => ({ battlefield: [...(seat ? HERS : MINE), 'Forest', 'Forest', ...(first?.field ?? [])], hand: ['Test Murder', 'Test Balm', 'Test Recall', 'Test Growth', 'Test Wither', 'Test Dull', 'Test Bolt', 'Test Freeze', 'Test Exile', 'Test Wings', 'Test Sweep', 'Forest'] })));
  first?.does?.(t);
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
      const m = messages.get(ME);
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
async function fight(more?: Parameters<typeof phone>[0]) {
  const p = phone(more);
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
/** Everything of the table that is not the show's own: none of it is drawn when the show comes or goes. */
const TABLE = ['TableBoard', 'Table', 'BoardPane', 'TableViewport', 'Mat', 'FieldCard', 'LightCard', 'DraggableCard', 'PlayersRow', 'EventLine', 'CombatPanel'];
const tableDrawn = () => { const n = seen(); return Object.fromEntries(TABLE.filter((x) => n.of(x)).map((x) => [x, n.of(x)])); };


const find = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
const style = (id: string) => StyleSheet.flatten(find(id)!.props.style) as { opacity?: number; left: number; top: number };
/** Where its place on the large board is. */
const slot = (id: string) => { const s = style(`slot-${id}`); return [s.left, s.top]; };
const onTable = (id: string) => [`slot-${id}`, `tile-${id}`].some((x) => !!find(x) && style(x).opacity !== 0);
const copied = (id: string) => !!(find(`show-hit-${id}`) ?? find(`show-dead-${id}`));
interface Seen { /** A frame with neither. */ hole: boolean; copy: number; off: number; /** It came back after it was let go of. */ back: boolean }
/** Every frame from the news until the show is over. */
async function watch(ids: string[], news: () => void): Promise<Record<string, Seen>> {
  await act(async () => { news(); });
  const at = Date.now(), out = Object.fromEntries(ids.map((i): [string, Seen] => [i, { hole: false, copy: -1, off: -1, back: false }]));
  for (let f = 0; f < 240; f++) {
    for (const i of ids) {
      const o = out[i], t = Date.now() - at, table = onTable(i);
      if (copied(i) && o.copy < 0) o.copy = t;
      if (!table && o.off < 0) o.off = t;
      if (table && o.off >= 0) o.back = true;
      if (!table && o.copy < 0) o.hole = true;
    }
    await act(async () => { await jest.advanceTimersByTimeAsync(1000 / 60); });
  }
  expect(find('show-stage')).toBeNull();
  return out;
}
/** There until the copy is whole (it takes `fade` for that), then gone for good. */
const whole = (o: Seen, fade: number = SHOW.fade) => { expect(o).toMatchObject({ hole: false, back: false }); expect(o.copy).toBeGreaterThan(250); expect(o.off).toBeGreaterThanOrEqual(o.copy + fade - 17); expect(o.off).toBeLessThan(o.copy + fade + 60); };
const start = async (first?: Parameters<typeof phone>[0]) => { const p = phone(first); await p.settle(); await pass(1500); return p; };
/** Cast by `by`, and nobody is asked: it resolves when this is called. */
const quiet = async (p: P, by: number, card: string, target?: string) => {
  p.until(() => !p.snap.pending && p.snap.stack.priority === by);
  p.send(by, { kind: 'cast', seat: by, iid: p.real(by, card, 'hand') } as RulesAction);
  for (let i = 0; i < 4 && p.snap.pending?.seat === by; i++) p.send(by, { kind: 'answer', seat: by, answer: p.t.question?.kind === 'choose_option' ? 0 : [target] } as unknown as RulesAction);
  return () => p.until(() => !p.snap.stack.items.length);
};

it.each([['one of yours', 1, ME, 'Bear 0'], ['one of theirs, their board large', ME, 1, 'Wolf 0'], ['one of theirs, a small board', ME, 2, 'Wolf 0']])('%s: never a frame without it', async (_what, by, of, name) => {
  const p = await start(), id = p.seen(of, name);
  expect(onTable(id)).toBe(true);
  whole((await watch([id], await quiet(p, by, 'Test Murder', p.real(of, name))))[id]);
  expect([find(`slot-${id}`), find(`tile-${id}`)]).toEqual([null, null]);
});

/** Where the show's copy of it was drawn, the first time it was: left, top, width. */
const copyAt = async (id: string) => {
  for (let f = 0; f < 60 && !copied(id); f++) await act(async () => { await jest.advanceTimersByTimeAsync(1000 / 60); });
  const s = StyleSheet.flatten((find(`show-hit-${id}`) ?? find(`show-dead-${id}`))!.props.style) as { left: number; top: number; width: number };
  return [s.left, s.top, s.width];
};
it.each([['nobody asked', false, false], ['asked for an instant, passed on at once (the automatic pass)', true, false], ['the same, less motion', true, true]])('%s: the copy comes up over the card, as large as it is', async (_what, asked, calm) => {
  mockCalm.on = calm;
  const p = await start(), id = p.seen(ME, 'Bear 0'), [left, top] = slot(id);
  if (asked) { await act(async () => { murder(p, 1, p.real(ME, 'Bear 0')); }); await act(async () => { p.until(() => !p.snap.stack.items.length); }); } else { const news = await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0')); await act(async () => { news(); }); }
  expect(p.shown.players[ME].zones.battlefield).not.toContain(id);
  // (Your board begins under the line, 256 down; the stand-in camera draws it at its own size.)
  expect(await copyAt(id)).toEqual([left, top + 256, CARD_W]);
});

it('only the picture: where it was, no taps, not read out; the graveyard has it at once', async () => {
  const p = await start(), id = p.seen(ME, 'Bear 0'), was = slot(id), news = await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0'));
  act(() => { news(); });
  expect(p.shown.players[ME].zones.battlefield).not.toContain(id);
  expect(p.shown.players[ME].zones.graveyard).toHaveLength(1);
  expect(find(`slot-${id}`)!.props.pointerEvents).toBe('none');
  expect(slot(id)).toEqual(was);
});

it('a sweep of everybody\'s: each of them', async () => {
  const p = await start(), ids = [...MINE.map((n) => p.seen(ME, n)), ...[1, 2, 3].flatMap((s) => HERS.map((n) => p.seen(s, n)))].filter(onTable);
  expect(ids.length).toBeGreaterThanOrEqual(8);
  for (const o of Object.values(await watch(ids, await quiet(p, 1, 'Test Sweep')))) { expect(o).toMatchObject({ back: false }); expect(o.off).toBeGreaterThan(SHOW.fade + 280); }
});

const elf = { ...defOf('Elf', ['Token Creature — Elf', null, ['1', '1'], '']), id: 'token:elf' };
const pile = (t: JudgeTable, count: number) => t.manual(ME, [{ type: 'token_create', seat: ME, def: elf, count } as never]);
it('a token of a pile: the pile is there all along, once, one less; the only one of its kind stays as any card does', async () => {
  for (const n of [3, 1]) {
    const p = await start({ does: (t) => pile(t, n) }), tokens = (t: TableState) => t.players[ME].zones.battlefield.filter((x) => t.cards[x].isToken), was = tokens(p.shown), head = was.find(onTable)!;
    const place = slot(head), news = await quiet(p, 1, 'Test Murder', tokens(p.t.t)[0]);
    act(() => { news(); });
    const left = was.filter(onTable);
    expect([left.length, slot(left[0])]).toEqual([1, place]);
    if (n > 1) expect(screen.getAllByText('×2').length).toBeGreaterThan(0);
    screen.unmount();
  }
});

it('its Equipment stays in play: drawn once, where it looked out from behind it, and can be tapped; its Aura goes with it', async () => {
  const p = await start({ field: ['Test Sword', 'Test Hide'], does: (t) => { t.manual(ME, ['Test Sword', 'Test Hide'].map((n) => ({ type: 'attach', seat: ME, iid: t.field(ME, n), to: t.field(ME, 'Bear 0') })) as never); } });
  const [id, sword, hide, mate] = ['Bear 0', 'Test Sword', 'Test Hide', 'Bear 1'].map((n) => p.seen(ME, n)), host = slot(id), were = slot(mate), from = style(`attached-${sword}`).top;
  const news = await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0'));
  act(() => { news(); });
  expect([!!find(`attached-${sword}`), !!find(`attached-${hide}`)]).toEqual([false, true]);
  expect(slot(sword)).toEqual([host[0], host[1] + from]);
  expect(find(`slot-${sword}`)!.props.pointerEvents).toBe('auto');
  // (Behind it, as it was; and nobody closed up.)
  const order = screen.getAllByTestId(/^slot-/, { includeHiddenElements: true }).map((n) => n.props.testID as string);
  expect(order.indexOf(`slot-${sword}`)).toBeLessThan(order.indexOf(`slot-${id}`));
  expect([slot(mate), onTable(id)]).toEqual([were, true]);
  whole((await watch([id], () => {}))[id]);
  expect([find(`slot-${id}`), !!find(`slot-${sword}`)]).toEqual([null, true]);
});

it('less motion: the same, by its shorter fade', async () => {
  mockCalm.on = true;
  const p = await start(), id = p.seen(ME, 'Bear 0');
  whole((await watch([id], await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0'))))[id], SHOW.still);
});

it('the lane open: one that fights is kept by the lane as ever, its empty seat shows nothing; one at home stays in its row', async () => {
  const p = await fight(), bear = p.seen(ME, 'Bear 0');
  murder(p, 1, p.real(ME, 'Bear 0'), true);
  expect([onTable(bear), !!find(`stage-card-${bear}`)]).toEqual([false, true]);
  screen.unmount();
  const q = await fight({ does: (t) => pile(t, 1) }), home = q.shown.players[ME].zones.battlefield.find((x) => q.shown.cards[x].isToken)!, real = q.t.t.players[ME].zones.battlefield.find((x) => q.t.t.cards[x].isToken)!;
  expect(onTable(home)).toBe(true);
  murder(q, 1, real, true);
  expect(onTable(home)).toBe(true);
  await pass(1200);
  expect(onTable(home)).toBe(false);
});

it('a spell you are stopped for: the show covers it already, and the table lets go with the news as ever', async () => {
  const p = await start(), id = p.seen(ME, 'Bear 0');
  murder(p, 1, p.real(ME, 'Bear 0'));
  await pass(1200);
  expect(copied(id)).toBe(true);
  act(() => { p.until(() => !p.snap.stack.items.length); });
  expect([onTable(id), copied(id)]).toEqual([false, true]);
});

it('told by nothing (the show off): gone with the news', async () => {
  mockMode.now = 'off';
  const p = await start(), id = p.seen(ME, 'Bear 0'), news = await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0'));
  act(() => { news(); });
  expect(onTable(id)).toBe(false);
});

it('a finger ends the show: nothing is left standing', async () => {
  const p = await start(), id = p.seen(ME, 'Bear 0'), news = await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0'));
  act(() => { news(); });
  await pass(400);
  expect(onTable(id)).toBe(true);
  act(() => { for (let n: ReturnType<typeof screen.getByTestId> | null = screen.getByTestId('table-wrap'); n; n = n.parent) if (typeof n.type === 'string') (n.props as { onTouchStart?: (e: unknown) => void }).onTouchStart?.({ nativeEvent: { pageX: 5, pageY: 5, touches: [] } }); });
  await pass(100);
  expect(onTable(id)).toBe(false);
});

it('BUDGET: the news draws no card of the board more than before, and letting go draws no board and no card', async () => {
  const p = await start(), id = p.seen(ME, 'Bear 0'), news = await quiet(p, 1, 'Test Murder', p.real(ME, 'Bear 0'));
  drawn(() => {});
  act(() => { news(); });
  expect([tableDrawn().FieldCard ?? 0, onTable(id)]).toEqual([0, true]);
  for (let f = 0; f < 60 && !copied(id); f++) await act(async () => { await jest.advanceTimersByTimeAsync(1000 / 60); });
  drawn(() => {});
  for (let f = 0; f < 60 && onTable(id); f++) await act(async () => { await jest.advanceTimersByTimeAsync(1000 / 60); });
  expect(onTable(id)).toBe(false);
  const { EventLine: _own, ...rest } = tableDrawn();
  expect(rest).toEqual({});
});
