/**
 * A later part of one resolving spell or ability meets the board, the numbers and "it" as the parts before it left them
 * (608.2c, 608.2h, 614.6): rules/stack/resolve.ts reads one board, `catchUp()` moves it on before each instruction
 * (rules/engine/soFar.ts), and one `itNow()` says what "it" is. Made-up cards; the class: docs/ENGINE_SEAMS.md.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Seam } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const card = (name: string, typeLine: string, extra: Any = {}): Any => ({ id: `mk-${name}`, name, typeLine, manaCost: '{1}', manaValue: 1, colors: [], oracleText: extra.oracleText ?? '(made up)', imageNormal: null, imageSmall: null, imageArtCrop: null, power: null, toughness: null, ...extra });
const made = (name: string, typeLine: string, abilities: Any[], extra: Any = {}) => ({ made: [card(name, typeLine, extra)], behaviours: { [name]: { name, faces: [{ name, abilities }] } } });

/** A made-up sorcery with these effects, at a table of three. */
function rite(spell: Any[] | null, o: Any = {}): Any {
  const seats = [...(o.seats ?? [{}])];
  while (seats.length < 3) seats.push({});
  const own = spell ? made('Try Rite', 'Sorcery', [{ kind: 'spell', effects: spell }]) : { made: [], behaviours: {} };
  if (spell) seats[0] = { ...seats[0], hand: ['Try Rite', ...(seats[0].hand ?? [])] };
  return new Seam({ id: 't', seam: 't', setup: '', steps: [], facts: [], play: () => {}, seats, made: [...(o.made ?? []), ...own.made], behaviours: { ...(o.behaviours ?? {}), ...own.behaviours } } as Any);
}
const cast = (s: Any, at?: string | string[]) => { s.casts('Try Rite', 0, at ? { at } : {}); s.all_(); return s; };

