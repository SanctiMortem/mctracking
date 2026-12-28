/**
 * Every judged play twice, with and without the stop right before damage (damagePause.ts): the table has to end the same.
 *
 *   npx tsx rules/scripts/answer-key/ends.ts [--round 1,2] [--only R1-034]
 */
import type { TableState } from '@/game/types';
import type { Stage } from '../audit/stage';
import { apart, things } from '../invariants/canon';
import { readKey, rounds } from './key';
import { playItem, type Trace } from './trace';

const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const ids = (opt('only')?.split(',') ?? (opt('round')?.split(',').map(Number) ?? rounds()).flatMap((r) => readKey(r).map((i) => i.id)));
/** How each table of a play ended, in order. */
const ends = (tr: Trace) => { const last = new Map<Stage, TableState>(); for (const s of tr.steps) last.set(s.stage, s.after); return [...last].map(([s, t]) => things(t, s.behaviourOf)); };
let bad = 0, paused = 0;
for (const id of ids) {
  const a = playItem(id), b = playItem(id, false), x = ends(a), y = ends(b);
  if (a.asked.some((q) => /^Combat damage/.test(q.q.text))) paused++;
  const d = x.length !== y.length ? `${x.length} tables | against | ${y.length}` : x.map((t, k) => apart(t, y[k])).find((w) => w);
  const broke = b.broken.filter((w) => !a.broken.includes(w));
  if (d || broke.length) { bad++; console.log(`${id}: ${d ?? ''} ${broke.join(' ; ')}`); }
}
console.log(`${ids.length} plays, ${paused} with the stop before damage: ${ids.length - bad} end the same without it, ${bad} do not`);
process.exit(bad ? 1 : 0);
