/**
 * What one tap costs outside the drawing, by board size: the engine's step (on the phone in a game against the computer,
 * on the server at a table game), the views and patches for every seat, and what a phone does with the message before it
 * draws. Processor ms, the middle of 15.
 *
 *   npx tsx scripts/perf/event-path.ts [--jitless]
 */
import type { TableState } from '../../game/types';
import { runBundled } from './bundled';

const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
async function measure() {
  const { busyTable, permanents } = await import('../../__tests__/helpers/busyTable');
  const { arrangeField } = await import('../../components/table/fieldLayout');
  const { layoutTable } = await import('../../components/table/tableLayout');
  const { applyPatch, diffView, swapSeats, viewFor } = await import('../../game/view');
  const { computeChars } = await import('../../rules/engine/characteristics');
  const { snapshotOf, swapSnapshotSeats } = await import('../../rules/engine/live');
const rows: string[][] = [];
for (const [players, tokens] of [[2, 1], [3, 5], [4, 14], [4, 48]]) {
  const t = busyTable(players, { tokens });
  const took: Record<string, number[]> = {};
  const timed = <T>(k: string, f: () => T): T => { const a = cpu(), r = f(); (took[k] ??= []).push(cpu() - a); return r; };
  let bytes = 0;
  for (let k = 0; k < 22; k++) {
    if (k === 7) for (const key of Object.keys(took)) took[key] = []; // (warm)
    const before = t.t;
    const iid = t.field(0, 'Tall Ogre');
    timed('tap: the engine and every seat\'s message', () => t.manual(0, [{ type: 'tap', seat: 0, iids: [iid], tapped: k % 2 === 0 }]));
    const was = timed('  of it, one seat\'s view', () => viewFor(before, 1)), now = viewFor(t.t, 1);
    const patch = timed('  of it, one seat\'s patch', () => diffView(was, now));
    const line = JSON.stringify(patch);
    bytes = line.length;
    const got = JSON.parse(JSON.stringify(was)) as TableState;
    const mine = timed('phone: message read, seats swapped', () => { const s = swapSeats(applyPatch(got, JSON.parse(line)), 1, 0); return { ...s, rules: swapSnapshotSeats(snapshotOf(s)!, 1, 0) as unknown as TableState['rules'] }; });
    const overlay = snapshotOf(mine)!.overlay;
    timed('phone: what every permanent is now', () => { const of = computeChars({ table: mine, overlay }, t.catalog.behaviourOf).of; for (const p of mine.players) p.zones.battlefield.forEach(of); });
    const mats = layoutTable(mine.players.map((p) => p.seat), 0).mats;
    timed('phone: two boards laid out', () => { for (const m of mats.slice(0, 2)) arrangeField(mine, m, undefined, true, { overlay, behaviourOf: t.catalog.behaviourOf }); });
  }
  rows.push([`${permanents(t)} permanents`, ...Object.entries(took).map(([k, v]) => `${k} ${v.sort((a, b) => a - b)[v.length >> 1].toFixed(1)}`), `message ${(bytes / 1024).toFixed(1)} KB`]);
}
for (const r of rows) console.log(`\n${r[0]}\n  ${r.slice(1).join('\n  ')}`);
process.exit(0);
}

runBundled(__filename, measure);
