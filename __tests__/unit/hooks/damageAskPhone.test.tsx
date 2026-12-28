/**
 * Combat damage divided on the lane (docs/design/combat step 6), against the real engine: a double block is asked as
 * rows under the attacker; a tap gives one more; trample needs lethal on each blocker before any goes past; the answer
 * is what the engine takes. And the same rows from the "all at once" shape the engine session is building.
 */
import { act, renderHook } from '@testing-library/react-native';

import { divideAnswer, oneMore, readDivide, rowProblem, type DivideRow } from '@/components/table/damageAsk';
import { useDamageAsk } from '@/components/table/useDamageAsk';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import type { TableState } from '@/game/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const CARDS: Record<string, Spec> = { Wurm: ['Creature — Wurm', '{4}{G}{G}', ['6', '4'], 'Trample'], Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Wall: ['Creature — Wall', '{1}{W}', ['0', '4'], ''], Scout: ['Creature — Scout', '{W}', ['1', '1'], ''] };

/** Gabo's Wurm (6/4 trample) attacks Ana and is blocked by her Wall (0/4) and Scout (1/1): he is asked to divide its 6. */
function blocked() {
  const t = new JudgeTable(CARDS, [{ battlefield: ['Wurm'] }, { battlefield: ['Wall', 'Scout'] }]);
  const snap = () => t.t.rules as unknown as RulesSnapshot;
  t.act(0, { kind: 'advance', seat: 0, attackers: [{ iid: t.field(0, 'Wurm'), defender: 1 }] } as RulesAction);
  for (let i = 0; i < 30 && !(snap().pending?.seat === 0 && t.question?.kind === 'divide'); i++) {
    const q = snap().pending;
    if (q?.seat === 1 && q.kind === 'combat' && t.question?.kind === 'choose_objects') t.act(1, { kind: 'answer', seat: 1, answer: [t.field(1, 'Wall'), t.field(1, 'Scout')] } as RulesAction);
    else if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: t.question?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snap().stack.priority !== null) t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    else break;
  }
  if (t.question?.kind !== 'divide') throw new Error(`no division asked: ${JSON.stringify(snap().pending)} ${JSON.stringify(t.question)}`);
  return t;
}

it('the question becomes a row under the attacker; taps move the damage; trample wants lethal first; the engine takes the answer', () => {
  const t = blocked();
  const view = () => t.view(0) as TableState;
  const wurm = t.field(0, 'Wurm');
  const ask = readDivide(view(), view().rules as unknown as RulesSnapshot, t.catalog.behaviourOf)!;
  // (Every division of the step comes in one question since 28 December 2026.)
  expect(ask.together).toBe(true);
  expect(ask.rows.length).toBe(1);
  const row = ask.rows[0];
  expect(row).toMatchObject({ iid: wurm, total: 6, trample: true });
  expect(row.parts.map((p) => [p.need ?? null, !!p.past])).toEqual([[4, false], [1, false], [null, true]]);
  expect(rowProblem(row, row.preset)).toBeNull();

  const build = () => ({ snap: view().rules as unknown as RulesSnapshot, catalog: t.catalog, promptHidden: false, showPrompt: () => {}, act: (a: RulesAction) => { t.act(0, a); return true; } }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: TableState; r: RulesControls }) => useDamageAsk(state, r, { current: true }, new Set([wurm])), { initialProps: { state: view(), r: build() } });
  expect(h.result.current.active).toBe(true);
  expect(h.result.current.rows[0].amounts).toEqual(row.preset);
  // One more on the Scout: it comes from what went past the blockers.
  const before = h.result.current.rows[0].amounts;
  act(() => h.result.current.tap(wurm, 1));
  expect(h.result.current.rows[0].amounts).toEqual([before[0], before[1] + 1, before[2] - 1]);
  expect(h.result.current.ok).toBe(true);
  // Everything past the blockers while the Wall has less than kills it: said before it is sent.
  act(() => { for (let i = 0; i < 6; i++) h.result.current.tap(wurm, 2); });
  expect(h.result.current.rows[0].amounts[2]).toBe(6);
  expect(h.result.current.rows[0].problem).toBe('lethal');
  expect(h.result.current.ok).toBe(false);
  act(() => h.result.current.reset());
  expect(h.result.current.rows[0].amounts).toEqual(row.preset);
  // Dealt as divided: the Wurm's damage is no longer asked.
  act(() => h.result.current.confirm());
  expect(t.question?.kind === 'divide' && (t.question as { text: string }).text.includes('Wurm')).toBe(false);
});

