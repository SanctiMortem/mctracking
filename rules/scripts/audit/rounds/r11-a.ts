// @ts-nocheck
// a transcript script, run with tsx
/** Round 11, staged scenes: cards revealed or exiled from the libraries of several players at once (whose each one is);
 * cards revealed until enough of them are found, whose own triggers are then ordered. */
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const LIBS = [['Sol Ring'], ['Forest', 'Lightning Bolt'], ['Lab Bear'], ['Swamp', 'Island', 'Llanowar Elves']];
const res = (s, title) => { s.resolveTop(); s.show(title); };

play({
  'R11-001'() {
    const s = new Stage('R11-001', [{ battlefield: ['Etali, Primal Storm'], library: LIBS[0] }, ...LIBS.slice(1).map((library) => ({ library }))], { turn: 8 });
    s.will(/cast any of them/i, ['Lab Bear'], 0); s.will(/block/i, { raw: [] }, undefined, true);
    s.attack(['Etali, Primal Storm']); s.show('attack trigger'); res(s, 'trigger resolved'); res(s, 'spell resolved');
  },
  'R11-002'() {
    const s = new Stage('R11-002', [{ battlefield: n(7, 'Mountain'), hand: ['Etali, Primal Conqueror'], library: LIBS[0] }, ...LIBS.slice(1).map((library) => ({ library }))], { turn: 8 });
    s.will(/cast any of them/i, ['Llanowar Elves'], 0);
    s.put(s.findAny('Etali, Primal Conqueror', 0), 0, {}, { pay: n(7, 'Mountain') }); res(s, 'Etali resolved'); res(s, 'trigger resolved'); res(s, 'spell resolved');
  },
  'R11-003'() {
    const library = ['Forest', 'Elvish Visionary', 'Lab Bear', 'Wood Elves', 'Lab Relic', 'Llanowar Elves', 'Lab Dragon', 'Forest', 'Island'];
    const s = new Stage('R11-003', [{ battlefield: [...n(3, 'Lab Elf'), ...n(7, 'Forest')], hand: ['Kindred Summons'], library }, { library: n(4, 'Swamp') }, { library: n(4, 'Plains') }], { turn: 8 });
    s.will(/type/i, (q) => Math.max(0, q.options.indexOf('Elf')), 0); s.will(/search/i, { raw: [] }, 0, true);
    s.put('Kindred Summons', 0, {}, { pay: n(7, 'Forest') }); s.show('Summons cast'); res(s, 'Summons resolved');
  },
});
