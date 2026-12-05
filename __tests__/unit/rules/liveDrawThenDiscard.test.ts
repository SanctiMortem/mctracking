/**
 * 608.2c: a spell's instructions happen in the order printed. "Draw two cards, then discard two
 * cards" (Faithless Looting, Careful Study, Frantic Search) draws first, and the discard is chosen
 * from the hand with the new cards in it. An additional cost ("As an additional cost to cast this
 * spell, discard a card": Tormenting Voice, Cathartic Reunion, Thrill of Possibility) is paid as
 * it's cast, before anything is drawn (601.2b, 601.2h).
 */
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  Looting: ['Sorcery', '{R}', null, 'Draw two cards, then discard two cards.\nFlashback {2}{R}'],
  Study: ['Sorcery', '{U}', null, 'Draw two cards, then discard two cards.'],
  'Frantic Search': ['Instant', '{2}{U}', null],
  Voice: ['Sorcery', '{1}{R}', null, 'As an additional cost to cast this spell, discard a card.\nDraw two cards.'],
  Reunion: ['Instant', '{1}{R}', null, 'As an additional cost to cast this spell, discard two cards.\nDraw three cards.'],
  Thrill: ['Instant', '{1}{R}', null, 'As an additional cost to cast this spell, discard a card.\nDraw two cards.'],
  Ox: ['Creature — Ox', '{1}{G}', ['2', '2'], ''],
  Elk: ['Creature — Elk', '{1}{G}', ['2', '2'], ''],
  Gem: ['Artifact', '{1}', null, ''],
  Coin: ['Artifact', '{1}', null, ''],
};
const names = (g: JudgeTable, ids: string[]) => ids.map((i) => g.t.defs[g.t.cards[i].defId].name).sort();

describe('draw, then discard: in printed order (608.2c)', () => {
  for (const spell of ['Looting', 'Study']) {
    it(`${spell}: the discard choice includes the two cards just drawn`, () => {
      const g = new JudgeTable(CARDS, [{ hand: [spell, 'Ox'], battlefield: ['Mountain', 'Island'], library: ['Gem', 'Coin'] }, {}]);
      const land = g.field(0, spell === 'Looting' ? 'Mountain' : 'Island');
      g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, spell), pay: { sources: [{ iid: land, index: 0 }] } });
      g.passAll();
      const q = g.question as { kind: string; among: string[]; min: number };
      expect(q.kind).toBe('choose_objects');
      expect(names(g, q.among)).toEqual(['Coin', 'Gem', 'Ox']);
      // Discard the two new cards: the Ox stays.
      g.answer(q.among.filter((i) => names(g, [i])[0] !== 'Ox'));
      expect(names(g, g.t.players[0].zones.hand)).toEqual(['Ox']);
      expect(names(g, g.t.players[0].zones.graveyard)).toEqual(['Coin', 'Gem', spell].sort());
    });
  }

  it('Faithless Looting by flashback from the graveyard: draws, then discards, then is exiled (702.34a)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Ox', 'Elk'], graveyard: ['Looting'], battlefield: ['Mountain', 'Mountain', 'Mountain'], library: ['Gem', 'Coin'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.find(0, 'Looting', 'graveyard')[0], info: { alt: 'flashback' }, pay: { sources: g.find(0, 'Mountain').map((iid) => ({ iid, index: 0 })) } });
    g.passAll();
    const q = g.question as { among: string[] };
    expect(names(g, q.among)).toEqual(['Coin', 'Elk', 'Gem', 'Ox']);
    g.answer(q.among.filter((i) => ['Ox', 'Elk'].includes(names(g, [i])[0])));
    expect(names(g, g.t.players[0].zones.hand)).toEqual(['Coin', 'Gem']);
    expect(g.find(0, 'Looting', 'exile')).toHaveLength(1);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
  });

  it('Frantic Search (council record): draw two, then discard two from the hand with them', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Frantic Search', 'Ox'], battlefield: ['Island', 'Island', 'Island'], library: ['Gem', 'Coin'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Frantic Search'), pay: { sources: g.find(0, 'Island').map((iid) => ({ iid, index: 0 })) } });
    g.passAll();
    expect(names(g, (g.question as { among: string[] }).among)).toEqual(['Coin', 'Gem', 'Ox']);
  });
});

describe('a real additional cost is paid as it is cast, before the draw (601.2b)', () => {
  for (const [spell, n, drawn] of [['Voice', 1, 2], ['Thrill', 1, 2], ['Reunion', 2, 3]] as const) {
    it(`${spell}: discard ${n} as it's cast (only cards already in hand), then draw ${drawn}`, () => {
      const g = new JudgeTable(CARDS, [{ hand: [spell, 'Ox', 'Elk'], battlefield: ['Mountain', 'Mountain'], library: ['Gem', 'Coin', 'Gem'] }, {}]);
      g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, spell), pay: { sources: g.find(0, 'Mountain').map((iid) => ({ iid, index: 0 })) } });
      if (g.question) {
        expect(names(g, (g.question as { among: string[] }).among)).toEqual(['Elk', 'Ox']);
        g.answer([g.hand(0, 'Ox')]);
      }
      expect(g.find(0, 'Ox', 'graveyard')).toHaveLength(1);
      g.passAll();
      expect(g.t.players[0].zones.hand.length).toBe(2 - n + drawn);
    });
  }
  it("Tormenting Voice can't be cast with no other card in hand", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Voice'], battlefield: ['Mountain', 'Mountain'] }, {}]);
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Voice') })).toMatch(/discard/);
  });
});
