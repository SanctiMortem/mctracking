/**
 * Combat damage divided in one question per player (510.1): every creature of theirs whose damage is theirs to divide, in one
 * answer, judged together (702.19b). The numbers of the first alone are still an answer, as an older phone sends them.
 */
import type { TableState } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { rulesStep } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { Answer, Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Wurm: ['Creature — Wurm', '', ['6', '9']], Drake: ['Creature — Drake', '', ['4', '9']],
  Maw: ['Creature — Dinosaur', 'Trample', ['6', '9']], Boar: ['Creature — Boar', 'Trample', ['5', '9']],
  Swift: ['Creature — Scout', 'First strike', ['3', '9']],
  Bear: ['Creature — Bear', '', ['2', '2']], Ox: ['Creature — Ox', '', ['1', '4']], Elk: ['Creature — Elk', '', ['1', '3']], Ram: ['Creature — Ram', '', ['1', '3']],
  Hydra: ['Creature — Hydra', '', ['4', '9']],
  Asp: ['Creature — Snake', 'Deathtouch', ['4', '9']], Mole: ['Creature — Mole', '', ['4', '9']],
};
/** "This creature can block an additional creature each combat." */
const HYDRA = { name: 'Hydra', faces: [{ name: 'Hydra', abilities: [{ kind: 'static', effect: { kind: 'extra_block', what: { quantifier: 'this', noun: 'creature' }, amount: 1 } }] }] } as unknown as CardBehaviour;
/** "You may have it assign its combat damage as though it weren't blocked." */
const MOLE = { name: 'Mole', faces: [{ name: 'Mole', abilities: [{ kind: 'static', effect: { kind: 'assign_as_unblocked', what: { quantifier: 'this', noun: 'creature' } } }] }] } as unknown as CardBehaviour;
type Divide = Extract<Question, { kind: 'divide' }>;
/** Gabo attacks; Ana's creatures block whom they are said to; the damage question (if any) is open. */
function fight(attackers: string[], blocks: [string, string[]][], first: (g: LiveTable) => void = () => {}) {
  const g = new LiveTable(CARDS, [attackers, blocks.map(([b]) => b)], { Hydra: HYDRA, Mole: MOLE }).put(0, ...attackers).put(1, ...blocks.map(([b]) => b)).act({ kind: 'start' });
  first(g);
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'answer', seat: 0, answer: attackers.flatMap((n) => g.field(n)) });
  g.act({ kind: 'answer', seat: 1, answer: blocks.flatMap(([b]) => g.field(b, 1)) });
  for (let i = 0; i < 12 && g.question && g.question.seat === 1 && g.question.kind !== 'divide'; i++) {
    const q = g.question, [, whom] = blocks.find(([b]) => q.text.includes(b))!;
    g.act({ kind: 'answer', seat: 1, answer: q.kind === 'choose_option' ? q.options.findIndex((o) => o.startsWith(whom[0])) : q.kind === 'choose_objects' ? whom.map((n) => g.field(n)[0]) : false });
  }
  return g;
}
const all = (g: LiveTable) => (g.question as Divide).all!;
const sends = (g: LiveTable, answer: unknown, seat = 0) => g.act({ kind: 'answer', seat, answer: answer as Answer });
const damage = (g: LiveTable, name: string, seat = 1) => g.snap.overlay.damage[g.field(name, seat)[0]];

it('two attackers, each blocked by two: one question, a row for each, one answer', () => {
  const g = fight(['Wurm', 'Drake'], [['Ox', ['Wurm']], ['Elk', ['Wurm']], ['Bear', ['Drake']], ['Ram', ['Drake']]]);
  expect(all(g).map((x) => [x.iid, x.name, x.total, x.parts.map((p) => p.id), x.preset])).toEqual([
    [g.field('Wurm')[0], 'Wurm', 6, ['Ox', 'Elk'].map((n) => g.field(n, 1)[0]), [4, 2]], [g.field('Drake')[0], 'Drake', 4, ['Bear', 'Ram'].map((n) => g.field(n, 1)[0]), [2, 2]],
  ]);
  // The parts stand as its blockers do.
  expect(all(g).map((x) => x.parts.map((p) => p.id))).toEqual(g.snap.overlay.combat!.attackers.map((a) => a.blockedBy));
  expect(g.question).toMatchObject({ total: 6, parts: all(g)[0].parts, preset: all(g)[0].preset });
  sends(g, [[3, 3], [1, 3]]);
  expect(g.question).toBeUndefined();
  expect([damage(g, 'Ox'), damage(g, 'Bear')]).toEqual([3, 1]);
  expect([g.field('Elk', 1), g.field('Ram', 1)]).toEqual([[], []]);
  expect(g.replayed()).toEqual(g.t);
});

