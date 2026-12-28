/** PREVIEW ONLY. The two moments of the combined division, and the quiet attack, step by step in plain Node. */
import { MOMENTS } from './combatGame';
const pass = (g: any, stop: () => boolean) => { for (let i = 0; i < 16 && !stop(); i++) { const p = g.snap.stack.priority; if (g.snap.pending || p === null) break; g.act(p, { kind: 'pass', seat: p }); console.log('  passed', p, '|', g.where); } };
const t = MOMENTS.t(); console.log('t', t.where);
pass(t, () => t.asked(0)); console.log('  asked', JSON.stringify(t.question).slice(0, 1500));
for (const m of ['s', 'h']) {
const s = MOMENTS[m](); console.log(m, s.where);
const [bears, courser] = [s.field(0, 'Grizzly Bears')[0], s.field(0, 'Centaur Courser')[0]];
const said = (seat: number, answer: unknown) => { s.act(seat, { kind: 'answer', seat, answer } as never); console.log(`  ${seat} said ${JSON.stringify(answer)} |`, s.where, s.question?.kind ?? ''); };
said(0, [bears, courser]);
for (let i = 0; i < 6 && s.asked(0); i++) { console.log('   ', JSON.stringify(s.question).slice(0, 300)); said(0, s.question!.kind === 'choose_option' ? Math.max(0, (s.question as any).options.findIndex((o: string) => /Ana/.test(o))) : []); }
pass(s, () => s.asked(1));
s.anaBlocksBy([['Wind Drake', 'Centaur Courser']]); console.log('  Ana blocked |', s.where, JSON.stringify(s.question ?? null).slice(0, 500));
pass(s, () => s.t.step === 'main2');
for (let i = 0; i < 3 && s.asked(0); i++) said(0, 0);
}
