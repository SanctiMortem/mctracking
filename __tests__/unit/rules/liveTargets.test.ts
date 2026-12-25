/**
 * Targets on the real server path (J02, J03, J04): "any target" offers players, counterspells
 * offer spells on the stack (filtered by their words), hexproof and shroud stop targeting, and
 * ward counters an opponent's spell unless they pay.
 */
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Bolt: ['Instant', '{R}', null, 'Bolt deals 3 damage to any target.'],
  Shield: ['Instant', '{U}', null, 'Counter target instant or sorcery spell.'],
  Murder: ['Instant', '{B}', null, 'Destroy target creature.'],
  Veil: ['Creature — Bear', '{2}{G}', ['3', '3'], 'Shroud'],
  Guard: ['Creature — Bear', '{2}{G}', ['3', '3'], 'Ward {2}'],
  Cover: ['Instant', '{G}', null, 'Target creature you control gains hexproof until end of turn.'],
  Smash: ['Instant', '{R}', null, 'Destroy target artifact. Destroy target enchantment.'],
  Relic: ['Artifact', '{2}', null, ''],
  Charm: ['Enchantment', '{1}', null, ''],
};

const among = (g: JudgeTable) => (g.question as { among: string[] }).among;

describe('targets', () => {
  it('"any target" offers every player, you included, and creatures', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bolt'], battlefield: ['Mountain'] }, { battlefield: ['Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bolt'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    expect(among(g)).toEqual(['p0', 'p1', g.field(1, 'Bear')]);
    g.answer(['p1']);
    g.passAll();
    expect(g.t.players[1].life).toBe(37);
  });

  it('"counter target instant or sorcery spell" offers the Bolt, not a creature spell', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear', 'Bolt'], battlefield: ['Forest', 'Forest', 'Mountain'] }, { hand: ['Shield'], battlefield: ['Island'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bolt'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    g.answer(['p1']);
    g.act(0, { kind: 'pass', seat: 0 });
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Shield'), pay: { sources: [{ iid: g.field(1, 'Island'), index: 0 }] } });
    const bolt = g.snap.stack.items.find((i) => i.source.name === 'Bolt')!;
    expect(among(g)).toEqual([bolt.id]);
  });

  it("shroud: nobody can target it, its controller included", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Murder'], battlefield: ['Swamp', 'Veil', 'Bear'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: { sources: [{ iid: g.field(0, 'Swamp'), index: 0 }] } });
    expect(among(g)).toEqual([g.field(0, 'Bear')]);
  });

  it('granted hexproof stops an opponent, not its controller', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Cover', 'Murder'], battlefield: ['Forest', 'Swamp', 'Bear'] }, { hand: ['Murder'], battlefield: ['Swamp'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Cover'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } });
    if (g.question) g.answer([g.field(0, 'Bear')]);
    g.passAll();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: { sources: [{ iid: g.field(0, 'Swamp'), index: 0 }] } });
    expect(among(g)).toContain(g.field(0, 'Bear'));
  });

  it("ward {2}: the opponent's Murder is countered unless they pay", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Murder', 'Murder'], battlefield: ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['Guard'] }]);
    const guard = g.field(1, 'Guard');
    const [m1, m2] = g.find(0, 'Murder', 'hand');
    const [s1, s2, s3] = g.find(0, 'Swamp');
    g.act(0, { kind: 'cast', seat: 0, iid: m1, pay: { sources: [{ iid: s1, index: 0 }] } });
    g.answer([guard]);
    // 702.21a: the ward trigger is on the stack above the spell; it asks as it resolves.
    expect(g.snap.stack.items).toHaveLength(2);
    g.passAll();
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0, costs: '{2}' });
    g.answer(false);
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].zones.graveyard).toContain(m1);
    expect(g.field(1, 'Guard')).toBe(guard);
    // Pays this time (two Swamps tapped for it first): the Murder stays and kills it.
    g.act(0, { kind: 'cast', seat: 0, iid: m2, pay: { sources: [{ iid: s2, index: 0 }, { iid: s3, index: 0 }] } });
    g.answer([guard]);
    g.passAll();
    g.answer(true);
    expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Murder']);
    g.passAll();
    expect(g.field(1, 'Guard')).toBeUndefined();
  });

  it('two required targets, the second with none legal: refused as it is cast, never stuck on the first question (601.2c)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Smash'], battlefield: ['Mountain'] }, { battlefield: ['Relic'] }]);
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Smash'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } })).toMatch(/no legal target/);
    expect(g.snap.pending).toBeUndefined();
    const ok = new JudgeTable(CARDS, [{ hand: ['Smash'], battlefield: ['Mountain'] }, { battlefield: ['Relic', 'Charm'] }]);
    ok.act(0, { kind: 'cast', seat: 0, iid: ok.hand(0, 'Smash'), pay: { sources: [{ iid: ok.field(0, 'Mountain'), index: 0 }] } });
    ok.answer([ok.field(1, 'Relic')]);
    ok.answer([ok.field(1, 'Charm')]);
    ok.passAll();
    expect([ok.field(1, 'Relic'), ok.field(1, 'Charm')]).toEqual([undefined, undefined]);
  });
});
