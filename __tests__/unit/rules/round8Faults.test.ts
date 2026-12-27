/**
 * What audit round 8 found, each as the rule it broke, on made-up cards (the cards it was found on are in the answer key,
 * round 8). The classes: docs/ENGINE_SEAMS.md, "Round 8".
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
const goblin = { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Goblin', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Goblin'] } };
const lines = (s: Any): string => s.lines.join('\n');
const asked = (s: Any): string => s.asks.map((a: Any) => a.text).join('\n');
const enters = (effects: Any[], more: Any = {}) => ({ kind: 'triggered', event: { on: 'enters', what: self }, effects, ...more });
const fetch = (what: Any) => ({ kind: 'search_library', who: 'you', what: { quantifier: 'a', count: 1, noun: 'card', zone: 'library', controller: 'you', ...what }, to: 'battlefield', shuffle: true });

describe('a permanent that enters face down has no text as it enters (708.3, 708.8)', () => {
  const back = (faceDown: boolean) => spell({ kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you' }, to: 'battlefield', ...(faceDown ? { faceDown } : {}) }, ...(faceDown ? [{ kind: 'turn_face_up', what: that }] : []));
  it.each<[string, boolean, number]>([['face down, then turned face up: its own enters ability never triggered', true, 40], ['face up: it does', false, 41]])('%s', (_n, down, life) => {
    const s = table([['Try Elf', 'Creature — Elf', [enters([gain(1)])]], ['Try Dig', 'Sorcery', back(down)]], [{ hand: ['Try Dig'], graveyard: ['Try Elf'] }]);
    s.casts('Try Dig', 0, { at: 'Try Elf' }); s.all_();
    expect([s.life(0), s.count('Try Elf', 0), !!s.t.cards[s.one('Try Elf')].faceDown]).toEqual([life, 1, false]);
  });
  it('another permanent still sees it enter', () => {
    const watch: Any = ['Try Watcher', 'Enchantment', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'] } }, effects: [gain(1)] }]];
    const s = table([watch, ['Try Elf', 'Creature — Elf', []], ['Try Dig', 'Sorcery', back(true)]], [{ battlefield: ['Try Watcher'], hand: ['Try Dig'], graveyard: ['Try Elf'] }]);
    s.casts('Try Dig', 0, { at: 'Try Elf' }); s.all_();
    expect(s.life(0)).toBe(41);
  });
});

describe('a spell on the stack is weighed by the same numbers as a permanent (601.2c, 608.2b)', () => {
  const drown = spell({ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell', stat: { stat: 'mana_value', op: '<=', value: { countOf: { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'its_controller' } } } } });
  it.each<[string, string[], string[], boolean]>([
    ['enough cards in its controller\'s graveyard', ['Forest', 'Forest'], [], true],
    ['too few', ['Forest'], [], false],
    ['yours don\'t count', [], ['Forest', 'Forest', 'Forest'], false],
  ])('%s', (_n, theirs, mine, ok) => {
    const s = table([['Try Drown', 'Instant', drown]], [{ hand: ['Try Drown'], graveyard: mine }, { hand: ['Lab Bear'], graveyard: theirs }]);
    s.turnOf(1); s.casts('Lab Bear', 1);
    expect(s.tries(() => s.casts('Try Drown', 0, { at: 'Lab Bear' }))).toBe(ok);
  });
});

describe('a card a search puts onto the battlefield enters like any other (603.6a, 614.12)', () => {
  const solid: Any = ['Try Solid', 'Enchantment', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', counter: '+1/+1', filter: { quantifier: 'a', noun: 'permanent', controller: 'you' }, plus: 1 } }]];
  it('what changes the counters put on it a moment later sees it (614.1a)', () => {
    const s = table([solid, ['Try Seed', 'Sorcery', spell(fetch({ types: ['land'] }), { kind: 'becomes', what: that, power: 0, toughness: 0, addTypes: ['creature'], duration: 'permanent' }, { kind: 'add_counters', what: that, counter: '+1/+1', amount: 2 })]],
      [{ battlefield: ['Try Solid'], hand: ['Try Seed'], library: ['Forest'] }]);
    s.choose(0, 'Forest'); s.casts('Try Seed'); s.all_();
    expect(s.counter('Forest')).toBe(3);
  });
  it('an Aura with nothing to enchant stays in the library (303.4g)', () => {
    const s = table([['Try Aura', 'Enchantment — Aura', [{ kind: 'keyword', name: 'enchant', param: 'creature' }]], ['Try Seek', 'Sorcery', spell(fetch({ types: ['enchantment'] }))]], [{ hand: ['Try Seek'], library: ['Try Aura'] }]);
    s.choose(0, 'Try Aura'); s.casts('Try Seek'); s.all_();
    expect([s.count('Try Aura'), s.t.players[0].zones.library.some((x: string) => s.name(x) === 'Try Aura')]).toEqual([0, true]);
    expect(lines(s)).toMatch(/nothing it can enchant/);
  });
  it('no code asks only for a card that was moved there', () => {
    const fs = require('fs'), path = require('path'), dirs = ['rules/engine', 'rules/stack'];
    const bad = dirs.flatMap((d) => fs.readdirSync(d).filter((f: string) => f.endsWith('.ts')).flatMap((f: string) => fs.readFileSync(path.join(d, f), 'utf8').split('\n')
      .flatMap((l: string, k: number) => (/type === 'move' && (\w+\.)?\w+\.to === 'battlefield'/.test(l) && !/faceDown|const cardsIn/.test(l) ? [`${d}/${f}:${k + 1}`] : []))));
    expect(bad).toEqual([]);
  });
});

describe('a land with basic land types taps for their mana, whoever named it (305.6)', () => {
  it.each<[string, string[], string]>([['one type', ['land', 'Swamp'], 'B'], ['two', ['land', 'Island', 'Forest'], 'G']])('a token with %s', (_n, types, m) => {
    const s = table([['Try Make', 'Sorcery', spell({ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Nowhere', colors: ['colorless'], types } })], ['Try Cost', 'Sorcery', spell(gain(1)), { manaCost: `{${m}}`, colors: [m] }]], [{ hand: ['Try Make', 'Try Cost'] }]);
    s.casts('Try Make'); s.all_();
    expect(s.tries(() => s.casts('Try Cost', 0, { pay: 'lands' }))).toBe(true); s.all_();
    expect([s.life(0), s.tapped('Nowhere')]).toEqual([41, true]);
  });
  it('a land without them does not', () => {
    const s = table([['Try Make', 'Sorcery', spell({ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Nowhere', colors: ['colorless'], types: ['land', 'Desert'] } })], ['Try Cost', 'Sorcery', spell(gain(1)), { manaCost: '{B}', colors: ['B'] }]], [{ hand: ['Try Make', 'Try Cost'] }]);
    s.casts('Try Make'); s.all_();
    s.tries(() => s.casts('Try Cost', 0, { pay: 'lands' }));
    expect(s.tapped('Nowhere')).toBe(false);
  });
});

describe('the engine knows that a spell cast for nothing had no mana spent on it (118.9)', () => {
  it('and asks nobody', () => {
    const vortex: Any = ['Try Vortex', 'Enchantment', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'any' }, condition: { kind: 'compare', left: { ref: 'mana_spent_to_cast', of: { quantifier: 'that', noun: 'spell' } }, op: '==', right: 0 }, effects: [{ kind: 'damage', to: 'that_player', amount: 5 }] }]];
    const caster: Any = ['Try Caster', 'Creature — Giant', [enters([{ kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'target', noun: 'card', types: ['instant'], zone: 'graveyard', controller: 'you' } }])]];
    const s = table([vortex, caster, ['Try Song', 'Instant', spell(gain(1))]], [{ battlefield: ['Try Vortex', ...Array(1).fill('Forest')], hand: ['Try Caster'], graveyard: ['Try Song'] }]);
    s.choose(0, 'Try Song'); s.yes(0); s.casts('Try Caster', 0, { pay: 'lands' }); s.all_();
    expect(s.life(0)).toBe(36); expect(asked(s)).not.toMatch(/is it true|how much mana/);
  });
});

describe('a question says what the answer decides', () => {
  it('who a trigger hits: how much it is (603.3d)', () => {
    const s = table([['Try Fighter', 'Creature — Human', [{ kind: 'triggered', event: { on: 'gains_life', who: 'you' }, effects: [{ kind: 'damage', to: 'target_opponent', amount: { ref: 'that_much' } }] }]], ['Try Song', 'Instant', spell(gain(4))]], [{ battlefield: ['Try Fighter'], hand: ['Try Song'] }]);
    s.choose(0, 'p2'); s.casts('Try Song'); s.all_();
    expect(asked(s)).toMatch(/Try Fighter: which opponent\? \(.*4 damage/); expect(s.life(2)).toBe(36);
  });
  it('a number: what comes of what it was used for too (608.2d)', () => {
    const s = table([['Try Tunnel', 'Sorcery', spell({ kind: 'choose', who: 'you', choice: 'number' }, { kind: 'discard', who: 'you', amount: { ref: 'number_chosen' } }, { kind: 'draw', who: 'you', amount: { sum: [{ ref: 'cards_discarded_this_way' }, 1] } }, gain(1))]], [{ hand: ['Try Tunnel', 'Forest'] }]);
    s.number(0, 1); s.casts('Try Tunnel'); s.all_();
    expect(asked(s)).toMatch(/choose a number.*discard X cards.*draw X cards.*plus 1/); expect(asked(s)).not.toMatch(/choose a number.*gain/);
  });
  it('a payment: what comes of not paying, beside what it buys (118.12)', () => {
    const s = table([['Try Moth', 'Creature — Insect', [enters([{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{1}' }] }], ifDo: [gain(5)], ifNot: [goblin] }])]]], [{ battlefield: ['Forest', 'Forest'], hand: ['Try Moth'] }]);
    s.no(0); s.casts('Try Moth', 0, { pay: 'lands' }); s.all_();
    expect(asked(s)).toMatch(/pay \{1\} to gain 5 life.* If not: .*Goblin/i); expect([s.life(0), s.count('Goblin')]).toEqual([40, 1]);
  });
});

describe('nobody is offered a card a rule keeps them from casting (101.2)', () => {
  const lock: Any = ['Try Lock', 'Enchantment', [{ kind: 'static', effect: { kind: 'cant', who: 'you', action: 'cast_spells', what: { quantifier: 'a', noun: 'spell', types: ['instant'] } } }]];
  const maker: Any = ['Try Maker', 'Creature — Giant', [enters([{ kind: 'exile', what: { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'you' } }, { kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'exile', exiledWith: 'this' } }])]];
  it.each<[string, boolean]>([['locked: not asked, and told why', true], ['not locked: asked', false]])('%s', (_n, locked) => {
    const s = table([lock, maker, ['Try Song', 'Instant', spell(gain(1))]], [{ battlefield: locked ? ['Try Lock'] : [], graveyard: ['Try Song', 'Try Song'], hand: ['Try Maker'] }]);
    s.none(0); s.casts('Try Maker'); s.all_();
    expect(/cast any of them now/.test(asked(s))).toBe(!locked);
    expect(/can't be cast now/.test(lines(s))).toBe(locked);
  });
});

describe('a declaration that was refused, given up (508.1, 509.1)', () => {
  const must: Any = ['Try Lure', 'Creature — Ape', [{ kind: 'static', effect: { kind: 'must', what: self, action: 'be_blocked' } }]];
  it('is asked again as it was; only after that is it left to the players, and nothing is said to be stuck', () => {
    const s = table([must], [{ battlefield: ['Try Lure'] }, { battlefield: ['Lab Ox'] }]);
    s.attacks(['Try Lure']); const ask = () => s.snap?.pending?.text ?? '';
    s.hands(false); for (let k = 0; k < 6 && s.snap?.pending?.kind !== 'combat'; k++) s.act({ kind: 'pass', seat: s.snap.stack.priority });
    const first = ask(); expect(first).toMatch(/block with which creatures/);
    s.act({ kind: 'answer', seat: 1, answer: [] }); expect(ask()).toMatch(/^Not allowed: /);
    s.act({ kind: 'cancel', seat: 1 }); expect([ask(), !!s.snap.stuck]).toEqual([first, false]);
    s.act({ kind: 'cancel', seat: 1 }); expect(s.snap.recent.join()).toMatch(/is paused: .* left to do by hand/); expect(lines(s)).not.toMatch(/got stuck/);
  });
});

describe('a question carries no words of the action before it', () => {
  it('the notes of the last action are not said again', () => {
    const s = table([['Try Song', 'Instant', spell(gain(1))], ['Try Pick', 'Instant', spell({ kind: 'choose_modes', min: 1, max: 1, modes: [[gain(1)], [gain(2)]] })]], [{ hand: ['Try Song', 'Try Pick'] }]);
    s.casts('Try Song'); s.all_(); s.snap.recent = ['Try Song: something was said'];
    s.act({ kind: 'cast', seat: 0, iid: s.t.players[0].zones.hand[0] });
    expect(s.snap.pending?.kind).toBe('replay'); expect(s.snap.recent).toBeUndefined();
  });
});
