/**
 * More of the Gods deck at the live table: a death trigger that returns a legendary card with
 * lesser mana value, "target opponent may have you draw; if they don't …", looking at six and
 * casting the exiled card for free this turn, a floor on noncombat damage, "a creature card
 * and/or a land card" from a reveal, a cost of exiled cards with a total mana value, an emblem
 * that sets base power and toughness, "target player adds mana", exiling from a revealed hand
 * until the source leaves and becoming a copy of an exiled card, a planeswalker back face with
 * its loyalty, an effect "until your next turn", "creature spells you cast have convoke", a land
 * that loses its abilities while it has a counter.
 *
 * Made-up cards; records are given directly, so each test pins what the engine does with them.
 */
import { charsFor } from '@/rules/engine/characteristics';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { BASE, LiveTable, among, THAT, THIS, cast, names, notes, rec, settle, setup, spell, toQuestion, until, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Allfather: ['Legendary Creature — God Warrior', '', ['6', '6'], 6, '{3}{R}{G}{W}'],
  Relic: ['Legendary Artifact', '', undefined, 2, '{2}'],
  Titan: ['Legendary Creature — Giant', '', ['7', '7'], 7, '{5}{G}{G}'],
  Darklord: ['Legendary Creature — God', '', ['5', '2'], 4, '{1}{W}{U}{B}'],
  Wall: ['Creature — Wall', '', ['0', '6'], 3, '{2}{W}'],
  Duo: ['Legendary Creature — Human God', '', ['5', '4'], 5, '{2}{R}{R}{W}'],
  Might: ['Legendary Creature — God', '', ['4', '4'], 4, '{2}{R}{R}'],
  Ping: ['Instant', '', undefined, 1, '{R}'],
  Growth: ['Legendary Creature — God', '', ['6', '5'], 5, '{3}{G}{G}'],
  Triad: ['Legendary Creature — God Artificer', '', ['7', '7'], 10, '{10}'],
  Colossus: ['Legendary Artifact Creature — Golem', '', ['11', '11'], 11, '{11}'],
  Wartriad: ['Legendary Artifact Creature — God', '', ['5', '5'], 3, '{3}'],
  Liar: ['Legendary Creature — God', '', ['2', '1'], 2, '{1}{B}'],
  Crystal: ['Legendary Creature — God', '', ['4', '4'], 3, '{1}{W}{W}'],
  Keeneye: ['Legendary Enchantment Creature — God', '', ['5', '6'], 4, '{3}{G}'],
  Dawn: ['Legendary Creature — Elemental God', '', ['5', '5'], 5, '{3}{W}{W}'],
  Affliction: ['Legendary Enchantment Creature — God', '', ['5', '5'], 3, '{1}{B}{G}'],
  Ascendancy: ['Enchantment', ''],
  Walker: ['Legendary Planeswalker — Test', ''],
  Oblivion: ['Legendary Creature — God', '', ['4', '4'], 5, '{5}'],
  Wastes: ['Basic Land', '{T}: Add {C}.'],
  Murder: ['Instant', 'Destroy target creature.'],
  Ancient: ['Legendary Creature — Spirit God', '', ['8', '8'], 2, '{U}{B}'],
  Shifter: ['Legendary Creature — Elder Wizard', '', ['3', '3'], 3, '{1}{W}{W}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  // Indestructible with four historic cards in the graveyard; when a legendary creature of its controller dies, a cheaper legendary creature card returns tapped.
  Allfather: rec('Allfather', [
    { kind: 'static', effect: { kind: 'grant_all', what: THIS, keywords: ['indestructible'], layer: '6' }, condition: { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', is: ['historic'], zone: 'graveyard', controller: 'you' } }, op: '>=', right: 4 } },
    { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this_or_another', controller: 'you', supertypes: ['legendary'], types: ['creature'] } }, effects: [
      { kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', types: ['creature'], supertypes: ['legendary'], zone: 'graveyard', controller: 'you', stat: { stat: 'mana_value', op: '<', value: { stat: 'mana_value', of: THAT } } }, to: 'battlefield', tapped: true },
    ] },
  ]),
  // Indestructible at half the starting life or less; when another nontoken creature dies, an opponent may let its controller draw, else a creature card with no more toughness may come from hand.
  Darklord: rec('Darklord', [
    { kind: 'static', effect: { kind: 'grant_all', what: THIS, keywords: ['indestructible'], layer: '6' }, condition: { kind: 'compare', left: { ref: 'life_total' }, op: '<=', right: { multiply: { ref: 'starting_life_total' }, by: 0.5, round: 'down' } } },
    { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', controller: 'you', is: ['nontoken'], types: ['creature'] } }, effects: [
      { kind: 'may', who: 'target_opponent', effects: [{ kind: 'draw', who: 'you', amount: 1 }], ifNot: [
        { kind: 'may', who: 'you', effects: [{ kind: 'move', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'hand', controller: 'you', stat: { stat: 'toughness', op: '<=', value: { stat: 'toughness', of: THAT } } }, from: 'hand', to: 'battlefield' }] },
      ] },
    ] },
  ]),
  // Vigilance and haste with one card or none in hand; on attack, look at six, exile a legendary creature card and cast it free this turn.
  Duo: rec('Duo', [
    { kind: 'static', effect: { kind: 'grant_all', what: THIS, keywords: ['vigilance', 'haste'], layer: '6' }, condition: { kind: 'compare', left: { ref: 'cards_in_hand' }, op: '<=', right: 1 } },
    { kind: 'triggered', event: { on: 'attacks', what: THIS }, effects: [
      { kind: 'dig', who: 'you', amount: 6, take: { upTo: 1, optional: true, what: { quantifier: 'a', noun: 'card', types: ['creature'], supertypes: ['legendary'] }, to: 'exile' }, rest: 'bottom_random' },
      { kind: 'may_play', who: 'you', what: { quantifier: 'one_of_those', zone: 'exile' }, mode: 'cast', until: 'end_of_turn', free: true },
    ] },
  ]),
  // Small noncombat damage from its controller's red sources to an opponent is raised to its power.
  Might: rec('Might', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'damage', source: { quantifier: 'a', colors: ['red'], controller: 'you' }, noncombatOnly: true, to: 'each_opponent', atLeast: { stat: 'power', of: THIS } } }]),
  Ping: spell('Ping', [{ kind: 'damage', to: 'any_target', amount: 1 }]),
  // After it connects, reveal as many cards as the damage: one creature card and/or one land card may enter.
  Growth: rec('Growth', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [
    { kind: 'dig', who: 'you', amount: { ref: 'that_much' }, reveal: true, take: { upTo: 2, optional: true, oneOfEach: true, what: { quantifier: 'a', noun: 'card', anyTypes: ['creature', 'land'] }, to: 'battlefield' }, rest: 'bottom_random' },
  ] }]),
  // Cost: exile historic cards worth 30 mana value from the graveyard. Effect: an emblem making its controller's creatures 9/9.
  Triad: rec('Triad', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'exile', what: { quantifier: 'any_number', noun: 'card', is: ['historic'], zone: 'graveyard', controller: 'you', totalManaValue: { op: '>=', value: 30 } } }], effects: [
    { kind: 'emblem', who: 'you', abilities: [{ kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 9, toughness: 9, layer: '7b' } }] },
  ] }]),
  // Not a creature with fewer than eight cards in the graveyard; taps and mills to give a targeted player one mana.
  Wartriad: rec('Wartriad', [
    { kind: 'static', effect: { kind: 'animate', what: THIS, removeTypes: ['creature'], layer: '4' }, condition: { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'you' } }, op: '<', right: 8 } },
    { kind: 'activated', isManaAbility: false, timing: 'instant', costs: [{ kind: 'tap' }, { kind: 'mill', amount: 1 }], effects: [{ kind: 'add_mana', who: 'target_player', produces: [], amount: 1, choice: 'any_color' }] },
  ]),
  // Front: exiles a creature card from each opponent's revealed hand until it leaves, and can become a copy of one of them. Back: a planeswalker (loyalty 5) whose abilities exile cards its controller may then play.
  Liar: rec('Liar', [
    { kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [{ kind: 'for_each', of: 'each_opponent', effects: [
      { kind: 'reveal', who: 'that_player', what: 'hand' },
      { kind: 'exile', what: { quantifier: 'chosen', noun: 'card', types: ['creature'], zone: 'hand', controller: 'that_player' }, until: 'source_leaves' },
    ] }] },
    { kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{X}' }], effects: [{ kind: 'becomes', what: THIS, copyOf: { quantifier: 'chosen', noun: 'card', types: ['creature'], zone: 'exile', exiledWith: 'this', stat: { stat: 'mana_value', op: '==', value: 'X' } }, duration: 'permanent' }] },
  ], [{ name: 'Impostor', manaCost: '{5}{B}{R}', loyalty: 5, abilities: [
    { kind: 'activated', isManaAbility: false, timing: 'sorcery', costs: [{ kind: 'loyalty', amount: 2 }], effects: [{ kind: 'for_each', of: 'each_player', effects: [{ kind: 'impulse', who: 'you', from: 'that_player', amount: 1, mode: 'play', until: 'rest_of_game', anyManaType: true }] }] },
    { kind: 'activated', isManaAbility: false, timing: 'sorcery', costs: [{ kind: 'loyalty', amount: -3 }], effects: [
      { kind: 'exile', what: { quantifier: 'target', anyTypes: ['artifact', 'creature'] } },
      { kind: 'may_play', who: 'you', what: { quantifier: 'that', zone: 'exile' }, mode: 'play', until: 'rest_of_game', anyManaType: true },
    ] },
  ] }]),
  // Combat on its controller's turn: a counter on another creature, indestructible until their next turn, a card if it is legendary.
  Crystal: rec('Crystal', [{ kind: 'triggered', event: { on: 'step', step: 'combat', whose: 'your' }, effects: [
    { kind: 'add_counters', what: { quantifier: 'another_target', controller: 'you', types: ['creature'] }, counter: '+1/+1', amount: 1 },
    { kind: 'grant', what: THAT, keywords: ['indestructible'], duration: 'until_your_next_turn' },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', supertypes: ['legendary'] } }, then: [{ kind: 'draw', who: 'you', amount: 1 }] },
  ] }]),
  // Reveals the top card: a creature card is drawn; anything else may go to the graveyard.
  Keeneye: rec('Keeneye', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{2}{G}' }], effects: [
    { kind: 'reveal', who: 'you', what: 'top_of_library' },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'card', types: ['creature'] } }, then: [{ kind: 'move', what: THAT, from: 'library', to: 'hand' }], else: [{ kind: 'may', who: 'you', effects: [{ kind: 'move', what: THAT, from: 'library', to: 'graveyard' }] }] },
  ] }]),
  // Gives its controller's creature spells convoke.
  Dawn: rec('Dawn', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', types: ['creature'], controller: 'you' }, keywords: ['convoke'], layer: '6' } }]),
  // Exiles a creature card from a graveyard; that card's owner gets a token.
  Affliction: rec('Affliction', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{B}{G}' }], effects: [
    { kind: 'exile', what: { quantifier: 'target', zone: 'graveyard', noun: 'card', types: ['creature'] } },
    { kind: 'create_token', who: 'its_owner', amount: 1, token: { name: 'Snake', power: '1', toughness: '1', colors: ['black', 'green'], types: ['enchantment', 'creature', 'Snake'], keywords: ['deathtouch'] } },
  ] }]),
  // End step: a +1/+1 counter on each creature and a loyalty counter on each planeswalker of its controller.
  Ascendancy: rec('Ascendancy', [{ kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' }, effects: [
    { kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 },
    { kind: 'add_counters', what: { quantifier: 'each', types: ['planeswalker'], controller: 'you' }, counter: 'loyalty', amount: 1 },
  ] }]),
  // Can't attack with fewer than eight permanent cards in the graveyard; loots, and the discard makes a targeted player mill that card's mana value.
  Ancient: rec('Ancient', [
    { kind: 'static', effect: { kind: 'cant', what: THIS, action: 'attack' }, condition: { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', notTypes: ['instant', 'sorcery'], zone: 'graveyard', controller: 'you' } }, op: '<', right: 8 } },
    { kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{2}{U}{B}' }], effects: [
      { kind: 'draw', who: 'you', amount: 1 }, { kind: 'discard', who: 'you', amount: 1 },
      { kind: 'reflexive', effects: [{ kind: 'mill', who: 'target_player', amount: { stat: 'mana_value', of: THAT } }] },
    ] },
  ]),
  // A transforming double-faced card whose back face is a 4/4 (written as a base power and toughness: the table has no size for back faces).
  Shifter: rec('Shifter', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }], effects: [{ kind: 'transform', what: THIS }] }],
    [{ name: 'Shifted', abilities: [{ kind: 'keyword', name: 'indestructible' }, { kind: 'static', effect: { kind: 'set_pt', what: THIS, power: 4, toughness: 4, layer: '7b' } }] }]),
  // On attack: a blight counter on a land, which has no land types or abilities and taps for colourless while it keeps the counter; its controller's lands tapped for colourless give one more.
  Oblivion: rec('Oblivion', [
    { kind: 'triggered', event: { on: 'attacks', what: THIS }, effects: [
      { kind: 'add_counters', what: { quantifier: 'target', types: ['land'] }, counter: 'blight', amount: 1 },
      { kind: 'becomes', what: { quantifier: 'that', types: ['land'] }, loseAbilities: true, addSubtypes: [], duration: 'permanent', whileCounter: 'blight' },
      { kind: 'grant', what: { quantifier: 'that', types: ['land'] }, keywords: [], abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }], duration: 'permanent', whileCounter: 'blight' },
    ] },
    { kind: 'triggered', event: { on: 'tapped_for_mana', what: { quantifier: 'a', types: ['land'], controller: 'you' }, forMana: '{C}' }, effects: [{ kind: 'add_mana', produces: ['{C}'] }] },
  ]),
};
const table = (seats: string[][]) => new LiveTable(CARDS, seats, RECORDS);
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid);
const main1 = (g: LiveTable) => until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1' && !x.snap.stack.items.length && !x.snap.pending);
const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const yard = (g: LiveTable, seat: number, ...cards: string[]) => setup(g, { type: 'move', seat, iids: cards.map((n) => g.hand(n, seat)), to: 'graveyard' });
function withFaces(g: LiveTable, id: string, back: { name: string; typeLine: string }) {
  const d = g.t.defs[id];
  const faces = [{ name: d.name, typeLine: d.typeLine, oracleText: '', imageNormal: null, imageSmall: null }, { name: back.name, typeLine: back.typeLine, oracleText: '', imageNormal: null, imageSmall: null }];
  g.t = { ...g.t, defs: { ...g.t.defs, [id]: { ...d, faces } } };
  g.start = { ...g.start, defs: { ...g.start.defs, [id]: { ...d, faces } } };
  return g;
}

