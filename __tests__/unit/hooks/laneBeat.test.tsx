/**
 * The damage moment on the lane, the part every option shares (docs/design/combat step 6c), against the real engine:
 * what is kept of a combat that has just dealt its damage (the blocks as they stood, the steps, what got through), and
 * the hold: blocks shown first when they came with the damage, then the steps, then closed; a tap ends it at once.
 */
import { act, renderHook } from '@testing-library/react-native';

import { BEAT_MS, beatPhases, readLastFight } from '@/components/table/laneBeat';
import { laneGroups } from '@/components/table/laneModel';
import { useLaneBeat } from '@/components/table/useLaneBeat';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { combatDamageOf } from '@/rules/engine/combat';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import type { TableState } from '@/game/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const CARDS: Record<string, Spec> = { Wurm: ['Creature — Wurm', '{4}{G}{G}', ['6', '4'], 'Trample'], Knight: ['Creature — Knight', '{W}{W}', ['2', '2'], 'First strike'], Wall: ['Creature — Wall', '{1}{W}', ['0', '4'], ''], Scout: ['Creature — Scout', '{W}', ['1', '1'], ''], Cub: ['Creature — Bear', '{G}', ['1', '1'], ''] };
const snapOf = (t: JudgeTable) => t.t.rules as unknown as RulesSnapshot;

