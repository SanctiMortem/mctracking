/**
 * The reader's second vocabulary pass: the phrasings that kept the most
 * top-500 Commander cards from being understood. The card texts here are
 * short made-up lines in the same templates, not copies of real cards.
 */
import { readCard, readCondition, readEffect, readEffects, readObject } from '@/rules/behaviour/read';
import { isComplete, type Ability } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = { keywords: keywordMatcher(['Flying', 'Trample', 'Lifelink', 'Shroud', 'Enchant']) };
const card = (name: string, oracle_text: string, type_line = 'Creature — Test') =>
  readCard({ oracle_id: `id-${name}`, name, oracle_text, type_line }, ctx);
const abilities = (text: string, type?: string): Ability[] => card('Tester', text, type).faces[0].abilities;

describe('object phrases', () => {
  it('reads stat filters, colours, subtypes and "this or another"', () => {
    expect(readObject('target creature with power 4 or greater')).toEqual({
      quantifier: 'target', types: ['creature'], stat: { stat: 'power', op: '>=', value: 4 },
    });
    expect(readObject('each creature you control with mana value 3 or less')).toEqual({
      quantifier: 'each', types: ['creature'], controller: 'you', stat: { stat: 'mana_value', op: '<=', value: 3 },
    });
    expect(readObject('target blue spell')).toEqual({ quantifier: 'target', noun: 'spell', colors: ['blue'] });
    expect(readObject('a Desert')).toEqual({ quantifier: 'a', subtypes: ['Desert'] });
    expect(readObject('this or another creature you control')).toEqual({ quantifier: 'this_or_another', types: ['creature'], controller: 'you' });
    expect(readObject("target player's graveyard")).toEqual({ quantifier: 'target', noun: 'graveyard', owner: 'target_player' });
  });
});

describe('effects', () => {
  it('counts with "for each"', () => {
    expect(readEffect('Add {B} for each Swamp you control')).toEqual({
      kind: 'add_mana', produces: ['{B}'], amount: { countOf: { quantifier: 'each', subtypes: ['Swamp'], controller: 'you' } },
    });
    expect(readEffect('Draw a card for each creature you control')).toEqual({
      kind: 'draw', who: 'you', amount: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you' } },
    });
    expect(readEffect('You gain 2 life for each charge counter on this')).toEqual({
      kind: 'gain_life', who: 'you', amount: { multiply: { counters: 'charge', on: { quantifier: 'this' } }, by: 2 },
    });
  });

  it('reads amounts equal to a stat of the object just mentioned', () => {
    expect(readEffects('Exile target creature. Its controller gains life equal to its power.').effects).toEqual([
      { kind: 'exile', what: { quantifier: 'target', types: ['creature'] } },
      { kind: 'gain_life', who: 'controller_of_target', amount: { stat: 'power', of: { quantifier: 'that' } } },
    ]);
  });

  it('keeps the subject for a second verb, and "you" for a bare imperative', () => {
    expect(readEffects('Target player draws two cards and loses 2 life.').effects).toEqual([
      { kind: 'draw', who: 'target_player', amount: 2 },
      { kind: 'lose_life', who: 'target_player', amount: 2 },
    ]);
    expect(readEffects('Draw two cards, then discard two cards.').effects).toEqual([
      { kind: 'draw', who: 'you', amount: 2 },
      { kind: 'discard', who: 'you', amount: 2 },
    ]);
    // A third-person verb with nobody before it is not guessed at.
    expect(readEffect('loses 2 life')).toBeNull();
  });

  it('reads "unless … pays"', () => {
    expect(readEffect('Counter target spell unless its controller pays {1}')).toEqual({
      kind: 'unless_pays', who: 'controller_of_target', costs: [{ kind: 'mana', mana: '{1}' }],
      effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }],
    });
  });

  it('reads tutors to hand, battlefield, graveyard and the top of the library', () => {
    expect(readEffect('Search your library for a card, then shuffle and put that card on top')).toEqual(
      expect.objectContaining({ kind: 'search_library', who: 'you', to: 'library_top' }),
    );
    expect(readEffect('Search your library for an artifact or enchantment card, reveal it, then shuffle and put that card on top')).toEqual(
      expect.objectContaining({ to: 'library_top', reveal: true, what: expect.objectContaining({ anyTypes: ['artifact', 'enchantment'] }) }),
    );
    expect(readEffect('Search your library for up to three creature cards, put them into your graveyard, then shuffle')).toEqual(
      expect.objectContaining({ to: 'graveyard', what: expect.objectContaining({ count: 3, types: ['creature'] }) }),
    );
    expect(readEffect('Search your library for a Plains, Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle')).toEqual(
      expect.objectContaining({ to: 'battlefield', tapped: true, what: expect.objectContaining({ subtypes: ['Plains', 'Island', 'Swamp', 'Mountain'] }) }),
    );
    expect(
      readEffect('Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle'),
    ).toEqual(expect.objectContaining({ to: 'battlefield', tapped: true, restTo: 'hand', reveal: true }));
    // Another player searching: optional, and theirs.
    expect(
      readEffects('Destroy target permanent. Its controller may search their library for a basic land card, put it onto the battlefield, then shuffle.').effects[1],
    ).toEqual(expect.objectContaining({ kind: 'search_library', who: 'controller_of_target', optional: true, to: 'battlefield' }));
    // A restriction the reader doesn't know is not dropped.
    expect(readEffect('Search your library for a card with a strange property, put it into your hand, then shuffle')).toBeNull();
  });

  it('reads lands that copy what other lands could produce, and mana with a spending restriction', () => {
    expect(readEffect('Add one mana of any color that a land an opponent controls could produce')).toEqual({
      kind: 'add_mana', produces: [], amount: 1, choice: 'opponent_lands_could_produce',
    });
    const [a] = abilities('{T}: Add one mana of any color. Spend this mana only to cast a legendary spell.', 'Land');
    expect(a).toEqual(expect.objectContaining({ isManaAbility: true, effects: [expect.objectContaining({ spendOn: [{ quantifier: 'a', noun: 'spell', supertypes: ['legendary'] }] })] }));
  });
});

