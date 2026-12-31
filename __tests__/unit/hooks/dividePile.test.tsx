/**
 * An attacker blocked by several identical tokens, which the lane draws as one card with a count: while its damage is
 * divided each of them stands by itself with a number of its own, and the answer names each. (The owner's phone, 2026-12-29:
 * "It only shows one single card … I can't divide between the cards.") On the real table screen, engine on, answers sent.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: ({ name, testID }: { name: string; testID?: string }) => require('react').createElement(require('react-native').Text, { testID }, `<${name}>`) }));
const mockTaps: Record<string, (iid: string) => void> = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => { mockTaps[iid] = onTap; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
const mockLaid: { last: { spots: Map<string, { x: number; w: number }> } | null } = { last: null };
jest.mock('@/components/table/stageLayout', () => { const real = jest.requireActual('@/components/table/stageLayout'); return { ...real, stageLayout: (o: unknown) => (mockLaid.last = real.stageLayout(o)) }; });
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { oneMore, readDivide, type DivideRow } from '@/components/table/damageAsk';
import { roomToDivide } from '@/components/table/divideRoom';
import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { laneGroups } from '@/components/table/laneModel';
import { DivideBody } from '@/components/table/RulesPanel';
import type { TableEvent, TableState } from '@/game/types';
import { swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable } from '../rules/liveTable';
import { defOf, JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(60_000);
const ME = 0;
const CARDS: Record<string, Spec> = {
  Ogre: ['Creature — Ogre', '{4}{G}', ['6', '6'], ''], Wurm: ['Creature — Wurm', '{4}{G}', ['7', '7'], 'Trample'], Snake: ['Creature — Snake', '{G}', ['3', '3'], 'Deathtouch'],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Ox: ['Creature — Ox', '{1}{W}', ['1', '4'], ''],
};
const SOLDIER = { ...defOf('Soldier', ['Token Creature — Soldier', null, ['1', '2'], '']), id: 'token:soldier', oracleId: null, isToken: true };
const none = async () => [], undo = () => {}, DECK = { name: 'D', commanders: [] };

/** `attacker` attacks Ana, blocked by `n` of her Soldier tokens and by `others`; `hurt`: damage already on her first token. */
async function dividing(attacker: string, n: number, others: string[] = [], hurt = 0, /** Whose phone. */ who = ME) {
  const t = new JudgeTable(CARDS, [{ battlefield: [attacker] }, { battlefield: others }, {}]);
  t.manual(1, [{ type: 'token_create', seat: 1, count: n, def: SOLDIER } as unknown as TableEvent]);
  const soldiers = t.t.players[1].zones.battlefield.filter((id) => t.t.cards[id].isToken);
  expect(soldiers).toHaveLength(n);
  if (hurt) { const s = t.t.rules as unknown as RulesSnapshot; (t.engine as unknown as { state: TableState }).state = { ...t.t, rules: { ...s, overlay: { ...s.overlay, damage: { ...s.overlay.damage, [soldiers[0]]: hurt } } } as unknown as TableState['rules'] }; }
  const mine = t.field(ME, attacker), blockers = [...soldiers, ...others.map((x) => t.field(1, x))];
  const snap = () => t.t.rules as unknown as RulesSnapshot;
  const life = t.t.players[1].life;
  t.act(ME, { kind: 'advance', seat: ME, attackers: [{ iid: mine, defender: 1 }] } as RulesAction);
  const divide = () => snap().pending?.seat === ME && t.question?.kind === 'divide';
  for (let i = 0; i < 40 && !divide(); i++) {
    const q = snap().pending;
    // (All of them block: whatever is asked of Ana takes everything it offers.)
    if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: q.seat === 1 && t.question?.kind === 'choose_objects' ? blockers : t.question?.kind === 'choose_option' ? 0 : t.question?.kind === 'divide' ? (t.question as { preset: number[] }).preset : [] } as RulesAction);
    else if (snap().stack.priority !== null) t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    else break;
  }
  if (!divide()) throw new Error(`no division: ${JSON.stringify(snap().pending)}`);
  const view = () => { const v = JSON.parse(JSON.stringify(t.view(who))) as TableState, s = snapshotOf(v); return s ? { ...swapSeats(v, who, 0), rules: swapSnapshotSeats(s, who, 0) as unknown as TableState['rules'] } : v; };
  let state = view();
  const sent: RulesAction[] = [];
  function Phone() {
    const game: BoardGame = { state, log: [], canUndo: false, undo, dispatch: () => true } as unknown as BoardGame;
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={undo} searchTokens={none} rules={rules && { ...rules, act: (a: RulesAction) => { sent.push(a); return true; } }} />;
  }
  const s = render(<Phone />);
  await act(async () => {});
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } });
  await act(async () => {});
  const q = t.question as { all: { parts: { id: string; need?: number; past?: boolean }[]; preset: number[] }[] };
  return { t, mine, soldiers, blockers, life, sent, snap, parts: q.all[0].parts, preset: q.all[0].preset, again: () => { state = view(); s.rerender(<Phone />); } };
}
/** The middle of this one's place in the lane, as it was laid out last. */
const xOf = (iid: string) => { const at = mockLaid.last!.spots.get(iid)!; return at.x + at.w / 2; };
const amounts = (mine: string, n: number) => Array.from({ length: n }, (_, k) => parseInt(String(screen.getByTestId(`lane-amount-${mine}-${k}`).props.children[0]), 10));

