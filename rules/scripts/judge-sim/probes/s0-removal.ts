import { Probe } from '../probe';
const opp = { battlefield: ['Grizzly Bears', 'Serra Angel', 'Sol Ring', 'Forest'] };
const names = (p: Probe, s: number) => p.state.players[s].zones.battlefield.map((i) => p.name(i));
// Damn overloaded ({2}{W}{W}): no targets, destroys EACH creature (702.96a/b). Check the cost asked too.
{
  const p = new Probe([{ hand: ['Damn'], battlefield: ['Kaalia of the Vast', 'Plains', 'Plains', 'Swamp', 'Swamp'] }, opp]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Damn'), info: { alt: 'overload' } });
  console.log('[Damn overload] Q:', JSON.stringify(p.ask() && { text: p.ask()!.text, among: (p.ask() as any).among?.map((i: string) => p.name(i)) }));
  if (p.ask()) p.answer([p.field(1, 'Grizzly Bears')]);
  p.passAll(); console.log(p.log());
  console.log(' after: Gabo', names(p, 0), 'Ana', names(p, 1), 'tapped lands', p.state.players[0].zones.battlefield.filter((i) => p.state.cards[i].tapped).map((i) => p.name(i)));
}
// Terminate: creatures only
{
  const p = new Probe([{ hand: ['Terminate'], battlefield: ['Kaalia of the Vast', 'Mountain', 'Swamp'] }, opp]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Terminate') });
  console.log('[Terminate] among:', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
}
// Vindicate: any permanent (incl. land, artifact, own)
{
  const p = new Probe([{ hand: ['Vindicate'], battlefield: ['Kaalia of the Vast', 'Plains', 'Swamp', 'Mountain'] }, opp]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Vindicate') });
  console.log('[Vindicate] among:', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  p.answer([p.field(1, 'Forest')]); p.passAll(); console.log(p.log()); console.log(' Ana', names(p, 1));
}
