// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each plays the clause a judge found wrong, as they staged it. Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { defOf, oracleCards } from '../../judge-sim/decks';
import { play, Stage } from '../../audit/stage';

{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const pt = (s: Stage, name: string, seat = 0) => { try { const c: any = s.chars(s.findAny(name, seat, 'battlefield')); s.note(`${name}: ${JSON.stringify({ t: c.typeLine, c: c.colors, p: c.power, h: c.toughness, k: c.keywords, n: c.counters })}`); } catch (e) { s.note(`${name}: ${(e as Error).message}`); } };
const man = (s: Stage, seat: number, ...events: any[]) => s.act({ kind: 'manual', seat, events } as never);
const VT = 'Valki, God of Lies';
play({
  b33_h_valki() {
  const s = new Stage('valki', [{ hand: ['Valki, God of Lies'], battlefield: n(8, 'Swamp') }, { hand: ['Lab Bear', 'Lab Bolt'] }, { hand: ['Lab Dragon', 'Lab Elf'] }]);
  s.will(/creature card/i, 'Lab Bear'); s.will(/creature card/i, 'Lab Elf'); s.put('Valki, God of Lies'); s.settle(); s.show();
  s.use(VT, 1, 0, { x: 2 }); s.settle(); s.show(); pt(s, VT); s.note(JSON.stringify(s.t.players[0].zones.battlefield.map((x) => (s.chars(x) as any)?.name)));
  const v = s.t.players[0].zones.battlefield.find((x) => (s.t.cards[x] as any).copyOf || s.name(x).startsWith('Valki'))!; man(s, 0, { type: 'move', seat: 0, iids: [v], to: 'graveyard' }); s.settle(); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const pt = (s: Stage, name: string, seat = 0) => { try { const c: any = s.chars(s.findAny(name, seat, 'battlefield')); s.note(`${name}: ${JSON.stringify({ t: c.typeLine, c: c.colors, p: c.power, h: c.toughness, k: c.keywords, n: c.counters })}`); } catch (e) { s.note(`${name}: ${(e as Error).message}`); } };
const man = (s: Stage, seat: number, ...events: any[]) => s.act({ kind: 'manual', seat, events } as never);
play({
  b33_i_tibaltc() {
  const s = new Stage('tibalt colorless', [{ hand: ['Valki, God of Lies'], battlefield: [...n(6, 'Swamp'), 'Forest'], library: ['Thought-Knot Seer'] }, { library: ['Lab Rite'] }]);
  s.put('Valki, God of Lies', 0, { face: 1 }, { pay: 'self' }); s.settle(); s.use('Valki, God of Lies', 1, 0, { face: 1 }); s.settle();
  const l = s.t.players[0].zones.exile[0]; s.act({ kind: 'cast', seat: 0, iid: l, info: {}, pay: { sources: s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Swamp').slice(0, 4).map((iid) => ({ iid, index: 0 })) } } as never, 'seer with 4 swamps'); s.settle(); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const man = (s: Stage, seat: number, ...events: any[]) => s.act({ kind: 'manual', seat, events } as never);
const V = 'Valki, God of Lies';
const seer: any = { id: 'seer', name: 'Seer', typeLine: 'Creature — Eldrazi', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '{1}{C}', manaValue: 2, power: '2', toughness: '2' };
const mdfc: any = (() => { const d: any = JSON.parse(JSON.stringify(defOf(oracleCards().get('Reidane, God of the Worthy // Valkmira, Protector\'s Shield') ?? oracleCards().get('Reidane, God of the Worthy')!))); return { ...d, id: 'mdfc', name: 'Two // Faces', manaCost: '{W}', manaValue: 1, oracleText: '', faces: d.faces.map((f: any, i: number) => ({ ...f, name: ['Two', 'Faces'][i], manaCost: ['{W}', '{U}'][i], oracleText: '' })) }; })();
play({
  b33_j_outburst() {
  const s = new Stage('outburst mdfc', [{ hand: ['Violent Outburst'], battlefield: ['Lab Bear'], library: ['Forest', 'Two // Faces'] }, {}], { extra: [mdfc] }); s.put('Violent Outburst', 0, {}, { pay: 'self' }); s.settle(); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
play({
  b35_a_closet: () => { const s = new Stage('Walk-In Closet: a modal card with a land back in the graveyard', [{ hand: ['Walk-In Closet // Forgotten Cellar'], graveyard: ['Bala Ged Recovery // Bala Ged Sanctuary', 'Lab Bear', 'Lab Bolt'], battlefield: n(9, 'Forest') }, {}]);
    s.put('Walk-In Closet // Forgotten Cellar', 0, { half: 0 }); s.settle(); s.show(); s.land('Bala Ged Recovery // Bala Ged Sanctuary', 0, 1); s.settle(); s.show('after'); },
  b35_a_windbriskTwice: () => { const s = new Stage('Windbrisk: two creatures attack twice (2 different creatures, not enough)', [{ hand: ['Windbrisk Heights'], battlefield: ['Aggravated Assault', 'Lab Bear', 'Lab Elf', ...n(6, 'Mountain'), ...n(2, 'Plains')], library: ['Lab Dragon', 'Lab Bolt', 'Lab Rite', 'Lab Relic'] }, {}]);
    s.will(/hideaway/, 'Lab Dragon'); s.land('Windbrisk Heights'); s.settle(); s.setup({ type: 'tap', seat: 0, iids: [s.find('Windbrisk Heights')], tapped: false });
    s.attack(['Lab Bear', 'Lab Elf']); s.block(); s.to('main2'); s.use('Aggravated Assault', 0); s.settle(); s.attack(['Lab Bear', 'Lab Elf']); s.block(); s.to('main2'); s.abilities('Windbrisk Heights'); s.use('Windbrisk Heights', 3); s.settle(); s.show(); },
  b35_a_kinship: () => { for (const c of ['Lab Elf', 'Lab Bear', 'Forest']) { const s = new Stage('Wolf-Skull Shaman, top is ' + c, [{ battlefield: ['Wolf-Skull Shaman'], library: [c, 'Lab Relic'] }, {}]); s.to('next_turn'); s.to('next_turn'); s.show(); } },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const loy = (s: Stage, name: string, d: number) => s.setup({ type: 'counter', seat: 0, iid: s.find(name), kind: 'loyalty', delta: d });
play({
  b35_f_room: () => { const s = new Stage('War Room: no commander', [{ battlefield: ['War Room', ...n(3, 'Forest')] }, {}]); s.use('War Room', 1); s.settle(); s.show(); },
  b35_f_realm: () => { const s = new Stage('Wrenn and Realmbreaker -7', [{ battlefield: ['Wrenn and Realmbreaker', ...n(6, 'Forest')], graveyard: ['Island', 'Lab Bear', 'Lab Bolt', 'Bala Ged Recovery // Bala Ged Sanctuary'] }, {}]); loy(s, 'Wrenn and Realmbreaker', 8); s.use('Wrenn and Realmbreaker', 3); s.settle(); s.land('Bala Ged Recovery // Bala Ged Sanctuary', 0, 1); s.put('Lab Bear', 0, {}, { from: 'graveyard' }); s.settle(); s.put('Lab Bolt', 0, {}, { from: 'graveyard', pay: 'self' }); s.land('Island'); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
play({
  b35_b_windbriskMdfc: () => { const s = new Stage('Windbrisk: a modal land hidden, land play left', [{ hand: ['Windbrisk Heights'], battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf', ...n(2, 'Plains')], library: ['Bala Ged Recovery // Bala Ged Sanctuary', 'Lab Bolt', 'Lab Rite', 'Lab Relic'] }, {}]);
    s.will(/hideaway/, 'Bala Ged Recovery // Bala Ged Sanctuary'); s.land('Windbrisk Heights'); s.settle(); s.to('next_turn'); s.to('next_turn');
    s.attack(['Lab Bear', 'Lab Elf', 'Lab Dragon']); s.block(); s.to('main2'); s.use('Windbrisk Heights', 3); s.settle(); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const loy = (s: Stage, name: string, d: number) => s.setup({ type: 'counter', seat: 0, iid: s.find(name), kind: 'loyalty', delta: d });
const alts = (s: Stage, name: string) => { try { s.note(`alts for ${name}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, s.findAny(name, 0)))}`); } catch (e) { s.note(String(e)); } };
play({
  b35_g_realm2: () => { const s = new Stage('Realmbreaker -2 plain', [{ battlefield: ['Wrenn and Realmbreaker'], library: ['Lab Bolt', 'Lab Bear', 'Island'] }, {}]); s.show(); s.use('Wrenn and Realmbreaker', 2); s.settle(); s.show(); const r = new Stage('Realmbreaker -2, all permanents', [{ battlefield: ['Wrenn and Realmbreaker'], library: ['Lab Relic', 'Lab Bear', 'Island'] }, {}]); loy(r, 'Wrenn and Realmbreaker', 4); r.use('Wrenn and Realmbreaker', 2); r.settle(); r.show(); const q = new Stage('Realmbreaker -2, only Bolts', [{ battlefield: ['Wrenn and Realmbreaker'], library: ['Lab Bolt', 'Lab Bolt', 'Lab Bolt'] }, {}]); loy(q, 'Wrenn and Realmbreaker', 4); q.use('Wrenn and Realmbreaker', 2); q.settle(); q.show(); },
});
}