describe('"return target legendary creature card with lesser mana value from your graveyard to the battlefield tapped"', () => {
  it('only cheaper legendary creature cards can be targeted; it returns tapped; four historic cards in the graveyard make it indestructible', () => {
    const g = table([['Allfather', 'Hero', 'Titan', 'Relic', 'Bear', 'Murder'], ['Forest']]).put(0, 'Allfather');
    yard(g, 0, 'Hero', 'Titan', 'Relic', 'Bear');
    const [havi] = g.field('Allfather');
    main1(g);
    expect(chars(g, havi)?.keywords).not.toContain('indestructible'); // Hero, Titan, Relic: three historic cards
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), targets: { t0: [{ iid: havi }] }, pay: { self: true } });
    let offered: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects') { offered = (q.among as string[]).map((i) => g.t.defs[g.t.cards[i].defId].name); return (q.among as string[]).slice(0, 1); } return true; });
    // It died (mana value 6): the Hero (3) is the only legendary creature card that costs less (the Titan is 7, itself 6).
    expect(offered).toEqual([]); // one legal target: chosen without a question
    expect(names(g, 'battlefield')).toEqual(['Hero']);
    expect(g.t.cards[g.field('Hero')[0]].tapped).toBe(true);
  });

  it('with four historic cards in the graveyard it is indestructible', () => {
    const g = table([['Allfather', 'Hero', 'Titan', 'Relic', 'Wartriad', 'Murder'], ['Forest']]).put(0, 'Allfather');
    yard(g, 0, 'Hero', 'Titan', 'Relic', 'Wartriad');
    main1(g);
    expect(chars(g, g.field('Allfather')[0])?.keywords).toContain('indestructible');
  });
});

