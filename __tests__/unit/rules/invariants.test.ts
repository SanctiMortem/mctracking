/**
 * The general checks (docs/ENGINE_INVARIANTS.md): each one says nothing of a right step and speaks up at a planted fault
 * of its class, told here by falsifying the record of a step, or the table the engine is given.
 */
import { apply } from '../../../game/core';
import type { TableEvent, TableState } from '../../../game/types';
import type { RulesAction, RulesSnapshot } from '../../../rules/engine/live';
import { CHECKS, Watch, type Violation } from '../../../rules/scripts/invariants';
import { Stage, stageWatch } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => { quiet.mockRestore(); delete stageWatch.step; });

interface Seen { before: TableState; action: RulesAction; events: TableEvent[]; after: TableState }
/** Play a scene and keep its steps; every check over every one of them must be silent. */
function watched(play: () => Stage): { s: Stage; steps: Seen[]; found: Violation[] } {
  const steps: Seen[] = [], found: Violation[] = [];
  let w: Watch | null = null;
  stageWatch.step = (s, before, action, events, after) => { w ??= new Watch(s.behaviourOf); steps.push({ before, action, events, after }); found.push(...w.step(before, action, events, after)); };
  try { return { s: play(), steps, found }; } finally { delete stageWatch.step; }
}
const only = (name: string) => CHECKS.filter((c) => c.name === name);
const says = (s: Stage, name: string, x: Seen): string[] => new Watch(s.behaviourOf, only(name)).step(x.before, x.action, x.events, x.after).map((v) => v.sort);
/** The same step with its last state changed. */
const falsified = (x: Seen, f: (r: RulesSnapshot, t: TableState) => void): Seen => {
  const after = JSON.parse(JSON.stringify(x.after)) as TableState;
  f(after.rules as unknown as RulesSnapshot, after);
  return { ...x, after };
};
const withEvents = (x: Seen, extra: TableEvent[]): Seen => { const events = [...extra, ...x.events]; return { ...x, events, after: events.reduce(apply, x.before) }; };

