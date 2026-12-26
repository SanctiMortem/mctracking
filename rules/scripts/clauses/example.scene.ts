/** One clause on a stage, as an example for a judge who isn't sure what the engine does (rules/scripts/audit/stage.ts). */
import { Stage } from '../audit/stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const s = new Stage('Sun Titan: which card comes back', [{ hand: ['Sun Titan'], battlefield: n(6, 'Plains'), graveyard: ['Lab Bear', 'Rancor', 'Lab Dragon'] }, { battlefield: ['Lab Elf'] }]);
s.will(/target/i, 'Lab Bear'); // the answer to a question whose words match
s.put('Sun Titan'); // cast from the hand, paid with the lands there
s.settle(); // pass and answer until the stack is empty
s.show('after');