describe('"target opponent may have you draw a card; if they don\'t, you may put a creature card with equal or lesser toughness from your hand onto the battlefield"', () => {
  const play = (opponentSays: boolean) => {
    const g = table([['Darklord', 'Bear', 'Elf', 'Wall', 'Murder'], ['Forest']]).put(0, 'Darklord', 'Bear');
    main1(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), targets: { t0: [{ iid: g.field('Bear')[0] }] }, pay: { self: true } });
    const asked: string[] = [];
    let offered: string[] = [];
    settle(g, (q) => {
      asked.push(`${q.seat}:${q.kind}`);
      if (q.kind === 'may') return q.seat === 1 ? opponentSays : true;
      if (q.kind === 'choose_objects' && q.seat === 0 && (q.among as string[]).every((x) => !/^p/.test(x))) { offered = (q.among as string[]).map((i) => g.t.defs[g.t.cards[i].defId].name); return (q.among as string[]).slice(0, 1); }
      return (q as { among?: string[] }).among?.slice(0, 1) ?? true;
    });
    return { g, asked, offered };
  };
  it('the opponent lets you draw', () => {
    const { g, asked } = play(true);
    expect(asked).toContain('1:may');
    expect(names(g, 'hand').length).toBe(3); // Elf, Wall and the card drawn
    expect(names(g, 'battlefield')).toEqual(['Darklord']);
  });
  it('the opponent refuses: a creature card with toughness 2 or less may come from your hand (the Wall, toughness 6, isn\'t offered)', () => {
    const { g, offered } = play(false);
    expect(offered).toEqual(['Elf']);
    expect(names(g, 'battlefield').sort()).toEqual(['Darklord', 'Elf']);
    expect(names(g, 'hand')).toEqual(['Wall']);
  });
  it('at 20 life or less it has indestructible', () => {
    const g = table([['Darklord'], ['Forest']]).put(0, 'Darklord');
    g.act({ kind: 'start' });
    expect(chars(g, g.field('Darklord')[0])?.keywords).not.toContain('indestructible');
    setup(g, { type: 'life', seat: 0, delta: -20 });
    expect(chars(g, g.field('Darklord')[0])?.keywords).toContain('indestructible');
  });
});

