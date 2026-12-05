import { Probe } from '../probe';
const tapped = (p: Probe, n: string) => p.state.cards[p.field(0, n)].tapped;
// 1) Shock land: asked to pay 2 life? yes -> untapped, life 38
{
  const p = new Probe([{ hand: ['Blood Crypt'] }, {}]);
  p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Blood Crypt') });
  console.log('[shock yes]', p.log()); p.lines = [];
  if (p.ask()) { p.answer(true); console.log(p.log()); }
  console.log('tapped', tapped(p, 'Blood Crypt'), 'life', p.state.players[0].life);
}
{
  const p = new Probe([{ hand: ['Sacred Foundry'] }, {}]);
  p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Sacred Foundry') });
  console.log('[shock no]', p.log()); p.lines = [];
  if (p.ask()) { p.answer(false); console.log(p.log()); }
  console.log('tapped', tapped(p, 'Sacred Foundry'), 'life', p.state.players[0].life);
}
// 2) Check land with no Mountain/Plains -> tapped; with Sacred Foundry (Mountain Plains) -> untapped
{
  const p = new Probe([{ hand: ['Clifftop Retreat'], battlefield: ['Swamp'] }, {}]);
  p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Clifftop Retreat') });
  console.log('[check none]', p.log(), 'tapped', tapped(p, 'Clifftop Retreat'));
}
{
  const p = new Probe([{ hand: ['Clifftop Retreat'], battlefield: ['Sacred Foundry'] }, {}]);
  p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Clifftop Retreat') });
  console.log('[check via Foundry subtypes]', p.log(), 'tapped', tapped(p, 'Clifftop Retreat'));
}
{
  const p = new Probe([{ hand: ['Isolated Chapel'], battlefield: ['Plains'] }, {}]);
  p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Isolated Chapel') });
  console.log('[chapel w/ Plains]', p.log(), 'tapped', tapped(p, 'Isolated Chapel'));
}
{
  const p = new Probe([{ hand: ['Dragonskull Summit'], battlefield: ['Plains'] }, {}]);
  p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Dragonskull Summit') });
  console.log('[summit w/ only Plains]', p.log(), 'tapped', tapped(p, 'Dragonskull Summit'));
}
