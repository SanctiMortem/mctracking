/** PREVIEW ONLY. */
import { MOMENTS } from './combatGame';
for (const m of ['pay1', 'pay1f', 'pay1n', 'pay2', 'pay2n', 'pay4', 'payfree', 'payfree6', 'payconv1', 'payconv0', 'payconv', 'payconv2']) { try { const g = MOMENTS[m](); console.log(m, g.where, '| hand', g.t.players[0].zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name).join(', ')); } catch (e) { console.log(m, 'FAILED', String(e).slice(0, 300)); } }