describe('"look at the top six; you may exile a legendary creature card; until end of turn you may cast it without paying its mana cost"', () => {
  it('the exiled card can be cast for free this turn', () => {
    const g = table([['Duo', 'Titan', 'Bear'], ['Forest']]).put(0, 'Duo');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear'), g.hand('Titan')], to: 'library', where: 'top' });
    const [duo] = g.field('Duo');
    g.act({ kind: 'start' });
    // No cards in hand: vigilance and haste.
    expect(chars(g, duo)?.keywords).toEqual(expect.arrayContaining(['vigilance', 'haste']));
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [duo] });
    const titan = g.t.players[0].zones.library.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Titan')!;
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'dig' ? { top: [titan], away: [] } : []));
    expect(names(g, 'exile')).toEqual(['Titan']);
    g.act({ kind: 'cast', seat: 0, iid: titan });
    settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Duo', 'Titan']);
    expect(notes(g)).not.toMatch(/pay it by hand/);
  });
});

describe('"a red source you control … less than this\'s power to an opponent: it deals damage equal to this\'s power instead"', () => {
  it('raises small noncombat damage from red sources to its power; combat damage and damage to its controller are left alone', () => {
    const g = table([['Might', 'Ping', 'Ping'], ['Forest']]).put(0, 'Might');
    g.t = { ...g.t, defs: { ...g.t.defs, Ping: { ...g.t.defs.Ping, colors: ['R'] } } };
    main1(g);
    cast(g, 'Ping');
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(g.t.players[1].life).toBe(36);
    cast(g, 'Ping');
    g.act({ kind: 'answer', seat: 0, answer: ['p0'] });
    settle(g);
    expect(g.t.players[0].life).toBe(39);
  });
});

