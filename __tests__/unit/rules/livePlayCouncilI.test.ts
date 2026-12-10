/**
 * Play council (docs/PLAY_COUNCIL.md), game 1013: "if a triggered ability of a legendary creature you
 * control triggers, it triggers an additional time" doubles only the abilities of those permanents.
 * Made-up cards; records are given directly.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, etb, life, names, notes, rec, settle, spell, table, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Chronicle: ['Enchantment', '', undefined, 3],
  Hero: ['Legendary Creature — Human', '', ['2', '2'], 2],
  Scout: ['Creature — Human', '', ['2', '2'], 2],
  Surge: ['Instant', '', undefined, 2],
  Snipe: ['Instant', '', undefined, 1],
  Singer: ['Creature — Bird', '', ['1', '1'], 2],
  Study: ['Sorcery', '', undefined, 3],
};
const gain: Effect = { kind: 'gain_life', who: 'you', amount: 2 } as Effect;
const RECORDS: Record<string, CardBehaviour> = {
  Chronicle: rec('Chronicle', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'triggers', plus: 1, filter: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' } } } as unknown as Ability]),
  Hero: rec('Hero', [etb([gain])]),
  Scout: rec('Scout', [etb([gain])]),
  // "You may cast a spell from your hand without paying its mana cost."
  Surge: spell('Surge', [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'spell', zone: 'hand', controller: 'you' }, mode: 'cast', optional: true } as Effect]),
  // "Draw two cards. You may cast a spell from your hand without paying its mana cost."
  Study: spell('Study', [{ kind: 'draw', who: 'you', amount: 2 } as Effect, { kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'spell', zone: 'hand', controller: 'you' }, mode: 'cast', optional: true } as Effect]),
  // "When this enters, put a tune counter on it. Then if there are two or more tune counters on it, you gain 5 life."
  Singer: rec('Singer', [etb([{ kind: 'add_counters', what: { quantifier: 'this' }, counter: 'tune', amount: 2 } as Effect, { kind: 'if', condition: { kind: 'compare', left: { counters: 'tune', on: { quantifier: 'this' } }, op: '>=', right: 2 }, then: [{ kind: 'gain_life', who: 'you', amount: 5 }] } as Effect])]),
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

describe('PC-71: "draw cards, then you may cast a spell from your hand": the cards just drawn are in the hand (608.2c)', () => {
  it('a card drawn by the same spell is offered for the free cast', () => {
    const g = table(CARDS, [['Study', 'Scout', 'Hero'], []], RECORDS);
    for (const n of ['Scout', 'Hero']) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.start = g.t;
    g.act({ kind: 'start' });
    cast(g, 'Study');
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question!;
    expect(q.kind === 'choose_objects' && q.among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Hero', 'Scout']);
  });
});

describe('PC-83: "put counters on this, then if there are N or more counters on it": the counters just put there count (608.2c, 608.2h)', () => {
  it('the condition is true in the same resolution, and nobody is asked', () => {
    const g = table(CARDS, [['Singer'], []], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Singer');
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(life(g)[0]).toBe(45);
    expect(asked).toEqual([]);
  });
});
