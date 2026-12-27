import { n, scenes, type Seam } from '../kit';

type Zone = 'graveyard' | 'exile' | 'hand' | 'library';
const cards = (s: Seam, seat: number, zone: Zone): number => (s as any).t.players[seat].zones[zone].length;
const top = (s: Seam) => s.stack().at(-1);

export default scenes([
  {
    id: 'S-TR-01', seam: 'triggers × leaving together × turn order',
    setup: 'You: Blood Artist, Lab Bear, Lab Wrath in hand. Opp: Zulaport Cutthroat, Lab Ox. Cara: Poison-Tip Archer. Dani: nothing. Everybody at 40.',
    steps: ['You cast Lab Wrath and it resolves', 'Every Blood Artist trigger targets Dani', 'All triggers resolve'],
    seats: [{ battlefield: ['Blood Artist', 'Lab Bear'], hand: ['Lab Wrath'] }, { battlefield: ['Zulaport Cutthroat', 'Lab Ox'] }, { battlefield: ['Poison-Tip Archer'] }, {}],
    play: (s) => { for (let i = 0; i < 5; i++) s.choose(0, 'Dani'); s.casts('Lab Wrath'); s.resolve(); s.mark('wrath done'); s.all_(); },
    facts: [
      { ask: 'How many triggered abilities are on the stack after Lab Wrath has resolved?', be: 11, rule: '603.10a', at: 'wrath done', see: (s) => s.stack().length },
      { ask: 'Which card is the source of the ability on top of the stack then?', be: 'Poison-Tip Archer', rule: '603.3b', at: 'wrath done', see: top },
      { ask: "You's life at the end", be: 39, rule: '603.10a', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 38, rule: '603.10a', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 38, rule: '603.10a', see: (s) => s.life(2) },
      { ask: "Dani's life at the end", be: 29, rule: '603.10a', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-TR-02', seam: 'triggers × an extra-trigger effect that leaves in the same event',
    setup: 'You: Teysa Karlov, Zulaport Cutthroat, Lab Wrath in hand. Opp: Blood Artist. Cara: Lab Ox. Dani: nothing. Everybody at 40.',
    steps: ['You cast Lab Wrath and it resolves', 'Every Blood Artist trigger targets Cara', 'All triggers resolve'],
    seats: [{ battlefield: ['Teysa Karlov', 'Zulaport Cutthroat'], hand: ['Lab Wrath'] }, { battlefield: ['Blood Artist'] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => { for (let i = 0; i < 8; i++) s.choose(1, 'Cara'); s.casts('Lab Wrath'); s.resolve(); s.mark('wrath done'); s.all_(); },
    facts: [
      { ask: 'How many of the abilities on the stack after Lab Wrath come from Zulaport Cutthroat?', be: 4, rule: '603.2d', at: 'wrath done', see: (s) => s.stack().filter((x) => x === 'Zulaport Cutthroat').length },
      { ask: 'And how many come from Blood Artist?', be: 4, rule: '603.2d', at: 'wrath done', see: (s) => s.stack().filter((x) => x === 'Blood Artist').length },
      { ask: "You's life at the end", be: 44, rule: '603.2d', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 40, rule: '603.10a', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 32, rule: '603.10a', see: (s) => s.life(2) },
      { ask: "Dani's life at the end", be: 36, rule: '603.2d', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-TR-03', seam: 'triggers × an extra-trigger effect of another player that leaves while they wait',
    setup: 'You: Wall of Omens as the only card in hand. Opp: Elesh Norn, Mother of Machines and Essence Warden. Cara: Essence Warden, Lab Kill in hand. Everybody at 40.',
    steps: ['You cast Wall of Omens and it enters', 'With what has triggered on the stack, Cara casts Lab Kill on Elesh Norn', 'Everything resolves'],
    seats: [{ hand: ['Wall of Omens'] }, { battlefield: ['Elesh Norn, Mother of Machines', 'Essence Warden'] }, { battlefield: ['Essence Warden'], hand: ['Lab Kill'] }],
    play: (s) => { s.casts('Wall of Omens'); s.resolve(); s.mark('the Wall is in'); s.casts('Lab Kill', 2, { at: 'Elesh Norn, Mother of Machines' }); s.all_(); },
    facts: [
      { ask: 'How many abilities are on the stack once Wall of Omens has entered?', be: 2, rule: '603.2d', at: 'the Wall is in', see: (s) => s.stack().length },
      { ask: "How many cards are in You's hand at the end?", be: 0, rule: '603.2', see: (s) => s.handSize(0) },
      { ask: "Opp's life at the end", be: 42, rule: '113.7a', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 40, rule: '603.2', see: (s) => s.life(2) },
      { ask: 'Where is Elesh Norn at the end?', be: 'Opp graveyard', rule: '700.4', see: (s) => s.where('Elesh Norn, Mother of Machines') },
    ],
  },
  {
    id: 'S-TR-04', seam: 'triggers × once each turn × blink',
    setup: 'You: Lab Bear, Lab Elf, Lab Ox; Lab Kill, Lab Zap, Lab Blink, Lab Wrath in hand. Opp: Morbid Opportunist, no cards in hand. Cara: Spiteful Banditry.',
    steps: ['You cast Lab Kill on Lab Bear; everything resolves', 'You cast Lab Zap on Lab Elf; everything resolves', 'You cast Lab Blink on Morbid Opportunist; it resolves', 'You cast Lab Wrath; everything resolves'],
    seats: [{ battlefield: ['Lab Bear', 'Lab Elf', 'Lab Ox'], hand: ['Lab Kill', 'Lab Zap', 'Lab Blink', 'Lab Wrath'] }, { battlefield: ['Morbid Opportunist'] }, { battlefield: ['Spiteful Banditry'] }],
    play: (s) => {
      s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_(); s.casts('Lab Zap', 0, { at: 'Lab Elf' }); s.all_(); s.mark('two dead');
      s.casts('Lab Blink', 0, { at: 'Morbid Opportunist' }); s.all_(); s.casts('Lab Wrath'); s.all_();
    },
    facts: [
      { ask: "How many cards are in Opp's hand after Lab Kill and Lab Zap?", be: 1, rule: '603.2', at: 'two dead', see: (s) => s.handSize(1) },
      { ask: "How many cards are in Opp's hand at the end?", be: 2, rule: '400.7', see: (s) => s.handSize(1) },
      { ask: 'How many Treasures does Cara control at the end?', be: 1, rule: '603.2', see: (s) => s.count('Treasure', 2) },
      { ask: 'Where is Morbid Opportunist at the end?', be: 'Opp graveyard', rule: '700.4', see: (s) => s.where('Morbid Opportunist') },
    ],
  },
  {
    id: 'S-TR-05', seam: 'triggers × "one or more" × power of things that left together',
    setup: "You: The Skullspore Nexus, Morcant's Loyalist, Lab Elf, Lab Ox; Lab Wrath in hand. Opp: Lab Dragon. Cara: Blood Artist. Everybody at 40.",
    steps: ['You cast Lab Wrath and it resolves', "Morcant's Loyalist's trigger targets Lab Elf", 'Every Blood Artist trigger targets Opp', 'All triggers resolve'],
    seats: [{ battlefield: ['The Skullspore Nexus', "Morcant's Loyalist", 'Lab Elf', 'Lab Ox'], hand: ['Lab Wrath'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => { s.choose(0, 'Lab Elf'); for (let i = 0; i < 5; i++) s.choose(2, 'Opp'); s.casts('Lab Wrath'); s.resolve(); s.mark('wrath done'); s.all_(); },
    facts: [
      { ask: 'How many abilities of The Skullspore Nexus are on the stack after Lab Wrath?', be: 1, rule: '603.2c', at: 'wrath done', see: (s) => s.stack().filter((x) => x === 'The Skullspore Nexus').length },
      { ask: 'Power and toughness of the Fungus Dinosaur', be: '8/8', rule: '608.2h', see: (s) => s.pt('Fungus Dinosaur') },
      { ask: 'Where is Lab Elf at the end?', be: 'You hand', rule: '603.10a', see: (s) => s.where('Lab Elf') },
      { ask: "Opp's life at the end", be: 35, rule: '603.10a', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 45, rule: '603.10a', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-06', seam: 'triggers × order by turn and by each controller',
    setup: 'You: Blood Artist, Pitiless Plunderer, Solemn Simulacrum, empty hand. Opp: Poison-Tip Archer. Cara: Fecundity. Dani: Lab Kill in hand. Everybody at 40; it is You\'s turn.',
    steps: ['Dani casts Lab Kill on Solemn Simulacrum and it resolves', 'You puts the triggers on the stack in this order: Blood Artist (targeting Dani) first, then Pitiless Plunderer, then Solemn Simulacrum', 'All resolve; whoever may draw a card does'],
    seats: [{ battlefield: ['Blood Artist', 'Pitiless Plunderer', 'Solemn Simulacrum'] }, { battlefield: ['Poison-Tip Archer'] }, { battlefield: ['Fecundity'] }, { hand: ['Lab Kill'] }],
    play: (s) => { s.order(0, 'Blood Artist', 'Pitiless Plunderer', 'Solemn Simulacrum'); s.choose(0, 'Dani'); s.casts('Lab Kill', 3, { at: 'Solemn Simulacrum' }); s.resolve(); s.mark('it died'); s.all_(); },
    facts: [
      { ask: 'Sources of the abilities on the stack after Lab Kill resolves, bottom first', be: ['Blood Artist', 'Pitiless Plunderer', 'Solemn Simulacrum', 'Poison-Tip Archer', 'Fecundity'], rule: '603.3b', at: 'it died', see: (s) => s.stack() },
      { ask: 'How many cards are in You\'s hand at the end?', be: 2, rule: '608.2h', see: (s) => s.handSize(0) },
      { ask: 'How many cards are in Cara\'s hand at the end?', be: 0, rule: '608.2h', see: (s) => s.handSize(2) },
      { ask: "You's life at the end", be: 40, rule: '603.3b', see: (s) => s.life(0) },
      { ask: "Dani's life at the end", be: 38, rule: '603.3b', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-TR-07', seam: 'triggers × state-based actions in two waves',
    setup: "You: The Meathook Massacre and Lab Zap in hand. Opp: Morcant's Loyalist, Lab Elf. Cara: Lab Ox. Everybody at 40.",
    steps: ['You cast The Meathook Massacre with X = 1; everything resolves', "You cast Lab Zap on Morcant's Loyalist and it resolves", "If Morcant's Loyalist's trigger can target Lab Elf, it does", 'All triggers resolve'],
    seats: [{ hand: ['The Meathook Massacre', 'Lab Zap'] }, { battlefield: ["Morcant's Loyalist", 'Lab Elf'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.casts('The Meathook Massacre', 0, { x: 1 }); s.all_(); s.mark('shrunk'); s.choose(1, 'Lab Elf'); s.casts('Lab Zap', 0, { at: "Morcant's Loyalist" }); s.resolve(); s.mark('zapped'); s.all_(); },
    facts: [
      { ask: 'Power and toughness of Lab Elf after The Meathook Massacre', be: '1/1', rule: '613.1', at: 'shrunk', see: (s) => s.pt('Lab Elf') },
      { ask: 'Sources of the abilities on the stack after Lab Zap resolves, bottom first', be: ['The Meathook Massacre', 'The Meathook Massacre', "Morcant's Loyalist"], rule: '704.3', at: 'zapped', see: (s) => s.stack() },
      { ask: 'Where is Lab Elf at the end?', be: 'Opp hand', rule: '603.3d', see: (s) => s.where('Lab Elf') },
      { ask: "You's life at the end", be: 42, rule: '603.2', see: (s) => s.life(0) },
      { ask: 'Power and toughness of Lab Ox at the end', be: '2/2', rule: '611.2c', see: (s) => s.pt('Lab Ox') },
    ],
  },
  {
    id: 'S-TR-08', seam: 'triggers × costs × a countered spell',
    setup: 'You: Solemn Simulacrum, Pitiless Plunderer, Lab Bear; Village Rites as the only card in hand. Opp: Blood Artist, Lab No in hand. Cara: nothing. Everybody at 40.',
    steps: ['You cast Village Rites, sacrificing Solemn Simulacrum', "Blood Artist's trigger targets You", 'With everything still on the stack, Opp casts Lab No on Village Rites', 'Everything resolves; You draws with Solemn Simulacrum'],
    seats: [{ battlefield: ['Solemn Simulacrum', 'Pitiless Plunderer', 'Lab Bear'], hand: ['Village Rites'] }, { battlefield: ['Blood Artist'], hand: ['Lab No'] }, {}],
    play: (s) => { s.choose(0, 'Solemn Simulacrum'); s.choose(1, 'You'); s.casts('Village Rites'); s.mark('cast'); s.casts('Lab No', 1, { at: 'Village Rites' }); s.all_(); },
    facts: [
      { ask: 'How many objects are on the stack once Village Rites is cast and what triggered was put there?', be: 4, rule: '117.2a', at: 'cast', see: (s) => s.stack().length },
      { ask: 'What is at the bottom of the stack then?', be: 'Village Rites', rule: '405.2', at: 'cast', see: (s) => s.stack()[0] },
      { ask: 'What is the source of the top object then?', be: 'Blood Artist', rule: '603.3b', at: 'cast', see: top },
      { ask: "How many cards are in You's hand at the end?", be: 1, rule: '603.3', see: (s) => s.handSize(0) },
      { ask: 'How many Treasures does You control at the end?', be: 1, rule: '603.3', see: (s) => s.count('Treasure', 0) },
      { ask: "You's life at the end", be: 39, rule: '603.3', see: (s) => s.life(0) },
    ],
  },
  {
    id: 'S-TR-09', seam: 'triggers × mana abilities × a source gone before its trigger resolves',
    setup: "You: Ashnod's Altar, Pitiless Plunderer, Lab Bear. Opp: Blood Artist. Cara: nothing. Everybody at 40.",
    steps: ["You activates Ashnod's Altar, sacrificing Lab Bear", "With what triggered on the stack, You activates Ashnod's Altar again, sacrificing Pitiless Plunderer", 'Blood Artist always targets Cara; everything resolves'],
    seats: [{ battlefield: ["Ashnod's Altar", 'Pitiless Plunderer', 'Lab Bear'] }, { battlefield: ['Blood Artist'] }, {}],
    play: (s) => {
      s.choose(1, 'Cara'); s.choose(1, 'Cara');
      s.choose(0, 'Lab Bear'); s.activate("Ashnod's Altar", 0, 0, { mana: true }); s.mark('one');
      s.choose(0, 'Pitiless Plunderer'); s.activate("Ashnod's Altar", 0, 0, { mana: true }); s.mark('two'); s.all_();
    },
    facts: [
      { ask: 'Sources of what is on the stack after the first sacrifice, bottom first', be: ['Pitiless Plunderer', 'Blood Artist'], rule: '605.3b', at: 'one', see: (s) => s.stack() },
      { ask: 'How many objects are on the stack after the second sacrifice?', be: 3, rule: '603.3', at: 'two', see: (s) => s.stack().length },
      { ask: 'How many Treasures does You control at the end?', be: 1, rule: '113.7a', see: (s) => s.count('Treasure', 0) },
      { ask: "Opp's life at the end", be: 42, rule: '603.2', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 38, rule: '603.2', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-10', seam: 'triggers × mana abilities (which triggers use the stack) × once each turn',
    setup: 'You: Tyvar the Bellicose, Badgermole Cub, Elvish Harbinger, Quirion Ranger, Branching Evolution, one Forest. Opp: nothing.',
    steps: ['You taps Elvish Harbinger for one mana', 'What is on the stack resolves', 'You activates Quirion Ranger, returning the Forest, untapping Elvish Harbinger; it resolves', 'You taps Elvish Harbinger for one mana again'],
    seats: [{ battlefield: ['Tyvar the Bellicose', 'Badgermole Cub', 'Elvish Harbinger', 'Quirion Ranger', 'Branching Evolution', 'Forest'] }, {}],
    play: (s) => {
      s.activate('Elvish Harbinger', 0, 0, { mana: true }); s.mark('tapped once'); s.all_(); s.mark('resolved');
      s.choose(0, 'Forest'); s.activate('Quirion Ranger', 0, 0, { at: 'Elvish Harbinger' }); s.all_();
      s.activate('Elvish Harbinger', 0, 0, { mana: true }); s.mark('tapped twice'); s.all_();
    },
    facts: [
      { ask: 'Sources of what is on the stack after the first tap', be: ['Elvish Harbinger'], rule: '605.5a', at: 'tapped once', see: (s) => s.stack() },
      { ask: 'Power and toughness of Elvish Harbinger once that has resolved', be: '3/4', rule: '614.1', at: 'resolved', see: (s) => s.pt('Elvish Harbinger') },
      { ask: 'How many objects are on the stack after the second tap?', be: 0, rule: '603.2', at: 'tapped twice', see: (s) => s.stack().length },
      { ask: 'Is Elvish Harbinger tapped at the end?', be: true, rule: '605.3b', see: (s) => s.tapped('Elvish Harbinger') },
      { ask: 'Power and toughness of Elvish Harbinger at the end', be: '3/4', rule: '603.2', see: (s) => s.pt('Elvish Harbinger') },
    ],
  },
  {
    id: 'S-TR-11', seam: 'triggers × several lands at once × an extra-trigger effect × a sacrifice as cost',
    setup: 'You: Aftermath Analyst, Ancient Greenwarden, Rampaging Baloths; a Forest, a Mountain and an Island in the graveyard. Opp: Blood Artist. Cara: nothing. Everybody at 40.',
    steps: ["You activates Aftermath Analyst's ability, sacrificing it", "Blood Artist's trigger targets Cara", 'Everything resolves'],
    seats: [{ battlefield: ['Aftermath Analyst', 'Ancient Greenwarden', 'Rampaging Baloths'], graveyard: ['Forest', 'Mountain', 'Island'] }, { battlefield: ['Blood Artist'] }, {}],
    play: (s) => { s.choose(1, 'Cara'); s.activate('Aftermath Analyst'); s.mark('activated'); s.resolve(2); s.mark('lands in'); s.all_(); },
    facts: [
      { ask: 'Sources of what is on the stack after the activation, bottom first', be: ['Aftermath Analyst', 'Blood Artist'], rule: '603.3', at: 'activated', see: (s) => s.stack() },
      { ask: 'How many abilities are on the stack once the lands have entered?', be: 6, rule: '603.2d', at: 'lands in', see: (s) => s.stack().length },
      { ask: 'How many Beast tokens does You control at the end?', be: 6, rule: '603.2c', see: (s) => s.count('Beast', 0) },
      { ask: 'Is the Mountain tapped?', be: true, rule: '110.5', see: (s) => s.tapped('Mountain', 0) },
      { ask: "Cara's life at the end", be: 39, rule: '603.2', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-12', seam: 'triggers × an "if" checked twice × lands entering together',
    setup: "You: Aftermath Analyst, Quirion Ranger, one Forest, one Plains, one Island; in the graveyard Field of the Dead, Swamp, Mountain and Karn's Bastion. Opp: nothing.",
    steps: ["You activates Aftermath Analyst's ability, sacrificing it, and it resolves", 'The top ability on the stack resolves', 'With the rest waiting, You activates Quirion Ranger, returning the Forest to hand, targeting Quirion Ranger', 'Everything resolves'],
    seats: [{ battlefield: ['Aftermath Analyst', 'Quirion Ranger', 'Forest', 'Plains', 'Island'], graveyard: ['Field of the Dead', 'Swamp', 'Mountain', "Karn's Bastion"] }, {}],
    play: (s) => {
      s.activate('Aftermath Analyst'); s.resolve(); s.mark('lands in'); s.resolve(); s.mark('one resolved');
      s.choose(0, 'Forest'); s.activate('Quirion Ranger', 0, 0, { at: 'Quirion Ranger' }); s.all_();
    },
    facts: [
      { ask: 'How many abilities are on the stack once the lands have entered?', be: 4, rule: '603.6a', at: 'lands in', see: (s) => s.stack().length },
      { ask: 'How many Zombie tokens are there after the first one resolves?', be: 1, rule: '603.4', at: 'one resolved', see: (s) => s.count('Zombie', 0) },
      { ask: 'How many Zombie tokens are there at the end?', be: 1, rule: '603.4', see: (s) => s.count('Zombie', 0) },
      { ask: 'How many Forests does You control at the end?', be: 0, rule: '602.2b', see: (s) => s.count('Forest', 0) },
    ],
  },
  {
    id: 'S-TR-13', seam: 'triggers × "when you do" × targets chosen late × blink in response',
    setup: 'You: The Balrog of Moria. Opp: Lab Dragon, Lab Bounce in hand. Cara: Lab Ox, Lab Blink in hand. Dani: Lab Bear, Lab Kill in hand.',
    steps: ['Dani casts Lab Kill on The Balrog of Moria and it resolves', "With the Balrog's trigger on the stack, Opp casts Lab Bounce on Lab Dragon and it resolves", "The Balrog's trigger resolves; You exiles the Balrog; then You targets Lab Ox and Lab Bear", 'With that on the stack, Cara casts Lab Blink on Lab Ox', 'Everything resolves'],
    seats: [{ battlefield: ['The Balrog of Moria'] }, { battlefield: ['Lab Dragon'], hand: ['Lab Bounce'] }, { battlefield: ['Lab Ox'], hand: ['Lab Blink'] }, { battlefield: ['Lab Bear'], hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts('Lab Kill', 3, { at: 'The Balrog of Moria' }); s.resolve(); s.mark('it died');
      s.casts('Lab Bounce', 1, { at: 'Lab Dragon' }); s.resolve();
      s.yes(0); s.choose(0, 'Lab Ox', 'Lab Bear'); s.resolve(); s.mark('exiled');
      s.casts('Lab Blink', 2, { at: 'Lab Ox' }); s.all_();
    },
    facts: [
      { ask: 'Has You been offered Lab Ox as a choice when the Balrog\'s trigger is waiting on the stack?', be: false, rule: '603.12', at: 'it died', see: (s) => s.askedOf(0, { offers: ['Lab Ox'] }).length > 0 },
      { ask: 'Where is The Balrog of Moria once its trigger has resolved?', be: 'You exile', rule: '603.12', at: 'exiled', see: (s) => s.where('The Balrog of Moria') },
      { ask: 'How many abilities are on the stack at that moment?', be: 1, rule: '603.12', at: 'exiled', see: (s) => s.stack().length },
      { ask: 'Where is Lab Ox at the end?', be: 'Cara battlefield', rule: '608.2b', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Bear at the end?', be: 'Dani exile', rule: '608.2b', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Lab Dragon at the end?', be: 'Opp hand', rule: '603.12', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-TR-14', seam: 'triggers × "when you do" that never happens × costs × landfall twice at once',
    setup: 'You: Titania, Protector of Argoth, Tireless Tracker, two Forests; Riveteers Overlook and Harrow in hand. Opp: nothing. You at 40.',
    steps: ['You plays Riveteers Overlook', "With both triggers on the stack, You casts Harrow, sacrificing Riveteers Overlook", 'Harrow finds two Forests', 'Everything resolves'],
    seats: [{ battlefield: ['Titania, Protector of Argoth', 'Tireless Tracker', 'Forest', 'Forest'], hand: ['Riveteers Overlook', 'Harrow'] }, {}],
    play: (s) => { s.land('Riveteers Overlook', 0); s.choose(0, 'Riveteers Overlook'); s.choose(0, 'Forest', 'Forest'); s.casts('Harrow'); s.mark('Harrow cast'); s.all_(); },
    facts: [
      { ask: 'How many objects are on the stack once Harrow is cast and what triggered was put there?', be: 4, rule: '603.3', at: 'Harrow cast', see: (s) => s.stack().length },
      { ask: 'What is the source of the top one?', be: 'Titania, Protector of Argoth', rule: '603.3', at: 'Harrow cast', see: top },
      { ask: "You's life at the end", be: 40, rule: '603.12', see: (s) => s.life(0) },
      { ask: 'How many Clues does You control at the end?', be: 3, rule: '603.2c', see: (s) => s.count('Clue', 0) },
      { ask: 'How many Elemental tokens does You control at the end?', be: 1, rule: '603.10a', see: (s) => s.count('Elemental', 0) },
      { ask: 'How many Forests does You control at the end?', be: 4, rule: '608.2c', see: (s) => s.count('Forest', 0) },
    ],
  },
  {
    id: 'S-TR-15', seam: 'triggers × delayed trigger × blink × a replacement tied to the old object',
    setup: 'You: Whip of Erebos; Lab Dragon in the graveyard; Lab Blink in hand. Opp: Lab Kill in hand.',
    steps: ['You activates Whip of Erebos on Lab Dragon and it resolves', 'You casts Lab Blink on Lab Dragon and it resolves', "The game goes to You's end step; everything resolves", 'Still in that end step, Opp casts Lab Kill on Lab Dragon and it resolves'],
    seats: [{ battlefield: ['Whip of Erebos'], graveyard: ['Lab Dragon'], hand: ['Lab Blink'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.activate('Whip of Erebos', 0, 0, { at: 'Lab Dragon' }); s.all_(); s.mark('back'); s.casts('Lab Blink', 0, { at: 'Lab Dragon' }); s.all_(); s.mark('blinked');
      s.go('end'); s.all_(); s.mark('end step'); s.casts('Lab Kill', 1, { at: 'Lab Dragon' }); s.all_();
    },
    facts: [
      { ask: 'Does Lab Dragon have haste after the Whip returns it?', be: true, rule: '613.1', at: 'back', see: (s) => s.has('Lab Dragon', 'haste') },
      { ask: 'Does Lab Dragon have haste after Lab Blink?', be: false, rule: '400.7', at: 'blinked', see: (s) => s.has('Lab Dragon', 'haste') },
      { ask: "Where is Lab Dragon once the end step's triggers have resolved?", be: 'You battlefield', rule: '603.7c', at: 'end step', see: (s) => s.where('Lab Dragon') },
      { ask: 'Where is Lab Dragon after Lab Kill?', be: 'You graveyard', rule: '400.7', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-TR-16', seam: 'triggers × "next end step" created before and during the end step',
    setup: 'You: Sneak Attack; Lab Dragon and Lab Ox in hand. Opp: nothing. Cara: Blood Artist. Everybody at 40.',
    steps: ['In the main phase You activates Sneak Attack and puts in Lab Dragon', "The game goes to You's end step; everything resolves (Blood Artist targets You each time)", 'Still in that end step You activates Sneak Attack and puts in Lab Ox', "The game goes on to Opp's main phase", "The game goes on to Opp's end step; everything resolves"],
    seats: [{ battlefield: ['Sneak Attack'], hand: ['Lab Dragon', 'Lab Ox'] }, {}, { battlefield: ['Blood Artist'] }],
    play: (s) => {
      s.choose(2, 'You'); s.choose(2, 'You');
      s.choose(0, 'Lab Dragon'); s.activate('Sneak Attack'); s.all_(); s.go('end'); s.all_(); s.mark('end step');
      s.choose(0, 'Lab Ox'); s.activate('Sneak Attack'); s.all_(); s.turnOf(1, 'main1'); s.mark("Opp's turn"); s.go('end'); s.all_();
    },
    facts: [
      { ask: "Where is Lab Dragon once the triggers of You's end step have resolved?", be: 'You graveyard', rule: '603.7', at: 'end step', see: (s) => s.where('Lab Dragon') },
      { ask: "Where is Lab Ox in Opp's main phase?", be: 'You battlefield', rule: '513.2', at: "Opp's turn", see: (s) => s.where('Lab Ox') },
      { ask: "Cara's life in Opp's main phase", be: 41, rule: '513.2', at: "Opp's turn", see: (s) => s.life(2) },
      { ask: "Where is Lab Ox once Opp's end step triggers have resolved?", be: 'You graveyard', rule: '513.2', see: (s) => s.where('Lab Ox') },
      { ask: "You's life at the end", be: 38, rule: '603.2', see: (s) => s.life(0) },
    ],
  },
  {
    id: 'S-TR-17', seam: 'triggers × "until this leaves" × phasing',
    setup: 'You: Portable Hole in hand. Opp: Lab Bear, Lab Elf. Cara: Cankerbloom, Reality Ripple in hand.',
    steps: ['You casts Portable Hole; its trigger targets Lab Bear; it resolves', 'Cara casts Reality Ripple on Portable Hole and it resolves', "The game goes on to You's next main phase", "Cara activates Cankerbloom, sacrificing it, choosing to destroy Portable Hole; it resolves"],
    seats: [{ hand: ['Portable Hole'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }, { battlefield: ['Cankerbloom'], hand: ['Reality Ripple'] }],
    play: (s) => {
      s.choose(0, 'Lab Bear'); s.casts('Portable Hole'); s.all_(); s.casts('Reality Ripple', 2, { at: 'Portable Hole' }); s.all_(); s.mark('phased out');
      s.turnOf(0, 'main1'); s.all_(); s.mark('next turn'); s.modes(2, 0); s.activate('Cankerbloom', 0, 2, { at: 'Portable Hole' }); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Bear after Reality Ripple resolves?', be: 'Opp exile', rule: '702.26d', at: 'phased out', see: (s) => s.where('Lab Bear') },
      { ask: "Where is Lab Bear in You's next main phase?", be: 'Opp exile', rule: '702.26d', at: 'next turn', see: (s) => s.where('Lab Bear') },
      { ask: "Where is Lab Elf in You's next main phase?", be: 'Opp battlefield', rule: '702.26d', at: 'next turn', see: (s) => s.where('Lab Elf') },
      { ask: 'Where is Lab Bear at the end?', be: 'Opp battlefield', rule: '610.3', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Portable Hole at the end?', be: 'You graveyard', rule: '702.26c', see: (s) => s.where('Portable Hole') },
    ],
  },
  {
    id: 'S-TR-18', seam: 'triggers × the source leaving before its enters trigger resolves, two wordings',
    setup: 'You: Journey to Nowhere and Banishing Light in hand. Opp: Lab Ox, Caustic Caterpillar. Cara: Lab Dragon. Dani: Cathar Commando.',
    steps: ['You casts Journey to Nowhere; its enters trigger targets Lab Ox', 'With that on the stack, Dani sacrifices Cathar Commando to destroy Journey to Nowhere; then everything resolves', 'You casts Banishing Light; its trigger targets Lab Dragon', 'With that on the stack, Opp sacrifices Caustic Caterpillar to destroy Banishing Light; then everything resolves'],
    seats: [{ hand: ['Journey to Nowhere', 'Banishing Light'] }, { battlefield: ['Lab Ox', 'Caustic Caterpillar'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Cathar Commando'] }],
    play: (s) => {
      s.choose(0, 'Lab Ox'); s.casts('Journey to Nowhere'); s.resolve(); s.activate('Cathar Commando', 0, 3, { at: 'Journey to Nowhere' }); s.resolve(); s.mark('Journey gone'); s.all_();
      s.choose(0, 'Lab Dragon'); s.casts('Banishing Light'); s.resolve(); s.activate('Caustic Caterpillar', 0, 1, { at: 'Banishing Light' }); s.resolve(); s.mark('Light gone'); s.all_();
    },
    facts: [
      { ask: 'How many abilities are on the stack once Journey to Nowhere has been destroyed?', be: 2, rule: '603.6c', at: 'Journey gone', see: (s) => s.stack().length },
      { ask: 'Where is Lab Ox at the end?', be: 'Opp exile', rule: '113.7a', see: (s) => s.where('Lab Ox') },
      { ask: 'How many abilities are on the stack once Banishing Light has been destroyed?', be: 1, rule: '610.3', at: 'Light gone', see: (s) => s.stack().length },
      { ask: 'Where is Lab Dragon at the end?', be: 'Cara battlefield', rule: '610.3b', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-TR-19', seam: 'triggers × a phased-out watcher and what is attached to it',
    setup: "You: Zulaport Cutthroat; Lab Wrath in hand. Opp: Blood Artist with Lab Blade attached, Lab Bear; Galadriel's Dismissal in hand. Cara: Lab Ox. Everybody at 40.",
    steps: ['You casts Lab Wrath', "In response Opp casts Galadriel's Dismissal, not kicked, on Blood Artist", 'Everything resolves', "The game goes on to Opp's main phase"],
    seats: [{ battlefield: ['Zulaport Cutthroat'], hand: ['Lab Wrath'] }, { battlefield: ['Blood Artist', 'Lab Blade', 'Lab Bear'], hand: ["Galadriel's Dismissal"] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.attached('Lab Blade', 'Blood Artist', 1); s.casts('Lab Wrath'); s.casts("Galadriel's Dismissal", 1, { at: 'Blood Artist' }); s.all_(); s.mark('wrath done'); s.turnOf(1, 'main1'); },
    facts: [
      { ask: "Opp's life after everything has resolved", be: 39, rule: '702.26b', at: 'wrath done', see: (s) => s.life(1) },
      { ask: "You's life after everything has resolved", be: 41, rule: '603.10a', at: 'wrath done', see: (s) => s.life(0) },
      { ask: "Power and toughness of Blood Artist in Opp's main phase", be: '1/2', rule: '702.26g', see: (s) => s.pt('Blood Artist') },
      { ask: "What is Lab Blade attached to in Opp's main phase?", be: 'Blood Artist', rule: '702.26g', see: (s) => s.onto('Lab Blade') },
      { ask: 'Where is Lab Bear?', be: 'Opp graveyard', rule: '700.4', see: (s) => s.where('Lab Bear') },
    ],
  },
  {
    id: 'S-TR-20', seam: 'triggers × delayed sacrifice × a phased-out token',
    setup: "You: Lagomos, Hand of Hatred; Galadriel's Dismissal in hand. Opp: Blood Artist. Cara: nothing. Everybody at 40.",
    steps: ["At the beginning of You's combat Lagomos makes an Elemental", 'You attacks Opp with the Elemental; no blocks; damage', "In the second main phase You casts Galadriel's Dismissal, not kicked, on the Elemental", "The game goes on through You's end step and the other turns to You's next first main phase"],
    seats: [{ battlefield: ['Lagomos, Hand of Hatred'], hand: ["Galadriel's Dismissal"] }, { battlefield: ['Blood Artist'] }, {}],
    play: (s) => { s.attacks(['Elemental'], 1); s.blocks(); s.damage(); s.mark('fought'); s.casts("Galadriel's Dismissal", 0, { at: 'Elemental' }); s.all_(); s.turnOf(0, 'main1'); },
    facts: [
      { ask: "Opp's life after combat", be: 38, rule: '510.2', at: 'fought', see: (s) => s.life(1) },
      { ask: "How many Elemental tokens does You control in You's next first main phase?", be: 1, rule: '702.26b', see: (s) => s.count('Elemental', 0) },
      { ask: 'Is it tapped then?', be: false, rule: '502.1', see: (s) => s.tapped('Elemental', 0) },
      { ask: "Opp's life then", be: 38, rule: '702.26d', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-TR-21', seam: 'triggers × control changed × sacrifice as cost',
    setup: 'You: Lab Bear; Mark of Mutiny and Village Rites in hand. Opp: Solemn Simulacrum, empty hand. Cara: Fecundity, empty hand.',
    steps: ['You casts Mark of Mutiny on Solemn Simulacrum and it resolves', 'You casts Village Rites, sacrificing Solemn Simulacrum', 'Everything resolves; anybody who may draw a card does'],
    seats: [{ battlefield: ['Lab Bear'], hand: ['Mark of Mutiny', 'Village Rites'] }, { battlefield: ['Solemn Simulacrum'] }, { battlefield: ['Fecundity'] }],
    play: (s) => { s.casts('Mark of Mutiny', 0, { at: 'Solemn Simulacrum' }); s.all_(); s.choose(0, 'Solemn Simulacrum'); s.casts('Village Rites'); s.mark('Rites cast'); s.all_(); },
    facts: [
      { ask: 'Sources of what is on the stack once Village Rites is cast, bottom first', be: ['Village Rites', 'Solemn Simulacrum', 'Fecundity'], rule: '603.3b', at: 'Rites cast', see: (s) => s.stack() },
      { ask: 'Where is Solemn Simulacrum at the end?', be: 'Opp graveyard', rule: '108.3', see: (s) => s.where('Solemn Simulacrum') },
      { ask: "How many cards are in You's hand at the end?", be: 4, rule: '603.3a', see: (s) => s.handSize(0) },
      { ask: "How many cards are in Opp's hand at the end?", be: 0, rule: '603.3a', see: (s) => s.handSize(1) },
      { ask: 'How many times was Opp asked whether to draw?', be: 0, rule: '603.3a', see: (s) => s.askedOf(1, { kind: 'may' }).length },
    ],
  },
  {
    id: 'S-TR-22', seam: 'triggers × several creatures leaving and entering together',
    setup: 'You: Corpse Knight, Elas il-Kor, Sadistic Pilgrim, Lab Bear; Eerie Interlude in hand. Opp: Essence Warden. Cara: Soulherder. Everybody at 40.',
    steps: ['You casts Eerie Interlude on all three of You\'s creatures and it resolves', "The game goes to You's end step; everything resolves"],
    seats: [{ battlefield: ['Corpse Knight', 'Elas il-Kor, Sadistic Pilgrim', 'Lab Bear'], hand: ['Eerie Interlude'] }, { battlefield: ['Essence Warden'] }, { battlefield: ['Soulherder'] }],
    play: (s) => { s.choose(0, 'Corpse Knight', 'Elas il-Kor, Sadistic Pilgrim', 'Lab Bear'); s.casts('Eerie Interlude'); s.all_(); s.mark('exiled'); s.go('main2'); s.pass(3); s.all_(); },
    facts: [
      { ask: 'Power and toughness of Soulherder once Eerie Interlude has resolved', be: '4/4', rule: '603.2c', at: 'exiled', see: (s) => s.pt('Soulherder') },
      { ask: "Opp's life once Eerie Interlude has resolved", be: 40, rule: '700.4', at: 'exiled', see: (s) => s.life(1) },
      { ask: "You's life at the end", be: 42, rule: '603.6a', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 41, rule: '603.6a', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 38, rule: '603.6a', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-23', seam: 'triggers × an extra-trigger effect entering together with what it doubles',
    setup: 'You: Starfield Vocalist, Wall of Omens, Impact Tremors; Displace as the only card in hand. Opp: nothing. Cara: Essence Warden. Everybody at 40.',
    steps: ['You casts Displace on Starfield Vocalist and Wall of Omens', 'Everything resolves'],
    seats: [{ battlefield: ['Starfield Vocalist', 'Wall of Omens', 'Impact Tremors'], hand: ['Displace'] }, {}, { battlefield: ['Essence Warden'] }],
    play: (s) => { s.choose(0, 'Starfield Vocalist', 'Wall of Omens'); s.casts('Displace'); s.resolve(); s.mark('both back'); s.all_(); },
    facts: [
      { ask: 'How many abilities are on the stack once both creatures have returned?', be: 8, rule: '603.2d', at: 'both back', see: (s) => s.stack().length },
      { ask: "How many cards are in You's hand at the end?", be: 2, rule: '603.2d', see: (s) => s.handSize(0) },
      { ask: "Opp's life at the end", be: 36, rule: '603.2d', see: (s) => s.life(1) },
      { ask: "Cara's life at the end", be: 38, rule: '603.2d', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-24', seam: 'triggers × copy of a source already gone × once each turn × token doubling',
    setup: 'You: Scute Swarm, Parallel Lives, six Forests; Harrow in hand. Opp: Lab Kill in hand. Cara: Kambal, Profiteering Mayor. Everybody at 40.',
    steps: ['You casts Harrow, sacrificing a Forest, and finds two Forests', "With Scute Swarm's triggers on the stack, Opp casts Lab Kill on Scute Swarm and it resolves", 'Everything resolves'],
    seats: [{ battlefield: ['Scute Swarm', 'Parallel Lives', ...n(6, 'Forest')], hand: ['Harrow'] }, { hand: ['Lab Kill'] }, { battlefield: ['Kambal, Profiteering Mayor'] }],
    play: (s) => { s.choose(0, 'Forest'); s.choose(0, 'Forest', 'Forest'); s.casts('Harrow'); s.resolve(); s.mark('lands in'); s.casts('Lab Kill', 1, { at: 'Scute Swarm' }); s.all_(); },
    facts: [
      { ask: 'How many abilities are on the stack once Harrow has resolved?', be: 2, rule: '603.2c', at: 'lands in', see: (s) => s.stack().length },
      { ask: 'How many permanents named Scute Swarm does You control at the end?', be: 4, rule: '608.2h', see: (s) => s.count('Scute Swarm', 0) },
      { ask: 'How many permanents named Scute Swarm does Cara control at the end?', be: 2, rule: '603.2', see: (s) => s.count('Scute Swarm', 2) },
      { ask: "Cara's life at the end", be: 41, rule: '603.2c', see: (s) => s.life(2) },
      { ask: "Opp's life at the end", be: 39, rule: '603.2c', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-TR-25', seam: 'triggers × copies × "only once each turn" on each copy',
    setup: 'You: Orthion, Hero of Lavabrink and Elvish Warmaster. Opp: Kambal, Profiteering Mayor. Cara: nothing. Everybody at 40.',
    steps: ["You activates Orthion's first ability on Elvish Warmaster", 'Everything resolves'],
    seats: [{ battlefield: ['Orthion, Hero of Lavabrink', 'Elvish Warmaster'] }, { battlefield: ['Kambal, Profiteering Mayor'] }, {}],
    play: (s) => { s.activate('Orthion, Hero of Lavabrink', 0, 0, { at: 'Elvish Warmaster' }); s.resolve(); s.mark('token in'); s.all_(); },
    facts: [
      { ask: 'Sources of what is on the stack once the token has entered, bottom first', be: ['Elvish Warmaster', 'Kambal, Profiteering Mayor'], rule: '603.3b', at: 'token in', see: (s) => s.stack() },
      { ask: 'How many Elf Warrior tokens (1/1) does You control at the end?', be: 2, rule: '707.2', see: (s) => s.count('Elf Warrior', 0) },
      { ask: 'How many permanents named Elvish Warmaster does Opp control at the end?', be: 1, rule: '603.2', see: (s) => s.count('Elvish Warmaster', 1) },
      { ask: 'How many Elf Warrior tokens (1/1) does Opp control at the end?', be: 0, rule: '603.2', see: (s) => s.count('Elf Warrior', 1) },
      { ask: "You's life at the end", be: 39, rule: '603.2', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 41, rule: '603.2', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-TR-26', seam: 'triggers × "for the first time each turn" × discards paid as costs',
    setup: 'You: Rielle, the Everwise and Glint-Horn Buccaneer; Cathartic Reunion, Grab the Prize, Lab Bolt, Lab Rite, Lab Bear in hand. Opp and Cara: nothing. Everybody at 40.',
    steps: ['You casts Cathartic Reunion, discarding Lab Bolt and Lab Rite; everything resolves', 'You casts Grab the Prize, discarding Lab Bear; everything resolves'],
    seats: [{ battlefield: ['Rielle, the Everwise', 'Glint-Horn Buccaneer'], hand: ['Cathartic Reunion', 'Grab the Prize', 'Lab Bolt', 'Lab Rite', 'Lab Bear'] }, {}, {}],
    play: (s) => {
      s.choose(0, 'Lab Bolt', 'Lab Rite'); s.casts('Cathartic Reunion'); s.mark('Reunion cast'); s.all_(); s.mark('Reunion done');
      s.choose(0, 'Lab Bear'); s.casts('Grab the Prize'); s.mark('Prize cast'); s.all_();
    },
    facts: [
      { ask: 'How many objects are on the stack once Cathartic Reunion is cast and what triggered was put there?', be: 4, rule: '603.2c', at: 'Reunion cast', see: (s) => s.stack().length },
      { ask: "How many cards are in You's hand once all of that has resolved?", be: 7, rule: '603.2', at: 'Reunion done', see: (s) => s.handSize(0) },
      { ask: 'How many objects are on the stack once Grab the Prize is cast and what triggered was put there?', be: 2, rule: '603.2', at: 'Prize cast', see: (s) => s.stack().length },
      { ask: "How many cards are in You's hand at the end?", be: 7, rule: '603.2', see: (s) => s.handSize(0) },
      { ask: "Cara's life at the end", be: 35, rule: '603.2c', see: (s) => s.life(2) },
      { ask: 'Power and toughness of Rielle at the end', be: '4/3', rule: '613.1', see: (s) => s.pt('Rielle, the Everwise') },
    ],
  },
  {
    id: 'S-TR-27', seam: 'triggers × Sagas × a counter doubler: entering against the turn-based counter',
    setup: 'You: Doubling Season, Lab Bear; The First Iroan Games as the only card in hand. Opp and Cara: nothing.',
    steps: ['You casts The First Iroan Games; it enters', 'If its second chapter needs a target, it is Lab Bear; everything resolves', "The game goes on to You's next first main phase; everything resolves"],
    seats: [{ battlefield: ['Doubling Season', 'Lab Bear'], hand: ['The First Iroan Games'] }, {}, {}],
    play: (s) => { s.choose(0, 'Lab Bear'); s.casts('The First Iroan Games'); s.resolve(); s.mark('entered'); s.all_(); s.mark('resolved'); s.turnOf(0, 'main1'); s.all_(); },
    facts: [
      { ask: 'How many lore counters are on The First Iroan Games when it has entered?', be: 2, rule: '715.3a', at: 'entered', see: (s) => s.counter('The First Iroan Games', 'lore') },
      { ask: 'How many abilities are on the stack then?', be: 2, rule: '715.2b', at: 'entered', see: (s) => s.stack().length },
      { ask: 'How many Human Soldier tokens does You control after they resolve?', be: 2, rule: '614.1', at: 'resolved', see: (s) => s.count('Human Soldier', 0) },
      { ask: 'Power and toughness of Lab Bear after they resolve', be: '8/8', rule: '614.1', at: 'resolved', see: (s) => s.pt('Lab Bear') },
      { ask: "How many lore counters are on it in You's next main phase?", be: 3, rule: '715.3c', see: (s) => s.counter('The First Iroan Games', 'lore') },
      { ask: "How many cards are in You's hand then?", be: 3, rule: '608.2h', see: (s) => s.handSize(0) },
    ],
  },
  {
    id: 'S-TR-28', seam: 'triggers × Sagas × an opponent who halves counters',
    setup: 'You: The Birth of Meletis as the only card in hand; the top cards of the library are Lab Bear, then Plains. Opp: Vorinclex, Monstrous Raider. Cara: Lab Kill in hand.',
    steps: ['You casts The Birth of Meletis; everything resolves', 'Cara casts Lab Kill on Vorinclex and it resolves', "The game goes on to You's next first main phase (You draws Lab Bear on the way); You searches for the Plains if a search is made; everything resolves"],
    seats: [{ hand: ['The Birth of Meletis'], library: ['Lab Bear', 'Plains'] }, { battlefield: ['Vorinclex, Monstrous Raider'] }, { hand: ['Lab Kill'] }],
    play: (s) => { s.choose(0, 'Plains'); s.casts('The Birth of Meletis'); s.resolve(); s.mark('entered'); s.all_(); s.casts('Lab Kill', 2, { at: 'Vorinclex, Monstrous Raider' }); s.all_(); s.mark('killed'); s.turnOf(0, 'main1'); s.all_(); },
    facts: [
      { ask: 'How many lore counters are on The Birth of Meletis when it has entered?', be: 0, rule: '122.6a', at: 'entered', see: (s) => s.counter('The Birth of Meletis', 'lore') },
      { ask: 'How many abilities are on the stack then?', be: 0, rule: '603.2g', at: 'entered', see: (s) => s.stack().length },
      { ask: 'Where is The Birth of Meletis after Vorinclex is gone?', be: 'You battlefield', rule: '704.5s', at: 'killed', see: (s) => s.where('The Birth of Meletis') },
      { ask: "How many lore counters are on it in You's next main phase?", be: 1, rule: '715.3c', see: (s) => s.counter('The Birth of Meletis', 'lore') },
      { ask: 'Where is the Plains at the end?', be: 'You hand', rule: '715.2b', see: (s) => s.where('Plains') },
    ],
  },
  {
    id: 'S-TR-29', seam: 'triggers × Sagas × proliferate × a counter removed with the last chapter on the stack',
    setup: 'You: The Birth of Meletis with 2 lore counters, Cankerbloom. Opp: nothing. Cara: Thrull Parasite. Everybody at 40.',
    steps: ['You activates Cankerbloom, sacrificing it, choosing proliferate, and gives The Birth of Meletis a counter', 'With what that triggered on the stack, Cara activates Thrull Parasite (paying 2 life) to remove a lore counter from The Birth of Meletis', 'Everything resolves', "The game goes on to You's next first main phase; everything resolves"],
    seats: [{ battlefield: ['The Birth of Meletis', 'Cankerbloom'] }, {}, { battlefield: ['Thrull Parasite'] }],
    play: (s) => {
      s.counters('The Birth of Meletis', 'lore', 2); s.modes(0, 2); s.choose(0, 'The Birth of Meletis'); s.activate('Cankerbloom'); s.resolve(); s.mark('proliferated');
      s.activate('Thrull Parasite', 0, 2, { at: 'The Birth of Meletis' }); s.all_(); s.mark('resolved'); s.turnOf(0, 'main1'); s.all_();
    },
    facts: [
      { ask: 'Where is The Birth of Meletis right after the proliferation?', be: 'You battlefield', rule: '715.4', at: 'proliferated', see: (s) => s.where('The Birth of Meletis') },
      { ask: "You's life after everything has resolved this turn", be: 42, rule: '113.7a', at: 'resolved', see: (s) => s.life(0) },
      { ask: 'How many lore counters are on The Birth of Meletis then?', be: 2, rule: '715.4', at: 'resolved', see: (s) => s.counter('The Birth of Meletis', 'lore') },
      { ask: "You's life at the end", be: 44, rule: '715.2b', see: (s) => s.life(0) },
      { ask: 'Where is The Birth of Meletis at the end?', be: 'You graveyard', rule: '715.4', see: (s) => s.where('The Birth of Meletis') },
      { ask: "Cara's life at the end", be: 38, rule: '602.2b', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-30', seam: 'triggers × Sagas × a copied chapter × a new object',
    setup: 'You: Fable of the Mirror-Breaker with 2 lore counters, Cankerbloom, Strionic Resonator, Impact Tremors. Opp: nothing. Cara: Soulherder. Everybody at 40.',
    steps: ['You activates Cankerbloom, sacrificing it, choosing proliferate, and gives the Saga a counter', "With the Saga's trigger on the stack, You activates Strionic Resonator on it", 'Everything resolves'],
    seats: [{ battlefield: ['Fable of the Mirror-Breaker', 'Cankerbloom', 'Strionic Resonator', 'Impact Tremors'] }, {}, { battlefield: ['Soulherder'] }],
    play: (s) => {
      s.counters('Fable of the Mirror-Breaker', 'lore', 2); s.modes(0, 2); s.choose(0, 'Fable of the Mirror-Breaker'); s.activate('Cankerbloom'); s.resolve(); s.mark('proliferated');
      s.activate('Strionic Resonator'); s.resolve(); s.mark('copied'); s.all_();
    },
    facts: [
      { ask: 'How many abilities are on the stack after the proliferation?', be: 1, rule: '715.2b', at: 'proliferated', see: (s) => s.stack().length },
      { ask: "How many are on the stack once Strionic Resonator's ability has resolved?", be: 2, rule: '707.10', at: 'copied', see: (s) => s.stack().length },
      { ask: 'Power and toughness of Reflection of Kiki-Jiki at the end', be: '2/2', rule: '400.7', see: (s) => s.pt('Reflection of Kiki-Jiki') },
      { ask: "Opp's life at the end", be: 39, rule: '400.7', see: (s) => s.life(1) },
      { ask: 'Power and toughness of Soulherder at the end', be: '1/1', rule: '603.10a', see: (s) => s.pt('Soulherder') },
    ],
  },
  {
    id: 'S-TR-31', seam: 'triggers × a creature Saga × a token copy × the end-step sacrifice',
    setup: 'You: Orthion, Hero of Lavabrink, Summon: Titan with 2 lore counters, two Forests; empty graveyard. Opp: Blood Artist. Cara: nothing. Everybody at 40.',
    steps: ["You activates Orthion's first ability on Summon: Titan; everything resolves", "The game goes on to You's next first main phase", 'If a target is needed for a chapter, it is Orthion; everything resolves', 'Blood Artist always targets Cara'],
    seats: [{ battlefield: ['Orthion, Hero of Lavabrink', 'Summon: Titan', 'Forest', 'Forest'] }, { battlefield: ['Blood Artist'] }, {}],
    play: (s) => {
      s.counters('Summon: Titan', 'lore', 2); s.choose(1, 'Cara'); s.choose(1, 'Cara'); s.activate('Orthion, Hero of Lavabrink', 0, 0, { at: 'Summon: Titan' }); s.all_(); s.mark('copied');
      s.choose(0, 'Orthion, Hero of Lavabrink'); s.turnOf(0, 'main1'); s.all_();
    },
    facts: [
      { ask: 'Lore counters on the two permanents named Summon: Titan after the ability has resolved, smaller number first', be: [1, 2], rule: '707.2', at: 'copied', see: (s) => s.perms('Summon: Titan', 0).map((i) => (s as any).t.cards[i].counters.lore ?? 0).sort() },
      { ask: "How many cards are in You's graveyard then?", be: 5, rule: '715.2b', at: 'copied', see: (s) => cards(s, 0, 'graveyard') },
      { ask: "Power and toughness of Orthion at the end (You's next main phase)", be: '5/5', rule: '715.3c', see: (s) => s.pt('Orthion, Hero of Lavabrink') },
      { ask: 'Where is Summon: Titan at the end?', be: 'You graveyard', rule: '715.4', see: (s) => s.where('Summon: Titan') },
      { ask: "Opp's life at the end", be: 42, rule: '700.4', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-TR-32', seam: 'triggers × Sagas × when the sacrifice happens × a watcher the last chapter brings in',
    setup: "You: The Eldest Reborn with 2 lore counters, Cankerbloom. Opp: Starfield Mystic in the graveyard. Cara: Lab Dragon in the graveyard.",
    steps: ['You activates Cankerbloom, sacrificing it, choosing proliferate, and gives The Eldest Reborn a counter', 'Its trigger targets Starfield Mystic', 'Everything resolves'],
    seats: [{ battlefield: ['The Eldest Reborn', 'Cankerbloom'] }, { graveyard: ['Starfield Mystic'] }, { graveyard: ['Lab Dragon'] }],
    play: (s) => { s.counters('The Eldest Reborn', 'lore', 2); s.modes(0, 2); s.choose(0, 'The Eldest Reborn'); s.choose(0, 'Starfield Mystic'); s.activate('Cankerbloom'); s.resolve(); s.mark('proliferated'); s.all_(); },
    facts: [
      { ask: "Was You offered Cankerbloom and Lab Dragon as targets of the Saga's trigger?", be: true, rule: '603.3d', see: (s) => s.askedOf(0, { offers: ['Cankerbloom', 'Lab Dragon', 'Starfield Mystic'] }).length > 0 },
      { ask: 'Where is The Eldest Reborn while its trigger is on the stack?', be: 'You battlefield', rule: '715.4', at: 'proliferated', see: (s) => s.where('The Eldest Reborn') },
      { ask: 'Who controls Starfield Mystic at the end?', be: 'You', rule: '110.2', see: (s) => s.controller('Starfield Mystic') },
      { ask: 'Power and toughness of Starfield Mystic at the end', be: '3/3', rule: '715.4', see: (s) => s.pt('Starfield Mystic') },
      { ask: 'Where is The Eldest Reborn at the end?', be: 'You graveyard', rule: '715.4', see: (s) => s.where('The Eldest Reborn') },
    ],
  },
  {
    id: 'S-TR-33', seam: 'triggers × the cleanup step, more than once',
    setup: 'You: Rielle, the Everwise and Glint-Horn Buccaneer; nine Lab Bears in hand. Opp: nothing. Cara: Waste Not. Everybody at 40.',
    steps: ['You does nothing and the turn ends', 'Whenever You has to discard to hand size, Lab Bears are discarded', "The game goes on to Opp's first main phase"],
    seats: [{ battlefield: ['Rielle, the Everwise', 'Glint-Horn Buccaneer'], hand: n(9, 'Lab Bear') }, {}, { battlefield: ['Waste Not'] }],
    play: (s) => { s.choose(0, 'Lab Bear', 'Lab Bear'); s.choose(0, 'Lab Bear', 'Lab Bear'); s.turnOf(1, 'main1'); },
    facts: [
      { ask: "How many cards are in You's hand in Opp's main phase?", be: 7, rule: '514.3a', see: (s) => s.handSize(0) },
      { ask: "How many cards are in You's graveyard?", be: 4, rule: '514.3a', see: (s) => cards(s, 0, 'graveyard') },
      { ask: "Opp's life", be: 36, rule: '514.3a', see: (s) => s.life(1) },
      { ask: 'How many Zombie tokens does Cara control?', be: 4, rule: '514.3a', see: (s) => s.count('Zombie', 2) },
    ],
  },
  {
    id: 'S-TR-34', seam: 'triggers × one of two targets gone × a number read on resolution',
    setup: "You: The Brothers' War with 2 lore counters, Cankerbloom, Lab Relic, Strionic Resonator, Mind Stone. Opp: Lab Ox, Lab Bounce in hand. Cara: Cathar Commando. Dani: nothing. Everybody at 40.",
    steps: ["You activates Cankerbloom, sacrificing it, choosing proliferate, and gives The Brothers' War a counter", 'Its trigger targets Lab Ox and Dani', 'With it on the stack, Opp casts Lab Bounce on Lab Ox and Cara sacrifices Cathar Commando to destroy Lab Relic', 'Everything resolves'],
    seats: [{ battlefield: ["The Brothers' War", 'Cankerbloom', 'Lab Relic', 'Strionic Resonator', 'Mind Stone'] }, { battlefield: ['Lab Ox'], hand: ['Lab Bounce'] }, { battlefield: ['Cathar Commando'] }, {}],
    play: (s) => {
      s.counters("The Brothers' War", 'lore', 2); s.modes(0, 2); s.choose(0, "The Brothers' War"); s.activate('Cankerbloom'); s.choose(0, 'Lab Ox'); s.choose(0, 'Dani'); s.resolve(); s.mark('proliferated');
      s.casts('Lab Bounce', 1, { at: 'Lab Ox' }); s.activate('Cathar Commando', 0, 2, { at: 'Lab Relic' }); s.all_();
    },
    facts: [
      { ask: 'How many abilities are on the stack after the proliferation?', be: 1, rule: '715.2b', at: 'proliferated', see: (s) => s.stack().length },
      { ask: "Dani's life at the end", be: 38, rule: '608.2h', see: (s) => s.life(3) },
      { ask: "Opp's life at the end", be: 40, rule: '608.2b', see: (s) => s.life(1) },
      { ask: 'Where is Lab Ox at the end?', be: 'Opp hand', rule: '608.2b', see: (s) => s.where('Lab Ox') },
      { ask: "Where is The Brothers' War at the end?", be: 'You graveyard', rule: '715.4', see: (s) => s.where("The Brothers' War") },
    ],
  },
  {
    id: 'S-TR-35', seam: 'triggers × "one or more leave" × phasing out × leaving with the watcher',
    setup: 'You: Dour Port-Mage, Lab Bear, Lab Ox; Guardian of Faith and Eerie Interlude in hand. Opp: Essence Warden. Cara: nothing. Everybody at 40.',
    steps: ["You casts Guardian of Faith; its trigger targets only Lab Ox; everything resolves", 'You casts Eerie Interlude on Dour Port-Mage and Lab Bear; everything resolves', "The game goes to You's end step; everything resolves", "The game goes on to You's next first main phase"],
    seats: [{ battlefield: ['Dour Port-Mage', 'Lab Bear', 'Lab Ox'], hand: ['Guardian of Faith', 'Eerie Interlude'] }, { battlefield: ['Essence Warden'] }, {}],
    play: (s) => {
      s.choose(0, 'Lab Ox'); s.casts('Guardian of Faith'); s.all_(); s.mark('phased'); s.choose(0, 'Dour Port-Mage', 'Lab Bear'); s.casts('Eerie Interlude'); s.all_(); s.mark('exiled');
      s.go('main2'); s.pass(3); s.all_(); s.mark('end step'); s.turnOf(0, 'main1');
    },
    facts: [
      { ask: "How many cards are in You's hand once Guardian of Faith's trigger has resolved?", be: 1, rule: '702.26d', at: 'phased', see: (s) => s.handSize(0) },
      { ask: "How many cards are in You's hand once Eerie Interlude and what it triggered have resolved?", be: 1, rule: '603.10a', at: 'exiled', see: (s) => s.handSize(0) },
      { ask: "Opp's life once the end step's triggers have resolved", be: 43, rule: '603.6a', at: 'end step', see: (s) => s.life(1) },
      { ask: "Opp's life in You's next main phase", be: 43, rule: '702.26d', see: (s) => s.life(1) },
      { ask: "Where is Lab Ox in You's next main phase?", be: 'You battlefield', rule: '502.1', see: (s) => s.where('Lab Ox') },
    ],
  },
  {
    id: 'S-TR-36', seam: 'triggers × leaving together × returning face down as lands × landfall',
    setup: 'You: Yedora, Grave Gardener, Lab Bear, Lab Ox, Chocobo Racetrack; Lab Wrath in hand. Opp: Lab Dragon. Cara: nothing.',
    steps: ['You casts Lab Wrath and it resolves', 'You returns every card that Yedora allows', 'Everything resolves'],
    seats: [{ battlefield: ['Yedora, Grave Gardener', 'Lab Bear', 'Lab Ox', 'Chocobo Racetrack'], hand: ['Lab Wrath'] }, { battlefield: ['Lab Dragon'] }, {}],
    play: (s) => { s.yes(0); s.yes(0); s.casts('Lab Wrath'); s.resolve(); s.mark('wrath done'); s.all_(); },
    facts: [
      { ask: 'How many abilities are on the stack after Lab Wrath has resolved?', be: 2, rule: '603.10a', at: 'wrath done', see: (s) => s.stack().length },
      { ask: 'Where is Lab Bear at the end?', be: 'You battlefield', rule: '603.6', see: (s) => s.where('Lab Bear') },
      { ask: 'Is Lab Bear a creature at the end?', be: false, rule: '708.2a', see: (s) => s.types('Lab Bear').includes('Creature') },
      { ask: 'How many Bird tokens does You control at the end?', be: 2, rule: '603.6a', see: (s) => s.count('Bird', 0) },
      { ask: 'Where is Yedora at the end?', be: 'You graveyard', rule: '603.10a', see: (s) => s.where('Yedora, Grave Gardener') },
    ],
  },
  {
    id: 'S-TR-37', seam: 'triggers × a commander moved to the command zone before they resolve',
    setup: "You: Kokusho, the Evening Star, You's commander, on the battlefield; Malakir Rebirth in hand. Opp and Cara: nothing. Dani: Lab Kill in hand. Everybody at 40.",
    steps: ['You casts Malakir Rebirth on Kokusho and it resolves', 'Dani casts Lab Kill on Kokusho and it resolves', 'You puts Kokusho into the command zone as soon as that is allowed', 'Everything resolves'],
    seats: [{ command: ['Kokusho, the Evening Star'], hand: ['Malakir Rebirth'] }, {}, {}, { hand: ['Lab Kill'] }],
    play: (s) => { s.bring('Kokusho, the Evening Star'); s.casts('Malakir Rebirth', 0, { at: 'Kokusho, the Evening Star' }); s.all_(); s.yes(0); s.casts('Lab Kill', 3, { at: 'Kokusho, the Evening Star' }); s.resolve(); s.mark('it died'); s.all_(); },
    facts: [
      { ask: 'How many abilities are on the stack once Kokusho has died?', be: 2, rule: '603.6c', at: 'it died', see: (s) => s.stack().length },
      { ask: 'Where is Kokusho then?', be: 'You command', rule: '903.9a', at: 'it died', see: (s) => s.where('Kokusho, the Evening Star') },
      { ask: 'Where is Kokusho at the end?', be: 'You command', rule: '603.6', see: (s) => s.where('Kokusho, the Evening Star') },
      { ask: "You's life at the end", be: 53, rule: '113.7a', see: (s) => s.life(0) },
      { ask: "Dani's life at the end", be: 35, rule: '113.7a', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-TR-38', seam: 'triggers × last known power and counters × state-based actions',
    setup: 'You: Packsong Pup with two +1/+1 counters and Lab Blade attached, Hangarback Walker with two +1/+1 counters; The Meathook Massacre in hand. Opp: Lab Dragon. Cara: Lab Elf. Everybody at 40.',
    steps: ['You casts The Meathook Massacre with X = 4', 'Everything resolves'],
    seats: [{ battlefield: ['Packsong Pup', 'Lab Blade', 'Hangarback Walker'], hand: ['The Meathook Massacre'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Elf'] }],
    play: (s) => { s.counters('Hangarback Walker', '+1/+1', 2); s.counters('Packsong Pup', '+1/+1', 2); s.attached('Lab Blade', 'Packsong Pup'); s.casts('The Meathook Massacre', 0, { x: 4 }); s.all_(); },
    facts: [
      { ask: "You's life at the end", be: 41, rule: '608.2h', see: (s) => s.life(0) },
      { ask: "Opp's life at the end", be: 38, rule: '603.2c', see: (s) => s.life(1) },
      { ask: 'How many Thopter tokens does You control at the end?', be: 2, rule: '608.2h', see: (s) => s.count('Thopter', 0) },
      { ask: 'Power and toughness of a Thopter token', be: '1/1', rule: '611.2c', see: (s) => s.pt('Thopter') },
      { ask: 'Power and toughness of Lab Dragon at the end', be: '1/1', rule: '611.2c', see: (s) => s.pt('Lab Dragon') },
    ],
  },
  {
    id: 'S-TR-39', seam: 'triggers × cards that would go to a graveyard exiled instead × tokens × leaving together',
    setup: 'You: Zulaport Cutthroat; Burn Down the House and Lab Wrath in hand. Opp: Dauthi Voidwalker. Cara: Lab Bear. Everybody at 40.',
    steps: ['You casts Burn Down the House, choosing the three Devils; it resolves', 'You casts Lab Wrath and it resolves', 'Every Devil trigger targets Cara; everything resolves'],
    seats: [{ battlefield: ['Zulaport Cutthroat'], hand: ['Burn Down the House', 'Lab Wrath'] }, { battlefield: ['Dauthi Voidwalker'] }, { battlefield: ['Lab Bear'] }],
    play: (s) => { s.modes(0, 1); s.casts('Burn Down the House'); s.all_(); for (let i = 0; i < 3; i++) s.choose(0, 'Cara'); s.casts('Lab Wrath'); s.resolve(); s.mark('wrath done'); s.all_(); },
    facts: [
      { ask: 'How many abilities are on the stack after Lab Wrath has resolved?', be: 6, rule: '603.10a', at: 'wrath done', see: (s) => s.stack().length },
      { ask: 'Where is Zulaport Cutthroat at the end?', be: 'You exile', rule: '603.2g', see: (s) => s.where('Zulaport Cutthroat') },
      { ask: 'Where is Lab Bear at the end?', be: 'Cara exile', rule: '603.2g', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Dauthi Voidwalker at the end?', be: 'Opp graveyard', rule: '700.4', see: (s) => s.where('Dauthi Voidwalker') },
      { ask: "You's life at the end", be: 43, rule: '700.4', see: (s) => s.life(0) },
      { ask: "Cara's life at the end", be: 34, rule: '700.4', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-TR-40', seam: 'triggers × an extra-trigger effect × "when you do"',
    setup: 'You: Inti, Seneschal of the Sun, Annie Joins Up, Lab Bear; Lab Bolt and Lab Rite in hand. Opp and Cara: nothing. Everybody at 40.',
    steps: ['You attacks Opp with Lab Bear and Cara with Inti', "Each time Inti's attack trigger resolves You discards a card (Lab Bolt, then Lab Rite); each time a target is needed it is Lab Bear", 'No blocks; damage'],
    seats: [{ battlefield: ['Inti, Seneschal of the Sun', 'Annie Joins Up', 'Lab Bear'], hand: ['Lab Bolt', 'Lab Rite'] }, {}, {}],
    play: (s) => {
      s.yes(0); s.yes(0); s.choose(0, 'Lab Bolt'); s.choose(0, 'Lab Rite'); s.choose(0, 'Lab Bear'); s.choose(0, 'Lab Bear');
      s.attacks([['Lab Bear', 1], ['Inti, Seneschal of the Sun', 2]]); s.blocks(); s.damage();
    },
    facts: [
      { ask: "How many cards are in You's hand after combat?", be: 0, rule: '603.2d', see: (s) => s.handSize(0) },
      { ask: 'How many +1/+1 counters are on Lab Bear after combat?', be: 2, rule: '603.2d', see: (s) => s.counter('Lab Bear', '+1/+1') },
      { ask: "How many cards are in You's exile after combat?", be: 4, rule: '603.2d', see: (s) => cards(s, 0, 'exile') },
      { ask: "Opp's life after combat", be: 36, rule: '510.2', see: (s) => s.life(1) },
      { ask: "Cara's life after combat", be: 38, rule: '510.2', see: (s) => s.life(2) },
    ],
  },
]);
