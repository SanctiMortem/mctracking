/**
 * Reader fixes from the deck-card review: each case is made-up card text with the wording that was
 * misread. A reading must be exact or stay in the card's words.
 */
import { readCard, readEffects, readObject } from '@/rules/behaviour/read';
import type { Ability, Effect } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = {
  keywords: keywordMatcher(['Flying', 'Haste', 'Ward', 'Equip', 'Deathtouch', 'Lifelink', 'Trample', 'Spree', 'Flashback', 'Vigilance', 'First strike']),
  keywordRules: new Map([['flying', '702.9'], ['spree', '702.172']]),
};
const card = (name: string, oracle_text: string, type_line = 'Creature — Test') => readCard({ oracle_id: `id-${name}`, name, oracle_text, type_line }, ctx);
const abilities = (name: string, text: string, type?: string): Ability[] => card(name, text, type).faces[0].abilities;
const spell = (text: string, name = 'Test Spell'): Effect[] => {
  const a = abilities(name, text, 'Sorcery').find((x) => x.kind === 'spell');
  return a && a.kind === 'spell' ? a.effects : [];
};
const unparsed = (v: unknown) => JSON.stringify(v).includes('"unparsed"');

describe('signs', () => {
  it('keeps the minus sign on -X/-X', () => {
    expect(spell('All creatures get -X/-X until end of turn.')).toEqual([
      { kind: 'pump', what: { quantifier: 'each', types: ['creature'] }, power: { multiply: 'X', by: -1 }, toughness: { multiply: 'X', by: -1 }, duration: 'end_of_turn' },
    ]);
    expect(readEffects('Target creature gets +X/-X until end of turn').effects[0]).toMatchObject({ power: 'X', toughness: { multiply: 'X', by: -1 } });
    expect(readEffects('Target creature gets +X/+X until end of turn').effects[0]).toMatchObject({ power: 'X', toughness: 'X' });
  });
});

describe('"it" is the last object named', () => {
  it('is the target of the effect before, in an activated ability', () => {
    const [a] = abilities('Wanderer', '+1: Put a +1/+1 counter on up to one target creature. It gains first strike until end of turn.', 'Legendary Planeswalker — Test');
    expect(a).toMatchObject({ kind: 'activated', effects: [{ kind: 'add_counters' }, { kind: 'grant', what: { quantifier: 'that' }, keywords: ['first strike'] }] });
  });

  it('is the object a trigger is about, when that is not the card', () => {
    const [a] = abilities('Den Mother', 'Whenever another nontoken creature you control enters, put a +1/+1 counter on it. It gains haste until end of turn.');
    expect(a).toMatchObject({ effects: [{ kind: 'add_counters', what: { quantifier: 'that' } }, { kind: 'grant', what: { quantifier: 'that' } }] });
  });

  it('is the card when the trigger is about the card, or the card was just named', () => {
    const [a] = abilities('Lone Wolf', 'Whenever this creature attacks, it gets +2/+0 until end of turn.');
    expect(a).toMatchObject({ effects: [{ kind: 'pump', what: { quantifier: 'this' } }] });
    const [b] = abilities('Shell Cannon', "Whenever this creature or another artifact you control enters, put a +1/+1 counter on this creature. It can't be blocked this turn.");
    expect(b).toMatchObject({ effects: [{ kind: 'add_counters', what: { quantifier: 'this' } }, { kind: 'rule', rule: { what: { quantifier: 'this' } } }] });
  });

  it('carries through "where X is its power"', () => {
    const [a] = abilities('Rail Boss', 'Whenever another creature you control enters, put X +1/+1 counters on it, where X is its power.');
    expect(a).toMatchObject({ effects: [{ kind: 'add_counters', what: { quantifier: 'that' }, amount: { stat: 'power', of: { quantifier: 'that' } } }] });
    const [b] = abilities('Old Priest', 'When this creature dies, create X 1/1 white Bat creature tokens with lifelink, where X is its power.');
    expect(b).toMatchObject({ effects: [{ kind: 'create_token', amount: { stat: 'power', of: { quantifier: 'this' } }, token: { keywords: ['lifelink'] } }] });
  });
});

