/**
 * Engine audit, round 1, batches a to d: one test per confirmed fault, with made-up cards of the same shape.
 */
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const defs: CardDef[] = [];
const behaviours: Record<string, CardBehaviour> = {};
/** A made-up card with its record. */
const card = (name: string, typeLine: string, abilities: unknown[], more: Record<string, unknown> = {}) => {
  defs.push({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...more } as unknown as CardDef);
  behaviours[name] = { oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as unknown as CardBehaviour;
};
const spell = (name: string, ...effects: unknown[]) => card(name, 'Instant', [{ kind: 'spell', effects }]);
const when = (event: unknown, ...effects: unknown[]) => ({ kind: 'triggered', event, effects });
const pt = (power: string, toughness: string, more = {}) => ({ power, toughness, ...more });

const THIS = { quantifier: 'this' }, THAT = { quantifier: 'that' }, YOURS = { quantifier: 'target', types: ['creature'], controller: 'you' };
const gain = (amount: unknown) => ({ kind: 'gain_life', who: 'you', amount });
const put = (what: unknown, amount: unknown = 1, counter = '+1/+1') => ({ kind: 'add_counters', what, counter, amount });
const DIES = { on: 'dies', what: THIS }, ENTERS = { on: 'enters', what: { quantifier: 'a', types: ['creature'], controller: 'you' } };
const KILL = { kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } };
const PLUS_ONE = { kind: 'replacement', effect: { kind: 'multiply', what: 'counters', plus: 1, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } };
const RED = { kind: 'replacement', effect: { kind: 'multiply', what: 'damage', plus: 2, who: 'you', filter: { quantifier: 'a', noun: 'object', colors: ['red'], controller: 'you' }, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } } };

card('Audit Pup', 'Creature — Bear', [], pt('1', '1'));
card('Audit Field', 'Land', [], { manaCost: '' });
spell('Audit Kill', KILL);
card('Audit Quest', 'Enchantment', [when(ENTERS, put(THIS, 1, 'quest'), { kind: 'reflexive', effects: [{ kind: 'if', condition: { kind: 'compare', left: { counters: 'quest', on: THIS }, op: '>=', right: 2 }, then: [put(YOURS)] }] })]);
card('Audit Extra', 'Artifact', [PLUS_ONE]);
spell('Audit Swell', put(YOURS), gain({ stat: 'power', of: THAT }));
card('Audit Battery', 'Artifact', [{ kind: 'activated', costs: [], isManaAbility: false, effects: [put(THIS, 1, 'charge'), gain({ counters: 'charge', on: THIS })] }]);
card('Audit Giver', 'Enchantment', [when({ on: 'cast', what: { quantifier: 'a', noun: 'spell', types: ['creature'] }, who: 'you' }, { kind: 'grant', what: THAT, keywords: [], abilities: [when(DIES, { kind: 'exile', what: THIS })], duration: 'permanent' })]);
spell('Audit Deny', { kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } });
spell('Audit Raise', { kind: 'return_from_graveyard', what: { quantifier: 'target', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'battlefield' });
card('Audit Digger', 'Creature — Human', [{ kind: 'static', effect: { kind: 'set_pt', what: THIS, power: { counters: '+1/+1', on: { quantifier: 'each', types: ['land'], controller: 'you' } }, layer: '7a' } }], pt('*', '3'));
card('Audit Red Rule', 'Enchantment', [RED]);
spell('Audit Imps', { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Imp', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Imp'], abilities: [when(DIES, { kind: 'damage', to: 'each_opponent', amount: 1 })] } });
card('Audit Ember', 'Creature — Imp', [when(DIES, { kind: 'damage', to: 'each_opponent', amount: 1 })], pt('1', '1', { colors: ['R'] }));
spell('Audit Steal', { kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'permanent' });
card('Audit Broker', 'Creature — Rogue', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'sacrifice', what: { quantifier: 'a', count: 'X', types: ['land'] } }], effects: [gain('X')] }], pt('2', '2'));
card('Audit Twins', 'Enchantment', [when(ENTERS, gain(1)), when(ENTERS, { kind: 'draw', who: 'you', amount: 1 })]);
card('Audit Echo', 'Artifact', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'triggers', plus: 1, cause: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } }]);
card('Audit Ghost', 'Enchantment', [{ ...when(ENTERS, gain(1)), zone: 'graveyard' }]);
card('Audit Bell', 'Enchantment', [when(ENTERS, gain(1)), when(ENTERS, { kind: 'if', condition: { kind: 'compare', left: { ref: 'times_resolved_this_turn' }, op: '>=', right: 2 }, then: [gain(10)] }), when(ENTERS, gain(1))]);