describe('"reveal that many cards; you may put a creature card and/or a land card from among them onto the battlefield"', () => {
  it('at most one of each', () => {
    const play = (pick: (fit: string[], g: LiveTable) => string[]) => {
      const g = table([['Growth', 'Bear', 'Elf'], ['Forest']]).put(0, 'Growth');
      setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear'), g.hand('Elf')], to: 'library', where: 'top' });
      const [growth] = g.field('Growth');
      g.act({ kind: 'start' });
      toQuestion(g);
      g.act({ kind: 'answer', seat: 0, answer: [growth] });
      // 6 damage: the top six (Bear, Elf, four Forests).
      until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'dig' ? { top: pick((q as { fit: string[] }).fit, g), away: [] } : []));
      return g;
    };
    const named = (g: LiveTable, fit: string[], n: string) => fit.find((i) => g.t.defs[g.t.cards[i].defId].name === n)!;
    // A creature and a land: both.
    expect(names(play((fit, g) => [named(g, fit, 'Bear'), named(g, fit, 'Forest')]), 'battlefield').sort()).toEqual(['Bear', 'Forest', 'Growth']);
    // Two creatures: only the first; the other goes to the bottom with the rest.
    const h = play((fit, g) => [named(g, fit, 'Bear'), named(g, fit, 'Elf')]);
    expect(names(h, 'battlefield').sort()).toEqual(['Bear', 'Growth']);
    expect(names(h, 'library')).toContain('Elf');
  });
});

