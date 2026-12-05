import { Probe } from '../probe';
import { untilAsked, show, life, q } from './s3-util';
// Rhonas: can't attack or block unless you control another creature with power 4 or greater. Other creatures unaffected.
for (const withBig of [false, true]) {
  const p = new Probe([{ battlefield: ['Rhonas the Indomitable', 'Grizzly Bears', 'Forest', ...(withBig ? ['Hill Giant', 'Giant Growth' === '' ? '' : 'Forest'] : [])], hand: withBig ? [] : ['Giant Growth'] }, { battlefield: ['Llanowar Elves'] }]);
  untilAsked(p); show(p, `withBig=${withBig}: attackers offered`); console.log(q(p));
}
{
  // Pump Grizzly Bears to 4 power? Use Rhonas's own ability on Grizzly Bears (+2/+0 → 4/2) then attack.
  const p = new Probe([{ battlefield: ['Rhonas the Indomitable', 'Grizzly Bears', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Llanowar Elves'] }]);
  const b = p.behaviour('Rhonas the Indomitable')!; const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  p.act(0, { kind: 'activate', seat: 0, iid: p.field(0, 'Rhonas the Indomitable'), index: idx }); show(p, 'activate Rhonas pump'); console.log(q(p));
  if (p.ask()?.kind === 'choose_objects') p.answer([p.field(0, 'Grizzly Bears')]);
  show(p, 'target chosen'); console.log(q(p));
  p.passAll(); show(p, 'resolved');
  untilAsked(p); show(p, 'attackers offered after pump'); console.log(q(p));
}
{
  // Block side: Rhonas blocks with/without a 4-power friend.
  for (const withBig of [false, true]) {
    const p = new Probe([{ battlefield: ['Grizzly Bears', 'Forest'] }, { battlefield: ['Rhonas the Indomitable', ...(withBig ? ['Hill Giant', 'Llanowar Elves'] : ['Llanowar Elves'])] }]);
    untilAsked(p); p.answer([p.field(0, 'Grizzly Bears')]); show(p, `block side withBig=${withBig}`); console.log(q(p));
  }
}
