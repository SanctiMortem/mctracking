/**
 * J01 (800.4a), J43 (903.9a / 704.6d), J15 (704.5j) on the server path: a player who lost takes
 * their permanents and control of borrowed ones with them; a commander put into a graveyard or
 * exile asks its owner once; the legend rule asks which one to keep.
 */
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Steal: ['Sorcery', '{R}', null, 'Gain control of target creature.'],
  'Skullbriar, the Walking Grave': ['Legendary Creature — Zombie Elemental', '{B}{G}', ['1', '1']],
};

describe('a commander put into a graveyard (903.9a)', () => {
  const setup = () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Forest'] }, { commander: 'Skullbriar, the Walking Grave' }]);
    const sk = g.find(1, 'Skullbriar, the Walking Grave', 'command')[0];
    g.manual(1, [{ type: 'move', seat: 1, iids: [sk], to: 'battlefield' }]);
    g.manual(1, [{ type: 'move', seat: 1, iids: [sk], to: 'graveyard' }]);
    return { g, sk };
  };
  it('yes: it goes to the command zone', () => {
    const { g, sk } = setup();
    expect(g.question).toMatchObject({ kind: 'may', seat: 1 });
    g.answer(true);
    expect(g.t.players[1].zones.command).toContain(sk);
  });
  it('no: it stays, and nobody is asked or told again on later steps', () => {
    const { g, sk } = setup();
    g.answer(false);
    expect(g.t.players[1].zones.graveyard).toContain(sk);
    for (let i = 0; i < 4; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.question).toBeUndefined();
    expect(g.snap.notes.filter((n) => n.includes('704.6d'))).toEqual([]);
  });
});

describe('a player who lost (800.4a)', () => {
  it("their permanents leave; a creature they'd taken goes back to its owner", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Steal'], battlefield: ['Mountain'] }, { battlefield: ['Bear'] }, { battlefield: ['Bear'] }]);
    const theirs = g.field(1, 'Bear');
    // Gabo takes Ana's Bear (a control effect), then Gabo loses: the Bear goes back to Ana.
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Steal'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    if (g.question) g.answer([theirs]);
    g.passAll();
    expect(g.t.cards[theirs].controller).toBe(0);
    g.manual(0, [{ type: 'life', seat: 0, delta: -40 }]);
    expect(g.t.players[0].lost).toBeTruthy();
    expect(g.t.cards[theirs].controller).toBe(1);
    expect(g.t.players[1].zones.battlefield).toContain(theirs);
    expect(g.t.players.flatMap((p) => p.zones.battlefield).filter((i) => g.t.cards[i].owner === 0)).toEqual([]);
  });

  it('the old check: their own permanents leave', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Bear', 'Forest'] }, { battlefield: ['Bear'] }, {}]);
    const mine = g.field(1, 'Bear');
    g.manual(1, [{ type: 'life', seat: 1, delta: -40 }]);
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.t.players.flatMap((p) => p.zones.battlefield)).not.toContain(mine);
  });
});
