/**
 * Play council (docs/PLAY_COUNCIL.md), game 1016: "draw that many" for the first discard of a turn, copies of
 * the tokens that entered this turn (the one just made included), "each player may" asked active player first,
 * and the words of those questions.
 * Made-up cards; records are given directly.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, names, notes, picking, rec, settle, spell, table, toStep, toTurn, type CardSpec, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Troll: ['Creature — Troll', '', ['3', '3'], 3],
  Scholar: ['Creature — Human Wizard', '', ['1', '3'], 3],
  Tally: ['Creature — Human Scout', '', ['1', '1'], 1],
  Purge: ['Sorcery', '', undefined, 0],
  Rummage: ['Sorcery', '', undefined, 0],
  Keeper: ['Creature — Cat Cleric', 'Ascend', ['1', '1'], 1],
  Aviary: ['Sorcery', '', undefined, 0],
  Upheaval: ['Sorcery', '', undefined, 0],
  Tithe: ['Sorcery', '', undefined, 0],
  Fork: ['Instant', '', undefined, 0],
  Sentry: ['Creature — Human Soldier', '', ['2', '2'], 2],
};
const CAT = { name: 'Cat', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Cat'] };
const BIRD = { name: 'Bird', power: '1', toughness: '1', colors: ['blue'], types: ['creature', 'Bird'], keywords: ['flying'] };
const RECORDS: Record<string, CardBehaviour> = {
  // "Whenever you discard one or more cards for the first time each turn, draw that many cards."
  Scholar: rec('Scholar', [{ kind: 'triggered', event: { on: 'discards', who: 'you', what: { quantifier: 'one_or_more', noun: 'card' } }, firstTimeEachTurn: true, effects: [{ kind: 'draw', who: 'you', amount: { ref: 'that_much' } }] } as never]),
  // "Whenever you discard one or more cards, you gain that much life. This ability triggers only once each turn."
  Tally: rec('Tally', [{ kind: 'triggered', event: { on: 'discards', who: 'you', what: { quantifier: 'one_or_more', noun: 'card' } }, oncePerTurn: true, effects: [{ kind: 'gain_life', who: 'you', amount: { ref: 'that_much' } }] } as never]),
  // "Discard your hand."
  Purge: spell('Purge', [{ kind: 'discard', who: 'you', amount: 'hand' } as Effect]),
  // "Discard two cards."
  Rummage: spell('Rummage', [{ kind: 'discard', who: 'you', amount: 2 } as Effect]),
  // "At the beginning of your end step, create a 1/1 white Cat creature token. Then if you have the city's blessing,
  // for each token you control that entered this turn, create a token that's a copy of it."
  Keeper: rec('Keeper', [{ kind: 'keyword', name: 'ascend', rule: '702.131' }, {
    kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' },
    effects: [
      { kind: 'create_token', who: 'you', amount: 1, token: CAT } as Effect,
      { kind: 'if', condition: { kind: 'city_blessing' }, then: [{ kind: 'for_each', of: { quantifier: 'each', noun: 'token', controller: 'you', enteredThisTurn: true }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'that' } } }] }] } as Effect,
    ],
  } as never]),
  // "Create a 1/1 blue Bird creature token with flying."
  Aviary: spell('Aviary', [{ kind: 'create_token', who: 'you', amount: 1, token: BIRD } as Effect]),
  // "Each player may discard their hand and draw two cards."
  Upheaval: spell('Upheaval', [{ kind: 'for_each', of: 'each_player', effects: [{ kind: 'may', who: 'that_player', effects: [{ kind: 'discard', who: 'that_player', amount: 'hand' }, { kind: 'draw', who: 'that_player', amount: 2 }] }] } as Effect]),
  // "Each opponent may gain 1 life."
  Tithe: spell('Tithe', [{ kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'may', who: 'that_player', effects: [{ kind: 'gain_life', who: 'that_player', amount: 1 }] }] } as Effect]),
  // "Choose one or both — • Fork deals 4 damage to target creature. • Fork deals 1 damage to target creature."
  Fork: spell('Fork', [{ kind: 'choose_modes', min: 1, max: 2, modes: [
    [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 4 }],
    [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 1 }],
  ] } as Effect]),
};
const tokens = (g: ReturnType<typeof table>, seat = 0) => names(g, 'battlefield', seat).filter((n) => n === 'Cat' || n === 'Bird').sort();

describe('PC-78: "whenever you discard one or more cards for the first time each turn, draw that many cards": every card of that one discard is counted (603.2c, 608.2h)', () => {
  it('discarding a hand of three cards draws three, in one trigger', () => {
    const g = table(CARDS, [['Scholar', 'Purge', 'Bear', 'Ogre', 'Elf'], ['Troll']], RECORDS);
    g.put(0, 'Scholar');
    g.act({ kind: 'start' });
    cast(g, 'Purge');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.stackNames()).toEqual(['Scholar']);
    settle(g, picking(g));
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Elf', 'Ogre', 'Purge']);
    expect(names(g, 'hand')).toHaveLength(3);
    expect(notes(g)).toBe('');
  });

  it('two chosen cards draw two; a second discard that turn does not trigger again', () => {
    const g = table(CARDS, [['Scholar', 'Rummage', 'Purge', 'Bear', 'Ogre', 'Elf'], ['Troll']], RECORDS);
    g.put(0, 'Scholar');
    g.act({ kind: 'start' });
    cast(g, 'Rummage');
    settle(g, picking(g, 'Bear', 'Ogre'));
    // Purge and the Elf were kept, two cards were drawn.
    expect(names(g, 'hand')).toHaveLength(4);
    cast(g, 'Purge');
    settle(g, picking(g));
    expect(names(g, 'hand')).toHaveLength(0);
  });

  it('"triggers only once each turn" on a one-or-more trigger counts the whole discard too', () => {
    const g = table(CARDS, [['Tally', 'Purge', 'Bear', 'Ogre', 'Elf'], ['Troll']], RECORDS);
    g.put(0, 'Tally');
    g.act({ kind: 'start' });
    const before = g.t.players[0].life;
    cast(g, 'Purge');
    settle(g, picking(g));
    expect(g.t.players[0].life).toBe(before + 3);
  });
});

describe('PC-79: "create a 1/1 Cat token. Then if you have the city\'s blessing, for each token you control that entered this turn, create a token that\'s a copy of it": the Cat just made is one of them (608.2c, 707.2, 702.131)', () => {
  const NINE = Array.from({ length: 9 }, () => 'Forest');
  const run = (lands: string[], more: string[] = []) => {
    const g = table(CARDS, [['Keeper', ...more, ...lands], ['Troll']], RECORDS);
    g.put(0, 'Keeper', ...lands);
    g.act({ kind: 'start' });
    return g;
  };

  it('with the city\'s blessing the Cat is copied: two Cats', () => {
    const g = run(NINE);
    toStep(g, 'end');
    settle(g, picking(g));
    expect(tokens(g)).toEqual(['Cat', 'Cat']);
    expect(notes(g)).toMatch(/^[^\n]* has the city's blessing [^\n]*$/); // nothing left by hand
  });

  it('a token that entered earlier in the turn is copied as well: two Birds, two Cats', () => {
    const g = run(NINE, ['Aviary']);
    cast(g, 'Aviary');
    settle(g, picking(g));
    expect(tokens(g)).toEqual(['Bird']);
    toStep(g, 'end');
    settle(g, picking(g));
    expect(tokens(g)).toEqual(['Bird', 'Bird', 'Cat', 'Cat']);
    expect(notes(g)).toMatch(/^[^\n]* has the city's blessing [^\n]*$/); // nothing left by hand
  });

  it('without the city\'s blessing only the Cat is made', () => {
    const g = run(['Forest', 'Forest']);
    toStep(g, 'end');
    settle(g, picking(g));
    expect(tokens(g)).toEqual(['Cat']);
  });
});

describe('PC-80: "each player may …" is asked of the active player first, then the others in turn order (101.4, 608.2e)', () => {
  /** Four players, each with a Bear in hand; it is Cara's turn (seat 2) and she casts `card`. Returns the questions asked. */
  const run = (card: 'Upheaval' | 'Tithe') => {
    const g = table(CARDS, [['Bear'], ['Bear'], [card, 'Bear'], ['Bear']], RECORDS);
    g.act({ kind: 'start' });
    toTurn(g, 2);
    expect(g.t.activeSeat).toBe(2);
    const asked: Q[] = [];
    cast(g, card, 2);
    settle(g, (q) => { asked.push(q); return q.kind === 'may' ? true : picking(g)(q); });
    return { g, asked: asked.filter((q) => q.kind === 'may') };
  };

  it('each player: Cara, Dani, Gabo, Ana', () => {
    const { g, asked } = run('Upheaval');
    expect(asked.map((q) => q.seat)).toEqual([2, 3, 0, 1]);
    // Everybody said yes: each discarded their hand and drew two.
    for (const seat of [0, 1, 2, 3]) expect(names(g, 'hand', seat)).toHaveLength(2);
  });

  it('each opponent: Dani, Gabo, Ana', () => {
    const { asked } = run('Tithe');
    expect(asked.map((q) => q.seat)).toEqual([3, 0, 1]);
  });
});

