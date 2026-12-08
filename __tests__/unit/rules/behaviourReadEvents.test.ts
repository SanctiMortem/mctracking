/**
 * The reader's trigger, condition and amount wordings for the events and amounts the vocabulary
 * gained (docs/ENGINE_VOCAB_GAPS.md 2.3, 2.4). Made-up card text with the same wording as the
 * cards that need it; a reading is exact or stays in the card's words.
 */
import { readCard, readCondition, readObject } from '@/rules/behaviour/read';
import type { Ability } from '@/rules/behaviour/types';
import { validateFaces } from '@/rules/behaviour/validate';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = { keywords: keywordMatcher(['Flying', 'Haste', 'Vigilance', 'Flash']), keywordRules: new Map([['flying', '702.9']]) };
const abilities = (text: string, type = 'Creature — Test'): Ability[] => {
  const b = readCard({ oracle_id: 'id-test', name: 'Test Card', oracle_text: text, type_line: type }, ctx);
  expect(validateFaces(b.faces)).toEqual([]);
  return b.faces[0].abilities;
};
const trigger = (text: string, type?: string) => { const a = abilities(text, type)[0]; if (a.kind !== 'triggered') throw new Error(`not a trigger: ${JSON.stringify(a)}`); return a; };

describe('trigger events', () => {
  it('"is put into the command zone from anywhere" and "dies or is put into the command zone"', () => {
    expect(trigger('Whenever your commander is put into the command zone from anywhere, you gain 1 life.', 'Enchantment').event)
      .toEqual({ on: 'put_into_command_zone', what: { quantifier: 'a', is: ['commander'], owner: 'you' }, from: 'anywhere' });
    const t = trigger('Whenever a creature you control dies or is put into the command zone, if it had one or more +1/+1 counters on it, you gain 1 life.');
    expect(t.event).toEqual({ on: 'any_of', events: [
      { on: 'dies', what: { quantifier: 'a', controller: 'you', types: ['creature'] } },
      { on: 'put_into_command_zone', what: { quantifier: 'a', controller: 'you', types: ['creature'] }, from: 'battlefield' },
    ] });
    expect(t.condition).toEqual({ kind: 'compare', left: { counters: '+1/+1', on: { quantifier: 'that' } }, op: '>=', right: 1 });
  });

  it('"is dealt noncombat damage" / "is dealt combat damage" / "is dealt damage"', () => {
    expect(trigger('Whenever Test Card is dealt noncombat damage, you gain 1 life.').event).toEqual({ on: 'dealt_damage', what: { quantifier: 'this' }, combat: false });
    expect(trigger('Whenever Test Card is dealt combat damage, you gain 1 life.').event).toEqual({ on: 'dealt_damage', what: { quantifier: 'this' }, combat: true });
    expect(trigger('Whenever Test Card is dealt damage, you gain 1 life.').event).toEqual({ on: 'dealt_damage', what: { quantifier: 'this' } });
  });

  it('"an opponent searches their library"', () => {
    expect(trigger('Whenever an opponent searches their library, draw a card.').event).toEqual({ on: 'searches_library', who: 'opponent' });
    expect(trigger('Whenever a player searches their library, draw a card.').event).toEqual({ on: 'searches_library', who: 'any' });
  });

  it('"attacks a player and isn\'t blocked"', () => {
    expect(trigger("Whenever Test Card attacks a player and isn't blocked, you gain 1 life.").event).toEqual({ on: 'becomes_unblocked', what: { quantifier: 'this' }, attacking: 'player' });
    expect(trigger("Whenever Test Card attacks and isn't blocked, you gain 1 life.").event).toEqual({ on: 'becomes_unblocked', what: { quantifier: 'this' } });
  });

  it('"one or more non-Toy creatures you control attack a player": once per player attacked', () => {
    expect(trigger('Whenever one or more non-Toy creatures you control attack a player, you gain 1 life.', 'Enchantment').event).toEqual({
      on: 'attacks', what: { quantifier: 'one_or_more', controller: 'you', notSubtypes: ['Toy'], types: ['creature'] }, target: 'player', perPlayerAttacked: true,
    });
    // Without "a player" it stays one trigger for the whole attack.
    expect(trigger('Whenever one or more Dragons you control attack, you gain 1 life.', 'Enchantment').event).toMatchObject({ on: 'attacks', what: { quantifier: 'one_or_more' } });
    expect(trigger('Whenever one or more Dragons you control attack, you gain 1 life.', 'Enchantment').event).not.toHaveProperty('perPlayerAttacked');
  });

  it('"enters from anywhere other than your hand or you cast a spell from anywhere other than your hand"', () => {
    expect(trigger('Whenever a land you control enters from anywhere other than your hand or you cast a spell from anywhere other than your hand, you gain 1 life.', 'Enchantment').event).toEqual({ on: 'any_of', events: [
      { on: 'enters', what: { quantifier: 'a', controller: 'you', types: ['land'] }, notFrom: 'hand' },
      { on: 'cast', what: { quantifier: 'a', noun: 'spell', notCastFrom: ['hand'] }, who: 'you' },
    ] });
  });

  it('"a mana ability of this creature resolves", once each turn', () => {
    const t = trigger('Whenever a mana ability of this creature resolves, you gain 1 life. This ability triggers only once each turn.');
    expect(t.event).toEqual({ on: 'mana_ability_resolves', what: { quantifier: 'this' } });
    expect(t.oncePerTurn).toBe(true);
  });

  it('"attacks while …": the condition is checked only as it triggers', () => {
    const t = trigger('Whenever this creature attacks while you control a creature with power 4 or greater, you gain 1 life.');
    expect(t.event).toEqual({ on: 'attacks', what: { quantifier: 'this' } });
    expect(t.conditionOnTrigger).toBe(true);
    expect(t.condition).toMatchObject({ kind: 'controls', who: 'you', atLeast: 1 });
    // An intervening "if" is not that.
    expect(trigger('Whenever this creature attacks, if you control a creature with power 4 or greater, you gain 1 life.').conditionOnTrigger).toBeUndefined();
  });

  it('"enters during the declare attackers step"', () => {
    const t = trigger('When this artifact enters during the declare attackers step, you gain 1 life.', 'Artifact');
    expect(t.event).toEqual({ on: 'enters', what: { quantifier: 'this' } });
    expect(t.condition).toEqual({ kind: 'step', step: 'declare_attackers' });
    expect(t.conditionOnTrigger).toBe(true);
  });

  it('"whenever you cast a spell, if mana from a Treasure was spent to cast it": a fact about the spell cast', () => {
    const t = trigger('Whenever you cast a spell, if mana from a Treasure was spent to cast it, you gain 1 life.');
    expect(t.event).toEqual({ on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', manaSpentFrom: { quantifier: 'a', subtypes: ['Treasure'] } } });
    expect(t.condition).toBeUndefined();
  });
});

describe('conditions, amounts and filters', () => {
  it('"it\'s attacking the player with the most life or tied for most life"', () => {
    expect(readCondition("it's attacking the player with the most life or tied for most life")).toEqual({ kind: 'compare', left: { ref: 'life_total', of: 'that_player' }, op: '>=', right: { ref: 'greatest_life_total' } });
  });

  it('"it had no +1/+1 counters on it"', () => {
    expect(readCondition('it had no +1/+1 counters on it')).toEqual({ kind: 'compare', left: { counters: '+1/+1', on: { quantifier: 'that' } }, op: '==', right: 0 });
  });

  it('"Pay life equal to the number of colors in your commanders\' color identity" as a cost', () => {
    const a = abilities("{3}, {T}, Pay life equal to the number of colors in your commanders' color identity: Draw a card.", 'Land')[0];
    expect(a).toMatchObject({ kind: 'activated', costs: [{ kind: 'mana', mana: '{3}' }, { kind: 'tap' }, { kind: 'pay_life', amount: { ref: 'commander_identity_colors' } }] });
  });

  it('"face-up nontoken creatures you control", "your commander"', () => {
    expect(readObject('each face-up nontoken creature you control')).toMatchObject({ is: expect.arrayContaining(['face_up', 'nontoken']), types: ['creature'], controller: 'you' });
    expect(readObject('your commander')).toEqual({ quantifier: 'a', is: ['commander'], owner: 'you' });
  });
});