it.each([2, 3])('%i identical tokens block: the engine asks for each, and the lane shows each with a number of its own', async (n) => {
  const p = await dividing('Ogre', n);
  // (The engine's question is whole: one part for each creature.)
  expect(p.parts.map((x) => x.id)).toEqual(p.soldiers);
  for (const id of p.soldiers) expect(screen.getByTestId(`stage-card-${id}`)).toBeTruthy();
  const xs = p.soldiers.map(xOf);
  expect(new Set(xs).size).toBe(n);
  for (let k = 1; k < n; k++) expect(xs[k] - xs[k - 1]).toBeGreaterThanOrEqual(26);
});

/** Tap Deal damage and give the table what the phone sent, then play the damage out: what each creature of hers has, and Ana's life. */
function deal(p: Awaited<ReturnType<typeof dividing>>) {
  act(() => { fireEvent.press(screen.getByText('Deal damage')); });
  expect(p.sent).toHaveLength(1);
  p.t.act(ME, p.sent[0]);
  const dealt = (p.snap().overlay.combat ?? p.snap().overlay.lastCombat)!.dealt!;
  const on = (to: string) => dealt.filter((l) => l.source === p.mine && ('seat' in l.to ? `p${l.to.seat}` : l.to.iid) === to).reduce((n, l) => n + l.amount, 0);
  return { on };
}

it('a tap on any of them gives that one more, by its number or its card; the engine deals each what was said', async () => {
  const p = await dividing('Ogre', 3);
  expect(amounts(p.mine, 3)).toEqual([2, 2, 2]);
  act(() => { fireEvent.press(screen.getByTestId(`lane-part-${p.mine}-2`)); });
  act(() => { fireEvent.press(screen.getByTestId(`lane-part-${p.mine}-2`)); });
  const now = amounts(p.mine, 3);
  expect(now[2]).toBe(4);
  expect(now[0] + now[1]).toBe(2);
  // Its card, too: the second one, not the first of the pile.
  const card = Object.keys(mockTaps).find((k) => k !== p.soldiers[1] && k.endsWith(p.soldiers[1]))!;
  act(() => mockTaps[card](card));
  expect(amounts(p.mine, 3)[1]).toBe(now[1] + 1);
  const last = amounts(p.mine, 3), d = deal(p);
  expect(p.soldiers.map(d.on)).toEqual(last);
  // Dealt: they go on standing one by one, no pile again before the blow.
  p.again();
  for (const id of p.soldiers) expect(screen.getByTestId(`stage-card-${id}`)).toBeTruthy();
  // And each falls, or not, by its own damage (toughness 2).
  const fell = p.soldiers.filter((_, k) => last[k] >= 2);
  expect(fell.length).toBeGreaterThan(0);
  expect(fell.length).toBeLessThan(3);
  // (Each falls as its own arrow lands.)
  await waitFor(() => { for (const id of fell) expect(screen.getByTestId(`lane-fell-${id}`)).toBeTruthy(); }, { timeout: 5000 });
  for (const id of p.soldiers) expect(!!screen.queryByTestId(`lane-fell-${id}`)).toBe(fell.includes(id));
});

