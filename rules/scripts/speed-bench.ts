/**
 * How long the engine and the computer take on big boards (rules/scripts/stability/boards.ts), against the budgets.
 *
 *   npx tsx rules/scripts/speed-bench.ts                    # every scene, the best of 3
 *   npx tsx rules/scripts/speed-bench.ts --only 128 --times 1
 *   npx tsx rules/scripts/speed-bench.ts --jitless          # as slow as an interpreter: how a phone's Hermes runs it
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BUDGET, workDone } from '../engine/budget';
import { snapshotOf } from '../engine/live';
import { DECISION_MS, ENGINE_MS } from './stability/budgets';
import { SCENES } from './stability/boards';
import { bundle, runBundled } from './stability/bundle';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };

function measure(): void {
// (Nothing cut short by the clock: the pauses for work done are the engine's own.)
BUDGET.ms = 3_600_000;
for (const s of SCENES.filter((x) => x.name.includes(opt('only', '')))) {
  const t = s.setup();
  let best = Infinity, first = 0, after = t;
  for (let i = 0; i < Number(opt('times', '3')); i++) {
    // (A fresh copy: nothing kept about this very table from the run before.)
    const fresh = structuredClone(t);
    const cpu = process.cpuUsage(), wall = performance.now();
    after = s.go(fresh);
    const c = process.cpuUsage(cpu);
    const ms = Math.min(performance.now() - wall, (c.user + c.system) / 1000);
    if (!i) first = ms;
    best = Math.min(best, ms);
  }
  const wrong = s.check(after, t);
  const limit = s.what === 'step' ? ENGINE_MS : DECISION_MS;
  console.log(`${wrong ? 'WRONG' : best <= limit ? 'ok   ' : 'OVER '} ${String(Math.round(best)).padStart(6)} ms (first ${Math.round(first)})  ${s.name}: ${after.players.reduce((n, p) => n + p.zones.battlefield.length, 0)} permanents after, ${snapshotOf(after)?.stack.items.length} left on the stack, work ${workDone()}${wrong ? `. ${wrong}` : ''}`);
}
}

if (process.env.BUNDLED) measure();
else {
  const file = path.join(os.tmpdir(), `speed-bench-${process.pid}.cjs`);
  bundle(__filename, file);
  const more = (process.env.NODE_ARGS ?? '').split(' ').filter(Boolean);
  runBundled(file, args.filter((a) => a !== '--jitless'), [...(args.includes('--jitless') ? ['--jitless'] : []), ...more], { stdio: 'inherit' })
    .on('exit', (code) => { fs.rmSync(file, { force: true }); process.exit(code ?? 1); });
}
