import { MOMENTS } from './combatGame';
import { blocksToCome } from '@/rules/engine/live';
for (const m of ['hpA', 'hpB', 'r']) try { const g = MOMENTS[m](); console.log(m, g.where, '| damage', JSON.stringify(g.snap.overlay.damage), '| Zombies', g.field(0, 'Zombie').join(), '/', g.field(1, 'Zombie').join(), '| to come', blocksToCome(g.t, g.catalog.behaviourOf, 0)); } catch (e) { console.log(m, 'FAILED', String((e as Error).stack).slice(0, 400)); }
