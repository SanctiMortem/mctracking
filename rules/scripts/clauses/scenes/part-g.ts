// @ts-nocheck — played as the judges wrote them
/** Scenes of the clause pass whose fault was in what a question, a note or the log says (docs/ENGINE_CLAUSE_PASS.md). Tested by `__tests__/unit/rules/clausePass.test.ts`. */
import { play, Stage } from '../../audit/stage';
import { LANDS, n } from './kit';

const all = LANDS, F = (k) => n(k, 'Forest'), P = (k) => n(k, 'Plains'), L = LANDS;
play({
  ginger() { const s = new Stage('Gingerbrute', [{ battlefield: ['Gingerbrute', ...L] }, { battlefield: ['Lab Bear'] }]); s.use('Gingerbrute', 1); s.settle(); },
  coats() { const s = new Stage('Coppercoats', [{ hand: ['Call the Coppercoats'], battlefield: P(5) }, { battlefield: ['Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Bear'] }]); s.will(/target/, ['p1', 'p2']); s.put('Call the Coppercoats'); s.settle(); },
  solidarity() { const s = new Stage('Solidarity of Heroes', [{ hand: ['Solidarity of Heroes'], battlefield: [...F(6), 'Lab Bear', 'Lab Elf'] }, {}]); s.will(/target/, 'Lab Bear'); s.put('Solidarity of Heroes'); s.settle(); },
  search() { const s = new Stage('Frantic Search', [{ battlefield: n(3, 'Island'), hand: ['Frantic Search', 'Lab Bear'], library: ['Lab Elf', 'Lab Rite'] }, {}]); s.will(/discard/, ['Lab Elf', 'Lab Rite']); s.will(/untap/, ['#1 Island']); s.put('Frantic Search'); s.settle(); },
  snort() { const s = new Stage('Snort', [{ battlefield: L, hand: ['Snort', 'Lab Bear'] }, { hand: ['Lab Bear', 'Lab Elf'] }, { hand: ['Lab Bear'] }]); s.will(/discard your hand/, false, 0); s.will(/discard your hand/, true, 1); s.will(/discard your hand/, false, 2); s.put('Snort'); s.settle(); },
  tempt() { const s = new Stage('Tempt with Vengeance', [{ hand: ['Tempt with Vengeance'], battlefield: n(3, 'Mountain') }, {}, {}]); s.will(/Tempt/, false, 1); s.put('Tempt with Vengeance', 0, { x: 2 }); s.settle(); },
  botany() { const s = new Stage('S.S. Botany Bay', [{ battlefield: ['S.S. Botany Bay'] }, { graveyard: ['Lab Elf', 'Lab Dragon'] }]); s.use('S.S. Botany Bay', 0); s.settle(); },
  tube() { const s = new Stage('Jefferies Tube', [{ battlefield: [...L, 'Jefferies Tube'], hand: ['Forest', 'Island'] }, {}]); s.abilities('Jefferies Tube'); s.use('Jefferies Tube', 2); s.settle(); },
  defiler() { const s = new Stage('Chaos Defiler', [{ battlefield: L, hand: ['Chaos Defiler'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }]); s.put('Chaos Defiler'); s.settle(); },
  mindcensor() { const s = new Stage('Aven Mindcensor', [{ battlefield: F(2), hand: ['Rampant Growth'], library: ['Lab Bear', 'Forest', 'Lab Elf', 'Island', 'Plains'] }, { battlefield: ['Aven Mindcensor'] }]); s.put('Rampant Growth'); s.settle(); },
  heirloom() { const s = new Stage('Herd Heirloom', [{ battlefield: ['Herd Heirloom', 'Lab Dragon'] }, {}]); s.use('Herd Heirloom', 1); s.settle(); },
  gobakhan() { const s = new Stage('Gobakhan', [{ hand: ['Invasion of Gobakhan // Lightshield Array'], battlefield: P(2) }, { hand: ['Lab Bear', 'Forest'], battlefield: F(4) }]); s.put('Invasion of Gobakhan // Lightshield Array'); s.settle(); },
  partition() { const s = new Stage('Soul Partition', [{ battlefield: L, hand: ['Soul Partition'] }, { battlefield: [...F(4), 'Lab Bear'] }]); s.will(/target/, 'Lab Bear'); s.put('Soul Partition'); s.settle(); },
  bulwark() { const s = new Stage('Walking Bulwark', [{ battlefield: ['Walking Bulwark', 'Plains', 'Plains'] }, {}]); s.use('Walking Bulwark', 1); s.settle(); },
  tide() { const s = new Stage("Tishana's Tidebinder", [{ battlefield: n(3, 'Island'), hand: ["Tishana's Tidebinder"] }, { battlefield: ['Timberwatch Elf', 'Lab Elf'] }]); s.to('next_turn'); s.to('main1'); s.use('Timberwatch Elf', 0, 1); s.act({ kind: 'pass', seat: 1 }, 'pass'); s.put("Tishana's Tidebinder"); s.settle(); },
  consume() { const s = new Stage('Rite of Consumption', [{ hand: ['Rite of Consumption'], battlefield: [...L, 'Lab Dragon'] }, {}, {}]); s.will(/target/, 'p1'); s.put('Rite of Consumption'); s.settle(); },
  cryo() { const s = new Stage('Seasoned Cryomancer', [{ hand: ['Seasoned Cryomancer', 'Lab Bear', 'Lab Rite'], battlefield: L }, { battlefield: ['Lab Bear', 'Lab Elf'] }]); s.will(/discard/, ['Lab Bear', 'Lab Rite']); s.put('Seasoned Cryomancer'); s.settle(); },
  aang() { const s = new Stage('Aang, Swift Savior', [{ hand: ["Aang, Swift Savior // Aang and La, Ocean's Fury"], battlefield: L }, { battlefield: ['Lab Dragon'] }]); s.will(/target/i, 'Lab Dragon'); s.put("Aang, Swift Savior // Aang and La, Ocean's Fury"); s.settle(); },
  midgar() { const s = new Stage('a land with an Adventure under Windbrisk Heights', [{ hand: ['Windbrisk Heights'], battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf', ...P(2)], library: ['Midgar, City of Mako // Reactor Raid', 'Lab Bear', 'Lab Bolt', 'Lab Relic'] }, {}]);
    s.will(/hideaway/, 'Midgar, City of Mako // Reactor Raid'); s.land('Windbrisk Heights'); s.settle(); s.setup({ type: 'tap', seat: 0, iids: [s.find('Windbrisk Heights')], tapped: false });
    s.attack(['Lab Bear', 'Lab Elf', 'Lab Dragon']); s.block(); s.to('main2'); s.use('Windbrisk Heights', 3); s.settle(); s.show(); },

  terra() {
  const s = new Stage('terrasymbiosis: different amounts', [{ hand: ['Tamiyo\'s Safekeeping'], battlefield: ['Terrasymbiosis', 'Syndicate Liquidators', 'Syndicate Liquidators', 'Hardened Scales', 'Lab Bear', 'Lab Elf'] , library: n(3, 'Lab Bolt')}, {}]);
  s.setup({ type: 'move', seat: 0, iids: [s.find('Forest', 0, 'library')], to: 'hand' } as never);
  s.will(/draw that many/i, false); s.land('Forest'); s.settle(); s.show();
},
});
