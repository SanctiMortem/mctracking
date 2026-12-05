/**
 * Maximum hand size (402.2, 514.1): seven, none with "You have no maximum hand size" (Reliquary
 * Tower, Thought Vessel) while its source is on the battlefield under that player's control,
 * "increased by N". The cleanup asks to discard only above the real maximum, and says why.
 */
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  'Reliquary Tower': ['Land', null, null, 'You have no maximum hand size.\n{T}: Add {C}.'],
  'Thought Vessel': ['Artifact', '{2}', null, 'You have no maximum hand size.\n{T}: Add {C}.'],
  'Spellbook Plus': ['Artifact', '{0}', null, 'Your maximum hand size is increased by two.'],
  Shatter: ['Instant', '{1}{R}', null, 'Destroy target artifact.'],
  Gem: ['Artifact', '{1}', null, ''],
};
const nine = Array(9).fill('Gem');

/** Pass until Gabo's cleanup asks something or the turn passes. */
function toCleanup(g: JudgeTable) {
  for (let i = 0; i < 40 && g.t.turn === 2 && !(g.question && g.question.seat === 0 && /hand size/.test(g.question.text)); i++) {
    if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0);
    else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  }
}

describe('maximum hand size', () => {
  it('with nine cards and no change: discard two, the prompt says the maximum is 7', () => {
    const g = new JudgeTable(CARDS, [{ hand: nine }, {}]);
    toCleanup(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 2, max: 2 });
    expect(g.question?.text).toMatch(/maximum hand size is 7/);
  });

  it('Reliquary Tower: no discard; the turn passes with nine cards', () => {
    const g = new JudgeTable(CARDS, [{ hand: nine, battlefield: ['Reliquary Tower'] }, {}]);
    toCleanup(g);
    expect(g.t.turn).toBe(3);
    expect(g.t.players[0].zones.hand).toHaveLength(9);
  });

  it('"increased by two": nine cards is fine', () => {
    const g = new JudgeTable(CARDS, [{ hand: nine, battlefield: ['Spellbook Plus'] }, {}]);
    toCleanup(g);
    expect(g.t.turn).toBe(3);
  });

  it('Thought Vessel destroyed mid-turn: the limit comes back at cleanup', () => {
    const g = new JudgeTable(CARDS, [{ hand: nine, battlefield: ['Thought Vessel'] }, { hand: ['Shatter'], battlefield: ['Mountain', 'Mountain'] }]);
    g.act(0, { kind: 'pass', seat: 0 });
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Shatter'), pay: { sources: g.find(1, 'Mountain').map((iid) => ({ iid, index: 0 })) } });
    g.answer([g.field(0, 'Thought Vessel')]);
    g.passAll();
    expect(g.field(0, 'Thought Vessel')).toBeUndefined();
    toCleanup(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, min: 2, max: 2 });
  });
});
