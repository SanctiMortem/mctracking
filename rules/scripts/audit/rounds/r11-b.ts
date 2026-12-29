// @ts-nocheck
// a transcript script, run with tsx
/** Round 11, staged scenes: what a player may still do with a creature after combat damage, while it is attacking (510.3, 511.1).
 * Nobody holds priority (but once, in R11-004): the stops are the ones the table gives by itself. */
import { Stage, play } from '../stage';

const REC = 'Reconnaissance', MAZE = 'Maze of Ith';
/** Attacks Opp, nobody blocks, and the first combat damage is dealt. */
const strike = (id, seats, who) => { const s = new Stage(id, seats, { turn: 8 }); s.will(/block/i, { raw: [] }, undefined, true); s.attack(who); s.toDamage(); s.show('damage dealt'); return s; };
const out = (s, name, title) => { s.will(/attacking creature/i, [name], 0); s.use(REC, 0, 0); s.resolveTop(); s.show(title); };

play({
  'R11-004'() {
    const s = strike('R11-004', [{ battlefield: [REC, 'Lab Dragon', 'Lab Bear'] }, {}], ['Lab Dragon', 'Lab Bear']);
    out(s, 'Lab Dragon', 'Dragon out');
    // (Nothing changes between the two: whoever wants the later priority raises a hand for it.)
    s.act({ kind: 'hold', seat: 0, on: true }, 'raises a hand'); s.pass(); s.show('passed'); out(s, 'Lab Bear', 'Bear out');
    if (s.t.step === 'end_of_combat') s.pass(); s.show('after combat');
  },
  // Nothing done after the damage: one pass, and the combat is over (nobody is asked twice for the same).
  'R11-015'() {
    const s = strike('R11-015', [{ battlefield: [REC, 'Lab Dragon'] }, {}], ['Lab Dragon']);
    s.pass(); s.show('passed');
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
    strike('R11-007', [{ battlefield: ['Lab Dragon', ...Array(4).fill('Mountain'), 'War Room', 'Scavenger Grounds'], hand: ['Lab Bolt'] }, { battlefield: [...Array(3).fill('Plains'), 'Mind Stone'], hand: ['Eiganjo, Seat of the Empire'] }], ['Lab Dragon']);
  },
  'R11-008'() {
    const s = strike('R11-008', [{ battlefield: ['Glint-Horn Buccaneer', 'Mountain', 'Mountain'], hand: ['Forest'] }, {}], ['Glint-Horn Buccaneer']);
    s.use('Glint-Horn Buccaneer', 2, 0, { pay: ['Mountain', 'Mountain'] }); s.show('activated'); s.settle(); s.show('drawn');
  },
  'R11-009'() {
    const s = new Stage('R11-009', [{ battlefield: ["Sorrow's Path", 'Lab Dragon', 'Lab Bear'] }, { battlefield: ['Wall of Omens', 'Lab Ox3'] }], { turn: 8, extra: [{ id: 'Lab Ox3', name: 'Lab Ox3', typeLine: 'Creature — Ox', oracleText: 'Reach', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '0', toughness: '8' }] });
    s.attack(['Lab Dragon', 'Lab Bear']); s.block([['Lab Ox3', 'Lab Dragon'], ['Wall of Omens', 'Lab Bear']]); s.show('blocked'); s.toDamage(); s.show('damage dealt');
    s.will(/block/i, ['Lab Ox3', 'Wall of Omens'], 0); s.use("Sorrow's Path", 0, 0); s.show('activated');
  },
});