const T = { quantifier: 'target', types: ['creature'] };
const that = { quantifier: 'that' };
const E = (quantifier = 'each', more: Any = {}) => ({ quantifier, types: ['creature'], ...more });
const gain = (amount: Any, who = 'you') => ({ kind: 'gain_life', who, amount });
const draw = (amount: Any) => ({ kind: 'draw', who: 'you', amount });
const counters = (what: Any, amount: Any = 1, counter = '+1/+1') => ({ kind: 'add_counters', what, counter, amount });
const iff = (condition: Any, then: Any[] = [gain(5)]) => ({ kind: 'if', condition, then });
const controls = (what: Any, atLeast = 1) => ({ kind: 'controls', who: 'you', what, atLeast });
const goblins = (amount: Any = 1) => ({ kind: 'create_token', who: 'you', amount, token: { name: 'Goblin', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Goblin'] } });
const steal = { kind: 'gain_control', what: T, duration: 'permanent' };
const destroy = (what: Any) => ({ kind: 'destroy', what });
const power = (of: Any) => ({ stat: 'power', of });
const back = { kind: 'return_from_graveyard', what: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'hand' };
const names = (s: Any, seat: number, zone: string) => s.t.players[seat].zones[zone].map((x: string) => s.name(x)).sort();
const oxBear = [{ battlefield: ['Lab Ox', 'Lab Bear'] }];

describe('numbers and conditions read the board as the parts before left it (608.2c, 608.2h)', () => {
  it.each<[string, Any[], Any, string | string[] | undefined, number]>([
    ['a counter just put: "if you control a creature with power 4"', [counters(T), iff(controls(E('a', { stat: { stat: 'power', op: '>=', value: 4 } })))], [{ battlefield: ['Lab Ox'] }], 'Lab Ox', 45],
    ['control just gained: "if you control two creatures"', [steal, iff(controls(E('a'), 2))], [{ battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }], 'Lab Ox', 45],
    ['a creature just tapped: "if you control a tapped creature"', [{ kind: 'tap', what: T }, iff(controls(E('a', { is: ['tapped'] })))], oxBear, 'Lab Ox', 45],
    ['"if that creature has power 4 or greater"', [counters(T), iff({ kind: 'that_is', what: E('a', { stat: { stat: 'power', op: '>=', value: 4 } }) })], [{ battlefield: ['Lab Ox'] }], 'Lab Ox', 45],
    ['a life total: 10 lost, then half', [{ kind: 'lose_life', who: 'you', amount: 10 }, { kind: 'lose_life', who: 'you', amount: { multiply: { ref: 'life_total', of: 'you' }, by: 0.5, round: 'up' } }], [{}], undefined, 15],
    ['the greatest life total', [gain(10), gain({ sum: [{ ref: 'greatest_life_total', of: 'any' }, -45] })], [{}], undefined, 55],
    ['a player\'s counters, doubled', [counters('you', 2, 'experience'), gain({ counters: 'experience', on: 'you' })], [{ battlefield: ['Vorinclex, Monstrous Raider'] }], undefined, 44],
    ['tokens that entered this turn', [goblins(2), gain({ countOf: E('each', { controller: 'you', enteredThisTurn: true }) })], [{}], undefined, 42],
    ['a creature that left, as it last was: with its counters', [counters(T, 2), destroy(that), gain(power(that))], [{ battlefield: ['Lab Ox'] }], 'Lab Ox', 45],
    ['a filter\'s limit: fewer creatures by then', [destroy(T), destroy(E('each', { stat: { stat: 'power', op: '>=', value: { countOf: E() } } })), gain({ countOf: E() })], [{ battlefield: ['Lab Ox', 'Lab Bear'] }, { battlefield: ['Lab Bear'] }], 'Lab Ox', 40],
    ['tapped, then untapped: "if you do"', [{ kind: 'tap', what: T }, { kind: 'untap', what: that }, iff({ kind: 'did' })], oxBear, 'Lab Ox', 45],
    ['permanents that can\'t get counters got none', [counters(E()), gain({ ref: 'permanents_countered_this_way' })], [{ battlefield: ['Lab Ox', 'Lab Bear', 'Solemnity'] }], undefined, 40],
  ])('%s', (_name, spell, seats, at, life) => { expect(cast(rite(spell, { seats }), at).life(0)).toBe(life); });

  it('life gained this turn, by this very resolution too', () => {
    expect(cast(rite([gain(3), draw({ ref: 'life_gained_this_turn', of: 'you' })])).handSize(0)).toBe(3);
  });
  it('an exchange of life with the toughness it has by then', () => {
    const s = cast(rite([counters(T, 4), { kind: 'exchange_life', who: 'you', with: that }], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect(s.life(0)).toBe(7);
  });
  it('a stun counter: it did not untap (122.1d)', () => {
    const s = rite([{ kind: 'untap', what: T }, iff({ kind: 'did' })], { seats: [{ battlefield: ['Lab Ox'] }] });
    s.counters('Lab Ox', 'stun', 1);
    s.t = { ...s.t, cards: Object.fromEntries(Object.entries(s.t.cards).map(([k, c]: Any) => [k, s.name(k) === 'Lab Ox' ? { ...c, tapped: true } : c])) };
    cast(s, 'Lab Ox');
    expect([s.life(0), s.tapped('Lab Ox')]).toEqual([40, true]);
  });
  it('a deck card: the size of a creature that counts lands, after the land was sacrificed', () => {
    const s = rite(null, { seats: [{ hand: ['Entish Restoration'], battlefield: ['Lumra, Bellow of the Woods', 'Forest', 'Forest', 'Forest', 'Forest'], library: ['Forest', 'Forest', 'Forest', 'Forest'] }] });
    s.casts('Entish Restoration', 0); s.all_();
    expect(s.asks.some((a: Any) => a.max === 3)).toBe(false);
  });
});

describe('what really happened, not what was planned (614.6)', () => {
  const cap = made('Try Cap', 'Enchantment', [{ kind: 'static', effect: { kind: 'cant', who: 'each_opponent', action: 'draw_extra' } }]);
  it('a draw that was limited: one card, and "drawn this way" is one', () => {
    const s = cast(rite([draw(3), gain({ ref: 'cards_drawn_this_way' }), { kind: 'discard', who: 'you', amount: 2 }], { ...cap, seats: [{ library: ['Lab Bear', 'Lab Ox', 'Lab Zap'], hand: ['Lab Kill'] }, { battlefield: ['Try Cap'] }] }));
    expect([s.life(0), s.handSize(0), names(s, 0, 'graveyard')]).toEqual([41, 0, ['Lab Bear', 'Lab Kill', 'Try Rite']]);
  });
  it('a draw another player took: its cards are not offered', () => {
    const s = rite(null, { seats: [{ hand: ['Brainstorm', 'Lab No', 'Lab Kill'], library: ['Lab Bear', 'Lab Ox', 'Lab Zap'] }, { battlefield: ['Notion Thief'] }] });
    s.casts('Brainstorm', 0); s.all_();
    const offers = s.asks.flatMap((a: Any) => a.offers);
    expect(offers).toEqual(expect.not.arrayContaining(['Lab Bear']));
    expect(offers).toEqual(expect.not.arrayContaining(['Lab Ox']));
  });
  it('a doubled draw: every card really drawn is offered', () => {
    const s = rite(null, { seats: [{ hand: ['Brainstorm'], battlefield: ["Alhammarret's Archive"], library: ['Lab Bear', 'Lab Ox', 'Lab Zap', 'Lab Bolt', 'Lab Exile', 'Lab No'] }] });
    s.casts('Brainstorm', 0); s.all_();
    expect(s.asks[0].offers).toHaveLength(6);
  });
  it('milled cards that were exiled instead are not in the graveyard', () => {
    const seats = [{ library: ['Lab Bear', 'Lab Ox'], battlefield: ['Rest in Peace'] }];
    const s = cast(rite([{ kind: 'mill', who: 'you', amount: 2 }, back, gain({ countOf: { ...back.what, quantifier: 'each' } })], { seats }));
    expect([names(s, 0, 'hand'), names(s, 0, 'exile').length, s.life(0)]).toEqual([[], 3, 40]);
  });
  it('deck cards: lands milled into exile stay there', () => {
    const s = rite(null, { seats: [{ hand: ['Lumra, Bellow of the Woods'], library: ['Forest', 'Forest', 'Lab Bear', 'Lab Ox'] }, { battlefield: ['Rest in Peace'] }] });
    s.casts('Lumra, Bellow of the Woods', 0); s.all_();
    expect(s.count('Forest', 0)).toBe(0);
  });
  it('… but "one of the milled cards" is found in the exile they went to (701.17c)', () => {
    const s = rite(null, { seats: [{ battlefield: ['Six'], library: ['Forest', 'Lab Bear', 'Lab Ox'] }, { battlefield: ['Rest in Peace'] }] });
    s.yes(0); s.attacks(['Six'], 1); s.all_();
    expect([names(s, 0, 'hand'), names(s, 0, 'exile')]).toEqual([['Forest'], ['Lab Bear', 'Lab Ox']]);
  });
  it('a regenerated creature was not destroyed: it does not count, and stays where it is', () => {
    const s = rite([destroy(E()), gain({ ref: 'destroyed_this_way' })], { seats: [{ battlefield: ['Lab Ox'], hand: ['Wrap in Vigor'] }, { battlefield: ['Lab Bear'] }] });
    s.casts('Wrap in Vigor', 0); s.all_(); cast(s);
    expect([s.life(0), s.where('Lab Ox')]).toEqual([41, 'You battlefield']);
  });
  it('an umbra took the destruction (702.89a)', () => {
    const s = rite(null, { seats: [{ hand: ['Fumigate'], battlefield: ['Lab Ox', 'Hyena Umbra'] }] });
    s.attached('Hyena Umbra', 'Lab Ox'); s.casts('Fumigate', 0); s.all_();
    expect([s.life(0), s.where('Lab Ox')]).toEqual([40, 'You battlefield']);
  });
  it('life from lifelink that could not be gained was not gained this way (119.7)', () => {
    const linked = { made: [card('Try Link', 'Creature — Bear', { power: '2', toughness: '2', oracleText: 'Lifelink' })] };
    const s = cast(rite([{ kind: 'damage', source: E('a', { controller: 'you' }), to: 'target_opponent', amount: 2 }, draw({ ref: 'life_gained_this_way' })], { ...linked, seats: [{ battlefield: ['Try Link'] }, { battlefield: ['Erebos, God of the Dead'] }] }), 'p1');
    expect([s.life(0), s.handSize(0)]).toEqual([40, 0]);
  });
});

describe('"this way" and "it" are of the pass and the part they stand in (608.2c)', () => {
  it('each player draws as many as that player discarded', () => {
    const s = cast(rite([{ kind: 'for_each', of: 'each_player', effects: [{ kind: 'discard', who: 'that_player', amount: 'hand' }, { kind: 'draw', who: 'that_player', amount: { ref: 'cards_discarded_this_way' } }] }], { seats: [{ hand: ['Lab Kill', 'Lab No', 'Lab Bolt'] }, { hand: ['Lab Kill', 'Lab No'] }, { hand: ['Lab Kill'] }] }));
    expect([0, 1, 2].map((x) => s.handSize(x))).toEqual([3, 2, 1]);
  });
  it('a player who sacrificed nothing gains nothing', () => {
    const s = cast(rite([{ kind: 'for_each', of: 'each_player', effects: [{ kind: 'sacrifice', who: 'that_player', what: E('a') }, gain(power(that), 'that_player')] }], { seats: [{ battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }] }));
    expect([0, 1, 2].map((x) => s.life(x))).toEqual([43, 42, 40]);
  });
  it('a second pass that finds nothing says nothing of the first one\'s', () => {
    const s = cast(rite([{ kind: 'repeat', times: 2, effects: [{ kind: 'sacrifice', who: 'you', what: E('a') }, gain(power(that))] }], { seats: [{ battlefield: ['Lab Ox'] }] }));
    expect(s.life(0)).toBe(43);
  });
  it('a loop over a trigger\'s creatures: each one\'s own power', () => {
    const keeper = made('Try Keeper', 'Enchantment', [{ kind: 'triggered', event: { on: 'dies', what: E('one_or_more', { controller: 'you' }) }, effects: [{ kind: 'for_each', of: that, effects: [gain(power(that))] }] }]);
    const s = rite(null, { ...keeper, seats: [{ battlefield: ['Lab Ox', 'Lab Bear', 'Try Keeper'], hand: ['Lab Wrath'] }] });
    s.casts('Lab Wrath', 0); s.all_();
    expect(s.life(0)).toBe(45);
  });
  it('the number of what was just returned is read, not left to the players', () => {
    const s = cast(rite([{ ...back, to: 'battlefield' }, counters(that), gain(power(that))], { seats: [{ graveyard: ['Lab Bear'] }] }));
    expect([s.life(0), s.pt('Lab Bear')]).toEqual([43, '3/3']);
  });
  it('a copy of the creature just sacrificed', () => {
    const s = cast(rite([{ kind: 'sacrifice', who: 'you', what: E('a') }, { kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: that } }], { seats: [{ battlefield: ['Lab Ox'] }] }));
    expect(s.t.players[0].zones.battlefield.map((x: string) => [s.name(x), s.t.cards[x].isToken])).toEqual([['Lab Ox', true]]);
  });
  it('"when you do" knows the creature that was tapped, and the token that was made', () => {
    const then = { kind: 'reflexive', effects: [counters(that)] };
    expect(cast(rite([{ kind: 'tap', what: T }, then], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox').pt('Lab Ox')).toBe('4/4');
    expect(cast(rite([goblins(), then])).pt('Goblin')).toBe('2/2');
  });
  it('the card discovered is "it"', () => {
    const s = rite(null, { seats: [{ hand: ['Hit the Mother Lode'], library: ['Forest', 'Fumigate', 'Forest'] }] });
    s.no(0); s.casts('Hit the Mother Lode', 0); s.all_();
    expect(s.count('Treasure', 0)).toBe(5);
  });
  it.each(['target', 'chosen'])('"each other creature" spares the one that was the %s', (how) => {
    const first = how === 'target' ? { kind: 'grant', what: T, keywords: ['reach'], duration: 'end_of_turn' } : { kind: 'choose', who: 'you', choice: 'object', what: E('a') };
    for (const [does, ox, bear] of [
      [destroy(E('each', { notThat: true })), 'You battlefield', 'You graveyard'],
      [{ kind: 'sacrifice', who: 'you', what: E('each', { notThat: true, controller: 'you' }) }, 'You battlefield', 'You graveyard'],
      [{ kind: 'damage', to: E('each', { notThat: true }), amount: 5 }, 'You battlefield', 'You graveyard'],
    ] as const) {
      const s = rite([first, does], { seats: oxBear });
      s.choose(0, 'Lab Ox'); cast(s);
      expect([s.where('Lab Ox'), s.where('Lab Bear')]).toEqual([ox, bear]);
    }
  });
  it('"choose up to two" is a choice from none to two', () => {
    const s = cast(rite([{ kind: 'choose', who: 'you', choice: 'object', what: E('up_to', { count: 2 }) }, destroy(that)], { seats: [{ battlefield: ['Lab Ox'] }] }));
    expect([s.asks[0]?.min, s.asks[0]?.max]).toEqual([0, 2]);
  });
});

describe('permanents and players as they are by then', () => {
  it('tokens this resolution made are there for the rest of it', () => {
    expect(cast(rite([goblins(2), destroy(E())])).count('Goblin', 0)).toBe(0);
    expect(cast(rite([goblins(), { kind: 'sacrifice', who: 'you', what: E('a') }])).count('Goblin', 0)).toBe(0);
    expect(cast(rite([goblins(), { kind: 'tap', what: E() }])).tapped('Goblin')).toBe(true);
    expect(cast(rite([goblins(), { kind: 'keyword_action', name: 'populate', who: 'you' }])).count('Goblin', 0)).toBe(2);
    expect(cast(rite([goblins(), { kind: 'keyword_action', name: 'bolster', amount: 2, who: 'you' }], { seats: [{ battlefield: ['Lab Ox'] }] })).pt('Goblin')).toBe('3/3');
    const s = cast(rite([goblins(), counters(E('chosen', { controller: 'you' }))], { seats: [{ battlefield: ['Lab Ox'] }] }));
    expect(s.asks[0].offers).toHaveLength(2);
  });
  it('a doubled token is chosen once for both only where the rules say so: "each" takes all of them', () => {
    const s = cast(rite([goblins(), counters(E())], { seats: [{ battlefield: ['Doubling Season'] }] }));
    expect([s.count('Goblin', 0), s.t.players[0].zones.battlefield.filter((x: string) => s.name(x) === 'Goblin').map((x: string) => s.t.cards[x].counters['+1/+1'])]).toEqual([2, [2, 2]]);
  });
  it('a token made after a card went to a hand, where it gets a new id (400.7), is still "it"', () => {
    const s = rite([{ kind: 'bounce', what: E(), to: 'hand' }, goblins(), counters(that)], { seats: oxBear });
    s.t = { ...s.t, hiddenIds: true };
    expect(cast(s).pt('Goblin')).toBe('2/2');
  });
  it('a card surveiled away can be returned', () => {
    const s = rite([{ kind: 'surveil', who: 'you', amount: 1 }, back], { seats: [{ library: ['Lab Ox'] }] });
    s.wait({ seat: 0, words: 'away', fits: (q: Any) => q.kind === 'order_library', say: (q: Any) => ({ top: [], away: q.cards }) });
    expect(names(cast(s), 0, 'hand')).toEqual(['Lab Ox']);
  });
  it('an Equipment just put onto the battlefield is attached', () => {
    const blade = made('Try Blade', 'Artifact — Equipment', []);
    const s = cast(rite([{ ...back, what: { ...back.what, types: ['artifact'] }, to: 'battlefield' }, { kind: 'attach', what: that, to: E('chosen', { controller: 'you' }) }], { ...blade, seats: [{ graveyard: ['Try Blade'], battlefield: ['Lab Ox'] }] }));
    expect(s.onto('Try Blade')).toBe('Lab Ox');
  });
  it('"equipped creature" after the Equipment moved is the new one', () => {
    const blade = made('Try Blade', 'Artifact — Equipment', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: T }, counters({ quantifier: 'equipped' })] }]);
    const s = rite(null, { ...blade, seats: [{ battlefield: ['Lab Ox', 'Lab Bear', 'Try Blade'] }] });
    s.attached('Try Blade', 'Lab Ox'); s.activate('Try Blade', 0, 0, { at: 'Lab Bear' }); s.all_();
    expect([s.pt('Lab Bear'), s.pt('Lab Ox')]).toEqual(['3/3', '3/3']);
  });
  it('the new controller sacrifices it, loses the life, explores with it', () => {
    const seats = [{ library: ['Lab Bear'] }, { battlefield: ['Lab Ox'], library: ['Forest'] }];
    expect(cast(rite([steal, { kind: 'sacrifice', who: 'you', what: E('each', { controller: 'you' }) }], { seats }), 'Lab Ox').where('Lab Ox')).toBe('Opp graveyard');
    expect(cast(rite([steal, { kind: 'lose_life', who: 'its_controller', amount: 3 }], { seats }), 'Lab Ox').life(0)).toBe(37);
    expect(cast(rite([steal, { kind: 'keyword_action', name: 'explore', what: that }], { seats }), 'Lab Ox').handSize(1)).toBe(0);
  });
  it('indestructible and lifelink are gone with what gave them', () => {
    const lord = (word: string) => ({ made: [card('Try Whip', 'Artifact', { oracleText: `Creatures you control have ${word}.` })] });
    expect(cast(rite([destroy({ quantifier: 'target', types: ['artifact'] }), destroy(E())], { ...lord('indestructible'), seats: [{ battlefield: ['Lab Ox', 'Try Whip'] }] }), 'Try Whip').where('Lab Ox')).toBe('You graveyard');
    expect(cast(rite([destroy({ quantifier: 'target', types: ['artifact'] }), { kind: 'damage', source: E('a', { controller: 'you' }), to: 'each_opponent', amount: 2 }], { ...lord('lifelink'), seats: [{ battlefield: ['Lab Ox', 'Try Whip'] }] }), 'Try Whip').life(0)).toBe(40);
  });
  it('a land that became a creature is dealt damage', () => {
    const land = { quantifier: 'target', types: ['land'] };
    const s = cast(rite([{ kind: 'becomes', what: land, addTypes: ['creature'], power: 2, toughness: 2, duration: 'end_of_turn' }, { kind: 'damage', to: that, amount: 2 }], { seats: [{}, { battlefield: ['Forest'] }] }), 'Forest');
    expect(s.t.players[1].zones.graveyard).toHaveLength(1);
  });
  it('every counter, one of a kind put just before included', () => {
    expect(cast(rite([counters(T), { kind: 'remove_counters', what: that, counter: 'any', amount: 'all' }], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox').pt('Lab Ox')).toBe('3/3');
  });
  it('bolster looks at toughness as it is by then (701.39a)', () => {
    const s = cast(rite([counters(T, 3), { kind: 'keyword_action', name: 'bolster', amount: 1, who: 'you' }], { seats: oxBear }), 'Lab Bear');
    expect([s.pt('Lab Ox'), s.pt('Lab Bear')]).toEqual(['4/4', '5/5']);
  });
  it('cards exiled with it and tokens created with it, by this very ability (607.2a)', () => {
    const keeper = (effects: Any[]) => made('Try Keeper', 'Enchantment', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects }]);
    const s = rite(null, { ...keeper([goblins(2), gain({ countOf: E('each', { createdWith: 'this' }) })]), seats: [{ battlefield: ['Try Keeper'] }] });
    s.activate('Try Keeper'); s.all_();
    expect(s.life(0)).toBe(42);
  });
});

it('a long loop sees each pass on the board the passes before left', () => {
  const s = rite([goblins(40), { kind: 'for_each', of: E(), effects: [counters(that), gain(power(that))] }]);
  cast(s);
  expect(s.life(0)).toBe(40 + 40 * 2);
});

describe('sites of the same shape the sweep had not played', () => {
  it('the source of damage that left: its keywords as it last was (608.2h)', () => {
    const s = cast(rite([{ kind: 'grant', what: T, keywords: ['lifelink'], duration: 'end_of_turn' }, destroy(that), { kind: 'damage', source: that, to: 'each_opponent', amount: 2 }], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect(s.life(0)).toBe(44);
  });
  it('"when you do" after a sacrifice: the size the creature last had', () => {
    const s = cast(rite([counters(T, 2), { kind: 'sacrifice', who: 'you', what: E('a') }, { kind: 'reflexive', effects: [gain(power(that))] }], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect(s.life(0)).toBe(45);
  });
  it('a loop over "those" of a power they have by now', () => {
    const s = cast(rite([counters(T), { kind: 'for_each', of: { ...that, types: ['creature'], stat: { stat: 'power', op: '>=', value: 4 } }, effects: [gain(5)] }], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect(s.life(0)).toBe(45);
  });
  it('an exchange of control after another control change', () => {
    // The Ox is yours by then: it goes to the player whose Bear comes to you.
    const s = cast(rite([steal, { kind: 'exchange_control', a: E('a', { controller: 'you' }), b: { ...T, controller: 'opponent' } }], { seats: [{}, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }] }), ['Lab Ox', 'Lab Bear']);
    const under = (n: string) => s.t.cards[s.one(n)].controller;
    expect([under('Lab Ox'), under('Lab Bear')]).toEqual([2, 0]);
  });
  it('amass finds the Army a creature became', () => {
    const s = cast(rite([{ kind: 'becomes', what: T, addSubtypes: ['Army'], duration: 'end_of_turn' }, { kind: 'keyword_action', name: 'amass', amount: 1, subtype: 'Orc', who: 'you' }], { seats: [{ battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect([s.t.players[0].zones.battlefield.length, s.pt('Lab Ox')]).toEqual([1, '4/4']);
  });
  it('a land that became a creature joins the attack (508.4)', () => {
    const join = made('Try Horn', 'Artifact', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'becomes', what: { quantifier: 'target', types: ['artifact'] }, addTypes: ['creature'], power: 2, toughness: 2, duration: 'end_of_turn' }, { kind: 'join_attack', what: that, whom: 'chosen' }] }]);
    const s = rite(null, { ...join, seats: [{ battlefield: ['Lab Ox', 'Try Horn'] }] });
    s.attacks(['Lab Ox'], 1); s.activate('Try Horn', 0, 0, { at: 'Try Horn' }); s.all_();
    expect(s.snap.overlay.combat.attackers.map((a: Any) => s.name(a.iid)).sort()).toEqual(['Lab Ox', 'Try Horn']);
  });
  it('a rule about a stolen creature is about its new controller', () => {
    const s = cast(rite([steal, { kind: 'rule', rule: { kind: 'cant', what: that, action: 'untap' }, duration: 'until_controllers_next_untap' }], { seats: [{}, { battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect(s.snap.overlay.effects.filter((e: Any) => e.kind === 'rule').map((e: Any) => e.by)).toEqual([0]);
  });
  it('each player\'s own target is still that player\'s after a control change (608.2b)', () => {
    const s = rite([steal, { kind: 'for_each', of: 'each_opponent', effects: [destroy({ quantifier: 'target', types: ['creature'], controller: 'that_player' })] }], { seats: [{}, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }] });
    s.prio(0); s.choose(0, 'Lab Ox'); s.choose(0, 'Lab Ox', 'Lab Bear');
    cast(s);
    expect([names(s, 1, 'graveyard'), names(s, 2, 'graveyard')]).toEqual([['Lab Ox'], ['Lab Bear']]);
  });
  it('a token enters attacking: a planeswalker that is yours by now is not offered (508.4)', () => {
    const horn = made('Try Horn', 'Artifact', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'gain_control', what: { quantifier: 'target', types: ['planeswalker'] }, duration: 'permanent' }, { kind: 'create_token', who: 'you', amount: 1, token: { ...goblins().token, tapped: true, attacking: true } }] }]);
    const s = rite(null, { made: [...horn.made, card('Try Walker', 'Legendary Planeswalker — Try', { loyalty: '3' })], behaviours: horn.behaviours, seats: [{ battlefield: ['Lab Ox', 'Try Horn'] }, { battlefield: ['Try Walker'] }] });
    const w = s.one('Try Walker');
    s.t = { ...s.t, cards: { ...s.t.cards, [w]: { ...s.t.cards[w], counters: { loyalty: 3 } } } };
    s.attacks(['Lab Ox'], 1); s.activate('Try Horn', 0, 0, { at: 'Try Walker' }); s.all_();
    expect([s.t.cards[w].controller, s.asks.filter((a: Any) => /attacking/.test(a.text)).map((a: Any) => a.offers)]).toEqual([0, [expect.not.arrayContaining(['Try Walker'])]]);
  });
  it('explore: whoever controls them by now says the order', () => {
    const s = cast(rite([steal, { kind: 'keyword_action', name: 'explore', what: E('each', { controller: 'you' }) }], { seats: [{ battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }] }), 'Lab Ox');
    expect(s.asks.filter((a: Any) => a.kind === 'order_items').map((a: Any) => [a.seat, a.offers.length])).toEqual([[0, 2]]);
  });
  it('"keep creatures with total power 3 or less" adds up the power they have by now', () => {
    const s = rite([counters(E(), 1), { kind: 'sacrifice_rest', who: 'you', among: E('each'), keep: [{ quantifier: 'any_number', types: ['creature'], totalPower: { op: '<=', value: 3 } }] }], { seats: [{ battlefield: ['Lab Ox', 'Lab Bear'] }] });
    const powers: number[][] = [], act = s.act.bind(s);
    s.act = (...a: Any[]) => { const ok = act(...a); if (s.question?.total) powers.push((Object.values(s.question.total.of) as number[]).sort()); return ok; };
    cast(s);
    expect(powers[0]).toEqual([3, 4]);
  });
  it('a question says the number as it is by then', () => {
    const s = cast(rite([{ kind: 'lose_life', who: 'you', amount: 10 }, { kind: 'may', who: 'you', effects: [gain({ ref: 'life_total', of: 'you' })] }]));
    expect([s.asks[0]?.text, s.life(0)]).toEqual([expect.not.stringContaining('40'), 60]);
  });
});

/** The class stays closed: nothing in the resolver reads the board from before the resolution, or adds its events to a board that holds them. */
describe('one board for the whole resolution', () => {
  const lines = (file: string) => readFileSync(join(__dirname, '../../../rules', file), 'utf8').split('\n');
  const inside = (file: string) => { const all = lines(file); return file.endsWith('resolve.ts') ? all.slice(all.findIndex((l) => l.startsWith('export function resolveItem('))) : all; };
  const FILES = ['stack/resolve.ts', 'engine/keywordActions.ts'];
  it('a controller is read through controllerNow, a life total through lifeNow', () => {
    const bad = FILES.flatMap((f) => inside(f).filter((l) => /(table\.cards\[[^\]]+\]\??\.controller\b|table\.players\[[^\]]+\]\??\.life\b)/.test(l) && !/const (controllerNow|lifeNow) =/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 160)}`));
    expect(bad).toEqual([]);
  });
  it('totals over the events are of the events the board does not hold yet, or say why not', () => {
    // (Ids of tokens are counted over all of them; "did this resolution already …" may look at all of them too.)
    const bad = FILES.flatMap((f) => inside(f).filter((l) => /out\.(table|overlay)Events\.reduce\(/.test(l) && !/token_create/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 160)}`));
    expect(bad).toEqual([]);
  });
  it('the board from before is read only for ids and for what a library held', () => {
    expect(inside('stack/resolve.ts').filter((l) => /\btable0\b/.test(l) && !/nextIid|const table0 = |const cameTo = |const aimedUnder = |const fromLibrary = |let sim: |table0\.cards\[x\] \? null : made/.test(l))).toEqual([]);
  });
  it('every word of a filter is either judged or listed as not about one object, never both', () => {
    const src = lines('stack/resolve.ts').join('\n');
    const keys = (name: string) => [...(new RegExp(`const ${name}[^=]*= new Set[^(]*\\(\\[([\\s\\S]*?)\\]\\)`).exec(src)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
    const fits = keys('FITS_KEYS'), not = keys('NOT_PER_OBJECT');
    expect([fits.length > 20, not.length > 0]).toEqual([true, true]);
    expect(fits.filter((k) => not.includes(k))).toEqual([]);
  });
});
