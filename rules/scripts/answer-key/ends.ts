/**
 * Every judged play twice, with and without the stop right before damage (damagePause.ts): the table has to end the same, and
 * the players have to get priority at the same moments (117.3), before damage and between the two damage steps too.
 *
 *   npx tsx rules/scripts/answer-key/ends.ts [--round 1,2] [--only R1-034]
 */
import type { TableState } from '@/game/types';
import { snapshotOf } from '../../engine/live';
import type { Stage } from '../audit/stage';
import { apart, things } from '../invariants/canon';
import { readKey, rounds } from './key';
import { playItem, type Trace } from './trace';

const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const ids = (opt('only')?.split(',') ?? (opt('round')?.split(',').map(Number) ?? rounds()).flatMap((r) => readKey(r).map((i) => i.id)));
/** How each table of a play ended, in order. */
const ends = (tr: Trace) => { const last = new Map<Stage, TableState>(); for (const s of tr.steps) last.set(s.stage, s.after); return [...last].map(([s, t]) => things(t, s.behaviourOf)); };
/** Every moment somebody had priority in a combat's blocks and damage: turn, step, who, and how many things on the stack. */
const windows = (tr: Trace) => {
  const out: string[] = [];
  for (const s of tr.steps) for (const t of [s.before, s.after]) {
    const sn = snapshotOf(t), p = sn?.stack.priority;
    if (!sn || sn.pending || p === null || p === undefined || !['declare_blockers', 'combat_damage'].includes(t.step ?? '')) continue;
    const w = `turn ${t.turn} ${t.step}, ${t.players[p].name}, stack ${sn.stack.items.length}`;
    if (out[out.length - 1] !== w) out.push(w);
  }
  return out;
};
let bad = 0, paused = 0, stops = 0;
for (const id of ids) {
  const a = playItem(id, true), b = playItem(id, false), x = ends(a), y = ends(b);
  if (a.asked.some((q) => /^Combat damage/.test(q.q.text))) paused++;
  const d = x.length !== y.length ? `${x.length} tables | against | ${y.length}` : x.map((t, k) => apart(t, y[k])).find((w) => w);
  const broke = b.broken.filter((w) => !a.broken.includes(w));
  const wa = windows(a), wb = windows(b), w = wa.join('\n') === wb.join('\n') ? '' : `priority: ${wa.join(' > ')} | against | ${wb.join(' > ')}`;
  stops += wa.length;
  if (d || broke.length || w) { bad++; console.log(`${id}: ${d ?? ''} ${broke.join(' ; ')} ${w}`); }
}
console.log(`${ids.length} plays, ${paused} with the stop before damage: ${ids.length - bad} end the same without it, with priority at the same ${stops} moments, ${bad} do not`);
process.exit(bad ? 1 : 0);
