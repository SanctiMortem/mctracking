/** PREVIEW ONLY. Is he stopped for Ana's Pyroclasm. */
import { MOMENTS } from './combatGame';
const g = MOMENTS.as6() as any; g.act(0, { kind: 'hold', seat: 0, on: true, mode: 'all' }); console.log(g.where, '|', g.puts(1, 'Pyroclasm', ['Mountain', 'Mountain'], [], false), '| priority', g.snap.stack.priority, 'items', g.snap.stack.items.length);
for (let i = 0; i < 6 && g.snap.stack.items.length; i++) { const p = g.snap.stack.priority; if (p === 0) { console.log('HE IS STOPPED'); } g.act(p, { kind: 'pass', seat: p }); console.log('passed', p, 'now', g.snap.stack.priority, 'items', g.snap.stack.items.length); }
