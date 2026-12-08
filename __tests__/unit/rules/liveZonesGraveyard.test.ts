/**
 * Moves between graveyards, exile, hands and libraries at the live table: reanimating another
 * player's card (it is yours while it lives and goes to ITS OWNER's graveyard when it dies, 400.3),
 * a reanimation whose target was exiled in response (608.2b), returning a token or a commander to
 * hand (111.7, 903.9b), shuffling a permanent away, "the rest on the bottom in a random order"
 * (recorded, so a replay is the same), milling and "put into your graveyard from your library".
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, commander, deploy, type CardSpec, etb, expectReplays, life, names, nameOf, notes, picking, rec, settle, setup, spell, table, toTurn, where } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Reanimate: ['Sorcery', ''],
  Scavenge: ['Instant', ''],
  Unsummon: ['Instant', ''],
  Tuck: ['Instant', ''],
  Warp: ['Instant', ''],
  Maker: ['Sorcery', ''],
  Captain: ['Legendary Creature — Human', '', ['3', '3'], 3],
  Sift: ['Sorcery', ''],
  Grind: ['Sorcery', ''],
  Crab: ['Creature — Crab', '', ['0', '3'], 1],
  Ghoul: ['Creature — Zombie', '', ['2', '2'], 2],
  Greeter: ['Creature — Cleric', '', ['1', '1'], 1],
  Regrowth: ['Sorcery', ''],
  A: ['Artifact', '', undefined, 1], B: ['Artifact', '', undefined, 1], C: ['Artifact', '', undefined, 1], D: ['Artifact', '', undefined, 1], E: ['Artifact', '', undefined, 1], F: ['Artifact', '', undefined, 1],
};
const records: Record<string, CardBehaviour> = {
  // "Put target creature card from a graveyard onto the battlefield under your control."
  Reanimate: spell('Reanimate', [{ kind: 'return_from_graveyard', what: { quantifier: 'target', types: ['creature'], noun: 'card', zone: 'graveyard' }, to: 'battlefield', underControlOf: 'you' }]),
  Scavenge: spell('Scavenge', [{ kind: 'exile', what: { quantifier: 'target', noun: 'card', zone: 'graveyard' } }]),
  Unsummon: spell('Unsummon', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'hand' }]),
  // "Put target creature on the bottom of its owner's library."
  Tuck: spell('Tuck', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'library_bottom' }]),
  // "The owner of target permanent shuffles it into their library."
  Warp: spell('Warp', [{ kind: 'shuffle', who: 'owner_of_target', what: { quantifier: 'target', noun: 'permanent' } }]),
  Maker: spell('Maker', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature', 'Soldier'] } }]),
  // "Look at the top five cards of your library. Put one into your hand and the rest on the bottom in a random order."
  Sift: spell('Sift', [{ kind: 'dig', who: 'you', amount: 5, take: { upTo: 1, to: 'hand' }, rest: 'bottom_random' }]),
  // "Target player mills three cards."
  Grind: spell('Grind', [{ kind: 'mill', who: 'target_player', amount: 3 }]),
  // "Whenever a card is put into an opponent's graveyard from their library, you gain 1 life."
  Crab: rec('Crab', [{ kind: 'triggered', event: { on: 'put_into_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'opponent' }, from: 'library' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Whenever a creature card is put into your graveyard from anywhere, each opponent loses 1 life."
  Ghoul: rec('Ghoul', [{ kind: 'triggered', event: { on: 'put_into_graveyard', what: { quantifier: 'a', types: ['creature'], noun: 'card', owner: 'you' }, from: 'anywhere' }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }]),
  Greeter: rec('Greeter', [etb([{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  // "Return target card from your graveyard to your hand."
  Regrowth: spell('Regrowth', [{ kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', zone: 'graveyard', owner: 'you' }, to: 'hand' }]),
};

describe('reanimation', () => {
  it("an opponent's creature card comes back under your control; when it dies it goes to its owner's graveyard", () => {
    const g = table(CARDS, [['Reanimate', 'Murder'], ['Greeter']], records);
    const greeter = g.hand('Greeter', 1);
    g.put(1, 'Greeter');
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [greeter], to: 'graveyard' }] }); settle(g);
    cast(g, 'Reanimate', 0, [greeter]); settle(g);
    // Ours now: its enters ability is ours too.
    expect(board(g)).toEqual([{ battlefield: ['Greeter 1/1 owner:1'], graveyard: ['Reanimate'], hand: ['Murder'] }, {}]);
    expect(life(g)).toEqual([41, 40]);
    // It stays ours over the turns (no duration).
    toTurn(g, 1); toTurn(g, 0);
    expect(board(g)[0].battlefield).toEqual(['Greeter 1/1 owner:1']);
    cast(g, 'Murder', 0, [greeter]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Murder', 'Reanimate'] }, { graveyard: ['Greeter'] }]);
    expectReplays(g);
  });

  it('the card is exiled from the graveyard in response: the reanimation has no legal target and does nothing (608.2b)', () => {
    const g = table(CARDS, [['Reanimate'], ['Ogre', 'Scavenge']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [ogre], to: 'graveyard' }] }); settle(g);
    cast(g, 'Reanimate', 0, [ogre]);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Scavenge', 1, [ogre]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Reanimate'] }, { graveyard: ['Scavenge'], exile: ['Ogre'] }]);
    expect(notes(g)).toMatch(/fizzled/);
    expectReplays(g);
  });

  it('a card returned from the graveyard to hand gets a new id on a real table, and is the same card', () => {
    const g = table(CARDS, [['Regrowth', 'Bear'], []], records);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard' }] }); settle(g);
    cast(g, 'Regrowth', 0, [bear]); settle(g);
    expect(board(g)[0]).toEqual({ graveyard: ['Regrowth'], hand: ['Bear'] });
    expect(g.hand('Bear')).not.toBe(bear);
    expectReplays(g);
  });
});

describe('returned to hand, put into the library', () => {
  it('a token returned to its owner\'s hand is gone', () => {
    const g = table(CARDS, [['Maker', 'Unsummon']], records);
    g.act({ kind: 'start' });
    cast(g, 'Maker'); settle(g);
    cast(g, 'Unsummon', 0, [g.field('Soldier')[0]]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Maker', 'Unsummon'] }]);
    expect(Object.values(g.t.cards).filter((c) => c.isToken)).toEqual([]);
    expectReplays(g);
  });

  for (const [how, zone] of [['Unsummon', 'hand'], ['Tuck', 'library']] as const) {
    it(`a commander sent to its owner's ${zone}: the owner may put it in the command zone instead (903.9b), asked once`, () => {
      for (const yes of [true, false]) {
        const g = table(CARDS, [[how], ['Captain']], records);
        const cap = commander(g, 'Captain', 1);
        deploy(g, cap).act({ kind: 'start' });
        const asked: string[] = [];
        cast(g, how, 0, [cap]);
        settle(g, (q) => { asked.push(`${q.seat}:${q.text}`); return yes; });
        expect(asked.length).toBe(1);
        expect(asked[0]).toMatch(/^1:.*command zone instead/);
        expect(where(g, 'Captain')).toMatchObject({ seat: 1, zone: yes ? 'command' : zone });
        if (!yes && zone === 'library') expect(nameOf(g, g.t.players[1].zones.library.at(-1)!)).toBe('Captain');
        expect(board(g)[1].battlefield).toBeUndefined();
        expectReplays(g);
      }
    });
  }

  it('"its owner shuffles it into their library": a stolen permanent goes to its OWNER\'s library, which is shuffled', () => {
    const g = table({ ...CARDS, Steal: ['Sorcery', ''] }, [['Steal', 'Warp'], ['Ogre']], { ...records, Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }]) });
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Steal', 0, [ogre]); settle(g);
    const before = [...g.t.players[1].zones.library];
    cast(g, 'Warp', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Steal', 'Warp'] }, {}]);
    expect(names(g, 'library', 1).filter((n) => n === 'Ogre').length).toBe(1);
    expect(names(g, 'library', 0)).not.toContain('Ogre');
    expect(g.t.players[1].zones.library.length).toBe(before.length + 1);
    // A shuffle was recorded (the order is an event, so every phone and a replay agree).
    expect(g.log.some((e) => e.type === 'shuffle' && e.seat === 1)).toBe(true);
    expectReplays(g);
  });
});

describe('"the rest on the bottom of your library in a random order"', () => {
  it('all of them go to the bottom, the one taken to hand; the order is recorded so a replay is the same', () => {
    const g = table(CARDS, [['Sift', 'A', 'B', 'C', 'D', 'E', 'F']], records, true);
    // Put A–E on top of the library (F stays in hand).
    for (const n of ['E', 'D', 'C', 'B', 'A']) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    expect(names(g, 'library').slice(0, 5)).toEqual(['A', 'B', 'C', 'D', 'E']);
    const size = g.t.players[0].zones.library.length;
    cast(g, 'Sift');
    settle(g, (q) => (q.kind === 'dig' ? { top: [q.cards.find((i) => nameOf(g, i) === 'C')!], away: [] } : true));
    expect(board(g)[0].hand).toEqual(['C', 'F']);
    expect(g.t.players[0].zones.library.length).toBe(size - 1);
    expect(names(g, 'library').slice(-4).sort()).toEqual(['A', 'B', 'D', 'E']);
    expect(names(g, 'library').slice(0, 4)).toEqual(['Forest', 'Forest', 'Forest', 'Forest']);
    expectReplays(g);
    expect(g.replayed().players[0].zones.library).toEqual(g.t.players[0].zones.library);
  });
});

describe('mill and "put into a graveyard from …"', () => {
  it('each milled card triggers "from their library" once; creature cards trigger "from anywhere" for their owner', () => {
    const g = table(CARDS, [['Grind', 'Crab'], ['Ghoul', 'Bear', 'Ogre', 'A']], records);
    g.put(0, 'Crab').put(1, 'Ghoul');
    for (const n of ['A', 'Ogre', 'Bear']) setup(g, { type: 'move', seat: 1, iids: [g.hand(n, 1)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Grind', 0, [{ seat: 1 }]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Crab 0/3'], graveyard: ['Grind'] }, { battlefield: ['Ghoul 2/2'], graveyard: ['A', 'Bear', 'Ogre'] }]);
    // Crab: three cards from an opponent's library → +3. Ghoul: two creature cards into its controller's graveyard → we lose 2.
    expect(life(g)).toEqual([40 + 3 - 2, 40]);
    expectReplays(g);
  });
});
