import { Probe } from '../probe';
// All Will Be One with real Oracle text at a four-seat table: Hardened Scales adds one; Ozolith's {1}{G}
// activation puts a counter; one trigger per permanent per event, "that much" = how many it got.
const p = new Probe([{ battlefield: ['All Will Be One', 'Hardened Scales', 'Forest', 'Forest', 'Grizzly Bears', 'Llanowar Elves'], hand: ['Inspiring Call'] }, { battlefield: ['Serra Angel'] }, {}, {}]);
const bears = p.field(0, 'Grizzly Bears');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: bears, kind: '+1/+1', delta: 1 }] } as never);
console.log('after one counter by hand: stack', p.stack());
for (let k = 0; k < 6; k++) {
  const q = p.ask() as any;
  if (q) { console.log('asked:', q.kind, q.text, (q.among ?? []).map((i: string) => (i.startsWith('p') ? i : p.name(i)))); p.answer(q.kind === 'choose_objects' ? q.among.slice(0, 1) : 0); continue; }
  if (!p.snap.stack.items.length) break;
  p.passAll();
}
console.log(p.log());
console.log('life', p.state.players.map((pl) => `${pl.name} ${pl.life}`), 'Serra damage', JSON.stringify(p.snap.overlay.damage ?? {}));
