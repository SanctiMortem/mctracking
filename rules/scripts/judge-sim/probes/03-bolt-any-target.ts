import { Probe } from '../probe';
// Lightning Bolt ("any target", 115.4): offered players and creatures?
for (const opp of [[], ['Grizzly Bears']]) {
  const p = new Probe([{ hand: ['Lightning Bolt'], battlefield: ['Mountain'] }, { battlefield: opp }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Lightning Bolt'), pay: { sources: [{ iid: p.field(0, 'Mountain'), index: 0 }] } });
  console.log(`opponent board ${JSON.stringify(opp)}:`, p.log().replace(/\n/g, ' | '), 'stack', p.stack());
}