describe('PC-81: the words of the questions (608.2d, 601.2c, 700.2)', () => {
  it('"each player may discard their hand and draw two cards" asks each player by name, in plain words', () => {
    const g = table(CARDS, [['Upheaval', 'Bear'], ['Bear']], RECORDS);
    g.act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Upheaval');
    settle(g, (q) => { asked.push(q.text); return q.kind === 'may' ? false : picking(g)(q); });
    expect(asked).toEqual(['Gabo: Upheaval — discard your hand, then draw 2 cards?', 'Ana: Upheaval — discard your hand, then draw 2 cards?']);
  });

  it('two modes of one spell that each take a target: each target question says what the target is for', () => {
    const g = table(CARDS, [['Fork', 'Bear'], ['Troll', 'Sentry']], RECORDS);
    g.put(1, 'Troll', 'Sentry');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fork'), pay: { self: true } });
    const asked: string[] = [];
    for (let i = 0; i < 6 && g.snap.pending; i++) {
      const q = g.question!;
      if (q.kind === 'choose_modes') { g.act({ kind: 'answer', seat: 0, answer: ['0', '1'] as never }); continue; }
      if (q.kind !== 'choose_objects') break;
      asked.push(q.text);
      g.act({ kind: 'answer', seat: 0, answer: [g.field(asked.length === 1 ? 'Troll' : 'Sentry', 1)[0]] as never });
    }
    expect(asked).toEqual([
      'Gabo: choose a target for Fork — deal 4 damage to target creature',
      'Gabo: choose a target for Fork — deal 1 damage to target creature',
    ]);
    settle(g, picking(g));
    expect(names(g, 'graveyard', 1)).toEqual(['Troll']);
  });

  it('a spell with one target: the question says what the target is and what for', () => {
    const g = table(CARDS, [['Fork'], ['Troll']], RECORDS);
    g.put(1, 'Troll');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Fork'), pay: { self: true } });
    if (g.question?.kind === 'choose_modes') g.act({ kind: 'answer', seat: 0, answer: ['0'] as never });
    expect(g.question?.text).toBe('Gabo: choose a target for Fork — deal 4 damage to target creature');
  });
});
