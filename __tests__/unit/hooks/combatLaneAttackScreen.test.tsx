/**
 * Choosing attackers in the combat lane on the real table screen (Gabo's pick, docs/design/combat step 3), three players,
 * the first seat's phone fed as over the line, engine on: a place for each opponent, taps lift, a tap on a place sends,
 * a tap on the card in the lane brings it home, "+ All here" sends the rest. And what a tap draws again.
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
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const ME = 0;
const NAMES = Array.from({ length: 14 }, (_, k) => `Beast ${k}`);
/** The third player's: more kinds than their part of the lane holds. */
const CROWD = Array.from({ length: 70 }, (_, k) => `Crowd ${k}`);
const CARDS = Object.fromEntries([...NAMES, ...CROWD].map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone(names = NAMES, crowd = false) {
  for (const id of Object.keys(mockTaps)) delete mockTaps[id];
  const t = new JudgeTable(CARDS, [0, 1, 2].map((seat) => ({ battlefield: [...names, ...(crowd && seat === 2 ? CROWD : []), 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: ['Forest', 'Island'] })));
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

it('your turn: a place per opponent; lift two, send them at one; one comes home; the rest go at the other', async () => {
  const p = phone();
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  for (let i = 0; i < 20 && !(snap().pending?.kind === 'combat' && snap().pending?.seat === ME); i++) {
    const q = snap().pending;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction);
    else if (i === 0) p.send(ME, { kind: 'advance', seat: ME, until: 'declare_attackers' } as RulesAction);
    else p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  }
  expect(snap().pending).toMatchObject({ seat: ME, kind: 'combat' });
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(screen.getByTestId('lane-place-p1')).toBeTruthy();
  expect(screen.getByTestId('lane-place-p2')).toBeTruthy();
  // (The old row of name chips is gone: the places are the names.)
  expect(screen.queryByTestId('pick-target-p1')).toBeNull();
  const mine = p.shown.players[0].zones.battlefield.filter((id) => /Beast/.test(p.shown.defs[p.shown.cards[id].defId]?.name ?? ''));
  const log: Record<string, number> = {};
  log.lift1 = p.tap(mine[0]);
  log.lift2 = p.tap(mine[1]);
  expect(screen.queryByTestId(`lane-card-${mine[0]}`)).toBeNull();
  mockDrawn.cards = 0;
  fireEvent.press(screen.getByTestId('lane-place-p2'));
  log.send = mockDrawn.cards;
  expect(screen.getByTestId(`lane-card-${mine[0]}`)).toBeTruthy();
  expect(screen.getByTestId(`lane-card-${mine[1]}`)).toBeTruthy();
  expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Attack with 2/);
  // Home again, by a tap on it in the lane.
  p.tap(`lane:${mine[0]}`);
  expect(screen.queryByTestId(`lane-card-${mine[0]}`)).toBeNull();
  expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Attack with 1/);
  // Carried: the creature itself, dropped on the first player's part of the lane, stands there; carried home it is home.
  expect(mockDrag.carry).toBeTruthy();
  // (The test window is 750 wide: the first player's part is its left half.)
  const rect = { x: 0, y: 50, width: 750, height: 640 };
  const drop = (iid: string, x: number, y: number) => { mockDrawn.cards = 0; act(() => mockDrag.onDrop!({ iid, zone: 'battlefield', x, y: y + 50, rect, aim: true, carried: { x, y: y + 50, width: 57, height: 80 } })); return mockDrawn.cards; };
  log.drop = drop(mine[2], 60, 120);
  expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Attack with 2/);
  const left = (iid: string) => StyleSheet.flatten(screen.getByTestId(`stage-card-${iid}`).props.style).left;
  expect(left(mine[2])).toBeLessThan(375);
  expect(left(mine[1])).toBeGreaterThan(375);
  log.move = drop(`lane:${mine[2]}`, 600, 120);
  expect(left(mine[2])).toBeGreaterThan(375);
  log.home = drop(`lane:${mine[2]}`, 600, 600);
  expect(screen.queryByTestId(`lane-card-${mine[2]}`)).toBeNull();
  for (const k of ['drop', 'move', 'home']) expect([k, log[k] <= 2]).toEqual([k, true]);
  // Everything else at the other one.
  mockDrawn.cards = 0;
  fireEvent.press(screen.getByTestId('lane-all-p1'));
  log.all = mockDrawn.cards;
  expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Attack with 14/);
  expect(screen.queryByTestId('lane-all-p1')).toBeNull();
  // (All of them: the 14 get their mark in the row, and 12 more come to stand in the lane.)
  expect(Math.max(log.send, log.drop, log.move, log.home)).toBe(0);
  expect(log.all).toBe(0);
  // eslint-disable-next-line no-console
  console.log('LANE ATTACK REDRAWS', JSON.stringify(log));
});

