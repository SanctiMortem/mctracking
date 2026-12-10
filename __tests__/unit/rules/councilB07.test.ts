/**
 * Rules council, block B07 (603 triggered abilities, 604 static abilities, 608 resolving, 609 effects,
 * 610 one-shot effects): what the review agreed with, each pinned on the phone path with made-up cards.
 */
import { board, cast, life, names, notes, rec, settle, setup, spell, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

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

describe('B07-03: "you may …. If you do" needs the action to be possible and done (608.2d)', () => {
  const CARDS: Record<string, CardSpec> = {
    Obelisk: ['Artifact', 'Whenever you cast a creature spell, you may discard a card. If you do, draw a card.'],
    Offer: ['Sorcery', 'You may sacrifice a creature. If you do, draw two cards.'],
    Toll: ['Sorcery', ''],
  };
  // "You may sacrifice a creature. If you don't, you lose 4 life." (the reader has no "if you don't" on its own yet.)
  const RECORDS = { Toll: spell('Toll', [{ kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } }], ifNot: [{ kind: 'lose_life', who: 'you', amount: 4 }] }]) };
  const asked = (g: LiveTable, out: string[], yes = true) => (q: Q): unknown => { out.push(q.text); return q.kind === 'may' ? yes : pick(g)(q); };

  it('nothing to discard: not asked, nothing drawn', () => {
    const g = table(CARDS, [['Obelisk', 'Bear'], []]);
    g.put(0, 'Obelisk');
    g.act({ kind: 'start' });
    cast(g, 'Bear');
    const q: string[] = [];
    settle(g, asked(g, q));
    expect(q).toEqual([]);
    expect(board(g)[0]).toEqual({ battlefield: ['Bear 2/2', 'Obelisk'] });
    expect(names(g, 'hand')).toEqual([]);
  });

  it('a card to discard: asked, and the draw follows the discard', () => {
    const g = table(CARDS, [['Obelisk', 'Bear', 'Elf'], []]);
    g.put(0, 'Obelisk');
    g.act({ kind: 'start' });
    cast(g, 'Bear');
    const q: string[] = [];
    settle(g, asked(g, q));
    expect(q.some((t) => /discard/i.test(t))).toBe(true);
    expect(names(g, 'graveyard')).toEqual(['Elf']);
    expect(names(g, 'hand')).toEqual(['Forest']);
  });

  it('no creature to sacrifice: not asked, no cards; "if you don\'t" applies', () => {
    const g = table(CARDS, [['Offer', 'Toll'], []], RECORDS);
    g.act({ kind: 'start' });
    const q: string[] = [];
    cast(g, 'Offer');
    settle(g, asked(g, q));
    expect(q).toEqual([]);
    expect(names(g, 'hand')).toEqual(['Toll']);
    cast(g, 'Toll');
    settle(g, asked(g, q));
    expect(q).toEqual([]);
    expect(life(g)).toEqual([36, 40]);
  });

  it('a creature to sacrifice: asked; yes sacrifices and draws two, and keeps the life', () => {
    const g = table(CARDS, [['Offer', 'Toll', 'Bear', 'Elf'], []], RECORDS);
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    const q: string[] = [];
    cast(g, 'Offer');
    settle(g, asked(g, q));
    expect(q.length).toBeGreaterThan(0);
    expect(names(g, 'graveyard').length).toBe(2);
    expect(names(g, 'hand')).toEqual(['Toll', 'Forest', 'Forest']);
    cast(g, 'Toll');
    settle(g, asked(g, q));
    expect(life(g)).toEqual([40, 40]);
    expect(board(g)[0].battlefield).toBeUndefined();
  });
});