it('a division changed by taps is the one the engine deals', () => {
  const t = blocked();
  const view = () => t.view(0) as TableState;
  const wurm = t.field(0, 'Wurm');
  const snap = () => t.t.rules as unknown as RulesSnapshot;
  const build = () => ({ snap: view().rules as unknown as RulesSnapshot, catalog: t.catalog, promptHidden: false, showPrompt: () => {}, act: (a: RulesAction) => { t.act(0, a); return true; } }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: TableState; r: RulesControls }) => useDamageAsk(state, r, { current: true }, new Set([wurm])), { initialProps: { state: view(), r: build() } });
  const life = t.t.players[1].life;
  const preset = h.result.current.rows[0].amounts;
  expect(preset[2]).toBeGreaterThan(0);
  // Everything that went past the blockers goes on the Scout instead: Ana takes nothing.
  act(() => { for (let i = 0; i < preset[2]; i++) h.result.current.tap(wurm, 1); });
  expect(h.result.current.rows[0].amounts).toEqual([preset[0], preset[1] + preset[2], 0]);
  act(() => h.result.current.confirm());
  for (let i = 0; i < 30 && snap().overlay.combat; i++) {
    const q = snap().pending;
    if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: t.question?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snap().stack.priority !== null) t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    else break;
  }
  expect(snap().overlay.combat ?? null).toBeNull();
  expect(t.t.players[1].life).toBe(life);
});

/** Gabo's Wurm AND his Bear attack Ana; she blocks each with two creatures: he owes two divisions in the same damage step. */
function twoBlocked() {
  const t = new JudgeTable({ ...CARDS, Ox: ['Creature — Ox', '{2}{W}', ['1', '3'], ''], Cub: ['Creature — Bear', '{G}', ['1', '1'], ''] }, [{ battlefield: ['Wurm', 'Bear'] }, { battlefield: ['Wall', 'Scout', 'Ox', 'Cub'] }]);
  const snap = () => t.t.rules as unknown as RulesSnapshot;
  const [wurm, bear] = [t.field(0, 'Wurm'), t.field(0, 'Bear')];
  t.act(0, { kind: 'advance', seat: 0, attackers: [{ iid: wurm, defender: 1 }, { iid: bear, defender: 1 }] } as RulesAction);
  const on = (name: string) => t.field(1, name);
  const want: Record<string, string> = { [on('Wall')]: wurm, [on('Scout')]: wurm, [on('Ox')]: bear, [on('Cub')]: bear };
  for (let i = 0; i < 40 && !(snap().pending?.seat === 0 && t.question?.kind === 'divide'); i++) {
    const p = snap().pending, q = t.question as { kind?: string; options?: string[]; text?: string; among?: string[] } | undefined;
    if (p?.seat === 1 && p.kind === 'combat' && q?.kind === 'choose_objects' && /block with which/i.test(q.text ?? '')) t.act(1, { kind: 'answer', seat: 1, answer: Object.keys(want) } as RulesAction);
    else if (p?.seat === 1 && q?.kind === 'choose_option' && /blocks which attacker/.test(q.text ?? '')) {
      // "Wall blocks which attacker?": the option that names the attacker it was meant for.
      const blocker = Object.keys(want).find((b) => (q.text ?? '').includes(`: ${t.t.defs[t.t.cards[b].defId].name} blocks`))!;
      const name = t.t.defs[t.t.cards[want[blocker]].defId].name;
      t.act(1, { kind: 'answer', seat: 1, answer: Math.max(0, (q.options ?? []).findIndex((o) => o.startsWith(name))) } as RulesAction);
    } else if (p) t.act(p.seat, { kind: 'answer', seat: p.seat, answer: q?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snap().stack.priority !== null) t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    else break;
  }
  if (t.question?.kind !== 'divide') throw new Error(`no division asked: ${JSON.stringify(snap().pending)} ${JSON.stringify(t.question)}`);
  return { t, wurm, bear };
}
const playOut = (t: JudgeTable) => {
  const snap = () => t.t.rules as unknown as RulesSnapshot;
  for (let i = 0; i < 30 && snap().overlay.combat; i++) {
    const q = snap().pending;
    if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: t.question?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snap().stack.priority !== null) t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    else break;
  }
};

it('two attackers to divide in ONE question: both rows on the lane, one answer deals both', () => {
  const { t, wurm, bear } = twoBlocked();
  const view = () => t.view(0) as TableState;
  const q = t.question as { all?: { iid: string }[] };
  expect(q.all?.map((r) => r.iid)).toEqual([wurm, bear]);
  const ask = readDivide(view(), view().rules as unknown as RulesSnapshot, t.catalog.behaviourOf)!;
  expect(ask.together).toBe(true);
  expect(ask.rows.map((r) => [r.iid, r.total, r.parts.length])).toEqual([[wurm, 6, 3], [bear, 2, 2]]);
  // The defending player's phone meanwhile: nothing to divide, and nothing of the question but that Gabo is asked.
  const theirs = t.view(1) as TableState;
  const theirSnap = theirs.rules as unknown as RulesSnapshot;
  expect(readDivide(theirs, theirSnap, t.catalog.behaviourOf, 1)).toBeNull();
  expect(theirSnap.pending?.seat).toBe(0);
  expect(theirSnap.private[String(1)]?.question ?? null).toBeNull();
  const build = () => ({ snap: view().rules as unknown as RulesSnapshot, catalog: t.catalog, promptHidden: false, showPrompt: () => {}, act: (a: RulesAction) => { t.act(0, a); return true; } }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: TableState; r: RulesControls }) => useDamageAsk(state, r, { current: true }, new Set([wurm, bear])), { initialProps: { state: view(), r: build() } });
  expect(h.result.current.active).toBe(true);
  expect(h.result.current.rows.length).toBe(2);
  // The Bear's 2: both on the Cub instead of the engine's own division. Only that row moves.
  const before = h.result.current.rows.map((r) => r.amounts);
  act(() => { h.result.current.tap(bear, 1); h.result.current.tap(bear, 1); });
  expect(h.result.current.rows[0].amounts).toEqual(before[0]);
  expect(h.result.current.rows[1].amounts).toEqual([0, 2]);
  expect(h.result.current.ok).toBe(true);
  act(() => h.result.current.confirm());
  // One answer: nothing of the two is asked again.
  expect(t.question?.kind === 'divide').toBe(false);
  playOut(t);
  expect((t.t.rules as unknown as RulesSnapshot).overlay.combat ?? null).toBeNull();
  // The Ox (1/3) took none of the Bear's damage and is still there; the Cub is not.
  expect(t.find(1, 'Ox').length).toBe(1);
  expect(t.find(1, 'Cub').length).toBe(0);
});

