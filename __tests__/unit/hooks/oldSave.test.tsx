jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

/**
 * Games saved before the engine gained phasing, remembered choices, player counters, effects on
 * players, skips… (a solo save on the phone; a table's Durable Object state) lack those fields.
 * An old-shaped snapshot must load and play on: the board renders, a turn goes by with an attack,
 * the new actions work, and nothing throws or leaves the engine stuck.
 */
import { act, render, renderHook, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { permanentStatus, playerBadges } from '@/components/table/playerStatus';
import { RulesBar } from '@/components/table/RulesPanel';
import { tiedOf } from '@/components/table/tiedMana';
import type { SavedSolo } from '@/components/table/soloSave';
import { TableEngine, type EngineData } from '@/game/engine';
import type { TableState } from '@/game/types';
import { swapSeats } from '@/game/view';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine, type RulesControls } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import { JudgeTable } from '../rules/judgeSimTable';
import { BEAR, DECK, FOREST } from './soloResumeDeck';

/** The table as an older build saved it: none of the fields added since. */
function oldShape(state: TableState): TableState {
  const s = JSON.parse(JSON.stringify(state)) as TableState & { rules?: Record<string, unknown> };
  for (const c of Object.values(s.cards)) { delete c.chosen; delete c.goadedBy; delete c.monstrous; }
  for (const p of s.players) {
    delete p.counters; delete p.zones.phased; delete p.failedDraws; delete p.dungeon; delete p.dungeonsDone; delete p.commanderDamage;
  }
  delete s.monarch; delete s.initiative;
  const r = s.rules as { overlay: Record<string, unknown> } & Record<string, unknown> | undefined;
  if (r?.overlay) {
    for (const k of ['held', 'cleanupAgain', 'recent', 'endingTurn', 'pool', 'revealed', 'stuck']) delete r[k];
    const keep = new Set(['damage', 'deathtouch', 'pumps', 'seq', 'goldfish', 'entered']);
    for (const k of Object.keys(r.overlay)) if (!keep.has(k)) delete r.overlay[k];
  }
  return s;
}

const catalog = buildCatalog([{ seat: 0, defs: DECK.library.map((l) => l.def) }], {});

