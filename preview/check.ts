/** PREVIEW ONLY. The moments in plain Node, no server and no browser: `npx tsx preview/check.ts`. */
import { MOMENTS } from './combatGame';
console.log('a', MOMENTS.a().where);
const m = MOMENTS.m(); console.log('m', m.where, JSON.stringify(m.t.cards[m.field(0, 'Savannah Lions')[0]]));
const g = MOMENTS.b().gaboBlocks();
console.log('b', g.where);
const name = (i: string) => g.t.defs[g.t.cards[i].defId].name;
let left = [...g.blocks], first = true;
while (g.asked(0)) {
  const q = g.question as any;
  if (first) { first = false; g.act(0, { kind: 'answer', seat: 0, answer: g.blocks.map((b) => b[0]) } as never); continue; }
  const [, to] = left.shift()!;
  g.act(0, { kind: 'answer', seat: 0, answer: q.options.findIndex((o: string) => o.startsWith(name(to))) } as never);
}
console.log('c', g.where);
console.log('d', g.until(() => g.t.step === 'main2' || !g.snap.overlay.combat).where);

const e = MOMENTS.e(); console.log('e', e.where);
let k = 0;
while (!(e.asked(0) && e.question?.kind === 'divide') && k++ < 12) {
  const p = e.snap.stack.priority; if (e.snap.pending || p === null) break;
  e.act(p, { kind: 'pass', seat: p }); console.log('  passed', p, '|', e.where);
}
console.log('e1', JSON.stringify(e.question));
