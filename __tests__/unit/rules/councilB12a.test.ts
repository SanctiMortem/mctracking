/**
 * Rules council, block B12a (701.2–701.37, keyword actions): what the section check found, each
 * pinned on the phone path with made-up cards.
 */
import { describe as logLine } from '@/game/describe';
import { normaliseSelf } from '@/rules/behaviour/read';
import { asInstruction } from '@/rules/engine/live';
import { cast, chars, type CardSpec, life, names, notes, printed, rec, settle, setup, spell, table, toStep, toTurn, type LiveTable, type Q } from './liveZonesKit';

const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'order_items' ? q.items.map((i) => i.id) : q.kind === 'choose_option' ? 0 : q.kind === 'order_library' ? { top: q.cards, away: [] } : q.kind === 'search' ? q.among.slice(0, q.max) : true);
const noAttack = (q: Q): unknown => (q.kind === 'choose_objects' && /attack/i.test(q.text) ? [] : first(q));
const face = (name: string, typeLine: string, more: object = {}) => ({ name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, ...more });
const act = (effects: object[]) => ({ kind: 'activated', costs: [], isManaAbility: false, effects }) as never;

describe('701.36a: the token a populate made is "that token" for the rest of the ability', () => {
  const CARDS: Record<string, CardSpec> = {
    Maker: ['Sorcery', 'Create a 3/3 green Beast creature token.'],
    Looper: ['Enchantment', ''],
  };
  // "At the beginning of combat on your turn, populate. The token gains haste. Sacrifice it at the next end step."
  const records = {
    Looper: rec('Looper', [{
      kind: 'triggered', event: { on: 'step', step: 'combat', whose: 'your' },
      effects: [
        { kind: 'keyword_action', name: 'populate', who: 'you', rule: '701.36' },
        { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'permanent' },
        { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] },
      ],
    } as never]),
  };

  it('the copy gains haste (the original doesn\'t) and is sacrificed at the end step', () => {
    const g = table(CARDS, [['Maker', 'Looper'], []], records);
    g.put(0, 'Looper');
    g.act({ kind: 'start' });
    cast(g, 'Maker');
    settle(g, first);
    toStep(g, 'main2', noAttack);
    const beasts = g.field('Beast');
    expect(beasts).toHaveLength(2);
    expect(beasts.map((b) => (chars(g, b)?.keywords ?? []).includes('haste'))).toEqual([false, true]);
    toTurn(g, 1, noAttack);
    expect(g.field('Beast')).toEqual([beasts[0]]);
  });
});

describe('701.27: transform', () => {
  const CARDS: Record<string, CardSpec> = {
    Flipper: ['Creature — Shapeshifter', '', ['1', '1'], 2],
    'Strike // Shore': ['Instant // Land', '', undefined, 2],
    Turner: ['Instant', ''],
  };
  const flip = act([{ kind: 'transform', what: { quantifier: 'this' } }]);
  const records = {
    // "{0}: Transform this." on both faces.
    Flipper: rec('Flipper', [flip], [{ name: 'Flipped', abilities: [flip] }]),
    Turner: spell('Turner', [{ kind: 'transform', what: { quantifier: 'target', noun: 'permanent' } } as never]),
  };
  const game = () => {
    const g = table(CARDS, [['Flipper', 'Strike // Shore', 'Turner', 'Turner'], []], records);
    printed(g, 'Flipper', { faces: [face('Flipper', 'Creature — Shapeshifter', { power: '1', toughness: '1', oracleText: 'Transform this.' }), face('Flipped', 'Creature — Horror', { power: '5', toughness: '5', oracleText: 'Transform this.' })] as never });
    printed(g, 'Strike // Shore', { faces: [face('Strike', 'Instant'), face('Shore', 'Land')] as never });
    g.put(0, 'Flipper', 'Strike // Shore');
    return g;
  };

  it('701.27g: activated twice in response, its ability transforms it once; a later activation turns it back', () => {
    const g = game();
    g.act({ kind: 'start' });
    const it = g.field('Flipper')[0];
    g.act({ kind: 'activate', seat: 0, iid: it, index: 0, pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: it, index: 0, pay: { self: true } });
    expect(g.snap.stack.items).toHaveLength(2);
    settle(g, first);
    expect(g.t.cards[it].faceIndex).toBe(1);
    g.act({ kind: 'activate', seat: 0, iid: it, index: 0, face: 1, pay: { self: true } } as never);
    settle(g, first);
    expect(g.t.cards[it].faceIndex).toBe(0);
  });

  it('701.27e: a permanent whose other face is an instant stays as it is; another effect still transforms a transforming card', () => {
    const g = game();
    const shore = g.field('Strike // Shore')[0];
    setup(g, { type: 'transform', seat: 0, iid: shore });
    g.act({ kind: 'start' });
    expect(g.t.cards[shore].faceIndex).toBe(1);
    cast(g, 'Turner', 0, [shore]);
    settle(g, first);
    expect(g.t.cards[shore].faceIndex).toBe(1);
    const it = g.field('Flipper')[0];
    cast(g, 'Turner', 0, [it]);
    settle(g, first);
    expect(g.t.cards[it].faceIndex).toBe(1);
  });
});

