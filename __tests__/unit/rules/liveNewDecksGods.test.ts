/**
 * The Gods deck's wordings at the live table: "as long as your devotion … is less than N, this
 * isn't a creature" (700.5), "can't attack or block unless you control three other creatures",
 * "unless target opponent pays 3 life", "unless they sacrifice a creature", "if you had another
 * creature enter under your control last turn", a creature put onto the battlefield tapped and
 * attacking and returned at end step, "third from the top", the cascade-like "exile until a
 * legendary card with lesser mana value", a modal double-faced card cast as its back face, and
 * the legendary sorcery rule (205.4e).
 *
 * Made-up cards; records are given directly, so each test pins what the engine does with them.
 */
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { BASE, LiveTable, among, THAT, THIS, cast, names, notes, rec, settle, setup, spell, toQuestion, until, type CardSpec } from './newDecksHelpers';

const notCreature = (colors: string[], n: number): Ability => ({ kind: 'static', effect: { kind: 'animate', what: THIS, removeTypes: ['creature'], layer: '4' }, condition: { kind: 'compare', left: { devotion: colors }, op: '<', right: n } });
const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Sungod: ['Legendary Enchantment Creature — God', '', ['5', '6'], 4, '{3}{W}'],
  Pilgrim: ['Creature — Human Cleric', '', ['1', '1'], 2, '{W}{W}'],
  Hybrid: ['Creature — Cat', '', ['2', '2'], 2, '{G/W}{W}'],
  Truegod: ['Legendary Creature — God', '', ['3', '6'], 4, '{3}{W}'],
  Passage: ['Legendary Enchantment Creature — God', '', ['5', '4'], 3, '{1}{W}{B}'],
  Slaughter: ['Legendary Enchantment Creature — God', '', ['7', '5'], 4, '{2}{B}{R}'],
  Polis: ['Legendary Enchantment Creature — God', '', ['6', '5'], 4, '{2}{W}{U}'],
  Boar: ['Legendary Creature — Boar God', '', ['6', '6'], 5, '{3}{R}{R}'],
  Unifier: ['Legendary Creature — Human Wizard', '', ['5', '5'], 5, '{W}{U}{B}{R}{G}'],
  Relic: ['Legendary Artifact', '', undefined, 2, '{2}'],
  Titan: ['Legendary Creature — Giant', '', ['7', '7'], 7, '{5}{G}{G}'],
  Captain: ['Legendary Creature — Human Soldier', '', ['2', '2'], 3, '{2}{W}'],
  Banner: ['Legendary Artifact', '', undefined, 1, '{1}'],
  Rebirth: ['Legendary Sorcery', 'Draw a card.'],
  Bridgegod: ['Legendary Creature — God', '', ['1', '4'], 3, '{1}{G}{G}'],
  Destiny: ['Legendary Enchantment Creature — God', '', ['4', '5'], 3, '{1}{R}{G}'],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
  Murder: ['Instant', 'Destroy target creature.'],
};
const RECORDS: Record<string, CardBehaviour> = {
  Sungod: rec('Sungod', [{ kind: 'keyword', name: 'indestructible' }, notCreature(['white'], 5)]),
  // Needs three other creatures under its controller to attack or block.
  Truegod: rec('Truegod', [
    { kind: 'static', effect: { kind: 'cant', what: THIS, action: 'attack' }, condition: { kind: 'not', of: { kind: 'controls', who: 'you', what: { quantifier: 'another', types: ['creature'] }, atLeast: 3 } } },
    { kind: 'static', effect: { kind: 'cant', what: THIS, action: 'block' }, condition: { kind: 'not', of: { kind: 'controls', who: 'you', what: { quantifier: 'another', types: ['creature'] }, atLeast: 3 } } },
  ]),
  // When another creature its controller owns dies, it returns to hand unless a targeted opponent pays 3 life.
  Passage: rec('Passage', [notCreature(['white', 'black'], 7), { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], owner: 'you' } }, effects: [
    { kind: 'unless_pays', who: 'target_opponent', costs: [{ kind: 'pay_life', amount: 3 }], effects: [{ kind: 'return_from_graveyard', what: THAT, to: 'hand' }] },
  ] }]),
  // Each opponent's upkeep: 2 damage to them unless they sacrifice a creature.
  Slaughter: rec('Slaughter', [notCreature(['black', 'red'], 7), { kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'opponent' }, effects: [
    { kind: 'unless_pays', who: 'that_player', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'damage', to: 'that_player', amount: 2 }] },
  ] }]),
  // Each upkeep: a card, if another creature entered under its controller's control during the turn before.
  Polis: rec('Polis', [notCreature(['white', 'blue'], 7), { kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'each' },
    condition: { kind: 'last_turn', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]),
  // On attack, may put a creature card from hand onto the battlefield tapped and attacking (back to hand at the next end step); when it dies or is exiled, may go third from the top of its owner's library.
  Boar: rec('Boar', [
    { kind: 'triggered', event: { on: 'attacks', what: THIS }, effects: [
      { kind: 'move', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield', tapped: true, attacking: 'chosen', optional: true },
      { kind: 'if', condition: { kind: 'did' }, then: [{ kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'bounce', what: THAT, to: 'hand' }] }] },
    ] },
    { kind: 'triggered', event: { on: 'leaves', what: THIS, to: ['graveyard', 'exile'] }, optional: true, effects: [{ kind: 'move', what: THAT, to: 'library_top', nthFromTop: 3 }] },
  ]),
  // Legendary creatures get a bonus equal to their number; casting a legendary spell from hand digs for a cheaper legendary card to cast for free.
  Unifier: rec('Unifier', [
    { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' }, power: { countOf: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' } }, toughness: { countOf: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' } }, layer: '7c' } },
    { kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell', supertypes: ['legendary'], castFrom: ['hand'] }, who: 'you' }, effects: [
      { kind: 'keyword_action', name: 'exile_until_cast', amount: { stat: 'mana_value', of: { quantifier: 'that', noun: 'spell' } }, what: { quantifier: 'a', noun: 'card', supertypes: ['legendary'] } },
    ] },
  ]),
  // Grows with the colours among its controller's other legendary permanents; fetches a legendary permanent card that costs less than its power.
  Captain: rec('Captain', [
    { kind: 'static', effect: { kind: 'pump_all', what: THIS, power: { ref: 'colors_among', of: { quantifier: 'each', noun: 'permanent', supertypes: ['legendary'], controller: 'you', notThis: true } }, toughness: { ref: 'colors_among', of: { quantifier: 'each', noun: 'permanent', supertypes: ['legendary'], controller: 'you', notThis: true } }, layer: '7c' } },
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{W}{U}{B}{R}{G}' }], isManaAbility: false, effects: [
      { kind: 'search_library', who: 'you', what: { quantifier: 'a', count: 1, noun: 'card', zone: 'library', controller: 'you', supertypes: ['legendary'], notTypes: ['instant', 'sorcery'], stat: { stat: 'mana_value', op: '<', value: { stat: 'power', of: THIS } } }, to: 'battlefield', shuffle: true },
    ] },
  ]),
  // A modal double-faced card: a creature on the front, an enchantment with its own mana cost on the back.
  Bridgegod: rec('Bridgegod', [{ kind: 'keyword', name: 'vigilance' }], [{ name: 'Bridge', manaCost: '{W}{U}{B}{R}{G}', abilities: [
    { kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', anyTypes: ['creature', 'planeswalker'] }, to: 'battlefield', rest: 'bottom_random' }] },
  ] }]),
  // First main phase: exile a targeted graveyard card; a land gives mana, anything else drains each opponent for 2.
  Destiny: rec('Destiny', [notCreature(['red', 'green'], 7), { kind: 'triggered', event: { on: 'step', step: 'main1', whose: 'your' }, effects: [
    { kind: 'exile', what: { quantifier: 'target', zone: 'graveyard', noun: 'card' } },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'card', types: ['land'] } }, then: [{ kind: 'add_mana', produces: ['{R}', '{G}'], choice: 'one_of' }], else: [{ kind: 'gain_life', who: 'you', amount: 2 }, { kind: 'damage', to: 'each_opponent', amount: 2 }] },
  ] }]),
};
const table = (seats: string[][]) => new LiveTable(CARDS, seats, RECORDS);
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid);
const main1 = (g: LiveTable) => until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1' && !x.snap.stack.items.length && !x.snap.pending);
/** Give a card of the table a back face (the test table builds single-faced cards). */
function withFaces(g: LiveTable, id: string, back: { name: string; typeLine: string }) {
  const d = g.t.defs[id];
  const faces = [{ name: d.name, typeLine: d.typeLine, oracleText: '', imageNormal: null, imageSmall: null }, { name: back.name, typeLine: back.typeLine, oracleText: '', imageNormal: null, imageSmall: null }];
  g.t = { ...g.t, defs: { ...g.t.defs, [id]: { ...d, faces } } };
  g.start = { ...g.start, defs: { ...g.start.defs, [id]: { ...d, faces } } };
  return g;
}

