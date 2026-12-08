/**
 * The same zone-change interactions for cards with no council record: their text goes through the
 * reader, and the result plays right at the live table — flicker until the end step, the old
 * "exile on entering / return the exiled card on leaving" pair, flickering several targets at
 * once, reanimation under your control, "its owner shuffles it into their library", an Aura that
 * returns to hand, "when enchanted creature dies, return that card", put-out-and-sacrifice.
 *
 * Made-up cards with made-up text in the usual wordings.
 */
import { board, cast, type CardSpec, expectReplays, life, names, notes, picking, settle, setup, table, toStep, toTurn } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Wisp: ['Creature — Elemental', "When this creature enters, exile another target permanent. Return that card to the battlefield under its owner's control at the beginning of the next end step.", ['3', '1'], 3],
  Ring: ['Enchantment', "When this enchantment enters, exile another target nonland permanent.\nWhen this enchantment leaves the battlefield, return the exiled card to the battlefield under its owner's control.", undefined, 3],
  Shimmer: ['Instant', "Exile any number of target creatures you control, then return those cards to the battlefield under their owner's control."],
  Necromancy: ['Sorcery', 'Put target creature card from a graveyard onto the battlefield under your control.'],
  Upheave: ['Instant', 'The owner of target nonland permanent shuffles it into their library.'],
  Bramble: ['Enchantment — Aura', "Enchant creature\nEnchanted creature gets +2/+0.\nWhen this Aura is put into a graveyard from the battlefield, return it to its owner's hand.", undefined, 1],
  Blessing: ['Enchantment — Aura', "Enchant creature\nWhen enchanted creature dies, return that card to the battlefield under its owner's control.", undefined, 2],
  Ambush: ['Sorcery', 'You may put a creature card from your hand onto the battlefield. That creature gains haste. Sacrifice the creature at the beginning of the next end step.'],
  Naturalize: ['Instant', 'Destroy target artifact or enchantment.'],
  Greeter: ['Creature — Cleric', 'When this creature enters, you gain 1 life.', ['1', '1'], 1],
};

describe('cards read from their text: zone changes', () => {
  it('"exile … return that card at the beginning of the next end step"', () => {
    const g = table(CARDS, [['Wisp'], ['Greeter']]);
    g.put(1, 'Greeter').act({ kind: 'start' });
    cast(g, 'Wisp'); settle(g, picking(g, 'Greeter'));
    expect(board(g)).toEqual([{ battlefield: ['Wisp 3/1'] }, { exile: ['Greeter'] }]);
    toStep(g, 'end'); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Wisp 3/1'] }, { battlefield: ['Greeter 1/1'] }]);
    expect(life(g)).toEqual([40, 41]);
    expect(notes(g)).not.toMatch(/by hand|doesn't know/);
    expectReplays(g);
  });

  it('"when this enters, exile …" / "when this leaves the battlefield, return the exiled card"', () => {
    const g = table(CARDS, [['Ring', 'Naturalize'], ['Ogre', 'Bear']]);
    g.put(1, 'Ogre', 'Bear').act({ kind: 'start' });
    // A card already in exile for another reason must not come back with it.
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.field('Bear', 1)[0]], to: 'exile' }] }); settle(g);
    cast(g, 'Ring'); settle(g, picking(g, 'Ogre'));
    expect(board(g)[1]).toEqual({ exile: ['Bear', 'Ogre'] });
    cast(g, 'Naturalize', 0, [g.field('Ring')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Naturalize', 'Ring'] }, { battlefield: ['Ogre 4/4'], exile: ['Bear'] }]);
    expect(notes(g)).not.toMatch(/by hand|doesn't know|can't check/);
    expectReplays(g);
  });

  it('"exile any number of target creatures you control, then return those cards": every one of them comes back', () => {
    const g = table(CARDS, [['Shimmer', 'Greeter', 'Bear', 'Ogre']]);
    g.put(0, 'Greeter', 'Bear', 'Ogre');
    const [gr, bear] = [g.field('Greeter')[0], g.field('Bear')[0]];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shimmer'), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0 });
    g.act({ kind: 'answer', seat: 0, answer: [gr, bear] as never });
    settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2', 'Greeter 1/1', 'Ogre 4/4'], graveyard: ['Shimmer'] }]);
    expect(life(g)).toEqual([41]);
    expect(notes(g)).not.toMatch(/by hand|doesn't know/);
    expectReplays(g);
  });

  it('"put target creature card from a graveyard onto the battlefield under your control"', () => {
    const g = table(CARDS, [['Necromancy'], ['Ogre']]);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [ogre], to: 'graveyard' }] }); settle(g);
    cast(g, 'Necromancy', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Ogre 4/4 owner:1'], graveyard: ['Necromancy'] }, {}]);
    toTurn(g, 1);
    expect(board(g)[0].battlefield).toEqual(['Ogre 4/4 owner:1']);
    expectReplays(g);
  });

  it('"the owner of target nonland permanent shuffles it into their library"', () => {
    const g = table(CARDS, [['Upheave'], ['Ogre']]);
    g.put(1, 'Ogre').act({ kind: 'start' });
    cast(g, 'Upheave', 0, [g.field('Ogre', 1)[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Upheave'] }, {}]);
    expect(names(g, 'library', 1)).toContain('Ogre');
    expect(g.log.some((e) => e.type === 'shuffle' && e.seat === 1)).toBe(true);
    expectReplays(g);
  });

  it('an Aura with "when this is put into a graveyard from the battlefield, return it to its owner\'s hand"', () => {
    const g = table(CARDS, [['Bramble', 'Bear', 'Murder'], []]);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Bramble', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 4/2', 'Bramble on:Bear']);
    cast(g, 'Murder', 0, [bear]); settle(g);
    expect(board(g)[0]).toEqual({ graveyard: ['Bear', 'Murder'], hand: ['Bramble'] });
    expectReplays(g);
  });

  it('"when enchanted creature dies, return that card to the battlefield under its owner\'s control"', () => {
    const g = table(CARDS, [['Blessing', 'Murder'], ['Greeter']]);
    g.put(1, 'Greeter').act({ kind: 'start' });
    const greeter = g.field('Greeter', 1)[0];
    cast(g, 'Blessing', 0, [greeter]); settle(g);
    cast(g, 'Murder', 0, [greeter]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Blessing', 'Murder'] }, { battlefield: ['Greeter 1/1'] }]);
    expect(life(g)).toEqual([40, 41]);
    expectReplays(g);
  });

  it('"put a creature card from your hand onto the battlefield. That creature gains haste. Sacrifice the creature at the beginning of the next end step"', () => {
    const g = table(CARDS, [['Ambush', 'Ogre']]);
    g.act({ kind: 'start' });
    cast(g, 'Ambush'); settle(g, picking(g, 'Ogre'));
    expect(board(g)[0].battlefield).toEqual(['Ogre 4/4 haste']);
    toStep(g, 'end'); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Ambush', 'Ogre'] }]);
    expect(notes(g)).not.toMatch(/by hand|doesn't know/);
    expectReplays(g);
  });
});