describe('a cost of exiled cards with a total mana value, and an emblem that sets base power and toughness', () => {
  it('refuses a selection that doesn\'t add up; the emblem makes your creatures 9/9', () => {
    const g = table([['Triad', 'Colossus', 'Colossus', 'Titan', 'Relic', 'Bear'], ['Forest']]).put(0, 'Triad', 'Bear');
    yard(g, 0, 'Colossus'); yard(g, 0, 'Colossus', 'Titan', 'Relic');
    const [triad] = g.field('Triad');
    main1(g);
    const gy = g.t.players[0].zones.graveyard;
    const byName = (n: string) => gy.filter((i) => g.t.defs[g.t.cards[i].defId].name === n);
    g.act({ kind: 'activate', seat: 0, iid: triad, index: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect(g.question!.text).toMatch(/at least 30/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [...byName('Colossus'), ...byName('Relic')] })).toMatch(/must add up to at least 30/);
    g.act({ kind: 'answer', seat: 0, answer: [...byName('Colossus'), ...byName('Titan'), ...byName('Relic')] });
    settle(g);
    expect(names(g, 'exile').sort()).toEqual(['Colossus', 'Colossus', 'Relic', 'Titan']);
    expect(names(g, 'command')).toEqual(['Triad emblem']);
    expect(chars(g, g.field('Bear')[0])).toMatchObject({ power: 9, toughness: 9 });
  });
});

describe('"{T}, mill a card: target player adds one mana of any color" (not a mana ability); not a creature with a small graveyard', () => {
  it('the targeted player gets the mana', () => {
    const g = table([['Wartriad'], ['Forest']]).put(0, 'Wartriad');
    const [triad] = g.field('Wartriad');
    main1(g);
    expect(chars(g, triad)?.typeLine).toBe('Legendary Artifact'); // 205.1a: not a creature, so no God (judges layers-06)
    g.act({ kind: 'activate', seat: 0, iid: triad, index: 1 });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.stackNames()).toEqual(['Wartriad']);
    settle(g);
    expect(names(g, 'graveyard').length).toBe(1);
    expect(Object.values(pool(g, 1)).reduce((a, b) => a + (b ?? 0), 0)).toBe(1);
    expect(Object.values(pool(g, 0)).reduce((a, b) => a + (b ?? 0), 0)).toBe(0);
  });
});

