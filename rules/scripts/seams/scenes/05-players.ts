import { n, scenes } from '../kit';

const lifeAt = (s: any, seat: number, to: number) => s.setup({ type: 'life', seat, delta: to - 40 });
const poisonAt = (s: any, seat: number, to: number) => s.setup({ type: 'poison', seat, delta: to });
const idle = { battlefield: ['Forest'] };
// (To a step of this turn, or of the next turn of `seat`, stopping at every end step: what waits there resolves before the turn passes.)
const until = (s: any, step: string) => { s.all_(); s.hands(false); for (let i = 0; i < 40 && s.t.step !== step; i++) if (!s.act({ kind: 'advance', seat: s.t.activeSeat, until: step }, `goes to ${step}`)) break; return s.hands(); };
const later = (s: any, seat: number, step = 'main1') => { for (let i = 0; i < 6; i++) { if (s.t.step !== 'end') until(s, 'end'); s.all_(); until(s, 'upkeep'); if (s.t.activeSeat === seat) break; } if (step !== 'upkeep') until(s, step); return s; };
const NAMES = ['You', 'Opp', 'Cara', 'Dani'];

export default scenes([
  // ---- a player leaves the game ----
  {
    id: 'S-PL-01', seam: 'players leaving × exchange of control',
    setup: "Three players. Opp: Lab Bear. Cara: Volatile Stormdrake in hand, 3 life. You: Lab Zap in hand. It is Cara's turn.",
    steps: ["On Cara's turn Cara casts Volatile Stormdrake; its trigger targets Opp's Lab Bear", 'On resolution the two are exchanged and Cara pays the energy for the Bear (2 of the 4)', 'You cast Lab Zap on Cara, who has 3 life'],
    seats: [{ hand: ['Lab Zap'] }, { battlefield: ['Lab Bear'] }, { hand: ['Volatile Stormdrake'] }],
    play: (s) => {
      lifeAt(s, 2, 3); s.turnOf(2); s.choose(2, 'Lab Bear'); s.yes(2); s.casts('Volatile Stormdrake', 2); s.all_(); s.mark('exchanged');
      s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_();
    },
    facts: [
      { ask: 'Who controls Lab Bear after the exchange?', be: 'Cara', rule: '701.12b', at: 'exchanged', see: (s) => s.controller('Lab Bear') },
      { ask: 'Who controls Volatile Stormdrake after the exchange?', be: 'Opp', rule: '701.12b', at: 'exchanged', see: (s) => s.controller('Volatile Stormdrake') },
      { ask: 'Has Cara lost at the end?', be: true, rule: '704.5a', see: (s) => s.lost(2) },
      { ask: 'Who controls Lab Bear at the end?', be: 'Opp', rule: '800.4a', see: (s) => s.controller('Lab Bear') },
      { ask: 'How many Volatile Stormdrakes are on the battlefield at the end?', be: 0, rule: '800.4a', see: (s) => s.count('Volatile Stormdrake') },
    ],
  },
  {
    id: 'S-PL-02', seam: 'players leaving × two layers of control',
    setup: "Three players. Opp: Kokusho, the Evening Star in the graveyard, Disenchant in hand. Cara: Reanimate in hand, 9 life. You: Control Magic and Lab Zap in hand.",
    steps: ["On Cara's turn Cara casts Reanimate on Opp's Kokusho", 'On your next turn you cast Control Magic on Kokusho', 'You cast Lab Zap on Cara, who has 3 life left', 'Opp casts Disenchant on Control Magic'],
    seats: [{ hand: ['Control Magic', 'Lab Zap'] }, { graveyard: ['Kokusho, the Evening Star'], hand: ['Disenchant'] }, { hand: ['Reanimate'] }],
    play: (s) => {
      lifeAt(s, 2, 9); s.turnOf(2); s.casts('Reanimate', 2, { at: 'Kokusho, the Evening Star' }); s.all_();
      s.turnOf(0); s.casts('Control Magic', 0, { at: 'Kokusho, the Evening Star' }); s.all_();
      s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_(); s.mark('Cara gone');
      s.casts('Disenchant', 1, { at: 'Control Magic' }); s.all_();
    },
    facts: [
      { ask: 'Has Cara lost after Lab Zap?', be: true, rule: '704.5a', at: 'Cara gone', see: (s) => s.lost(2) },
      { ask: 'Who controls Kokusho right after that?', be: 'You', rule: '800.4a', at: 'Cara gone', see: (s) => s.controller('Kokusho, the Evening Star') },
      { ask: 'Where is Kokusho at the end?', be: 'Opp exile', rule: '800.4c', see: (s) => s.where('Kokusho, the Evening Star') },
      { ask: 'Your life at the end (starts at 40)', be: 40, rule: '800.4c', see: (s) => s.life(0) },
      { ask: "Opp's life at the end (starts at 40)", be: 40, rule: '800.4c', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-PL-03', seam: "players leaving × somebody else's commander",
    setup: "Three players. Opp's commander Fynn, the Fangbearer is on the battlefield. Cara: Reanimate in hand, 5 life. You: Lab Kill and Lab Zap in hand.",
    steps: ['You cast Lab Kill on Fynn; Opp leaves it in the graveyard', "On Cara's turn Cara casts Reanimate on Fynn", 'You cast Lab Zap on Cara, who has 3 life left', 'Whenever Opp may put Fynn in the command zone from then on, Opp does'],
    seats: [{ hand: ['Lab Kill', 'Lab Zap'] }, { command: ['Fynn, the Fangbearer'] }, { hand: ['Reanimate'] }],
    play: (s) => {
      s.bring('Fynn, the Fangbearer', 1); lifeAt(s, 2, 5);
      s.no(1); s.casts('Lab Kill', 0, { at: 'Fynn, the Fangbearer' }); s.all_(); s.mark('killed');
      s.turnOf(2); s.casts('Reanimate', 2, { at: 'Fynn, the Fangbearer' }); s.all_(); s.mark('reanimated');
      s.yes(1); s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_();
    },
    facts: [
      { ask: 'Where is Fynn after Lab Kill and the answer?', be: 'Opp graveyard', rule: '903.9a', at: 'killed', see: (s) => s.where('Fynn, the Fangbearer') },
      { ask: 'Who controls Fynn after Reanimate?', be: 'Cara', rule: '110.2a', at: 'reanimated', see: (s) => s.controller('Fynn, the Fangbearer') },
      { ask: "Cara's life after Reanimate (5 before)", be: 3, rule: '119.3', at: 'reanimated', see: (s) => s.life(2) },
      { ask: 'Where is Fynn at the end?', be: 'Opp command', rule: '800.4a, 903.9a', see: (s) => s.where('Fynn, the Fangbearer') },
    ],
  },
  {
    id: 'S-PL-04', seam: 'players leaving × exile until it leaves × enters triggers',
    setup: "Four players. You: Suture Priest, Lab Ox, Lab Zap in hand. Opp: Grasp of Fate in hand, 3 life. Cara: Lab Bear. Dani: Lab Relic. Others have 40 life.",
    steps: ["On Opp's turn Opp casts Grasp of Fate; its trigger targets your Lab Ox, Cara's Lab Bear and Dani's Lab Relic", 'After it has resolved you cast Lab Zap on Opp', 'You say yes to whatever Suture Priest offers'],
    seats: [{ battlefield: ['Suture Priest', 'Lab Ox'], hand: ['Lab Zap'] }, { hand: ['Grasp of Fate'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Relic'] }],
    play: (s) => {
      lifeAt(s, 1, 3); s.turnOf(1);
      s.choose(1, 'Lab Ox', 'Lab Bear', 'Lab Relic'); s.choose(1, 'Lab Ox'); s.choose(1, 'Lab Bear'); s.choose(1, 'Lab Relic');
      s.casts('Grasp of Fate', 1); s.all_(); s.mark('exiled');
      s.yes(0); s.yes(0); s.casts('Lab Zap', 0, { at: 'Opp' }); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Ox once Grasp of Fate has done its work?', be: 'You exile', rule: '610.3', at: 'exiled', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Ox at the end?', be: 'You battlefield', rule: '610.3, 800.4a', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Relic at the end?', be: 'Dani battlefield', rule: '610.3c', see: (s) => s.where('Lab Relic') },
      { ask: 'Your life at the end (starts at 40)', be: 41, rule: '603.6a', see: (s) => s.life(0) },
      { ask: "Cara's life at the end (starts at 40)", be: 39, rule: '603.6a', see: (s) => s.life(2) },
      { ask: "Dani's life at the end (starts at 40)", be: 40, rule: '603.6a', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-PL-05', seam: 'players leaving × the stack',
    setup: "Three players. You: Lab Ox, Lab Zap in hand, 40 life. Opp: Banishing Light in hand, 3 life. Cara: Lab Bolt in hand.",
    steps: ["On Opp's turn Opp casts Banishing Light and it resolves; its trigger, targeting your Lab Ox, is on the stack", 'In response Cara casts Lab Bolt on you', 'In response you cast Lab Zap on Opp', 'Lab Zap resolves, then whatever is left'],
    seats: [{ battlefield: ['Lab Ox'], hand: ['Lab Zap'] }, { hand: ['Banishing Light'] }, { hand: ['Lab Bolt'] }],
    play: (s) => {
      lifeAt(s, 1, 3); s.turnOf(1); s.choose(1, 'Lab Ox'); s.casts('Banishing Light', 1); s.resolve(); s.mark('trigger waiting');
      s.casts('Lab Bolt', 2, { at: 'You' }); s.casts('Lab Zap', 0, { at: 'Opp' }); s.resolve(); s.mark('Zap resolved'); s.all_();
    },
    facts: [
      { ask: 'What is on the stack once Banishing Light has entered (bottom first)?', be: ['Banishing Light'], rule: '603.3', at: 'trigger waiting', see: (s) => s.stack() },
      { ask: 'What is on the stack right after Lab Zap resolved (bottom first)?', be: ['Lab Bolt'], rule: '800.4a', at: 'Zap resolved', see: (s) => s.stack() },
      { ask: 'Where is Lab Ox at the end?', be: 'You battlefield', rule: '800.4a', see: (s) => s.where('Lab Ox') },
      { ask: 'Your life at the end (starts at 40)', be: 39, rule: '608.1', see: (s) => s.life(0) },
      { ask: 'How many Banishing Lights are on the battlefield at the end?', be: 0, rule: '800.4a', see: (s) => s.count('Banishing Light') },
    ],
  },
  {
    id: 'S-PL-06', seam: 'players leaving × who owns a token',
    setup: "Three players. Cara: Slaughter Specialist in hand, 3 life. You: Control Magic and Lab Zap in hand.",
    steps: ["On Cara's turn Cara casts Slaughter Specialist; its trigger resolves", 'On your next turn you cast Control Magic on Slaughter Specialist', 'You cast Lab Zap on Cara'],
    seats: [{ hand: ['Control Magic', 'Lab Zap'] }, idle, { hand: ['Slaughter Specialist'] }],
    play: (s) => {
      lifeAt(s, 2, 3); s.turnOf(2); s.casts('Slaughter Specialist', 2); s.all_();
      s.turnOf(0); s.casts('Control Magic', 0, { at: 'Slaughter Specialist' }); s.all_(); s.mark('stolen');
      s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_();
    },
    facts: [
      { ask: 'Who controls Slaughter Specialist after Control Magic?', be: 'You', rule: '613.1b', at: 'stolen', see: (s) => s.controller('Slaughter Specialist') },
      { ask: 'How many Slaughter Specialists are on the battlefield at the end?', be: 0, rule: '800.4a', see: (s) => s.count('Slaughter Specialist') },
      { ask: 'How many Human tokens do you control at the end?', be: 1, rule: '111.2, 800.4a', see: (s) => s.count('Human', 0) },
      { ask: 'How many Human tokens does Opp control at the end?', be: 1, rule: '111.2, 800.4a', see: (s) => s.count('Human', 1) },
      { ask: 'Where is Control Magic at the end?', be: 'You graveyard', rule: '704.5m, 800.4a', see: (s) => s.where('Control Magic') },
    ],
  },
  {
    id: 'S-PL-07', seam: 'players leaving × combat after blocks',
    setup: "Three players. You: Lab Ox (3/3), Lab Bear (2/2), Lab Zap in hand. Cara: Lab Dragon (5/5), 3 life. Opp has 40 life and no creatures.",
    steps: ['You attack Cara with Lab Ox and Opp with Lab Bear', 'Cara blocks Lab Ox with Lab Dragon; Opp blocks nothing', 'After blocks you cast Lab Zap on Cara', 'Combat goes on to its end'],
    seats: [{ battlefield: ['Lab Ox', 'Lab Bear'], hand: ['Lab Zap'] }, idle, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      lifeAt(s, 2, 3); s.attacks([['Lab Ox', 2], ['Lab Bear', 1]]); s.blocks([['Lab Dragon', 'Lab Ox']]);
      s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_(); s.mark('Cara gone'); s.damage();
    },
    facts: [
      { ask: 'How many Lab Dragons are on the battlefield right after Lab Zap resolved?', be: 0, rule: '800.4a', at: 'Cara gone', see: (s) => s.count('Lab Dragon') },
      { ask: 'Where is Lab Ox after combat?', be: 'You battlefield', rule: '510.1c, 800.4a', see: (s) => s.where('Lab Ox') },
      { ask: "Opp's life after combat (starts at 40)", be: 38, rule: '510.1b', see: (s) => s.life(1) },
      { ask: 'Is Lab Ox tapped after combat?', be: true, rule: '508.1f', see: (s) => s.tapped('Lab Ox') },
      { ask: 'Whose turn and which step is it after combat?', be: 'You main2', rule: '505.1', see: (s) => s.when() },
    ],
  },
  {
    id: 'S-PL-08', seam: 'players leaving × the rest of their own turn',
    setup: "Four players. You: Wound Reflection, Lab Bolt and Lab Zap in hand. Opp has 3 life; Cara and Dani 40. It is Opp's turn.",
    steps: ["In Opp's first main phase you cast Lab Bolt on Cara", 'Then you cast Lab Zap on Opp', 'The turn goes on to its end step and everything there resolves', 'Then the next turn begins'],
    seats: [{ battlefield: ['Wound Reflection'], hand: ['Lab Bolt', 'Lab Zap'] }, idle, idle, idle],
    play: (s) => {
      lifeAt(s, 1, 3); later(s, 1); s.casts('Lab Bolt', 0, { at: 'Cara' }); s.all_(); s.casts('Lab Zap', 0, { at: 'Opp' }); s.all_(); s.mark('Opp gone');
      until(s, 'end'); s.all_(); s.mark('end step done'); until(s, 'upkeep');
    },
    facts: [
      { ask: "Cara's life before the end step (starts at 40)", be: 39, rule: '120.3a', at: 'Opp gone', see: (s) => s.life(2) },
      { ask: "Cara's life after the end step of that turn", be: 38, rule: '800.4j', at: 'end step done', see: (s) => s.life(2) },
      { ask: "Dani's life after the end step of that turn (starts at 40)", be: 40, rule: '119.3', at: 'end step done', see: (s) => s.life(3) },
      { ask: 'Whose turn comes next?', be: 'Cara', rule: '800.4j', see: (s) => s.when().split(' ')[0] },
    ],
  },
  {
    id: 'S-PL-09', seam: 'players leaving × "until your next turn"',
    setup: "Three players. You: Lab Dragon (5/5), Lab Zap in hand. Opp: Liliana, the Last Hope with 3 loyalty, 3 life.",
    steps: ["On Opp's turn Opp uses Liliana's first ability on your Lab Dragon", 'You cast Lab Zap on Opp', "The game goes on: Cara's turn, your turn, then Cara's turn again"],
    seats: [{ battlefield: ['Lab Dragon'], hand: ['Lab Zap'] }, { battlefield: ['Liliana, the Last Hope'] }, idle],
    play: (s) => {
      s.counters('Liliana, the Last Hope', 'loyalty', 3, 1); lifeAt(s, 1, 3); s.turnOf(1);
      s.activate('Liliana, the Last Hope', 0, 1, { at: 'Lab Dragon' }); s.all_();
      s.casts('Lab Zap', 0, { at: 'Opp' }); s.all_(); s.mark('Opp gone');
      s.turnOf(2); s.mark("Cara's turn"); s.turnOf(0); s.mark('your turn'); s.turnOf(2);
    },
    facts: [
      { ask: "Lab Dragon's power and toughness right after Opp is gone", be: '3/4', rule: '800.4m', at: 'Opp gone', see: (s) => s.pt('Lab Dragon') },
      { ask: "Lab Dragon's power and toughness on Cara's turn after that", be: '3/4', rule: '800.4m', at: "Cara's turn", see: (s) => s.pt('Lab Dragon') },
      { ask: "Lab Dragon's power and toughness in your own main phase after that", be: '3/4', rule: '800.4m', at: 'your turn', see: (s) => s.pt('Lab Dragon') },
      { ask: "Lab Dragon's power and toughness on Cara's second turn", be: '5/5', rule: '800.4m', see: (s) => s.pt('Lab Dragon') },
    ],
  },
  {
    id: 'S-PL-10', seam: 'players leaving × delayed triggers and "until" side by side',
    setup: "Three players. You: Lab Ox, Lab Zap in hand. Opp: Banishing Light and Flickerwisp in hand, 3 life. Cara: Lab Bear.",
    steps: ["On Opp's turn Opp casts Banishing Light, exiling Cara's Lab Bear", 'Then Opp casts Flickerwisp, whose trigger exiles your Lab Ox', 'You cast Lab Zap on Opp', "The turn goes through its end step, then Cara's turn begins"],
    seats: [{ battlefield: ['Lab Ox'], hand: ['Lab Zap'] }, { hand: ['Banishing Light', 'Flickerwisp'] }, { battlefield: ['Lab Bear'] }],
    play: (s) => {
      lifeAt(s, 1, 3); s.turnOf(1); s.choose(1, 'Lab Bear'); s.casts('Banishing Light', 1); s.all_();
      s.choose(1, 'Lab Ox'); s.casts('Flickerwisp', 1); s.all_(); s.mark('both exiled');
      s.casts('Lab Zap', 0, { at: 'Opp' }); s.all_(); s.mark('Opp gone'); until(s, 'end'); s.all_(); later(s, 2);
    },
    facts: [
      { ask: 'Where is Lab Bear before Lab Zap?', be: 'Cara exile', rule: '610.3', at: 'both exiled', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Lab Bear right after Opp is gone?', be: 'Cara battlefield', rule: '610.3', at: 'Opp gone', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Lab Ox right after Opp is gone?', be: 'You exile', rule: '603.7a', at: 'Opp gone', see: (s) => s.where('Lab Ox') },
      { ask: "Where is Lab Ox on Cara's turn?", be: 'You exile', rule: '800.4d', see: (s) => s.where('Lab Ox') },
    ],
  },
  {
    id: 'S-PL-11', seam: "players leaving × can't lose × an extra turn",
    setup: 'Three players. You: Darksteel Angel, Final Fortune in hand. Opp: Lab Exile in hand.',
    steps: ['You cast Final Fortune in your main phase', 'You take the turn after this one; at its end step the trigger resolves', "On the turn that follows, Opp casts Lab Exile on Darksteel Angel"],
    seats: [{ battlefield: ['Darksteel Angel'], hand: ['Final Fortune'] }, { hand: ['Lab Exile'] }, idle],
    play: (s) => {
      s.casts('Final Fortune', 0); s.all_(); s.turnOf(0, 'end'); s.all_(); s.mark('trigger resolved');
      s.turnOf(1); s.mark('turn after'); s.casts('Lab Exile', 1, { at: 'Darksteel Angel' }); s.all_();
    },
    facts: [
      { ask: 'Have you lost once the end step trigger of the extra turn has resolved?', be: false, rule: '101.2', at: 'trigger resolved', see: (s) => s.lost(0) },
      { ask: 'Whose turn comes after the extra turn?', be: 'Opp', rule: '500.7', at: 'turn after', see: (s) => s.when().split(' ')[0] },
      { ask: 'Where is Darksteel Angel at the end?', be: 'You exile', rule: '701.13a', see: (s) => s.where('Darksteel Angel') },
      { ask: 'Have you lost at the end?', be: false, rule: '104.3e', see: (s) => s.lost(0) },
    ],
  },
  {
    id: 'S-PL-12', seam: "players leaving × can't lose taken away",
    setup: 'Three players. Cara: Darksteel Angel, 3 life. You: Lab Zap and Control Magic in hand.',
    steps: ['You cast Lab Zap on Cara', 'Then you cast Control Magic on Darksteel Angel'],
    seats: [{ hand: ['Lab Zap', 'Control Magic'] }, idle, { battlefield: ['Darksteel Angel'] }],
    play: (s) => {
      lifeAt(s, 2, 3); s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_(); s.mark('after Zap');
      s.casts('Control Magic', 0, { at: 'Darksteel Angel' }); s.all_();
    },
    facts: [
      { ask: "Cara's life after Lab Zap", be: 0, rule: '120.3a', at: 'after Zap', see: (s) => s.life(2) },
      { ask: 'Has Cara lost after Lab Zap?', be: false, rule: '101.2', at: 'after Zap', see: (s) => s.lost(2) },
      { ask: 'Has Cara lost after Control Magic?', be: true, rule: '704.5a', see: (s) => s.lost(2) },
      { ask: 'How many Darksteel Angels are on the battlefield at the end?', be: 0, rule: '800.4a', see: (s) => s.count('Darksteel Angel') },
      { ask: 'Where is Control Magic at the end?', be: 'You graveyard', rule: '704.5m', see: (s) => s.where('Control Magic') },
    ],
  },
  {
    id: 'S-PL-13', seam: 'players leaving × several at once × life gain too late',
    setup: 'Three players. You: Exquisite Blood, Flame Rift in hand, 4 life. Opp: Darksteel Angel, 3 life. Cara: 4 life.',
    steps: ['You cast Flame Rift (4 damage to each player)'],
    seats: [{ battlefield: ['Exquisite Blood'], hand: ['Flame Rift'] }, { battlefield: ['Darksteel Angel'] }, idle],
    play: (s) => { lifeAt(s, 0, 4); lifeAt(s, 1, 3); lifeAt(s, 2, 4); s.casts('Flame Rift', 0); s.all_(); },
    facts: [
      { ask: 'Have you lost?', be: true, rule: '704.3, 704.5a', see: (s) => s.lost(0) },
      { ask: 'Has Cara lost?', be: true, rule: '704.5a', see: (s) => s.lost(2) },
      { ask: 'Has Opp lost?', be: false, rule: '101.2, 104.2a', see: (s) => s.lost(1) },
      { ask: "Opp's life at the end", be: -1, rule: '120.3a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-PL-14', seam: 'players leaving × poison × "whenever a player loses the game"',
    setup: 'Four players. You: Blood Tyrant (5/5), Infectious Bite in hand. Opp: Lab Ox (3/3), no poison. Cara and Dani: 9 poison counters each.',
    steps: ["You cast Infectious Bite with Blood Tyrant and Opp's Lab Ox as targets", 'Everything resolves'],
    seats: [{ battlefield: ['Blood Tyrant'], hand: ['Infectious Bite'] }, { battlefield: ['Lab Ox'] }, idle, idle],
    play: (s) => { poisonAt(s, 2, 9); poisonAt(s, 3, 9); s.casts('Infectious Bite', 0, { at: ['Blood Tyrant', 'Lab Ox'] }); s.all_(); },
    facts: [
      { ask: 'Has Cara lost?', be: true, rule: '704.5c', see: (s) => s.lost(2) },
      { ask: 'Has Dani lost?', be: true, rule: '704.5c', see: (s) => s.lost(3) },
      { ask: 'Has Opp lost?', be: false, rule: '704.5c', see: (s) => s.lost(1) },
      { ask: 'Where is Lab Ox?', be: 'Opp graveyard', rule: '704.5g', see: (s) => s.where('Lab Ox') },
      { ask: "Blood Tyrant's power and toughness", be: '15/15', rule: '603.2c', see: (s) => s.pt('Blood Tyrant') },
    ],
  },
  {
    id: 'S-PL-15', seam: 'players leaving × creatures that leave without dying',
    setup: "Three players. You: Sengir, the Dark Baron (4/4), Lab Bolt and Lab Zap in hand, 40 life. Cara: Lab Bear, Lab Ox, 4 life since before this turn. It is Opp's turn.",
    steps: ["On Opp's turn you cast Lab Bolt on Cara", 'Then you cast Lab Zap on Cara'],
    seats: [{ battlefield: ['Sengir, the Dark Baron'], hand: ['Lab Bolt', 'Lab Zap'] }, idle, { battlefield: ['Lab Bear', 'Lab Ox'] }],
    play: (s) => { lifeAt(s, 2, 4); s.turnOf(1); s.casts('Lab Bolt', 0, { at: 'Cara' }); s.all_(); s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_(); },
    facts: [
      { ask: 'Has Cara lost?', be: true, rule: '704.5a', see: (s) => s.lost(2) },
      { ask: 'Your life at the end (starts at 40)', be: 44, rule: '800.4i', see: (s) => s.life(0) },
      { ask: 'How many +1/+1 counters are on Sengir?', be: 0, rule: '700.4, 800.4a', see: (s) => s.counter('Sengir, the Dark Baron') },
      { ask: 'How many of Lab Bear and Lab Ox are on the battlefield?', be: 0, rule: '800.4a', see: (s) => s.count('Lab Bear') + s.count('Lab Ox') },
    ],
  },
  {
    id: 'S-PL-16', seam: 'players leaving × commander damage by a stolen commander',
    setup: "Four players. Opp's commander Arcades, the Strategist (3/5, flying) is on the battlefield with eighteen +1/+1 counters. You: Act of Treason in hand. Everybody has 40 life; Cara has no creatures.",
    steps: ['You cast Act of Treason on Arcades', 'You attack Cara with Arcades; no blocks', "The turn ends and Opp's turn begins"],
    seats: [{ hand: ['Act of Treason'] }, { command: ['Arcades, the Strategist'] }, idle, idle],
    play: (s) => {
      s.bring('Arcades, the Strategist', 1); s.counters('Arcades, the Strategist', '+1/+1', 18, 1);
      s.casts('Act of Treason', 0, { at: 'Arcades, the Strategist' }); s.all_();
      s.attacks([[s.one('Arcades, the Strategist'), 2]]); s.blocks(); s.mark('attacking'); s.damage(); s.mark('after combat'); s.turnOf(1);
    },
    facts: [
      { ask: "Arcades' power and toughness while attacking", be: '21/23', rule: '613.4c', at: 'attacking', see: (s) => s.pt('Arcades, the Strategist') },
      { ask: "Cara's life after combat (starts at 40)", be: 19, rule: '120.3a', at: 'after combat', see: (s) => s.life(2) },
      { ask: 'Has Cara lost after combat?', be: true, rule: '704.6c', at: 'after combat', see: (s) => s.lost(2) },
      { ask: 'Who controls Arcades on the next turn?', be: 'Opp', rule: '514.2', see: (s) => s.controller('Arcades, the Strategist') },
    ],
  },
  {
    id: 'S-PL-17', seam: 'players leaving × the monarch',
    setup: "Four players, all with empty hands except as said. You: Lab Zap in hand. Opp: Queen Marchesa in hand, 3 life. Nobody is the monarch at the start.",
    steps: ["On Opp's turn Opp casts Queen Marchesa; its trigger resolves", 'You cast Lab Zap on Opp', "Cara's turn is played through to its end step without casting anything, and everything there resolves", "Dani's turn the same"],
    seats: [{ hand: ['Lab Zap'] }, { hand: ['Queen Marchesa'] }, idle, idle],
    play: (s) => {
      lifeAt(s, 1, 3); later(s, 1); s.casts('Queen Marchesa', 1); s.all_(); s.casts('Lab Zap', 0, { at: 'Opp' }); s.all_();
      later(s, 2, 'end'); s.all_(); s.mark("Cara's end step"); later(s, 3, 'end'); s.all_();
    },
    facts: [
      { ask: 'Has Opp lost?', be: true, rule: '704.5a', see: (s) => s.lost(1) },
      { ask: 'How many Queen Marchesas are on the battlefield at the end?', be: 0, rule: '800.4a', see: (s) => s.count('Queen Marchesa') },
      { ask: "How many cards are in Cara's hand after the end step of Cara's turn (0 before that turn)?", be: 2, rule: '726.4, 726.2', at: "Cara's end step", see: (s) => s.handSize(2) },
      { ask: "How many cards are in Dani's hand after the end step of Dani's turn (0 before that turn)?", be: 1, rule: '726.2', see: (s) => s.handSize(3) },
    ],
  },
  {
    id: 'S-PL-18', seam: 'players leaving × a payment left to them',
    setup: 'Three players. You: Smothering Tithe, Sign in Blood in hand. Cara: 4 untapped Forests, 2 life.',
    steps: ['You cast Sign in Blood targeting Cara', 'Everything resolves'],
    seats: [{ battlefield: ['Smothering Tithe'], hand: ['Sign in Blood'] }, idle, { battlefield: n(4, 'Forest') }],
    play: (s) => { lifeAt(s, 2, 2); s.casts('Sign in Blood', 0, { at: 'Cara' }); s.all_(); },
    facts: [
      { ask: 'Has Cara lost?', be: true, rule: '704.5a', see: (s) => s.lost(2) },
      { ask: 'How many Treasures do you control at the end?', be: 2, rule: '800.4f', see: (s) => s.count('Treasure', 0) },
      { ask: 'How many times was Cara asked to pay?', be: 0, rule: '704.3, 800.4f', see: (s) => s.askedOf(2, { kind: ['may', 'pay'] }).length },
      { ask: 'How many Forests does Cara have on the battlefield at the end?', be: 0, rule: '800.4a', see: (s) => s.count('Forest', 2) },
    ],
  },
  {
    id: 'S-PL-19', seam: 'players leaving × an Aura on that player',
    setup: "Three players. You: Curse of Vengeance and Lab Zap in hand, 40 life. Cara: Lab Bolt and Lab Exile in hand, 3 life. Opp: Lab Ox.",
    steps: ['You cast Curse of Vengeance enchanting Cara', 'Cara casts Lab Bolt on you; everything resolves', "Cara casts Lab Exile on Opp's Lab Ox; everything resolves", 'You cast Lab Zap on Cara'],
    seats: [{ hand: ['Curse of Vengeance', 'Lab Zap'] }, { battlefield: ['Lab Ox'] }, { hand: ['Lab Bolt', 'Lab Exile'] }],
    play: (s) => {
      lifeAt(s, 2, 3); s.casts('Curse of Vengeance', 0, { at: 'Cara' }); s.all_();
      s.casts('Lab Bolt', 2, { at: 'You' }); s.all_(); s.casts('Lab Exile', 2, { at: 'Lab Ox' }); s.all_(); s.mark('cursed');
      s.casts('Lab Zap', 0, { at: 'Cara' }); s.all_();
    },
    facts: [
      { ask: 'How many spite counters are on the Curse before Lab Zap?', be: 2, rule: '603.2', at: 'cursed', see: (s) => s.counter('Curse of Vengeance', 'spite') },
      { ask: 'Your life at the end (starts at 40)', be: 41, rule: '603.10f, 608.2h', see: (s) => s.life(0) },
      { ask: 'How many cards are in your hand at the end?', be: 2, rule: '603.10f, 608.2h', see: (s) => s.handSize(0) },
      { ask: 'Where is Curse of Vengeance at the end?', be: 'You graveyard', rule: '303.4c, 704.5m', see: (s) => s.where('Curse of Vengeance') },
    ],
  },
  // ---- several players act or are affected at once ----
  {
    id: 'S-PL-20', seam: 'several players × sacrifices at once × dies triggers',
    setup: 'Three players at 40 life. You: Zulaport Cutthroat, Innocent Blood in hand. Opp: Blood Artist. Cara: Lab Bear. Nobody has another creature.',
    steps: ['You cast Innocent Blood', 'Opp targets you with every Blood Artist trigger', 'Everything resolves'],
    seats: [{ battlefield: ['Zulaport Cutthroat'], hand: ['Innocent Blood'] }, { battlefield: ['Blood Artist'] }, { battlefield: ['Lab Bear'] }],
    play: (s) => { s.casts('Innocent Blood', 0); s.choose(1, 'You'); s.choose(1, 'You'); s.choose(1, 'You'); s.resolve(); s.mark('triggers'); s.all_(); },
    facts: [
      { ask: 'What is on the stack right after Innocent Blood resolved (sources, bottom first)?', be: ['Zulaport Cutthroat', 'Blood Artist', 'Blood Artist', 'Blood Artist'], rule: '603.3b, 603.10a', at: 'triggers', see: (s) => s.stack() },
      { ask: 'Your life at the end', be: 38, rule: '603.10a', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 42, rule: '603.10a', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 39, rule: '603.10a', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-PL-21', seam: "several players × triggers of four players on another's turn × one of them loses",
    setup: "Four players. You: Revel in Riches, Lab Kill in hand, 40 life. Opp: Poison-Tip Archer, 40 life. Cara: The Meathook Massacre, Lab Bear, 1 life. Dani: Blood Artist, 40 life. It is Cara's turn.",
    steps: ["On Cara's turn you cast Lab Kill on Cara's Lab Bear", "Dani targets you with Blood Artist's trigger", 'Everything resolves'],
    seats: [{ battlefield: ['Revel in Riches'], hand: ['Lab Kill'] }, { battlefield: ['Poison-Tip Archer'] }, { battlefield: ['The Meathook Massacre', 'Lab Bear'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => { lifeAt(s, 2, 1); s.turnOf(2); s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.choose(3, 'You'); s.resolve(); s.mark('triggers'); s.all_(); },
    facts: [
      { ask: 'What is on the stack right after Lab Kill resolved (sources, bottom first)?', be: ['The Meathook Massacre', 'Blood Artist', 'Revel in Riches', 'Poison-Tip Archer'], rule: '603.3b', at: 'triggers', see: (s) => s.stack() },
      { ask: 'Has Cara lost?', be: true, rule: '704.5a', see: (s) => s.lost(2) },
      { ask: 'Your life at the end', be: 38, rule: '800.4a', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 40, rule: '800.4a', see: (s) => s.life(1) },
      { ask: "Dani's life at the end", be: 40, rule: '800.4a', see: (s) => s.life(3) },
      { ask: 'How many Treasures do you control?', be: 1, rule: '603.2', see: (s) => s.count('Treasure', 0) },
    ],
  },
  {
    id: 'S-PL-22', seam: 'several players × mass exchange of graveyard and battlefield × triggers',
    setup: 'Three players at 40 life. You: Impact Tremors, Lab Bear and Lab Elf in the graveyard, Living Death in hand. Opp: Kokusho, the Evening Star on the battlefield, Lab Dragon in the graveyard. Cara: Lab Ox on the battlefield, empty graveyard.',
    steps: ['You cast Living Death', 'Everything resolves'],
    seats: [{ battlefield: ['Impact Tremors'], graveyard: ['Lab Bear', 'Lab Elf'], hand: ['Living Death'] }, { battlefield: ['Kokusho, the Evening Star'], graveyard: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.casts('Living Death', 0); s.all_(); },
    facts: [
      { ask: 'Where is Lab Dragon?', be: 'Opp battlefield', rule: '608.2e', see: (s) => s.where('Lab Dragon') },
      { ask: 'Where is Kokusho?', be: 'Opp graveyard', rule: '608.2e', see: (s) => s.where('Kokusho, the Evening Star') },
      { ask: 'Your life at the end', be: 35, rule: '603.6c', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 48, rule: '603.6a, 603.6c', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 33, rule: '603.6a, 603.6c', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-PL-23', seam: 'several players × an edict with indestructible, with nothing, and with a hand',
    setup: 'Four players. You: Plaguecrafter in hand, nothing else. Opp: Darksteel Angel (the only creature), 1 card in hand. Cara: no creature or planeswalker, 1 card in hand. Dani: Lab Bear, 1 card in hand.',
    steps: ['You cast Plaguecrafter', 'Its trigger resolves; everybody does what is asked'],
    seats: [{ hand: ['Plaguecrafter'] }, { battlefield: ['Darksteel Angel'], hand: ['Lab No'] }, { battlefield: ['Forest'], hand: ['Lab Rite'] }, { battlefield: ['Lab Bear'], hand: ['Lab Bolt'] }],
    play: (s) => { s.casts('Plaguecrafter', 0); s.all_(); },
    facts: [
      { ask: 'Where is Plaguecrafter?', be: 'You graveyard', rule: '701.21a', see: (s) => s.where('Plaguecrafter') },
      { ask: 'Where is Darksteel Angel?', be: 'Opp graveyard', rule: '701.21a', see: (s) => s.where('Darksteel Angel') },
      { ask: 'Where is Lab Rite?', be: 'Cara graveyard', rule: '701.9a', see: (s) => s.where('Lab Rite') },
      { ask: 'Where is Lab Bear?', be: 'Dani graveyard', rule: '701.21a', see: (s) => s.where('Lab Bear') },
      { ask: 'How many cards do Opp and Dani have in hand together?', be: 2, rule: '608.2c', see: (s) => s.handSize(1) + s.handSize(3) },
    ],
  },
  {
    id: 'S-PL-24', seam: 'several players × a wheel × triggers on draws',
    setup: 'Three players at 40 life. You: Windfall and Lab Bear in hand. Opp: Faerie Mastermind, 3 cards in hand. Cara: Underworld Dreams, empty hand.',
    steps: ['You cast Windfall', 'Everything resolves'],
    seats: [{ hand: ['Windfall', 'Lab Bear'] }, { battlefield: ['Faerie Mastermind'], hand: ['Lab Ox', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Underworld Dreams'] }],
    play: (s) => { s.casts('Windfall', 0); s.all_(); },
    facts: [
      { ask: 'How many cards are in your hand at the end?', be: 3, rule: '121.2c', see: (s) => s.handSize(0) },
      { ask: "How many cards are in Opp's hand at the end?", be: 5, rule: '603.2c', see: (s) => s.handSize(1) },
      { ask: "How many cards are in Cara's hand at the end?", be: 3, rule: '121.2c', see: (s) => s.handSize(2) },
      { ask: 'Your life at the end', be: 37, rule: '603.2c', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 35, rule: '603.2c', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-PL-25', seam: 'several players × a group draw × draws taken over',
    setup: 'Three players with no other cards in hand. You: Smothering Tithe, Prosperity in hand. Opp: Notion Thief. Cara: nothing of note.',
    steps: ['You cast Prosperity with X = 2', 'Opp declines every payment', 'Everything resolves'],
    seats: [{ battlefield: ['Smothering Tithe'], hand: ['Prosperity'] }, { battlefield: ['Notion Thief'] }, idle],
    play: (s) => { for (let i = 0; i < 6; i++) s.no(1); s.casts('Prosperity', 0, { x: 2 }); s.all_(); },
    facts: [
      { ask: 'How many cards are in your hand at the end?', be: 0, rule: '614.6', see: (s) => s.handSize(0) },
      { ask: "How many cards are in Opp's hand at the end?", be: 6, rule: '614.6, 121.6', see: (s) => s.handSize(1) },
      { ask: "How many cards are in Cara's hand at the end?", be: 0, rule: '614.6', see: (s) => s.handSize(2) },
      { ask: 'How many Treasures do you control?', be: 6, rule: '603.2c', see: (s) => s.count('Treasure', 0) },
      { ask: 'How many times was Cara asked to pay?', be: 0, rule: '614.6', see: (s) => s.askedOf(2, { kind: ['may', 'pay'] }).length },
    ],
  },
  {
    id: 'S-PL-26', seam: 'several players × a tempting offer × enters triggers',
    setup: 'Four players at 40 life. You: Suture Priest, Tempt with Vengeance in hand.',
    steps: ['You cast Tempt with Vengeance with X = 2', 'Opp accepts the offer, Cara declines, Dani accepts', 'You say yes to everything Suture Priest offers'],
    seats: [{ battlefield: ['Suture Priest'], hand: ['Tempt with Vengeance'] }, idle, idle, idle],
    play: (s) => { s.yes(1); s.no(2); s.yes(3); for (let i = 0; i < 10; i++) s.yes(0); s.casts('Tempt with Vengeance', 0, { x: 2 }); s.all_(); },
    facts: [
      { ask: 'How many Elementals do you control?', be: 6, rule: '608.2c', see: (s) => s.count('Elemental', 0) },
      { ask: 'How many Elementals do Opp, Cara and Dani control?', be: [2, 0, 2], rule: '608.2e', see: (s) => [1, 2, 3].map((x) => s.count('Elemental', x)) },
      { ask: 'Your life at the end', be: 46, rule: '603.2c', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 38, rule: '603.2c', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 40, rule: '603.2c', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-PL-27', seam: 'several players × "unless you pay" to two of them',
    setup: 'Three players at 40 life, Opp and Cara with empty hands. You: 3 untapped Forests, Lab Bolt in hand. Opp: Rhystic Study. Cara: Esper Sentinel (1/1) with Lab Blade (+1/+1) attached.',
    steps: ['You cast Lab Bolt on Opp (your first spell this turn)', "You pay for Esper Sentinel's trigger", "You don't pay for Rhystic Study's trigger, and Opp says yes to the draw", 'Everything resolves'],
    seats: [{ battlefield: n(3, 'Forest'), hand: ['Lab Bolt'] }, { battlefield: ['Rhystic Study'] }, { battlefield: ['Esper Sentinel', 'Lab Blade'] }],
    play: (s) => { s.attached('Lab Blade', 'Esper Sentinel', 2); s.yes(0); s.no(0); s.yes(1); s.casts('Lab Bolt', 0, { at: 'Opp' }); s.mark('cast'); s.all_(); },
    facts: [
      { ask: 'What is on the stack right after you cast Lab Bolt (sources, bottom first)?', be: ['Lab Bolt', 'Rhystic Study', 'Esper Sentinel'], rule: '603.3b', at: 'cast', see: (s) => s.stack() },
      { ask: "How many cards are in Cara's hand at the end?", be: 0, rule: '118.12a', see: (s) => s.handSize(2) },
      { ask: "How many cards are in Opp's hand at the end?", be: 1, rule: '118.12a', see: (s) => s.handSize(1) },
      { ask: "Opp's life at the end", be: 39, rule: '120.3a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-PL-28', seam: 'several players × each opponent may sacrifice × types of an artifact creature',
    setup: 'Four players at 40 life, your hand empty. You: Braids, Arisen Nightmare and Esper Sentinel (an artifact creature). Opp: Lab Relic (artifact) only. Cara: Lab Shrine (enchantment) only. Dani: Lab Bear only.',
    steps: ['Your turn goes to its end step and Braids triggers', 'You sacrifice Esper Sentinel', 'Opp sacrifices Lab Relic', 'Cara would sacrifice if allowed', 'Dani declines'],
    seats: [{ battlefield: ['Braids, Arisen Nightmare', 'Esper Sentinel'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Shrine'] }, { battlefield: ['Lab Bear'] }],
    play: (s) => {
      s.yes(0); s.choose(0, 'Esper Sentinel'); s.yes(1); s.choose(1, 'Lab Relic'); s.yes(2); s.choose(2, 'Lab Shrine'); s.no(3); s.none(3);
      s.go('end'); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Relic?', be: 'Opp graveyard', rule: '701.21a', see: (s) => s.where('Lab Relic') },
      { ask: 'Where is Lab Shrine?', be: 'Cara battlefield', rule: '608.2d', see: (s) => s.where('Lab Shrine') },
      { ask: "Life of Opp, Cara and Dani at the end", be: [40, 38, 38], rule: '608.2c', see: (s) => [1, 2, 3].map((x) => s.life(x)) },
      { ask: 'How many cards are in your hand at the end?', be: 2, rule: '608.2c', see: (s) => s.handSize(0) },
    ],
  },
  {
    id: 'S-PL-29', seam: 'several players × goad × a change of control',
    setup: 'Three players at 40 life. You: Vengeful Ancestor, Disrupt Decorum and Act of Treason in hand. Opp: Lab Ox (3/3). Cara: no creatures.',
    steps: ['You cast Disrupt Decorum', "You cast Act of Treason on Opp's Lab Ox", 'You attack Cara with Lab Ox alone; no blocks', "On Opp's next turn Opp attacks Cara with Lab Ox; no blocks"],
    seats: [{ battlefield: ['Vengeful Ancestor'], hand: ['Disrupt Decorum', 'Act of Treason'] }, { battlefield: ['Lab Ox'] }, idle],
    play: (s) => {
      s.casts('Disrupt Decorum', 0); s.all_(); s.casts('Act of Treason', 0, { at: 'Lab Ox' }); s.all_();
      s.attacks([[s.one('Lab Ox'), 2]]); s.blocks(); s.damage(); s.mark('your combat');
      s.turnOf(1); s.attacks([['Lab Ox', 2]]); s.blocks(); s.damage();
    },
    facts: [
      { ask: 'Your life after your combat', be: 39, rule: '701.15b', at: 'your combat', see: (s) => s.life(0) },
      { ask: "Opp's life after your combat", be: 40, rule: '701.15b', at: 'your combat', see: (s) => s.life(1) },
      { ask: "Opp's life after Opp's combat", be: 39, rule: '701.15a', see: (s) => s.life(1) },
      { ask: "Your life after Opp's combat", be: 39, rule: '701.15a', see: (s) => s.life(0) },
      { ask: "Cara's life after both combats", be: 34, rule: '120.3a', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-PL-30', seam: 'several players × one target per opponent × one of them gone',
    setup: 'Four players at 40 life. You: Luminate Primordial in hand. Opp: Lab Ox (3/3). Cara: Lab Dragon (5/5), Lab Bounce in hand. Dani: no creatures.',
    steps: ["You cast Luminate Primordial; its trigger targets Lab Ox and Lab Dragon", 'With the trigger on the stack Cara casts Lab Bounce on Lab Dragon', 'Everything resolves'],
    seats: [{ hand: ['Luminate Primordial'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'], hand: ['Lab Bounce'] }, idle],
    play: (s) => {
      s.choose(0, 'Lab Ox', 'Lab Dragon'); s.choose(0, 'Lab Ox'); s.choose(0, 'Lab Dragon');
      s.casts('Luminate Primordial', 0); s.resolve(); s.casts('Lab Bounce', 2, { at: 'Lab Dragon' }); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Ox?', be: 'Opp exile', rule: '608.2b', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Dragon?', be: 'Cara hand', rule: '608.2b', see: (s) => s.where('Lab Dragon') },
      { ask: "Life of Opp, Cara and Dani at the end", be: [43, 40, 40], rule: '608.2b', see: (s) => [1, 2, 3].map((x) => s.life(x)) },
      { ask: 'Where is Luminate Primordial?', be: 'You battlefield', rule: '608.3a', see: (s) => s.where('Luminate Primordial') },
    ],
  },
  {
    id: 'S-PL-31', seam: 'several players × each discards × who did not',
    setup: 'Four players at 40 life. You: Exquisite Blood, Kroxa, Titan of Death\'s Hunger in hand. Opp: Forest and Lab Bolt in hand. Cara: Lab Bear in hand. Dani: empty hand.',
    steps: ['You cast Kroxa from your hand', 'Both of its triggers resolve; Opp discards Forest', 'Everything resolves'],
    seats: [{ battlefield: ['Exquisite Blood'], hand: ["Kroxa, Titan of Death's Hunger"] }, { hand: ['Forest', 'Lab Bolt'] }, { hand: ['Lab Bear'] }, idle],
    play: (s) => { s.choose(1, 'Forest'); s.casts("Kroxa, Titan of Death's Hunger", 0); s.all_(); },
    facts: [
      { ask: "Life of Opp, Cara and Dani at the end", be: [37, 40, 37], rule: '608.2e', see: (s) => [1, 2, 3].map((x) => s.life(x)) },
      { ask: 'Your life at the end', be: 46, rule: '603.2c', see: (s) => s.life(0) },
      { ask: 'Where is Lab Bear?', be: 'Cara graveyard', rule: '701.9a', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Lab Bolt?', be: 'Opp hand', rule: '701.9a', see: (s) => s.where('Lab Bolt') },
      { ask: 'Where is Kroxa?', be: 'You graveyard', rule: '701.21a', see: (s) => s.where("Kroxa, Titan of Death's Hunger") },
    ],
  },
  {
    id: 'S-PL-32', seam: 'several players × a vote × sacrifices and discards',
    setup: 'Three players. You: Lab Dragon, Capital Punishment in hand. Opp: Lab Bear, Lab Ox and Lab Elf, 2 cards in hand. Cara: Darksteel Angel as the only creature, empty hand.',
    steps: ['You cast Capital Punishment', 'You vote death, Opp votes taxes, Cara votes death', 'Everybody does what is asked'],
    seats: [{ battlefield: ['Lab Dragon'], hand: ['Capital Punishment'] }, { battlefield: ['Lab Bear', 'Lab Ox', 'Lab Elf'], hand: ['Lab Relic', 'Lab Shrine'] }, { battlefield: ['Darksteel Angel'] }],
    play: (s) => { s.choose(0, 'eath'); s.choose(1, 'axes'); s.choose(2, 'eath'); s.casts('Capital Punishment', 0); s.all_(); },
    facts: [
      { ask: 'How many creatures does Opp control at the end?', be: 1, rule: '701.38a, 701.21a', see: (s) => ['Lab Bear', 'Lab Ox', 'Lab Elf'].reduce((k, c) => k + s.count(c, 1), 0) },
      { ask: "How many cards are in Opp's hand at the end?", be: 1, rule: '701.9a', see: (s) => s.handSize(1) },
      { ask: 'Where is Darksteel Angel?', be: 'Cara graveyard', rule: '701.21a', see: (s) => s.where('Darksteel Angel') },
      { ask: 'Where is Lab Dragon?', be: 'You battlefield', rule: '608.2c', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-PL-33', seam: 'several players × the monarch passed on in combat',
    setup: 'Three players at 40 life with no other cards in hand. You: Queen Marchesa in hand. Opp: Lab Bear (2/2).',
    steps: ['You cast Queen Marchesa; its trigger resolves; your turn ends without an attack', "On Opp's turn Opp attacks you with Lab Bear; you don't block", "Opp's end step passes, then Cara's turn with nothing done", 'Your upkeep comes and everything there resolves'],
    seats: [{ hand: ['Queen Marchesa'] }, { battlefield: ['Lab Bear'] }, idle],
    play: (s) => {
      s.casts('Queen Marchesa', 0); s.all_(); later(s, 1); s.mark("Opp's turn");
      s.attacks([['Lab Bear', 0]]); s.blocks(); s.damage(); until(s, 'end'); s.all_(); s.mark("Opp's end step"); later(s, 0, 'upkeep'); s.all_();
    },
    facts: [
      { ask: "How many cards are in your hand as Opp's main phase begins?", be: 1, rule: '726.2', at: "Opp's turn", see: (s) => s.handSize(0) },
      { ask: 'Your life after that attack', be: 38, rule: '120.3a', at: "Opp's end step", see: (s) => s.life(0) },
      { ask: "How many cards are in Opp's hand after Opp's end step triggers (0 before that turn)?", be: 2, rule: '726.2, 726.3', at: "Opp's end step", see: (s) => s.handSize(1) },
      { ask: 'How many Assassin tokens do you control after your upkeep?', be: 1, rule: '726.3, 603.4', see: (s) => s.count('Assassin', 0) },
    ],
  },
  {
    id: 'S-PL-34', seam: "several players × a drain × a life total that can't change",
    setup: "Four players at 40 life. You: Exsanguinate in hand. Opp: Teferi's Protection in hand.",
    steps: ['You cast Exsanguinate with X = 3', "In response Opp casts Teferi's Protection", 'Everything resolves'],
    seats: [{ hand: ['Exsanguinate'] }, { battlefield: ['Forest'], hand: ["Teferi's Protection"] }, idle, idle],
    play: (s) => { s.casts('Exsanguinate', 0, { x: 3 }); s.casts("Teferi's Protection", 1); s.all_(); },
    facts: [
      { ask: "Life of Opp, Cara and Dani at the end", be: [40, 37, 37], rule: '101.2', see: (s) => [1, 2, 3].map((x) => s.life(x)) },
      { ask: 'Your life at the end', be: 46, rule: '608.2c', see: (s) => s.life(0) },
      { ask: "Where is Teferi's Protection?", be: 'Opp exile', rule: '701.13a', see: (s) => s.where("Teferi's Protection") },
    ],
  },
  {
    id: 'S-PL-35', seam: 'several players × edicts that set off edicts',
    setup: 'Three players. You: Dictate of Erebos, Lab Bear, Lab Elf. Opp: Dictate of Erebos, Lab Ox. Cara: Viscera Seer, Lab Dragon, Suture Priest, Corpse Knight, Lab Kill in hand.',
    steps: ['Cara casts Lab Kill on your Lab Bear', 'Each time Cara has to sacrifice, Cara picks in this order: Viscera Seer, Lab Dragon, Suture Priest, Corpse Knight', 'Everything resolves; nobody activates anything'],
    seats: [{ battlefield: ['Dictate of Erebos', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Dictate of Erebos', 'Lab Ox'] }, { battlefield: ['Viscera Seer', 'Lab Dragon', 'Suture Priest', 'Corpse Knight'], hand: ['Lab Kill'] }],
    play: (s) => { s.casts('Lab Kill', 2, { at: 'Lab Bear' }); s.choose(2, 'Viscera Seer'); s.choose(2, 'Lab Dragon'); s.choose(2, 'Suture Priest'); s.choose(2, 'Corpse Knight'); s.all_(); },
    facts: [
      { ask: 'Where is Lab Ox?', be: 'Opp graveyard', rule: '701.21a', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Elf?', be: 'You graveyard', rule: '603.2', see: (s) => s.where('Lab Elf') },
      { ask: 'Where is Suture Priest?', be: 'Cara graveyard', rule: '603.2', see: (s) => s.where('Suture Priest') },
      { ask: 'Where is Corpse Knight?', be: 'Cara battlefield', rule: '603.2', see: (s) => s.where('Corpse Knight') },
    ],
  },
  {
    id: 'S-PL-36', seam: "several players × who chooses first on another's turn",
    setup: "Four players. It is Cara's turn. Cara: Lab Dragon, Fleshbag Marauder in hand. Dani: Viscera Seer, Corpse Knight. You: Lab Bear, Lab Elf. Opp: Lab Ox, Esper Sentinel.",
    steps: ["On Cara's turn Cara casts Fleshbag Marauder; its trigger resolves", 'Cara sacrifices Lab Dragon, Dani Corpse Knight, you Lab Elf, Opp Esper Sentinel; nobody activates anything'],
    seats: [{ battlefield: ['Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Ox', 'Esper Sentinel'] }, { battlefield: ['Lab Dragon'], hand: ['Fleshbag Marauder'] }, { battlefield: ['Viscera Seer', 'Corpse Knight'] }],
    play: (s) => {
      s.turnOf(2); const from = s.asks.length;
      s.choose(2, 'Lab Dragon'); s.choose(3, 'Corpse Knight'); s.choose(0, 'Lab Elf'); s.choose(1, 'Esper Sentinel');
      s.casts('Fleshbag Marauder', 2); s.all_();
      (s as any).turns = [...new Set(s.asks.slice(from).filter((a) => a.offers.some((o) => /Lab Dragon|Corpse Knight|Lab Elf|Esper Sentinel/.test(o))).map((a) => NAMES[a.seat]))];
    },
    facts: [
      { ask: 'In which order do the four players choose what to sacrifice?', be: ['Cara', 'Dani', 'You', 'Opp'], rule: '101.4', see: (s) => (s as any).turns },
      { ask: 'Where is Lab Dragon?', be: 'Cara graveyard', rule: '701.21a', see: (s) => s.where('Lab Dragon') },
      { ask: 'Where is Fleshbag Marauder?', be: 'Cara battlefield', rule: '701.21a', see: (s) => s.where('Fleshbag Marauder') },
      { ask: 'Where is Corpse Knight?', be: 'Dani graveyard', rule: '701.21a', see: (s) => s.where('Corpse Knight') },
      { ask: 'Where is Lab Ox?', be: 'Opp battlefield', rule: '701.21a', see: (s) => s.where('Lab Ox') },
    ],
  },
]);
