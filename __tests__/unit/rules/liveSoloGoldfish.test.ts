/**
 * A solo table (the goldfish, seat -1, has no zones): player-target effects that need cards do
 * nothing to the goldfish instead of crashing. Bojuka Bog targeting the goldfish, or you; a draw,
 * discard and mill aimed at "target player" with the goldfish chosen.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bog: ['Land', "This land enters tapped.\nWhen this land enters, exile target player's graveyard.\n{T}: Add {B}."],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Mind: ['Sorcery', 'Target player draws two cards, then discards a card.', undefined, 0, '{0}'],
  Mill: ['Sorcery', 'Target player mills three cards.', undefined, 0, '{0}'],
};

function bog(pick: string) {
  const g = new LiveTable(CARDS, [['Bog', 'Bear']]).act({ kind: 'start' });
  g.t = { ...g.t, players: g.t.players.map((p) => ({ ...p, zones: { ...p.zones, graveyard: [...p.zones.graveyard, ...p.zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear')], hand: p.zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name !== 'Bear') } })) };
  g.act({ kind: 'play_land', seat: 0, iid: g.hand('Bog') });
  for (let i = 0; i < 4 && g.question; i++) g.act({ kind: 'answer', seat: 0, answer: g.question.kind === 'choose_objects' ? [pick] : 0 });
  while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}

describe('solo table: player targets and the goldfish', () => {
  it('Bojuka Bog at the goldfish: no crash, your graveyard stays', () => {
    const g = bog('p-1');
    expect(g.t.players[0].zones.graveyard).toHaveLength(1);
    expect(g.field('Bog')).toHaveLength(1);
  });
  it('Bojuka Bog at yourself: your graveyard is exiled', () => {
    const g = bog('p0');
    expect(g.t.players[0].zones.graveyard).toHaveLength(0);
    expect(g.t.players[0].zones.exile).toHaveLength(1);
  });
  it('draw, discard and mill aimed at the goldfish do nothing and crash nothing', () => {
    for (const spell of ['Mind', 'Mill']) {
      const g = new LiveTable(CARDS, [[spell]]).act({ kind: 'start' });
      const before = g.t.players[0].zones.hand.length;
      g.act({ kind: 'cast', seat: 0, iid: g.hand(spell) });
      for (let i = 0; i < 4 && g.question; i++) g.act({ kind: 'answer', seat: 0, answer: g.question.kind === 'choose_objects' ? ['p-1'] : 0 });
      while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
      expect(g.t.players[0].zones.hand.length).toBe(before - 1);
    }
  });
});
