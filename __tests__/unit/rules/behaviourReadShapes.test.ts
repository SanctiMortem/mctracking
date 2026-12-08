/**
 * Wordings the reader was taught from the deck-card review and from the most common unparsed
 * sentence shapes. Made-up cards; every expectation is the exact reading.
 */
import { readCard, readCondition, readEffects, readObject } from '@/rules/behaviour/read';
import type { Ability, Effect } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = {
  keywords: keywordMatcher(['Flying', 'Haste', 'Ward', 'Equip', 'Deathtouch', 'Lifelink', 'Trample', 'Vigilance', 'Hexproof', 'Persist']),
  keywordRules: new Map([['flying', '702.9'], ['ward', '702.21']]),
};
const card = (name: string, oracle_text: string, type_line = 'Creature — Test') => readCard({ oracle_id: `id-${name}`, name, oracle_text, type_line }, ctx);
const abilities = (name: string, text: string, type?: string): Ability[] => card(name, text, type).faces[0].abilities;
const spell = (text: string): Effect[] => {
  const a = abilities('Test Spell', text, 'Sorcery').find((x) => x.kind === 'spell');
  return a && a.kind === 'spell' ? a.effects : [];
};
const CREATURES: object = { quantifier: 'each', controller: 'you', types: ['creature'] };

describe('object phrases', () => {
  it('reads a bare plural, also a creature type at the start of a sentence', () => {
    expect(readObject('Wurms you control')).toEqual({ quantifier: 'each', controller: 'you', subtypes: ['Wurm'] });
    expect(readObject('Attacking creatures you control')).toEqual({ quantifier: 'each', controller: 'you', is: ['attacking'], types: ['creature'] });
    expect(readObject('Snow lands your opponents control')).toEqual({ quantifier: 'each', controller: 'opponent', supertypes: ['snow'], types: ['land'] });
    expect(readObject('each non-Wurm creature')).toEqual({ quantifier: 'each', notSubtypes: ['Wurm'], types: ['creature'] });
    // A card type or a subtype is not one flat filter; a type after subtypes is ("Angel or Human creature card").
    expect(readObject('a creature or Wurm card')).toBeNull();
    expect(readObject('target Angel or Human creature card')).toMatchObject({ subtypes: ['Angel', 'Human'] });
    // Not a creature type: nothing is read.
    expect(readObject('Players')).toBeNull();
    expect(readObject('creature')).toBeNull();
  });

  it('"permanents of the chosen type" is a card type', () => {
    expect(readObject('all permanents of the chosen type')).toMatchObject({ ofChosen: 'card_type' });
    expect(readObject('each creature of the chosen type')).toMatchObject({ ofChosen: 'creature_type' });
  });
});

