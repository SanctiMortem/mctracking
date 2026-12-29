/**
 * What stands on the combat stage (stageModel.ts), from the real engine: the same combat as the attacker, the player
 * attacked and a third player see it, step by step.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { swapSeats } from '@/game/view';
import type { TableState } from '@/game';
import { combatWaits, laneWords } from '@/components/table/laneWords';
import { stageModel, stageOpen } from '@/components/table/stageModel';
import { swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';

import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const NAMES = Array.from({ length: 4 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const NO_PICK = { ask: null, active: false, pairs: new Map(), sent: false, follows: null } as never;

function table() { return new JudgeTable(CARDS, [0, 1, 2].map(() => ({ battlefield: [...NAMES, 'Forest', 'Forest'], hand: ['Forest'] }))); }
/** The table as `seat`'s phone has it: its own player is seat 0. */
function seen(t: JudgeTable, seat: number) {
  const s = swapSeats(t.view(seat) as TableState, seat, 0);
  const snap = swapSnapshotSeats(t.view(seat).rules as unknown as RulesSnapshot, seat, 0);
  const state = { ...s, rules: snap as unknown as TableState['rules'] };
  return { state, snap, open: stageOpen(state, snap), model: () => stageModel(state, snap, { pick: NO_PICK, damage: () => 2 }) };
}
const step = (t: JudgeTable) => { const q = t.snap.pending; if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: q.kind === 'combat' ? [] : 0 } as RulesAction); else t.act(t.snap.stack.priority!, { kind: 'pass', seat: t.snap.stack.priority! }); };

it('outside combat there is no stage', () => {
  expect(seen(table(), 0).open).toBe(false);
});

it('while somebody chooses attackers it is open for everybody, and names who chooses', () => {
  const t = table();
  t.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
  for (let i = 0; i < 12 && t.snap.pending?.kind !== 'combat'; i++) step(t);
  expect(t.snap.pending).toMatchObject({ seat: 0, kind: 'combat' });
  expect(seen(t, 0).open).toBe(true);
  const ana = seen(t, 1);
  expect(ana.open).toBe(true);
  const m = ana.model();
  expect(m).toMatchObject({ step: 0, choosing: 1, fights: new Map() });
  // Every opponent has a part with their creatures in it, as pictures; nobody's lands.
  expect(m.input.parts.map((p) => p.pictures.length)).toEqual([4, 4]);
  expect([...m.lands.values()]).toEqual([2, 2]);
  // (On Ana's phone the one who attacks sits at seat 1.)
  expect(laneWords(ana.state, ana.snap, m)).toEqual({ title: 'Gabo is choosing attackers', does: 'You block next · nothing to do yet' });
  expect(combatWaits(ana.state, ana.snap)).toBe('Gabo');
  expect(combatWaits(seen(t, 0).state, seen(t, 0).snap)).toBeNull();
});