it('the numbers of the first alone, as an older phone answers: the second is asked then', () => {
  const g = fight(['Wurm', 'Drake'], [['Ox', ['Wurm']], ['Elk', ['Wurm']], ['Bear', ['Drake']], ['Ram', ['Drake']]]);
  sends(g, [3, 3]);
  expect(all(g).map((x) => x.name)).toEqual(['Drake']);
  sends(g, [1, 3]);
  expect(g.question).toBeUndefined();
  expect([damage(g, 'Ox'), damage(g, 'Bear')]).toEqual([3, 1]);
});

it('one row that is not allowed: that creature is marked, both are asked again with what was sent, and the preset is allowed', () => {
  const g = fight(['Maw', 'Boar'], [['Ox', ['Maw']], ['Elk', ['Boar']]]);
  expect(all(g).map((x) => [x.name, x.trample, x.parts.map((p) => [p.need, p.past])])).toEqual([['Maw', true, [[4, undefined], [undefined, true]]], ['Boar', true, [[3, undefined], [undefined, true]]]]);
  sends(g, [[4, 2], [1, 4]]);
  expect(all(g).map((x) => [x.name, x.was, !!x.problem])).toEqual([['Maw', [4, 2], false], ['Boar', [1, 4], true]]);
  expect(g.question!.text).toMatch(/^Not allowed: Boar: trample needs lethal/);
  sends(g, defaultAnswer(g.question!));
  expect(g.question).toBeUndefined();
  expect(g.t.players[1].life).toBe(40 - 2 - 2);
});

it('a row that does not add up is refused, with the name of the creature, and nothing changes', () => {
  const g = fight(['Wurm', 'Drake'], [['Ox', ['Wurm']], ['Elk', ['Wurm']], ['Bear', ['Drake']], ['Ram', ['Drake']]]);
  for (const a of [[[3, 3], [1, 1]], [[3, 3], [5, -1]]]) expect(rulesStep(g.t, { kind: 'answer', seat: 0, answer: a }, g.behaviourOf)).toMatchObject({ events: [], error: 'Drake: divide exactly 4' });
  for (const a of [[[3, 3]], [[3, 3], [4]], [[3, 3], ['2', 2]], [[3, 3], [2, 2], [1]]]) expect(rulesStep(g.t, { kind: 'answer', seat: 0, answer: a as never }, g.behaviourOf).error).toBeTruthy();
  expect(all(g)).toHaveLength(2);
});

it('lethal counts what the other rows of the same answer assign (702.19b)', () => {
  // The Hydra blocks both tramplers: 9 toughness, 6 and 5 damage. Between them they need 9; one alone could not reach it.
  const g = fight(['Maw', 'Boar'], [['Hydra', ['Maw', 'Boar']]]);
  const rows = all(g);
  expect(rows.map((x) => x.name)).toContain('Boar');
  const boar = rows.findIndex((x) => x.name === 'Boar');
  sends(g, rows.map((x, k) => (k === boar ? [3, 2] : x.name === 'Maw' ? [6, 0] : x.preset)));
  // Then Ana: the Hydra's own damage, between the two.
  expect(g.question).toMatchObject({ kind: 'divide', seat: 1, total: 4 });
  expect(all(g).map((x) => x.name)).toEqual(['Hydra']);
  sends(g, [[1, 3]], 1);
  expect(g.t.players[1].life).toBe(38);
  expect([damage(g, 'Maw', 0), damage(g, 'Boar', 0)].sort()).toEqual([1, 3]);
});

it('first strike and regular damage are two questions (510.4)', () => {
  const g = fight(['Swift', 'Wurm'], [['Ox', ['Swift']], ['Elk', ['Swift']], ['Bear', ['Wurm']], ['Ram', ['Wurm']]]);
  expect(all(g).map((x) => x.name)).toEqual(['Swift']);
  sends(g, [[0, 3]]);
  for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(all(g).map((x) => x.name)).toEqual(['Wurm']);
});