/** On Ana's phone: another player divides the damage over her pile, and it is dealt. */
async function dealtAt(n: number, amounts: number[], attacker = 'Ogre') {
  const p = await dividing(attacker, n, [], 0, 1);
  expect(p.soldiers.filter((id) => screen.queryByTestId(`stage-card-${id}`))).toHaveLength(1);
  p.t.act(ME, { kind: 'answer', seat: ME, answer: [amounts] } as unknown as RulesAction);
  p.again();
  return p;
}
const fellNow = (p: { soldiers: string[] }) => p.soldiers.filter((id) => screen.queryByTestId(`lane-fell-${id}`));

it('another player divides over a pile of yours: only some fall, and each of those has its skull, as it would alone', async () => {
  const p = await dealtAt(3, [3, 1, 2]);
  // One by one from the pause on, before anything lands.
  expect(p.soldiers.filter((id) => screen.queryByTestId(`stage-card-${id}`))).toEqual(p.soldiers);
  expect(new Set(p.soldiers.map(xOf)).size).toBe(3);
  expect(fellNow(p)).toEqual([]);
  await waitFor(() => { expect(fellNow(p)).toEqual([p.soldiers[0], p.soldiers[2]]); }, { timeout: 5000 });
});

it('…all of them fall: one card, one skull, as before', async () => {
  const p = await dealtAt(3, [2, 2, 2]);
  await waitFor(() => { expect(fellNow(p)).toEqual([p.soldiers[0]]); }, { timeout: 5000 });
  expect(p.soldiers.filter((id) => screen.queryByTestId(`stage-card-${id}`))).toHaveLength(1);
});

it('…too many to stand one by one: those that fall are one card with the skull, those that live another', async () => {
  const p = await dealtAt(18, [2, 2, 2, ...Array.from({ length: 15 }, () => 0)]);
  await waitFor(() => { expect(fellNow(p)).toEqual([p.soldiers[0]]); }, { timeout: 5000 });
  expect(p.soldiers.filter((id) => screen.queryByTestId(`stage-card-${id}`))).toEqual([p.soldiers[0], p.soldiers[3]]);
});

it('any division the rules allow can be reached by taps', () => {
  for (const [total, needs] of [[6, [2, 2, 2]], [5, [2, 2]], [4, [1, 1, 1]], [7, [2, 1, 2]]] as const) {
    const row: DivideRow = { iid: 'a', name: 'A', total, trample: false, preset: needs.map((n, i) => (i ? n : total - needs.slice(1).reduce<number>((x, y) => x + y, 0))), parts: needs.map((need, i) => ({ id: `${i}`, label: 'x', need })) };
    const seen = new Set([row.preset.join()]), todo = [row.preset];
    for (let a = todo.pop(); a; a = todo.pop()) for (let k = 0; k < needs.length; k++) { const b = oneMore(row, a, k); if (!seen.has(b.join())) { seen.add(b.join()); todo.push(b); } }
    const all = (k: number, left: number): number => (k === 1 ? 1 : Array.from({ length: left + 1 }, (_, n) => all(k - 1, left - n)).reduce((x, y) => x + y, 0));
    expect(seen.size).toBe(all(needs.length, total));
  }
});

it('a pile and another blocker, one of the pile hurt already: each has its own number and what kills it', async () => {
  const p = await dividing('Ogre', 2, ['Ox'], 1);
  expect(p.parts.map((x) => [x.id, x.need])).toEqual([[p.soldiers[0], 1], [p.soldiers[1], 2], [p.blockers[2], 4]]);
  expect(new Set(p.blockers.map(xOf)).size).toBe(3);
  expect(amounts(p.mine, 3)).toEqual(p.preset);
  expect(screen.getByTestId(`lane-dies-${p.mine}-0`)).toBeTruthy();
});

it('trample over a pile: nothing goes past until each of them has what kills it', async () => {
  const p = await dividing('Wurm', 3);
  expect(amounts(p.mine, 4)).toEqual([2, 2, 2, 1]);
  act(() => { fireEvent.press(screen.getByTestId(`lane-part-${p.mine}-3`)); });
  expect(screen.getByTestId('damage-lethal')).toBeTruthy();
  act(() => { fireEvent.press(screen.getByText('Deal damage')); });
  expect(p.sent).toHaveLength(0);
  const short = amounts(p.mine, 4).findIndex((n, k) => k < 3 && n < 2);
  act(() => { fireEvent.press(screen.getByTestId(`lane-part-${p.mine}-${short}`)); });
  const last = amounts(p.mine, 4), d = deal(p);
  expect([...p.soldiers, 'p1'].map(d.on)).toEqual(last);
});