describe('701.23d: a search for simply "a card" finds one; a search for a quality may fail to find (701.23b)', () => {
  const CARDS: Record<string, CardSpec> = {
    Tutor: ['Sorcery', 'Search your library for a card, put that card into your hand, then shuffle.'],
    Fetch: ['Sorcery', 'Search your library for a land card, reveal it, put it into your hand, then shuffle.'],
  };
  const toSearch = (g: LiveTable) => { for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g.question as Extract<Q, { kind: 'search' }>; };

  it('an empty answer is refused, a card is taken', () => {
    const g = table(CARDS, [['Tutor'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Tutor');
    const q = toSearch(g);
    expect(q).toMatchObject({ kind: 'search', min: 1, max: 1 });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [] as never })).toMatch(/701\.23d/);
    g.act({ kind: 'answer', seat: 0, answer: q.among.slice(0, 1) as never });
    settle(g, first);
    expect(names(g, 'hand')).toEqual(['Forest']);
  });

  it('a search for a land card may find nothing', () => {
    const g = table(CARDS, [['Fetch'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Fetch');
    const q = toSearch(g);
    expect(q.kind).toBe('search');
    expect(q.min).toBeUndefined();
    g.act({ kind: 'answer', seat: 0, answer: [] as never });
    settle(g, first);
    expect(names(g, 'hand')).toEqual([]);
  });
});

describe('701.12a / 119.7: a life exchange happens whole or not at all', () => {
  const CARDS: Record<string, CardSpec> = {
    Swap: ['Sorcery', 'Exchange life totals with target opponent.'],
    Hush: ['Enchantment', 'Players can\'t gain life.'],
    Oak: ['Creature — Plant', '', ['0', '13'], 4],
  };
  const records = { Oak: rec('Oak', [act([{ kind: 'exchange_life', who: 'you', with: { quantifier: 'this' } }])]) };

  it('two players: the one who would gain can\'t, so the other doesn\'t lose', () => {
    const g = table(CARDS, [['Swap', 'Hush'], []], records);
    g.put(0, 'Hush');
    setup(g, { type: 'life', seat: 0, delta: -30 });
    g.act({ kind: 'start' });
    cast(g, 'Swap');
    settle(g, first);
    expect(life(g)).toEqual([10, 40]);
    expect(notes(g)).toMatch(/nothing is exchanged.*701\.12a/);
    expect(notes(g)).not.toMatch(/nothing is exchanged.*by hand/);
  });

  it('without that rule the totals are exchanged', () => {
    const g = table(CARDS, [['Swap'], []], records);
    setup(g, { type: 'life', seat: 0, delta: -30 });
    g.act({ kind: 'start' });
    cast(g, 'Swap');
    settle(g, first);
    expect(life(g)).toEqual([40, 10]);
  });

  it('life total and toughness: neither changes when the life can\'t go up', () => {
    const g = table(CARDS, [['Oak', 'Hush'], []], records);
    g.put(0, 'Hush', 'Oak');
    setup(g, { type: 'life', seat: 0, delta: -35 });
    g.act({ kind: 'start' });
    const oak = g.field('Oak')[0];
    g.act({ kind: 'activate', seat: 0, iid: oak, index: 0, pay: { self: true } });
    settle(g, first);
    expect(life(g)[0]).toBe(5);
    expect(chars(g, oak)?.toughness).toBe(13);
  });
});

describe('701.17b: milling', () => {
  const CARDS: Record<string, CardSpec> = { Grinder: ['Artifact', '{T}, Mill three cards: You gain 1 life.'] };

  it('a cost to mill three can\'t be paid from a library of two; from three it can', () => {
    const g = table(CARDS, [['Grinder'], []]);
    g.put(0, 'Grinder');
    setup(g, { type: 'move', seat: 0, iids: g.t.players[0].zones.library.slice(2), to: 'exile' });
    g.act({ kind: 'start' });
    const it = g.field('Grinder')[0];
    const lib = g.t.players[0].zones.library.length;
    expect(lib).toBeLessThan(3);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: it, index: 0, pay: { self: true } })).toMatch(/701\.17b/);
    setup(g, { type: 'move', seat: 0, iids: g.t.players[0].zones.exile.slice(0, 3 - lib), to: 'library' });
    g.act({ kind: 'activate', seat: 0, iid: it, index: 0, pay: { self: true } });
    settle(g, first);
    expect(life(g)[0]).toBe(41);
    expect(g.t.players[0].zones.library).toHaveLength(0);
  });

  it('the log counts the cards the library held', () => {
    const g = table(CARDS, [[], []]);
    setup(g, { type: 'move', seat: 1, iids: g.t.players[1].zones.library.slice(2), to: 'exile' });
    expect(logLine(g.t, { type: 'mill', seat: 1, count: 3 })).toMatch(/^Milled 2 cards \(.+\)$/);
    expect(logLine(g.t, { type: 'mill', seat: 0, count: 3 })).toMatch(/^Milled 3 cards \(.+\)$/);
  });
});

