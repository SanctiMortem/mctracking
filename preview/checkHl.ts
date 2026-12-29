/** PREVIEW ONLY. The live show's moments in plain Node. */
import { MOMENTS } from './combatGame';
for (const m of ['hl', 'hm', 'hk']) { const g = MOMENTS[m](); console.log(m, g.where, g.t.players.slice(0, 2).map((p) => p.zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name).join(','))); }
const g = MOMENTS.hl(); console.log(g.anaCasts('Grizzly Bears', ['Forest', 'Swamp'], [])); console.log(g.where);
const h = MOMENTS.hl(); console.log(h.anaCasts('Prey Upon', ['Forest'], [[1, 'Craw Wurm'], [0, 'Centaur Courser']])); console.log(h.where);
const k = MOMENTS.hk(); k.act(0, { kind: 'pass', seat: 0 }); console.log(k.anaCasts('Murder', ['Swamp', 'Swamp', 'Swamp'], [[0, 'Centaur Courser']])); console.log(k.where);
