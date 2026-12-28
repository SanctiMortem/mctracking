/** PREVIEW ONLY. */
import { MOMENTS } from './combatGame';
const g = MOMENTS.g(); console.log(g.where);
const v = (g.engine.welcome(0) as any).view, n = g.field(1, 'Vampire Nighthawk')[0]; console.log('what seat 0 is sent of the face-down card:', JSON.stringify(v.cards[n]), JSON.stringify(v.defs[v.cards[n].defId]));
g.castBig(); console.log(g.where, '| stack', g.snap.stack.items.map((i: any) => i.text + ' modes ' + JSON.stringify(i.modes)), JSON.stringify(g.question ?? null).slice(0, 300));
