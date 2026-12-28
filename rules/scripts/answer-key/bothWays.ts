/** One judged play with the stop right before damage (damagePause.ts) against the same play as the games go: how it ends, and who had priority when. */
import type { TableState } from '@/game/types';
import { snapshotOf } from '../../engine/live';
import type { Stage } from '../audit/stage';
import { apart, things } from '../invariants/canon';
import type { Trace } from './trace';

/** How each table of a play ended, in order. */
const ends = (tr: Trace) => { const last = new Map<Stage, TableState>(); for (const s of tr.steps) last.set(s.stage, s.after); return [...last].map(([s, t]) => things(t, s.behaviourOf)); };
/** Every moment somebody had priority in a combat's blocks and damage: turn, step, who, and how many things on the stack. */
export const windows = (tr: Trace) => {
  const out: string[] = [];
  for (const s of tr.steps) for (const t of [s.before, s.after]) {
    const sn = snapshotOf(t), p = sn?.stack.priority;
    if (!sn || sn.pending || p === null || p === undefined || !['declare_blockers', 'combat_damage'].includes(t.step ?? '')) continue;
    const w = `turn ${t.turn} ${t.step}, ${t.players[p].name}, stack ${sn.stack.items.length}`;
    if (out[out.length - 1] !== w) out.push(w);
  }
  return out;
};
/** All combat damage as it was dealt, line by line (damage that wore off or a creature that left would not show at the end). */
const struck = (tr: Trace) => {
  const by = new Map<string, string>();
  for (const s of tr.steps) {
    const o = snapshotOf(s.after)?.overlay, lines = (o?.combat?.dealt?.length ? o.combat : o?.lastCombat)?.dealt ?? [];
    for (const [k, l] of lines.entries()) by.set(`${s.after.turn}.${o!.combat?.dealt?.length ? 'on' : 'over'}.${k}`, `turn ${s.after.turn} step ${l.step}: ${l.source} ${l.amount} to ${'iid' in l.to ? l.to.iid : `seat ${l.to.seat}`}`);
  }
  return [...new Set(by.values())].sort();
};
/** What is not the same, in words; none: they end the same, with priority at the same moments. `b`: as the games go. */
export function notTheSame(a: Trace, b: Trace): string[] {
  const x = ends(a), y = ends(b), sa = struck(a), sb = struck(b), wa = windows(a), wb = windows(b);
  const d = x.length !== y.length ? `${x.length} tables | against | ${y.length}` : x.map((t, k) => apart(t, y[k])).find((w) => w);
  return [
    ...(d ? [`end: ${d}`] : []),
    ...(sa.join() === sb.join() ? [] : [`damage: ${sa.filter((l) => !sb.includes(l)).join(', ')} | against | ${sb.filter((l) => !sa.includes(l)).join(', ')}`]),
    ...b.broken.filter((w) => !a.broken.includes(w)),
    ...(wa.join('\n') === wb.join('\n') ? [] : [`priority: ${wa.join(' > ')} | against | ${wb.join(' > ')}`]),
  ];
}