describe('triggers', () => {
  it('"one or more" is one trigger for the batch; "that many" is how many', () => {
    const [a] = abilities('Wurm Lord', 'Whenever one or more Wurms you control attack, draw that many cards.');
    expect(a).toEqual({ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'one_or_more', controller: 'you', subtypes: ['Wurm'] } }, effects: [{ kind: 'draw', who: 'you', amount: { ref: 'that_much' } }] });
    const [b] = abilities('Pack Elder', 'Whenever one or more other Cats you control die, you may exile this creature, then return it to the battlefield transformed under its owner\'s control.');
    expect(b).toEqual({
      kind: 'triggered', event: { on: 'dies', what: { quantifier: 'one_or_more', controller: 'you', subtypes: ['Cat'], notThis: true } }, optional: true,
      effects: [{ kind: 'exile', what: { quantifier: 'this' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', transformed: true, underControlOf: 'its_owner' }],
    });
  });

  it('"that many" with nothing counted stays in words', () => {
    const [a] = abilities('Junk Dealer', '+2: Discard up to two cards, then draw that many cards.', 'Legendary Planeswalker — Test');
    expect(a).toMatchObject({ effects: [{ kind: 'unparsed' }, { kind: 'unparsed', text: 'draw that many cards.' }] });
  });

  it('"When you cast this spell" triggers from the stack', () => {
    const [a] = abilities('Echo Gadget', 'When you cast this spell, draw two cards.', 'Artifact');
    expect(a).toEqual({ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'this' }, who: 'you' }, zone: 'stack', effects: [{ kind: 'draw', who: 'you', amount: 2 }] });
    // Copying the spell itself: the engine copies the spell the trigger came from (the copy of a permanent spell becomes a token, 707.10f).
    expect(abilities('Echo Gadget', 'When you cast this spell, copy it.', 'Artifact')[0]).toMatchObject({ kind: 'triggered', zone: 'stack', effects: [{ kind: 'copy_spell', what: { quantifier: 'this' } }] });
  });

  it('reads "is put into a graveyard from the battlefield" and "This ability triggers only once each turn"', () => {
    const [a] = abilities('Clue Hound', 'Whenever a Clue you control is put into a graveyard from the battlefield, draw a card. This ability triggers only once each turn.');
    expect(a).toEqual({ kind: 'triggered', event: { on: 'put_into_graveyard', what: { quantifier: 'a', controller: 'you', subtypes: ['Clue'] }, from: 'battlefield' }, oncePerTurn: true, effects: [{ kind: 'draw', who: 'you', amount: 1 }] });
  });

  it('reads a dies-and-comes-back-transformed trigger', () => {
    const [a] = abilities('Old God', "When this creature dies, return it to the battlefield tapped and transformed under its owner's control.");
    expect(a).toMatchObject({ effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'battlefield', tapped: true, transformed: true, underControlOf: 'its_owner' }] });
  });
});

