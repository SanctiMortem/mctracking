/**
 * Costs are paid as an ability is activated, before it is on the stack (CR 601.2g-h, 602.2b):
 * {T}, life, sacrifices, discards, counters; choices are asked; the price stays paid whatever
 * happens to the ability afterwards.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Vista Lite': ['Land', '{T}, Pay 1 life, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.'],
  'Blood Pact Altar': ['Artifact', 'Pay 2 life: Draw a card.'],
  'Altar Lite': ['Artifact', 'Sacrifice a creature: You gain 2 life.'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Elvish Visionary': ['Creature — Elf', '', ['1', '1']],
  'Looter Lite': ['Artifact', 'Discard a card: You gain 1 life.'],
  Opt: ['Instant', 'You gain 2 life.'],
  Divination: ['Sorcery', 'Draw two cards.'],
};

describe('paying costs before the stack', () => {
  it('"{T}, pay 1 life, sacrifice": all paid as it is activated, then the search resolves', () => {
    const g = new LiveTable(CARDS, [['Vista Lite']]).put(0, 'Vista Lite').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Vista Lite')[0], index: 0 });
    expect(g.t.players[0].life).toBe(39);
    expect(g.field('Vista Lite')).toHaveLength(0);
    expect(g.stackNames()).toEqual(['Vista Lite']);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'search' });
    g.act({ kind: 'answer', seat: 0, answer: [(g.question as { among: string[] }).among[0]] });
    expect(g.field('Forest')).toHaveLength(1);
  });

  it('"Pay 2 life: draw" pays the life automatically', () => {
    const g = new LiveTable(CARDS, [['Blood Pact Altar']]).put(0, 'Blood Pact Altar').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Blood Pact Altar')[0], index: 0 });
    expect(g.t.players[0].life).toBe(38);
    expect(g.snap.notes.join('\n')).not.toMatch(/pay the rest/);
  });

  it('"sacrifice a creature" asks which when there is a choice, and the price stays paid if the ability is removed', () => {
    const g = new LiveTable(CARDS, [['Altar Lite', 'Grizzly Bears', 'Elvish Visionary']]).put(0, 'Altar Lite', 'Grizzly Bears', 'Elvish Visionary').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar Lite')[0], index: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 1 });
    expect(g.snap.stack.items).toHaveLength(0); // nothing on the stack until it's paid
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Elvish Visionary')[0]] });
    expect(g.field('Elvish Visionary')).toHaveLength(0);
    expect(g.field('Grizzly Bears')).toHaveLength(1);
    const id = g.snap.stack.items[0].id;
    g.act({ kind: 'fix', seat: 0, event: { type: 'fix_remove', seat: 0, id, reason: 'countered' } });
    expect(g.field('Elvish Visionary')).toHaveLength(0);
  });

  it('"discard a card" asks which card', () => {
    const g = new LiveTable(CARDS, [['Looter Lite', 'Opt', 'Divination']]).put(0, 'Looter Lite').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Looter Lite')[0], index: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 1 });
    g.act({ kind: 'answer', seat: 0, answer: [g.hand('Divination')] });
    expect(g.t.players[0].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Divination']);
  });
});
