/**
 * What audit round 7 found, each as the rule it broke, on made-up cards (the cards it was found on are in the answer key,
 * round 7). The classes: docs/ENGINE_SEAMS.md, "Round 7".
 */
import { askedWrong } from '../../../rules/scripts/answer-key/general';
import { Seam } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const card = (name: string, typeLine: string, extra: Any = {}): Any => ({ id: `mk-${name}`, name, typeLine, manaCost: '{1}', manaValue: 1, colors: [], oracleText: '(made up)', imageNormal: null, imageSmall: null, imageArtCrop: null, faces: null, power: /Creature/.test(typeLine) ? '2' : null, toughness: /Creature/.test(typeLine) ? '2' : null, ...extra });
/** A table of three with these made-up cards: `[name, type line, abilities, more]`. */
function table(cards: [string, string, Any[], Any?][], seats: Any[]): Any {
  while (seats.length < 3) seats.push({});
  return new Seam({ id: 't', seam: 't', setup: '', steps: [], facts: [], play: () => {}, seats, made: cards.map(([n, t, , x]) => card(n, t, x)), behaviours: Object.fromEntries(cards.map(([n, , abilities]) => [n, { oracleId: n, name: n, source: 'manual', version: 1, status: 'reviewed', faces: [{ name: n, abilities }] }])) } as Any);
}
const C = { quantifier: 'each', types: ['creature'] }, that = { quantifier: 'that' }, self = { quantifier: 'this' };
const gain = (amount: Any) => ({ kind: 'gain_life', who: 'you', amount });
const spell = (...effects: Any[]) => [{ kind: 'spell', effects }];
const goblin = { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Goblin', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Goblin'] } };
const lines = (s: Any): string => s.lines.join('\n');
/** Every question of the play is a choice, never a fact (603.4, 608.2h). */
const onlyChoices = (s: Any) => expect(s.asks.filter((a: Any) => /is it true|what was X|how much mana/.test(a.text))).toEqual([]);

describe('what was destroyed, sacrificed or exiled this way, of a kind, as it last was (608.2c, 608.2h)', () => {
  it.each<[string, Any, string]>([
    ['destroyed', { kind: 'destroy', what: C }, 'destroyed_this_way'],
    ['sacrificed', { kind: 'sacrifice', who: 'you', what: { ...C, controller: 'you' } }, 'sacrificed_this_way'],
    ['exiled', { kind: 'exile', what: C }, 'exiled_this_way'],
  ])('%s: a token is not a nontoken creature', (_n, all, ref) => {
    const s = table([['Try Goblin', 'Sorcery', spell(goblin)], ['Try All', 'Sorcery', spell(all, gain({ ref, of: { ...C, is: ['nontoken'] } }))]], [{ battlefield: ['Lab Ox', 'Lab Bear'], hand: ['Try Goblin', 'Try All'] }]);
    s.casts('Try Goblin'); s.all_(); s.casts('Try All'); s.all_();
    expect(s.life(0)).toBe(42);
  });
});

describe('what enters is judged as it enters, not as a later instruction makes it (603.6a, 611.2e)', () => {
  const watch: [string, string, Any[]] = ['Try Watcher', 'Enchantment', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, effects: [gain(1)] }]];
  const fetch = { kind: 'search_library', who: 'you', what: { quantifier: 'a', count: 1, noun: 'card', zone: 'library', controller: 'you', types: ['land'] }, to: 'battlefield', shuffle: true };
  const animate = { kind: 'becomes', what: that, power: 3, toughness: 3, addTypes: ['creature'], duration: 'permanent' };
  it('a land that becomes a creature afterwards did not enter as one', () => {
    const s = table([watch, ['Try Seed', 'Sorcery', spell(fetch, animate)]], [{ battlefield: ['Try Watcher'], hand: ['Try Seed'], library: ['Forest'] }]);
    s.choose(0, 'Forest'); s.casts('Try Seed'); s.all_();
    expect([s.life(0), s.chars(s.one('Forest')).power]).toEqual([40, 3]);
  });
  it('a creature that enters is seen', () => {
    const s = table([watch], [{ battlefield: ['Try Watcher'], hand: ['Lab Bear'] }]);
    s.casts('Lab Bear'); s.all_();
    expect(s.life(0)).toBe(41);
  });
});

