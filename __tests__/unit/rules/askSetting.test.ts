/**
 * "Always ask me" or "Skip what I can't do" (rules/engine/asks.ts, docs/ENGINE_SECRETS.md): a question nothing in the hand
 * can answer is asked all the same, unless the player chose to skip it. Seat 0 is Gabo, who has the cards; seat 1 is Ana.
 */
import { viewFor } from '@/game/view';
import { skipsAsks } from '@/rules/engine/asks';
import { snapshotOf, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Rock: ['Artifact', '', undefined, 9, '{9}'],
  ...Object.fromEntries(['Rush', 'Herd', 'Maybe', 'Gift', 'Show', 'Peek', 'Raid'].map((n): [string, CardSpec] => [n, ['Sorcery', '', undefined, 0, '{0}']])),
  Bog: ['Land', 'As Bog enters, you may reveal a Forest card from your hand. If you don\'t, Bog enters tapped.\n{T}: Add {B}.'],
};
const creature = { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'hand', controller: 'you' };
/** What each does, as the records say it. */
const DOES: Record<string, object[]> = {
  Rush: [{ kind: 'move', what: creature, from: 'hand', to: 'battlefield', optional: true }],
  Herd: [{ kind: 'move', what: { ...creature, quantifier: 'any_number' }, from: 'hand', to: 'battlefield' }],
  Maybe: [{ kind: 'may', who: 'you', effects: [{ kind: 'move', what: creature, from: 'hand', to: 'battlefield' }] }],
  Gift: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'spell', zone: 'hand', controller: 'you', stat: { stat: 'mana_value', op: '<=', value: 2 } }, mode: 'cast', optional: true }],
  Show: [{ kind: 'reveal', who: 'you', what: { ...creature } }],
  Peek: [{ kind: 'dig', who: 'you', amount: 1, take: { upTo: 1, what: { quantifier: 'a', noun: 'card', types: ['creature'] }, to: 'battlefield', optional: true }, rest: 'hand' }],
  Raid: [{ kind: 'may', who: 'you', effects: [{ kind: 'exile', what: { quantifier: 'chosen', noun: 'card', types: ['creature'], zone: 'hand', controller: 'opponent' } }] }],
};
const BEHAVIOURS = Object.fromEntries(Object.entries(DOES).map(([name, effects]) => [name, { name, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] } as unknown as CardBehaviour]));
const start = (hand: string[], players = 2) => {
  const g = new LiveTable(CARDS, [hand, ...Array.from({ length: players - 1 }, () => ['Forest'])], BEHAVIOURS);
  return g.act(players > 1 ? { kind: 'start', flow: 'auto' } : { kind: 'start' });
};
const setting = (g: LiveTable, skip: boolean, seat = 0) => g.act({ kind: 'ask_setting', seat, skip });
function plays(g: LiveTable, name: string) {
  if (name === 'Bog') return g.act({ kind: 'play_land', seat: 0, iid: g.hand(name) } as RulesAction);
  g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true } } as RulesAction);
  for (let i = 0; i < 4 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}
/** All that Ana is sent, without the ids. */
const anaReads = (g: LiveTable) => JSON.stringify([snapshotOf(viewFor(g.t, 1))?.pending?.text, snapshotOf(viewFor(g.t, 1))?.pending?.ask, snapshotOf(viewFor(g.t, 1))?.recent]).replace(/"c\d+"/g, '"c"');

describe.each([['Rush', 'Bear'], ['Herd', 'Bear'], ['Gift', 'Bear'], ['Show', 'Bear'], ['Bog', 'Forest']])('%s', (card, fits) => {
  it('asks with nothing that fits, in the same words as with a card that does', () => {
    const without = plays(start([card, 'Rock']), card), having = plays(start([card, fits]), card);
    expect(without.question).toMatchObject({ kind: 'choose_objects', among: [], min: 0 });
    expect(having.question).toMatchObject({ kind: 'choose_objects', among: [having.hand(fits)] });
    expect(anaReads(without)).toBe(anaReads(having));
    // None is the answer, and what follows reads the same as keeping a card that fits.
    for (const g of [without, having]) g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(without.snap.pending).toBeUndefined();
    expect(anaReads(without)).toBe(anaReads(having));
  });
  it('asks nothing of a player who skips what they can\'t do', () => {
    expect(plays(setting(start([card, 'Rock']), true), card).snap.pending).toBeUndefined();
    expect(plays(setting(start([card, fits]), true), card).question).toMatchObject({ kind: 'choose_objects' });
  });
  it('asks nothing with no card in the hand (402.3: everybody sees that), nor alone at a table', () => {
    expect(plays(start([card]), card).snap.pending).toBeUndefined();
    expect(plays(start([card, 'Rock'], 1), card).snap.pending).toBeUndefined();
  });
});

