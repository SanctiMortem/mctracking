/**
 * Play council (docs/PLAY_COUNCIL.md), games 1010 and 1011: the chosen modes of one spell done in printed
 * order (a keyword given by an earlier mode counts for a later one), "unless you discard …" carried out,
 * "lands you control enter untapped" against an effect's own "tapped", the X of an enters trigger, and a
 * short payment spending the mana named for it.
 * Made-up cards; records are given directly.
 */
import { apply } from '@/game';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { board, etb, nameOf, names, notes, rec, settle, spell, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)', undefined, 0],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Troll: ['Creature — Troll', '', ['5', '5'], 5],
  Cub: ['Creature — Bear', '', ['1', '1'], 2, '{1}{G}'],
  Relic: ['Artifact', '', undefined, 2],
  Gear: ['Artifact', '', undefined, 1],
  Verdict: ['Instant', '', undefined, 1, '{W}'],
  Sift: ['Instant', '', undefined, 3, '{2}{U}'],
  Lantern: ['Enchantment', '', undefined, 3, '{2}{G}'],
  Scout: ['Sorcery', '', undefined, 2, '{1}{G}'],
  Regrow: ['Sorcery', '', undefined, 2, '{1}{G}'],
  Blaze: ['Enchantment', '', undefined, 2, '{X}{R}{R}'],
  Recall: ['Sorcery', '', undefined, 2, '{1}{W}'],
  Colossus: ['Creature — Giant', '', ['7', '7'], 7, '{5}{G}{G}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  // "Choose one or both — • Choose a creature you control. It gains indestructible until end of turn. • Destroy all creatures."
  Verdict: spell('Verdict', [{ kind: 'choose_modes', min: 1, max: 2, modes: [
    [{ kind: 'choose', who: 'you', choice: 'object', what: { quantifier: 'chosen', types: ['creature'], controller: 'you' } }, { kind: 'grant', what: { quantifier: 'that' }, keywords: ['indestructible'], duration: 'end_of_turn' }],
    [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }],
  ] } as Effect]),
  // "Draw three cards. Then discard two cards unless you discard an artifact card."
  Sift: spell('Sift', [{ kind: 'draw', who: 'you', amount: 3 } as Effect, { kind: 'unless_pays', who: 'you', costs: [{ kind: 'discard', amount: 1, what: { quantifier: 'a', noun: 'card', types: ['artifact'] } }], effects: [{ kind: 'discard', who: 'you', amount: 2 }] } as Effect]),
  // "Lands you control enter untapped."
  Lantern: rec('Lantern', [{ kind: 'replacement', effect: { kind: 'enters_untapped', what: { quantifier: 'each', types: ['land'], controller: 'you' } } } as never]),
  // "Search your library for a basic land card, put it onto the battlefield tapped, then shuffle."
  Scout: spell('Scout', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', supertypes: ['basic'], types: ['land'] }, to: 'battlefield', tapped: true, shuffle: true } as Effect]),
  // "Put a land card from your graveyard onto the battlefield tapped."
  Regrow: spell('Regrow', [{ kind: 'move', what: { quantifier: 'a', types: ['land'], noun: 'card', zone: 'graveyard', controller: 'you' }, from: 'graveyard', to: 'battlefield', tapped: true } as Effect]),
  // "When this enters, it deals X damage to each creature."
  Blaze: rec('Blaze', [etb([{ kind: 'damage', to: { quantifier: 'each', types: ['creature'] }, amount: 'X' } as Effect])]),
  // "Put an enchantment card from your graveyard onto the battlefield."
  Recall: spell('Recall', [{ kind: 'move', what: { quantifier: 'a', types: ['enchantment'], noun: 'card', zone: 'graveyard', controller: 'you' }, from: 'graveyard', to: 'battlefield' } as Effect]),
};
const onField = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of cards) g.put(seat, n); return g; };
/** Put cards from a hand into that seat's graveyard before the game starts. */
function inGraveyard(g: LiveTable, seat: number, ...cards: string[]) {
  for (const n of cards) g.t = apply(g.t, { type: 'move', seat, iids: [g.hand(n, seat)], to: 'graveyard' });
  g.start = g.t;
  return g;
}
/** Resolve everything, writing down each question; `answer` gives the reply (yes when it gives none). */
function play(g: LiveTable, answer: (q: Q) => unknown = () => undefined) {
  const asked: Q[] = [];
  settle(g, (q) => { asked.push(q); const a = answer(q); return a === undefined ? (q.kind === 'choose_objects' ? q.among.slice(0, q.min) : true) : a; });
  return asked;
}
const pick = (g: LiveTable, q: Q, ...cards: string[]) => (q.kind === 'choose_objects' || q.kind === 'search' ? cards.map((n) => q.among.find((i) => nameOf(g, i) === n)!) : undefined);

