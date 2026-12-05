import { Probe } from '../probe';
import { untilAsked, show, life, q } from './s3-util';
// Trampler blocked by two creatures, without and with deathtouch (Ohran Frostfang gives attackers deathtouch).
for (const dt of [false, true]) {
  const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Forest', ...(dt ? ['Ohran Frostfang'] : [])] }, { battlefield: ['Grizzly Bears', 'Wall of Wood'] }]);
  untilAsked(p); show(p, `dt=${dt} first question`); console.log(q(p));
  // Beorn trigger: target Beorn himself (if asked)
  if (p.ask()?.text.includes('target')) { p.answer([p.field(0, 'Beorn the Fierce')]); untilAsked(p); show(p, 'after trigger'); console.log(q(p)); }
  p.answer([p.field(0, 'Beorn the Fierce')]); show(p, 'attack'); console.log(q(p));
  untilAsked(p); console.log(q(p));
  p.answer([p.field(1, 'Grizzly Bears'), p.field(1, 'Wall of Wood')]); show(p, 'blocks'); console.log(q(p));
  for (let k = 0; k < 4 && p.ask(); k++) {
    const x = p.ask()!;
    if (x.kind === 'choose_option' && 'options' in x) p.answer(0);
    else if (x.kind === 'divide') p.answer((x as any).preset);
    else break;
    show(p, `answer ${k}`); console.log(q(p));
  }
  untilAsked(p, 3); show(p, 'end'); console.log(life(p));
}