describe('"as long as your devotion to white is less than five, this isn\'t a creature" (700.5)', () => {
  it('counts the mana symbols of that colour in the costs of your permanents, a hybrid symbol once', () => {
    const g = table([['Sungod', 'Pilgrim', 'Hybrid', 'Bear'], ['Pilgrim']]).put(0, 'Sungod', 'Bear').put(1, 'Pilgrim');
    const [god] = g.field('Sungod');
    g.act({ kind: 'start' });
    // {3}{W}: devotion 1 (an opponent's permanents don't count): an indestructible enchantment, not a creature.
    expect(chars(g, god)?.typeLine).toBe('Legendary Enchantment — God');
    g.put(0, 'Pilgrim');
    expect(chars(g, god)?.typeLine).toBe('Legendary Enchantment — God'); // 3
    g.put(0, 'Hybrid'); // {G/W}{W}: two more
    expect(chars(g, god)?.typeLine).toBe('Legendary Enchantment Creature — God');
    expect(chars(g, god)?.power).toBe(5);
    // Not a creature: it isn't offered as an attacker.
    setup(g, { type: 'move', seat: 0, iids: g.field('Hybrid'), to: 'graveyard' });
    toQuestion(g);
    expect(among(g)).not.toContain(god);
  });
});

describe('"can\'t attack or block unless you control at least three other creatures"', () => {
  it('with two others it is not offered as an attacker; with three it is', () => {
    const g = table([['Truegod', 'Bear', 'Elf', 'Wolf'], ['Ogre']]).put(0, 'Truegod', 'Bear', 'Elf').put(1, 'Ogre');
    const [god] = g.field('Truegod');
    g.act({ kind: 'start' });
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect(among(g)).not.toContain(god);

    const h = table([['Truegod', 'Bear', 'Elf', 'Wolf'], ['Ogre']]).put(0, 'Truegod', 'Bear', 'Elf', 'Wolf').put(1, 'Ogre');
    h.act({ kind: 'start' });
    toQuestion(h);
    expect(among(h)).toContain(h.field('Truegod')[0]);
  });
});

