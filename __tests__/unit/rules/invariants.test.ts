/**
 * The general checks (docs/ENGINE_INVARIANTS.md): each one says nothing of a right step and speaks up at a planted fault
 * of its class, told here by falsifying the record of a step, or the table the engine is given.
 */
import { apply } from '../../../game/core';
import type { TableEvent, TableState } from '../../../game/types';
import type { RulesAction, RulesSnapshot } from '../../../rules/engine/live';
import { CHECKS, looksAt, Watch, type Violation } from '../../../rules/scripts/invariants';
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

it('zones: a permanent somebody takes that stays with the player it was taken from is seen (110.2)', () => {
  const { s, steps, found } = watched(() => { const g = new Stage('taken', [{}, { battlefield: ['Lab Bear'] }]); g.act({ kind: 'by_hand', seat: 0, edit: { what: 'control', iid: g.find('Lab Bear', 1), to: 0, until: 'end_of_turn' } } as RulesAction); return g; });
  expect(found.filter((v) => v.check === 'one zone each')).toEqual([]);
  const x = steps.find((y) => y.action.kind === 'by_hand')!, bear = x.before.players[1].zones.battlefield[0];
  expect(x.after.players.map((p) => p.zones.battlefield)).toEqual([[bear], []]);
  expect(says(s, 'one zone each', falsified(x, (_r, t) => { t.players[0].zones.battlefield = []; t.players[1].zones.battlefield = [bear]; }))).toEqual(['on another player\'s battlefield']);
});

it('state-based actions: a creature with lethal damage still there is seen (704.5g)', () => {
  const { s, steps } = fight(), x = steps.find((y) => (y.after.rules as unknown as RulesSnapshot).stack.priority !== null && y.action.kind !== 'start' && !(y.after.rules as unknown as RulesSnapshot).pending)!, bear = s.find('Lab Bear', 0, 'battlefield');
  expect(says(s, 'state-based actions done', falsified(x, (r) => { r.overlay.damage[bear] = 2; })).length).toBeGreaterThan(0);
});

it('priority: after a resolution it is the active player\'s (117.3b)', () => {
  const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass' && (y.before.rules as unknown as RulesSnapshot).stack.items.length === 1 && !(y.after.rules as unknown as RulesSnapshot).stack.items.length)!;
  expect(says(s, 'the right player acts', x)).toEqual([]);
  expect(says(s, 'the right player acts', falsified(x, (r) => { r.stack.priority = 1; }))).toContain('priority to the wrong player');
  expect(says(s, 'the right player acts', falsified(x, (r) => { (r as { waiting?: unknown }).waiting = { triggered: [], items: [] }; }))).toEqual(['triggers still waiting']);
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

test('an engine that gets stuck is noticed', () => {
  const { s, steps } = fight(), x = steps[2];
  expect(says(s, 'the engine goes on', x)).toEqual([]);
  expect(says(s, 'the engine goes on', falsified(x, (r) => { (r as { stuck?: unknown }).stuck = { what: 'a test' }; }))).toEqual(['stuck']);
});

it('log truth: a spell said to leave a hand, and a card put on top and shuffled at once, are seen (405.1, 701.24a)', () => {
  const { s, steps } = fight(), x = steps[2], bear = s.find('Lab Bear', 0, 'battlefield');
  const said = (e: TableEvent[], y = x) => says(s, 'log truth', withEvents(y, e));
  const onTop: TableEvent = { type: 'move', seat: 0, iids: [bear], to: 'library', where: 'top' }, shuffle = { type: 'shuffle', seat: 0, order: [bear, ...x.before.players[0].zones.library] } as TableEvent;
  expect(said([onTop, shuffle])).toContain('said to be put there, and shuffled at once');
  expect(said([{ ...onTop, shuffled: true } as TableEvent, shuffle])).toEqual([]);
  // The line that says "stack →" of a permanent.
  expect(said([{ type: 'move', seat: 0, iids: [bear], to: 'exile' }])).toEqual([]);
  expect(said([{ type: 'move', seat: 0, iids: [bear], to: 'exile', resolved: true }])).toEqual([]);
});

it('objects: a subtype without its card type is seen (205.1a)', () => {
  const { s, steps } = fight(), x = steps[2], bear = s.find('Lab Bear', 0, 'battlefield');
  expect(says(s, 'subtypes go with their type', x)).toEqual([]);
  expect(says(s, 'subtypes go with their type', falsified(x, (_, t) => { const id = t.cards[bear].defId; t.defs[id] = { ...t.defs[id], typeLine: 'Artifact — Shrine' }; }))).toContain('a subtype without its type');
});

it('objects: an ability that finds the permanent that left and came back is seen (400.7, 603.7c)', () => {
  const { s, steps } = fight(), bear = s.find('Lab Bear', 0, 'battlefield'), x = steps.find((y) => y.action.kind === 'pass' && !(y.after.rules as unknown as RulesSnapshot).pending)!;
  const item = { id: 's900', kind: 'triggered', controller: 0, source: { iid: null, oracleId: null, name: 'Later' }, ability: null, effects: [], targets: {}, text: 'Later', origin: 'engine', edited: false, context: { iid: bear } };
  const at = (t: TableState, f: (r: RulesSnapshot) => void) => falsified({ ...x, after: t }, f).after;
  const waits = at(x.before, (r) => { r.stack.items = [item] as never; }), gone = at(x.before, (r) => { r.stack.items = []; r.stack.history = [...r.stack.history, { item, how: 'resolved' }] as never; });
  const run = (flicker: boolean) => {
    const w = new Watch(s.behaviourOf, only('back is another object')), pass: RulesAction = { kind: 'pass', seat: 0 };
    w.step(x.before, pass, [], waits);
    w.step(waits, pass, flicker ? [{ type: 'move', seat: 0, iids: [bear], to: 'exile' }, { type: 'move', seat: 0, iids: [bear], to: 'battlefield' }] : [], waits);
    return w.step(waits, pass, [{ type: 'move', seat: 0, iids: [bear], to: 'hand' }], gone).map((v) => v.sort);
  };
  expect(run(false)).toEqual([]);
  expect(run(true)).toEqual(['the old object taken for the new one']);
});

it('mana whose color nobody chose is seen (106.1b)', () => {
  const { s, steps } = fight(), x = steps[2];
  const item = { id: 's900', kind: 'triggered', controller: 0, source: { iid: null, oracleId: null, name: 'Spring' }, effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'any_color' }], targets: {}, text: 'Spring' };
  const with_ = (pool: object) => falsified({ ...x, action: { kind: 'pass', seat: 0 } }, (r) => { r.stack.history = [...r.stack.history, { item, how: 'resolved' }] as never; r.pool = { 0: pool } as never; });
  expect(says(s, 'mana has a type', with_({ G: 1 }))).toEqual([]);
  expect(says(s, 'mana has a type', with_({ any: 1 }))).toEqual(['mana of no color']);
});

