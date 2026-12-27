/**
 * The matrix (docs/ENGINE_SEAMS.md): npx tsx rules/scripts/matrix/run.ts [part of a cell's name …] [--show] [--list out.json]
 * Every cell is played; what differs from the rules is printed. --show prints the transcripts too.
 */
import fs from 'node:fs';
import { allCells, type Cell } from './cells';

export function tally(l: Cell[]) { const na = l.filter((c) => c.na), bad = l.filter((c) => !c.na && c.off.length); return { total: l.length, notApplicable: na.length, passing: l.length - na.length - bad.length, failing: bad.length }; }
if (require.main === module) {
  const args = process.argv.slice(2), list = args.indexOf('--list'), want = args.filter((a, i) => !a.startsWith('--') && i !== (list < 0 ? -9 : list + 1));
  const all = allCells().filter((c) => want.every((w) => c.id.includes(w))).map((c) => c.play());
  for (const c of all) if (!args.includes('--count') && !c.na && (c.off.length || args.includes('--show'))) { if (args.includes('--show')) console.log(c.text); console.log(`${c.off.length ? '✗' : '✓'} ${c.id}${c.off.map((o) => `\n    ${o}`).join('')}`); }
  console.log(args.includes('--count') ? JSON.stringify({ ...tally(all), fail: all.filter((c) => !c.na && c.off.length).map((c) => c.id) }) : tally(all));
  if (list >= 0) fs.writeFileSync(args[list + 1], JSON.stringify(all.map(({ text, ...c }) => { void text; return c; }), null, 1));
}