describe('a "you may" before the choice', () => {
  const both = () => [start(['Maybe', 'Rock']), start(['Maybe', 'Bear'])];
  it('is asked, and the choice after a yes too', () => {
    const [without, having] = both().map((g) => plays(g, 'Maybe'));
    expect(anaReads(without)).toBe(anaReads(having));
    for (const g of [without, having]) g.act({ kind: 'answer', seat: 0, answer: true });
    expect(without.question).toMatchObject({ kind: 'choose_objects', among: [] });
    expect(anaReads(without)).toBe(anaReads(having));
  });
  it('is skipped too, by a player who skips', () => {
    const g = plays(setting(start(['Maybe', 'Rock']), true), 'Maybe');
    expect(g.snap.pending).toBeUndefined();
    expect(g.snap.recent?.join(' ') ?? '').not.toMatch(/hand is empty/);
  });
});

describe('the top card of the library', () => {
  it('is looked at with a button, whatever it is; skipped by a player who skips', () => {
    expect(plays(start(['Peek', 'Rock']), 'Peek').question).toMatchObject({ kind: 'dig', fit: [], max: 0 });
    expect(plays(setting(start(['Peek', 'Rock']), true), 'Peek').snap.pending).toBeUndefined();
  });
});

describe('a choice from another player\'s hand', () => {
  // (Ana holds a Forest: nothing there fits.)
  it('gives nothing of that hand away because of the chooser\'s own setting', () => {
    const asked = (...skip: number[]) => { const g = start(['Raid', 'Rock']); skip.forEach((s) => setting(g, true, s)); return !!plays(g, 'Raid').snap.pending; };
    expect([asked(), asked(0), asked(1), asked(0, 1)]).toEqual([true, true, true, false]);
  });
});

describe('the setting', () => {
  it('is each player\'s own, starts as "always", and is kept with the seat', () => {
    const g = start(['Rush', 'Rock']);
    expect(skipsAsks(g.snap, 0)).toBe(false);
    setting(g, true, 1);
    expect([skipsAsks(g.snap, 0), skipsAsks(g.snap, 1)]).toEqual([false, true]);
    expect(plays(g, 'Rush').question).toBeTruthy();
    const swapped = swapSnapshotSeats(g.snap, 0, 1);
    expect([skipsAsks(swapped, 0), skipsAsks(swapped, 1)]).toEqual([true, false]);
    setting(g, false, 1);
    expect(skipsAsks(g.snap, 1)).toBe(false);
  });
  it('chosen during a question, shows at once and counts from the next one', () => {
    const g = plays(start(['Rush', 'Rush', 'Rock']), 'Rush');
    setting(g, true);
    expect(g.question).toMatchObject({ among: [] });
    expect(skipsAsks(g.snap, 0)).toBe(true);
    g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(g.snap.pending).toBeUndefined();
    expect(plays(g, 'Rush').snap.pending).toBeUndefined();
    expect(g.snap.skipAsks).toEqual([0]);
  });
  it('chosen while a land asks what to show: that question stays, answered on the same table', () => {
    const g = plays(start(['Bog', 'Bog', 'Rock']), 'Bog');
    expect(g.snap.pending?.kind).toBe('replay');
    setting(g, true);
    expect(g.question).toMatchObject({ among: [] });
    expect(skipsAsks(g.snap, 0)).toBe(true);
    g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.cards[g.field('Bog')[0]].tapped).toBe(true);
    expect(g.snap.skipAsks).toEqual([0]);
  });
});
