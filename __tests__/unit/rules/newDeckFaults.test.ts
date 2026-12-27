/**
 * What the sweep of the two newest decks found in the engine, each as the rule it broke, on made-up cards (the scenes with
 * the real ones: rules/scripts/seams/scenes/11 to 18). The classes: docs/ENGINE_SEAMS.md, "The two newest decks".
 */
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
const enters = (effects: Any[]) => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects });
const lines = (s: Any): string => s.lines.join('\n');
const modal = (min: number, ...modes: Any[]) => [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'choose_modes', min, max: 1, modes: modes.map((e) => [e]) }] }];

describe('"choose up to one" answered with none: the trigger leaves the stack (603.3c)', () => {
  const tap = { kind: 'tap', what: { quantifier: 'target', types: ['artifact'] } };
  it('nothing of it waits there, and the table is told', () => {
    const s = table([['Try Keeper', 'Enchantment', modal(0, gain(1), gain(2))]], [{ battlefield: ['Try Keeper'], hand: ['Lab Rite'] }]);
    s.modes(0); s.casts('Lab Rite', 0);
    expect(s.stack()).toEqual(['Lab Rite']);
    expect(lines(s)).toMatch(/no mode was chosen/);
    s.all_(); expect(s.life(0)).toBe(40);
  });
  it('with a mode chosen it is there', () => {
    const s = table([['Try Keeper', 'Enchantment', modal(0, gain(1), gain(2))]], [{ battlefield: ['Try Keeper'], hand: ['Lab Rite'] }]);
    s.modes(0, 1); s.casts('Lab Rite', 0);
    expect(s.stack()).toEqual(['Lab Rite', 'Try Keeper']);
    s.all_(); expect(s.life(0)).toBe(42);
  });
  it('no mode that can be chosen: nobody is asked', () => {
    const s = table([['Try Keeper', 'Enchantment', modal(0, tap)]], [{ battlefield: ['Try Keeper'], hand: ['Lab Rite'] }]);
    s.casts('Lab Rite', 0);
    expect([s.stack(), s.askedOf(0, { kind: 'choose_modes' }).length]).toEqual([['Lab Rite'], 0]);
  });
});

describe('a trigger can only target what is on the stack below it (603.3b, 603.3d)', () => {
  const stop = { kind: 'counter_spell', what: { quantifier: 'target', noun: 'ability' } };
  it('not the ones that go on the stack after it', () => {
    const s = table([['Try First', 'Enchantment', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [gain(1)] }]],
      ['Try Warden', 'Creature — Elf', [enters([stop])]], ['Try Echo', 'Enchantment', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, effects: [gain(3)] }]]],
    [{ battlefield: ['Try First', 'Try Echo'], hand: ['Try Warden'] }]);
    s.order(0, 'Try Warden', 'Try Echo'); s.casts('Try Warden'); s.all_();
    // (The cast trigger has resolved: nothing is below the one that counters, so it goes nowhere.)
    expect([s.life(0), s.askedOf(0, { kind: 'choose_objects', offers: ['Try Echo'] }).length]).toEqual([44, 0]);
  });
  it('one put on the stack before it is a target', () => {
    const s = table([['Try Warden', 'Creature — Elf', [enters([stop])]], ['Try Echo', 'Enchantment', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, effects: [gain(3)] }]]],
      [{ battlefield: ['Try Echo'], hand: ['Try Warden'] }]);
    s.order(0, 'Try Echo', 'Try Warden'); s.casts('Try Warden'); s.all_();
    expect(s.life(0)).toBe(40);
  });
});

describe('what a question says', () => {
  it('a number an earlier part of the same ability changes is not today\'s (608.2c)', () => {
    const s = table([['Try Fuse', 'Artifact', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_counters', what: { quantifier: 'this' }, counter: 'fuse', amount: 1 }, { kind: 'damage', to: 'target_opponent', amount: { counters: 'fuse', on: { quantifier: 'this' } } }] }]]], [{ battlefield: ['Try Fuse'] }]);
    s.activate('Try Fuse', 0, 0, { at: 'Cara' }); s.all_();
    const q = s.asks.find((a: Any) => /target which player/.test(a.text)).text;
    expect(q).not.toMatch(/deal 0 damage/); expect(q).toMatch(/fuse counters/);
    expect(s.life(2)).toBe(39);
  });
  it('two triggers about creatures of two players are put in order (603.3b)', () => {
    const s = table([['Try Echo', 'Enchantment', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'lose_life', who: 'its_controller', amount: 1 }] }]]],
      [{ battlefield: ['Try Echo'], hand: ['Lab Wrath'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear'] }]);
    s.casts('Lab Wrath'); s.all_();
    expect([s.askedOf(0, { kind: 'order_items' }).length, s.life(1), s.life(2)]).toEqual([1, 39, 39]);
  });
});

describe('a commander its owner keeps from the hand isn\'t counted there by what follows (903.9b, 608.2c, 608.2h)', () => {
  const sweep = spell({ kind: 'bounce', what: C, to: 'hand' }, gain({ ref: 'cards_in_hand' }));
  it.each<[string, boolean, number]>([['kept in the command zone', true, 41], ['put into the hand', false, 42]])('%s', (_n, stays, life) => {
    const s = table([['Try Sweep', 'Sorcery', sweep], ['Try Boss', 'Legendary Creature — Elf', []]], [{ command: ['Try Boss'], hand: ['Try Sweep', 'Forest'] }]);
    s.bring('Try Boss'); (stays ? s.yes(0) : s.no(0)); s.casts('Try Sweep'); s.all_();
    expect([s.life(0), s.where('Try Boss'), s.askedOf(0, { kind: 'may' }).length]).toEqual([life, stays ? 'You command' : 'You hand', 1]);
  });
});

describe('what a source does as it makes mana for a spell is looked at once the spell is cast (601.2g, 704.3)', () => {
  const pain: Any = ['Try Reef', 'Land', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{R}'] }, { kind: 'damage', to: 'you', amount: 1 }] }]];
  it('at 1 life: the spell is cast, its trigger goes nowhere, and the player has lost (704.5a)', () => {
    const s = table([pain], [{ battlefield: ['Try Reef'], hand: ['Lab Bolt'] }]);
    s.setup({ type: 'life', seat: 0, delta: -39 });
    s.casts('Lab Bolt', 0, { at: 'Opp', pay: ['Try Reef'] }); s.all_();
    expect(lines(s)).toMatch(/You cast Lab Bolt/);
    expect(s.lost(0)).toBe(true);
  });
  it('at 2 life: it is cast and resolves', () => {
    const s = table([pain], [{ battlefield: ['Try Reef'], hand: ['Lab Bolt'] }]);
    s.setup({ type: 'life', seat: 0, delta: -38 });
    s.casts('Lab Bolt', 0, { at: 'Opp', pay: ['Try Reef'] }); s.all_();
    expect([s.lost(0), s.life(0), s.life(1)]).toEqual([false, 1, 39]);
  });
});