describe('exiling from a revealed hand until the source leaves; becoming a copy of an exiled card', () => {
  it('the card comes back to its owner\'s hand when the source leaves; {X} makes the source a copy of an exiled creature card with that mana value', () => {
    const g = table([['Liar', 'Murder'], ['Ogre', 'Bear', 'Murder']]);
    main1(g);
    cast(g, 'Liar');
    const ogre = g.hand('Ogre', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
    expect(names(g, 'hand', 1).sort()).toEqual(['Bear', 'Murder']);
    const [liar] = g.field('Liar');
    // {X} with X = 4: the Ogre.
    g.act({ kind: 'activate', seat: 0, iid: liar, index: 1, x: 4, pay: { self: true } });
    settle(g, (q) => (q.kind === 'number' ? 4 : q.kind === 'choose_objects' ? [ogre] : true));
    expect(chars(g, liar)).toMatchObject({ name: 'Ogre', power: 4, toughness: 4 });
    // It leaves: the Ogre card returns to Ana's hand.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), targets: { t0: [{ iid: liar }] }, pay: { self: true } });
    settle(g);
    expect(names(g, 'hand', 1).sort()).toEqual(['Bear', 'Murder', 'Ogre']);
  });

  it('cast as its planeswalker back face it enters with its loyalty; its abilities exile cards its controller may then play', () => {
    const g = withFaces(table([['Liar'], ['Ogre']]), 'Liar', { name: 'Impostor', typeLine: 'Legendary Planeswalker — Tibalt' }).put(1, 'Ogre');
    main1(g);
    const iid = g.hand('Liar');
    g.act({ kind: 'cast', seat: 0, iid, info: { face: 1 }, pay: { self: true } });
    settle(g);
    expect(g.t.cards[iid]).toMatchObject({ faceIndex: 1, counters: { loyalty: 5 } });
    // The front face's "when this enters" didn't trigger.
    expect(names(g, 'exile', 1)).toEqual([]);
    // −3: exile the Ogre; Gabo may play it.
    const [ogre] = g.field('Ogre', 1);
    g.act({ kind: 'activate', seat: 0, iid, index: 1, face: 1, targets: { t0: [{ iid: ogre }] } });
    settle(g);
    expect(g.t.cards[iid].counters.loyalty).toBe(2);
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
    expect((g.snap.overlay.mayPlay ?? []).some((m) => m.seat === 0 && m.iids.includes(ogre))).toBe(true);
    g.act({ kind: 'cast', seat: 0, iid: ogre, pay: { self: true } });
    settle(g);
    expect(g.t.cards[ogre].controller).toBe(0);
    expect(g.t.players.some((p) => p.zones.battlefield.includes(ogre))).toBe(true);
  });
});

describe('"put a +1/+1 counter on another target creature you control; until your next turn it gains indestructible; if it\'s legendary, draw a card"', () => {
  it('the keyword lasts through the opponents\' turns and ends as your next turn starts', () => {
    const g = table([['Crystal', 'Hero'], ['Forest']]).put(0, 'Crystal', 'Hero');
    const [hero] = g.field('Hero');
    g.act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    until(g, (x) => x.t.step === 'main2', () => []);
    expect(g.t.cards[hero].counters['+1/+1']).toBe(1);
    expect(chars(g, hero)?.keywords).toContain('indestructible');
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1); // legendary: a card
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && x.t.step === 'main1', () => []);
    expect(chars(g, hero)?.keywords).toContain('indestructible');
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 0 && x.t.step === 'main1', () => []);
    expect(chars(g, hero)?.keywords).not.toContain('indestructible');
  });
});

describe('"reveal the top card of your library; a creature card goes to your hand; otherwise you may put it into your graveyard"', () => {
  it('a creature card is taken; another card may be binned or left', () => {
    const g = table([['Keeneye', 'Bear'], ['Forest']]).put(0, 'Keeneye');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'library', where: 'top' });
    const [god] = g.field('Keeneye');
    main1(g);
    g.act({ kind: 'activate', seat: 0, iid: god, index: 0, pay: { self: true } });
    settle(g);
    expect(names(g, 'hand')).toEqual(['Bear']);
    // Now a Forest is on top: put it into the graveyard.
    g.act({ kind: 'activate', seat: 0, iid: god, index: 0, pay: { self: true } });
    settle(g, () => true);
    expect(names(g, 'graveyard')).toEqual(['Forest']);
    // And again: keep it there.
    const top = g.t.players[0].zones.library[0];
    g.act({ kind: 'activate', seat: 0, iid: god, index: 0, pay: { self: true } });
    settle(g, () => false);
    expect(g.t.players[0].zones.library[0]).toBe(top);
  });
});

