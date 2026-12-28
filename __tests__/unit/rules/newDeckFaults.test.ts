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

describe('round 9: the two newest decks measured', () => {
  const noCounter = (noun: string, more: Any = {}) => [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', noun, ...more }, action: 'be_countered' } }];
  const lifeUp = [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [gain(3)] }];
  const stop = spell({ kind: 'counter_spell', what: { quantifier: 'target', noun: 'ability' } });
  it.each<[string, Any[], number]>([['abilities', noCounter('ability'), 43], ['abilities you control, its own player\'s', noCounter('ability', { controller: 'opponent' }), 40], ['spells only', noCounter('spell'), 40]])('"%s can\'t be countered" (101.2)', (_n, punk, life) => {
    const s = table([['Try Punk', 'Creature — Spider', punk], ['Try Clinic', 'Artifact', lifeUp], ['Try Stop', 'Instant', stop]], [{ battlefield: ['Try Punk', 'Try Clinic'] }, { hand: ['Try Stop'] }]);
    s.activate('Try Clinic', 0, 0); s.casts('Try Stop', 1, { at: 'Try Clinic' }); s.all_();
    expect(s.life(0)).toBe(life);
  });
});

describe('two blockers trade the creatures they block (509.1b, 506.4, 602.2b)', () => {
  const path: Any = ['Try Path', 'Land', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'trade_blocks', what: { quantifier: 'target', count: 2, types: ['creature'], is: ['blocking'], controller: 'opponent', sameController: true } }] }]];
  const hears: Any = ['Try Guard', 'Creature — Wall', [{ kind: 'triggered', event: { on: 'blocks', what: { quantifier: 'this' } }, effects: [gain(1)] }]];
  const ward: Any = ['Try Warden', 'Creature — Wall', [{ kind: 'keyword', name: 'ward', rule: '702.21', cost: [{ kind: 'pay_life', amount: 2 }] }]];
  const at = (mine: string[], theirs: string[], blocks: [string, string][], third: string[] = []) => {
    const s = table([path, hears, ward], [{ battlefield: ['Try Path', ...mine] }, { battlefield: theirs }, { battlefield: third }]);
    s.attacks(mine, 1); s.blocks(blocks); return s;
  };
  const held = (s: Any, name: string, seat = 1) => ((s.snap ?? s.live?.snap ?? s).overlay?.combat?.blockers?.[s.find(name, seat, 'battlefield')!] ?? []).map((x: string) => s.t.defs[s.t.cards[x].defId].name);
  it('each blocks what the other blocked; the attackers stay blocked, and a creature that blocks anew is heard', () => {
    const s = at(['Lab Bear', 'Lab Elf'], ['Try Guard', 'Lab Dragon'], [['Try Guard', 'Lab Bear'], ['Lab Dragon', 'Lab Elf']]);
    const life = 41;
    s.choose(0, 'Try Guard', 'Lab Dragon'); s.activate('Try Path', 0, 0); s.all_();
    expect([held(s, 'Try Guard'), held(s, 'Lab Dragon'), s.life(1) - life]).toEqual([['Lab Elf'], ['Lab Bear'], 1]);
    expect(lines(s)).toMatch(/Lab Dragon now blocks Lab Bear/);
    s.damage(); expect([s.where('Lab Bear'), s.life(1)]).toEqual(['You graveyard', life + 1]);
  });
  it('nothing changes when one of them couldn\'t block the other\'s attacker (702.9b)', () => {
    const s = at(['Lab Dragon', 'Lab Elf'], ['Lab Bear', 'Lab Dragon'], [['Lab Bear', 'Lab Elf'], ['Lab Dragon', 'Lab Dragon']]);
    s.choose(0, 'Lab Bear', 'Lab Dragon'); s.activate('Try Path', 0, 0); s.all_();
    expect([held(s, 'Lab Bear'), held(s, 'Lab Dragon')]).toEqual([['Lab Elf'], ['Lab Dragon']]);
    expect(lines(s)).toMatch(/nothing changes.*flying/);
  });
  it('a lone blocker is no legal choice for two targets (601.2c)', () => {
    const s = at(['Lab Bear', 'Lab Elf'], ['Lab Dragon'], [['Lab Dragon', 'Lab Bear']]);
    s.activate('Try Path', 0, 0); s.all_();
    expect(s.t.cards[s.find('Try Path', 0)].tapped).toBe(false);
  });
  it('the targets are chosen as it is activated, so ward is heard (702.21a)', () => {
    const s = at(['Lab Bear', 'Lab Elf'], ['Try Warden', 'Lab Dragon'], [['Try Warden', 'Lab Bear'], ['Lab Dragon', 'Lab Elf']]);
    s.choose(0, 'Try Warden', 'Lab Dragon'); s.no(0); s.activate('Try Path', 0, 0); s.all_();
    expect([held(s, 'Try Warden'), held(s, 'Lab Dragon')]).toEqual([['Lab Bear'], ['Lab Elf']]);
    expect(s.asks.filter((a: Any) => /ward|pay/i.test(a.text ?? '')).length).toBeGreaterThan(0);
  });
});

describe('a countered spell is in its owner\'s graveyard for the instructions after the one that countered it (701.6a, 608.2c)', () => {
  const inYards = { countOf: { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'opponent' } };
  const stop = spell({ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }, gain(inYards), { kind: 'draw', who: 'you', amount: 1 });
  const play = (at: string, from: Any, more: Any = {}) => {
    const s = table([['Try Stop', 'Instant', stop], ['Try Bolt', 'Instant', spell({ kind: 'gain_life', who: 'you', amount: 1 })]], [{ hand: ['Try Stop'] }, from]);
    s.casts(at, 1, more); s.casts('Try Stop', 0, { at }); s.all_(); return s;
  };
  it('it is counted there, and the log says so in order', () => {
    const s = play('Try Bolt', { hand: ['Try Bolt'] });
    expect([s.life(0), s.life(1), s.where('Try Bolt')]).toEqual([41, 40, 'Opp graveyard']);
    expect(lines(s)).toMatch(/Try Bolt: stack → graveyard[\s\S]*Life \+1[\s\S]*Drew a card[\s\S]*Try Stop: stack → graveyard/);
  });
});
