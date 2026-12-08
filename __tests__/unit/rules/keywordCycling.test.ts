/**
 * Cycling and typecycling (702.29) from the phone: "{cost}, Discard this card: Draw a card" is a
 * real activated ability of the card in hand; "[type]cycling" searches; "when you cycle this card"
 * and "whenever you cycle a card" trigger.
 */
import { withKeywordAbilities } from '@/rules/engine/catalog';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Thicket Tri-Land': ['Land — Forest Plains', 'This land enters tapped.\nCycling {3}'],
  'Wandering Ox': ['Creature — Ox', 'Cycling {2}', ['2', '4'], 4, '{3}{G}'],
  'Scout of the Woods': ['Creature — Elf Scout', 'Forestcycling {2}', ['3', '3'], 5, '{4}{G}'],
  'Hill Courier': ['Creature — Human', 'Basic landcycling {1}', ['2', '2'], 3, '{2}{G}'],
  'Bloodletter': ['Creature — Vampire', 'Cycling—Pay 2 life.', ['2', '2'], 3, '{2}{B}'],
  'Parting Gift': ['Creature — Spirit', 'Cycling {1}', ['1', '1'], 2, '{1}{W}'],
  'Cycle Shrine': ['Enchantment', ''],
};
const names = (g: LiveTable, zone: 'hand' | 'graveyard' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
/** The index of the card's expanded keyword ability. */
const ability = (g: LiveTable, name: string, keyword: string) => g.behaviours[name]!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === keyword);
const record = (name: string, abilities: CardBehaviour['faces'][number]['abilities']): CardBehaviour =>
  withKeywordAbilities({ oracleId: name, name, faces: [{ name, abilities }], source: 'council', version: 1, schema: 1 } as CardBehaviour);

describe('cycling (702.29)', () => {
  it('"Cycling {2}": discard it from hand, then draw a card as the ability resolves', () => {
    const g = new LiveTable(CARDS, [['Wandering Ox']]).act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Wandering Ox'), index: ability(g, 'Wandering Ox', 'cycling'), pay: { self: true } });
    // 602.2b: the cost is paid at once (the card is in the graveyard); the draw waits on the stack.
    expect(names(g, 'graveyard')).toEqual(['Wandering Ox']);
    expect(g.stackNames()).toEqual(['Wandering Ox']);
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].zones.hand.length).toBe(hand);
    expect(g.stackNames()).toEqual([]);
  });

  it('a tri-land with cycling cycles from the hand, at instant speed (an opponent\'s turn too)', () => {
    const g = new LiveTable(CARDS, [['Forest'], ['Thicket Tri-Land']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'activate', seat: 1, iid: g.hand('Thicket Tri-Land', 1), index: ability(g, 'Thicket Tri-Land', 'cycling'), pay: { self: true } });
    expect(names(g, 'graveyard', 1)).toEqual(['Thicket Tri-Land']);
  });

  it('it only works from the hand', () => {
    const g = new LiveTable(CARDS, [['Wandering Ox']]).put(0, 'Wandering Ox').act({ kind: 'start' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Wandering Ox')[0], index: ability(g, 'Wandering Ox', 'cycling'), pay: { self: true } })).toMatch(/only from your hand/);
  });

  it('"Cycling—Pay 2 life": the life is paid', () => {
    const g = new LiveTable(CARDS, [['Bloodletter']]).act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Bloodletter'), index: ability(g, 'Bloodletter', 'cycling') });
    expect(g.t.players[0].life).toBe(38);
    expect(names(g, 'graveyard')).toEqual(['Bloodletter']);
  });

  it('forestcycling searches the library for a Forest card (702.29e)', () => {
    const g = new LiveTable(CARDS, [['Scout of the Woods']]).act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Scout of the Woods'), index: ability(g, 'Scout of the Woods', 'forestcycling'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    const q = g.question!;
    expect(q.kind).toBe('search');
    if (q.kind !== 'search') throw new Error('no search');
    expect(q.among.length).toBeGreaterThan(0);
    const before = names(g, 'hand').filter((n) => n === 'Forest').length;
    g.act({ kind: 'answer', seat: 0, answer: [q.among[0]] });
    expect(names(g, 'hand').filter((n) => n === 'Forest').length).toBe(before + 1);
    expect(names(g, 'graveyard')).toEqual(['Scout of the Woods']);
  });

  it('basic landcycling finds basic lands only', () => {
    const g = new LiveTable(CARDS, [['Hill Courier', 'Thicket Tri-Land']]).act({ kind: 'start' });
    // Put the nonbasic land back on top of the library: it must not be offered.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Thicket Tri-Land')], to: 'library', where: 'top' }] });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Hill Courier'), index: ability(g, 'Hill Courier', 'basic landcycling'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    const q = g.question!;
    if (q.kind !== 'search') throw new Error('no search');
    expect(q.among.map((i) => g.t.defs[g.t.cards[i].defId].name).every((n) => n === 'Forest')).toBe(true);
    expect(q.among.length).toBe(8);
  });

  it('"when you cycle this card" and "whenever you cycle a card" trigger (702.29c)', () => {
    const gift = record('Parting Gift', [
      { kind: 'keyword', name: 'cycling', param: '{1}' },
      { kind: 'triggered', event: { on: 'cycles', who: 'you', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] },
    ]);
    const shrine = record('Cycle Shrine', [
      { kind: 'triggered', event: { on: 'cycles', who: 'you', what: { quantifier: 'a', noun: 'card' } }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] },
    ]);
    const g = new LiveTable(CARDS, [['Parting Gift', 'Cycle Shrine'], ['Forest']], { 'Parting Gift': gift, 'Cycle Shrine': shrine }).put(0, 'Cycle Shrine').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Parting Gift'), index: ability(g, 'Parting Gift', 'cycling'), pay: { self: true } });
    // The draw, then both triggers above it (asked to order them, or put in order).
    if (g.question?.kind === 'order_items') g.act({ kind: 'answer', seat: 0, answer: g.question.items.map((x) => x.id) });
    expect(g.snap.stack.items.length).toBe(3);
    for (let k = 0; k < 6 && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.t.players[0].life).toBe(43);
    expect(g.t.players[1].life).toBe(39);
  });
});
