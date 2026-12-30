/** PREVIEW ONLY. The scenes of the damage arrows, played as the page plays them, and the hits of each blow. */
import { MOMENTS } from './combatGame';
import { blowOf } from '@/components/table/combatBlow';
import { defaultAnswer } from '@/rules/engine/sandbox';
const J = JSON.stringify;
for (const m of ['ar1', 'ar2', 'ar3', 'srb', 'nw']) try {
  const g = MOMENTS[m](), n = (i: string) => (/^p\d$/.test(i) ? i : g.t.defs[g.t.cards[i].defId].name + '#' + i); console.log('\n' + m, g.where);
  for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
    const was = g.t, p = g.snap.pending;
    if (p) { const a = defaultAnswer(g.question!); console.log('  asked', p.seat, g.question!.kind, J(a)); g.act(p.seat, { kind: 'answer', seat: p.seat, answer: a } as never); }
    else if (g.snap.stack.priority === null) break; else g.act(g.snap.stack.priority, { kind: 'pass', seat: g.snap.stack.priority });
    const b = blowOf(was, g.t);
    if (b) { console.log('  BLOW late', b.late, 'beats', b.beats.length, '| now', g.where); for (const x of b.beats) console.log('    ', x.firstStrike ? 'first strike' : 'damage', x.strokes.length, 'hits:', x.strokes.map((s) => `${n(s.from)}>${n(s.to)} ${s.n}`).join(', '), '| dead', [...x.dead].map(n).join(), '| lives', x.lives.join('/')); }
  }
} catch (e) { console.log(m, 'FAILED', String((e as Error).stack).slice(0, 600)); }
for (const m of ['as5', 'as6']) try {
  const g = MOMENTS[m](); console.log('\n' + m, g.where, g.puts(1, 'Pyroclasm', ['Mountain', 'Mountain'], []));
  g.until(() => !g.snap.stack.items.length); console.log('  damage', J(g.snap.overlay.damage), '| left', g.t.players.map((p) => p.zones.battlefield.map((i) => g.t.defs[g.t.cards[i].defId]).filter((d) => /Creature/.test(d.typeLine)).map((d) => d.name).join()).join(' / '));
} catch (e) { console.log(m, 'FAILED', String((e as Error).stack).slice(0, 600)); }
