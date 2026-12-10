/**
 * Play council (docs/PLAY_COUNCIL.md), game 1005: what a resolution casts or plays.
 * Made-up cards; records are given directly.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { apply } from '@/game';
import { describe as describeEvent } from '@/game/describe';
import { board, cast, notes, picking, rec, settle, setup, spell, table, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Cache: ['Artifact', '', undefined, 2],
  A: ['Artifact', '', undefined, 1],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Watcher: ['Enchantment', '', undefined, 2],
  Rite: ['Sorcery', '', undefined, 2],
  Bolt: ['Sorcery', '', undefined, 1],
};
const RECORDS: Record<string, CardBehaviour> = {
  // "Hideaway 2" / "{T}: You may play the exiled card without paying its mana cost."
  Cache: rec('Cache', [{ kind: 'keyword', name: 'hideaway', param: '2' }, { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'that', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'play', optional: true }], isManaAbility: false }]),
  // Whenever a creature enters under its controller's control, that player gains 1 life.
  Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // Create a 1/1, then cast a card from hand without paying.
  Rite: spell('Rite', [
    { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Elf', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Elf'] } } as Effect,
    { kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'hand' } } as Effect,
  ]),
  // Each player loses 3 life.
  Bolt: spell('Bolt', [{ kind: 'lose_life', who: 'each_player', amount: 3 } as Effect]),
};

describe('PC-18: a land "played without paying" is a land play, never a spell (305.1, 305.2b)', () => {
  const start = (playFirst: boolean) => {
    const g = table(CARDS, [['Cache', 'A', 'Forest', 'Forest']], RECORDS);
    for (const n of ['A', 'Forest']) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Cache'); settle(g, picking(g, 'Forest'));
    if (playFirst) g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    const cache = g.field('Cache')[0];
    const idx = g.behaviours.Cache!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: cache, index: idx, pay: { self: true } }); settle(g);
    return g;
  };

  it('with the land play unused: it enters as the land for the turn, nothing goes on the stack', () => {
    const g = start(false);
    expect(g.stackNames()).toEqual([]);
    expect(board(g)[0].battlefield.filter((x) => /^Forest/.test(x))).toHaveLength(1);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/305\.2/);
  });

  it('with the land already played this turn: it is not played, and the note says why', () => {
    const g = start(true);
    expect(g.stackNames()).toEqual([]);
    expect(board(g)[0].battlefield.filter((x) => /^Forest/.test(x))).toHaveLength(1);
    // The hidden card is face down: the reason goes to its player alone (in the question they answer), and the
    // table is not told what the card is (night-2 engine work; the public note this used to expect named it).
    expect(notes(g)).not.toMatch(/Forest is a land/);
  });
});

describe('PC-19: triggers of a resolution go on the stack above a spell cast during it (603.3b, 608.2g)', () => {
  it('the token\'s "enters" trigger resolves before the spell the same resolution cast', () => {
    const g = table(CARDS, [['Watcher', 'Rite', 'Bolt']], RECORDS);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Watcher')], to: 'battlefield' });
    g.act({ kind: 'start' });
    cast(g, 'Rite');
    // Resolve the Rite: asked which card to cast for nothing: the Bolt.
    for (let i = 0; i < 6 && !g.stackNames().includes('Bolt'); i++) {
      const q = g.question;
      if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [g.hand('Bolt')] : true } as never);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    // Bottom to top: the Bolt, then the Watcher's trigger.
    expect(g.stackNames()).toEqual(['Bolt', 'Watcher']);
  });
});

describe("PC-24: cascade's rest go to the bottom in a random order, and the log doesn't give that order away (702.85a)", () => {
  it('the line names the cards in alphabetical order, whatever order they lie in', () => {
    const cards: Record<string, CardSpec> = {
      ...CARDS, Raider: ['Creature — Elf', '', ['3', '2'], 4, '{2}{G}{G}'], Zebra: ['Creature — Horse', '', ['7', '7'], 7], Yak: ['Creature — Ox', '', ['6', '6'], 6], Xerus: ['Creature — Squirrel', '', ['5', '5'], 5], Ant: ['Creature — Insect', '', ['1', '1'], 1],
    };
    const g = table(cards, [['Raider', 'Zebra', 'Yak', 'Xerus', 'Ant'], []], { ...RECORDS, Raider: rec('Raider', [{ kind: 'keyword', name: 'cascade' }]) });
    for (const n of ['Ant', 'Xerus', 'Yak', 'Zebra']) setup(g, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Raider');
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    const moves = g.log.filter((e) => e.type === 'move' && e.to === 'library' && e.where === 'bottom' && e.random);
    expect(moves).toHaveLength(1);
    // The table as it was just before that move (the cards face up in exile).
    let t = g.start;
    for (const e of g.log) { if (e === moves[0]) break; t = apply(t, e); }
    const line = describeEvent(t, moves[0]);
    expect(line).toMatch(/^Put Ant, Xerus, Yak and 1 more on the bottom of the library in a random order$/);
  });
});

describe('PC-40: {S} is paid only with mana from a snow source (107.4h)', () => {
  const cards: Record<string, CardSpec> = {
    ...CARDS, Sled: ['Snow Creature — Dog', '', ['2', '2'], 2], 'Snow Forest': ['Basic Snow Land — Forest', '({T}: Add {G}.)', undefined, 0],
  };
  const recs = { ...RECORDS, Sled: rec('Sled', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'mana', mana: '{S}' }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 } as Effect] }]) };
  const run = (land: string) => {
    const g = table(cards, [['Sled', land]], recs);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Sled')], to: 'battlefield' }, { type: 'move', seat: 0, iids: [g.hand(land)], to: 'battlefield' });
    // (The Sled itself is snow, so the "no snow permanent" case uses a plain creature below.)
    g.act({ kind: 'start' });
    return g;
  };

  it('with a snow permanent: the ability is paid, and a note asks the player to check the snow mana', () => {
    const g = run('Snow Forest');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Sled')[0], index: 0, pay: { sources: [{ iid: g.field('Snow Forest')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Sled']);
    expect(notes(g)).toMatch(/must come from a snow source \(107\.4h\)/);
  });

  it('with no snow permanent at all: refused, with the rule', () => {
    const plain = { ...cards, Sled: ['Creature — Dog', '', ['2', '2'], 2] as CardSpec };
    const g = table(plain, [['Sled', 'Forest']], recs);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Sled')], to: 'battlefield' }, { type: 'move', seat: 0, iids: [g.hand('Forest')], to: 'battlefield' });
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Sled')[0], index: 0, pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } })).toMatch(/107\.4h/);
  });
});

describe('PC-46: a permanent that enters as a copy of a Saga gets its lore counter as it enters (707.2, 714.3a)', () => {
  it('the copy has one lore counter, like the Saga it copies', () => {
    const cards: Record<string, CardSpec> = {
      ...CARDS, Tale: ['Enchantment — Saga', '', undefined, 2], Glass: ['Enchantment', '', undefined, 3],
    };
    const recs = {
      ...RECORDS,
      Tale: rec('Tale', []),
      // "You may have this enter as a copy of any enchantment on the battlefield."
      Glass: rec('Glass', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['enchantment'] }, optional: true } } as never]),
    };
    const g = table(cards, [['Tale', 'Glass']], recs);
    g.act({ kind: 'start' });
    cast(g, 'Tale'); settle(g);
    const tale = g.field('Tale')[0];
    expect(g.t.cards[tale].counters.lore).toBe(1);
    cast(g, 'Glass'); settle(g, (q) => (q.kind === 'choose_objects' ? [tale] : true));
    const glass = g.t.players[0].zones.battlefield.find((i) => i !== tale)!;
    expect(g.t.cards[glass].copyOf).toBeTruthy();
    expect(g.t.cards[glass].counters.lore).toBe(1);
  });
});