type Seat = ConstructorParameters<typeof Scene>[0][number];
const scene = (...seats: Seat[]) => {
  const s = new Scene([...seats, ...(seats.length < 2 ? [{}] : [])].map((x) => ({ library: Array(8).fill('Island'), ...x })), { extra: defs, behaviours } as never);
  s.setup({ type: 'step', seat: 0, step: 'main1' } as never);
  s.start();
  return s;
};
const life = (s: Scene, seat = 0) => s.t.players[seat].life;
/** Cast, answering its questions with the card named (or plainly), and let everything resolve. */
const play = (s: Scene, name: string, at?: string, seen: Question[] = []) => { expect(s.cast(name)).toBe(true); return settle(s, at, seen); };
const settle = (s: Scene, at?: string, seen: Question[] = []) => s.drain('d', (q): Answer => {
  seen.push(q);
  const hit = at && q.kind === 'choose_objects' ? q.among.find((x) => s.t.cards[x] && s.name(x) === at) : undefined;
  return hit ? [hit] : eagerAnswer(q);
});
const clean = (s: Scene) => { expect(s.errors).toEqual([]); expect(s.crashed).toBeUndefined(); };

describe('triggers (603)', () => {
  it('"when you do, if …" does not trigger while the condition is false: nothing is asked (603.4, 603.12; R1-001)', () => {
    const s = scene({ battlefield: ['Audit Quest', 'Audit Pup'], hand: ['Audit Pup', 'Audit Pup'] });
    const first: Question[] = [], second: Question[] = [];
    play(s, 'Audit Pup', undefined, first);
    expect(s.t.cards[s.find('Audit Quest')].counters.quest).toBe(1);
    expect(first).toEqual([]);
    play(s, 'Audit Pup', undefined, second);
    expect(second.some((q) => q.kind === 'choose_objects')).toBe(true);
    expect(s.all('Audit Pup').reduce((n, x) => n + (s.t.cards[x].counters['+1/+1'] ?? 0), 0)).toBe(1);
    clean(s);
  });

  it('two different abilities of one permanent triggering together are ordered by their player (603.3b; R1-003, 038, 075)', () => {
    const s = scene({ battlefield: ['Audit Twins'], hand: ['Audit Pup'] });
    const seen: Question[] = [];
    play(s, 'Audit Pup', undefined, seen);
    expect(seen.filter((q) => q.kind === 'order_items')).toHaveLength(1);
    clean(s);
  });

  it('"triggers an additional time" is about permanents: a card in a graveyard triggers once (603.2d; R1-071)', () => {
    const s = scene({ battlefield: ['Audit Echo'], graveyard: ['Audit Ghost'], hand: ['Audit Pup'] });
    const at = life(s);
    play(s, 'Audit Pup');
    expect(life(s)).toBe(at + 1);
    clean(s);
  });

  it('"the second time this ability resolved" counts that ability only, not the other one of the same permanent (R1-067)', () => {
    const s = scene({ battlefield: ['Audit Bell'], hand: ['Audit Pup', 'Audit Pup'] });
    const at = life(s);
    play(s, 'Audit Pup');
    expect(life(s)).toBe(at + 2); // Two abilities resolved, the one in the middle for the first time.
    play(s, 'Audit Pup');
    expect(life(s)).toBe(at + 14);
    clean(s);
  });
});

describe('later instructions see the counters as they were really put (608.2c, 614.16; R1-016)', () => {
  it('the power of the creature that got them', () => {
    const s = scene({ battlefield: ['Audit Extra', 'Audit Pup'], hand: ['Audit Swell'] });
    const at = life(s);
    play(s, 'Audit Swell', 'Audit Pup');
    expect(s.chars(s.find('Audit Pup'))?.power).toBe(3);
    expect(life(s)).toBe(at + 3);
    clean(s);
  });
  it('the number of counters on the source itself', () => {
    const s = scene({ battlefield: ['Audit Extra', 'Audit Battery'] });
    const at = life(s), iid = s.find('Audit Battery');
    expect(s.act({ kind: 'activate', seat: 0, iid, index: 0 } as never)).toBe(true);
    settle(s);
    expect(s.t.cards[iid].counters.charge).toBe(2);
    expect(life(s)).toBe(at + 2);
    clean(s);
  });
});

