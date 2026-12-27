import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
const lives = (...seats: number[]) => (s: Seam) => seats.map((x) => s.life(x as never));
/** Untapped permanents with this name a seat controls. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !(s as any).t.cards[i].tapped).length;
const grave = (s: Seam, seat: number): number => (s as any).t.players[seat].zones.graveyard.length;
/** How many permanents of this name and seat have the keyword. */
const withWord = (s: Seam, seat: number, name: string, word: string): number => s.perms(name, seat as never).filter((i) => (s as any).chars(i).keywords.some((k: string) => k.toLowerCase().startsWith(word))).length;
const note = (s: Seam) => s as any;

const DD = 'Daredevil, Fearless Fighter', IAN = 'Ian the Reckless', T45 = 'T-45 Power Armor', GATE = 'Cemetery Gatekeeper', WURM = 'Wurmcoil Engine', CLEAVER = "Butcher's Cleaver", GYM = "Fogwell's Gym", THIEF = 'Fortune Thief';

export default scenes([
  {
    id: 'S-ND6-01', seam: 'an Equipment that keeps its creature tapped × energy paid in upkeep × a lifelink counter on a creature that hurts its own controller',
    setup: 'You: Daredevil, Fearless Fighter (3/3), 5 Mountain, T-45 Power Armor in hand; library from the top: Wurmcoil Engine (mana value 6), Mountain, Batterskull (mana value 5). Opp and Cara: nothing. Everyone has 40 life.',
    steps: ['You cast T-45 Power Armor with 2 Mountains; it and its trigger resolve', 'You equip it to Daredevil with the other 3 Mountains', "You attack Opp with Daredevil; for the damage Daredevil's attack trigger deals to You, Daredevil's other trigger targets Cara; no blocks", "Play goes on to You's next turn; in that upkeep You pay the energy and choose a lifelink counter", "You attack Opp with Daredevil again; Daredevil's damage trigger targets Cara; no blocks", 'You play none of the exiled cards'],
    seats: [{ battlefield: [DD, ...n(5, 'Mountain')], hand: [T45], library: [WURM, 'Mountain', 'Batterskull'] }, {}, {}],
    play: (s) => {
      s.casts(T45, 0, { pay: 'lands' }); s.all_(); s.activate(T45, 0, 0, { at: DD, pay: 'lands' }); s.all_(); s.mark('equipped');
      s.attacks([DD], 1); s.choose(0, 'Cara'); s.all_(); s.blocks(); s.damage(); s.mark('first combat');
      s.yes(0); s.choose(0, 'lifelink'); s.turnOf(0); s.mark('second turn');
      s.attacks([DD], 1); s.choose(0, 'Cara'); s.all_(); s.blocks(); s.damage();
    },
    facts: [
      q("Daredevil's power/toughness once equipped", '6/6', '613.4c', (s) => s.pt(DD), 'equipped'),
      q('The life of You, Opp and Cara after the first combat', [34, 34, 34], '120.3a', lives(0, 1, 2), 'first combat'),
      q("Is Daredevil tapped in You's next first main phase?", false, '608.2c', (s) => s.tapped(DD), 'second turn'),
      q('How many lifelink counters are on Daredevil then?', 1, '122.1b', (s) => s.counter(DD, 'lifelink'), 'second turn'),
      q('How many times were You offered a choice between menace, trample and lifelink?', 1, '608.2d', (s) => s.askedOf(0, { offers: ['menace', 'trample', 'lifelink'] }).length),
      q('The life of You, Opp and Cara at the end', [45, 28, 29], '702.15b', lives(0, 1, 2)),
    ],
  },
  {
    id: 'S-ND6-02', seam: 'energy that runs out over three upkeeps × menace and trample counters × an attack trigger that needs a modified creature',
    setup: 'You: Ian the Reckless (2/1), 5 Mountain, T-45 Power Armor in hand. Opp and Cara: nothing. Everyone has 40 life. Nobody has energy.',
    steps: ['First turn: You cast T-45 Power Armor (2 Mountains), its trigger resolves, and You equip it to Ian (3 Mountains)', "You attack Opp with Ian; Ian's trigger targets Cara and You have Ian deal the damage; no blocks", "You's second turn: in upkeep You pay the energy and choose menace; You attack Opp with Ian, trigger targeting Cara, and You do not have Ian deal the damage; no blocks", "You's third turn: in upkeep You pay the energy and choose trample; You attack exactly as on the second turn", "Play goes on to the first main phase of You's fourth turn"],
    seats: [{ battlefield: [IAN, ...n(5, 'Mountain')], hand: [T45] }, {}, {}],
    play: (s) => {
      s.casts(T45, 0, { pay: 'lands' }); s.all_(); s.activate(T45, 0, 0, { at: IAN, pay: 'lands' }); s.all_();
      s.choose(0, 'Cara'); s.attacks([IAN], 1); s.yes(0); s.all_(); s.blocks(); s.damage(); s.mark('one');
      s.yes(0); s.choose(0, 'menace'); s.turnOf(0); s.mark('two');
      s.choose(0, 'Cara'); s.attacks([IAN], 1); s.no(0); s.all_(); s.blocks(); s.damage();
      s.yes(0); s.choose(0, 'trample'); s.turnOf(0); s.choose(0, 'Cara'); s.attacks([IAN], 1); s.no(0); s.all_(); s.blocks(); s.damage();
      s.turnOf(0);
    },
    facts: [
      q('The life of You, Opp and Cara after the first combat', [35, 35, 35], '608.2c', lives(0, 1, 2), 'one'),
      q("Is Ian tapped in You's second first main phase?", false, '608.2c', (s) => s.tapped(IAN), 'two'),
      q("Is Ian tapped in You's fourth first main phase?", true, '107.14', (s) => s.tapped(IAN)),
      q('How many menace, trample and lifelink counters are on Ian at the end?', [1, 1, 0], '122.1b', (s) => ['menace', 'trample', 'lifelink'].map((k) => s.counter(IAN, k))),
      q('The life of You, Opp and Cara at the end', [35, 25, 35], '603.4', lives(0, 1, 2)),
    ],
  },
  {
    id: 'S-ND6-03', seam: 'declining to pay energy × the equipped creature dies and leaves tokens × the Equipment moves and the energy is still there',
    setup: 'You: Wurmcoil Engine (6/6), Daredevil, Fearless Fighter (3/3), 5 Mountain, T-45 Power Armor in hand. Opp: Lab Kill in hand. Everyone has 40 life.',
    steps: ['You cast T-45 Power Armor (2 Mountains), its trigger resolves, and You equip it to Wurmcoil Engine (3 Mountains)', 'You attack Opp with Wurmcoil Engine; no blocks', "In You's next upkeep You do not pay the energy", 'In the first main phase of that turn Opp casts Lab Kill on Wurmcoil Engine; everything resolves', 'You equip T-45 Power Armor to Daredevil with 3 Mountains', 'In the upkeep after that You pay the energy and choose a trample counter'],
    seats: [{ battlefield: [WURM, DD, ...n(5, 'Mountain')], hand: [T45] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts(T45, 0, { pay: 'lands' }); s.all_(); s.activate(T45, 0, 0, { at: WURM, pay: 'lands' }); s.all_();
      s.attacks([WURM], 1); s.blocks(); s.damage(); s.mark('hit');
      s.no(0); s.turnOf(0); s.mark('declined');
      s.casts('Lab Kill', 1, { at: WURM }); s.all_(); s.mark('dead');
      s.activate(T45, 0, 0, { at: DD, pay: 'lands' }); s.all_();
      s.yes(0); s.choose(0, 'trample'); s.turnOf(0);
    },
    facts: [
      q('The life of You and Opp after the combat', [49, 31], '702.15b', lives(0, 1), 'hit'),
      q("Is Wurmcoil Engine tapped in the first main phase of You's next turn?", true, '502.3', (s) => s.tapped(WURM), 'declined'),
      q('Had You been offered a choice between menace, trample and lifelink by then?', false, '118.12', (s) => s.askedOf(0, { offers: ['menace', 'trample', 'lifelink'] }).length > 0, 'declined'),
      q('Once Wurmcoil Engine is dead: how many Phyrexian Wurm tokens do You control, and where is T-45 Power Armor?', [2, 'You battlefield'], '704.5n', (s) => [s.count('Phyrexian Wurm', 0), s.where(T45)], 'dead'),
      q('What is T-45 Power Armor attached to at that point?', 'nothing', '704.5n', (s) => s.onto(T45), 'dead'),
      q("Daredevil's power/toughness and number of trample counters at the end", ['6/6', 1], '122.1b', (s) => [s.pt(DD), s.counter(DD, 'trample')]),
    ],
  },
  {
    id: 'S-ND6-04', seam: "a card exiled from any graveyard × spells that share one or two types with it × damage to the source's own controller",
    setup: "You: Daredevil, Fearless Fighter, hand Cemetery Gatekeeper, Sol Ring, Darksteel Angel (an artifact creature), Mountain; Barbarian Ring in the graveyard. Opp: Troop of Ponies in hand, Wurmcoil Engine (an artifact creature) in the graveyard. Cara: Char in the graveyard. Everyone has 40 life.",
    steps: ["You cast Cemetery Gatekeeper; as its enters trigger resolves You exile Wurmcoil Engine", "You cast Sol Ring; Daredevil's trigger targets Opp; everything resolves", 'You play Mountain', "You cast Darksteel Angel; Daredevil's trigger targets Cara; everything resolves", "In Opp's next main phase Opp casts Troop of Ponies; everything resolves"],
    seats: [{ battlefield: [DD], hand: [GATE, 'Sol Ring', 'Darksteel Angel', 'Mountain'], graveyard: ['Barbarian Ring'] }, { hand: ['Troop of Ponies'], graveyard: [WURM] }, { graveyard: ['Char'] }],
    play: (s) => {
      s.casts(GATE, 0); s.choose(0, WURM); s.all_();
      s.casts('Sol Ring', 0); s.choose(0, 'Opp'); s.all_(); s.land('Mountain', 0); s.all_(); s.mark('land');
      s.casts('Darksteel Angel', 0); s.mark('angel'); s.choose(0, 'Cara'); s.all_();
      s.turnOf(1); s.casts('Troop of Ponies', 1); s.all_();
    },
    facts: [
      q('Were You offered Wurmcoil Engine, Char and Barbarian Ring together, to exile one?', true, '608.2d', (s) => s.askedOf(0, { offers: [WURM, 'Char', 'Barbarian Ring'] }).length > 0),
      q('Where is Wurmcoil Engine?', 'Opp exile', '406.1', (s) => s.where(WURM)),
      q("The life of You and Opp after You's Mountain is played", [38, 38], '305.1', lives(0, 1), 'land'),
      q('What is on the stack right after Darksteel Angel is cast, bottom first (by source)?', ['Darksteel Angel', GATE], '603.2c', (s) => s.stack(), 'angel'),
      q('The life of You, Opp and Cara at the end', [36, 36, 38], '120.3a', lives(0, 1, 2)),
    ],
  },
  {
    id: 'S-ND6-05', seam: "an exiled land × a land put onto the battlefield, a land played, the land face of a two-faced card × life paid beside damage",
    setup: "You: Daredevil, Fearless Fighter, Troop of Ponies, hand Cemetery Gatekeeper and Shatterskull Smashing // Shatterskull, the Hammer Pass; Barbarian Ring in the graveyard; the library's top two cards are Mountains. You control no lands and have played none this turn. Opp: Ankh of Mishra, Char in the graveyard. Everyone has 40 life.",
    steps: ['You cast Cemetery Gatekeeper; as its enters trigger resolves You exile Barbarian Ring', 'You activate Troop of Ponies and find two Mountains, one for the battlefield and one for the hand; everything resolves', 'You play Shatterskull, the Hammer Pass from hand and pay 3 life; everything resolves (Daredevil targets Opp)'],
    seats: [{ battlefield: [DD, 'Troop of Ponies'], hand: [GATE, 'Shatterskull Smashing'], graveyard: ['Barbarian Ring'], library: ['Mountain', 'Mountain'] }, { battlefield: ['Ankh of Mishra'], graveyard: ['Char'] }],
    play: (s) => {
      s.casts(GATE, 0); s.choose(0, 'Barbarian Ring'); s.all_();
      s.choose(0, 'Mountain', 'Mountain'); s.choose(0, 'Mountain'); s.activate('Troop of Ponies'); s.all_(); s.mark('fetched');
      s.yes(0); s.land('Shatterskull, the Hammer Pass', 0); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('The life of You and Opp after Troop of Ponies has done its work', [38, 40], '305.4', lives(0, 1), 'fetched'),
      q('How many Mountains do You control then, how many of them untapped, and how many cards are in the hand of You?', [1, 0, 2], '608.2c', (s) => [s.count('Mountain', 0), free(s, 0, 'Mountain'), s.handSize(0)], 'fetched'),
      q('Is Shatterskull, the Hammer Pass tapped?', false, '712.9', (s) => s.tapped('Shatterskull, the Hammer Pass', 0)),
      q('The life of You at the end', 31, '603.2', (s) => s.life(0)),
      q("Opp's life at the end", 38, '118.3b', (s) => s.life(1)),
    ],
  },
  {
    id: 'S-ND6-06', seam: 'a spell cast face down × triggers on its card type and on its mana value',
    setup: 'You: Daredevil, Fearless Fighter, Eidolon of the Great Revel, 3 Mountain, hand Cemetery Gatekeeper, Fortune Thief, Sire of Seven Deaths (mana value 7). Opp: Wurmcoil Engine (an artifact creature) in the graveyard. Cara: nothing. Everyone has 40 life.',
    steps: ["You cast Cemetery Gatekeeper (mana from elsewhere: the Mountains stay untapped); Daredevil's trigger targets Opp; as the enters trigger resolves You exile Wurmcoil Engine", 'You cast Fortune Thief face down with morph, paying with the 3 Mountains; each Daredevil trigger targets Cara; everything resolves', "You cast Sire of Seven Deaths (mana from elsewhere); Daredevil's trigger targets Opp; everything resolves"],
    seats: [{ battlefield: [DD, 'Eidolon of the Great Revel', ...n(3, 'Mountain')], hand: [GATE, THIEF, 'Sire of Seven Deaths'] }, { graveyard: [WURM] }, {}],
    play: (s) => {
      s.casts(GATE, 0); s.choose(0, 'Opp'); s.choose(0, WURM); s.all_(); s.mark('gate');
      s.casts(THIEF, 0, { faceDown: 'morph', pay: 'lands' }); s.mark('cast'); s.choose(0, 'Cara'); s.choose(0, 'Cara'); s.all_(); s.mark('thief');
      s.casts('Sire of Seven Deaths', 0); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('The life of You and Opp once Cemetery Gatekeeper has entered and its trigger has resolved', [38, 38], '603.2', lives(0, 1), 'gate'),
      q('How many abilities are on the stack above the face-down spell right after it is cast?', 2, '708.4', (s) => s.stack().length - 1, 'cast'),
      q('The life of You and Cara once the face-down creature is on the battlefield', [34, 36], '708.4', lives(0, 2), 'thief'),
      q('Power/toughness of the face-down creature', '2/2', '708.2', (s) => s.pt(THIEF), 'thief'),
      q('The life of You, Opp and Cara at the end', [32, 36, 36], '202.3', lives(0, 1, 2)),
    ],
  },
  {
    id: 'S-ND6-07', seam: 'one ability that hurts a creature and its controller × doubling × two triggers that repeat the damage',
    setup: 'You: Goblin Artillery, Daredevil, Fearless Fighter, Furnace of Rath, Repercussion. Opp: Lab Ox (3/3). Cara: nothing. Everyone has 40 life.',
    steps: ["You activate Goblin Artillery targeting Opp's Lab Ox", "It resolves; Daredevil's trigger targets Cara; everything resolves"],
    seats: [{ battlefield: ['Goblin Artillery', DD, 'Furnace of Rath', 'Repercussion'] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => { s.activate('Goblin Artillery', 0, 0, { at: 'Lab Ox' }); s.choose(0, 'Cara'); s.resolve(); s.mark('artillery'); s.all_(); },
    facts: [
      q('The life of You right after the ability of Goblin Artillery has resolved', 34, '614.1a', (s) => s.life(0), 'artillery'),
      q('Where is Lab Ox then?', 'Opp graveyard', '704.5g', (s) => s.where('Lab Ox'), 'artillery'),
      q('How many abilities are on the stack then?', 2, '603.2', (s) => s.stack().length, 'artillery'),
      q("Opp's life at the end", 32, '614.1a', (s) => s.life(1)),
      q("Cara's life at the end", 28, '614.1a', (s) => s.life(2)),
    ],
  },
  {
    id: 'S-ND6-08', seam: 'an ability whose source has died × an ability whose target has left',
    setup: 'You: Goblin Artillery, Orcish Cannoneers, Daredevil, Fearless Fighter. Opp: Lab Ox, Lab Kill in hand. Cara: Lab Bounce in hand. Everyone has 40 life.',
    steps: ['You activate Goblin Artillery targeting Cara', "Opp responds with Lab Kill on Goblin Artillery; everything resolves; Daredevil's trigger targets Opp", 'You activate Orcish Cannoneers targeting Lab Ox', 'Cara responds with Lab Bounce on Lab Ox; everything resolves'],
    seats: [{ battlefield: ['Goblin Artillery', 'Orcish Cannoneers', DD] }, { battlefield: ['Lab Ox'], hand: ['Lab Kill'] }, { hand: ['Lab Bounce'] }],
    play: (s) => {
      s.activate('Goblin Artillery', 0, 0, { at: 'Cara' }); s.casts('Lab Kill', 1, { at: 'Goblin Artillery' }); s.resolve(); s.mark('killed'); s.choose(0, 'Opp'); s.all_(); s.mark('first');
      s.activate('Orcish Cannoneers', 0, 0, { at: 'Lab Ox' }); s.casts('Lab Bounce', 2, { at: 'Lab Ox' }); s.all_();
    },
    facts: [
      q('Once Lab Kill has resolved: where is Goblin Artillery, and what is on the stack (by source)?', ['You graveyard', ['Goblin Artillery']], '113.7a', (s) => [s.where('Goblin Artillery'), s.stack()], 'killed'),
      q('The life of You and Cara after the first ability', [37, 38], '113.7a', lives(0, 2), 'first'),
      q("Opp's life after the first ability and what it triggered", 37, '608.2h', (s) => s.life(1), 'first'),
      q('The life of You, Opp and Cara at the end', [37, 37, 38], '608.2b', lives(0, 1, 2)),
      q('Is Orcish Cannoneers tapped at the end?', true, '602.2b', (s) => s.tapped('Orcish Cannoneers')),
    ],
  },
  {
    id: 'S-ND6-09', seam: 'lifelink and deathtouch on a creature that hurts its own controller × the Equipment moved to the creature that repeats the damage',
    setup: 'You: Goblin Artillery with Basilisk Collar attached, Orcish Artillery, Daredevil, Fearless Fighter, 2 Mountain. Opp: Wurmcoil Engine (6/6). Cara: nothing. Everyone has 40 life.',
    steps: ["You activate Goblin Artillery targeting Opp's Wurmcoil Engine; Daredevil's trigger targets Cara; everything resolves", 'You equip Basilisk Collar to Daredevil with the 2 Mountains', "You activate Orcish Artillery targeting Opp; Daredevil's trigger targets Cara; everything resolves"],
    seats: [{ battlefield: ['Goblin Artillery', 'Basilisk Collar', 'Orcish Artillery', DD, 'Mountain', 'Mountain'] }, { battlefield: [WURM] }, {}],
    play: (s) => {
      s.attached('Basilisk Collar', 'Goblin Artillery');
      s.activate('Goblin Artillery', 0, 0, { at: WURM }); s.choose(0, 'Cara'); s.all_(); s.mark('first');
      s.activate('Basilisk Collar', 0, 0, { at: DD, pay: 'lands' }); s.all_();
      s.activate('Orcish Artillery', 0, 0, { at: 'Opp' }); s.choose(0, 'Cara'); s.all_();
    },
    facts: [
      q('The life of You and Cara after the first ability and what it triggered', [42, 37], '702.15b', lives(0, 2), 'first'),
      q('Where is Wurmcoil Engine then?', 'Opp graveyard', '702.2b', (s) => s.where(WURM), 'first'),
      q('How many Phyrexian Wurm tokens does Opp control: with deathtouch, with lifelink, in all?', [1, 1, 2], '603.10a', (s) => [withWord(s, 1, 'Phyrexian Wurm', 'deathtouch'), withWord(s, 1, 'Phyrexian Wurm', 'lifelink'), s.count('Phyrexian Wurm', 1)], 'first'),
      q('The life of You at the end', 42, '702.15b', (s) => s.life(0)),
      q('The life of Opp and Cara at the end', [38, 34], '120.3a', lives(1, 2)),
    ],
  },
  {
    id: 'S-ND6-10', seam: "a spell cast for no mana because a commander is there × a punisher of free spells × another player's ability redirected at its own controller",
    setup: "You: commander Daredevil, Fearless Fighter on the battlefield, Roiling Vortex, Deflecting Swat in hand, no lands. Opp: Goblin Artillery. Cara: nothing. Everyone has 40 life.",
    steps: ["In You's main phase Opp activates Goblin Artillery targeting Daredevil", 'You respond with Deflecting Swat on that ability, cast without paying its mana cost', "Everything resolves: Daredevil's trigger targets Cara, and Deflecting Swat gives the ability Opp as its new target"],
    seats: [{ command: [DD], battlefield: ['Roiling Vortex'], hand: ['Deflecting Swat'] }, { battlefield: ['Goblin Artillery'] }, {}],
    play: (s) => {
      s.bring(DD); s.activate('Goblin Artillery', 0, 1, { at: DD });
      s.casts('Deflecting Swat', 0, { free: true, at: 'Goblin Artillery' }); s.mark('swat');
      s.choose(0, 'Cara'); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('What is on the stack right after Deflecting Swat is cast, bottom first (by source)?', ['Goblin Artillery', 'Deflecting Swat', 'Roiling Vortex'], '603.3', (s) => s.stack(), 'swat'),
      q('The life of You at the end', 35, '118.9', (s) => s.life(0)),
      q("Cara's life at the end", 35, '603.2', (s) => s.life(2)),
      q("Opp's life at the end", 35, '109.5', (s) => s.life(1)),
      q('Where is Daredevil at the end?', 'You battlefield', '115.7', (s) => s.where(DD)),
    ],
  },
  {
    id: 'S-ND6-11', seam: "damage in each player's upkeep × a turn without life gain × lifelink × the same life gain a turn later",
    setup: 'You: Roiling Vortex, Daredevil, Fearless Fighter, 1 Mountain. Opp: Wurmcoil Engine (6/6, lifelink), Spicy Oatmeal Pizza. Cara: nothing. Everyone has 40 life in the first main phase of You.',
    steps: ["Play goes on to Opp's first main phase", "You activate Roiling Vortex's {R} ability with the Mountain; it resolves", 'Opp attacks You with Wurmcoil Engine; no blocks', "In Cara's first main phase Opp activates Spicy Oatmeal Pizza (mana from elsewhere); it resolves", "Play goes on to the first main phase of You; Daredevil's trigger targets Opp"],
    seats: [{ battlefield: ['Roiling Vortex', DD, 'Mountain'] }, { battlefield: [WURM, 'Spicy Oatmeal Pizza'] }, {}],
    play: (s) => {
      s.turnOf(1); s.mark('opp'); s.activate('Roiling Vortex', 0, 0, { pay: 'lands' }); s.all_();
      s.attacks([WURM], 0); s.blocks(); s.damage(); s.mark('combat');
      s.turnOf(2); s.activate('Spicy Oatmeal Pizza', 0, 1); s.all_(); s.mark('pizza');
      s.choose(0, 'Opp'); s.turnOf(0);
    },
    facts: [
      q("The life of You and Opp in Opp's first main phase", [40, 39], '603.2', lives(0, 1), 'opp'),
      q('The life of You and Opp after the combat', [34, 39], '119.7', lives(0, 1), 'combat'),
      q("Opp's life after Spicy Oatmeal Pizza in Cara's turn", 42, '514.2', (s) => s.life(1), 'pizza'),
      q("Cara's life at the end", 39, '603.2', (s) => s.life(2)),
      q('The life of You and Opp at the end', [33, 41], '120.3a', lives(0, 1)),
    ],
  },
  {
    id: 'S-ND6-12', seam: "exchanging life totals × opponents can't gain life × who would gain",
    setup: 'You: Soul Conduit, Roiling Vortex, Char in hand. Opp and Cara: nothing. Everyone has 40 life. (All mana comes from elsewhere.)',
    steps: ["You cast Char at Opp; You activate Roiling Vortex's {R} ability; You activate Soul Conduit targeting You and Opp; each resolves before the next", "On You's next turn, first main phase, You activate Soul Conduit targeting You and Opp", "On You's turn after that, first main phase, You activate Roiling Vortex's {R} ability, then Soul Conduit targeting You and Cara"],
    seats: [{ battlefield: ['Soul Conduit', 'Roiling Vortex'], hand: ['Char'] }, {}, {}],
    play: (s) => {
      s.no(0); s.casts('Char', 0, { at: 'Opp' }); s.all_(); s.activate('Roiling Vortex'); s.all_();
      s.choose(0, 'You', 'Opp'); s.activate('Soul Conduit'); s.all_(); s.mark('one');
      s.turnOf(0); s.mark('upkeeps'); s.choose(0, 'You', 'Opp'); s.activate('Soul Conduit'); s.all_(); s.mark('two');
      s.turnOf(0); s.activate('Roiling Vortex'); s.all_(); s.choose(0, 'You', 'Cara'); s.activate('Soul Conduit'); s.all_();
    },
    facts: [
      q('The life of You and Opp after the first Soul Conduit activation', [38, 36], '119.7', lives(0, 1), 'one'),
      q('Is Soul Conduit tapped then?', true, '602.2b', (s) => s.tapped('Soul Conduit'), 'one'),
      q("The life of You, Opp and Cara at the start of You's second first main phase", [37, 35, 39], '603.2', lives(0, 1, 2), 'upkeeps'),
      q('The life of You and Opp after the second activation', [35, 37], '701.12c', lives(0, 1), 'two'),
      q('The life of You, Opp and Cara at the end', [38, 36, 34], '701.12c', lives(0, 1, 2)),
    ],
  },
  {
    id: 'S-ND6-13', seam: 'an Equipment that asks for a Human × lifelink on damage to You × damage equal to the mana value of a land',
    setup: "You: Daredevil, Fearless Fighter (3/3), Ian the Reckless (2/1), Troop of Ponies (2/1, a Horse), Butcher's Cleaver, 6 Mountain; Fogwell's Gym on top of the library. Opp and Cara: nothing. Everyone has 40 life.",
    steps: ["You equip Butcher's Cleaver to Ian with 3 Mountains", "You attack Opp with Daredevil and Ian; Ian's trigger goes above Daredevil's and targets Cara", "Ian's trigger resolves and You have Ian deal the damage; Daredevil's damage trigger targets Opp; everything resolves; no blocks", "In the second main phase You play Fogwell's Gym from exile", "You equip Butcher's Cleaver to Troop of Ponies with the other 3 Mountains"],
    seats: [{ battlefield: [DD, IAN, 'Troop of Ponies', CLEAVER, ...n(6, 'Mountain')], library: [GYM] }, {}, {}],
    play: (s) => {
      s.activate(CLEAVER, 0, 0, { at: IAN, pay: n(3, 'Mountain') }); s.all_(); s.mark('equipped');
      s.order(0, 'Daredevil', 'Ian'); s.choose(0, 'Cara'); s.attacks([DD, IAN], 1); s.yes(0); s.choose(0, 'Opp'); s.all_(); s.mark('triggers');
      s.blocks(); s.damage(); s.land(GYM, 0); s.all_(); s.mark('gym');
      s.activate(CLEAVER, 0, 0, { at: 'Troop of Ponies', pay: n(3, 'Mountain') }); s.all_();
    },
    facts: [
      q('Ian: power/toughness and lifelink once equipped', ['5/1', true], '613.1f', (s) => [s.pt(IAN), s.has(IAN, 'lifelink')], 'equipped'),
      q('The life of You, Opp and Cara before blocks, all triggers resolved', [45, 35, 35], '120.8', lives(0, 1, 2), 'triggers'),
      q("Where is Fogwell's Gym before blocks?", 'You exile', '406.1', (s) => s.where(GYM), 'triggers'),
      q("Where is Fogwell's Gym after You try to play it?", 'You battlefield', '305.1', (s) => s.where(GYM), 'gym'),
      q('The life of You and Opp after combat', [50, 27], '702.15b', lives(0, 1), 'gym'),
      q('At the end: power/toughness of Troop of Ponies, does it have lifelink, does Ian?', ['5/1', false, false], '613.1f', (s) => [s.pt('Troop of Ponies'), s.has('Troop of Ponies', 'lifelink'), s.has(IAN, 'lifelink')]),
    ],
  },
  {
    id: 'S-ND6-14', seam: "a face-down creature whose hidden side is a Human × an Equipment that asks for a Human",
    setup: "You: Butcher's Cleaver, Daredevil, Fearless Fighter (3/3, a Human), 6 Mountain, Fortune Thief in hand. Opp: Lab Kill in hand. Everyone has 40 life.",
    steps: ["You cast Fortune Thief face down with morph (3 Mountains); it resolves", "You equip Butcher's Cleaver to it (3 Mountains)", "On You's next turn You attack Opp with the face-down creature; no blocks", "In the second main phase Opp casts Lab Kill on it; it resolves", "You equip Butcher's Cleaver to Daredevil"],
    seats: [{ battlefield: [CLEAVER, DD, ...n(6, 'Mountain')], hand: [THIEF] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts(THIEF, 0, { faceDown: 'morph', pay: 'lands' }); s.all_(); const t = s.findAny(THIEF, 0); s.activate(CLEAVER, 0, 0, { at: t, pay: 'lands' }); s.all_(); s.mark('equipped');
      s.turnOf(0); s.attacks([THIEF], 1); s.blocks(); s.damage(); s.mark('hit');
      s.casts('Lab Kill', 1, { at: t }); s.all_(); s.mark('dead'); s.activate(CLEAVER, 0, 0, { at: DD, pay: 'lands' }); s.all_();
    },
    facts: [
      q('Power/toughness of the face-down creature once equipped', '5/2', '708.2', (s) => s.pt(THIEF), 'equipped'),
      q('Does it have lifelink?', false, '708.2a', (s) => s.has(THIEF, 'lifelink'), 'equipped'),
      q('The life of You and Opp after the combat', [40, 35], '708.2a', lives(0, 1), 'hit'),
      q("After Lab Kill: where is Fortune Thief, and what is Butcher's Cleaver attached to?", ['You graveyard', 'nothing'], '704.5n', (s) => [s.where(THIEF), s.onto(CLEAVER)], 'dead'),
      q('At the end: power/toughness of Daredevil, and does it have lifelink?', ['6/3', true], '613.1f', (s) => [s.pt(DD), s.has(DD, 'lifelink')]),
    ],
  },
  {
    id: 'S-ND6-15', seam: 'a card discarded as a cost turning threshold on × a land sacrificed for damage to its own controller × two triggers on one damage',
    setup: "You: Daredevil, Fearless Fighter, Stick, Fearless Mentor, Fogwell's Gym, Barbarian Ring, 4 Mountain, hand Wurmcoil Engine and Mountain, six Mountains in the graveyard; library from the top: Shadowspear, Ruby Medallion. Opp and Cara: nothing. Everyone has 40 life.",
    steps: ["You try to activate Barbarian Ring's threshold ability", "You activate Fogwell's Gym's draw ability with 3 Mountains, discarding Wurmcoil Engine", "With that ability on the stack You activate Barbarian Ring's threshold ability with the fourth Mountain, targeting You; it resolves", "Stick's trigger resolves first, then Daredevil's, targeting Opp; then Fogwell's Gym's ability resolves", 'You cast Shadowspear from exile (mana from elsewhere); it resolves'],
    seats: [{ battlefield: [DD, 'Stick, Fearless Mentor', GYM, 'Barbarian Ring', ...n(4, 'Mountain')], hand: [WURM, 'Mountain'], graveyard: n(6, 'Mountain'), library: ['Shadowspear', 'Ruby Medallion'] }, {}, {}],
    play: (s) => {
      note(s).a = s.tries(() => s.activate('Barbarian Ring', 0, 0, { pay: ['Mountain'] }));
      s.choose(0, WURM); s.activate(GYM, 0, 0, { pay: n(3, 'Mountain') }); s.mark('gym');
      note(s).b = s.tries(() => s.activate('Barbarian Ring', 0, 0, { at: 'You', pay: ['Mountain'] })); s.mark('ring');
      s.order(0, 'Daredevil', 'Stick'); s.choose(0, 'Opp'); s.all_(); s.mark('drawn');
      note(s).c = s.tries(() => s.casts('Shadowspear', 0, { from: 'exile' })); s.all_();
    },
    facts: [
      q("Could You activate Barbarian Ring's threshold ability at first, and after activating Fogwell's Gym?", [false, true], '602.5', (s) => [note(s).a, note(s).b]),
      q("With Fogwell's Gym's ability on the stack: cards in You's graveyard and in You's hand", [7, 1], '602.2b', (s) => [grave(s, 0), s.handSize(0)], 'gym'),
      q("Where is Barbarian Ring while its ability is on the stack?", 'You graveyard', '602.2b', (s) => s.where('Barbarian Ring'), 'ring'),
      q('The life of You, Opp and Cara once everything has resolved', [38, 38, 40], '608.2h', lives(0, 1, 2), 'drawn'),
      q('Where are Shadowspear and Ruby Medallion then?', ['You exile', 'You hand'], '405.5', (s) => [s.where('Shadowspear'), s.where('Ruby Medallion')], 'drawn'),
      q('Could You cast Shadowspear from exile?', true, '601.3', (s) => note(s).c),
    ],
  },
  {
    id: 'S-ND6-16', seam: 'a mode that destroys a blue permanent × what counts as blue × a copy with a new target',
    setup: 'You: Cursed Recording with no counters, Red Elemental Blast in hand. Opp: Faerie Mastermind (blue), Island, Sol Ring. Cara: Vega, the Watcher (white and blue).',
    steps: ["You activate Cursed Recording's {T} ability; it resolves", "You cast Red Elemental Blast, choosing 'destroy target blue permanent', on Faerie Mastermind", "Everything resolves; for the copy You choose Vega, the Watcher as the new target"],
    seats: [{ battlefield: ['Cursed Recording'], hand: ['Red Elemental Blast'] }, { battlefield: ['Faerie Mastermind', 'Island', 'Sol Ring'] }, { battlefield: ['Vega, the Watcher'] }],
    play: (s) => {
      s.activate('Cursed Recording'); s.all_(); s.choose(0, 'estroy'); s.casts('Red Elemental Blast', 0, { at: 'Faerie Mastermind' }); s.mark('cast');
      s.choose(0, 'Vega, the Watcher'); s.all_();
    },
    facts: [
      q('Where is Faerie Mastermind?', 'Opp graveyard', '701.8a', (s) => s.where('Faerie Mastermind')),
      q('Where is Vega, the Watcher?', 'Cara graveyard', '707.10c', (s) => s.where('Vega, the Watcher')),
      q('How many abilities are on the stack above Red Elemental Blast right after it is cast?', 2, '603.3b', (s) => s.stack().length - 1, 'cast'),
      q('How many time counters are on Cursed Recording at the end?', 1, '707.10', (s) => s.counter('Cursed Recording', 'time')),
      q('Were You ever offered Island or Sol Ring as a target?', false, '105.2', (s) => s.askedOf(0, { offers: ['Island'] }).length + s.askedOf(0, { offers: ['Sol Ring'] }).length > 0),
      q('Were You offered Vega, the Watcher as a target?', true, '105.2', (s) => s.askedOf(0, { offers: ['Vega, the Watcher'] }).length > 0),
    ],
  },
  {
    id: 'S-ND6-17', seam: "nothing can be countered × nothing can be prevented × a creature that dies in the damage it allows",
    setup: "You: hand Spider-Punk, Rolling Earthquake, Red Elemental Blast. Opp: Crystal Barricade (0/4; it prevents noncombat damage to Opp's other creatures), Lab Bear (2/2), Counterspell in hand. Both have 40 life.",
    steps: ['You cast Spider-Punk; it enters with the +1/+1 counter', 'You cast Rolling Earthquake with X = 2', 'Opp casts Counterspell on Rolling Earthquake', "You cast Red Elemental Blast on Counterspell, choosing 'counter target blue spell'", 'Red Elemental Blast resolves, then the rest'],
    seats: [{ hand: ['Spider-Punk', 'Rolling Earthquake', 'Red Elemental Blast'] }, { battlefield: ['Crystal Barricade', 'Lab Bear'], hand: ['Counterspell'] }],
    play: (s) => {
      s.choose(0, 'counter'); s.yes(0); s.casts('Spider-Punk', 0); s.all_(); s.mark('punk');
      s.casts('Rolling Earthquake', 0, { x: 2 }); s.casts('Counterspell', 1, { at: 'Rolling Earthquake' });
      s.choose(0, 'ounter target'); s.casts('Red Elemental Blast', 0, { at: 'Counterspell' }); s.mark('three'); s.resolve(); s.mark('blast'); s.all_();
    },
    facts: [
      q("Spider-Punk's power/toughness once on the battlefield", '3/2', '702.136a', (s) => s.pt('Spider-Punk'), 'punk'),
      q('What is on the stack after Red Elemental Blast is cast, bottom first?', ['Rolling Earthquake', 'Counterspell', 'Red Elemental Blast'], '601.2c', (s) => s.stack(), 'three'),
      q('Where is Counterspell once Red Elemental Blast has resolved?', 'stack', '101.2', (s) => s.where('Counterspell'), 'blast'),
      q('The life of You and Opp at the end', [38, 38], '101.2', lives(0, 1)),
      q('Where are Spider-Punk, Lab Bear and Crystal Barricade at the end?', ['You graveyard', 'Opp graveyard', 'Opp battlefield'], '615.12', (s) => [s.where('Spider-Punk'), s.where('Lab Bear'), s.where('Crystal Barricade')]),
    ],
  },
  {
    id: 'S-ND6-18', seam: 'lands tapped for mana while casting × triggers that wait for the spell × a spell that counts nonbasic lands',
    setup: "You: Manabarbs, Daredevil, Fearless Fighter, 2 Mountain, Ancient Tomb, Fogwell's Gym, Price of Progress in hand. Opp: Ancient Tomb, City of Brass, Valakut, the Molten Pinnacle, Mountain. Cara: 2 Island. Everyone has 40 life.",
    steps: ['You cast Price of Progress, paying with the 2 Mountains', "The abilities above it resolve; Daredevil's triggers target Cara", "Price of Progress resolves; Daredevil's trigger targets Opp"],
    seats: [{ battlefield: ['Manabarbs', DD, 'Mountain', 'Mountain', 'Ancient Tomb', GYM], hand: ['Price of Progress'] }, { battlefield: ['Ancient Tomb', 'City of Brass', 'Valakut, the Molten Pinnacle', 'Mountain'] }, { battlefield: ['Island', 'Island'] }],
    play: (s) => {
      s.casts('Price of Progress', 0, { pay: n(2, 'Mountain') }); s.mark('cast');
      s.choose(0, 'Cara'); s.choose(0, 'Cara'); s.resolve(4); s.mark('barbs'); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('What is on the stack right after Price of Progress is cast, bottom first (by source)?', ['Price of Progress', 'Manabarbs', 'Manabarbs'], '603.3', (s) => s.stack(), 'cast'),
      q('The life of You and Cara when only Price of Progress is left on the stack', [38, 38], '603.2', lives(0, 2), 'barbs'),
      q('What is on the stack at that point?', ['Price of Progress'], '405.5', (s) => s.stack(), 'barbs'),
      q('The life of You at the end', 34, '608.2h', (s) => s.life(0)),
      q("Opp's life at the end", 30, '608.2h', (s) => s.life(1)),
      q("Cara's life at the end", 38, '120.8', (s) => s.life(2)),
    ],
  },
  {
    id: 'S-ND6-19', seam: 'damage to everything at once × the watcher dies in the same damage × a commander goes to the command zone × later damage nobody watches',
    setup: 'You: commander Daredevil, Fearless Fighter (3/3) on the battlefield, Repercussion, 4 Mountain, Rolling Earthquake in hand. Opp: Lab Ox (3/3). Cara: Lab Dragon (5/5). Everyone has 40 life.',
    steps: ['You cast Rolling Earthquake with X = 3, paying with the 4 Mountains', 'It resolves; You put Daredevil into the command zone when it may', "Every trigger resolves; Daredevil's trigger targets Opp"],
    seats: [{ command: [DD], battlefield: ['Repercussion', ...n(4, 'Mountain')], hand: ['Rolling Earthquake'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      s.bring(DD); s.casts('Rolling Earthquake', 0, { x: 3, pay: 'lands' }); s.yes(0); s.choose(0, 'Opp'); s.resolve(); s.mark('quake'); s.all_();
    },
    facts: [
      q('How many abilities are on the stack once Rolling Earthquake has resolved?', 4, '603.2', (s) => s.stack().length, 'quake'),
      q('Where are Daredevil and Lab Ox then?', ['You command', 'Opp graveyard'], '903.9a', (s) => [s.where(DD), s.where('Lab Ox')], 'quake'),
      q('The life of You at the end', 34, '120.3a', (s) => s.life(0)),
      q("Opp's life at the end", 31, '608.2h', (s) => s.life(1)),
      q("Cara's life at the end", 34, '120.3a', (s) => s.life(2)),
    ],
  },
  {
    id: 'S-ND6-20', seam: "life that stops at 1 × the full damage still counts × a player who loses in the middle × the next trigger's targets",
    setup: 'You: Fortune Thief (face up), Daredevil, Fearless Fighter, Goblin Artillery, Volcano Hellion in hand. Opp: Lab Dragon (5/5). Cara: nothing. Everyone has 40 life.',
    steps: ["You cast Volcano Hellion; its enters trigger targets Lab Dragon; as it resolves You choose 45", "Daredevil's trigger targets Opp and resolves", "You activate Goblin Artillery targeting Cara; everything resolves (Daredevil's trigger targets Cara)"],
    seats: [{ battlefield: [THIEF, DD, 'Goblin Artillery'], hand: ['Volcano Hellion'] }, { battlefield: ['Lab Dragon'] }, {}],
    play: (s) => {
      s.choose(0, 'Lab Dragon'); s.number(0, 45); s.casts('Volcano Hellion', 0); s.resolve(); s.choose(0, 'Opp'); s.resolve(); s.mark('hellion'); s.all_(); s.mark('opp');
      s.activate('Goblin Artillery', 0, 0, { at: 'Cara' }); s.choose(0, 'Cara'); s.all_();
    },
    facts: [
      q("The life of You once Volcano Hellion's enters trigger has resolved", 1, '120.4c', (s) => s.life(0), 'hellion'),
      q('Where is Lab Dragon then?', 'Opp graveyard', '704.5g', (s) => s.where('Lab Dragon'), 'hellion'),
      q("Have You lost, and has Opp lost, once Daredevil's trigger has resolved?", [false, true], '704.5a', (s) => [s.lost(0), s.lost(1)], 'opp'),
      q('The life of You at the end', 1, '614.1a', (s) => s.life(0)),
      q("Cara's life at the end", 35, '120.3a', (s) => s.life(2)),
    ],
  },
  {
    id: 'S-ND6-21', seam: 'a shield that is face down × lethal damage to You × a trigger whose controller has lost',
    setup: 'You: Daredevil, Fearless Fighter, hand Fortune Thief and Volcano Hellion. Opp: Lab Dragon (5/5). Cara: nothing. Everyone has 40 life.',
    steps: ['You cast Fortune Thief face down with morph; it resolves, and it is never turned face up', 'You cast Volcano Hellion; its enters trigger targets Lab Dragon; as it resolves You choose 40'],
    seats: [{ battlefield: [DD], hand: [THIEF, 'Volcano Hellion'] }, { battlefield: ['Lab Dragon'] }, {}],
    play: (s) => {
      s.casts(THIEF, 0, { faceDown: 'morph' }); s.all_(); s.mark('down');
      s.choose(0, 'Lab Dragon'); s.number(0, 40); s.casts('Volcano Hellion', 0); s.resolve(2);
    },
    facts: [
      q('Power/toughness of the face-down creature', '2/2', '708.2', (s) => s.pt(THIEF), 'down'),
      q('Have You lost the game?', true, '704.5a', (s) => s.lost(0)),
      q('The life of Opp and Cara', [40, 40], '800.4d', lives(1, 2)),
      q('Has Opp or Cara lost the game?', false, '104.2a', (s) => s.lost(1) || s.lost(2)),
      q('Where is Lab Dragon?', 'Opp graveyard', '704.3', (s) => s.where('Lab Dragon')),
    ],
  },
  {
    id: 'S-ND6-22', seam: 'an attack trigger whose creature died while equipped × what it was: its power, modified, lifelink',
    setup: 'You: Ian the Reckless (2/1) with Loxodon Warhammer attached, Daredevil, Fearless Fighter. Opp: Lab Kill in hand. Cara: nothing. Everyone has 40 life.',
    steps: ["You attack Opp with Ian alone; Ian's trigger targets Cara", 'With the trigger on the stack Opp casts Lab Kill on Ian; it resolves', "Ian's trigger resolves; if You may have the damage dealt, You do; Daredevil's trigger targets Opp", 'The combat goes on without blocks'],
    seats: [{ battlefield: [IAN, 'Loxodon Warhammer', DD] }, { hand: ['Lab Kill'] }, {}],
    play: (s) => {
      s.attached('Loxodon Warhammer', IAN); s.choose(0, 'Cara'); s.attacks([IAN], 1); s.casts('Lab Kill', 1, { at: IAN }); s.resolve(); s.mark('dead');
      s.yes(0); s.choose(0, 'Opp'); s.all_(); s.blocks(); s.damage();
    },
    facts: [
      q("Once Lab Kill has resolved: where is Ian, and what is on the stack (by source)?", ['You graveyard', [IAN]], '113.7a', (s) => [s.where(IAN), s.stack()], 'dead'),
      q('Were You asked whether Ian deals the damage?', true, '603.4', (s) => s.askedOf(0, { kind: 'may' }).length > 0),
      q("Cara's life at the end", 35, '608.2h', (s) => s.life(2)),
      q('The life of You at the end', 45, '702.15b', (s) => s.life(0)),
      q("Opp's life at the end", 35, '608.2h', (s) => s.life(1)),
      q('Where is Loxodon Warhammer at the end, and what is it attached to?', ['You battlefield', 'nothing'], '704.5n', (s) => [s.where('Loxodon Warhammer'), s.onto('Loxodon Warhammer')]),
    ],
  },
  {
    id: 'S-ND6-23', seam: 'an attack trigger with a condition that stops being true × the same attack when it never was',
    setup: "You: Ian the Reckless (2/1) with Butcher's Cleaver attached. Opp: Untimely Malfunction in hand. Cara: nothing. Everyone has 40 life.",
    steps: ["You attack Opp with Ian; Ian's trigger targets Cara", "With the trigger on the stack Opp casts Untimely Malfunction, choosing 'destroy target artifact', on Butcher's Cleaver; it resolves", "Ian's trigger is dealt with; no blocks", "On You's next turn You attack Opp with Ian again; no blocks"],
    seats: [{ battlefield: [IAN, CLEAVER] }, { hand: ['Untimely Malfunction'] }, {}],
    play: (s) => {
      s.attached(CLEAVER, IAN); s.choose(0, 'Cara'); s.attacks([IAN], 1); s.mark('attack'); s.modes(1, 0); s.casts('Untimely Malfunction', 1, { at: CLEAVER }); s.all_(); s.blocks(); s.damage(); s.mark('one');
      s.turnOf(0); s.attacks([IAN], 1); s.mark('again'); s.blocks(); s.damage();
    },
    facts: [
      q('How many abilities are on the stack right after the first attack is declared?', 1, '603.4', (s) => s.stack().length, 'attack'),
      q('How many times were You asked whether Ian deals damage?', 0, '603.4', (s) => s.askedOf(0, { kind: 'may' }).length),
      q('The life of You, Opp and Cara after the first combat', [40, 38, 40], '603.4', lives(0, 1, 2), 'one'),
      q('How many abilities are on the stack right after the second attack is declared?', 0, '603.4', (s) => s.stack().length, 'again'),
      q("Opp's life at the end", 36, '510.1', (s) => s.life(1)),
    ],
  },
  {
    id: 'S-ND6-24', seam: 'a land fetched and a land played × two enters triggers × a "may" answered yes and then no',
    setup: 'You: Troop of Ponies, Ankh of Mishra, Valakut, the Molten Pinnacle, Daredevil, Fearless Fighter, 5 Mountain; the top two cards of the library are Mountains; empty hand, no land played yet this turn. Opp and Cara: nothing. Everyone has 40 life.',
    steps: ['You activate Troop of Ponies with 2 Mountains and find two Mountains, one for the battlefield and one for the hand', "Valakut's trigger targets Cara and resolves first: You have it deal the damage; then Ankh of Mishra's; Daredevil's trigger targets Opp", 'You play the Mountain from hand', "Valakut's trigger targets Cara and resolves first: You do not have it deal the damage; then Ankh of Mishra's; Daredevil's trigger targets Opp"],
    seats: [{ battlefield: ['Troop of Ponies', 'Ankh of Mishra', 'Valakut, the Molten Pinnacle', DD, ...n(5, 'Mountain')], library: ['Mountain', 'Mountain'] }, {}, {}],
    play: (s) => {
      s.choose(0, 'Mountain', 'Mountain'); s.choose(0, 'Mountain'); s.activate('Troop of Ponies', 0, 0, { pay: n(2, 'Mountain') });
      s.order(0, 'Ankh', 'Valakut'); s.choose(0, 'Cara'); s.yes(0); s.choose(0, 'Opp'); s.all_(); s.mark('fetched');
      s.order(0, 'Ankh', 'Valakut'); s.choose(0, 'Cara'); s.no(0); s.choose(0, 'Opp'); s.land('Mountain', 0); s.all_();
    },
    facts: [
      q('After Troop of Ponies and everything it caused: the life of You, Opp and Cara', [38, 38, 37], '305.4', lives(0, 1, 2), 'fetched'),
      q('How many Mountains do You control then, and how many of them are untapped?', [6, 3], '608.2c', (s) => [s.count('Mountain', 0), free(s, 0, 'Mountain')], 'fetched'),
      q('Where is Troop of Ponies then?', 'You graveyard', '602.2b', (s) => s.where('Troop of Ponies'), 'fetched'),
      q('How many Mountains do You control at the end, and how many cards are in the hand of You?', [7, 0], '305.2', (s) => [s.count('Mountain', 0), s.handSize(0)]),
      q('The life of You, Opp and Cara at the end', [36, 36, 37], '603.2', lives(0, 1, 2)),
    ],
  },
  {
    id: 'S-ND6-25', seam: 'an equip cost that sacrifices a creature × its death trigger above the ability × lifelink on damage to You',
    setup: 'You: Wurmcoil Engine, Daredevil, Fearless Fighter (3/3), Dissection Tools (attached to nothing); Soul Conduit (mana value 6) on top of the library. Opp and Cara: nothing. Everyone has 40 life.',
    steps: ["You activate Dissection Tools's equip targeting Daredevil, sacrificing Wurmcoil Engine; everything resolves", "You attack Opp with Daredevil alone; for the damage its attack trigger deals, Daredevil's other trigger targets Cara; no blocks", 'Soul Conduit is not played'],
    seats: [{ battlefield: [WURM, DD, 'Dissection Tools'], library: ['Soul Conduit'] }, {}, {}],
    play: (s) => {
      s.activate('Dissection Tools', 0, 0, { at: [DD, WURM] }); s.mark('equip'); s.all_(); s.mark('equipped');
      s.attacks([DD], 1); s.choose(0, 'Cara'); s.all_(); s.mark('triggers'); s.blocks(); s.damage();
    },
    facts: [
      q('What is on the stack right after the activation, bottom first (by source)?', ['Dissection Tools', WURM], '603.3', (s) => s.stack(), 'equip'),
      q('Where is Wurmcoil Engine at that point, and how many Phyrexian Wurm tokens are there?', ['You graveyard', 0], '602.2b', (s) => [s.where(WURM), s.count('Phyrexian Wurm')], 'equip'),
      q('Once everything has resolved: power/toughness of Daredevil, and how many Phyrexian Wurm tokens do You control?', ['5/5', 2], '613.4c', (s) => [s.pt(DD), s.count('Phyrexian Wurm', 0)], 'equipped'),
      q('The life of You and Cara before blocks, all triggers resolved', [46, 34], '702.15b', lives(0, 2), 'triggers'),
      q('The life of You and Opp at the end', [51, 35], '702.15b', lives(0, 1)),
    ],
  },
]);
