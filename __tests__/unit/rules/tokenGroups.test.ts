import { apply, createTable, type CardDef } from '@/game';
import { groupOf, tokenGroups } from '@/components/table/tokenGroups';

const def = (name: string): CardDef => ({ id: name, name, typeLine: 'Artifact', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });

describe('token groups (display only)', () => {
  it('groups identical tokens; tapped, countered or attached ones stand apart', () => {
    let t = createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('Forest'), quantity: 5 }] } }]);
    t = { ...t, phase: 'playing', turn: 1 };
    const tre = { ...def('token:Treasure'), name: 'Treasure' };
    t = apply(t, { type: 'token_create', seat: 0, def: tre, count: 5 });
    const ids = t.players[0].zones.battlefield;
    expect(ids).toHaveLength(5);
    expect([...tokenGroups(t, 0).values()]).toEqual([ids]);
    t = apply(t, { type: 'tap', seat: 0, iids: [ids[0]], tapped: true });
    t = apply(t, { type: 'counter', seat: 0, iid: ids[1], kind: 'charge', delta: 1 });
    expect([...tokenGroups(t, 0).values()]).toEqual([ids.slice(2)]);
    expect(groupOf(t, ids[0])).toEqual([ids[0]]);
    expect(groupOf(t, ids[4])).toEqual(ids.slice(2));
  });
});
