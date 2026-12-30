import { CHECKS, Watch } from './rules/scripts/invariants/index';
import { stageWatch } from './rules/scripts/audit/stage';
import { load, playScene } from './rules/scripts/seams/suite';
const ids = process.argv.slice(2), print = console.log, checks = CHECKS.filter((c) => /a private choice|what lies hidden|chance nobody/.test(c.name));
const ws = new WeakMap<object, Watch>();
stageWatch.step = (s: any, before: any, a: any, events: any, after: any) => { let w = ws.get(s); if (!w) ws.set(s, w = new Watch(s.behaviourOf, checks, 1)); for (const v of w.step(before, a, events, after)) print(`${s.id}:${s.steps} [${JSON.stringify(a).slice(0, 160)}]\n   ${JSON.stringify(v).slice(0, 700)}`); };
console.log = () => {};
for (const d of load()) if (ids.includes(d.id)) playScene(d);