describe('"return it to your hand unless target opponent pays 3 life"', () => {
  const play = (pays: boolean) => {
    const g = table([['Passage', 'Bear', 'Murder'], ['Ogre']]).put(0, 'Passage', 'Bear').put(1, 'Ogre');
    const [bear] = g.field('Bear');
    main1(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), targets: { t0: [{ iid: bear }] }, pay: { self: true } });
    settle(g, (q) => (q.kind === 'pay' ? pays : q.kind === 'choose_objects' ? ['p1'] : true));
    return g;
  };
  it('the opponent pays: they lose 3 life and the creature stays in the graveyard', () => {
    const g = play(true);
    expect(g.t.players[1].life).toBe(37);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Murder']);
  });
  it('the opponent doesn\'t pay: the creature returns to its owner\'s hand', () => {
    const g = play(false);
    expect(g.t.players[1].life).toBe(40);
    expect(names(g, 'hand')).toContain('Bear');
  });
});

describe('"deals 2 damage to that player unless they sacrifice a creature of their choice"', () => {
  it('each opponent decides at their upkeep: sacrifice a creature, or take 2', () => {
    const g = table([['Slaughter'], ['Ogre', 'Elf'], ['Bear']]).put(0, 'Slaughter').put(1, 'Ogre', 'Elf').put(2, 'Bear');
    const [elf] = g.field('Elf', 1);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    // Ana sacrifices her Elf (her choice of creature).
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', (q) => (q.kind === 'pay' ? true : q.kind === 'choose_objects' && q.seat === 1 ? [elf] : []));
    expect(names(g, 'graveyard', 1)).toEqual(['Elf']);
    expect(g.t.players[1].life).toBe(40);
    // Cara keeps her Bear and takes 2.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 2 && x.t.step === 'main1', (q) => (q.kind === 'pay' ? false : []));
    expect(g.t.players[2].life).toBe(38);
    expect(names(g, 'battlefield', 2)).toEqual(['Bear']);
  });
});

