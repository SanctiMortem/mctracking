import { Probe } from '../probe';
import { untilAsked, show, life, q } from './s3-util';
// Rhonas alone (only a 2/2 friend): does the engine let it attack? Does it let it block?
{
  const p = new Probe([{ battlefield: ['Rhonas the Indomitable', 'Grizzly Bears', 'Forest'] }, { battlefield: ['Forest'] }]);
  untilAsked(p); p.answer([p.field(0, 'Rhonas the Indomitable')]); show(p, 'Rhonas attacks alone');
  for (let i = 0; i < 6; i++) { if (p.ask()) { const x = p.ask() as any; console.log(q(p)); p.answer(x.kind === 'divide' ? x.preset : x.kind === 'choose_objects' ? [] : 0); continue; } const pr = p.snap.stack.priority; if (pr === null || p.state.step === 'main2') break; p.act(pr, { kind: 'pass', seat: pr }); }
  show(p, 'combat'); console.log(life(p));
}
{
  const p = new Probe([{ battlefield: ['Grizzly Bears', 'Forest'] }, { battlefield: ['Rhonas the Indomitable', 'Llanowar Elves'] }]);
  untilAsked(p); p.answer([p.field(0, 'Grizzly Bears')]); p.answer([p.field(1, 'Rhonas the Indomitable')]); show(p, 'Rhonas blocks without a 4-power friend'); console.log(q(p));
  for (let i = 0; i < 6; i++) { if (p.ask()) { const x = p.ask() as any; p.answer(x.kind === 'divide' ? x.preset : x.kind === 'choose_objects' ? [] : 0); continue; } const pr = p.snap.stack.priority; if (pr === null || p.state.step === 'main2') break; p.act(pr, { kind: 'pass', seat: pr }); }
  show(p, 'combat'); console.log(life(p));
}
{
  // Rhonas's pump: "another target creature"; pay {2}{G}
  const p = new Probe([{ battlefield: ['Rhonas the Indomitable', 'Grizzly Bears', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Llanowar Elves'] }]);
  const b = p.behaviour('Rhonas the Indomitable')!; const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  p.act(0, { kind: 'activate', seat: 0, iid: p.field(0, 'Rhonas the Indomitable'), index: idx });
  console.log('among', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  p.answer([p.field(0, 'Grizzly Bears')]); show(p, 'target chosen'); console.log(q(p), p.stack(), 'priority', p.snap.stack.priority);
  p.passAll(); show(p, 'resolved');
  console.log('Forest tapped?', p.state.players[0].zones.battlefield.filter((i) => p.state.cards[i].tapped).map((i) => p.name(i)));
}
