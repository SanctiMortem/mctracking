import { Probe } from '../probe';
// Satoru, the Infiltrator: a creature cast WITH mana enters -> no draw expected. One put onto the battlefield free -> draw.
const p = new Probe([{ battlefield: ['Satoru, the Infiltrator', 'Island', 'Island'], hand: ['Gingerbrute', 'Changeling Outcast'] }, {}]);
const hand0 = () => p.state.players[0].zones.hand.length;
console.log('hand before', hand0());
const isl = p.field(0, 'Island');
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Gingerbrute'), pay: { sources: [{ iid: isl, index: 0 }] } });
console.log(p.log()); p.lines = [];
p.passAll(); console.log(p.log()); p.lines = [];
p.passAll(); console.log(p.log()); p.lines = [];
console.log('hand after Gingerbrute cast with mana (expect 1 = only Outcast left):', hand0());
