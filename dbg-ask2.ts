import { stageWatch } from './rules/scripts/audit/stage';
import { allCells } from './rules/scripts/matrix/cells';
const print = console.log, seen = new Set<string>();
stageWatch.step = (s: any, b: any, a: any, e: any, after: any) => { const p = after.rules?.pending, q = p && after.rules.private[String(p.seat)]?.question; if (q && /gift/.test(q.ask?.key ?? '')) seen.add(q.text); };
console.log = () => {}; for (const c of allCells()) if (/gift/i.test(JSON.stringify(c))) c.play(); console.log = print; print([...seen]);
