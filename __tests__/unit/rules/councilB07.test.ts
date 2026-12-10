/**
 * Rules council, block B07 (603 triggered abilities, 604 static abilities, 608 resolving, 609 effects,
 * 610 one-shot effects): what the review agreed with, each pinned on the phone path with made-up cards.
 */
import { board, cast, life, names, notes, settle, setup, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

/** Answers: the named cards when objects are asked for (else the fewest allowed), yes to "you may". */
const pick = (g: LiveTable, ...prefer: string[]) => (q: Q): unknown => {
  if (q.kind === 'choose_objects') {
    const hit = prefer.map((p) => q.among.find((i) => g.t.defs[g.t.cards[i]?.defId ?? '']?.name === p)).filter((x): x is string => !!x);
    return hit.length ? hit.slice(0, q.max) : q.among.slice(0, q.min);
  }
  if (q.kind === 'order_items') return q.items.map((i) => i.id);
  if (q.kind === 'choose_option') return 0;
  if (q.kind === 'number') return 0;
  return true;
};

describe('B07-02: a target that left and came back is a new object (400.7, 608.2b)', () => {
  const CARDS: Record<string, CardSpec> = {
    Drain: ['Instant', 'Drain deals 2 damage to target creature and you gain 2 life.'],
    Blink: ['Instant', 'Exile target creature you control, then return it to the battlefield under your control.'],
    Leash: ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+0.'],
    Raise: ['Instant', 'Return target creature card from your graveyard to your hand.'],
    Dig: ['Instant', 'Return target creature card from your graveyard to the battlefield.'],
    Altar: ['Artifact', 'Sacrifice a creature: You gain 1 life.'],
  };

  it('a spell whose only target was flickered in response does not resolve', () => {
    const g = table(CARDS, [['Drain', 'Murder'], ['Blink', 'Ogre']]);
    g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Drain', 0, [ogre]);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Blink', 1, [ogre]);
    settle(g);
    expect(life(g)).toEqual([40, 40]);
    expect(board(g)[1].battlefield).toEqual(['Ogre 4/4']);
    expect(names(g, 'graveyard', 0)).toEqual(['Drain']);
    expect(notes(g)).toMatch(/Drain: fizzled/);
    // The new object can be targeted afresh.
    cast(g, 'Murder', 0, [g.field('Ogre', 1)[0]]);
    settle(g);
    expect(names(g, 'graveyard', 1)).toContain('Ogre');
  });

  it('an Aura spell whose target was flickered goes to the graveyard (608.3b)', () => {
    const g = table(CARDS, [['Leash', 'Blink', 'Ogre'], []]);
    g.put(0, 'Ogre');
    g.act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    cast(g, 'Leash', 0, [ogre]);
    cast(g, 'Blink', 0, [ogre]);
    settle(g);
    expect(board(g)[0].battlefield).toEqual(['Ogre 4/4']);
    expect(names(g, 'graveyard').sort()).toEqual(['Blink', 'Leash']);
  });

  it('a card targeted in a graveyard that left it and came back is no longer that target', () => {
    const g = table(CARDS, [['Raise', 'Dig', 'Altar', 'Bear'], []]);
    g.put(0, 'Altar');
    const bear = g.hand('Bear');
    setup(g, { type: 'move', seat: 0, iids: [bear], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Raise', 0, [bear]);
    cast(g, 'Dig', 0, [bear]);
    // The second spell resolves first: the card is on the battlefield; sacrifice it back in response to the first.
    g.act({ kind: 'pass', seat: 0 }); g.act({ kind: 'pass', seat: 1 });
    expect(board(g)[0].battlefield).toContain('Bear 2/2');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0, pay: { self: true } } as never);
    settle(g, pick(g, 'Bear'));
    expect(names(g, 'graveyard')).toContain('Bear');
    expect(names(g, 'hand')).not.toContain('Bear');
    expect(notes(g)).toMatch(/Raise: fizzled/);
  });
});
