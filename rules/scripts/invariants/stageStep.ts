/** One step of a staged interaction, what a check compares: `npx tsx rules/scripts/invariants/stageStep.ts R1-201:6 "check name"`: the violations in full. */
import fs from 'node:fs';
import path from 'node:path';
import { stageWatch } from '../audit/stage';
import { unhurried } from '../replay/record';
import { CHECKS, Watch } from './index';

const [id, at] = process.argv[2].split(':'), names = process.argv[3]?.split(',');
const checks = CHECKS.filter((c) => !names || names.includes(c.name)), print = console.log, dir = path.join(process.cwd(), 'rules/scripts/audit/rounds');
const watches = new WeakMap<object, Watch>();
stageWatch.step = (s, before, a, events, after) => {
  if (s.id !== id) return;
  let w = watches.get(s);
  if (!w) watches.set(s, w = new Watch(s.behaviourOf, checks));
  const v = unhurried(() => w!.step(before, a, events, after));
  if (s.steps === Number(at)) { print(JSON.stringify(a)); for (const x of v) print(`${x.check} · ${x.sort}: ${x.what}`); if (process.argv[4]) fs.writeFileSync(process.argv[4], JSON.stringify({ before, a, events, after }, null, 1)); }
};
console.log = () => {};
void (async () => { for (const f of fs.readdirSync(dir)) if (fs.readFileSync(path.join(dir, f), 'utf8').includes(id)) await import(path.join(dir, f)); })();
