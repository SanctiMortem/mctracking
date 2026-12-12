/**
 * A modal double-faced card with a land face, played as that land (712.12, 305): it uses the turn's
 * land drop, enters with that face up, and is refused once the drop is used. A transforming card
 * with a land back can't be played as its back (712.8a). Made-up cards.
 */
import type { CardDef } from '@/game';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Thorn Ambush // Thorn Vale': ['Instant // Land', ''],
  'Sunken Map // Sunken Vault': ['Enchantment // Land', ''],
};
const face = (name: string, typeLine: string, oracleText: string) => ({ name, typeLine, oracleText, imageNormal: null, imageSmall: null });
const FACES: Record<string, CardDef['faces']> = {
  'Thorn Ambush // Thorn Vale': [face('Thorn Ambush', 'Instant', 'You gain 2 life.'), face('Thorn Vale', 'Land', '{T}: Add {G}.')],
  'Sunken Map // Sunken Vault': [face('Sunken Map', 'Enchantment', 'At the beginning of your upkeep, you may transform this enchantment.'), face('Sunken Vault', 'Land', '{T}: Add {U}.')],
};

function table(hand: string[]) {
  const g = new LiveTable(CARDS, [hand]);
  g.t = { ...g.t, defs: Object.fromEntries(Object.entries(g.t.defs).map(([k, d]) => [k, FACES[d.name] ? { ...d, faces: FACES[d.name] } : d])) };
  g.start = g.t;
  return g.act({ kind: 'start' });
}

describe('a modal double-faced card played as its land face', () => {
  it('uses the land drop and enters with the land face up', () => {
    const g = table(['Thorn Ambush // Thorn Vale']);
    const iid = g.hand('Thorn Ambush // Thorn Vale');
    g.act({ kind: 'play_land', seat: 0, iid, face: 1 });
    expect(g.t.players[0].zones.battlefield).toContain(iid);
    expect(g.t.cards[iid].faceIndex).toBe(1);
  });

  it('with the land drop already used it is refused (305.2)', () => {
    const g = table(['Forest', 'Thorn Ambush // Thorn Vale']);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Thorn Ambush // Thorn Vale'), face: 1 })).toMatch(/already played your land/);
  });

  it('a transforming card is only its front outside the battlefield: not played as its land back (712.8a)', () => {
    const g = table(['Sunken Map // Sunken Vault']);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Sunken Map // Sunken Vault'), face: 1 })).toMatch(/712\.8a/);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Sunken Map // Sunken Vault') })).toMatch(/712\.8a/);
  });
});
