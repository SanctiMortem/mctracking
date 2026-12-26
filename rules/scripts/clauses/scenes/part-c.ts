// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each plays the clause a judge found wrong, as they staged it. Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { play, Stage } from '../../audit/stage';
import { zone } from './kit';

{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const F = (k: number) => n(k, 'Forest'), P = (k: number) => n(k, 'Plains'), I = (k: number) => n(k, 'Island'), W = (k: number) => n(k, 'Swamp'), M = (k: number) => n(k, 'Mountain');
const first = (s: Stage, name: string, seat = 0) => s.all(name, seat as never)[0];
const pt = (s: Stage, name: string, seat = 0) => { const i = first(s, name, seat); const c = i ? s.chars(i) as any : null; s.note(`${name}: ${c ? `${c.power}/${c.toughness} ${(c.keywords ?? []).join(',')} tapped=${s.t.cards[i].tapped} cnt=${JSON.stringify((s.t.cards[i] as any).counters)}` : 'not there'}`); };
const ctr = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid, kind, delta } as never);
const tok = (s: Stage, seat: number, count: number, name = 'Beast', kw = '') => s.setup({ type: 'token_create', seat, def: { id: 'tb' + name, name, typeLine: `Token Creature — ${name}`, oracleText: kw, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], manaCost: '', manaValue: 0, power: '3', toughness: '3' }, count } as never);
const step = (s: Stage, label = 'pass') => s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never, label);
play({
  b15_e_jodahNo: () => { const s = new Stage('Jodah declined', [{ battlefield: ['Jodah, the Unifier', ...F(6), ...M(2)], hand: ['Ilharg, the Raze-Boar'], library: ['Lab Bear', 'Honest Rutstein', 'Lab Elf'] }, {}]); s.will(/cast Honest/, []); s.put('Ilharg, the Raze-Boar'); s.settle(); s.show(); s.note(`library: ${s.t.players[0].zones.library.map((x) => s.name(x)).join(', ')}`); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const all = [...n(4, 'Plains'), ...n(4, 'Island'), ...n(4, 'Swamp'), ...n(4, 'Mountain'), ...n(6, 'Forest')];
play({
  b17_a_kindred: () => { const s = new Stage('Kindred Summons: type with none on the board', [{ battlefield: n(8, 'Forest'), hand: ['Kindred Summons'], library: ['Lab Bear', 'Lab Elf'] }, {}]);
    s.will(/creature type/, 'Dragon'); s.put('Kindred Summons'); s.settle(); s.show();
    const r = new Stage('Kindred Summons: 1 Elf, one found', [{ battlefield: [...n(8, 'Forest'), 'Lab Elf'], hand: ['Kindred Summons'], library: ['Lab Bear', 'Forest', 'Lab Elf', 'Lab Dragon'] }, {}]);
    r.will(/creature type/, 'Elf'); r.put('Kindred Summons'); r.settle(); r.show(); },
  b17_a_tchalla: () => { const s = new Stage("T'Challa back face from hand", [{ battlefield: all, hand: ["King T'Challa // Black Panther, Hope Enduring", 'Lightning Bolt'] }, { battlefield: ['Lab Bear'] }]);
    s.put("King T'Challa", 0, { face: 1 }); s.settle(); s.will(/target/, "Black Panther, Hope Enduring"); s.put('Lightning Bolt'); s.settle(); s.show();
    const r = new Stage("T'Challa front, sorcery timing", [{ battlefield: [...all, "King T'Challa // Black Panther, Hope Enduring"], hand: [] }, {}]);
    r.to('end'); r.use("King T'Challa", 2); r.settle(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const five = (k: number) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].flatMap((x) => n(k, x));
const ctr = (s: Stage, name: string, counter: string, k: number, seat = 0) => s.setup({ type: 'counter', iid: s.findAny(name, seat as never, 'battlefield'), seat, kind: counter, delta: k } as never);
play({
  b19_a_mats: () => {
    const s = new Stage('Matzalantli: Bitterblossom, land, artifact (3 permanent types) + a kindred', [{ battlefield: ['Matzalantli, the Great Door', ...five(1)], graveyard: ['Bitterblossom', 'Forest', 'Lab Relic', 'Lightning Bolt'] }, {}]);
    s.use('Matzalantli, the Great Door', 1); s.settle(); s.show();
  },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const five = (k: number) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].flatMap((x) => n(k, x));
const ctr = (s: Stage, name: string, counter: string, k: number, seat = 0) => s.setup({ type: 'counter', iid: s.findAny(name, seat as never, 'battlefield'), seat, kind: counter, delta: k } as never);
play({
  b19_d_hackerDies: () => {
    const s = new Stage('Hacker by ninjutsu, killed with the trigger waiting', [{ battlefield: ['Lab Elf', ...five(1)], hand: ['Moon-Circuit Hacker', 'Forest'] }, { battlefield: five(1), hand: ['Lab Bolt', 'Lightning Bolt'] }]);
    s.attack(['Lab Elf']); s.to('declare_blockers'); s.use('Moon-Circuit Hacker', 0, 0, { zone: 'hand', pay: ['Island'] }); s.settle();
    s.act({ kind: 'advance', seat: 0, until: 'combat_damage' } as never, 'damage'); s.replies(); s.pass(1); s.will(/target/, 'Moon-Circuit Hacker'); s.put('Lightning Bolt', 1); s.settle(); s.show();
  },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const alts = (s: Stage, name: string) => { try { const id = Object.keys(s.t.cards).find((x) => s.label(x) === name && s.zoneOf(x) === 'exile')!; s.note(`alts for ${name}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, id))} cost ${JSON.stringify(s.cost(id, 0))}`); } catch (e) { s.note(String(e)); } };
play({
  b21_a_nether: () => { const s = new Stage('Nether Traitor', [{ hand: ['Wrath of God'], graveyard: ['Nether Traitor'], battlefield: ['Lab Bear', ...n(6, 'Plains')] }, { battlefield: ['Lab Elf'] }]); s.put('Wrath of God'); s.settle(); s.show();
    const r = new Stage('Nether Traitor dies too', [{ hand: ['Wrath of God'], battlefield: ['Nether Traitor', 'Lab Bear', ...n(6, 'Plains')] }, { battlefield: ['Lab Elf'] }]); r.put('Wrath of God'); r.settle(); r.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((x) => s.label(x) === name || s.label(x).startsWith(name))!;
play({
  b21_d_kaslem: () => { for (const p of [['Dryad Arbor', 'Lab Bear'], ['Dryad Arbor', 'Forest'], ['Lab Bear', 'Lab Elf']]) { const s = new Stage('Kaslem ' + p, [{ battlefield: ['Ojer Kaslem, Deepest Growth'], library: ['Lab Bear', 'Forest', 'Lab Bolt', 'Lab Elf', 'Island', 'Dryad Arbor'] }, {}]); s.will(/top/, p); s.attack(['Ojer Kaslem, Deepest Growth']); s.to('main2'); s.show(); } },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const loy = (s: Stage, name: string, k: number) => { const id = s.findAny(name, 0); const c = s.t.cards[id]; (s.t as any).cards = { ...s.t.cards, [id]: { ...c, counters: { ...(c.counters ?? {}), loyalty: k } } }; };
play({
  b21_f_taq3: () => { for (const two of [true, false]) { const s = new Stage('Taq 2 creatures, 2 combats ' + two, [{ battlefield: ['Aggravated Assault', 'Lab Bear', 'Lab Elf', ...(two ? [] : ['Lab Dragon']), ...n(4, 'Plains'), ...n(5, 'Mountain')], hand: ['Ojer Taq, Deepest Foundation', 'Beast Within'] }, {}]); s.put('Ojer Taq, Deepest Foundation', 0, {}, { pay: 'self' }); s.settle(); s.will(/target/, 'Ojer Taq, Deepest Foundation'); s.put('Beast Within', 0, {}, { pay: 'self' }); s.settle(); s.to('next_turn'); s.to('next_turn'); s.attack(two ? ['Lab Bear', 'Lab Elf'] : ['Lab Bear', 'Lab Elf', 'Lab Dragon']); s.to('main2'); if (two) { s.use('Aggravated Assault', 0); s.settle(); s.attack(['Lab Bear', 'Lab Elf']); s.to('main2'); } const id = s.t.players[0].zones.battlefield.find((x) => s.label(x).startsWith('Ojer'))!; s.use(id, 1, 0, { face: 1, pay: 'self' }); s.settle(); s.show(); } },
});
}