describe('a cost that can\'t be paid isn\'t offered (118.3)', () => {
  it('a player with no creature just takes the damage; a player at 2 life can\'t pay 3', () => {
    const g = table([['Slaughter'], ['Forest']]).put(0, 'Slaughter');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    const asked: string[] = [];
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', (q) => { asked.push(q.kind); return []; });
    expect(asked).not.toContain('pay');
    expect(g.t.players[1].life).toBe(38);

    const h = table([['Passage', 'Bear', 'Murder'], ['Ogre']]).put(0, 'Passage', 'Bear').put(1, 'Ogre');
    setup(h, { type: 'life', seat: 1, delta: -38 });
    until(h.act({ kind: 'start' }), (x) => x.t.step === 'main1' && !x.snap.stack.items.length && !x.snap.pending);
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Murder'), targets: { t0: [{ iid: h.field('Bear')[0] }] }, pay: { self: true } });
    const kinds: string[] = [];
    settle(h, (q) => { kinds.push(q.kind); return q.kind === 'choose_objects' ? ['p1'] : true; });
    expect(kinds).not.toContain('pay');
    expect(names(h, 'hand')).toContain('Bear');
    expect(h.t.players[1].life).toBe(2);
  });
});

describe('"if you had another creature enter the battlefield under your control last turn" (the turn before this one)', () => {
  it('a creature that entered on your turn draws you a card at the next upkeep, and not at the one after', () => {
    const g = table([['Polis', 'Bear'], ['Ogre']]).put(0, 'Polis');
    main1(g);
    const hand = () => g.t.players[0].zones.hand.length;
    cast(g, 'Bear');
    settle(g);
    const before = hand();
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    // Ana's upkeep: the Bear entered last turn → draw.
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', () => []);
    expect(hand()).toBe(before + 1);
    // Gabo's next upkeep: nothing of his entered during Ana's turn → no draw beyond the draw step.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 0 && x.t.step === 'main1', () => []);
    expect(hand()).toBe(before + 2); // the upkeep draw before, plus this turn's draw step
    expect(notes(g)).not.toMatch(/is it true|check it/);
  });
});

