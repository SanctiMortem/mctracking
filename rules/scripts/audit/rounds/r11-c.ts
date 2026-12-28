// @ts-nocheck
// a transcript script, run with tsx
/** Round 11, staged scenes: new targets for what is on the stack (115.7), one for each wording the 37 decks have:
 * "you may choose new targets for target spell or ability", "… for each other spell and ability", "change the target of … with a single
 * target", "… to this creature", and the new targets of a copy (707.10c). */
import { Stage, play } from '../stage';

const RF = 'Return the Favor', DS = 'Deflecting Swat', BB = 'Boltbender', HS = 'Hydroelectric Specimen // Hydroelectric Laboratory', BEND = 'Bolt Bend', ZAP = 'Lightning Bolt';
const M = (n) => Array(n).fill('Mountain');
const T8 = { turn: 8 };

play({
  // Two targets, each asked for; the first stays, the second changes.
  'R11-010'() {
    const s = new Stage('R11-010', [{ battlefield: M(3), hand: [DS] }, { battlefield: M(5), hand: [ZAP, RF] }], T8);
    s.stays(0); s.stays(1); s.will(/target for Lightning Bolt/i, ['You'], 1); s.pass(); s.put(ZAP, 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    s.will(/for Return the Favor/i, { modes: [0, 1] }, 1); s.will(/target for Return the Favor/i, [ZAP], 1, true); s.put(RF, 1, {}, { pay: M(4) }); s.show('Favor cast');
    s.pass(); s.will(/target for Deflecting Swat/i, [RF], 0); s.put(DS, 0, {}, { pay: M(3) }); s.show('Swat cast');
    s.will(/new target for Return the Favor.*this part: copy/i, { raw: [] }, 0); s.will(/new target for Return the Favor.*this part: change/i, [DS], 0);
    s.resolveTop(); s.show('Swat resolved'); s.will(/new target for the copy/i, { raw: [] }, 1); s.resolveTop(); s.show('Favor resolved'); s.settle(); s.show('end');
  },
  // "For each other spell and ability": every one of them, each of its targets.
  'R11-011'() {
    const s = new Stage('R11-011', [{ battlefield: M(5), hand: [BB] }, { battlefield: [...M(5), 'Lab Dragon'], hand: [ZAP, RF] }], T8);
    s.put(BB, 0, { faceDown: 'disguise' }, { pay: M(3) }); s.resolveTop(); s.show('face down'); s.stays(0); s.stays(1);
    s.will(/target for Lightning Bolt/i, ['You'], 1); s.pass(); s.put(ZAP, 1, {}, { pay: ['Mountain'] });
    s.will(/for Return the Favor/i, { modes: [0] }, 1); s.will(/target for Return the Favor/i, [ZAP], 1, true); s.put(RF, 1, {}, { pay: M(3) }); s.show('Favor cast');
    s.pass(); s.act({ kind: 'turn_face_up', seat: 0, iid: s.findAny(BB, 0), pay: { sources: s.sources(M(2), 0) } }, `turns ${BB} face up`); s.replies(); s.show('face up');
    s.will(/Boltbender.*choose new targets/i, true, 0); s.will(/new target for Lightning Bolt/i, ['Opp'], 0); s.will(/new target for Return the Favor/i, { raw: [] }, 0);
    s.resolveTop(); s.show('trigger resolved'); s.settle(); s.show('end');
  },
  // "Change the target of … with a single target", when that target is of several sorts: it has to change when it can.
  'R11-012'() {
    const s = new Stage('R11-012', [{ battlefield: [...M(6), 'Lab Dragon'], hand: [ZAP, BEND] }, { battlefield: M(5), hand: [RF] }], T8);
    s.stays(0); s.stays(1); s.will(/target for Lightning Bolt/i, ['Opp'], 0); s.put(ZAP, 0, {}, { pay: ['Mountain'] }); s.pass();
    s.will(/for Return the Favor/i, { modes: [0] }, 1); s.will(/target for Return the Favor/i, [ZAP], 1); s.put(RF, 1, {}, { pay: M(3) }); s.show('Favor cast');
    s.pass(); s.will(/target for Bolt Bend/i, [RF], 0); s.put(BEND, 0, {}, { pay: ['Mountain'] }); s.show('Bend cast');
    s.will(/new target for Return the Favor/i, [BEND], 0); s.resolveTop(); s.show('Bend resolved'); s.settle(); s.show('end');
  },
  // "Change the target … to this creature": it moves where the creature is a legal target, and stays where it isn't.
  'R11-013'() {
    const s = new Stage('R11-013', [{ battlefield: [...Array(6).fill('Island'), 'Lab Bear'], hand: [HS, HS] }, { battlefield: M(5), hand: [ZAP, RF] }], T8);
    s.stays(0); s.stays(1); s.pass(); s.will(/target for Lightning Bolt/i, ['Lab Bear'], 1); s.put(ZAP, 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    s.pass(); s.put(HS, 0, {}, { pay: Array(3).fill('Island') }); s.resolveTop(); s.show('first Specimen'); s.will(/Hydroelectric.*to this\?/i, true, 0, true); s.resolveTop(); s.show('Bolt moved');
    s.pass(); s.will(/for Return the Favor/i, { modes: [0] }, 1); s.will(/target for Return the Favor/i, [ZAP], 1); s.put(RF, 1, {}, { pay: M(3) }); s.show('Favor cast');
    s.pass(); s.put(HS, 0, {}, { pay: Array(3).fill('Island') }); s.will(/target for Hydroelectric/i, [RF], 0); s.resolveTop(); s.resolveTop(); s.show('Favor stays');
  },
  // The copy of a spell whose target is of several sorts: a new target for it too.
  'R11-014'() {
    const s = new Stage('R11-014', [{ battlefield: M(6), hand: [ZAP, RF] }, { battlefield: M(5), hand: [RF, 'Lab Bolt'] }], T8);
    s.stays(0); s.stays(1); s.will(/target for Lightning Bolt/i, ['Opp'], 0); s.put(ZAP, 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.pass(); s.will(/target for Lab Bolt/i, ['You'], 1); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] });
    s.will(/for Return the Favor/i, { modes: [0] }, 1); s.will(/target for Return the Favor/i, ['Lab Bolt'], 1); s.put(RF, 1, {}, { pay: M(3) }); s.pass();
    s.will(/for Return the Favor/i, { modes: [0] }, 0); s.will(/target for Return the Favor/i, [RF], 0); s.put(RF, 0, {}, { pay: M(3) }); s.show('Favors cast');
    s.will(/new target for the copy of Return the Favor/i, [ZAP], 0); s.will(/copy of Lightning Bolt/i, { raw: [] }, 0); s.will(/copy of Lab Bolt/i, { raw: [] }, 1); s.resolveTop(); s.show('first Favor resolved'); s.settle(); s.show('end');
  },
});