describe('whole-line statics and replacements', () => {
  it('reads the common statics', () => {
    expect(abilities('You have no maximum hand size.')).toEqual([{ kind: 'static', effect: { kind: 'no_max_hand_size', who: 'you' } }]);
    expect(abilities('You may play two additional lands on each of your turns.')).toEqual([
      { kind: 'static', effect: { kind: 'extra_land', who: 'you', amount: 2 } },
    ]);
    expect(abilities('Black spells you cast cost {1} less to cast.')).toEqual([
      { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', colors: ['black'] }, delta: '-{1}', who: 'you' } },
    ]);
    expect(abilities('If you control a commander, you may cast this spell without paying its mana cost.', 'Instant')[0]).toEqual(
      expect.objectContaining({ kind: 'static', effect: expect.objectContaining({ kind: 'alt_cost', costs: 'free' }) }),
    );
    expect(abilities('Equipped creature gets +1/+1 and has trample and lifelink.', 'Artifact — Equipment')).toEqual([
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: 1, toughness: 1, layer: '7c' } },
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'equipped', types: ['creature'] }, keywords: ['trample', 'lifelink'], layer: '6' } },
    ]);
  });

  it('reads abilities given in quotes', () => {
    const [a] = abilities('Lands you control have "{T}: Add one mana of any color."', 'Artifact');
    expect(a).toEqual({
      kind: 'static',
      effect: {
        kind: 'grant_all', what: { quantifier: 'each', types: ['land'], controller: 'you' }, keywords: [], layer: '6',
        abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'any_color' }], isManaAbility: true }],
      },
    });
  });

  it('reads lands that enter tapped unless you pay or reveal', () => {
    expect(abilities("As this land enters, you may pay 2 life. If you don't, it enters tapped.", 'Land')).toEqual([
      { kind: 'replacement', effect: { kind: 'enters_tapped', unlessPays: [{ kind: 'pay_life', amount: 2 }] } },
    ]);
    expect(abilities("As this land enters, you may reveal a Forest or Plains card from your hand. If you don't, this land enters tapped.", 'Land')).toEqual([
      {
        kind: 'replacement',
        effect: {
          kind: 'enters_tapped',
          unlessPays: [{ kind: 'reveal', what: { quantifier: 'a', noun: 'card', subtypes: ['Forest', 'Plains'], zone: 'hand', controller: 'you' } }],
        },
      },
    ]);
  });

  it('reads token and counter doublers and "choose a creature type"', () => {
    expect(abilities('If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.')).toEqual([
      { kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', factor: 2, who: 'you' } },
    ]);
    expect(
      abilities('If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.'),
    ).toEqual([
      { kind: 'replacement', effect: { kind: 'multiply', what: 'counters', counter: '+1/+1', filter: { quantifier: 'a', types: ['creature'], controller: 'you' }, plus: 1 } },
    ]);
    expect(abilities('As this artifact enters, choose a creature type.', 'Artifact')).toEqual([
      { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'creature_type' } },
    ]);
  });
});

