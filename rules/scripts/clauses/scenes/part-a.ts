// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each plays the clause a judge found wrong, as they staged it. Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { play, Stage } from '../../audit/stage';
import { deals } from './kit';

{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const cr = (name: string, sub: string, p: string, t: string, colors: string[] = [], mana = '{1}', text = '') => ({ id: name, name, typeLine: `Creature — ${sub}`, oracleText: text, imageNormal: null, imageSmall: null, faces: null, colors, manaCost: mana, manaValue: 1, power: p, toughness: t }) as never;
const X = { extra: [cr('Lab Egg', 'Egg', '0', '1'), cr('Lab Gnome', 'Gnome', '1', '1'), cr('Lab Pegasus', 'Pegasus', '2', '2'), cr('Lab Wall', 'Wall', '0', '3', [], '{1}', 'Defender'), cr('Lab Soldier', 'Dwarf Soldier', '2', '1')] };
play({
  b01_d_glory: () => {
    const s = new Stage('arena of glory', [{ battlefield: ['Arena of Glory', ...n(1, 'Forest'), 'Mountain'], hand: ['Lab Bear', 'Lab Elf'] }, {}]);
    s.use('Arena of Glory', 2, 0, { pay: ['Mountain'] }); s.settle(); s.show(); s.put('Lab Bear', 0); s.settle(); s.show(); s.to('next_turn'); s.to('next_turn'); s.show('exerted?');
  },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const cr = (name: string, sub: string, p: string, t: string, colors: string[] = [], mana = '{1}', text = '') => ({ id: name, name, typeLine: `Creature — ${sub}`, oracleText: text, imageNormal: null, imageSmall: null, faces: null, colors, manaCost: mana, manaValue: 1, power: p, toughness: t }) as never;
const X = { extra: [cr('Lab Gnome', 'Gnome', '1', '1'), cr('Lab Guard', 'Wall', '0', '3', [], '{1}', 'Defender'), cr('Lab Dwarf', 'Dwarf', '2', '2'), cr('Lab Fly', 'Bird', '1', '1', [], '{1}', 'Flying')] };
play({
  b01_e_armed: () => {
    const s = new Stage('armed', [{ hand: ['Armed and Armored'], battlefield: ['Lab Dwarf', 'Lab Bear', 'Colossal Plow', 'Lab Blade', 'Skullclamp', ...n(2, 'Plains')] }, {}], X);
    s.will(/any number/, ['Lab Blade', 'Skullclamp']); s.put('Armed and Armored'); s.settle(); s.show();
    const r = new Stage('armed, no dwarf', [{ hand: ['Armed and Armored'], battlefield: ['Lab Bear', 'Colossal Plow', 'Lab Blade', ...n(2, 'Plains')] }, {}], X);
    r.put('Armed and Armored'); r.settle(); r.show();
  },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const names = ['Ana', 'Beto', 'Cara'];
const mk = (name: string, typeLine: string, oracleText: string, manaCost = '{1}', o: object = {}) => ({ id: `mk-${name}`, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost, manaValue: 1, ...o });
const extra = [mk('Aegis','Enchantment','You have hexproof.'), mk('Millstone','Instant','Target player mills three cards.','{U}'), mk('Tosser','Sorcery','Target player discards a card.','{B}'),
 mk('Raider','Creature — Human Warrior','','{R}',{power:'1',toughness:'1'}), mk('Raise','Instant','Create two 1/1 red Goblin Warrior creature tokens.','{R}'), mk('Drain','Sorcery','Target opponent loses 3 life.','{B}'),
 mk('Hard One','Creature — Golem','Indestructible','{2}',{power:'2',toughness:'2'}), mk('Kill','Instant','Destroy target creature.','{B}'), mk('Two Shot','Instant','Two Shot deals 2 damage to each of two target creatures.','{R}'), mk('Pay It','Creature — Human','Pay 2 life: Pay It gets +1/+0 until end of turn.','{B}',{power:'1',toughness:'1'}), mk('Bird','Creature — Bird','Flying','{W}',{power:'1',toughness:'1',keywords:['Flying']})] as never;
const o = { names, extra };
const ctr = (s: Stage, iid: string, kind: string, delta: number) => s.setup({ type: 'counter', seat: 0, iid, kind, delta } as never);
const stop = (s: Stage, seat: number) => { for (let i = 0; i < 4 && s.snap?.stack.priority !== seat; i++) if (!s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never, 'pass')) break; };
play({
  b03_four_bender() { const s = new Stage('bender', [{ hand: ['Boltbender'], battlefield: [...n(5,'Mountain'),'Lab Dragon'] }, { hand: ['Kill','Lab Bolt'], battlefield: ['Swamp','Mountain','Lab Bear'] }, {}], o); s.put('Boltbender',0,{faceDown:'disguise'}); s.settle(); s.to('next_turn'); s.will(/target/, 'Lab Dragon'); s.put('Kill', 1); s.will(/target/, 'p0'); s.put('Lab Bolt', 1); stop(s,0);
    s.will(/new target for Kill/, 'Lab Bear'); s.act({ kind:'turn_face_up', seat:0, iid: s.find('Boltbender',0,'battlefield'), pay:{self:true} } as never, 'turns it up'); s.settle(); s.show(); },
  b03_four_bow() { const s = new Stage('bow', [{ battlefield: ['Bow of Nylea',...n(2,'Forest')], graveyard: ['Lab Bear','Lab Elf','Lab Bolt'] }, {}, {}], o); s.will(/choose 1/, { modes: [3] }); s.will(/up to 4/, ['Lab Bolt','Lab Bear']); s.use('Bow of Nylea', 1); s.settle(); s.note(s.t.players[0].zones.library.slice(-3).map((x) => s.name(x)).join()); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const loy = (s: Stage, name: string, d: number) => s.setup({ type: 'counter', seat: 0, iid: s.find(name, 0, 'battlefield'), kind: 'loyalty', delta: d } as never);
play({
  b06_a_hunter() { const s = new Stage("Spark Hunter +2 without artifacts", [{ hand: ['Lab Bear'], battlefield: ['Chandra, Spark Hunter'] }, {}]); loy(s, 'Chandra, Spark Hunter', 9); s.use('Chandra, Spark Hunter', 1); s.settle(); s.show(); s.to('next_turn'); s.to('next_turn'); s.to('main1'); s.use('Chandra, Spark Hunter', 3); s.settle(); s.show();
    const t = new Stage("Spark Hunter +2 with nothing at all", [{ battlefield: ['Chandra, Spark Hunter'] }, {}]); loy(t, 'Chandra, Spark Hunter', 4); t.use('Chandra, Spark Hunter', 1); t.settle(); t.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
play({
  b06_b_hunter() { const s = new Stage("Spark Hunter +2: no cards in hand, one artifact", [{ battlefield: ['Chandra, Spark Hunter', 'Lab Relic'] }, {}]); s.setup({ type: 'counter', seat: 0, iid: s.find('Chandra, Spark Hunter', 0), kind: 'loyalty', delta: 4 } as never); s.will(/choose one$/, /discard/); s.use('Chandra, Spark Hunter', 1); s.settle(); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const ctr = (s: Stage, name: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid: s.findAny(name, seat as never), kind, delta } as never);
play({
  b07_g_dancing() { const s = new Stage('dancing', [{ battlefield: ['Dancing from Dark to Dawn', 'Lab Bear'], hand: ['Lab Dragon'] }, {}]); s.will(/target/i, 'Lab Bear'); s.put('Lab Dragon', 0, {}, { pay: 'self' }); s.settle(); s.show(); },
});
}
{
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const ctr = (s: Stage, name: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat, iid: s.findAny(name, seat as never), kind, delta } as never);
play({
  b07_e_palm2() { const s = new Stage('palm on a bolt', [{ battlefield: ['Mountain', 'Plains'], hand: ['Deflecting Palm'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }]); s.to('next_turn'); s.will(/target/i, 'p0'); s.put('Lab Bolt', 1); s.act({ kind: 'pass', seat: 1 }); s.will(/source/i, 'Lab Bolt'); s.put('Deflecting Palm', 0); s.settle(); s.show(); },
});
}