describe('a creature put onto the battlefield tapped and attacking, returned at the next end step (508.4)', () => {
  it('it deals combat damage without having been declared, and goes back to its owner\'s hand at end of turn', () => {
    const g = table([['Boar', 'Ogre'], ['Forest']]).put(0, 'Boar');
    const [boar] = g.field('Boar');
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [boar] });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_objects' ? (q.among as string[]).slice(0, 1) : true));
    // Boar 6 + Ogre 4.
    expect(g.t.players[1].life).toBe(30);
    expect(names(g, 'battlefield').sort()).toEqual(['Boar', 'Ogre']);
    expect(g.t.cards[g.field('Ogre')[0]].tapped).toBe(true);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1, () => []);
    expect(names(g, 'hand')).toContain('Ogre');
    expect(names(g, 'battlefield')).toEqual(['Boar']);
  });

  it('declining to put a creature leaves nothing to return (the attacker itself stays)', () => {
    const g = table([['Boar', 'Ogre'], ['Forest']]).put(0, 'Boar');
    const [boar] = g.field('Boar');
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [boar] });
    until(g, (x) => x.t.step === 'main2', () => []);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1, () => []);
    expect(names(g, 'battlefield')).toEqual(['Boar']);
    expect(names(g, 'hand')).toEqual(['Ogre']);
  });

  it('"when this dies … you may put it into its owner\'s library third from the top"', () => {
    const g = table([['Boar', 'Murder'], ['Forest']]).put(0, 'Boar');
    const [boar] = g.field('Boar');
    main1(g);
    const lib = [...g.t.players[0].zones.library];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), targets: { t0: [{ iid: boar }] }, pay: { self: true } });
    settle(g);
    const now = g.t.players[0].zones.library;
    expect(now.slice(0, 2)).toEqual(lib.slice(0, 2));
    expect(g.t.defs[g.t.cards[now[2]].defId].name).toBe('Boar');
    expect(now.length).toBe(lib.length + 1);
  });
});

describe('"exile cards from the top of your library until you exile a legendary nonland card with lesser mana value; you may cast it free"', () => {
  it('skips lands, nonlegendary cards and legendary cards that cost as much or more; the rest go to the bottom', () => {
    const g = table([['Unifier', 'Titan', 'Bear', 'Relic', 'Boar', 'Captain'], ['Forest']]).put(0, 'Unifier');
    // Library top: Bear (not legendary), a Forest, Titan?? no — Boar (legendary, mana value 5 < 7), Relic.
    const top = ['Bear', 'Boar', 'Relic'].map((n) => g.hand(n));
    setup(g, { type: 'move', seat: 0, iids: top, to: 'library', where: 'top' });
    main1(g);
    cast(g, 'Titan');
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among : true));
    // The Boar was cast for free and is on the battlefield with the Titan; the Bear went to the bottom; the Relic is still on top.
    expect(names(g, 'battlefield').sort()).toEqual(['Boar', 'Titan', 'Unifier']);
    expect(names(g, 'library')[0]).toBe('Relic');
    expect(names(g, 'library').slice(-1)).toEqual(['Bear']);
    // Three legendary creatures: each gets +3/+3 (the Unifier is 5/5 printed).
    expect(chars(g, g.field('Unifier')[0])?.power).toBe(8);
  });
});

describe('"+1/+1 for each color among other legendary permanents you control" and a search limited by its power', () => {
  it('counts colours, not permanents, and offers only legendary permanent cards that cost less than its power', () => {
    const g = table([['Captain', 'Hero', 'Boar', 'Banner', 'Titan', 'Relic'], ['Forest']]).put(0, 'Captain', 'Hero', 'Boar');
    // The table's made-up cards have no colours: give two of them one.
    const color = (id: string, c: string[]) => { g.t = { ...g.t, defs: { ...g.t.defs, [id]: { ...g.t.defs[id], colors: c } } }; };
    color('Hero', ['W']); color('Boar', ['R']);
    const [captain] = g.field('Captain');
    setup(g, { type: 'move', seat: 0, iids: ['Banner', 'Titan', 'Relic'].map((n) => g.hand(n)), to: 'library', where: 'top' });
    main1(g);
    expect(chars(g, captain)?.power).toBe(4);
    g.act({ kind: 'activate', seat: 0, iid: captain, index: 1, pay: { self: true } });
    let offered: string[] = [];
    settle(g, (q) => { if (q.kind === 'search') { offered = (q.among as string[]).map((i) => g.t.defs[g.t.cards[i].defId].name); return (q.among as string[]).slice(0, 1); } return true; });
    // Power 4: mana value 3 or less. Banner (1) and Relic (2) fit; the Titan (7) and Forests don't.
    expect(offered.sort()).toEqual(['Banner', 'Relic']);
  });
});