describe('effects', () => {
  it('"you may A. If you do, B." is one may with ifDo', () => {
    expect(readEffects('You may sacrifice another creature. If you do, draw a card.')).toEqual({
      optional: false,
      effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'another', types: ['creature'] } }], ifDo: [{ kind: 'draw', who: 'you', amount: 1 }] }],
    });
    expect(readEffects('You may pay {1}. If you do, draw a card.').effects).toEqual([
      { kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{1}' }] }], ifDo: [{ kind: 'draw', who: 'you', amount: 1 }] },
    ]);
    // "that many" after a sacrifice is the number sacrificed.
    expect(readEffects('You may sacrifice any number of other creatures. If you do, draw that many cards.').effects).toEqual([
      { kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'any_number', types: ['creature'], notThis: true } }], ifDo: [{ kind: 'draw', who: 'you', amount: { ref: 'sacrificed_this_way' } }] },
    ]);
  });

  it('reads flicker, impulse draw, transform, regenerate, suspect', () => {
    expect(spell("Exile target creature you control, then return it to the battlefield under its owner's control.")).toEqual([
      { kind: 'exile', what: { quantifier: 'target', controller: 'you', types: ['creature'] } },
      { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' },
    ]);
    expect(spell('Exile the top two cards of your library. Until the end of your next turn, you may play those cards.')).toEqual([
      { kind: 'impulse', who: 'you', from: 'you', amount: 2, mode: 'play', until: 'until_end_of_your_next_turn' },
    ]);
    expect(readEffects('Exile the top card of your library. You may play that card this turn.').effects).toEqual([{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'play', until: 'end_of_turn' }]);
    expect(readEffects('Transform this.').effects).toEqual([{ kind: 'transform', what: { quantifier: 'this' } }]);
    expect(readEffects('Regenerate target creature.').effects).toEqual([{ kind: 'regenerate', what: { quantifier: 'target', types: ['creature'] } }]);
    expect(readEffects('Suspect target creature.').effects).toEqual([{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'target', types: ['creature'] }, rule: '701.60' }]);
  });

  it('reads counters on players, "mill N cards", copies and "it gains haste" on what was just made', () => {
    expect(readEffects('You get an experience counter.').effects).toEqual([{ kind: 'add_counters', what: 'you', counter: 'experience', amount: 1 }]);
    expect(readEffects('Each opponent gets a poison counter.').effects).toEqual([{ kind: 'add_counters', what: 'each_opponent', counter: 'poison', amount: 1 }]);
    expect(readEffects('Mill three cards.').effects).toEqual([{ kind: 'mill', who: 'you', amount: 3 }]);
    expect(readEffects("Create a token that's a copy of target creature you control. It gains haste. Exile it at the beginning of the next end step.").effects).toEqual([
      { kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', controller: 'you', types: ['creature'] } } },
      { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'permanent' },
      { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] },
    ]);
  });

  it('"When you do" is a reflexive trigger', () => {
    const [a] = abilities('Mind Flayer', '−2: Sacrifice a creature. When you do, destroy target creature or planeswalker.', 'Legendary Planeswalker — Test');
    expect(a).toMatchObject({ effects: [{ kind: 'sacrifice' }, { kind: 'reflexive', effects: [{ kind: 'destroy', what: { quantifier: 'target', anyTypes: ['creature', 'planeswalker'] } }] }] });
  });

  it('"those creatures" is the group the sentence before was about', () => {
    const [a] = abilities('Rally Banner', 'At the beginning of your end step, put a +1/+1 counter on each creature you control. Untap those creatures.', 'Enchantment');
    expect(a).toMatchObject({ effects: [{ kind: 'add_counters', what: CREATURES }, { kind: 'untap', what: CREATURES }] });
  });

  it('in a spell "it" is what the spell acted on, never the spell', () => {
    expect(spell('Target creature you control gets +1/+1 and gains hexproof until end of turn. Untap it.')).toEqual([
      { kind: 'pump', what: { quantifier: 'target', controller: 'you', types: ['creature'] }, power: 1, toughness: 1, duration: 'end_of_turn' },
      { kind: 'grant', what: { quantifier: 'that' }, keywords: ['hexproof'], duration: 'end_of_turn' },
      { kind: 'untap', what: { quantifier: 'that' } },
    ]);
  });

  it('keeps "X and Y" whole when a half is not understood, and an instruction that "instead" rewrites', () => {
    expect(spell('Test Spell deals 3 damage to target opponent and each creature they control.')).toEqual([{ kind: 'unparsed', text: 'this deals 3 damage to target opponent and each creature they control.' }]);
    const e = readEffects('Draw a card. If you control a Swamp or you are haunted, draw two cards instead.').effects;
    expect(e.map((x) => x.kind)).toEqual(['unparsed', 'unparsed']);
    const f = readEffects('Discard a card, then draw a card. If this is the second time this ability has resolved this turn, draw a card.').effects;
    expect(f[2]).toEqual({ kind: 'if', condition: { kind: 'compare', left: { ref: 'times_resolved_this_turn' }, op: '==', right: 2 }, then: [{ kind: 'draw', who: 'you', amount: 1 }] });
  });
});

describe('costs, keywords and riders', () => {
  it('reads a ward cost that is not mana', () => {
    expect(abilities('Dread Thing', 'Ward—Sacrifice three nonland permanents.')[0]).toMatchObject({
      kind: 'keyword', name: 'ward', rule: '702.21', cost: [{ kind: 'sacrifice', what: { quantifier: 'a', count: 3, noun: 'permanent', notTypes: ['land'] } }],
    });
    expect(abilities('Bog Witch', 'Ward—Pay 3 life.')[0]).toEqual({ kind: 'keyword', name: 'ward', param: 'Pay 3 life.', rule: '702.21', cost: [{ kind: 'pay_life', amount: 3 }] });
    expect(abilities('Plain Ward', 'Ward {2}')[0]).toEqual({ kind: 'keyword', name: 'ward', param: '{2}', rule: '702.21' });
  });

  it('reads "sacrifice N things" and "tap N untapped things" costs', () => {
    const [a] = abilities('Hoarder', 'Sacrifice five Treasures: Draw a card.');
    expect(a).toMatchObject({ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', count: 5, subtypes: ['Treasure'] } }] });
    const [b] = abilities('Tinker', 'Tap two untapped artifacts you control: Draw a card.');
    expect(b).toMatchObject({ costs: [{ kind: 'tap_other', what: { quantifier: 'a', count: 2, controller: 'you', types: ['artifact'], is: ['untapped'] } }] });
  });

  it('reads "Activate only as a sorcery and only if …"', () => {
    const [a] = abilities('Late Bloomer', '{R}: Transform this creature. Activate only as a sorcery and only if you control five or more lands.');
    expect(a).toMatchObject({ kind: 'activated', timing: 'sorcery', restriction: { kind: 'controls', atLeast: 5 }, effects: [{ kind: 'transform', what: { quantifier: 'this' } }] });
  });

  it('reads conditions', () => {
    expect(readCondition('an opponent controls more lands than you')).toEqual({
      kind: 'compare', left: { countOf: { quantifier: 'each', types: ['land'], controller: 'any_opponent' } }, op: '>', right: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } },
    });
    expect(readCondition('you control a red permanent other than this')).toEqual({ kind: 'controls', who: 'you', what: { quantifier: 'a', colors: ['red'], noun: 'permanent', notThis: true }, atLeast: 1 });
  });
});

