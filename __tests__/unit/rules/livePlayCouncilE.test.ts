/**
 * Play council (docs/PLAY_COUNCIL.md), game 1005: "that card" after a reveal, a "you may put it", and a
 * shuffle in the middle of a resolution. Made-up cards; records are given directly.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, etb, expectReplays, nameOf, names, notes, picking, rec, setup, spell, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Seer: ['Creature — Wizard', '', ['1', '1'], 2],
  Trinket: ['Artifact', '', undefined, 2],
  Giant: ['Creature — Giant', '', ['5', '5'], 5],
  Bolt: ['Sorcery', '', undefined, 1],
  Peek: ['Sorcery', '', undefined, 1],
  Stir: ['Sorcery', '', undefined, 1],
  Ant: ['Creature — Insect', '', ['1', '1'], 1],
  Bee: ['Creature — Insect', '', ['1', '1'], 1],
  Cat: ['Creature — Cat', '', ['1', '1'], 1],
};
const RECORDS: Record<string, CardBehaviour> = {
  // When this enters, reveal the top card of your library. You may cast that card without paying its mana cost if
  // its mana value is 3 or less. If it's a land card, you may put it onto the battlefield tapped. If that card is
  // still on top of your library, draw a card.
  Seer: rec('Seer', [etb([
    { kind: 'reveal', who: 'you', what: 'top_of_library' },
    { kind: 'if', condition: { kind: 'compare', left: { stat: 'mana_value', of: { quantifier: 'that' } }, op: '<=', right: 3 }, then: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'that' }, optional: true }] },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', types: ['land'], noun: 'card' } }, then: [{ kind: 'move', what: { quantifier: 'that' }, from: 'library', to: 'battlefield', tapped: true, optional: true }] },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', zone: 'library', position: 'top', controller: 'you' } }, then: [{ kind: 'draw', who: 'you', amount: 1 }] },
  ] as Effect[])]),
  // Look at the top three cards of your library, then put them back in any order. You may shuffle. Draw a card.
  Peek: spell('Peek', [
    { kind: 'dig', who: 'you', amount: 3, rest: 'top_any_order' },
    { kind: 'may', who: 'you', effects: [{ kind: 'shuffle', who: 'you' }] },
    { kind: 'draw', who: 'you', amount: 1 },
  ] as Effect[]),
  // Shuffle. Look at the top card of your library. Draw a card.
  Stir: spell('Stir', [
    { kind: 'shuffle', who: 'you' },
    { kind: 'look_at', who: 'you', what: 'top_of_library' },
    { kind: 'draw', who: 'you', amount: 1 },
  ] as Effect[]),
};

/** Answer questions / pass priority until the stack is empty, keeping every question asked. */
function play(g: LiveTable, answer: (q: Q) => unknown, stopAt?: (g: LiveTable) => boolean): Q[] {
  const asked: Q[] = [];
  for (let i = 0; i < 40; i++) {
    if (stopAt?.(g)) return asked;
    const s = g.snap;
    if (s.pending) { asked.push(g.question!); g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return asked;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
/** A table with the Seer and a Bolt in hand and `top` (a card from the hand) put on top of the library. */
function seerTable(top: string | null) {
  const g = table(CARDS, [['Seer', 'Bolt', ...(top ? [top] : [])]], RECORDS);
  if (top) setup(g, { type: 'move', seat: 0, iids: [g.hand(top)], to: 'library', where: 'top' });
  g.act({ kind: 'start' });
  cast(g, 'Seer');
  return g;
}
const texts = (qs: Q[]) => qs.map((q) => q.text).join('\n');

describe('PC-21: "reveal the top card of your library. You may cast that card": the revealed card, never one from the hand (608.2c, 608.2g)', () => {
  it('asks about the revealed card only; cast, it goes on the stack from the library and no card is drawn', () => {
    const g = seerTable('Trinket');
    const asked = play(g, () => true, (t) => t.stackNames().includes('Trinket'));
    expect(asked).toHaveLength(1);
    expect(asked[0].kind).toBe('may');
    expect(asked[0].text).toMatch(/cast Trinket without paying its mana cost\?/);
    expect(g.stackNames()).toEqual(['Trinket']);
    // The Bolt was never offered and is still in hand; the card under the Trinket was not drawn (it left the top).
    expect(names(g, 'hand')).toEqual(['Bolt']);
    expect(names(g, 'library')).not.toContain('Trinket');
    play(g, () => true);
    expect(names(g, 'battlefield').sort()).toEqual(['Seer', 'Trinket']);
    expect(names(g, 'hand')).toEqual(['Bolt']);
    expectReplays(g);
  });

  it('declined: the card stays on top, so it is drawn', () => {
    const g = seerTable('Trinket');
    const asked = play(g, () => false);
    expect(asked).toHaveLength(1);
    expect(g.stackNames()).toEqual([]);
    expect(names(g, 'hand').sort()).toEqual(['Bolt', 'Trinket']);
  });

  it('a revealed card over the mana value limit is not offered (nor is the hand): it is drawn', () => {
    const g = seerTable('Giant');
    const asked = play(g, () => true);
    expect(asked).toEqual([]);
    expect(names(g, 'hand').sort()).toEqual(['Bolt', 'Giant']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('PC-22: "you may put it onto the battlefield" asks; "if that card is still on top of your library" is the engine\'s to know (608.2c, 608.2d)', () => {
  it('a revealed land: asked whether to put it onto the battlefield; put there tapped, no card is drawn', () => {
    const g = seerTable(null);
    const before = names(g, 'library').length;
    const asked = play(g, () => true);
    expect(asked).toHaveLength(1);
    expect(asked[0].kind).toBe('may');
    expect(asked[0].text).toMatch(/put Forest onto the battlefield tapped\?/);
    expect(texts(asked)).not.toMatch(/is it true/);
    const forest = g.field('Forest');
    expect(forest).toHaveLength(1);
    expect(g.t.cards[forest[0]].tapped).toBe(true);
    // One card left the library (the land), none was drawn.
    expect(names(g, 'library')).toHaveLength(before - 1);
    expect(names(g, 'hand')).toEqual(['Bolt']);
    expectReplays(g);
  });

  it('declined: the land stays on top and is drawn', () => {
    const g = seerTable(null);
    const before = names(g, 'library').length;
    const asked = play(g, () => false);
    expect(asked).toHaveLength(1);
    expect(texts(asked)).not.toMatch(/is it true/);
    expect(g.field('Forest')).toHaveLength(0);
    expect(names(g, 'library')).toHaveLength(before - 1);
    expect(names(g, 'hand').sort()).toEqual(['Bolt', 'Forest']);
  });
});

describe('PC-23: "put them back in any order. You may shuffle. Draw a card": in that order (608.2c, 608.2d, 701.24a)', () => {
  const start = (seats = 1) => {
    const g = table(CARDS, [['Peek', 'Ant', 'Bee', 'Cat'], ...Array.from({ length: seats - 1 }, () => [] as string[])], RECORDS);
    // Top of the library: Ant, Bee, Cat.
    for (const n of ['Cat', 'Bee', 'Ant']) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Peek');
    return g;
  };
  /** Looks, puts back as Cat, Ant, Bee, and shuffles or not. */
  const answers = (g: LiveTable, shuffle: boolean) => (q: Q): unknown => {
    if (q.kind === 'order_items') return ['Cat', 'Ant', 'Bee'].map((n) => q.items.find((i) => nameOf(g, i.id) === n)!.id);
    if (q.kind === 'may') return shuffle;
    return picking(g)(q);
  };

  it('the player is asked the order the cards go back in; without a shuffle the first of them is drawn', () => {
    const g = start();
    const from = g.log.length;
    const asked = play(g, answers(g, false));
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'order_items', 'may']);
    expect(asked[1].text).toMatch(/put them back on top in which order/);
    expect(asked[1].kind === 'order_items' && asked[1].items.map((i) => i.label).sort()).toEqual(['Ant', 'Bee', 'Cat']);
    expect(names(g, 'hand')).toEqual(['Cat']);
    expect(names(g, 'library').slice(0, 2)).toEqual(['Ant', 'Bee']);
    expect(g.log.slice(from).filter((e) => e.type === 'shuffle')).toEqual([]);
    expectReplays(g);
  });

  for (const seats of [1, 2]) it(`the shuffle happens before the draw: the card drawn is the top of the shuffled library (${seats === 1 ? 'solo table' : 'two phones'})`, () => {
    const g = start(seats);
    const from = g.log.length;
    play(g, answers(g, true));
    const log = g.log.slice(from);
    const shuffles = log.filter((e) => e.type === 'shuffle' && e.seat === 0);
    // One shuffle, of the whole library (the three cards put back included), and the draw comes after it.
    expect(shuffles).toHaveLength(1);
    const sh = shuffles[0] as Extract<typeof log[number], { type: 'shuffle' }>;
    const draw = log.findIndex((e) => e.type === 'draw' && e.seat === 0);
    expect(draw).toBeGreaterThan(log.indexOf(sh));
    expect(sh.order).toHaveLength(11);
    // The drawn card is the one the shuffle put on top; the rest of the library is in the shuffled order.
    expect(g.t.players[0].zones.hand).toEqual([sh.order[0]]);
    expect(g.t.players[0].zones.library).toEqual(sh.order.slice(1));
    expect(names(g, 'graveyard')).toEqual(['Peek']);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('a question asked after the shuffle sees the shuffled library, and so does the answer to it (one shuffle, kept)', () => {
    const g = table(CARDS, [['Stir', 'Ant', 'Bee', 'Cat'], []], RECORDS);
    for (const n of ['Cat', 'Bee', 'Ant']) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Stir');
    const from = g.log.length;
    const asked = play(g, (q) => picking(g)(q));
    const log = g.log.slice(from);
    const shuffles = log.filter((e): e is Extract<typeof e, { type: 'shuffle' }> => e.type === 'shuffle' && e.seat === 0);
    expect(shuffles).toHaveLength(1);
    // The card shown by "look at the top card" is the top of the shuffled library, and it is the card drawn.
    expect(asked).toHaveLength(1);
    expect(asked[0].kind === 'dig' && asked[0].cards).toEqual([shuffles[0].order[0]]);
    expect(g.t.players[0].zones.hand).toEqual([shuffles[0].order[0]]);
    expect(g.t.players[0].zones.library).toEqual(shuffles[0].order.slice(1));
    // Only the player looking was asked; the other phone was shown nothing of it.
    expect(asked[0].seat).toBe(0);
    expectReplays(g);
  });
});
