import { Probe } from '../probe';
// Boros Charm mode 3 (double strike until EOT) on Gisela (flying, first strike, lifelink), then attack Ana unblocked.
// Expect: 4 first-strike + 4 regular = 8 to Ana, Gabo gains 8 (lifelink, 702.15b), DS gone at cleanup (514.2).
// Serra Angel (vigilance) also attacks Cara: should stay untapped.
const p = new Probe([{ hand: ['Boros Charm'], battlefield: ['Gisela, the Broken Blade', 'Serra Angel', 'Mountain', 'Plains'] }, { battlefield: ['Grizzly Bears'] }, {}]);
const gis = p.field(0, 'Gisela, the Broken Blade'); const serra = p.field(0, 'Serra Angel');
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Boros Charm') });
for (let i = 0; i < 4 && p.ask(); i++) {
  const q = p.ask() as any; console.log('Q', q.kind, q.text, q.options ?? q.among?.map((x: string) => p.name(x)));
  if (q.kind === 'choose_modes') p.answer(['2']);
  else if (q.kind === 'choose_objects') p.answer([gis]);
  else p.answer(true);
}
console.log(p.log()); p.lines = [];
console.log('stack', p.stack());
p.passAll(); console.log(p.log()); p.lines = [];
const view = (p.engine as any).view(0);
console.log('Gisela keywords now?', JSON.stringify((p.snap as any).granted ?? (p.snap as any).effects ?? Object.keys(p.snap)));
for (let i = 0; i < 12 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
console.log(p.log()); p.lines = [];
p.answer([gis, serra]);
let q = p.ask() as any; let n = 0;
while (q && n++ < 6) { console.log('Q', q.kind, q.text, q.options); if (q.kind === 'choose_option') p.answer(q.options.includes('Split them up') ? 2 : (q.text.includes('Gisela') ? 0 : 1)); else p.answer(q.among ? q.among.slice(0, Math.max(1, q.min ?? 0)) : true); q = p.ask(); }
console.log(p.log()); p.lines = [];
p.passAll(); console.log(p.log()); p.lines = [];
console.log('lives', p.state.players.map((x) => x.life), 'serra tapped', p.state.cards[serra].tapped, 'gisela tapped', p.state.cards[gis].tapped, 'step', p.state.step);