describe('triggers and activated abilities', () => {
  it('reads "enters or attacks", once-per-turn, cast-or-copy and second-spell triggers', () => {
    const [a] = abilities('Whenever this creature enters or attacks, draw a card.');
    expect(a).toEqual(expect.objectContaining({
      event: { on: 'any_of', events: [{ on: 'enters', what: { quantifier: 'this' } }, { on: 'attacks', what: { quantifier: 'this' } }] },
    }));
    const [b] = abilities('Whenever you cast or copy an instant or sorcery spell, create a Treasure token.');
    expect(b).toEqual(expect.objectContaining({ event: { on: 'cast', what: { quantifier: 'a', noun: 'spell', anyTypes: ['instant', 'sorcery'] }, who: 'you', orCopy: true } }));
    const [c] = abilities('Whenever a player casts their second spell each turn, you lose 1 life.');
    expect(c).toEqual(expect.objectContaining({ event: expect.objectContaining({ on: 'cast', who: 'any', nth: 2 }) }));
    const [d] = abilities('Whenever a creature you control dies, draw a card. This ability triggers only once each turn.');
    expect(d).toEqual(expect.objectContaining({ oncePerTurn: true, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }));
  });

  it('reads activation restrictions, hand-activated abilities and cost reductions', () => {
    const [a] = abilities('{T}: Add {C}{C}. Activate only if you control five or more lands.', 'Land');
    expect(a).toEqual(expect.objectContaining({
      isManaAbility: true,
      restriction: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['land'] }, atLeast: 5 },
    }));
    const [b] = abilities('{3}{U}, Discard this card: Draw a card. This ability costs {1} less to activate for each legendary creature you control.', 'Land');
    expect(b).toEqual(expect.objectContaining({ zone: 'hand', costChange: expect.objectContaining({ delta: '-{1}' }) }));
    expect(readCondition('you control a Swamp or a Mountain')).toEqual({
      kind: 'controls', who: 'you', what: { quantifier: 'a', subtypes: ['Swamp', 'Mountain'] }, atLeast: 1,
    });
    // An unknown condition stays as words for a person to judge.
    expect(readCondition('you attacked with two or more creatures this turn')).toBe('you attacked with two or more creatures this turn');
  });

  it('marks a card complete only when nothing is left unparsed', () => {
    expect(isComplete(card('A', 'Whenever this creature or another creature dies, target player loses 1 life and you gain 1 life.'))).toBe(true);
    expect(isComplete(card('B', 'Whenever this creature dies, exchange control of two target creatures.'))).toBe(false);
  });
});

describe('after the first reader audit', () => {
  it('"another" and "nontoken" are data, so the card itself and tokens are left out', () => {
    expect(readObject('another nontoken creature you control')).toEqual({ quantifier: 'another', types: ['creature'], is: ['nontoken'], controller: 'you' });
    expect(readObject('target legendary creature')).toEqual({ quantifier: 'target', types: ['creature'], supertypes: ['legendary'] });
    expect(readObject('each tapped land')).toEqual({ quantifier: 'each', types: ['land'], is: ['tapped'] });
  });

  it('a tutor says that the library is shuffled', () => {
    expect(readEffect('Search your library for a basic land card, put it onto the battlefield tapped, then shuffle')).toEqual({
      kind: 'search_library', who: 'you', shuffle: true, to: 'battlefield', tapped: true,
      what: { quantifier: 'a', count: 1, noun: 'card', zone: 'library', controller: 'you', supertypes: ['basic'], types: ['land'] },
    });
  });

  it('an instant or sorcery is one spell, with its additional cost attached', () => {
    const a = abilities('As an additional cost to cast this spell, discard a card.\nDraw two cards.\nCreate a Treasure token.', 'Sorcery');
    expect(a).toEqual([
      {
        kind: 'spell', additionalCosts: [{ kind: 'discard', amount: 1 }],
        effects: [{ kind: 'draw', who: 'you', amount: 2 }, { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }],
      },
    ]);
  });

  it('a mana ability with a rider is still a mana ability; one with a target is not (605.1a)', () => {
    const [pain] = abilities('{T}: Add {W} or {B}. This land deals 1 damage to you.', 'Land');
    expect(pain).toEqual(expect.objectContaining({ isManaAbility: true }));
    const [aimed] = abilities('{T}: Add {R}. This land deals 1 damage to target creature.', 'Land');
    expect(aimed).toEqual(expect.objectContaining({ isManaAbility: false }));
  });

  it('"can\'t be countered" on the card itself works from the stack', () => {
    expect(abilities("This spell can't be countered.")).toEqual([
      { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_countered' }, zone: 'stack' },
    ]);
  });

  it('anything left in words keeps the card from counting as understood', () => {
    // A condition the reader can structure.
    expect(isComplete(card('L1', 'This land enters tapped unless you control two or more other lands.', 'Land'))).toBe(true);
    expect(abilities('This land enters tapped unless you control two or fewer other lands.', 'Land')).toEqual([
      { kind: 'replacement', effect: { kind: 'enters_tapped', unless: { kind: 'controls', who: 'you', what: { quantifier: 'another', types: ['land'] }, fewerThan: 3 } } },
    ]);
    // One it can only repeat.
    expect(isComplete(card('L2', 'This land enters tapped unless a player has 13 or less life.', 'Land'))).toBe(false);
    // A keyword whose cost is an action, not mana.
    const kw = { keywords: keywordMatcher(['Flashback']) };
    expect(isComplete(readCard({ oracle_id: 'f', name: 'F', oracle_text: 'Draw a card.\nFlashback—Sacrifice three creatures.', type_line: 'Sorcery' }, kw))).toBe(false);
    expect(isComplete(readCard({ oracle_id: 'g', name: 'G', oracle_text: 'Draw a card.\nFlashback {2}{U}', type_line: 'Sorcery' }, kw))).toBe(true);
  });
});
