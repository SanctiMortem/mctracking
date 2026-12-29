/** PREVIEW ONLY. The damaged numbers' moments in plain Node. */
import { MOMENTS } from './combatGame';
const show = (g: any, seat: number) => ['Centaur Courser', 'Hill Giant', 'Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Boggart Brute', 'Colossal Dreadmaw'].map((n) => { const i = g.field(seat, n)[0]; return `${n}: dmg ${g.snap.overlay.damage[i] ?? 0} ${JSON.stringify(g.t.cards[i]?.counters)}`; }).join('; ');
for (const [m, s] of [['nb', 0], ['nt', 2], ['na', 0], ['nw', 0], ['nf', 0]] as const) { try { const g = MOMENTS[m](); console.log(m, g.where, '\n  ', show(g, s)); if (m[1] === 'w' || m[1] === 'f') { g.until(() => g.t.step === 'main2' || !g.snap.overlay.combat); console.log('  after', g.where, show(g, 0)); } } catch (e) { console.log(m, String(e)); } }