it('a game saved at the "Deal combat damage" button goes on when it is pressed', () => {
  const g = fight(['Wurm', 'Drake'], [['Ox', ['Wurm']], ['Elk', ['Wurm']]]);
  const s = g.snap, q = { kind: 'choose_option', seat: 0, options: ['Deal combat damage'], text: 'Combat damage: Wurm deals 6 to Ox', ask: { key: 'combatDamage', p: {} } };
  const old = { ...s, pending: { kind: 'combat', seat: 0, text: q.text, ask: q.ask, answers: [] }, private: { 0: { question: q } } };
  g.t = { ...g.t, rules: old as unknown as TableState['rules'] };
  sends(g, 0);
  // (Here there is something to divide: the button's press isn't taken for it.)
  expect(all(g).map((x) => x.name)).toEqual(['Wurm']);
  expect((g.snap.pending as { answers: unknown[] }).answers).toEqual([]);
});

it('"go to combat damage" with nothing to divide stops in this turn, right after it', () => {
  const g = new LiveTable(CARDS, [['Wurm'], ['Bear']]).put(0, 'Wurm').put(1, 'Bear').act({ kind: 'start' });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'answer', seat: 0, answer: g.field('Wurm') }).act({ kind: 'hold', seat: 0, on: true }).act({ kind: 'answer', seat: 1, answer: g.field('Bear', 1) });
  expect(g.t.step).toBe('declare_blockers');
  const turn = g.t.turn;
  g.act({ kind: 'advance', seat: 0, until: 'combat_damage' });
  expect(g.field('Bear', 1)).toEqual([]);
  expect([g.t.turn, g.t.activeSeat]).toEqual([turn, 0]);
});

describe('what kills each creature (`need`) stands on every row, trample or not', () => {
  const needs = (g: LiveTable) => all(g).map((x) => [x.name, x.parts.map((p) => p.need)]);
  const twoOn = (name: string): [string, string[]][] => [['Ox', [name]], ['Elk', [name]]];

  it('its toughness; with deathtouch 1 (702.2c); and it forbids nothing', () => {
    const g = fight(['Wurm', 'Asp'], [...twoOn('Wurm'), ['Bear', ['Asp']], ['Ram', ['Asp']]]);
    expect(needs(g)).toEqual([['Wurm', [4, 3]], ['Asp', [1, 1]]]);
    // Not enough for either: allowed all the same (510.1c).
    sends(g, [[6, 0], [0, 4]]);
    expect(g.question).toBeUndefined();
  });

  it('counts damage already marked and a toughness that changed', () => {
    const g = fight(['Wurm'], twoOn('Wurm'), (x) => {
      x.act({ kind: 'manual', seat: 1, events: [{ type: 'counter', seat: 1, iid: x.field('Elk', 1)[0], kind: '+1/+1', delta: 2 }] });
    });
    expect(needs(g)).toEqual([['Wurm', [4, 5]]]);
    // The Swift strikes the Hydra first, for 3; what the Wurm needs there is the rest.
    const s = fight(['Swift', 'Wurm'], [['Hydra', ['Swift', 'Wurm']], ['Ox', ['Wurm']]]);
    for (let i = 0; i < 6 && !s.question; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority! });
    expect(needs(s)).toEqual([['Wurm', [6, 4]]]);
  });

  it('a blocker that divides has it too, the other blockers of the same attacker counted', () => {
    const one = fight(['Wurm', 'Drake'], [['Hydra', ['Wurm', 'Drake']]]);
    expect(needs(one)).toEqual([['Hydra', [9, 9]]]);
    const two = fight(['Wurm', 'Drake'], [['Hydra', ['Wurm', 'Drake']], ['Ox', ['Wurm']]]);
    sends(two, all(two).map((x) => x.preset));
    expect(two.question).toMatchObject({ seat: 1 });
    expect(needs(two)).toEqual([['Hydra', [8, 9]]]);
  });

  it('"as though it weren\'t blocked": on its row, but not at the top level, where an older phone would forbid all of it past them', () => {
    const g = fight(['Mole'], twoOn('Mole'));
    const [row] = all(g);
    expect([row.free, row.parts.map((p) => [p.need, p.past])]).toEqual([true, [[4, undefined], [3, undefined], [undefined, true]]]);
    expect((g.question as Divide).parts.map((p) => p.need)).toEqual([undefined, undefined, undefined]);
    sends(g, [[0, 0, 4]]);
    expect(g.t.players[1].life).toBe(36);
  });
});