describe('wordings', () => {
  it('a search limit the engine applied is not left "by hand"', () => {
    expect(asInstruction('Ana searches only the top 4 cards of the library (Warden)')).not.toMatch(/by hand/);
  });
  it('a card\'s name is replaced as a whole word only', () => {
    expect(normaliseSelf('Proliferate.', 'Prolif')).toBe('Proliferate.');
    expect(normaliseSelf('Prolif deals 2 damage. Put a counter on Prolif.', 'Prolif')).toBe('this deals 2 damage. Put a counter on this.');
    expect(normaliseSelf('Kang\'s power', 'Kang the Old', 'Legendary Creature')).toBe('this\'s power');
  });
});

describe('701.22c: other players scry', () => {
  const CARDS: Record<string, CardSpec> = {
    Omen: ['Sorcery', 'Each player scries 1.'],
    Glimpse: ['Sorcery', 'Target player scries 2.'],
  };

  it('each player is asked in turn order; a target player scries their own library', () => {
    const g = table(CARDS, [['Omen', 'Glimpse'], []]);
    g.act({ kind: 'start' });
    const asked: string[] = [];
    const seen = (q: Q): unknown => { if (q.kind === 'order_library') asked.push(`${q.seat}:${q.cards.length}`); return first(q); };
    cast(g, 'Omen');
    settle(g, seen);
    expect(asked).toEqual(['0:1', '1:1']);
    cast(g, 'Glimpse', 0, [{ seat: 1 }]);
    settle(g, seen);
    expect(asked).toEqual(['0:1', '1:1', '1:2']);
    expect(notes(g)).not.toMatch(/scry/i);
  });
});

describe('cancelling a question', () => {
  const CARDS: Record<string, CardSpec> = { Zap: ['Instant', 'Destroy target creature.'] };

  it('a spell abandoned while its target is chosen is taken back (601.2, 730.1); the engine goes on', () => {
    const g = table(CARDS, [['Zap', 'Bear'], []]);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { self: true } });
    expect(g.snap.pending?.kind).toBe('targets');
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.snap.pending).toBeUndefined();
    expect(g.snap.stuck).toBeUndefined();
    expect(names(g, 'hand')).toEqual(['Zap']);
    cast(g, 'Zap', 0, [g.field('Bear')[0]]);
    settle(g, first);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Zap']);
  });
});
