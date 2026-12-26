// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each plays the clause a judge found wrong, as they staged it. Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { play, Stage } from '../../audit/stage';
import { LANDS } from './kit';

{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lands = [...n(5, 'Plains'), ...n(5, 'Swamp'), ...n(5, 'Forest'), ...n(5, 'Mountain'), ...n(5, 'Island')];
play({
  b09_b_electrodom() { const s = new Stage('Electrodominance casts X-spell and MDFC', [{ hand: ['Electrodominance', 'Bala Ged Recovery // Bala Ged Sanctuary', 'Lab Dragon', 'Lab Bolt', 'Forest'], battlefield: lands, graveyard: ['Lab Bear'] }, {}]);
    s.will(/target/i, 'p1'); s.will(/without paying/, 'Lab Bolt'); s.put('Electrodominance', 0, { x: 3 }); s.settle(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lands = [...n(5, 'Plains'), ...n(5, 'Swamp'), ...n(5, 'Forest'), ...n(5, 'Mountain'), ...n(5, 'Island')];
play({
  b09_g_fused() { const s = new Stage('X=2 fused', [{ hand: ['Electrodominance', 'Wear // Tear'], battlefield: ['Lab Shrine', 'Lab Relic', ...lands] }, {}]);
    s.will(/deal X/i, 'p1'); s.will(/without paying/, 'Wear // Tear'); s.will(/which half/, 2); s.put('Electrodominance', 0, { x: 2 }); s.settle(); s.show('x'); },
  b09_g_conq() { const s = new Stage('Etali Conqueror + MDFC', [{ hand: ['Etali, Primal Conqueror // Etali, Primal Sickness'], battlefield: lands, library: ['Esika, God of the Tree // The Prismatic Bridge'] }, {library: ['Wear // Tear']}]);
    s.put('Etali, Primal Conqueror // Etali, Primal Sickness'); s.settle(); },
  b09_g_storm() { const s = new Stage('Etali Storm + MDFC', [{ battlefield: ['Etali, Primal Storm', ...lands], library: ['Esika, God of the Tree // The Prismatic Bridge'] }, {}, {}]);
    s.attack(['Etali, Primal Storm'], 1); s.settle(); s.show('x'); },
  b09_g_casc() { const s = new Stage('Cascade + MDFC', [{ hand: ['Etherium-Horn Sorcerer'], battlefield: lands, library: ['Esika, God of the Tree // The Prismatic Bridge'] }, {}]);
    s.put('Etherium-Horn Sorcerer'); s.settle(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lands = [...n(5, 'Plains'), ...n(5, 'Swamp'), ...n(5, 'Forest'), ...n(5, 'Mountain'), ...n(5, 'Island')];
const steal = (s: Stage, name: string) => s.setup({ type: 'control', iid: s.find(name, 1), seat: 0, controller: 0 } as never);
play({
  b09_d_unknown() { const s = new Stage('Enter the Unknown', [{ hand: ['Enter the Unknown', 'Forest', 'Island'], battlefield: ['Lab Bear', 'Forest'], library: ['Plains'] }, {}]);
    s.will(/additional land/, false); s.put('Enter the Unknown'); s.settle(); s.land('Forest'); s.land('Island'); },
  b09_d_etali() { const s = new Stage('Etali Conqueror doubled', [{ hand: ['Etali, Primal Conqueror // Etali, Primal Sickness'], battlefield: ['Elesh Norn, Mother of Machines', ...lands], library: ['Forest', 'Lab Bear', 'Lab Elf'] }, { library: ['Lab Rite', 'Forest', 'Lab Relic'] }]);
    s.will(/without paying/i, []); s.put('Etali, Primal Conqueror // Etali, Primal Sickness'); s.settle(); s.show('x'); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lands = [...n(5, 'Plains'), ...n(5, 'Swamp'), ...n(5, 'Forest'), ...n(5, 'Mountain'), ...n(5, 'Island')];
play({
  b09_i_ursine() { const s = new Stage('Ursine hides an MDFC', [{ hand: ['Evercoat Ursine'], battlefield: lands, library: ['Esika, God of the Tree // The Prismatic Bridge', 'Lab Bear', 'Lab Elf', 'Lab Dragon', 'Lab Rite', 'Lab Bolt'] }, {}]);
    s.will(/hideaway/i, 'Esika, God of the Tree // The Prismatic Bridge'); s.will(/hideaway/i, 'Lab Dragon'); s.put('Evercoat Ursine'); s.settle(); s.to('next_turn'); s.to('next_turn'); s.attack(['Evercoat Ursine'], 1); s.settle(); s.to('main2' as never); s.settle(); },
});
}
{
play({
  b13_g_gix() { const s = new Stage('Gix opp turn', [{ hand: ['Lab Elf', 'Lab Bear'], battlefield: ['Gix, Yawgmoth Praetor', ...LANDS] }, { library: ['Island', 'Forest', 'Lab Elf', 'Island', 'Forest'] }, {}]); s.to('next_turn'); s.to('main1'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'hold'); s.pass(); s.will(/which player/, 'p1'); s.use('Gix, Yawgmoth Praetor', 1, 0, { x: 2 }); s.settle(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const F = (k: number) => n(k, 'Forest'), P = (k: number) => n(k, 'Plains'), I = (k: number) => n(k, 'Island'), W = (k: number) => n(k, 'Swamp'), M = (k: number) => n(k, 'Mountain');
const first = (s: Stage, name: string, seat = 0) => s.all(name, seat as never)[0];
const pt = (s: Stage, name: string, seat = 0) => { const i = first(s, name, seat); const c = i ? s.chars(i) as any : null; s.note(`${name}: ${c ? `${c.power}/${c.toughness} ${(c.keywords ?? []).join(',')} tapped=${s.t.cards[i].tapped} cnt=${JSON.stringify((s.t.cards[i] as any).counters)}` : 'not there'}`); };
const ctr = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid, kind, delta } as never);
const T = 'The Wandering Emperor';
play({
  b15_b_imoti: () => { const s = new Stage('Imoti gives cascade', [{ battlefield: ['Imoti, Celebrant of Bounty', ...M(6)], hand: ['Lab Dragon', 'Lab Bear'], library: ['Forest', "Esika, God of the Tree // The Prismatic Bridge", 'Lab Elf'] }, {}]); s.put('Lab Dragon'); s.settle(); s.show(); },
  b15_b_jodah: () => { const s = new Stage('Jodah and Esika', [{ battlefield: ['Jodah, the Unifier', ...F(6), ...M(2)], hand: ['Ilharg, the Raze-Boar'], library: ['Inventors\' Fair', 'Lab Bear', "Esika, God of the Tree // The Prismatic Bridge", 'Lab Elf'] }, {}]); s.put('Ilharg, the Raze-Boar'); s.settle(); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const F = (k: number) => n(k, 'Forest'), P = (k: number) => n(k, 'Plains'), I = (k: number) => n(k, 'Island'), W = (k: number) => n(k, 'Swamp'), M = (k: number) => n(k, 'Mountain');
const first = (s: Stage, name: string, seat = 0) => s.all(name, seat as never)[0];
const pt = (s: Stage, name: string, seat = 0) => { const i = first(s, name, seat); const c = i ? s.chars(i) as any : null; s.note(`${name}: ${c ? `${c.power}/${c.toughness} ${(c.keywords ?? []).join(',')} tapped=${s.t.cards[i].tapped} cnt=${JSON.stringify((s.t.cards[i] as any).counters)}` : 'not there'}`); };
const ctr = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid, kind, delta } as never);
const T = 'The Wandering Emperor';
const tok = (s: Stage, seat: number, count: number, name = 'Beast', kw = '') => s.setup({ type: 'token_create', seat, def: { id: 'tb' + name, name, typeLine: `Token Creature — ${name}`, oracleText: kw, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], manaCost: '', manaValue: 0, power: '3', toughness: '3' }, count } as never);
play({
  b15_c_inscr: () => { const s = new Stage('Inscription kicked', [{ battlefield: ['Lab Bear', ...F(5)], hand: ['Inscription of Abundance'] }, { battlefield: ['Lab Dragon'] }]); s.will(/kick/, true); s.put('Inscription of Abundance', 0, { kicked: 1 }, { pay: 'self' }); s.settle(); s.show(); },
});
}