describe('PC-59: the chosen modes of one spell are done in printed order, and a later mode sees what an earlier one gave (608.2c, 700.2, 702.12b)', () => {
  const run = (modes: string[]) => {
    const g = table(CARDS, [['Verdict', 'Bear', 'Ogre'], ['Troll']], RECORDS);
    onField(g, 0, 'Bear', 'Ogre'); onField(g, 1, 'Troll');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Verdict'), pay: { self: true } });
    const asked = play(g, (q) => (q.kind === 'choose_modes' ? modes : pick(g, q, 'Bear')));
    return { g, asked };
  };

  it('"it gains indestructible" then "destroy all creatures": the chosen creature is not destroyed, every other creature is', () => {
    const { g, asked } = run(['0', '1']);
    expect(asked.map((q) => q.kind)).toEqual(['choose_modes', 'choose_objects']);
    expect(board(g)).toEqual([
      { battlefield: ['Bear 2/2 indestructible'], graveyard: ['Ogre', 'Verdict'] },
      { graveyard: ['Troll'] },
    ]);
  });

  it('only "destroy all creatures" chosen: nothing was made indestructible, all of them are destroyed', () => {
    const { g, asked } = run(['1']);
    expect(asked.map((q) => q.kind)).toEqual(['choose_modes']);
    expect(board(g)).toEqual([{ graveyard: ['Bear', 'Ogre', 'Verdict'] }, { graveyard: ['Troll'] }]);
  });
});

describe('PC-60: "discard two cards unless you discard an artifact card": the cost chosen is carried out (608.2c, 118.3, 701.9a)', () => {
  const run = (hand: string[], answer: (g: LiveTable, q: Q) => unknown) => {
    const g = table(CARDS, [['Sift', ...hand], []], RECORDS);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sift'), pay: { self: true } });
    const asked = play(g, (q) => answer(g, q));
    return { g, asked };
  };
  // (Three Forests are drawn each time: the library holds nothing else.)
  const held = (g: LiveTable) => names(g, 'hand').sort();

  it('yes with one artifact card in hand: that card is discarded, with no "which" question and no other discard', () => {
    const { g, asked } = run(['Relic', 'Bear', 'Ogre'], () => true);
    expect(asked.map((q) => q.kind)).toEqual(['pay']);
    expect(asked[0]).toMatchObject({ seat: 0 });
    expect(names(g, 'graveyard').sort()).toEqual(['Relic', 'Sift']);
    expect(held(g)).toEqual(['Bear', 'Forest', 'Forest', 'Forest', 'Ogre']);
  });

  it('yes with two artifact cards: the player is asked which, among the artifact cards only', () => {
    const { g, asked } = run(['Relic', 'Gear', 'Bear'], (g2, q) => (q.kind === 'choose_objects' ? pick(g2, q, 'Gear') : true));
    expect(asked.map((q) => q.kind)).toEqual(['pay', 'choose_objects']);
    const which = asked[1];
    expect(which).toMatchObject({ seat: 0, min: 1, max: 1 });
    expect((which.kind === 'choose_objects' ? which.among : []).map((i) => nameOf(g, i)).sort()).toEqual(['Gear', 'Relic']);
    expect(names(g, 'graveyard').sort()).toEqual(['Gear', 'Sift']);
    expect(held(g)).toEqual(['Bear', 'Forest', 'Forest', 'Forest', 'Relic']);
  });

  it('no: two cards are discarded, the player choosing which', () => {
    const { g, asked } = run(['Relic', 'Bear', 'Ogre'], (g2, q) => (q.kind === 'pay' ? false : pick(g2, q, 'Bear', 'Ogre')));
    expect(asked.map((q) => q.kind)).toEqual(['pay', 'choose_objects']);
    expect(asked[1]).toMatchObject({ min: 2, max: 2 });
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Ogre', 'Sift']);
    expect(held(g)).toEqual(['Forest', 'Forest', 'Forest', 'Relic']);
  });

  it('no artifact card in hand: the cost can\'t be paid, so it is not offered: two cards are discarded', () => {
    const { g, asked } = run(['Bear', 'Ogre'], (g2, q) => pick(g2, q, 'Bear', 'Ogre'));
    expect(asked.map((q) => q.kind)).toEqual(['choose_objects']);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Ogre', 'Sift']);
    expect(held(g)).toEqual(['Forest', 'Forest', 'Forest']);
  });
});

