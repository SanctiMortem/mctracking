// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each plays the clause a judge found wrong, as they staged it. Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { predefinedTokenDef } from '../../../engine/tokens';
import { play, Stage } from '../../audit/stage';
import { deals, LANDS, lives, zone } from './kit';
const card = (name: string, typeLine: string, mana: string, oracleText: string, colors: string[]) => ({ id: name, name, typeLine, manaCost: mana, manaValue: 1, oracleText, imageNormal: null, imageSmall: null, faces: null, colors });
const KILL = { extra: [card('Lab Kill', 'Instant', '{B}', 'Destroy target creature.', ['B'])] } as never;

{
const F = 'Fynn, the Fangbearer';
play({
  b27_b_shigeki() { const s = new Stage('shigeki', [{ hand: ['Shigeki, Jukai Visionary'], battlefield: LANDS, graveyard: ['Lab Dragon', 'Lab Bolt', 'Lab Rite', F] }, {}]); s.will(/target/, ['Lab Dragon', 'Lab Bolt']); s.use('Shigeki, Jukai Visionary', 1, 0, { x: 2, zone: 'hand' }); s.settle(); zone(s, 'hand'); zone(s, 'graveyard'); },
});
}
{
const F = 'Fynn, the Fangbearer';
const adv = (s, until, seat = 0) => { s.act({ kind: 'advance', seat, until }, 'to ' + until); s.replies(); };
play({
  b27_c_behemoth3() { const s = new Stage('behemoth3', [{ battlefield: [...LANDS, 'Siege Behemoth'] }, { battlefield: ['Lab Dragon'] }]); s.will(/block/, 'Lab Dragon'); s.will(/divide/i, { divide: [3, 4] }); s.attack(['Siege Behemoth']); lives(s); },
  b27_c_arbiter3() { const s = new Stage('arbiter3', [{ battlefield: ['Silent Arbiter', 'Adeline, Resplendent Cathar'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }, { battlefield: ['Lab Elf'] }]); s.will(/block with/, 'Lab Dragon', 1); s.will(/blocks which/, 'Human 1/1', 1); s.will(/block with/, 'Lab Elf', 2); s.attack(['Adeline, Resplendent Cathar']); s.settle(); s.show(); },
  b27_c_sixnoland() { const s = new Stage('six no land', [{ battlefield: ['Six', ...LANDS], library: ['Lab Elf', 'Lab Bear', 'Lab Rite'] }, {}]); deals(s); s.attack(['Six']); s.settle(); zone(s, 'hand'); },
});
}
{
const F = 'Fynn, the Fangbearer';
const tok = (s, name, seat = 0, count = 1) => s.setup({ type: 'token_create', seat, def: predefinedTokenDef(name), count });
play({
  b27_d_silktreasure() { const s = new Stage('silktreasure', [{ hand: ['Silkguard'], battlefield: ['Forest', 'Forest', 'Lab Bear', 'Lab Elf'] }, {}]); tok(s, 'Treasure'); s.will(/target/, ['Lab Elf', 'Lab Bear']); s.put('Silkguard', 0, { x: 2 }, { pay: ['Forest', 'Forest', 'Treasure'] }); s.settle(); s.show(); },
  b27_d_apparition() { const s = new Stage('apparition', [{ battlefield: LANDS, hand: ['Skyclave Apparition', 'Lab Kill'] }, { battlefield: ['Lab Bear', 'Lab Dragon', 'Lab Relic'] }, {}], KILL); tok(s, 'Treasure', 1); s.will(/target/, 'Lab Bear'); s.put('Skyclave Apparition'); s.settle(); s.will(/target/, 'Skyclave Apparition'); s.put('Lab Kill'); s.settle(); s.show(); },
  b27_d_apparition0() { const s = new Stage('apparition none', [{ battlefield: LANDS, hand: ['Skyclave Apparition', 'Lab Kill'] }, { battlefield: ['Lab Bear'] }, {}], KILL); s.will(/target/, []); s.put('Skyclave Apparition'); s.settle(); s.will(/target/, 'Skyclave Apparition'); s.put('Lab Kill'); s.settle(); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
play({
  b29_b_hearth() {
  const s = new Stage('hearth: landfall creature exiled', [{ battlefield: ['Sword of Hearth and Home', 'Lab Bear', 'Rampaging Baloths', 'Plains', 'Plains'], library: ['Forest'] }, {}]);
  s.will(/target for Sword/i, 'Lab Bear'); s.use('Sword of Hearth and Home', 3); s.settle();
  s.will(/exile up to one/i, 'Rampaging Baloths'); s.attack(['Lab Bear']); s.block([]); s.to('main2'); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const life = (s: Stage, seat: number, to: number) => { s.t = { ...s.t, players: s.t.players.map((p) => p.seat === seat ? { ...p, life: to } : p) } as never; };
const gone = (s: Stage, name: string, seat: number, to = 'graveyard') => s.setup({ type: 'move', seat, iids: [s.find(name, seat, 'battlefield')], to } as never);
play({
  b29_d_teysaLtb() {
    const s = new Stage('Teysa Karlov: a token creature dies, "leaves the battlefield" trigger twice', [{ hand: ['Lab Bolt'], battlefield: ['Teysa Karlov', "Nadier's Nightblade", 'Mountain'] }, {}]);
    s.setup({ type: 'token_create', seat: 0, def: { ...predefinedTokenDef('Treasure')!, id: 'tok', name: 'Soldier', typeLine: 'Token Creature — Soldier', oracleText: '', power: '1', toughness: '1' }, count: 1 } as never);
    s.will(/target/, 'Soldier'); s.put('Lab Bolt'); s.settle(); s.show();
  },
  b29_d_opulent() {
  const s = new Stage('Teysa Opulent: one opponent lost life and is gone, one lost, one not', [{ hand: ['Lab Bolt', 'Lab Bolt'], battlefield: ['Teysa, Opulent Oligarch', ...n(6, 'Mountain')] }, {}, {}, {}] as never);
  life(s, 1, 1); s.will(/any target/i, 'p1'); s.will(/any target/i, 'p2'); s.put('Lab Bolt'); s.settle(); s.put('Lab Bolt'); s.settle(); s.to('end'); s.settle(); s.show();
  s.abilities('Teysa, Opulent Oligarch'); s.use('Clue', 0); s.settle(); s.use('Clue', 0); s.settle(); s.show();
},
  b29_d_spark() {
  const s = new Stage('Aetherspark', [{ battlefield: ['The Aetherspark', 'Colossal', 'Lab Bear'].filter((x) => x !== 'Colossal').concat('Surrak and Goreclaw') }, { battlefield: ['Lab Elf', 'Lab Dragon'] }]);
  s.setup({ type: 'counter', seat: 0, iid: s.find('The Aetherspark'), kind: 'loyalty', delta: 4 } as never);
  s.will(/target for The/i, 'Lab Bear'); s.use('The Aetherspark', 2); s.settle(); s.show(); s.attack(['Lab Bear']); s.block([['Lab Elf', 'Lab Bear']]); s.to('main2'); s.show();
  s.to('next_turn'); s.attack([['Lab Dragon', 'The Aetherspark']] as never); s.settle(); s.show(); s.to('next_turn');
  s.setup({ type: 'counter', seat: 0, iid: s.find('The Aetherspark'), kind: 'loyalty', delta: 10 } as never); s.use('The Aetherspark', 4); s.settle(); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const life = (s: Stage, seat: number, to: number) => { s.t = { ...s.t, players: s.t.players.map((p) => p.seat === seat ? { ...p, life: to } : p) } as never; };
const gone = (s: Stage, name: string, seat: number, to = 'graveyard') => s.setup({ type: 'move', seat, iids: [s.find(name, seat, 'battlefield')], to } as never);
play({
  b29_c_velocity() {
  const s = new Stage('terminal velocity + Teysa', [{ hand: ['Terminal Velocity', 'Solemn Simulacrum'], battlefield: ['Teysa Karlov', ...n(6, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Lab Dragon', 'Lab Bear'] }]);
  s.will(/Terminal/, 'Solemn Simulacrum'); s.put('Terminal Velocity'); s.settle(); s.show(); s.to('next_turn'); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const pt = (s: Stage, name: string, seat = 0) => { try { const c: any = s.chars(s.findAny(name, seat, 'battlefield')); s.note(`${name}: ${JSON.stringify({ t: c.typeLine, c: c.colors, p: c.power, h: c.toughness, k: c.keywords, n: c.counters })}`); } catch (e) { s.note(`${name}: ${(e as Error).message}`); } };
const man = (s: Stage, seat: number, ...events: any[]) => s.act({ kind: 'manual', seat, events } as never);
play({
  b33_c_labyrinth() {
  const s = new Stage('labyrinth', [{ hand: ["Ugin's Labyrinth", 'Ulamog, the Infinite Gyre', 'Lab Dragon', 'Forest'] }, {}]);
  s.land("Ugin's Labyrinth"); s.settle(); s.show(); s.use("Ugin's Labyrinth", 1); s.show(); s.to('next_turn'); s.to('next_turn'); s.use("Ugin's Labyrinth", 2); s.settle(); s.show(); s.to('next_turn'); s.to('next_turn'); s.use("Ugin's Labyrinth", 1); s.show();
  const t = new Stage('labyrinth none', [{ hand: ["Ugin's Labyrinth", 'Lab Dragon', 'Forest'] }, {}]); t.land("Ugin's Labyrinth"); t.settle(); t.show();
},
});
}