it.each([['the lane open', false], ['the lane folded away: it comes back first', true]])('sent: a drag is answered with what comes next and moves nothing; their blockers stand beyond your attackers; damage with %s', async (_, away) => {
  mockGlides.length = 0;
  const p = phone(NAMES.slice(0, 5), true);
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const field = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((id) => /Beast/.test(p.t.t.defs[p.t.t.cards[id].defId].name));
  const own = () => p.shown.players[0].zones.battlefield.filter((id) => /Beast/.test(p.shown.defs[p.shown.cards[id].defId]?.name ?? ''));
  // Not before a combat: a drag is a drag.
  expect(mockDrag.carry).toBeNull();
  const [a, b] = field(ME), log: Record<string, number> = {};
  p.send(ME, { kind: 'advance', seat: ME, attackers: [{ iid: a, defender: 1 }, { iid: b, defender: 1 }] } as RulesAction);
  for (let i = 0; i < 12 && !(snap().pending?.kind === 'combat' && snap().pending?.seat === 1); i++) {
    const q = snap().pending;
    if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction); else p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  }
  expect(snap().pending).toMatchObject({ seat: 1, kind: 'combat' });
  // The screen opened again in the middle of it, its height not known yet: the lane is there at once, their board out of sight.
  p.again();
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(screen.getByTestId(`stage-card-${own()[0]}`)).toBeTruthy();
  await p.settle();
  const at = (iid: string) => StyleSheet.flatten(screen.getByTestId(`stage-card-${iid}`).props.style);
  const [mineA, mineB] = own(), before = at(mineA);
  // One row, and the one who chooses named on the track.
  expect(screen.getByTestId('step-track')).toHaveTextContent(/Blockers · /);
  const drag = (iid: string) => { mockDrawn.cards = 0; let no = false; act(() => { no = (mockDrag.carry as { not: (i: string) => boolean }).not(iid); }); return no; };
  // One at home, and one of those sent: neither moves; the lane says why not, for a moment.
  expect(drag(own()[3])).toBe(true);
  log.note = mockDrawn.cards;
  expect(screen.getByTestId('lane-note')).toHaveTextContent(/Not now\..* is choosing blocks\./s);
  expect(drag(`lane:${mineA}`)).toBe(true);
  expect(at(mineA)).toEqual(before);
  await act(async () => { await new Promise((r) => setTimeout(r, COMBAT_TIMES.notYet + 60)); });
  expect(screen.queryByTestId('lane-note')).toBeNull();
  // They block the first with two: the answer to "who blocks", then "which one".
  const [x, y] = field(1), name = (id: string) => p.t.t.defs[p.t.t.cards[id].defId].name;
  log.blocks = p.send(1, { kind: 'answer', seat: 1, answer: [x, y] } as RulesAction);
  for (let i = 0; i < 4 && snap().pending?.seat === 1; i++) {
    const q = p.t.question as { options?: string[] };
    log.blocks = Math.max(log.blocks, p.send(1, { kind: 'answer', seat: 1, answer: Math.max(0, q.options?.findIndex((o) => o.startsWith(name(a))) ?? 0) } as RulesAction));
  }
  const standing = screen.queryAllByTestId(/^stage-card-/).map((n) => n.props.testID as string);
  const foes = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers.find((k) => k.iid === mineA)!.blockedBy;
  expect(foes).toHaveLength(2);
  for (const f of foes) {
    expect(standing).toContain(`stage-card-${f}`);
    // Theirs beyond, yours nearest you; and yours did not move for it.
    expect(at(f).top).toBeLessThan(at(mineA).top - 30);
  }
  expect(at(mineA).top).toBe(before.top);
  expect(screen.getByTestId(`lane-through-${mineB}`)).toHaveTextContent('2');
  // Two blockers: its damage is asked, a number under each in the order they stand, the skull where it kills; the track is at the damage.
  const parts = [0, 1].map((k) => screen.getByTestId(`lane-amount-${mineA}-${k}`));
  expect(parts[0]).toHaveTextContent('2');
  expect(parts[1]).toHaveTextContent('0');
  expect(screen.getByTestId(`lane-dies-${mineA}-0`)).toBeTruthy();
  expect(screen.queryByTestId(`lane-dies-${mineA}-1`)).toBeNull();
  // A tap on a blocker's own picture gives it one more, on every device, and opens nothing.
  const shares = () => [0, 1].map((k) => Number(screen.getByTestId(`lane-amount-${mineA}-${k}`).props.children[0]));
  p.tap(`lane:${foes[1]}`);
  expect(shares()).toEqual([1, 1]);
  p.tap(`lane:${foes[0]}`);
  expect(shares()).toEqual([2, 0]);
  expect(drag(own()[3])).toBe(true);
  expect(screen.getByTestId('lane-note')).toHaveTextContent(/Blocks are declared\.\s*Next: combat damage\./);
  // The one nobody attacks has more creatures than their part holds: a tap on the number shows the whole table with that
  // board the large one, every creature on it (the small boards have no room for pictures now). The link puts it back.
  const theirs = (seat: number) => p.shown.players[seat].zones.battlefield.filter((id) => mockTaps[id]).length;
  expect(screen.getByTestId('their-name')).not.toHaveTextContent(p.shown.players[2].name);
  const large = theirs(2);
  fireEvent.press(screen.getAllByLabelText(/more\. Show the whole table/).slice(-1)[0]);
  expect(screen.getByTestId('their-name')).toHaveTextContent(p.shown.players[2].name);
  expect(large).toBe(0);
  expect(theirs(2)).toBeGreaterThanOrEqual(14);
  expect(screen.queryByLabelText(/more\. Show the whole table/)).toBeNull();
  fireEvent.press(screen.getByLabelText('Whole table: see the boards as usual'));
  expect(screen.getAllByLabelText(/more\. Show the whole table/).length).toBeGreaterThan(0);
  // "Whole table": the lane folds to its step track. Nobody stands in it, whoever fights is at home with a gold edge, on
  // both boards, and no card of either board is drawn for it: not folding, not coming back.
  const link = () => { mockDrawn.cards = 0; const all = drawn(() => fireEvent.press(screen.getByTestId('whole-table'))); sizes.push(all.total); names.push(all.by); return mockDrawn.cards; }, sizes: number[] = [], names: Record<string, number>[] = [];
  const opacity = (id: string) => StyleSheet.flatten(screen.getByTestId(`slot-${id}`, { includeHiddenElements: true }).props.style).opacity ?? 1;
  const still = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const folded = () => screen.queryAllByTestId(/^lane-card-/).length === 0;
  const edges = () => screen.queryAllByTestId(/^fight-edge-/).map((n) => (n.props.testID as string).slice(11)).sort();
  expect(opacity(mineA)).toBe(0);
  log.fold = link();
  expect(folded()).toBe(true);
  expect(screen.getByTestId('step-track')).toBeTruthy();
  expect(screen.getByTestId('lane-says')).toHaveTextContent(/The fight is folded away/);
  // Yours, tapped for the attack, turn as they walk home; and nothing is answered while the fight is out of sight.
  const turn = (id: string) => { const n = within(screen.getByTestId(`stage-card-${id}`, { includeHiddenElements: true })).getByTestId('turn', { includeHiddenElements: true }).props; return [n.began, StyleSheet.flatten(n.style).transform[0].rotate]; };
  expect(p.shown.cards[mineA].tapped).toBe(true);
  expect(turn(mineA)[1]).toBe('90deg');
  const deal = () => within(screen.getByTestId('damage-buttons')).getAllByRole('button').map((b) => !!(b.props.accessibilityState?.disabled ?? b.props.disabled));
  expect(deal()).toEqual([true, true]);
  await still(COMBAT_TIMES.fold.cards + 60);
  log.fold += mockDrawn.cards;
  // The edge lies in the card, over its picture: a pile's number, drawn after it, is over the edge; and it turns with the card.
  const onLarge = edges().filter((id) => screen.queryByTestId(`slot-${id}`));
  expect(onLarge.length).toBeGreaterThan(0);
  for (const id of onLarge) expect(within(screen.getByTestId(`slot-${id}`)).getAllByRole('button').some((b) => within(b).queryByTestId(`fight-edge-${id}`))).toBe(true);
  // The gold edge is the only mark of who fights: no words on any card of theirs. (The board of the one who blocks, large.)
  fireEvent.press(screen.getByTestId('glance-1'));
  expect(screen.getByTestId('their-name')).toHaveTextContent(p.shown.players[1].name);
  expect(edges().length).toBeGreaterThanOrEqual(4);
  expect(screen.queryByText(/Blocking|dies|→/)).toBeNull();
  fireEvent.press(screen.getByTestId('glance-2'));
  expect(screen.getByTestId('their-name')).toHaveTextContent(p.shown.players[2].name);
  expect(opacity(mineA)).toBe(1);
  expect(edges()).toEqual(expect.arrayContaining([mineA, mineB]));
  expect(edges()).not.toContain(own()[3]);
  log.unfold = link();
  // (Back into the lane from where it lies: it turns the other way.)
  expect(turn(mineA)).toEqual([true, '0deg']);
  await still(COMBAT_TIMES.fold.cards + 60);
  log.unfold += mockDrawn.cards;
  expect(deal()).toEqual([false, false]);
  expect(folded()).toBe(false);
  expect(edges()).toEqual([]);
  expect(opacity(mineA)).toBe(0);
  // A card lifted brings it back; so does one that can't be moved now, with why.
  link();
  mockDrawn.cards = 0;
  expect(drag(own()[3])).toBe(true);
  log.lift = mockDrawn.cards;
  expect(folded()).toBe(false);
  expect(screen.getByTestId('lane-note')).toBeTruthy();
  expect([log.fold, log.unfold, log.lift]).toEqual([0, 0, 0]);
  [log.foldParts, log.unfoldParts] = sizes;
  // The lane's own small pictures (80 here) are made neither: they fade, and come back as they were. Only who fights is.
  log.foldSmall = names[0].LightCard ?? 0; log.unfoldSmall = names[1].LightCard ?? 0;
  expect(log.foldSmall).toBeGreaterThan(0);
  for (const [k, most] of [['foldSmall', 8], ['unfoldSmall', 8], ['foldParts', 410], ['unfoldParts', 475]] as const) expect([k, log[k] <= most]).toEqual([k, true]);
  if (away) { link(); await still(COMBAT_TIMES.fold.cards + 60); expect(folded()).toBe(true); }
  // The combat's rows wait until they are asked for, on a tablet too; and the turn's pill leaves the step to the track.
  expect(screen.queryByTestId('combat-panel')).toBeNull();
  expect(screen.getByText(/^Your turn \d+$/)).toBeTruthy();
  // Dealt: the lane holds for the blow. A line per fight and per player hit, then the dead dim with the skull and the life
  // changes; the table stands still until the lane closes.
  const life = () => screen.getByTestId('player-1').props.accessibilityLabel as string;
  const was = life();
  const lay = new Map(own().map((id) => { const a = StyleSheet.flatten(screen.getByTestId(`slot-${id}`).props.style); return [id, `${a.left}|${a.top}`]; }));
  mockFits.length = 0;
  const from = Date.now();
  log.deal = p.send(ME, { kind: 'answer', seat: ME, answer: (p.t.question as { all?: { preset: number[] }[]; preset: number[] }).all?.map((r) => r.preset) ?? [2, 0] } as unknown as RulesAction);
  expect(screen.getByTestId('combat-lane')).toBeTruthy();
  expect(life()).toBe(was);
  expect(screen.queryAllByTestId('blow-line')).toHaveLength(0);
  const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  mockDrawn.cards = 0;
  // (Folded, it is back at once in what is drawn, and its return comes before the first blow.)
  expect(folded()).toBe(false);
  expect(edges()).toEqual([]);
  // (Counted from before the damage was sent: on a busy machine the first blow may be out by now, and there is nothing to see.)
  if (away) { await wait(COMBAT_TIMES.blowIn + 40); if (Date.now() - from < COMBAT_TIMES.blowIn + COMBAT_TIMES.fold.edge - 60) expect(screen.queryAllByTestId('blow-line')).toHaveLength(0); await wait(COMBAT_TIMES.fold.edge); } else await wait(COMBAT_TIMES.blowIn + 40);
  // (Two fights and one hit on the player.)
  expect(screen.queryAllByTestId('blow-line')).toHaveLength(3);
  expect(life()).toBe(was);
  expect(screen.queryByTestId(`lane-fell-${mineA}`)).toBeNull();
  await wait(COMBAT_TIMES.blow);
  expect(screen.getByTestId(`lane-fell-${mineA}`)).toBeTruthy();
  expect(at(mineA).opacity).toBeCloseTo(0.42);
  expect(at(mineB).opacity).toBe(1);
  expect(life()).not.toBe(was);
  expect(screen.getByTestId('lane-says')).toHaveTextContent(/→ 38.*You lose Beast 0/);
  log.blow = mockDrawn.cards;
  expect(log.blow).toBe(0);
  // Your half does not move for the dead before the close (its camera followed them, 667 high: 31 points up under the line).
  expect(mockFits).toHaveLength(0);
  expect(screen.queryByTestId('combat-panel')).toBeNull();
  mockDrawn.cards = 0;
  // What a phone may put on the screen: every commit, not only the last of a turn of the clock. His survivor, that
  // attacked and lies tapped: in the lane or in its row at each of them, never in neither, and never in its row while it walks.
  const hook = (globalThis as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: { onCommitFiberRoot: (...a: unknown[]) => void } }).__REACT_DEVTOOLS_GLOBAL_HOOK__, was0 = hook.onCommitFiberRoot;
  const seenAt: string[] = [];
  hook.onCommitFiberRoot = (...a) => {
    was0(...a);
    const row = StyleSheet.flatten(screen.getByTestId(`slot-${mineB}`, { includeHiddenElements: true }).props.style).opacity !== 0;
    const now = `${row ? 'row' : ''}${screen.queryByTestId(`stage-card-${mineB}`, { includeHiddenElements: true }) ? '+lane' : ''}`;
    if (seenAt[seenAt.length - 1] !== now) seenAt.push(now);
  };
  await wait(COMBAT_TIMES.hold + 40);
  // It walks, and turns on the way.
  expect(p.shown.cards[mineB].tapped).toBe(true);
  expect(StyleSheet.flatten(within(screen.getByTestId(`stage-card-${mineB}`, { includeHiddenElements: true })).getByTestId('turn', { includeHiddenElements: true }).props.style).transform).toEqual([{ rotate: '90deg' }]);
  expect(seenAt.filter((x) => x !== '+lane')).toEqual([]);
  expect(screen.queryByTestId('step-track')).toBeNull();
  // As it begins to close, the rows are made anew, once: your view goes with them on the walk's clock (theirs is still unseen, and simply there).
  expect(mockGlides).toHaveLength(1);
  const lie = () => new Map(own().map((id) => [id, StyleSheet.flatten(screen.getByTestId(`slot-${id}`).props.style)] as const).map(([id, a]) => [id, `${a.left}|${a.top}`]));
  const next = lie();
  expect(next.has(mineA)).toBe(false);
  expect([...next].some(([id, at]) => at !== lay.get(id))).toBe(true);
  expect(screen.getByTestId(`slot-${mineB}`, { includeHiddenElements: true }).props.glides).toBe(1);
  mockFits.length = 0;
  await wait(COMBAT_TIMES.close.edge + 80);
  hook.onCommitFiberRoot = was0;
  // (Both for a moment as it arrives would do too, at the same place: never neither.)
  expect(seenAt.filter((x) => x !== 'row+lane')).toEqual(['+lane', 'row']);
  // (This window is as wide as a tablet's: the combat's rows don't come up by themselves over their boards.)
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  expect(screen.queryByTestId('combat-panel')).toBeNull();
  expect(screen.queryByTestId('combat-lane')).toBeNull();
  log.closed = mockDrawn.cards;
  // Nothing changes at the end.
  expect([...lie()]).toEqual([...next]);
  expect(mockFits).toHaveLength(0);
  expect(mockGlides).toHaveLength(1);
  // (Those that changed: tapped, hurt, gone. Once, at the close.)
  expect(log.closed).toBeLessThanOrEqual(8);
  expect(log.note).toBe(0);
  expect(log.blocks).toBeLessThanOrEqual(2);
  // eslint-disable-next-line no-console
  console.log('LANE BLOCKED REDRAWS', JSON.stringify(log));
});
