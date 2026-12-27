/**
 * One item, for whoever writes or judges its checks:
 *
 *   npx tsx rules/scripts/answer-key/show.ts R6-001             # what was expected, and the whole transcript on the engine of today
 *   npx tsx rules/scripts/answer-key/show.ts R6-001 --blind     # what was expected, and only the plays, the moments and what was asked: no result
 *   npx tsx rules/scripts/answer-key/show.ts --round 6 --out dir   # both, of every item of a round, as files (dir/R6-001.txt, dir/R6-001.blind.txt)
 */
import fs from 'node:fs';
import path from 'node:path';
import { expectedOf, sampleOf, verdictsOf, type Expected } from './key';
import { fileOf, playItem, textOf, type Trace } from './trace';

const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };

/** The plays, the moments and the questions of a trace, without anything the engine made of them. */
export function blind(tr: Trace): string {
  const n = new Map<string, number>(), out: string[] = [], asked = new Map(tr.asked.map((a) => [a.line, a]));
  tr.lines.forEach((l, i) => {
    const title = l.text.match(/^--- (.*)$/)?.[1];
    if (title !== undefined) { const k = (n.get(title.toLowerCase()) ?? 0) + 1; n.set(title.toLowerCase(), k); out.push(`[${title}${k > 1 ? `#${k}` : ''}]`); return; }
    if (/^=== /.test(l.text)) { out.push(l.text); return; }
    if (/^> /.test(l.text)) { if (!/: (pass|raises a hand.*|lowers the hand.*)$|^> (pass: |start$)/.test(l.text)) out.push(l.text.replace(/\(cost .*?; taps/, '(taps')); return; }
    if (/^# (try|SCRIPT)/i.test(l.text)) out.push(l.text);
    const a = asked.get(i);
    if (a) out.push(`   ? seat ${a.seat} (${a.q.kind}): ${a.q.text}`);
  });
  return out.join('\n');
}
export const wanted = (e: Expected, kind = '', cards: string[] = []) => `${e.id} (${kind}; ${cards.join(' + ')})\nSETUP ${e.setup}\nPLAY\n${e.play.map((p) => ` - ${p}`).join('\n')}\nEXPECT\n${e.expect.map((x, i) => ` ${i}. ${x.what} [${x.rule}]`).join('\n')}`;

if (require.main === module) {
  const round = Number(opt('round') ?? args[0].match(/^R(\d+)/)![1]), all = expectedOf(round), sample = new Map(sampleOf(round).map((s) => [s.id, s])), said = verdictsOf(round), dir = opt('out');
  const [part, parts] = (opt('shard') ?? '0/1').split('/').map(Number);
  const mine = dir ? all.filter((_, i) => i * parts >= part * all.length && i * parts < (part + 1) * all.length) : all.filter((e) => args.includes(e.id));
  if (dir) fs.mkdirSync(dir, { recursive: true });
  for (const e of mine) {
    if (dir && !fileOf(e.id)) { console.error(`${e.id}: no line of play`); continue; }
    const tr = playItem(e.id), s = sample.get(e.id), head = wanted(e, s?.kind, s?.cards), v = said.get(e.id);
    const verdict = `ROUND ${round} SAID ${v?.said.map((x) => `${x.verdict}${x.fault ? ` (${x.fault})` : ''}${x.why ? `: ${x.why}` : ''}${x.words ? ` [remark: ${x.words}]` : ''}`).join(' || ')}`;
    const full = `${head}\n${verdict}\n${textOf(tr)}`, short = `${head}\nTIMELINE\n${blind(tr)}`;
    if (dir) { fs.writeFileSync(path.join(dir, `${e.id}.txt`), full); fs.writeFileSync(path.join(dir, `${e.id}.blind.txt`), short); } else console.log(args.includes('--blind') ? short : full);
    if (tr.broken.length) console.error(`${e.id}: ${tr.broken.slice(0, 3).join(' | ')}`);
  }
}