it('deathtouch over a pile: one is what kills each', async () => {
  const p = await dividing('Snake', 3);
  expect(p.parts.map((x) => x.need)).toEqual([1, 1, 1]);
  expect(amounts(p.mine, 3)).toEqual([1, 1, 1]);
  for (let k = 0; k < 3; k++) expect(screen.getByTestId(`lane-dies-${p.mine}-${k}`)).toBeTruthy();
});

it('more than the lane has room for: the list asks, a row for each, with what kills it and the damage it has', async () => {
  const p = await dividing('Ogre', 18, [], 1);
  expect(screen.queryByTestId('damage-ask')).toBeNull();
  expect(screen.getAllByLabelText(/^Soldier \(1\/2\): \d+$/)).toHaveLength(18);
  expect(screen.getByText('lethal: 1 · 1 damage marked this turn')).toBeTruthy();
  expect(p.parts).toHaveLength(18);
});

/** The list a question of `seat` is answered in, on its own phone; what Confirm sends. */
function list(t: { question: Question | undefined; view: (seat: number) => unknown }, taps: [plus: number, minus: number][]) {
  const seat = t.question!.seat, answered: number[][] = [];
  const s = render(<DivideBody q={t.question as Extract<Question, { kind: 'divide' }>} state={t.view(seat) as TableState} answer={(a) => { answered.push(a as number[]); }} />);
  for (const [plus, minus] of taps) { fireEvent.press(screen.getAllByText('−')[minus]); fireEvent.press(screen.getAllByText('+')[plus]); }
  fireEvent.press(screen.getByText(/^(Deal combat damage|Confirm the division)$/));
  s.unmount();
  return answered[0];
}
const pass = (t: JudgeTable, until: () => boolean, answer: () => unknown) => {
  for (let i = 0; i < 40 && !until(); i++) { const s = t.snap; if (s.pending) t.act(s.pending.seat, { kind: 'answer', seat: s.pending.seat, answer: answer() } as RulesAction); else if (s.stack.priority !== null) t.act(s.stack.priority, { kind: 'pass', seat: s.stack.priority }); else break; }
};
const tokens = (t: JudgeTable, seat: number, n: number) => { t.manual(seat, [{ type: 'token_create', seat, count: n, def: SOLDIER } as unknown as TableEvent]); return t.t.players[seat].zones.battlefield.filter((id) => t.t.cards[id].isToken); };

it('one blocker of several identical attackers: its damage is divided in the list, a row for each of them', () => {
  const t = new JudgeTable({ ...CARDS, Hydra: ['Creature — Hydra', '{G}', ['4', '9'], 'Hydra can block any number of creatures.'] }, [{ battlefield: ['Hydra'] }, {}]);
  const three = tokens(t, 1, 3), hydra = t.field(0, 'Hydra');
  // (Ana's turn: her three attack, the Hydra is put before all of them.)
  pass(t, () => t.question?.kind === 'divide' && t.question.seat === 0 && /damage/.test(t.question.text), () => { const q = t.question!; return q.kind === 'choose_objects' ? (q.seat === 1 ? three : /block/.test(q.text) ? (q.among.includes(hydra) ? [hydra] : three) : []) : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : []; });
  if (t.question?.kind !== 'divide') throw new Error(JSON.stringify([t.t.turn, t.snap.pending, t.snap.overlay.combat]).slice(0, 900));
  expect((t.question as { parts: { id: string }[] }).parts.map((x) => x.id)).toEqual(three);
  const said = list(t, [[1, 0], [2, 0]]);
  expect(said).toEqual([2, 1, 1]);
  t.act(0, { kind: 'answer', seat: 0, answer: said } as RulesAction);
  const dealt = (t.snap.overlay.combat ?? t.snap.overlay.lastCombat)!.dealt!.filter((l) => l.source === hydra);
  expect(three.map((id) => dealt.find((l) => 'iid' in l.to && l.to.iid === id)?.amount)).toEqual([2, 1, 1]);
});