/** Gabo attacks Ana with his Wurm (6/4 trample; she blocks it with Wall and Scout) and, when `knight`, his first striker (blocked by her Cub). The states this phone sees on the way are kept. */
function fought(knight = false) {
  const t = new JudgeTable(CARDS, [{ battlefield: ['Wurm', ...(knight ? ['Knight'] : [])] }, { battlefield: ['Wall', 'Scout', 'Cub'] }]);
  const wurm = t.field(0, 'Wurm'), kn = knight ? t.field(0, 'Knight') : null;
  const states: TableState[] = [t.view(0) as TableState];
  const keep = () => states.push(t.view(0) as TableState);
  t.act(0, { kind: 'advance', seat: 0, attackers: [{ iid: wurm, defender: 1 }, ...(kn ? [{ iid: kn, defender: 1 }] : [])] } as RulesAction); keep();
  const want: Record<string, string> = { [t.field(1, 'Wall')]: wurm, [t.field(1, 'Scout')]: wurm, ...(kn ? { [t.field(1, 'Cub')]: kn } : {}) };
  for (let i = 0; i < 60 && (snapOf(t).overlay.combat || !snapOf(t).overlay.lastCombat); i++) {
    const p = snapOf(t).pending, q = t.question as { kind?: string; options?: string[]; text?: string; preset?: number[]; all?: { preset: number[] }[] } | undefined;
    if (p?.seat === 1 && p.kind === 'combat' && q?.kind === 'choose_objects' && /block with which/i.test(q.text ?? '')) t.act(1, { kind: 'answer', seat: 1, answer: Object.keys(want) } as RulesAction);
    else if (p?.seat === 1 && q?.kind === 'choose_option' && /blocks which attacker/.test(q.text ?? '')) {
      const blocker = Object.keys(want).find((b) => (q.text ?? '').includes(`: ${t.t.defs[t.t.cards[b].defId].name} blocks`))!;
      t.act(1, { kind: 'answer', seat: 1, answer: Math.max(0, (q.options ?? []).findIndex((o) => o.startsWith(t.t.defs[t.t.cards[want[blocker]].defId].name))) } as RulesAction);
    } else if (p && q?.kind === 'divide') t.act(p.seat, { kind: 'answer', seat: p.seat, answer: q.all ? q.all.map((r) => r.preset) : q.preset } as RulesAction);
    else if (p) t.act(p.seat, { kind: 'answer', seat: p.seat, answer: q?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snapOf(t).stack.priority !== null) t.act(snapOf(t).stack.priority!, { kind: 'pass', seat: snapOf(t).stack.priority! });
    else break;
    keep();
  }
  if (snapOf(t).overlay.combat || !snapOf(t).overlay.lastCombat?.dealt?.length) throw new Error(`the combat did not end with damage: ${JSON.stringify(snapOf(t).pending)}`);
  return { t, wurm, kn, states };
}
const rulesOf = (t: JudgeTable, state: TableState) => ({ snap: state.rules as unknown as RulesSnapshot, catalog: t.catalog }) as unknown as RulesControls;

it('what is kept of the combat: the blocks as they stood (the dead too), the step, and what got through', () => {
  const { t, wurm } = fought();
  const state = t.view(0) as TableState;
  const f = readLastFight(state, (state.rules as unknown as RulesSnapshot).overlay)!;
  expect(f.combat.attackers.map((a) => [a.iid, a.blockedBy.length])).toEqual([[wurm, 2]]);
  expect(f.beats.map((b) => [b.step, b.firstStrike])).toEqual([[1, false]]);
  // 6 trample into a 0/4 and a 1/1: 4 and 1 kill them, 1 goes on to Ana: the number the lane showed at "blocks declared".
  expect(f.through[wurm]).toBe(1);
  // The lane draws it with the same model as a combat that is on: one fight, both blockers under the attacker.
  const groups = laneGroups(state, f.combat, 0, { damage: combatDamageOf({ table: state, overlay: (state.rules as unknown as RulesSnapshot).overlay }, t.catalog.behaviourOf), through: (iid) => f.through[iid] ?? null });
  expect(groups.length).toBe(1);
  expect(groups[0].fights[0].blockers.reduce((n, b) => n + b.iids.length, 0)).toBe(2);
  expect(groups[0].total).toBe(1);
  expect(beatPhases(f, { blocks: true, first: false })).toEqual(['rest']);
  expect(beatPhases(f, { blocks: false, first: false })).toEqual(['blocks', 'rest']);
});

it('first strike is a step of its own', () => {
  const { t } = fought(true);
  const state = t.view(0) as TableState;
  const f = readLastFight(state, (state.rules as unknown as RulesSnapshot).overlay)!;
  expect(f.beats.map((b) => [b.step, b.firstStrike])).toEqual([[1, true], [2, false]]);
  expect(beatPhases(f, { blocks: false, first: false })).toEqual(['blocks', 'first', 'rest']);
  expect(beatPhases(f, { blocks: true, first: true })).toEqual(['rest']);
});

describe('the hold', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const mount = (t: JudgeTable, state: TableState, lane = true) => renderHook(({ s }: { s: TableState }) => useLaneBeat(s, rulesOf(t, s), { current: lane }), { initialProps: { s: state } });

  it('the blocks were seen while the combat was on: the lane stays for the damage step, then closes', () => {
    const { t, states } = fought();
    const h = mount(t, states[0]);
    for (const s of states.slice(1, -1)) act(() => h.rerender({ s }));
    expect(h.result.current.fight).toBeNull();
    act(() => h.rerender({ s: states[states.length - 1] }));
    // Held in the very drawing in which the combat ends.
    expect(h.result.current.fight?.combat.attackers.length).toBe(1);
    expect(h.result.current.phases).toEqual(['rest']);
    act(() => { jest.advanceTimersByTime(BEAT_MS.rest - 1); });
    expect(h.result.current.fight).not.toBeNull();
    act(() => { jest.advanceTimersByTime(2); });
    expect(h.result.current.fight).toBeNull();
    // Drawn again with the same state: it is not played twice.
    act(() => h.rerender({ s: { ...states[states.length - 1] } }));
    expect(h.result.current.fight).toBeNull();
  });

  it('blocks and damage came in one update: the blocks are held first, then the first-strike step, then the rest', () => {
    const { t, states } = fought(true);
    const h = mount(t, states[0]);
    act(() => h.rerender({ s: states[states.length - 1] }));
    expect(h.result.current.phases).toEqual(['blocks', 'first', 'rest']);
    act(() => { jest.advanceTimersByTime(BEAT_MS.blocks + BEAT_MS.first + BEAT_MS.rest - 1); });
    expect(h.result.current.fight).not.toBeNull();
    act(() => { jest.advanceTimersByTime(2); });
    expect(h.result.current.fight).toBeNull();
  });

  it('a tap ends it at once and nothing is lost; a phone that opens on a finished combat shows nothing; no lane, no hold', () => {
    const { t, states } = fought();
    const end = states[states.length - 1];
    const h = mount(t, states[0]);
    act(() => h.rerender({ s: end }));
    expect(h.result.current.fight).not.toBeNull();
    act(() => h.result.current.end());
    expect(h.result.current.fight).toBeNull();
    act(() => { jest.advanceTimersByTime(5000); });
    expect(h.result.current.fight).toBeNull();
    // The state is the table's own: the combat's result is all there.
    expect((end.rules as unknown as RulesSnapshot).overlay.lastCombat?.dealt?.length).toBeGreaterThan(0);
    expect(mount(t, end).result.current.fight).toBeNull();
    const none = mount(t, states[0], false);
    act(() => none.rerender({ s: end }));
    expect(none.result.current.fight).toBeNull();
  });
});
