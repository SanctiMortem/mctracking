/**
 * Reader lessons from the three decks added after the last review (goad, gods): wordings that will
 * come back on other cards. Each case is made-up card text; a reading is exact or stays in words.
 */
import { readCard, readObject } from '@/rules/behaviour/read';
import type { Ability, Effect } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = {
  keywords: keywordMatcher(['Flying', 'Haste', 'Vigilance', 'Indestructible', 'Enchant', 'Menace', 'First strike']),
  keywordRules: new Map([['indestructible', '702.12']]),
};
const abilities = (name: string, oracle_text: string, type_line = 'Creature — Test'): Ability[] => readCard({ oracle_id: `id-${name}`, name, oracle_text, type_line }, ctx).faces[0].abilities;
const spell = (text: string): Effect[] => {
  const a = abilities('Test Spell', text, 'Instant').find((x) => x.kind === 'spell');
  return a && a.kind === 'spell' ? a.effects : [];
};
const loose = (v: unknown) => JSON.stringify(v).includes('"unparsed"');

describe('devotion (700.5)', () => {
  it('"as long as your devotion to X (and Y) is less than N, this isn\'t a creature"', () => {
    const one = abilities('Test God', 'Indestructible\nAs long as your devotion to green is less than five, Test God isn\'t a creature.', 'Legendary Enchantment Creature — God');
    expect(one[1]).toEqual({ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'this' }, removeTypes: ['creature'], layer: '4' }, condition: { kind: 'compare', left: { devotion: ['green'] }, op: '<', right: 5 } });
    const two = abilities('Twin God', 'As long as your devotion to white and black is less than seven, Twin God isn\'t a creature.', 'Legendary Enchantment Creature — God');
    expect(two[0]).toMatchObject({ kind: 'static', condition: { left: { devotion: ['white', 'black'] }, op: '<', right: 7 } });
  });
});

describe('goad (701.15)', () => {
  it('"goad each creature target player controls": the player is the target', () => {
    const [a] = abilities('Rager', 'Landfall — Whenever a land you control enters, goad each creature target player controls.');
    expect(a).toMatchObject({ kind: 'triggered', effects: [{ kind: 'keyword_action', name: 'goad', what: { quantifier: 'each', types: ['creature'], controller: 'target_player' } }] });
    expect(loose(a)).toBe(false);
  });

  it('"goad all suspected creatures", "goaded creatures your opponents control can\'t block"', () => {
    expect(readObject('all suspected creatures')).toEqual({ quantifier: 'each', types: ['creature'], is: ['suspected'] });
    const [a] = abilities('Imp', 'Goaded creatures your opponents control can\'t block.');
    expect(a).toEqual({ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'opponent', is: ['goaded'] }, action: 'block' } });
  });

  it('"enchanted creature gets +2/+2 and is goaded": a boost and a lasting goad', () => {
    const got = abilities('Lure', 'Enchant creature\nEnchanted creature gets +2/+2 and is goaded.', 'Enchantment — Aura');
    expect(got.slice(1)).toEqual([
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 2, toughness: 2, layer: '7c' } },
      { kind: 'static', effect: { kind: 'goaded', what: { quantifier: 'enchanted', types: ['creature'] } } },
    ]);
  });

  it('"whenever a goaded creature attacks"', () => {
    const [a] = abilities('Ancestor', 'Whenever a goaded creature attacks, it deals 1 damage to its controller.');
    expect(a).toMatchObject({ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], is: ['goaded'] } } });
  });
});

describe('"all creatures target player controls"', () => {
  it('tap them: the player is the target', () => {
    expect(spell('Tap all creatures target player controls.')).toEqual([{ kind: 'tap', what: { quantifier: 'each', types: ['creature'], controller: 'target_player' } }]);
  });
});

describe('statics under a condition the engine can count', () => {
  it('"can\'t attack or block unless you control at least three other creatures"', () => {
    const got = abilities('True God', 'True God can\'t attack or block unless you control at least three other creatures.');
    const unless = { kind: 'not', of: { kind: 'controls', who: 'you', what: { quantifier: 'another', types: ['creature'] }, atLeast: 3 } };
    expect(got).toEqual([
      { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'attack' }, condition: unless },
      { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'block' }, condition: unless },
    ]);
  });

  it('"as long as you have one or fewer cards in hand, this has vigilance and haste"', () => {
    const [a] = abilities('Duo', 'As long as you have one or fewer cards in hand, Duo has vigilance and haste.');
    expect(a).toEqual({ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['vigilance', 'haste'], layer: '6' }, condition: { kind: 'compare', left: { ref: 'cards_in_hand' }, op: '<=', right: 1 } });
  });

  it('"this has indestructible as long as there are four or more historic cards in your graveyard"', () => {
    const [a] = abilities('Allfather', 'Allfather has indestructible as long as there are four or more historic cards in your graveyard.');
    expect(a).toEqual({ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['indestructible'], layer: '6' },
      condition: { kind: 'compare', left: { countOf: { quantifier: 'each', noun: 'card', is: ['historic'], zone: 'graveyard', controller: 'you' } }, op: '>=', right: 4 } });
  });

  it('a condition the reader can\'t read keeps the line in words', () => {
    const [a] = abilities('Mystery', 'As long as the moon is full, Mystery has flying.');
    expect(a.kind).toBe('unparsed');
  });
});

describe('costs', () => {
  it('"{T}, Mill a card:" is a cost', () => {
    const [a] = abilities('Miller', '{T}, Mill a card: Draw a card.');
    expect(a).toMatchObject({ kind: 'activated', costs: [{ kind: 'tap' }, { kind: 'mill', amount: 1 }] });
  });
});