describe('a combat: two at Ana, one at Cara', () => {
  const t = table();
  const [a, b, c] = t.t.players[0].zones.battlefield.filter((id) => /Beast/.test(t.t.defs[t.t.cards[id].defId].name));
  // (Both hold every priority, or the engine goes straight on to the blocks: nobody has anything to answer with.)
  for (const seat of [0, 1]) t.act(seat, { kind: 'hold', seat, mode: 'all' } as RulesAction);
  t.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
  /** Two at Ana, the third at Cara; Ana's first Beast blocks the first. */
  const reply = () => {
    const q = t.question as { seat: number; kind: string; text: string; options?: string[] }, name = (id: string) => t.t.defs[t.t.cards[id].defId].name;
    // (First "all at one of them": no, each their own.)
    const split = q.kind === 'choose_option' && q.seat === 0 && ![a, b, c].some((x) => q.text.includes(name(x)));
    const answer = split ? q.options!.length - 1 : q.kind === 'choose_option' ? Math.max(0, q.options!.findIndex((o) => (/attacks whom/.test(q.text) ? o.startsWith(q.text.includes(name(c)) ? 'Cara' : 'Ana') : o.startsWith(name(a)))))
      : /attack/.test(q.text) && q.seat === 0 ? [a, b, c] : q.seat === 1 ? [t.t.players[1].zones.battlefield.find((id) => /Beast/.test(name(id)))!] : [];
    t.act(q.seat, { kind: 'answer', seat: q.seat, answer } as RulesAction);
  };
  for (let i = 0; i < 30 && !t.snap.overlay.combat?.attackers.length; i++) if (t.snap.pending) reply(); else step(t);
  const say = (seat: number) => { const s = seen(t, seat), m = s.model(); return [laneWords(s.state, s.snap, m).title, laneWords(s.state, s.snap, m).does, combatWaits(s.state, s.snap)]; };
  const declared = [0, 1, 2].map(say);
  for (let i = 0; i < 12 && !(t.snap.pending?.kind === 'combat' && t.snap.pending.seat === 1); i++) step(t);

  it('the attacker: a part each, one row until there are blocks, and who chooses them', () => {
    const m = seen(t, 0).model();
    expect(m).toMatchObject({ kind: 'attack', step: 1, choosing: 1, blocked: false });
    expect(m.input).toMatchObject({ two: false, sent: true });
    expect(m.input.parts.map((p) => p.groups.flatMap((g) => g.fights.map((f) => f.key)))).toEqual([[a, b], [c]]);
    expect(m.totals.map((x) => [x.part, x.name, x.total])).toEqual([[1, 'Ana', 4], [2, 'Cara', 2]]);
  });
  it('the player attacked: what comes at them, two rows at once, the rest small at the edge', () => {
    const m = seen(t, 1).model();
    expect(m).toMatchObject({ kind: 'defend', step: 1, choosing: null });
    expect(m.input.two).toBe(true);
    expect(m.input.foes?.map((f) => f.key)).toEqual([a, b]);
    expect(m.input.others?.flatMap((o) => o.ids)).toEqual([c]);
  });
  it('what each phone reads: declared, then whose blocks are awaited', () => {
    expect(declared[0]).toEqual(['Attackers declared', 'Anyone may respond · next: blockers', null]);
    expect(declared[1].slice(0, 2)).toEqual(['Attackers declared', 'next: blockers']);
    expect(declared[1][2]).toBe('Gabo');
    expect(say(0)).toEqual(['Ana is choosing blocks', 'They show here as soon as they are declared', 'Ana']);
    expect(say(2)).toEqual(['Ana is choosing blocks', 'They show here as soon as they are declared', 'Ana']);
  });
  it('a creature that attacks is no picture as well', () => {
    for (const s of [0, 1, 2]) {
      const m = seen(t, s).model();
      const pictures = new Set(m.input.parts.flatMap((p) => p.pictures));
      for (const x of [a, b, c]) expect(pictures.has(x)).toBe(false);
    }
  });
  it('blocks in: how many are blocked and what gets through', () => {
    for (let i = 0; i < 12 && t.snap.pending; i++) reply();
    const s = seen(t, 0), m = stageModel(s.state, s.snap, { pick: NO_PICK, damage: () => 2, through: (id) => (s.snap.overlay.combat!.attackers.find((q) => q.iid === id)!.blocked ? 0 : 2) });
    expect(m).toMatchObject({ blocked: true, step: 1, input: { two: true } });
    expect(laneWords(s.state, s.snap, m)).toEqual({ title: '1 of 3 blocked', does: 'Gets through: 2 to Ana · 2 to Cara' });
  });
  it('and it ends with the combat', () => {
    for (let i = 0; i < 40 && t.snap.overlay.combat; i++) step(t);
    expect([0, 1, 2].map((s) => seen(t, s).open)).toEqual([false, false, false]);
  });
});

it('attackers are named and the engine asks at whom they go: the lane stays open for everybody, still their attack', () => {
  const t = table();
  t.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
  for (let i = 0; i < 12 && t.snap.pending?.kind !== 'combat'; i++) step(t);
  t.act(0, { kind: 'answer', seat: 0, answer: t.t.players[0].zones.battlefield.slice(0, 2) } as RulesAction);
  expect(t.snap.pending!.text).toMatch(/attack whom/);
  for (const seat of [0, 1, 2]) expect([seat, seen(t, seat).open]).toEqual([seat, true]);
  expect(seen(t, 0).model().kind).toBe('attack');
  expect(seen(t, 1).model()).toMatchObject({ kind: 'defend', step: 0, attacker: 1, choosing: 1 });
});