describe('what a creature spell was given (400.7a; R1-023)', () => {
  it('stays on the permanent it becomes: "when it dies, exile it"', () => {
    const s = scene({ battlefield: ['Audit Giver'], hand: ['Audit Pup', 'Audit Kill'] });
    const pup = s.find('Audit Pup');
    play(s, 'Audit Pup');
    play(s, 'Audit Kill', 'Audit Pup');
    expect(s.zoneOf(pup)).toBe('exile');
    clean(s);
  });
  it('is gone when the spell is countered: the card is a new object afterwards', () => {
    const s = scene({ battlefield: ['Audit Giver'], hand: ['Audit Pup', 'Audit Deny', 'Audit Raise', 'Audit Kill'] });
    const pup = s.find('Audit Pup');
    s.cast('Audit Pup');
    // The Giver's trigger resolves first; then the spell is countered.
    for (let i = 0; i < 6 && (s.snap?.stack.items.length ?? 0) > 1; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    play(s, 'Audit Deny');
    expect(s.zoneOf(pup)).toBe('graveyard');
    play(s, 'Audit Raise');
    expect(s.zoneOf(pup)).toBe('battlefield');
    play(s, 'Audit Kill', 'Audit Pup');
    expect(s.zoneOf(pup)).toBe('graveyard');
    clean(s);
  });
});

it('a power defined by the counters on other permanents is counted (604.3, 613.4a; R1-048)', () => {
  const s = scene({ battlefield: ['Audit Digger', 'Audit Field', 'Audit Field'] });
  const digger = s.find('Audit Digger'), [a, b] = s.all('Audit Field');
  expect(s.chars(digger)).toMatchObject({ power: 0, toughness: 3 });
  s.setup({ type: 'counter', seat: 0, iid: a, kind: '+1/+1', delta: 2 });
  s.setup({ type: 'counter', seat: 0, iid: b, kind: '+1/+1', delta: 1 });
  expect(s.chars(digger)).toMatchObject({ power: 3, toughness: 3 });
});

describe('damage by a source that has left is dealt by it as it last was (113.7a, 608.2h; R1-094)', () => {
  it('a red token that died is still a red source you control', () => {
    const s = scene({ battlefield: ['Audit Red Rule'], hand: ['Audit Imps', 'Audit Kill'] }, {});
    const at = life(s, 1);
    play(s, 'Audit Imps');
    play(s, 'Audit Kill', 'Imp');
    expect(life(s, 1)).toBe(at - 3);
    clean(s);
  });
  it('a creature you had taken control of is your source, though its card is in its owner\'s graveyard', () => {
    const s = scene({ battlefield: ['Audit Red Rule'], hand: ['Audit Steal', 'Audit Kill'] }, { battlefield: ['Audit Ember'] });
    const at = life(s, 1);
    play(s, 'Audit Steal', 'Audit Ember');
    play(s, 'Audit Kill', 'Audit Ember');
    expect(life(s, 1)).toBe(at - 3);
    clean(s);
  });
});

describe('"sacrifice X lands" takes X (107.3a, 601.2h, 602.2b; R1-104)', () => {
  const board = () => scene({ battlefield: ['Audit Broker', ...Array(4).fill('Audit Field')] });
  const use = (s: Scene, x?: number) => s.act({ kind: 'activate', seat: 0, iid: s.find('Audit Broker'), index: 0, ...(x !== undefined ? { x } : {}) } as never);
  const pay = (s: Scene, x: number) => s.drain('d', (q) => (q.kind === 'number' ? x : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : eagerAnswer(q)));
  it('with X given on the pay sheet', () => {
    const s = board(), at = life(s);
    expect(use(s, 3)).toBe(true);
    pay(s, 0);
    expect(s.all('Audit Field')).toHaveLength(1);
    expect(life(s)).toBe(at + 3);
    clean(s);
  });
  it('with X asked: no more than there is to sacrifice', () => {
    const s = board(), at = life(s);
    expect(use(s)).toBe(true);
    expect(s.question).toMatchObject({ kind: 'number', max: 4 });
    pay(s, 2);
    expect(s.all('Audit Field')).toHaveLength(2);
    expect(life(s)).toBe(at + 2);
    clean(s);
  });
  it('X = 0 asks for nothing; more than there is is refused', () => {
    const s = board();
    expect(use(s, 5)).toBe(false);
    expect(s.errors[0]).toMatch(/X is 5/);
    expect(use(s, 0)).toBe(true);
    expect(s.question).toBeUndefined();
    expect(s.all('Audit Field')).toHaveLength(4);
  });
});
