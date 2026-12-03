import { normaliseSelf, readCard, readEffect, readEffects, readObject } from '@/rules/behaviour/read';
import { isComplete, type Ability } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = {
  keywords: keywordMatcher(['Flying', 'Haste', 'Ward', 'Equip', 'Deathtouch', 'Lifelink', 'Trample']),
  keywordRules: new Map([['flying', '702.9']]),
};
const card = (name: string, oracle_text: string, type_line = 'Creature — Test') =>
  readCard({ oracle_id: `id-${name}`, name, oracle_text, type_line }, ctx);
const abilities = (name: string, text: string, type?: string): Ability[] => card(name, text, type).faces[0].abilities;

describe('readObject', () => {
  it('reads targets, quantifiers, types and controllers', () => {
    expect(readObject('target creature')).toEqual({ quantifier: 'target', types: ['creature'] });
    expect(readObject('target nonland permanent an opponent controls')).toEqual({
      quantifier: 'target', noun: 'permanent', notTypes: ['land'], controller: 'opponent',
    });
    expect(readObject('target artifact or enchantment')).toEqual({ quantifier: 'target', anyTypes: ['artifact', 'enchantment'] });
    expect(readObject('up to two target creatures')).toEqual({ quantifier: 'up_to_target', count: 2, types: ['creature'] });
    expect(readObject('each creature you control')).toEqual({ quantifier: 'each', types: ['creature'], controller: 'you' });
    expect(readObject('target creature card from your graveyard')).toEqual({
      quantifier: 'target', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you',
    });
    expect(readObject('this')).toEqual({ quantifier: 'this' });
  });

  it('refuses phrases it does not fully understand', () => {
    expect(readObject('target creature that was dealt damage this turn')).toBeNull();
    expect(readObject('the chosen creature')).toBeNull();
  });
});

describe('readEffect', () => {
  it('reads the common effects', () => {
    expect(readEffect('Draw two cards.')).toEqual({ kind: 'draw', who: 'you', amount: 2 });
    expect(readEffect('this deals 3 damage to any target')).toEqual({ kind: 'damage', to: 'any_target', amount: 3 });
    expect(readEffect('Each opponent loses 1 life')).toEqual({ kind: 'lose_life', who: 'each_opponent', amount: 1 });
    expect(readEffect('Add {C}{C}')).toEqual({ kind: 'add_mana', produces: ['{C}', '{C}'] });
    expect(readEffect('Add {G} or {W}')).toEqual({ kind: 'add_mana', produces: ['{G}', '{W}'], choice: 'one_of' });
    expect(readEffect("Add one mana of any color in your commander's color identity")).toEqual({
      kind: 'add_mana', produces: [], amount: 1, choice: 'commander_identity',
    });
    expect(readEffect('Create two 1/1 white Soldier creature tokens with lifelink')).toEqual({
      kind: 'create_token', who: 'you', amount: 2,
      token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'], keywords: ['lifelink'] },
    });
    expect(readEffect('Its controller creates a Treasure token')).toEqual({
      kind: 'create_token', who: 'controller_of_target', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] },
    });
    expect(readEffect('Search your library for a basic land card, put it onto the battlefield tapped, then shuffle')).toEqual(
      expect.objectContaining({ kind: 'search_library', to: 'battlefield', tapped: true }),
    );
    expect(readEffect('Target creature gets +2/+0 until end of turn')).toEqual({
      kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 2, toughness: 0, duration: 'end_of_turn',
    });
  });

  it('splits several sentences and keeps "can\'t be regenerated" on the destroy', () => {
    expect(readEffects('Destroy all creatures. They can\'t be regenerated.').effects).toEqual([
      { kind: 'destroy', what: { quantifier: 'each', types: ['creature'] }, noRegenerate: true },
    ]);
    const { effects, optional } = readEffects('you may draw a card');
    expect(optional).toBe(true);
    expect(effects).toEqual([{ kind: 'draw', who: 'you', amount: 1 }]);
  });

  it('leaves what it cannot read as unparsed text, never a guess', () => {
    expect(readEffects('Exchange control of two target creatures.').effects).toEqual([
      { kind: 'unparsed', text: 'Exchange control of two target creatures.' },
    ]);
  });
});

