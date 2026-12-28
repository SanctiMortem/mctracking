import { MOMENTS } from './combatGame';
const g = MOMENTS.m(); const iid = g.t.players[0].zones.hand.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Giant Growth')!;
console.log(g.refusal(0, { kind: 'cast', seat: 0, iid, pay: { sources: [{ iid: g.field(0, 'Forest')[0], index: 0 }] } } as never)); console.log(g.where, JSON.stringify(g.question)?.slice(0, 500));