describe('statics and replacements', () => {
  const only = (text: string, type = 'Enchantment') => abilities('Test Thing', text, type)[0];
  it('reads cost changes on your spells and on opponents\' spells', () => {
    expect(only('Noncreature spells your opponents cast with mana value 4 or greater cost {2} more to cast.')).toEqual({
      kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', notTypes: ['creature'], stat: { stat: 'mana_value', op: '>=', value: 4 } }, delta: '+{2}', who: 'opponent' },
    });
    expect(only('Spells you cast cost {1} less to cast.')).toEqual({ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell' }, delta: '-{1}', who: 'you' } });
  });

  it('reads base power and toughness, and a characteristic-defining ability', () => {
    expect(only('Creatures you control have base power and toughness each equal to the number of creatures you control.')).toEqual({
      kind: 'static', effect: { kind: 'set_pt', what: CREATURES, power: { countOf: CREATURES }, toughness: { countOf: CREATURES }, layer: '7b' },
    });
    expect(abilities('Land Giant', "Land Giant's power and toughness are each equal to the number of lands you control.")[0]).toMatchObject({ effect: { kind: 'set_pt', what: { quantifier: 'this' }, layer: '7a' } });
  });

  it('reads trigger doubling for a cause, damage doubling, and "would die, exile it instead"', () => {
    expect(only('If a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.')).toEqual({
      kind: 'replacement', effect: { kind: 'multiply', what: 'triggers', plus: 1, who: 'you', cause: { on: 'attacks', what: { quantifier: 'a', types: ['creature'] } }, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } },
    });
    expect(only('If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead.')).toEqual({
      kind: 'replacement', effect: { kind: 'multiply', what: 'damage', factor: 2, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } },
    });
    expect(only('If a creature an opponent controls would die, exile it instead.')).toEqual({
      kind: 'replacement', effect: { kind: 'instead', event: { on: 'dies', what: { quantifier: 'a', controller: 'opponent', types: ['creature'] } }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] },
    });
  });

  it('does not join two quoted abilities into one', () => {
    expect(only('Elves you control have "{T}: Add {G}." and "{2}: Untap this creature."').kind).toBe('unparsed');
  });
});