describe('a modal double-faced card cast as its back face (712.12)', () => {
  it('asks which face; the back face is cast for its own cost and enters with that face up', () => {
    const g = withFaces(table([['Bridgegod', 'Ogre'], ['Forest']]), 'Bridgegod', { name: 'Bridge', typeLine: 'Legendary Enchantment' });
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ogre')], to: 'library', where: 'top' });
    main1(g);
    const iid = g.hand('Bridgegod');
    g.act({ kind: 'cast', seat: 0, iid, pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['Bridgegod {1}{G}{G}', 'Bridge {W}{U}{B}{R}{G}'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(g.stackNames()).toEqual(['Bridge']);
    settle(g);
    expect(g.t.cards[iid].faceIndex).toBe(1);
    expect(chars(g, iid)?.typeLine).toBe('Legendary Enchantment');
    // Its upkeep ability is the back face's: next turn it finds the Ogre.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1, () => []);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 0 && x.t.step === 'main1', () => []);
    expect(names(g, 'battlefield')).toContain('Ogre');
  });

  it('the front face is cast as usual', () => {
    const g = withFaces(table([['Bridgegod'], ['Forest']]), 'Bridgegod', { name: 'Bridge', typeLine: 'Legendary Enchantment' });
    main1(g);
    const iid = g.hand('Bridgegod');
    g.act({ kind: 'cast', seat: 0, iid, pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    settle(g);
    expect(g.t.cards[iid].faceIndex).toBe(0);
    expect(chars(g, iid)?.typeLine).toBe('Legendary Creature — God');
  });
});

describe('a legendary sorcery (205.4e)', () => {
  it('can be cast only while you control a legendary creature or planeswalker', () => {
    const g = table([['Rebirth', 'Hero', 'Relic'], ['Forest']]).put(0, 'Relic');
    main1(g);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Rebirth'), pay: { self: true } })).toMatch(/205\.4e/);
    g.put(0, 'Hero');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Rebirth'), pay: { self: true } })).toBeNull();
  });
});

describe('"exile target card from a graveyard; if it was a land card, add mana; otherwise gain 2 and deal 2 to each opponent"', () => {
  it('a land card gives mana; a creature card drains', () => {
    const g = table([['Destiny', 'Bear'], ['Ogre']]).put(0, 'Destiny');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'graveyard' }, { type: 'move', seat: 1, iids: [g.t.players[1].zones.library[0]], to: 'graveyard' });
    const bear = g.t.players[0].zones.graveyard[0], forest = g.t.players[1].zones.graveyard[0];
    g.act({ kind: 'start' });
    until(g, (x) => !!x.snap.pending, () => []);
    expect(among(g)).toEqual(expect.arrayContaining([bear, forest]));
    g.act({ kind: 'answer', seat: 0, answer: [forest] });
    settle(g, (q) => (q.kind === 'choose_option' ? 0 : true));
    expect(names(g, 'exile', 1)).toEqual(['Forest']);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((a, b) => a + (b ?? 0), 0)).toBe(1);
    expect(g.t.players[1].life).toBe(40);

    const h = table([['Destiny', 'Bear'], ['Ogre']]).put(0, 'Destiny');
    setup(h, { type: 'move', seat: 0, iids: [h.hand('Bear')], to: 'graveyard' });
    // One card in all graveyards: it is the only target.
    until(h.act({ kind: 'start' }), (x) => x.t.players[1].life < 40, (q) => (q.kind === 'choose_objects' ? (q.among as string[]).slice(0, 1) : true));
    expect(h.t.players[0].life).toBe(42);
    expect(h.t.players[1].life).toBe(38);
  });
});
void spell;
