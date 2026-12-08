/**
 * The judge-sim seat player (rules/scripts/judge-sim/player.ts) must not crash the sim when the
 * engine asks it to choose from an empty list (round 2: "target which player?" with nobody left).
 * `[].every(...)` is true, so the empty list was read as a player list and `undefined.slice` threw.
 */
import { SeatPlayer } from '@/rules/scripts/judge-sim/player';
import { JudgeTable } from './judgeSimTable';

describe('judge-sim seat player', () => {
  it('answers an empty choose_objects with no picks instead of throwing', () => {
    const g = new JudgeTable({}, [{ battlefield: ['Forest'] }, {}]);
    const p = new SeatPlayer(0, 'Gabo', g.catalog.behaviourOf, () => 0.5);
    const a = p.answer(g.t, { kind: 'choose_objects', seat: 0, among: [], min: 0, max: 1, text: 'Gabo: target player' }, g.snap);
    expect(a).toEqual([]);
  });
});
