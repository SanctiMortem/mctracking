/** PREVIEW ONLY. */
import { MOMENTS } from './combatGame';
import { blocksToCome } from '@/rules/engine/live';
for (const m of ['r', 'rn', 'rb', 'a', 'b']) { try { const g = MOMENTS[m](); console.log(m, g.where, '| to come', blocksToCome(g.t, g.catalog.behaviourOf, 0)); } catch (e) { console.log(m, 'FAILED', String(e).slice(0, 300)); } }