describe('B07-05: counters a permanent enters with were put on it (122.6)', () => {
  const CARDS: Record<string, CardSpec> = {
    Hydra: ['Creature — Hydra', 'This creature enters with two +1/+1 counters on it.', ['0', '0'], 2],
    Watcher: ['Enchantment', ''],
    Mine: ['Enchantment', ''],
    Grower: ['Creature — Plant', 'This creature enters with a +1/+1 counter on it.', ['1', '1'], 2],
  };
  const RECORDS = {
    // "Whenever one or more +1/+1 counters are put on a creature, you gain 1 life."
    Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'counter_placed', counter: '+1/+1', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
    // "Whenever you put one or more +1/+1 counters on a creature you control, you lose 2 life."
    Mine: rec('Mine', [{ kind: 'triggered', event: { on: 'counter_placed', counter: '+1/+1', what: { quantifier: 'a', types: ['creature'], controller: 'you' }, by: 'you' }, effects: [{ kind: 'lose_life', who: 'you', amount: 2 }] }]),
    // Also: "Whenever one or more +1/+1 counters are put on this creature, you gain 3 life."
    Grower: rec('Grower', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 1 } }, { kind: 'triggered', event: { on: 'counter_placed', counter: '+1/+1', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] }]),
  } as never;

  it('"whenever counters are put on" triggers for a creature that enters with them, once, put by its controller', () => {
    const g = table(CARDS, [['Hydra', 'Watcher', 'Mine'], ['Hydra', 'Mine']], RECORDS);
    g.put(0, 'Watcher', 'Mine'); g.put(1, 'Mine');
    g.act({ kind: 'start' });
    cast(g, 'Hydra');
    settle(g, pick(g));
    expect(board(g)[0].battlefield).toContain('Hydra 2/2 +1/+1×2');
    // Seat 0: +1 (Watcher) −2 (its own Mine); seat 1's Mine saw counters put by another player on another's creature.
    expect(life(g)).toEqual([39, 40]);
  });

  it('its own "whenever counters are put on this" sees the counters it entered with', () => {
    const g = table(CARDS, [['Grower'], []], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Grower');
    settle(g, pick(g));
    expect(board(g)[0].battlefield).toEqual(['Grower 2/2 +1/+1×1']);
    expect(life(g)).toEqual([43, 40]);
  });
});

describe('B07-01: a "when you do" ability is about what the action was done to, as it last was (603.12, 608.2h)', () => {
  const CARDS: Record<string, CardSpec> = {
    Piercer: ['Creature — Beast', "When this creature enters, you may sacrifice another creature. When you do, this creature deals damage equal to that creature's power to any target.", ['4', '3'], 4],
  };
  /** Sacrifice the named creature, aim at seat 1. */
  const sacrificing = (g: LiveTable, name: string) => (q: Q): unknown => {
    if (q.kind === 'choose_objects' && /target/i.test(q.text)) return ['p1'];
    return pick(g, name)(q);
  };

  it.each([['Bear', 2], ['Elf', 1]])('sacrificing %s deals its power, not the source\'s', (name, power) => {
    const g = table(CARDS, [['Piercer', 'Bear', 'Elf'], []]);
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Piercer');
    settle(g, sacrificing(g, name));
    expect(names(g, 'graveyard')).toEqual([name]);
    expect(life(g)).toEqual([40, 40 - power]);
  });

  it('the power is the one it had as it was sacrificed (counters included)', () => {
    const g = table(CARDS, [['Piercer', 'Elf'], []]);
    g.put(0, 'Elf');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Elf')[0], kind: '+1/+1', delta: 2 });
    g.act({ kind: 'start' });
    cast(g, 'Piercer');
    settle(g, sacrificing(g, 'Elf'));
    expect(life(g)).toEqual([40, 37]);
  });

  it('declining makes no ability', () => {
    const g = table(CARDS, [['Piercer', 'Bear'], []]);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Piercer');
    settle(g, (q) => (q.kind === 'may' ? false : sacrificing(g, 'Bear')(q)));
    expect(life(g)).toEqual([40, 40]);
    expect(board(g)[0].battlefield).toEqual(['Bear 2/2', 'Piercer 4/3']);
  });
});
