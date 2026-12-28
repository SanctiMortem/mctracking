/** PREVIEW ONLY. */
import { MOMENTS } from './combatGame';
for (const m of ['m', 'q', 'k', 'w', 'v', 'r', 'a', 'x']) { try { console.log(m, MOMENTS[m]().where); } catch (e) { console.log(m, 'FAILED', String(e).slice(0, 300)); } }
const x = MOMENTS.x(), q = x.question as unknown as { among: string[] }; console.log('Angel asked about:', q.among.includes(x.field(0, 'Serra Angel')[0]), 'Rats:', q.among.includes(x.field(0, 'Typhoid Rats')[0]));
console.log('Angel at Ana:', x.refusal(0, { kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: x.field(0, 'Serra Angel')[0], defender: 1 }] } as never));
