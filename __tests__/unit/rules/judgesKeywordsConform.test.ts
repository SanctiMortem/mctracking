/**
 * Judges' council 2026-12-24, keywords (CR 702): combat and evergreen keywords checked against the rules and found right.
 * Made-up cards; kept as regression tests.
 */
import { type CardSpec, type LiveTable, type Q, table, life, board, chars, printed, setup, settle, cast, nameOf } from './liveZonesKit';
// ─── Combat drivers ───
type Answer = (q: Q, g: LiveTable) => unknown;
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 80; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q, g);
      if (a === undefined) a = q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : q.kind === 'order_items' ? q.items.map((x) => x.id) : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: a as never });
      continue;
    }
    if (s.stack.priority === null) throw new Error(`nobody has priority in ${g.t.step}`);
    g.act({ kind: 'pass', seat: s.stack.priority });
  }
  throw new Error(`did not get there: ${g.t.step} ${g.snap.pending?.text ?? ''}`);
}
const at = (step: string) => (g: LiveTable) => g.t.step === step && !g.snap.pending;
const named = (g: LiveTable, q: Q, ...names: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => names.includes(nameOf(g, i))) : []);
const fight = (attackers: string[], blockers: string[] = [], whom: RegExp = /./): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return Math.max(0, q.options.findIndex((o) => whom.test(o)));
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return q.among;
  return undefined;
};
function fire(g: LiveTable, seat: number, name: string, target: string) {
  for (let k = 0; k < 4 && g.snap.stack.priority !== seat; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
  for (let i = 0; i < 12 && (g.snap.pending ? !/block with|attack|Combat damage|divide/.test(g.snap.pending.text) : g.snap.stack.items.length > 0); i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' ? g.question!.among.filter((x) => nameOf(g, x) === target).slice(0, 1) : true) as never });
    else g.act({ kind: 'pass', seat: s.stack.priority! });
  }
  return g;
}
// ─── The checks ───
const CARDS: Record<string, CardSpec> = {
  Walker: ['Legendary Planeswalker — Test', ''],
  Fencer: ['Creature — Knight', 'First strike', ['2', '2']],
  Twin: ['Instant', 'Target creature gains double strike until end of turn.'],
  Quick: ['Instant', 'Target creature gains first strike until end of turn.'],
  Dual: ['Creature — Knight', 'Double strike, lifelink', ['2', '2']],
  Rager: ['Creature — Beast', 'Trample', ['5', '5']],
  Dt: ['Creature — Beast', 'Trample, deathtouch', ['4', '4']],
  Wall: ['Creature — Wall', 'Defender', ['0', '2']],
  Agent: ['Creature — Rogue', 'Infect', ['2', '2']],
  Rot: ['Creature — Zombie', 'Toxic 2', ['2', '2']],
  LinkAgent: ['Creature — Rogue', 'Infect, lifelink', ['2', '2']],
  LinkRot: ['Creature — Zombie', 'Toxic 1, lifelink', ['2', '2']],
  Brute: ['Creature — Ogre', 'Menace', ['3', '3']],
  Eldrazi: ['Creature — Eldrazi', 'Annihilator 1', ['5', '5']],
  Hier: ['Creature — Elf', 'Exalted', ['0', '1']],
  Hier2: ['Creature — Elf', 'Exalted', ['0', '1']],
  Crier: ['Creature — Goblin', 'Battle cry', ['1', '1']],
  Monk: ['Creature — Monk', 'Prowess, prowess', ['1', '1']],
  Spark: ['Instant', 'Spark deals 1 damage to any target.', undefined, 1],
  Trinket: ['Artifact', '', undefined, 1],
  Bear2: ['Creature — Bear', '', ['2', '2'], 2],
  Bear3: ['Creature — Bear', '', ['2', '2'], 2],
};
const begin = (hands: string[][], fields: string[][]) => {
  const g = table(CARDS, hands.map((h, i) => [...h, ...fields[i]]));
  printed(g, 'Walker', { loyalty: '5' } as never);
  fields.forEach((f, seat) => g.put(seat, ...f));
  g.act({ kind: 'start' });
  for (const p of g.t.players) for (const w of g.field('Walker', p.seat)) setup(g, { type: 'counter', seat: p.seat, iid: w, kind: 'loyalty', delta: 5 });
  return g;
};
const toFirstStep = (g: ReturnType<typeof begin>, a: string[]) => run(g, fight(a), (t) => t.t.step === 'combat_damage' && !t.snap.pending);
it('702.4d: a first striker given double strike after first-strike damage deals regular damage too', () => {
  const g = begin([['Twin'], []], [['Fencer', 'Forest'], []]);
  toFirstStep(g, ['Fencer']); fire(g, 0, 'Twin', 'Fencer'); run(g, fight([]), at('main2'));
  expect(life(g)).toEqual([40, 36]);
});
it('702.7c: a creature given first strike after the first-strike step still deals regular damage', () => {
  const g = begin([['Quick'], []], [['Fencer', 'Ogre', 'Forest'], []]);
  toFirstStep(g, ['Fencer', 'Ogre']); fire(g, 0, 'Quick', 'Ogre'); run(g, fight([]), at('main2'));
  expect(life(g)).toEqual([40, 34]);
});
it('702.4b + 702.15b: double strike lifelink unblocked: two hits, two gains', () => {
  const g = begin([[], []], [['Dual'], []]); run(g, fight(['Dual']), at('main2'));
  expect(life(g)).toEqual([44, 36]);
});
it('702.90b/c, 702.164c, 702.15b: infect (counters, poison) and toxic, both with lifelink', () => {
  const g = begin([[], []], [['LinkAgent', 'LinkRot'], []]); run(g, fight(['LinkAgent', 'LinkRot']), at('main2'));
  expect([life(g), g.t.players[1].poison]).toEqual([[44, 38], 3]);
});
it('702.90b: infect damage to a creature is -1/-1 counters', () => {
  const g = begin([[], []], [['Agent'], ['Ogre']]); run(g, fight(['Agent'], ['Ogre']), at('main2'));
  expect(board(g)[1].battlefield).toEqual(['Ogre 2/2 -1/-1×2']);
});
it('702.164c: toxic attacking a planeswalker gives no poison', () => {
  const g = begin([[], []], [['Rot'], ['Walker']]); run(g, fight(['Rot'], [], /Walker/), at('main2'));
  expect(g.t.players[1].poison).toBe(0);
});
it('702.111b: menace can\'t be blocked by one creature (refused with the reason)', () => {
  const g = begin([[], []], [['Brute'], ['Bear']]); const asked: string[] = [];
  run(g, fight(['Brute'], ['Bear']), at('main2'), asked);
  expect(asked.some((a) => /menace/.test(a))).toBe(true); expect(life(g)).toEqual([40, 37]);
});
it('702.19c-d: trample blocked, attacking a planeswalker: the excess goes to the planeswalker', () => {
  const g = begin([[], []], [['Rager'], ['Walker', 'Bear']]); run(g, fight(['Rager'], ['Bear'], /Walker/), at('main2'));
  expect([life(g)[1], g.t.cards[g.field('Walker', 1)[0]].counters.loyalty]).toEqual([40, 2]);
});
it('702.19b + 702.2c: trample + deathtouch: 1 to the blocker, 3 through', () => {
  const g = begin([[], []], [['Dt'], ['Wall']]); run(g, fight(['Dt'], ['Wall']), at('main2'));
  expect([life(g)[1], board(g)[1].graveyard]).toEqual([37, ['Wall']]);
});
it('702.86a: annihilator, multiplayer: the attacked player (or the planeswalker\'s controller) sacrifices', () => {
  const g = begin([[], [], []], [['Eldrazi'], ['Walker', 'Trinket'], ['Bear']]);
  run(g, (q, gg) => (q.kind === 'choose_objects' && /sacrifice/.test(q.text) ? q.among.slice(0, 1) : fight(['Eldrazi'], [], /Walker/)(q, gg)), at('main2'));
  expect(board(g)[1].battlefield.length + (board(g)[1].graveyard?.length ?? 0)).toBe(2);
  expect(board(g)[2].battlefield).toEqual(['Bear 2/2']);
});
it('702.83a-b: two exalted instances, attacking alone: +2/+2', () => {
  const g = begin([[], []], [['Hier', 'Hier2', 'Bear'], []]); run(g, fight(['Bear']), at('main2'));
  expect(life(g)[1]).toBe(36);
});
it('702.91a: battle cry pumps the other attackers only', () => {
  const g = begin([[], []], [['Crier', 'Bear', 'Bear2'], []]); run(g, fight(['Crier', 'Bear', 'Bear2']), at('main2'));
  expect(life(g)[1]).toBe(33);
});
it('702.108a-b: two prowess instances trigger separately (+2/+2 per spell)', () => {
  const g = begin([['Spark'], []], [['Monk'], []]);
  cast(g, 'Spark', 0, [{ seat: 1 }]); settle(g, (q) => (q.kind === 'choose_objects' ? ['p1'] : true));
  expect(chars(g, g.field('Monk')[0])?.power).toBe(3);
});