it('the old sheet still works with the combined question: it answers the first creature alone, and the rest are asked next', () => {
  const { t, wurm, bear } = twoBlocked();
  const first = t.question as { kind: 'divide'; total: number; preset: number[]; all?: { iid: string }[] };
  expect(first.total).toBe(6);
  // DivideBody sends the numbers of the creature it shows (number[]), as before the change.
  t.act(0, { kind: 'answer', seat: 0, answer: first.preset } as RulesAction);
  const second = t.question as { kind?: string; total?: number; preset?: number[]; all?: { iid: string }[] };
  expect(second.kind).toBe('divide');
  expect(second.total).toBe(2);
  expect(second.all?.map((r) => r.iid)).toEqual([bear]);
  t.act(0, { kind: 'answer', seat: 0, answer: second.preset } as RulesAction);
  expect(t.question?.kind === 'divide').toBe(false);
  expect(wurm).toBeTruthy();
});

it('not on the lane (no second board, or its creature is not an attacker there): the sheet asks, as before', () => {
  const t = blocked();
  const view = () => t.view(0) as TableState;
  const r = { snap: view().rules as unknown as RulesSnapshot, catalog: t.catalog, promptHidden: false, showPrompt: () => {}, act: () => true } as unknown as RulesControls;
  expect(renderHook(() => useDamageAsk(view(), r, { current: false }, new Set([t.field(0, 'Wurm')]))).result.current.active).toBe(false);
  expect(renderHook(() => useDamageAsk(view(), r, { current: true }, new Set<string>())).result.current.active).toBe(false);
});

it('one more: from what lies past first, then from the part with the most to spare; the "all at once" shape gives a row per creature', () => {
  const row: DivideRow = { iid: 'a', name: 'A', total: 6, trample: true, preset: [4, 1, 1], parts: [{ id: 'x', label: 'X', need: 4 }, { id: 'y', label: 'Y', need: 1 }, { id: 'p1', label: 'Ana', past: true }] };
  expect(oneMore(row, [4, 1, 1], 1)).toEqual([4, 2, 0]);
  expect(oneMore(row, [4, 2, 0], 0)).toEqual([5, 1, 0]);
  expect(oneMore(row, [6, 0, 0], 0)).toEqual([6, 0, 0]);
  // A point given to nobody (the sheet was left with 5 of 6): a tap gives it, taking from no one.
  expect(oneMore(row, [3, 2, 0], 1)).toEqual([3, 3, 0]);
  expect(rowProblem(row, [3, 2, 0])).toBe('sum');
  expect(rowProblem(row, [3, 1, 2])).toBe('lethal');
  expect(rowProblem(row, [4, 1, 2])).toBe('sum');
  const state = { turn: 3 } as TableState;
  const all = [{ iid: 'a', name: 'A', total: 6, parts: row.parts, preset: [4, 1, 1], trample: true as const, was: [3, 1, 2], problem: 'A must assign lethal damage first' }, { iid: 'b', name: 'B', total: 2, parts: [{ id: 'z', label: 'Z' }, { id: 'w', label: 'W' }], preset: [2, 0] }];
  const snap = { pending: { seat: 0, kind: 'combat', text: 'divide', ask: { key: 'divideTrample', p: { card: 'A', x: 6 } }, answers: [] }, private: { 0: { question: { kind: 'divide', seat: 0, total: 6, parts: row.parts, preset: [4, 1, 1], text: 'divide', all } } } } as unknown as RulesSnapshot;
  const ask = readDivide(state, snap, undefined)!;
  expect(ask.together).toBe(true);
  expect(ask.rows.map((r) => [r.iid, r.preset, r.problem ?? null])).toEqual([['a', [3, 1, 2], 'A must assign lethal damage first'], ['b', [2, 0], null]]);
  expect(divideAnswer(ask, [[4, 1, 1], [1, 1]])).toEqual([[4, 1, 1], [1, 1]]);
});