it("a spell's damage divided among creatures alike: a row for each, and each takes its own", () => {
  const volley = { faces: [{ name: 'Volley', abilities: [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 4, divided: true }] }] }] };
  const g = new LiveTable({ Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], Volley: ['Sorcery', '', undefined, 0, '{0}'], Bear: ['Creature — Bear', '', ['2', '2']] }, [['Volley'], ['Bear', 'Bear', 'Bear']], { Volley: volley as never });
  g.put(1, 'Bear', 'Bear', 'Bear').act({ kind: 'start' });
  const three = g.field('Bear', 1);
  const settle = (until: () => boolean) => { for (let i = 0; i < 20 && !until(); i++) g.act(g.snap.pending ? { kind: 'answer', seat: 0, answer: three } : { kind: 'pass', seat: g.snap.stack.priority! }); };
  settle(() => g.t.step === 'main1' || g.t.step === undefined);
  g.act({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.hand.find((x) => g.t.defs[g.t.cards[x].defId].name === 'Volley')! } as RulesAction);
  settle(() => g.question?.kind === 'divide');
  expect((g.question as { parts: { id: string }[] }).parts.map((x) => x.id)).toEqual(three);
  const said = list({ question: g.question, view: () => g.t }, [[2, 0]]);
  expect(said).toEqual([1, 1, 2]);
  g.act({ kind: 'answer', seat: 0, answer: said });
  settle(() => !g.snap.stack.items.length);
  expect(g.field('Bear', 1)).toEqual(three.slice(0, 2));
  expect(three.slice(0, 2).map((id) => g.snap.overlay.damage[id])).toEqual([1, 1]);
});

it('before the division a hurt one stands out of the pile: its numbers are not said of the others', () => {
  const t = new JudgeTable(CARDS, [{ battlefield: ['Ogre'] }, {}]), them = tokens(t, 1, 3), s = t.snap;
  const combat = { attackingSeat: 0, attackers: [{ iid: t.field(0, 'Ogre'), defender: 1, blocked: true, blockedBy: them }], blockers: {} } as never;
  const blockers = (damage: Record<string, number>) => laneGroups({ ...t.t, rules: { ...s, overlay: { ...s.overlay, damage } } as never }, combat, 0, { damage: () => 0 })[0].fights[0].blockers.map((b) => b.iids);
  expect(blockers({})).toEqual([them]);
  expect(blockers({ [them[0]]: 1 })).toEqual([[them[0]], them.slice(1)]);
});

it('out of its own part of the lane only where the lane is empty: with a fight at another player, eight go to the list, two stand', () => {
  const room = (n: number, bear: boolean) => {
    const t = new JudgeTable(CARDS, [{ battlefield: ['Ogre', 'Bear'] }, {}, {}, {}]), them = tokens(t, 1, n), ogre = t.field(0, 'Ogre');
    t.act(0, { kind: 'advance', seat: 0, attackers: [{ iid: ogre, defender: 1 }, ...(bear ? [{ iid: t.field(0, 'Bear'), defender: 2 }] : [])] } as RulesAction);
    pass(t, () => t.question?.kind === 'divide', () => (t.question?.kind === 'choose_objects' ? (t.question.seat === 1 ? them : []) : t.question?.kind === 'choose_option' ? 0 : []));
    const v = t.view(0) as TableState, s = snapshotOf(v)!;
    return roomToDivide(v, s, readDivide(v, s, t.catalog.behaviourOf)!, 375, 540);
  };
  expect([room(8, false), room(8, true), room(2, true)]).toEqual([true, false, true]);
});

it('on a narrow phone a pile of eight has room in the lane, one of fourteen has not', () => {
  const room = (n: number, width: number) => {
    const t = new JudgeTable(CARDS, [{ battlefield: ['Ogre'] }, {}]), them = tokens(t, 1, n), ogre = t.field(0, 'Ogre');
    t.act(0, { kind: 'advance', seat: 0, attackers: [{ iid: ogre, defender: 1 }] } as RulesAction);
    pass(t, () => t.question?.kind === 'divide', () => (t.question?.kind === 'choose_objects' ? them : t.question?.kind === 'choose_option' ? 0 : []));
    const v = t.view(0) as TableState, s = snapshotOf(v)!;
    return roomToDivide(v, s, readDivide(v, s, t.catalog.behaviourOf)!, width, 540);
  };
  expect([room(3, 320), room(8, 375), room(14, 375)]).toEqual([true, true, false]);
});
