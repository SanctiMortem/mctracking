// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass found again by the recheck of its wording repairs (docs/ENGINE_CLAUSE_PASS.md). Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { play, Stage } from '../../audit/stage';
import { deals, LANDS, n } from './kit';

const L = LANDS;
const rip = { id: 'Lab Peace', name: 'Lab Peace', typeLine: 'Enchantment', oracleText: 'If a card would be put into a graveyard from anywhere, exile it instead.', imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '{1}', manaValue: 1 };
const attacker = { id: 'Lab Charger', name: 'Lab Charger', typeLine: 'Creature — Human', oracleText: 'Whenever Lab Charger attacks, target player loses 1 life.', imageNormal: null, imageSmall: null, faces: null, colors: ['red'], manaCost: '{R}', manaValue: 1, power: '2', toughness: '2' };
const ctr = (s, card, kind, delta) => s.setup({ type: 'counter', seat: 0, iid: s.find(card), kind, delta });
play({
  h_locke() { const s = new Stage('Locke with a Rest in Peace', [{ battlefield: [...L, 'Locke, Treasure Hunter', 'Lab Peace'], library: ['Lab Bear'] }, { library: ['Forest'] }], { extra: [rip] }); s.attack(['Locke, Treasure Hunter']); s.settle(); s.to('main2'); s.put(s.find('Lab Bear', 0, 'exile'), 0); s.settle(); s.show(); },
  h_torment() { const s = new Stage('Torment', [{ hand: ['Torment of Hailfire'], battlefield: n(3, 'Swamp') }, { hand: ['Lab Bear'] }]); s.put('Torment of Hailfire', 0, { x: 1 }); s.settle(); },
  h_gix() { const s = new Stage('Gix, another player\'s creature', [{ battlefield: ['Gix, Yawgmoth Praetor'] }, { battlefield: ['Lab Bear'] }, {}]); s.t = { ...s.t, activeSeat: 1 }; deals(s); s.attack([['Lab Bear', 2]]); s.block([]); s.to('main2'); s.settle(); },
  h_study() { const s = new Stage('Stinging Study, two commanders', [{ hand: ['Stinging Study'], command: ['Sun Titan', 'Suture Priest'], battlefield: n(5, 'Swamp') }, {}]); s.put('Stinging Study'); s.settle(); },
  h_conduit() { const s = new Stage('Conduit of Worlds', [{ hand: ['Lab Elf'], battlefield: ['Conduit of Worlds', ...n(5, 'Forest')], graveyard: ['Lab Bear', 'Lab Bolt'] }, {}]); s.will(/paying its costs\?/, true); s.will(/target/i, 'Lab Bear'); s.use('Conduit of Worlds', 1); s.settle(); },
  h_ilharg() { const s = new Stage('Ilharg', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Lab Dragon'] }, {}, {}]); s.attack(['Ilharg, the Raze-Boar'], 1); s.will(/onto the battlefield/, 'Lab Dragon'); s.settle(); s.show(); },
  h_ancient() { const s = new Stage('Forgotten Ancient', [{ battlefield: ['Forgotten Ancient', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Elf'] }]); ctr(s, 'Forgotten Ancient', '+1/+1', 4); s.will(/move any/, true); s.will(/onto/, 'Lab Bear'); s.will(/how many/, 1); s.will(/onto/, 'Lab Elf'); s.will(/how many/, 2); s.will(/onto/, []); s.to('next_turn'); s.to('next_turn'); s.show(); },
  h_wasp() { const s = new Stage('The Wondrous Wasp', [{ battlefield: n(4, 'Island'), hand: ['The Wondrous Wasp'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]); s.will(/target/, 'Lab Dragon'); s.put('The Wondrous Wasp'); s.settle(); },
  h_ascension() { const s = new Stage('Firebender Ascension', [{ battlefield: ['Firebender Ascension', 'Lab Charger'] }, {}], { extra: [attacker] }); ctr(s, 'Firebender Ascension', 'quest', 3); s.will(/copy/, true); s.will(/target/, 'p1', undefined, true); s.attack(['Lab Charger']); s.settle(); },
  h_warboss() { const s = new Stage('Legion Warboss', [{ battlefield: ['Legion Warboss', 'Lab Bear'] }, {}]); s.to('combat'); s.settle(); s.show(); s.attack([]); },
  h_shuttle() { const s = new Stage('Midnight Crusader Shuttle', [{ battlefield: ['Midnight Crusader Shuttle', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Lab Elf'] }]); s.use('Midnight Crusader Shuttle', 2); s.settle(); s.attack(['Midnight Crusader Shuttle']); s.settle(); },
  h_ceremonies() { const s = new Stage('Master of Ceremonies', [{ battlefield: ['Master of Ceremonies'] }, {}]); s.to('next_turn'); s.to('next_turn'); s.settle(); },
  h_chain() { const s = new Stage('Chain Lightning', [{ hand: ['Chain Lightning'], battlefield: n(1, 'Mountain') }, { battlefield: n(2, 'Mountain') }]); s.will(/target/, 'p1'); s.put('Chain Lightning'); s.settle(); },
  h_denial() { const s = new Stage('Arcane Denial', [{ battlefield: n(2, 'Island'), hand: ['Arcane Denial'] }, { battlefield: n(2, 'Forest'), hand: ['Lab Bear'] }]); s.to('next_turn'); s.to('main1'); s.put('Lab Bear', 1); s.pass(); s.put('Arcane Denial', 0); s.settle(); s.to('next_turn'); s.settle(); },
  h_widow() { const s = new Stage('Black Widow', [{ battlefield: ['Black Widow, Super Spy', ...n(6, 'Forest')] }, { library: ['Swamp', 'Lab Bear'] }]); s.will(/counter/, false); s.attack(['Black Widow, Super Spy']); s.block([]); s.to('main2'); s.settle(); },
  h_curdle() { const s = new Stage('Blood Curdle', [{ battlefield: [...n(4, 'Swamp'), 'Lab Bear', 'Lab Elf'], hand: ['Blood Curdle'] }, { battlefield: ['Lab Dragon'] }]); s.will(/target/, 'Lab Dragon'); s.put('Blood Curdle'); s.settle(); s.show(); },
  h_bane() { const s = new Stage('Bane', [{ battlefield: ['Bane, Lord of Darkness', 'Lab Bear', 'Viscera Seer'], hand: ['Lab Elf', 'Lab Bear', 'Lab Dragon'] }, {}]); s.will(/draws? 1 card/, false, 1); s.will(/sacrifice/, 'Lab Bear'); s.use('Viscera Seer', 0); s.settle(); },
  h_ultima() { const s = new Stage('Ultima', [{ battlefield: ['Ultima, Origin of Oblivion'] }, { battlefield: ['Forest'] }]); s.will(/target/, 'Forest'); s.attack(['Ultima, Origin of Oblivion']); s.settle(); s.show(); },
  h_irencrag() { const s = new Stage('The Irencrag', [{ battlefield: ['The Irencrag', ...L], hand: ['Malcolm, Alluring Scoundrel'] }, {}]); s.put('Malcolm, Alluring Scoundrel'); s.settle(); s.show(); },
});