describe('"creature spells you cast have convoke"', () => {
  it('your creatures are offered to help pay for a creature spell, not for another spell', () => {
    const g = table([['Dawn', 'Ogre', 'Bear', 'Relic'], ['Forest']]).put(0, 'Dawn', 'Bear');
    main1(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Ogre') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect(g.question!.text).toMatch(/convoke/i);
    g.act({ kind: 'answer', seat: 0, answer: among(g) });
    settle(g);
    expect(g.field('Bear').concat(g.field('Dawn')).map((i) => g.t.cards[i].tapped)).toEqual([true, true]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Relic') });
    expect(g.question?.text ?? '').not.toMatch(/convoke/i);
  });
});

describe('"exile target creature card from a graveyard; its owner creates a Snake"', () => {
  it('the token goes to the card\'s owner, not to the ability\'s controller', () => {
    const g = table([['Affliction'], ['Bear']]).put(0, 'Affliction');
    yard(g, 1, 'Bear');
    main1(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Affliction')[0], index: 0, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.among as string[]).slice(0, 1) : true));
    expect(names(g, 'exile', 1)).toEqual(['Bear']);
    expect(names(g, 'battlefield', 1)).toEqual(['Snake']);
    expect(names(g, 'battlefield', 0)).toEqual(['Affliction']);
  });
});

describe('"a +1/+1 counter on each creature you control and a loyalty counter on each planeswalker you control"', () => {
  it('both kinds of counter at your end step', () => {
    const g = table([['Ascendancy', 'Bear', 'Walker'], ['Ogre']]).put(0, 'Ascendancy', 'Bear', 'Walker').put(1, 'Ogre');
    const [bear] = g.field('Bear'), [walker] = g.field('Walker');
    setup(g, { type: 'counter', seat: 0, iid: walker, kind: 'loyalty', delta: 3 });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1, () => []);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
    expect(g.t.cards[walker].counters.loyalty).toBe(4);
    expect(g.t.cards[g.field('Ogre', 1)[0]].counters['+1/+1'] ?? 0).toBe(0);
  });
});

describe('a land that loses its land types and abilities and taps for {C} while it has a blight counter', () => {
  it('the blighted land has only "{T}: Add {C}"; tapping a land for {C} adds one more for the God\'s controller', () => {
    const g = table([['Oblivion', 'Wastes'], ['Forest']]).put(0, 'Oblivion', 'Wastes');
    const forest = g.t.players[1].zones.library[0];
    setup(g, { type: 'move', seat: 1, iids: [forest], to: 'battlefield' });
    const [god] = g.field('Oblivion'), [wastes] = g.field('Wastes');
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [god] });
    until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_objects' ? [forest] : []));
    expect(g.t.cards[forest].counters.blight).toBe(1);
    expect(chars(g, forest)?.typeLine).toBe('Basic Land');
    expect(chars(g, forest)?.noAbilities).toBe(true);
    // Gabo's own colourless land: {C} and one more.
    g.act({ kind: 'activate', seat: 0, iid: wastes, index: 0 });
    expect(pool(g, 0)).toMatchObject({ C: 2 });
    // The counter goes: the Forest is a Forest again.
    setup(g, { type: 'counter', seat: 1, iid: forest, kind: 'blight', delta: -1 });
    expect(chars(g, forest)?.typeLine).toBe('Basic Land — Forest');
    expect(chars(g, forest)?.noAbilities).toBeFalsy();
  });
});
describe('"draw a card, then discard a card; when you discard a card this way, target player mills cards equal to its mana value"', () => {
  it('the reflexive trigger targets a player and mills the discarded card\'s mana value; with few permanent cards in the graveyard it can\'t attack', () => {
    // (A Bear beside it, so the attack is asked this turn: without one the passes ran on until the other seat was decked.)
    const g = table([['Ancient', 'Titan', 'Bear'], ['Forest']]).put(0, 'Ancient', 'Bear');
    const [ancient] = g.field('Ancient');
    main1(g);
    const before = g.t.players[1].zones.library.length;
    g.act({ kind: 'activate', seat: 0, iid: ancient, index: 1, pay: { self: true } });
    const titan = g.hand('Titan');
    settle(g, (q) => (q.kind === 'choose_objects' ? ((q.among as string[]).includes(titan) ? [titan] : ['p1']) : true));
    expect(names(g, 'graveyard')).toEqual(['Titan']);
    expect(g.t.players[1].zones.library.length).toBe(before - 7);
    toQuestion(g);
    expect(g.t.turn).toBe(1);
    expect(among(g)).toEqual(g.field('Bear'));
  });
});

describe('a back face\'s size given by the record', () => {
  it('transformed, the creature has the back face\'s power and toughness; counters still add to it', () => {
    const g = withFaces(table([['Shifter'], ['Forest']]), 'Shifter', { name: 'Shifted', typeLine: 'Legendary Creature — God' }).put(0, 'Shifter');
    const [iid] = g.field('Shifter');
    main1(g);
    expect(chars(g, iid)).toMatchObject({ power: 3, toughness: 3 });
    g.act({ kind: 'activate', seat: 0, iid, index: 0 });
    settle(g);
    expect(g.t.cards[iid].faceIndex).toBe(1);
    expect(chars(g, iid)).toMatchObject({ power: 4, toughness: 4, typeLine: 'Legendary Creature — God' });
    setup(g, { type: 'counter', seat: 0, iid, kind: '+1/+1', delta: 2 });
    expect(chars(g, iid)).toMatchObject({ power: 6, toughness: 6 });
  });
});
void cast;
