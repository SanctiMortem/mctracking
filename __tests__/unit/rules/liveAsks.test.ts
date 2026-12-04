/**
 * The engine asks instead of guessing: a choice a card gives the player stops the action, asks,
 * and the answer replays it (shock lands, modes, X, kicker, replacement order).
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Blood Crypt': ['Land — Swamp Mountain', '({T}: Add {B} or {R}.)\nAs this land enters, you may pay 2 life. If you don\'t, it enters tapped.'],
  'Dragonskull Summit': ['Land', 'This land enters tapped unless you control a Swamp or a Mountain.\n{T}: Add {B} or {R}.'],
  'Swamp': ['Basic Land — Swamp', '({T}: Add {B}.)'],
  'Mind Rot Choice': ['Sorcery', 'Choose one —\n• Draw a card.\n• You gain 3 life.'],
  'Blaze': ['Sorcery', 'Blaze deals X damage to any target.'],
};

describe('the engine asks instead of guessing', () => {
  it('a shock land asks "pay 2 life?"; paying keeps it untapped, and the replay is one undoable step', () => {
    const g = new LiveTable(CARDS, [['Blood Crypt', 'Blood Crypt']]).act({ kind: 'start' });
    const crypt = g.hand('Blood Crypt');
    g.act({ kind: 'play_land', seat: 0, iid: crypt });
    // Nothing happened yet: the land is still in hand, the engine asks.
    expect(g.t.players[0].zones.hand).toContain(crypt);
    expect(g.snap.pending).toMatchObject({ kind: 'replay', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'pay', costs: '2 life' });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.field('Blood Crypt')).toEqual([crypt]);
    expect(g.t.cards[crypt].tapped).toBe(false);
    expect(g.t.players[0].life).toBe(38);
    expect(g.snap.pending).toBeUndefined();
    expect(g.replayed()).toEqual(g.t);
  });

  it('declining the 2 life: it enters tapped', () => {
    const g = new LiveTable(CARDS, [['Blood Crypt']]).act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Blood Crypt') }).act({ kind: 'answer', seat: 0, answer: false });
    expect(g.t.cards[g.field('Blood Crypt')[0]].tapped).toBe(true);
    expect(g.t.players[0].life).toBe(40);
  });

  it('a shock land dragged onto the battlefield by hand also asks; Cancel makes the move as it was made', () => {
    const g = new LiveTable(CARDS, [['Blood Crypt']]).act({ kind: 'start' });
    const crypt = g.hand('Blood Crypt');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [crypt], to: 'battlefield', played: true }] });
    expect(g.question).toMatchObject({ kind: 'pay' });
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.field('Blood Crypt')).toEqual([crypt]);
    expect(g.snap.pending).toBeUndefined();
  });

  it('"enters tapped unless you control …" is decided by the board, without a question', () => {
    const g = new LiveTable(CARDS, [['Dragonskull Summit', 'Swamp']]).act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Dragonskull Summit') });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.cards[g.field('Dragonskull Summit')[0]].tapped).toBe(true);
    const h = new LiveTable(CARDS, [['Dragonskull Summit', 'Swamp']]).put(0, 'Swamp').act({ kind: 'start' });
    h.act({ kind: 'play_land', seat: 0, iid: h.hand('Dragonskull Summit') });
    expect(h.t.cards[h.field('Dragonskull Summit')[0]].tapped).toBe(false);
  });

  it('a modal spell asks for its mode as it is cast (601.2b)', () => {
    const g = new LiveTable(CARDS, [['Mind Rot Choice']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mind Rot Choice') });
    expect(g.question).toMatchObject({ kind: 'choose_modes', options: ['Draw a card.', 'You gain 3 life.'], min: 1, max: 1 });
    expect(g.snap.stack.items).toHaveLength(0);
    g.act({ kind: 'answer', seat: 0, answer: ['1'] }).act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(43);
  });

  it('X is asked as the spell is cast', () => {
    const g = new LiveTable(CARDS, [['Blaze']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Blaze'), targets: { t0: [{ seat: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'number' });
    g.act({ kind: 'answer', seat: 0, answer: 4 });
    expect(g.snap.stack.items[0].cast?.x).toBe(4);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(36);
  });
});