describe('sagas, classes and the commander modal', () => {
  it('reads chapters', () => {
    const a = abilities('Tale of Tests', 'I, II — Create a 2/2 white Knight creature token.\nIII — Storm Call — Each opponent discards a card.', 'Enchantment — Saga');
    expect(a[0]).toMatchObject({ kind: 'triggered', event: { on: 'chapter', chapters: [1, 2] }, effects: [{ kind: 'create_token' }] });
    expect(a[1]).toEqual({ kind: 'triggered', event: { on: 'chapter', chapters: [3] }, effects: [{ kind: 'discard', who: 'each_opponent', amount: 1 }] });
  });

  it('reads Class levels: the level-up ability, and the level on what follows', () => {
    const a = abilities('Tester Class', 'When this Class enters, draw a card.\n{1}{R}: Level 2\nCreatures you control have haste.\n{3}{R}: Level 3\nWhenever you attack, draw a card.', 'Enchantment — Class');
    expect(a[0]).not.toHaveProperty('level');
    expect(a[1]).toEqual({ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}{R}' }], effects: [{ kind: 'level_up', to: 2 }], isManaAbility: false, timing: 'sorcery' });
    expect(a[2]).toMatchObject({ kind: 'static', level: 2 });
    expect(a[4]).toMatchObject({ kind: 'triggered', level: 3 });
  });

  it('reads "Choose one. If you control a commander as you cast this spell, you may choose both instead."', () => {
    const e = spell('Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Draw two cards.\n• Destroy target creature.');
    expect(e).toEqual([{
      kind: 'choose_modes', min: 1, max: 1, modes: [[{ kind: 'draw', who: 'you', amount: 2 }], [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }]],
      allIf: { kind: 'controls', who: 'you', what: { quantifier: 'a', is: ['commander'] }, atLeast: 1 },
    }]);
  });
});

describe('quoted abilities gained', () => {
  it('reads a Saga chapter that gives the card an ability', () => {
    const [a] = abilities('Old Workshop', 'I — Old Workshop gains "{T}: Add {C}."', 'Enchantment Land — Saga');
    expect(a).toEqual({
      kind: 'triggered', event: { on: 'chapter', chapters: [1] },
      effects: [{ kind: 'grant', what: { quantifier: 'this' }, keywords: [], abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }], duration: 'permanent' }],
    });
  });

  it('reads "if this is suspected" as a condition', () => {
    const [a] = abilities('Fall Guy', 'Whenever another creature you control enters, if this creature is suspected, draw a card.');
    expect(a).toMatchObject({ kind: 'triggered', condition: { kind: 'suspected' } });
  });
});

describe('more shapes', () => {
  it('"A. If C, B instead." is one or the other', () => {
    const [a] = abilities('Tear Pool', '{T}: Add {U}. If you played a land this turn, add {B} instead.', 'Land');
    expect(a).toMatchObject({
      kind: 'activated', isManaAbility: true,
      effects: [{ kind: 'if', condition: { kind: 'this_turn', event: { on: 'land_played', who: 'you' } }, then: [{ kind: 'add_mana', produces: ['{B}'] }], else: [{ kind: 'add_mana', produces: ['{U}'] }] }],
    });
  });

  it('reads a dig that reveals what it takes', () => {
    expect(readEffects('Look at the top three cards of your library. You may reveal a creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.').effects).toEqual([
      { kind: 'dig', who: 'you', amount: 3, take: { upTo: 1, to: 'hand', reveal: true, what: { quantifier: 'a', types: ['creature'], noun: 'card' }, optional: true }, rest: 'bottom_random' },
    ]);
  });

  it('reads a land drop from hand, a blink of several, and other players discarding', () => {
    expect(readEffects('Draw a card. You may put a land card from your hand onto the battlefield.').effects).toEqual([
      { kind: 'draw', who: 'you', amount: 1 },
      { kind: 'move', what: { quantifier: 'a', types: ['land'], noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield', optional: true },
    ]);
    const [a] = abilities('Rot Bat', 'Whenever an opponent discards a land card, you gain 1 life.');
    expect(a).toMatchObject({ event: { on: 'discards', who: 'opponent', what: { quantifier: 'a', types: ['land'], noun: 'card' } } });
  });

  it('reads a tax on attacking you and a lock on activated abilities', () => {
    expect(abilities('Toll Gate', "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.", 'Enchantment')[0]).toMatchObject({
      kind: 'static', effect: { kind: 'cant', action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } },
    });
    expect(abilities('Hush', "Activated abilities of creatures your opponents control can't be activated.", 'Enchantment')[0]).toEqual({
      kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', controller: 'opponent', types: ['creature'] }, action: 'activate_abilities' },
    });
  });
});
