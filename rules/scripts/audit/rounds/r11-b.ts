// @ts-nocheck
// a transcript script, run with tsx
/** Round 11, staged scenes: what a player may still do with a creature after combat damage, while it is attacking (510.3, 511.1).
 * Nobody holds priority: the stops are the ones the table gives by itself. */
import { Stage, play } from '../stage';

const REC = 'Reconnaissance', MAZE = 'Maze of Ith';
/** Attacks Opp, nobody blocks, and the first combat damage is dealt. */
const strike = (id, seats, who) => { const s = new Stage(id, seats, { turn: 8 }); s.will(/block/i, { raw: [] }, undefined, true); s.attack(who); s.toDamage(); s.show('damage dealt'); return s; };
const out = (s, name, title) => { s.will(/attacking creature/i, [name], 0); s.use(REC, 0, 0); s.resolveTop(); s.show(title); };

play({
  'R11-004'() {
    const s = strike('R11-004', [{ battlefield: [REC, 'Lab Dragon', 'Lab Bear'] }, {}], ['Lab Dragon', 'Lab Bear']);
    out(s, 'Lab Dragon', 'Dragon out'); s.pass(); s.show('passed'); out(s, 'Lab Bear', 'Bear out');
    if (s.t.step === 'end_of_combat') s.pass(); s.show('after combat');
  },
  'R11-005'() {
    const s = strike('R11-005', [{ battlefield: [REC, 'Fencing Ace', 'Lab Bear'] }, {}], ['Fencing Ace', 'Lab Bear']);
    out(s, 'Fencing Ace', 'Ace out'); s.toDamage(); s.show('second damage');
  },
  'R11-006'() {
    const s = strike('R11-006', [{ battlefield: ['Lab Dragon'] }, { battlefield: [MAZE] }, { battlefield: [MAZE] }], ['Lab Dragon']);
    s.will(/attacking/i, ['Lab Dragon'], 1); s.use(MAZE, 0, 1); s.resolveTop(); s.show('Maze resolved');
    s.pass(); s.show('passed');
  },
  'R11-007'() {
    const s = strike('R11-007', [{ battlefield: ['Lab Dragon', 'Mountain', 'Forest'], hand: ['Lab Bolt'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], ['Lab Dragon']);
  },
});
