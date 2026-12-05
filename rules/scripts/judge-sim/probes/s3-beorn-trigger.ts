import { Probe } from '../probe';
import { show, q, untilAsked } from './s3-util';
// Beorn: trample counter on up to one target creature you control; it becomes a Bear; then if you control 3+ Bears, draw two.
// Target Hill Giant (non-Bear) with Beorn + Ayula: Bears = Beorn, Ayula, Hill Giant -> draw 2; Hill Giant gets +2/+2 (other Bears).
{
  const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Ayula, Queen Among Bears', 'Hill Giant'] }, { battlefield: ['Llanowar Elves'] }]);
  const hand0 = p.state.players[0].zones.hand.length;
  untilAsked(p); console.log(q(p));
  p.answer([p.field(0, 'Hill Giant')]); p.passAll(); show(p, 'Beorn trigger on Hill Giant');
  console.log('hand', hand0, '->', p.state.players[0].zones.hand.length, 'attack q', q(p));
}
{
  // up to one: choose no target. Then the draw still checks (2 Bears: Beorn + Gigantic Big Bear -> no draw)
  const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Gigantic Big Bear'] }, {}]);
  untilAsked(p); p.answer([]); p.passAll(); show(p, 'Beorn trigger, no target'); console.log('hand', p.state.players[0].zones.hand.length, q(p));
}
{
  // Werebear-free test: 3 Bears already (Beorn, Ayula, Grizzly Bears), no target -> still draws 2 (the draw isn't tied to the target)
  const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Ayula, Queen Among Bears', 'Grizzly Bears'] }, {}]);
  const h = p.state.players[0].zones.hand.length;
  untilAsked(p); p.answer([]); p.passAll(); show(p, 'Beorn trigger, no target, 3 Bears'); console.log('hand', h, '->', p.state.players[0].zones.hand.length, q(p));
}
{
  const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Ayula, Queen Among Bears', 'Hill Giant'] }, { battlefield: ['Wall of Wood'] }]);
  untilAsked(p); p.answer([p.field(0, 'Hill Giant')]); p.passAll(); p.lines = [];
  console.log('attack options', q(p));
  p.answer([p.field(0, 'Hill Giant')]); if (p.ask()?.seat === 1) p.answer([p.field(1, 'Wall of Wood')]);
  show(p, 'Hill Giant (now a Bear, +2/+2?) attacks into Wall of Wood'); console.log(q(p));
}
