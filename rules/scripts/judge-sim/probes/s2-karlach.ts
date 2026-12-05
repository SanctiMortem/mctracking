import { Probe } from '../probe';
const names = (p: Probe, s: number) => p.state.players[s].zones.battlefield.map((i) => `${p.name(i)}${p.state.cards[i].tapped ? '(T)' : ''}`);
// Karlach, Fury of Avernus: "untap all ATTACKING creatures", first strike, then an additional combat phase.
// Ana's Grizzly Bears starts tapped (it attacked on her turn); my non-attacking Mind Stone-like creature (Gingerbrute) stays home tapped.
const p = new Probe([{ battlefield: ['Karlach, Fury of Avernus', 'Grizzly Bears', 'Gingerbrute'] }, { battlefield: ['Grizzly Bears', 'Serra Angel'] }]);
const anaBear = p.field(1, 'Grizzly Bears'), myGinger = p.field(0, 'Gingerbrute');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 1, iids: [anaBear], tapped: true }, { type: 'tap', seat: 0, iids: [myGinger], tapped: true }] } as any);
p.lines = [];
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([p.field(0, 'Karlach, Fury of Avernus'), p.field(0, 'Grizzly Bears')]);
console.log(p.log()); p.lines = [];
for (let i = 0; i < 20; i++) {
  const q = p.ask() as any;
  if (q) { console.log(' Q', q.seat, q.kind, q.text, q.among ? q.among.map((x: string) => p.name(x)) : q.options ?? ''); if (q.seat === 0 && /attack/.test(q.text)) break; if (q.kind === 'choose_objects') p.answer(q.min ? q.among.slice(0, q.min) : []); else p.answer(0); continue; }
  const pr = p.snap.stack.priority; if (pr === null) break;
  if (p.state.step === 'end') break;
  p.act(pr, { kind: 'pass', seat: pr });
  if (i === 1) console.log(' after trigger resolves: Gabo', names(p, 0), 'Ana', names(p, 1));
}
console.log(p.log());
console.log('step', p.state.step, 'Ana life', p.state.players[1].life);
