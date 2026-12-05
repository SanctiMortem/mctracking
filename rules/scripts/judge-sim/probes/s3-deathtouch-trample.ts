import { Probe } from '../probe';
import { untilAsked, show, life, q } from './s3-util';
// Which deathtouch sources make "need" 1 (702.19c)? Ohran Frostfang (attacking creatures you control), Saryth (other tapped creatures).
// Then try the deathtouch division [1,1,4] by hand.
const cases: [string, string[], boolean][] = [
  ['Ohran on board, not attacking', ['Ohran Frostfang'], false],
  ['Ohran attacking too', ['Ohran Frostfang'], true],
  ['Saryth on board', ["Saryth, the Viper's Fang"], false],
];
for (const [label, extra, ohranAttacks] of cases) {
  const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Forest', ...extra] }, { battlefield: ['Grizzly Bears', 'Wall of Wood'] }]);
  untilAsked(p); p.answer([p.field(0, 'Beorn the Fierce')]); untilAsked(p);
  const beorn = p.field(0, 'Beorn the Fierce');
  console.log(`=== ${label}: keywords before attack`, JSON.stringify((p as any).snap.chars?.[beorn]?.keywords ?? null));
  p.answer(ohranAttacks ? [beorn, p.field(0, 'Ohran Frostfang')] : [beorn]);
  if (p.ask()?.kind === 'choose_objects' && p.ask()!.seat === 1) {
    // blocks: both on Beorn
    p.answer([p.field(1, 'Grizzly Bears'), p.field(1, 'Wall of Wood')]);
    while (p.ask()?.kind === 'choose_option' && p.ask()!.seat === 1) p.answer(0);
  }
  const x = p.ask() as any; console.log(q(p));
  if (x?.kind === 'divide') { p.answer(x.parts.length === 3 ? [1, 1, 4] : x.preset); }
  show(p, 'after [1,1,4]'); console.log(q(p));
  if (p.ask()?.kind === 'divide') { p.answer((p.ask() as any).preset); show(p, 'after preset'); }
  console.log(life(p));
}