describe('what a player is told', () => {
  it('a question that keeps quiet about what its answer decides is seen (608.2c)', () => {
    const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass')!;
    const effects = [{ kind: 'choose', who: 'you', choice: 'number' }, { kind: 'draw', who: 'you', amount: { ref: 'number_chosen' } }];
    const item = { id: 's900', kind: 'spell', controller: 0, source: { iid: null, oracleId: null, name: 'Later' }, ability: null, effects, targets: {}, text: 'Later', origin: 'engine', edited: false };
    const with_ = (text: string) => falsified(x, (r) => {
      r.stack.items = [item] as never;
      r.pending = { kind: 'resolve', seat: 0, itemId: 's900', answers: [], text } as never;
      r.private = { 0: { question: { kind: 'number', seat: 0, min: 0, max: 3, text } } } as never;
    });
    expect(says(s, 'the question says what follows', with_('Ann: Later — choose a number. Then: draw X cards'))).toEqual([]);
    expect(says(s, 'the question says what follows', with_('Ann: Later — choose a number'))).toEqual(['number (choose)']);
  });

  it('an effect for a time that no line tells of, or not for how long, is seen (611.2a)', () => {
    const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass')!, bear = s.find('Lab Bear', 0, 'battlefield');
    const who = x.after.players[0].name;
    const with_ = (recent: string[]) => falsified(x, (r) => {
      r.overlay.effects = [...(r.overlay.effects ?? []), { kind: 'grant', iid: bear, keywords: ['flying'], until: 'until_your_next_turn', by: 0, turn: x.after.turn, seq: 9000 }] as never;
      r.recent = recent;
    });
    expect(says(s, 'what lasts is said', with_([`Later: Lab Bear gains flying until ${who}'s next turn`]))).toEqual([]);
    expect(says(s, 'what lasts is said', with_([]))).toEqual(['e: no line']);
    expect(says(s, 'what lasts is said', with_(['Later: Lab Bear gains flying']))).toEqual(['for how long']);
    expect(says(s, 'what lasts is said', with_(['Later: Lab Bear gains flying until your next turn']))).toContain('"your" to the whole table');
  });

  it('a face-down permanent under another name in a question, or its card named to everyone, is seen (708.5)', () => {
    const { s, steps } = fight(), x = steps.find((y) => y.action.kind === 'pass')!, bear = s.find('Lab Bear', 0, 'battlefield');
    const down = { ...x, before: { ...x.before, cards: { ...x.before.cards, [bear]: { ...x.before.cards[bear], faceDown: true, faceDownNo: 1 } } } };
    const with_ = (label: string, recent: string[]) => falsified({ ...down, events: [], after: down.before }, (r) => {
      r.pending = { kind: 'resolve', seat: 0, itemId: 's900', answers: [], text: 'divide' } as never;
      r.private = { 0: { question: { kind: 'divide', seat: 0, total: 2, parts: [{ id: bear, label }], preset: [2], text: 'divide' } } } as never;
      r.recent = recent;
    });
    const { publicName } = jest.requireActual<typeof import('../../../game/faceDown')>('../../../game/faceDown');
    const name = publicName(down.before, bear);
    expect(name).toMatch(/^Face-down/);
    expect(says(s, 'a face-down object is named by what it is', with_(name, []))).toEqual([]);
    expect(says(s, 'a face-down object is named by what it is', with_('it', []))).toEqual(['a part of a question']);
    expect(says(s, 'a face-down object is named by what it is', with_(name, ['Later: Lab Bear gains flying']))).toEqual(['the card under it named']);
  });

  it('a line of the log for what changed nothing is seen', () => {
    const { s, steps } = fight(), x = steps[2], bear = s.find('Lab Bear', 0, 'battlefield');
    expect(says(s, 'a line only for a change', x)).toEqual([]);
    expect(says(s, 'a line only for a change', withEvents(x, [{ type: 'control', iid: bear, controller: 0 } as TableEvent]))).toEqual(['control that changed nothing']);
  });
});

it('which steps a check looks at is its own affair: another check put into the list moves none of them, and each step has its turn', () => {
  const seen = (name: string) => Array.from({ length: 80 }, (_, k) => k).filter((k) => looksAt(name, k, 40));
  for (const c of CHECKS) expect(seen(c.name)).toHaveLength(2);
  // (By its name alone: nothing of the list goes in. And not all on the same steps.)
  expect(new Set(CHECKS.map((c) => seen(c.name)[0])).size).toBeGreaterThan(15);
  expect(looksAt('any', 5, 1)).toBe(true);
});
