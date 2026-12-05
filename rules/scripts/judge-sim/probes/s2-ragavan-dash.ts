import { Probe } from '../probe';
// Ragavan dash {1}{R} (702.109): haste, returns to hand at the next end step. Cast with info.alt='dash' (the phone never sends it).
const p = new Probe([{ hand: ['Ragavan, Nimble Pilferer'], battlefield: ['Mountain', 'Mountain'] }, { library: ['Lightning Bolt'] }]);
const m = p.state.players[0].zones.battlefield.filter((i) => p.name(i).startsWith('Mountain'));
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Ragavan, Nimble Pilferer'), info: { alt: 'dash' }, pay: { sources: m.map((iid) => ({ iid, index: 0 })) } });
console.log(p.log(), 'pool after paying 2 for dash', JSON.stringify(p.snap.pool)); p.lines = [];
p.passAll(); p.lines = [];
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
const q = p.ask() as any; console.log('attack among (Ragavan should be there: dash haste)', q?.among?.map((i: string) => p.name(i)));
if (q?.among?.length) { p.answer(q.among); p.passAll(); p.passAll(); }
for (let i = 0; i < 10 && p.state.step !== 'cleanup' && p.state.turn === 2; i++) { if (p.ask()) p.answer(0); else p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! }); }
console.log(p.log());
console.log('turn', p.state.turn, 'Ragavan in hand?', p.state.players[0].zones.hand.map((i) => p.name(i)), 'bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)), 'exile Ana', p.state.players[1].zones.exile.map((i) => p.name(i)));