it('a solo game saved by an older build resumes: the board draws, a turn with an attack goes by, new actions work', () => {
  // A game under way with today's engine: a Bear and three Forests out, turn 2.
  const first = renderHook(() => useRulesEngine(useGoldfish(DECK, 'You'), catalog));
  const g0 = () => first.result.current.game;
  act(() => { g0().dispatch({ type: 'keep', seat: 0 }); });
  const s0 = g0().state;
  const pick = (name: string, n: number) => [...s0.players[0].zones.library, ...s0.players[0].zones.hand].filter((i) => s0.defs[s0.cards[i].defId].name === name).slice(0, n);
  const [bear] = pick(BEAR.name, 1);
  act(() => { g0().dispatch({ type: 'move', seat: 0, iids: [bear, ...pick(FOREST.name, 3)], to: 'battlefield' }); });
  act(() => { g0().dispatch({ type: 'next_turn', seat: 0 }); });
  const q0 = first.result.current.rules!.snap.private['0']?.question as { kind: string; among: string[]; min: number } | undefined;
  if (q0?.kind === 'choose_objects') act(() => { first.result.current.rules!.act({ kind: 'answer', seat: 0, answer: q0.among.slice(0, q0.min) }); });
  const saved: SavedSolo = { v: 1, deckId: 'deck-1', savedAt: '2026-12-01T00:00:00.000Z', state: oldShape(g0().state), log: g0().log };
  first.unmount();

  const h = renderHook(() => useRulesEngine(useGoldfish(DECK, 'You', { deckId: 'old', saved }), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  expect(r()).not.toBeNull();
  expect(() => render(<TableBoard game={g()} deck={DECK} onExit={() => {}} searchTokens={async () => []} rules={r()} />)).not.toThrow();
  expect(screen.getByTestId(`card-${bear}`)).toBeTruthy();
  expect(playerBadges(g().state, 0)).toEqual([]);
  expect(permanentStatus(g().state, bear)).toEqual([]);
  expect(r().cardActions(bear).length).toBeGreaterThan(0);
  screen.unmount();
  // Play on: attack with the Bear, through to the next turn.
  const turn = g().state.turn;
  act(() => { r().act({ kind: 'advance', seat: 0, until: 'next_turn', attackers: [{ iid: bear, defender: -1 }] }); });
  for (let i = 0; i < 12 && g().state.turn === turn; i++) {
    const q = r().snap.private['0']?.question as { kind: string; among?: string[]; min?: number; preset?: number[] } | undefined;
    if (q) act(() => { r().act({ kind: 'answer', seat: 0, answer: q.kind === 'choose_objects' ? (q.among ?? []).slice(0, q.min ?? 0) : q.kind === 'divide' ? q.preset! : q.kind === 'choose_option' ? 0 : false }); });
    else act(() => { r().act({ kind: 'advance', seat: 0, until: 'next_turn' }); });
  }
  expect(r().error).toBeNull();
  expect(r().stuck).toBeNull();
  expect(g().state.turn).toBe(turn + 1);
  expect(r().snap.overlay.goldfish?.life).toBe(38);
  // Tonight's actions on the old game: phase out and in, a counter on the player, a remembered choice.
  act(() => { g().dispatch({ type: 'phase', seat: 0, iids: [bear], out: true }); });
  expect(g().state.players[0].zones.phased).toEqual([bear]);
  act(() => { g().dispatch([{ type: 'phase', seat: 0, iids: [bear], out: false }, { type: 'player_counter', seat: 0, kind: 'energy', delta: 1 }, { type: 'choose', seat: 0, iid: bear, key: 'creature_type', value: 'Bear' }]); });
  expect(g().state.players[0].counters).toEqual({ energy: 1 });
  expect(r().error).toBeNull();
  expect(() => render(<TableBoard game={g()} deck={DECK} onExit={() => {}} searchTokens={async () => []} rules={r()} />)).not.toThrow();
  expect(screen.getByTestId('badges-0')).toBeTruthy();
});

it("a table whose Durable Object state is from an older build loads, shows on every phone and plays on", () => {
  const live = new JudgeTable({ Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''] }, [{ battlefield: ['Bear', 'Forest'], hand: ['Bear'] }, { battlefield: ['Bear'] }]);
  live.act(0, { kind: 'pass', seat: 0 });
  // What the Durable Object stored: the initial table and the log, as JSON, in the old shape.
  const stored = JSON.parse(JSON.stringify(live.engine.data)) as EngineData;
  stored.initial = oldShape(stored.initial);
  for (const e of stored.log) {
    if (e.event.type === 'rules' && e.event.state) e.event = { ...e.event, state: oldShape({ ...live.t, rules: e.event.state }).rules! };
    if (e.public.type === 'rules' && e.public.state) e.public = { ...e.public, state: oldShape({ ...live.t, rules: e.public.state }).rules! };
  }
  let engine!: TableEngine;
  expect(() => { engine = new TableEngine(stored, () => 0.5, rulesPlug(live.catalog)); }).not.toThrow();
  for (const seat of [0, 1]) {
    const w = engine.welcome(seat);
    expect(w.t).toBe('welcome');
    const view = (w as { view: TableState }).view;
    const phone: TableState = { ...swapSeats(view, seat, 0), rules: swapSnapshotSeats(snapshotOf(view)!, seat, 0) as unknown as TableState['rules'] };
    expect(() => render(<OpponentStrip state={phone} mySeat={seat} connected={[0, 1]} />)).not.toThrow();
    screen.unmount();
    for (const iid of phone.players.flatMap((p) => p.zones.battlefield)) expect(permanentStatus(phone, iid)).toEqual([]);
  }
  // Play on from the old state: priority goes round, then tonight's events by hand.
  const act1 = (seat: number, action: unknown) => { const m = engine.handle(seat, { kind: 'rules', action }).messages.get(seat); return m?.t === 'reject' ? m.reason : null; };
  for (let i = 0; i < 6; i++) {
    const snap = snapshotOf(engine.state)!;
    if (snap.pending) { expect(act1(snap.pending.seat, { kind: 'answer', seat: snap.pending.seat, answer: [] })).toBeNull(); continue; }
    const p = snap.stack.priority;
    if (p === null) break;
    expect(act1(p, { kind: 'pass', seat: p })).toBeNull();
  }
  const bear = engine.state.players[0].zones.battlefield.find((i) => engine.state.defs[engine.state.cards[i].defId].name === 'Bear')!;
  expect(act1(0, { kind: 'manual', seat: 0, events: [{ type: 'phase', seat: 0, iids: [bear], out: true }, { type: 'player_counter', seat: 0, kind: 'rad', delta: 2 }] })).toBeNull();
  expect(engine.view(1).players[0].zones.phased).toEqual([bear]);
  expect(engine.view(1).players[0].counters).toEqual({ rad: 2 });
  expect(snapshotOf(engine.state)!.stuck).toBeUndefined();
});

it("an old table plays the third pass's mana: kept-apart mana made after the load shows on the owner's bar and on the other phone's strip", () => {
  const live = new JudgeTable(
    { Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Heirloom: ['Artifact', '{1}', null, '{T}: Add {G}. Spend this mana only to cast creature spells.'] },
    [{ battlefield: ['Heirloom', 'Forest'], hand: ['Bear'] }, { battlefield: ['Bear'] }],
  );
  const stored = JSON.parse(JSON.stringify(live.engine.data)) as EngineData;
  stored.initial = oldShape(stored.initial);
  for (const e of stored.log) {
    if (e.event.type === 'rules' && e.event.state) e.event = { ...e.event, state: oldShape({ ...live.t, rules: e.event.state }).rules! };
    if (e.public.type === 'rules' && e.public.state) e.public = { ...e.public, state: oldShape({ ...live.t, rules: e.public.state }).rules! };
  }
  const engine = new TableEngine(stored, () => 0.5, rulesPlug(live.catalog));
  // The old snapshot has no `tied`, `adventures`, `manaFrom`: the helpers read it as "none".
  expect(tiedOf(snapshotOf(engine.state), 0)).toEqual([]);
  const heirloom = engine.state.players[0].zones.battlefield.find((i) => engine.state.defs[engine.state.cards[i].defId].name === 'Heirloom')!;
  const m = engine.handle(0, { kind: 'rules', action: { kind: 'activate', seat: 0, iid: heirloom, index: live.abilityIndex('Heirloom', (a) => a.kind === 'activated') } }).messages.get(0);
  expect(m?.t).toBe('update');
  const phone = (seat: number): TableState => { const v = engine.view(seat); return { ...swapSeats(v, seat, 0), rules: swapSnapshotSeats(snapshotOf(v)!, seat, 0) as unknown as TableState['rules'] }; };
  // Ana's phone (her seat shown as 0): Gabo's strip says what he has apart from his pool.
  render(<OpponentStrip state={phone(1)} mySeat={1} connected={[0, 1]} />);
  expect(screen.getByText('◇ 1 kept apart · only for creature spells')).toBeTruthy();
  screen.unmount();
  // Gabo's own phone: the pips beside the pool.
  const mine = phone(0);
  const rules = { snap: snapshotOf(mine)!, catalog: live.catalog, openManaSheet: () => {}, act: () => true, showPrompt: () => {} } as unknown as RulesControls;
  render(<RulesBar state={mine} rules={rules} onStack={() => {}} />);
  expect(screen.getByTestId('tied-mana')).toBeTruthy();
});