describe('object phrases', () => {
  it('"permanent card" excludes instants and sorceries', () => {
    expect(readObject('target permanent card with mana value 3 or less from your graveyard')).toEqual({
      quantifier: 'target', noun: 'card', notTypes: ['instant', 'sorcery'], zone: 'graveyard', controller: 'you', stat: { stat: 'mana_value', op: '<=', value: 3 },
    });
  });

  it('"face-down" is a state, not a subtype', () => {
    const [a] = abilities('Veil', 'Face-down creature spells you cast cost {1} less to cast.', 'Enchantment');
    expect(a).toEqual({ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', is: ['face_down'], types: ['creature'], noun: 'spell' }, delta: '-{1}', who: 'you' } });
  });
});

describe('tokens', () => {
  it('a token name is its subtypes: card types before "creature" are types', () => {
    expect(spell('Create X 1/1 green Grove Sprite land creature tokens.')).toEqual([
      { kind: 'create_token', who: 'you', amount: 'X', token: { name: 'Grove Sprite', power: '1', toughness: '1', colors: ['green'], types: ['land', 'creature', 'Grove', 'Sprite'] } },
    ]);
  });

  it('does not take a trailing clause for a keyword', () => {
    expect(unparsed(spell('Create a 2/2 green Bug creature token with reach as long as you control a Swamp.'))).toBe(true);
    expect(spell('Create X 1/1 white Bird creature tokens with flying, where X is your life total.')).toEqual([
      { kind: 'create_token', who: 'you', amount: { ref: 'life_total', of: 'you' }, token: { name: 'Bird', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Bird'], keywords: ['flying'] } },
    ]);
  });
});

describe('"each player may"', () => {
  it('gives every player the choice, and only those who take it draw', () => {
    const effects = spell('Each player may discard their hand and draw five cards. Then Test Spell deals 5 damage to each opponent who discarded their hand this way.');
    expect(effects[0]).toEqual({
      kind: 'for_each', of: 'each_player',
      effects: [{ kind: 'may', who: 'that_player', effects: [{ kind: 'discard', who: 'that_player', amount: 'hand' }, { kind: 'draw', who: 'that_player', amount: 5 }] }],
    });
    // The damage depends on who discarded: not expressible, so it stays in words.
    expect(effects[1].kind).toBe('unparsed');
    expect(effects).toHaveLength(2);
  });
});

describe('X defined by "where X is"', () => {
  it('leaves every sentence that uses X in words when the definition is not understood', () => {
    const effects = readEffects('Draw X cards, then you may put up to X land cards from your hand onto the battlefield tapped, where X is the number of other creatures you control with a Widget attached to them.').effects;
    expect(effects).toHaveLength(1);
    expect(effects[0].kind).toBe('unparsed');
    const two = readEffects('You gain 2 life. Draw X cards, where X is the number of times you have blinked this game.').effects;
    expect(two).toEqual([{ kind: 'gain_life', who: 'you', amount: 2 }, { kind: 'unparsed', text: 'Draw X cards, where X is the number of times you have blinked this game.' }]);
  });

  it('puts the amount in when it is understood, also across "and"', () => {
    expect(readEffects('Each opponent loses X life and you gain X life, where X is the number of Zombies you control.').effects).toEqual([
      { kind: 'lose_life', who: 'each_opponent', amount: { countOf: { quantifier: 'each', controller: 'you', subtypes: ['Zombie'] } } },
      { kind: 'gain_life', who: 'you', amount: { countOf: { quantifier: 'each', controller: 'you', subtypes: ['Zombie'] } } },
    ]);
  });
});

describe('split permanents and adventures', () => {
  it('reads each half of a Room as its own face, with no "//" ability', () => {
    const b = card('Quiet Study // Locked Vault', 'Other permanents you control have hexproof.\n(You may cast either half.)\n//\nCreatures you control get +1/+1.\n(You may cast either half.)', 'Enchantment — Room // Enchantment — Room');
    expect(b.faces.map((f) => f.name)).toEqual(['Quiet Study', 'Locked Vault']);
    expect(b.faces[0].abilities).toEqual([{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'another_each', controller: 'you', noun: 'permanent' }, keywords: ['hexproof'], layer: '6' } }]);
    expect(b.faces[1].abilities).toEqual([{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', controller: 'you', types: ['creature'] }, power: 1, toughness: 1, layer: '7c' } }]);
  });

  it('reads an adventure as a permanent face and a spell face', () => {
    const b = card('Grim Rider // Quick End', 'Lifelink\n//\nDestroy target creature. You lose 2 life.', 'Creature — Knight // Instant — Adventure');
    expect(b.faces[0].abilities).toEqual([{ kind: 'keyword', name: 'lifelink' }]);
    expect(b.faces[1].abilities).toEqual([{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }, { kind: 'lose_life', who: 'you', amount: 2 }] }]);
  });
});

describe('spree', () => {
  it('reads "+ {cost} — effect" lines as modes with their costs', () => {
    const a = abilities('Big Job', 'Spree\n+ {2}{R} — Untap all creatures you control.\n+ {2} — Creatures you control get +1/+0 and gain first strike until end of turn.\n+ {R} — Draw a card.', 'Instant');
    expect(a[0]).toMatchObject({ kind: 'keyword', name: 'spree' });
    expect(a[1]).toEqual({
      kind: 'spell',
      effects: [{
        kind: 'choose_modes', min: 1, max: 3, modeCosts: ['{2}{R}', '{2}', '{R}'],
        modes: [
          [{ kind: 'untap', what: { quantifier: 'each', controller: 'you', types: ['creature'] } }],
          [
            { kind: 'pump', what: { quantifier: 'each', controller: 'you', types: ['creature'] }, power: 1, toughness: 0, duration: 'end_of_turn' },
            { kind: 'grant', what: { quantifier: 'each', controller: 'you', types: ['creature'] }, keywords: ['first strike'], duration: 'end_of_turn' },
          ],
          [{ kind: 'draw', who: 'you', amount: 1 }],
        ],
      }],
    });
  });
});

describe("the card's short name", () => {
  it('a legendary "Name the Title" is also called "Name", and "him"/"her"', () => {
    const [a] = abilities('Zorn the Unending', '{5}{U}: Put a +1/+1 counter on Zorn. Take an extra turn after this one.', 'Legendary Creature — Human');
    expect(a).toMatchObject({ kind: 'activated', effects: [{ kind: 'add_counters', what: { quantifier: 'this' }, counter: '+1/+1', amount: 1 }, { kind: 'extra_turn', who: 'you' }] });
    const [b] = abilities('Owl Sage, Keeper', 'When Owl Sage enters, put two +1/+1 counters on him.', 'Legendary Creature — Bird');
    expect(b).toMatchObject({ effects: [{ kind: 'add_counters', what: { quantifier: 'this' }, amount: 2 }] });
  });

  it('does not shorten the name of a card that is not legendary', () => {
    const [a] = abilities('Wolf the Hunter', 'Whenever a Wolf you control attacks, draw a card.');
    expect(a).toMatchObject({ kind: 'triggered', event: { on: 'attacks', what: { subtypes: ['Wolf'] } } });
  });
});

describe('filter lands', () => {
  it('reads "Add {A}{A}, {A}{B}, or {B}{B}" as two mana in any combination of the two', () => {
    const [a] = abilities('Misty Cliffs', '{U/R}, {T}: Add {U}{U}, {U}{R}, or {R}{R}.', 'Land');
    expect(a).toMatchObject({ kind: 'activated', isManaAbility: true, effects: [{ kind: 'add_mana', produces: ['{U}', '{R}'], amount: 2, choice: 'any_combination' }] });
  });
});
