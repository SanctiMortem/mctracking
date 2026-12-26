// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each plays the clause a judge found wrong, as they staged it. Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { play, Stage } from '../../audit/stage';

{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const tf = (s: Stage, id: string) => s.act({ kind: 'turn_face_up', seat: 0, iid: id, pay: { self: true } } as never, 'face up');
play({
  b21_c_tookTapped: () => { const s = new Stage('Took + Overlord attack', [{ battlefield: ['Overlord of the Hauntwoods', 'Peregrin Took'] }, {}]); s.attack(['Overlord of the Hauntwoods']); s.to('main2'); s.show(); const r = new Stage('Took + Orthion', [{ battlefield: ['Orthion, Hero of Lavabrink', 'Peregrin Took', 'Lab Bear', ...n(2, 'Mountain')] }, {}]); r.will(/target/, 'Lab Bear'); r.use('Orthion, Hero of Lavabrink', 0); r.settle(); r.show(); r.to('end'); r.settle(); r.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
play({
  b23_a_plagon() {
  const s = new Stage('plagon', [{ hand: ['Plagon, Lord of the Beach'], battlefield: [...n(4, 'Island'), 'Lab Bear', 'Lab Elf', 'Wall of Frost', 'Pitiless Plunderer'] }, {battlefield: ['Lab Elf','Wall of Frost']}]);
  s.put('Plagon, Lord of the Beach'); s.settle(); s.note('want 3 cards');
  s.will(/target/i, 'Pitiless Plunderer'); s.use('Plagon, Lord of the Beach', 1); s.settle(); s.attack(['Pitiless Plunderer']); s.block([]); s.to('main2'); s.show();
},
  b23_a_command() {
  const s = new Stage('command', [{ hand: ['Prismari Command', 'Lab Bear', 'Lab Elf', 'Lab Rite'], battlefield: [...n(3, 'Island'), 'Mountain'] }, { hand: ['Lab Bear', 'Lab Elf'], battlefield: ['Lab Relic'] }, {}]);
  s.will(/choose 2/i, { modes: [1, 2] }); s.will(/target/i, 'p1'); s.will(/target/i, 'p2');
  s.put('Prismari Command'); s.settle(); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const cnt = (s: Stage, name: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid: s.find(name, seat, 'battlefield'), kind, delta } as never);
play({
  b23_e_raphmana() {
  const s = new Stage('raphael mana', [{ battlefield: ['Raphael, Ninja Destroyer', 'Lab Bear'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]);
  s.will(/block with/, ['Lab Bear', 'Lab Elf']);
  s.attack(['Raphael, Ninja Destroyer']); s.to('main2'); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const cnt = (s: Stage, name: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid: s.find(name, seat, 'battlefield'), kind, delta } as never);
play({
  b23_d_crew() {
  const s = new Stage('reckless crew', [{ hand: ['Reckless Crew'], battlefield: [...n(4, 'Mountain'), 'Lab Blade', 'Rabbit Battery', 'RMS Titanic', 'Lab Bear'] }, {}]);
  s.put('Reckless Crew'); s.settle(); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const all = [...n(4,'Forest'),...n(4,'Mountain'),...n(4,'Swamp'),...n(4,'Island'),...n(4,'Plains')];
play({
  b25_i_rielle() {
  const s = new Stage('rielle', [{ hand: ['Faithless Looting','Lab Bear','Lab Elf','Faithless Looting','Lab Rite','Rielle, the Everwise'], battlefield: [...all] }, {}, {}]);
  s.note('RIELLE late'); s.will(/discard/,['Lab Bear','Lab Elf']); s.put('Faithless Looting'); s.settle(); s.put('Rielle, the Everwise'); s.settle(); s.will(/discard/,['Lab Rite','Forest']); s.put('Faithless Looting'); s.settle(); s.show();
},
  b25_i_dethrone() {
  const s = new Stage('dethrone', [{ battlefield: ['Scourge of the Throne'] }, {battlefield:['Liliana of the Veil']}, {}]);
  s.setup({ type: 'counter', seat:1, iid: s.find('Liliana of the Veil',1), kind: 'loyalty', delta: 3 } as never); s.setup({type:'life',seat:1,delta:5} as never);
  s.note('DETHRONE pw, unambiguous'); s.attack([['Scourge of the Throne','Liliana of the Veil']]); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const all = [...n(4,'Forest'),...n(4,'Mountain'),...n(4,'Swamp'),...n(4,'Island'),...n(4,'Plains')];
const sac = (s: Stage, w: string) => { s.will(/sacrifice 1/, w); s.use("Ashnod's Altar",0); };
play({
  b25_j_selvala() {
  const s = new Stage('selvala', [{ hand:['Lab Dragon'], battlefield: [...all,'Selvala, Heart of the Wilds',"Ashnod's Altar",'Scourge of Valkas'] }, {}, {}]);
  s.note('SELVALA+VALKAS lki'); s.will(/target|which/,'p1'); s.put('Lab Dragon'); s.pass(3); s.replies(); sac(s,'Lab Dragon'); s.settle(); s.show();
},
  b25_j_semester() {
  const s = new Stage('semester', [{ hand:["Semester's End"], battlefield: [...all,'Liliana of the Veil'] }, {}, {}]);
  s.setup({ type: 'counter', seat:0, iid: s.find('Liliana of the Veil'), kind: 'loyalty', delta: 3 } as never);
  s.note('SEMESTER auto pay'); s.put("Semester's End"); s.settle(); s.act({kind:'advance',seat:0,until:'end'} as never,'end'); s.pass(3); s.show();
},
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const all = [...n(4,'Forest'),...n(4,'Mountain'),...n(4,'Swamp'),...n(4,'Island'),...n(4,'Plains')];
const pw = (s: Stage, seat: number, d: number) => s.setup({ type: 'counter', seat, iid: s.find('Liliana of the Veil',seat), kind: 'loyalty', delta: d } as never);
play({
  b25_g_jar() {
  const s = new Stage('jar', [{ battlefield: [...all,"Serpent's Soul-Jar","Ashnod's Altar",'Lab Elf','Scryb Ranger','Selvala, Heart of the Wilds'] }, {}, {}]);
  s.note('JAR'); s.will(/sacrifice 1/,'Lab Elf'); s.use("Ashnod's Altar",0); s.settle(); s.use("Serpent's Soul-Jar",1); s.settle(); s.will(/sacrifice 1/,'Selvala, Heart of the Wilds'); s.use("Ashnod's Altar",0); s.settle(); s.put('Selvala, Heart of the Wilds'); s.show();
},
});
}