describe('readCard', () => {
  it('Sol Ring: a mana ability', () => {
    const b = card('Sol Ring', '{T}: Add {C}{C}.', 'Artifact');
    expect(b.faces[0].abilities).toEqual([
      { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}', '{C}'] }], isManaAbility: true },
    ]);
    expect(isComplete(b)).toBe(true);
    expect(b).toEqual(expect.objectContaining({ source: 'reader', version: 1, schema: 1 }));
  });

  it('Blood Artist: a dies trigger, with "this creature" as self', () => {
    const [a, b] = abilities(
      'Blood Artist',
      'Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.',
    );
    expect(a).toEqual({
      kind: 'triggered',
      event: { on: 'dies', what: { quantifier: 'this_or_another', types: ['creature'] } },
      effects: [{ kind: 'lose_life', who: 'target_player', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }],
    });
    expect(b).toBeUndefined();
    const [z] = abilities('Zulaport', 'Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.');
    expect(z).toEqual({
      kind: 'triggered',
      event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], controller: 'you' } },
      effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }],
    });
  });

  it('keywords with rule numbers and parameters', () => {
    expect(abilities('Angel', 'Flying, lifelink\nWard {2}')).toEqual([
      { kind: 'keyword', name: 'flying', rule: '702.9' },
      { kind: 'keyword', name: 'lifelink' },
      { kind: 'keyword', name: 'ward', param: '{2}' },
    ]);
  });

  it('activated costs: sacrifice, pay life, sorcery timing', () => {
    const [a] = abilities('Altar', 'Sacrifice a creature: Add {C}{C}.', 'Artifact');
    expect(a).toEqual({
      kind: 'activated',
      costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }],
      effects: [{ kind: 'add_mana', produces: ['{C}', '{C}'] }],
      isManaAbility: true,
    });
    const [b] = abilities('Thing', '{2}, {T}, Pay 2 life: Draw a card. Activate only as a sorcery.', 'Artifact');
    expect(b).toEqual(expect.objectContaining({ kind: 'activated', timing: 'sorcery', isManaAbility: false }));
  });

  it('modal spells, anthems and enters-tapped lands', () => {
    const [m] = abilities('Charm', 'Choose one —\n• Destroy target artifact.\n• Draw a card.', 'Instant');
    expect(m).toEqual({
      kind: 'spell',
      effects: [{
        kind: 'choose_modes', min: 1, max: 1,
        modes: [[{ kind: 'destroy', what: { quantifier: 'target', types: ['artifact'] } }], [{ kind: 'draw', who: 'you', amount: 1 }]],
      }],
    });
    expect(abilities('Anthem', 'Creatures you control get +1/+1.', 'Enchantment')).toEqual([
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 1, toughness: 1, layer: '7c' } },
    ]);
    expect(abilities('Tapland', 'This land enters tapped.\n{T}: Add {U}.', 'Land')[0]).toEqual({
      kind: 'replacement', effect: { kind: 'enters_tapped' },
    });
  });

  it('reads each face of a double-faced card', () => {
    const b = readCard(
      { oracle_id: 'x', name: 'Front // Back', card_faces: [
        { name: 'Front', oracle_text: 'Draw a card.', type_line: 'Sorcery' },
        { name: 'Back', oracle_text: '{T}: Add {B}.', type_line: 'Land' },
      ] },
      ctx,
    );
    expect(b.faces.map((f) => f.abilities[0].kind)).toEqual(['spell', 'activated']);
  });

  it('normalises the card name and "this creature" to "this"', () => {
    expect(normaliseSelf('When Atraxa enters, this creature deals 1 damage.', 'Atraxa, Grand Unifier')).toBe(
      'When this enters, this deals 1 damage.',
    );
  });
});
