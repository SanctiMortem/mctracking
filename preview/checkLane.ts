/** PREVIEW ONLY. */
import { MOMENTS } from './combatGame';
for (const m of ['m', 'k', 'w', 'v', 'r', 'a']) { try { console.log(m, MOMENTS[m]().where); } catch (e) { console.log(m, 'FAILED', String(e).slice(0, 300)); } }