const fight = () => watched(() => {
  const s = new Stage('t', [{ battlefield: ['Lab Dragon', 'Lab Bear', 'Mountain', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Elf', 'Forest'] }]);
  s.will(/target/i, ['Lab Elf'], 0, true);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  s.attack(['Lab Dragon', 'Lab Bear']); s.settle();
  s.to('next_turn');
  return s;
});

it('says nothing of a turn played right', () => {
  const { found, steps } = fight();
  expect(steps.length).toBeGreaterThan(5);
  expect(found.map((v) => `${v.check} · ${v.sort}: ${v.what}`)).toEqual([]);
});

it('log truth: a permanent tapped twice, no counters, more counters than there were, no draw (701.26, 107.1b, 121.4)', () => {
  const { s, steps } = fight(), x = steps[2], land = s.find('Mountain', 0, 'battlefield'), bear = s.find('Lab Bear', 0, 'battlefield');
  const tap: TableEvent = { type: 'tap', seat: 0, iids: [land], tapped: true };
  const said = (e: TableEvent[]) => says(s, 'log truth', withEvents(x, e));
  expect(said([tap, tap])).toContain('already tapped');
  expect(said([{ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 0 }])).toContain('no counters');
  expect(said([{ type: 'counter', seat: 0, iid: bear, kind: 'charge', delta: -3 }])).toContain('counters by another number');
  expect(said([{ type: 'draw', seat: 0, count: 0 }])).toContain('drew none');
});

it('zones: a card in two zones is seen (400.1)', () => {
  const { s, steps } = fight(), x = steps[2], bear = s.find('Lab Bear', 0, 'battlefield');
  expect(says(s, 'one zone each', falsified(x, (_, t) => { t.players[0].zones.graveyard.push(bear); })).length).toBeGreaterThan(0);
});

it('state-based actions: a creature with lethal damage still there is seen (704.5g)', () => {
  const { s, steps } = fight(), x = steps.find((y) => (y.after.rules as unknown as RulesSnapshot).stack.priority !== null && y.action.kind !== 'start' && !(y.after.rules as unknown as RulesSnapshot).pending)!, bear = s.find('Lab Bear', 0, 'battlefield');
  expect(says(s, 'state-based actions done', falsified(x, (r) => { r.overlay.damage[bear] = 2; })).length).toBeGreaterThan(0);
});

it('priority: after a resolution it is the active player\'s (117.3b)', () => {
  const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass' && (y.before.rules as unknown as RulesSnapshot).stack.items.length === 1 && !(y.after.rules as unknown as RulesSnapshot).stack.items.length)!;
  expect(says(s, 'the right player acts', x)).toEqual([]);
  expect(says(s, 'the right player acts', falsified(x, (r) => { r.stack.priority = 1; }))).toContain('priority to the wrong player');
});

it('combat: declare blockers doesn\'t go missing once attackers were declared (508.8)', () => {
  const { s, steps } = fight(), x = steps.find((y) => y.events.some((e) => e.type === 'step' && e.step === 'declare_attackers'))!;
  const k = x.events.findIndex((e) => e.type === 'step' && e.step === 'declare_attackers'), first = x.events.slice(0, k + 1).reduce(apply, x.before);
  const attacking = { ...first, rules: { ...(first.rules as object), overlay: { ...(first.rules as unknown as RulesSnapshot).overlay, combat: { attackers: [{ iid: 'c1', defender: 1, blockedBy: [], blocked: false }], blockers: {} } } } as unknown as TableState['rules'] };
  const skip: TableEvent[] = [{ type: 'step', seat: 0, step: 'end_of_combat' }];
  expect(says(s, 'the steps of combat follow', { before: attacking, action: { kind: 'pass', seat: 0 }, events: skip, after: skip.reduce(apply, attacking) })).toContain('blocks skipped');
});

it('dangling: damage on something that left is seen (400.7)', () => {
  const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass' && !(y.after.rules as unknown as RulesSnapshot).pending && (y.after.rules as unknown as RulesSnapshot).stack.priority !== null)!;
  expect(says(s, 'nothing dangles', falsified(x, (r) => { r.overlay.damage['c999'] = 1; }))).toContain('damage of something gone');
});

it('words: a hole, an id or minus nothing is seen', () => {
  const { s, steps } = fight();
  for (const [bad, what] of [['Deals undefined damage', 'a hole'], ['Destroy c12', 'the id of a card'], ['−0 loyalty', 'minus nothing'], ['target noncreature noncreature artifact', 'a word twice']])
    expect(says(s, 'readable words', falsified(steps[2], (r) => { r.recent = [bad]; })).join()).toContain(what);
});

it('order: two different triggers put on the stack without asking are seen (603.3b)', () => {
  // Two of the same step's triggers of one player, one that makes the other matter: a draw, and a hand counted.
  const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass' && !(y.after.rules as unknown as RulesSnapshot).stack.items.length && !(y.after.rules as unknown as RulesSnapshot).pending && (y.after.rules as unknown as RulesSnapshot).stack.priority !== null)!;
  const item = (id: string, effects: unknown[]) => ({ id, kind: 'triggered', controller: 0, source: { iid: null, oracleId: null, name: id }, ability: null, effects, targets: {}, text: id, origin: 'engine', edited: false });
  const draw = [{ kind: 'draw', who: 'you', amount: 1 }], lose = [{ kind: 'lose_life', who: 'you', amount: { countOf: { quantifier: 'each', noun: 'card', zone: 'hand', controller: 'you' } } }];
  const stacked = (a: unknown[], b: unknown[]) => falsified(x, (r) => { r.stack.items = [item('s901', a), item('s902', b)] as never; });
  expect(says(s, 'an order that matters is asked', stacked(draw, lose))).toContain('put on the stack in an order nobody chose');
  expect(says(s, 'an order that matters is asked', stacked(draw, draw))).toEqual([]);
});

it('questions: more to choose than there is, and what was drawn before it, are seen (608.2d, 121.2)', () => {
  const { s, steps } = watched(() => {
    const y = new Stage('t', [{ battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, {}]);
    y.put('Lightning Bolt', 0, {}, { pay: ['Mountain'], hold: true });
    return y;
  });
  const x = steps.find((y) => (y.after.rules as unknown as RulesSnapshot).pending)!;
  expect(says(s, 'a question means what it says', x)).toEqual([]);
  expect(says(s, 'a question means what it says', falsified(x, (r) => { const q = r.private['0'].question as { min: number; max: number; among: string[] }; q.min = q.max = q.among.length + 1; }))).toContain('fewer choices than must be chosen');
  expect(says(s, 'a question means what it says', falsified(x, (r) => { const q = r.private['0'].question as { among: string[] }; q.among = [...q.among, q.among[0]]; }))).toContain('the same thing offered twice');
});
