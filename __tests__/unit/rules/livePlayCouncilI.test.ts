/**
 * Play council (docs/PLAY_COUNCIL.md), game 1013: "if a triggered ability of a legendary creature you
 * control triggers, it triggers an additional time" doubles only the abilities of those permanents.
 * Made-up cards; records are given directly.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, etb, life, names, notes, rec, settle, spell, table, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Chronicle: ['Enchantment', '', undefined, 3],
  Hero: ['Legendary Creature — Human', '', ['2', '2'], 2],
  Scout: ['Creature — Human', '', ['2', '2'], 2],
  Surge: ['Instant', '', undefined, 2],
  Snipe: ['Instant', '', undefined, 1],
};
const gain: Effect = { kind: 'gain_life', who: 'you', amount: 2 } as Effect;
const RECORDS: Record<string, CardBehaviour> = {
  Chronicle: rec('Chronicle', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'triggers', plus: 1, filter: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' } } } as unknown as Ability]),
  Hero: rec('Hero', [etb([gain])]),
  Scout: rec('Scout', [etb([gain])]),
  // "You may cast a spell from your hand without paying its mana cost."
  Surge: spell('Surge', [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'spell', zone: 'hand', controller: 'you' }, mode: 'cast', optional: true } as Effect]),
  // "Destroy target creature."
  Snipe: spell('Snipe', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } } as Effect]),
};

describe('PC-64: "a triggered ability of a legendary creature you control triggers an additional time" leaves other permanents\' abilities alone (603.2d)', () => {
  const play = (card: string) => {
    const g = table(CARDS, [[card, 'Chronicle'], []], RECORDS);
    g.put(0, 'Chronicle');
    g.act({ kind: 'start' });
    const before = life(g)[0];
    cast(g, card);
    settle(g);
    return life(g)[0] - before;
  };

  it("the legendary creature's enters ability triggers twice", () => {
    expect(play('Hero')).toBe(4);
  });

  it("a nonlegendary creature's enters ability triggers once", () => {
    expect(play('Scout')).toBe(2);
  });
});

describe('PC-67: a card from the hand that an effect lets you cast, and that can\'t be cast after all, stays hidden (601.2c, 400.2)', () => {
  it('the note says it is not cast without naming it; the card is still in the hand', () => {
    const g = table(CARDS, [['Surge', 'Snipe'], []], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Surge');
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question?.kind).toBe('choose_objects');
    g.act({ kind: 'answer', seat: 0, answer: [g.hand('Snipe')] as never });
    settle(g);
    expect(names(g, 'hand')).toContain('Snipe');
    expect(notes(g)).toMatch(/Gabo's card isn't cast: no legal target for it \(601\.2c\)/);
    expect(notes(g)).not.toMatch(/Snipe/);
  });
});