describe('the engine works out what is so and asks nobody', () => {
  it('"that much" when nothing was moved is 0 (608.2h)', () => {
    const s = table([['Try Move', 'Sorcery', spell({ kind: 'move_counters', from: { quantifier: 'target', types: ['creature'] }, to: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 'all' }, { kind: 'if', condition: { kind: 'compare', left: { ref: 'that_much' }, op: '>=', right: 1 }, then: [gain(5)] })]], [{ battlefield: ['Lab Ox', 'Lab Bear'], hand: ['Try Move'] }]);
    s.casts('Try Move', 0, { at: ['Lab Ox', 'Lab Bear'] }); s.all_();
    expect(s.life(0)).toBe(40); onlyChoices(s);
  });
  it.each<[string, Any, number]>([
    ['the mana spent on a creature that has died since', { kind: 'compare', left: { ref: 'mana_spent_to_cast', of: that }, op: '==', right: 0 }, 40],
    ['the same, the other way', { kind: 'compare', left: { ref: 'mana_spent_to_cast', of: that }, op: '>=', right: 1 }, 41],
    ['was it cast', { kind: 'was_cast' }, 41],
    ['was it cast from the graveyard', { kind: 'cast_from_graveyard' }, 40],
  ])('%s (608.2h)', (_n, condition, life) => {
    const s = table([['Try Asker', 'Creature — Cat', [{ kind: 'triggered', event: { on: 'enters', what: self }, condition, effects: [gain(1)] }]]], [{ battlefield: ['Forest', 'Forest'], hand: ['Try Asker', 'Lab Kill'] }]);
    s.casts('Try Asker', 0, { pay: 'lands' }); s.resolve(1); s.casts('Lab Kill', 0, { at: 'Try Asker' }); s.all_();
    expect(s.life(0)).toBe(life); onlyChoices(s);
  });
  it('the general check of the answer key calls such a question wrong', () => {
    const s = table([], [{}]);
    const q = { kind: 'may', seat: 0, text: 'You: X — is it true that Y?', ask: { key: 'isItTrue' } } as Any;
    expect(askedWrong(s.t, 0, q)).toEqual(['a player is asked for a fact of the game']);
  });
});

describe('a spell cast while something resolves (608.2g)', () => {
  const caster: [string, string, Any[]] = ['Try Caster', 'Creature — Giant', [{ kind: 'triggered', event: { on: 'enters', what: self }, effects: [{ kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'target', noun: 'card', types: ['instant'], zone: 'graveyard', controller: 'you' } }] }]];
  const stifle = (n: string): [string, string, Any[]] => [n, 'Instant', spell({ kind: 'counter', what: { quantifier: 'target', noun: 'ability' } }, gain(2))];
  it('can target what is resolving, which is still on the stack (608.2n); by the time it resolves that is gone (608.2b)', () => {
    const s = table([caster, stifle('Try Stifle')], [{ hand: ['Try Caster'], graveyard: ['Try Stifle'] }]);
    s.choose(0, 'Try Stifle'); s.yes(0); s.choose(0, 'Try Caster');
    s.casts('Try Caster'); s.all_();
    expect(lines(s)).toMatch(/choose a target for Try Stifle.*\[Try Caster/);
    expect([s.life(0), s.t.players[0].zones.graveyard.map((x: string) => s.name(x))]).toEqual([40, ['Try Stifle']]);
  });
  it('a spell cast with priority has no such target', () => {
    const s = table([caster, stifle('Try Stifle')], [{ hand: ['Try Stifle'] }]);
    expect(s.tries(() => s.casts('Try Stifle'))).toBe(false);
  });
});

describe('words', () => {
  it('a number read off the table is said to be today\'s, in the question of a target', () => {
    const s = table([['Try Sting', 'Creature — Cat', [{ kind: 'triggered', event: { on: 'enters', what: self }, effects: [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: { countOf: { ...C, controller: 'you' } } }] }]]], [{ battlefield: ['Lab Ox'], hand: ['Try Sting'] }, { battlefield: ['Lab Ox'] }]);
    s.casts('Try Sting'); s.resolve(1);
    expect(lines(s)).toMatch(/choose a target for Try Sting.*2 damage.*the number as it is now/);
  });
  it('a printed number is not', () => {
    const s = table([['Try Sting', 'Creature — Cat', [{ kind: 'triggered', event: { on: 'enters', what: self }, effects: [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 2 }] }]]], [{ battlefield: ['Lab Ox'], hand: ['Try Sting'] }, { battlefield: ['Lab Ox'] }]);
    s.casts('Try Sting'); s.resolve(1);
    expect(lines(s)).toMatch(/choose a target for Try Sting.*2 damage/); expect(lines(s)).not.toMatch(/as it is now/);
  });
});

describe('an instruction left to the players still has its target chosen as it goes on the stack (115.1, 601.2c, 602.2b)', () => {
  const left = (text: string) => spell({ kind: 'unparsed', text });
  it('a player: asked for, and named in what is to be done by hand', () => {
    const s = table([['Try Reins', 'Sorcery', left('you control target player during their next turn')]], [{ hand: ['Try Reins'] }]);
    s.choose(0, 'p2'); s.casts('Try Reins'); s.resolve(1);
    expect(lines(s)).toMatch(/Try Reins, target which player/);
    expect(lines(s)).toMatch(/you control Cara during their next turn/);
  });
  it('a creature: with none there, it can\'t be cast', () => {
    const s = table([['Try Twist', 'Instant', left("switch target creature's power and toughness until end of turn")]], [{ hand: ['Try Twist'] }]);
    expect(s.tries(() => s.casts('Try Twist'))).toBe(false);
  });
  it('words without a target ask nothing', () => {
    const s = table([['Try Song', 'Sorcery', left('sing a song')]], [{ hand: ['Try Song'] }]);
    s.casts('Try Song'); s.resolve(1);
    expect(lines(s)).toMatch(/sing a song/); expect(lines(s)).not.toMatch(/choose a target/);
  });
});