describe('PC-61: "lands you control enter untapped" also covers a land a spell puts onto the battlefield "tapped" (614.1d, 614.12, 110.5b)', () => {
  const search = (lanternSeat: number | null) => {
    const g = table(CARDS, [['Scout', 'Lantern'], ['Lantern']], RECORDS);
    if (lanternSeat !== null) onField(g, lanternSeat, 'Lantern');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Scout'), pay: { self: true } });
    play(g, (q) => (q.kind === 'search' ? q.among.slice(0, 1) : undefined));
    return g;
  };

  it('a land searched for "onto the battlefield tapped" enters untapped, and the table is told why', () => {
    const g = search(0);
    expect(board(g)[0].battlefield).toEqual(['Forest', 'Lantern']);
    expect(notes(g)).toMatch(/Forest enters untapped \(Lantern\)/);
  });

  it('with no such permanent it enters tapped', () => {
    const g = search(null);
    expect(board(g)[0].battlefield).toEqual(['Forest T']);
    expect(notes(g)).not.toMatch(/enters untapped/);
  });

  it('an opponent\'s "lands you control enter untapped" does nothing for your land', () => {
    const g = search(1);
    expect(board(g)[0].battlefield).toEqual(['Forest T']);
  });

  it('a land returned from the graveyard "tapped" enters untapped too', () => {
    const g = table(CARDS, [['Regrow', 'Lantern', 'Mountain'], []], RECORDS);
    inGraveyard(g, 0, 'Mountain');
    onField(g, 0, 'Lantern');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Regrow'), pay: { self: true } });
    play(g, (q) => pick(g, q, 'Mountain'));
    expect(board(g)[0].battlefield).toEqual(['Lantern', 'Mountain']);
  });
});

describe('PC-62: the X of an enters trigger is the X the spell was cast with; 0 when the permanent was not cast (107.3m)', () => {
  it('cast with X=4: the trigger deals 4 with no "what was X?" question', () => {
    const g = table(CARDS, [['Blaze', ...Array(6).fill('Mountain')], ['Bear', 'Ogre', 'Troll'], []], RECORDS);
    for (let i = 0; i < 6; i++) g.put(0, 'Mountain');
    onField(g, 1, 'Bear', 'Ogre', 'Troll');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Blaze'), info: { x: 4 }, pay: { sources: g.field('Mountain').map((iid) => ({ iid, index: 0 })) } });
    const asked = play(g, (q) => (q.kind === 'number' ? 1 : undefined));
    expect(asked.filter((q) => q.kind === 'number')).toEqual([]);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bear', 'Ogre']);
    expect(names(g, 'battlefield', 1)).toEqual(['Troll']);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('put onto the battlefield without being cast: X is 0, nobody is asked, nothing is dealt', () => {
    const g = table(CARDS, [['Recall', 'Blaze'], ['Bear'], []], RECORDS);
    inGraveyard(g, 0, 'Blaze');
    onField(g, 1, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Recall'), pay: { self: true } });
    const asked = play(g, (q) => (q.kind === 'number' ? 3 : pick(g, q, 'Blaze')));
    expect(asked.filter((q) => q.kind === 'number')).toEqual([]);
    expect(names(g, 'battlefield')).toEqual(['Blaze']);
    expect(names(g, 'battlefield', 1)).toEqual(['Bear']);
  });
});

describe('PC-63: a payment left short "by hand" still spends the mana named for it (601.2h, 106.4)', () => {
  const pool = (g: LiveTable) => Object.values(g.snap.pool?.['0'] ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  const run = () => {
    const g = table(CARDS, [['Colossus', 'Cub', 'Forest', 'Forest', 'Forest'], []], RECORDS);
    for (let i = 0; i < 3; i++) g.put(0, 'Forest');
    g.act({ kind: 'start' });
    return g;
  };

  it('one land named for a spell that costs seven: the spell is cast with the by-hand note, and that one mana is gone', () => {
    const g = run();
    const [first] = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Colossus'), pay: { sources: [{ iid: first, index: 0 }] } });
    expect(g.stackNames()).toEqual(['Colossus']);
    expect(notes(g)).toMatch(/Colossus: the floating mana \(.*\) doesn't cover \{5\}\{G\}\{G\}; pay it by hand/);
    expect(g.t.cards[first].tapped).toBe(true);
    expect(pool(g)).toBe(0);
  });

  it('so it can\'t also pay for the next spell: one more land for {1}{G} is short as well', () => {
    const g = run();
    const [first, second, third] = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Colossus'), pay: { sources: [{ iid: first, index: 0 }] } });
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cub'), pay: { sources: [{ iid: second, index: 0 }] } });
    expect(notes(g)).toMatch(/Cub: the floating mana \(.*\) doesn't cover \{1\}\{G\}; pay it by hand/);
    // Never a guess: the third land is not tapped for the player.
    expect(g.t.cards[third].tapped).toBe(false);
    expect(pool(g)).toBe(0);
  });
});
