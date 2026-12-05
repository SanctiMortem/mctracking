import { Probe } from '../probe';
import { untilAsked, show, life, q } from './s3-util';
// Questing Beast: can't be blocked by power 2 or less (509.1b); its combat damage can't be prevented; Fog test.
{
  const p = new Probe([{ battlefield: ['Questing Beast', 'Forest'] }, { battlefield: ['Grizzly Bears', 'Hill Giant'] }]);
  untilAsked(p); show(p, 'QB attack question'); console.log(q(p));
  p.answer([p.field(0, 'Questing Beast')]); show(p, 'QB attacks'); console.log(q(p));
  // Try blocking with the 2-power Grizzly Bears alone
  if (p.ask()?.seat === 1) { p.answer([p.field(1, 'Grizzly Bears')]); show(p, 'Grizzly Bears blocks QB'); console.log(q(p)); }
  for (let i = 0; i < 4 && p.ask(); i++) { const x = p.ask() as any; p.answer(x.kind === 'divide' ? x.preset : x.kind === 'choose_objects' ? [] : 0); }
  untilAsked(p, 4); show(p, 'end'); console.log(life(p), 'QB tapped?', p.state.cards[p.field(0, 'Questing Beast')].tapped);
}
{
  // Fog in response: QB's damage can't be prevented (615.12 / its static)
  const p = new Probe([{ battlefield: ['Questing Beast', 'Forest'] }, { battlefield: ['Forest'], hand: ['Fog'] }]);
  untilAsked(p); p.answer([p.field(0, 'Questing Beast')]);
  // give Ana priority in declare attackers
  for (let i = 0; i < 4 && !p.ask(); i++) { const pr = p.snap.stack.priority; if (pr === 1) break; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
  console.log('priority', p.snap.stack.priority, p.state.step);
  p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Fog') }); p.passAll(); show(p, 'Fog cast and resolved');
  for (let i = 0; i < 6; i++) { if (p.ask()) { const x = p.ask() as any; p.answer(x.kind === 'divide' ? x.preset : 0); continue; } const pr = p.snap.stack.priority; if (pr === null || p.state.step === 'main2') break; p.act(pr, { kind: 'pass', seat: pr }); }
  show(p, 'after damage'); console.log(life(p));
}
