import { LAB, n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
/** Untapped permanents with this name a seat controls: what a payment left over. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !(s as any).t.cards[i].tapped).length;
const note = (s: Seam) => s as any;
/** Life totals before the play, by seat from You on. */
const lives = (s: Seam, ...l: number[]): void => { s.t = { ...s.t, players: s.t.players.map((p, i) => (l[i] === undefined ? p : { ...p, life: l[i] })) }; };

const D = 'Daredevil, Fearless Fighter';
const V = 'Voltaic Visionary // Volt-Charged Berserker';
const BREAK = { ...LAB[1], id: 'Lab Break', name: 'Lab Break', oracleText: 'Destroy target enchantment.' };

export default scenes([
  {
    id: 'S-ND8-01', seam: 'upkeep trigger × counters added first, X read after × doubled damage × damage passed on',
    setup: `You: Descent into Avernus (no counters), Furnace of Rath, ${D}. Opp and Cara: nothing. Everybody has 40 life. It is your main phase.`,
    steps: ["Play goes on to your next main phase; Descent's upkeep trigger resolves and Daredevil's trigger targets Opp", "Play goes on to your main phase after that; Descent's upkeep trigger resolves again and Daredevil's trigger targets Cara", 'Nobody does anything else; nobody attacks; no Treasure is used'],
    seats: [{ battlefield: ['Descent into Avernus', 'Furnace of Rath', D] }, {}, {}],
    play: (s) => { s.choose(0, 'Opp'); s.turnOf(0); s.mark('first'); s.choose(0, 'Cara'); s.turnOf(0); },
    facts: [
      q('How many descent counters are on Descent into Avernus in your first main phase after the start?', 2, '608.2c', (s) => s.counter('Descent into Avernus', 'descent'), 'first'),
      q('The life of You, Opp and Cara then', [36, 28, 36], '614.6', (s) => [s.life(0), s.life(1), s.life(2)], 'first'),
      q('How many Treasures do You, Opp and Cara control then?', [2, 2, 2], '608.2f', (s) => [s.count('Treasure', 0), s.count('Treasure', 1), s.count('Treasure', 2)], 'first'),
      q('How many Treasures do You, Opp and Cara control at the end?', [6, 6, 6], '608.2h', (s) => [s.count('Treasure', 0), s.count('Treasure', 1), s.count('Treasure', 2)]),
      q('The life of You, Opp and Cara at the end', [28, 20, 12], '614.6', (s) => [s.life(0), s.life(1), s.life(2)]),
    ],
  },
  {
    id: 'S-ND8-02', seam: "upkeep damage to each player × can't lose the game × a player leaving, then the permission gone",
    setup: 'You (2 life): Descent into Avernus (no counters), Platinum Angel. Opp (2 life): nothing. Cara (40 life): Lab Kill in hand. It is your main phase.',
    steps: ["Play goes on to your next main phase; Descent's upkeep trigger resolves on the way", 'In that main phase Cara casts Lab Kill on Platinum Angel; it resolves'],
    seats: [{ battlefield: ['Descent into Avernus', 'Platinum Angel'] }, {}, { hand: ['Lab Kill'] }],
    play: (s) => { lives(s, 2, 2); s.turnOf(0); s.mark('main'); s.casts('Lab Kill', 2, { at: 'Platinum Angel' }); s.all_(); },
    facts: [
      q('Your life in that main phase, before Lab Kill', 0, '120.3a', (s) => s.life(0), 'main'),
      q('Have You lost the game then?', false, '101.2', (s) => s.lost(0), 'main'),
      q('Has Opp lost the game then?', true, '704.5a', (s) => s.lost(1), 'main'),
      q("Cara's life and number of Treasures then", [38, 2], '608.2f', (s) => [s.life(2), s.count('Treasure', 2)], 'main'),
      q('Have You lost the game at the end?', true, '704.5a', (s) => s.lost(0)),
      q('Has Cara lost the game at the end?', false, '104.2a', (s) => s.lost(2)),
    ],
  },
  {
    id: 'S-ND8-03', seam: 'upkeep trigger × its source destroyed in response, X from the source as it last was',
    setup: 'You: Descent into Avernus with two descent counters. Opp: Lab Break (an instant: destroy target enchantment) in hand. 40 life each.',
    steps: ["In your next upkeep, with Descent's trigger on the stack, Opp casts Lab Break on Descent into Avernus", 'Lab Break resolves, then the trigger resolves'],
    made: [BREAK],
    seats: [{ battlefield: ['Descent into Avernus'] }, { hand: ['Lab Break'] }],
    play: (s) => {
      s.counters('Descent into Avernus', 'descent', 2);
      s.upTo('upkeep', 0); s.mark('upkeep'); s.casts('Lab Break', 1, { at: 'Descent into Avernus' }); s.all_();
    },
    facts: [
      q('How many descent counters does Descent into Avernus have before the trigger resolves?', 2, '608.2c', (s) => s.counter('Descent into Avernus', 'descent'), 'upkeep'),
      q('Where is Descent into Avernus at the end?', 'You graveyard', '701.8a', (s) => s.where('Descent into Avernus')),
      q('How many Treasures do You and Opp control?', [2, 2], '608.2h', (s) => [s.count('Treasure', 0), s.count('Treasure', 1)]),
      q('The life of You and Opp', [38, 38], '608.2h', (s) => [s.life(0), s.life(1)]),
    ],
  },
  {
    id: 'S-ND8-04', seam: 'manifest dread × attaching to the face-down creature × that creature sacrificed for the equip cost',
    setup: `You: ${D}, 5 Mountain, Dissection Tools in hand; Wurmcoil Engine on top of your library, Char second.`,
    steps: ['You cast Dissection Tools with the five Mountains; it resolves', 'Its trigger resolves: you manifest Wurmcoil Engine', 'You activate the equip ability of Dissection Tools targeting Daredevil, sacrificing the manifested creature', 'Everything resolves'],
    seats: [{ battlefield: [D, ...n(5, 'Mountain')], hand: ['Dissection Tools'], library: ['Wurmcoil Engine', 'Char'] }, {}],
    play: (s) => {
      s.casts('Dissection Tools', 0, { pay: 'lands' }); s.choose(0, 'Wurmcoil Engine'); s.all_(); s.mark('manifested');
      const w = s.perms('Wurmcoil Engine', 0)[0] ?? 'Wurmcoil Engine';
      s.choose(0, D); s.choose(0, w); s.activate('Dissection Tools', 0, 0); s.all_();
    },
    facts: [
      q('Were you offered Wurmcoil Engine and Char together to choose from?', true, '701.62a', (s) => s.askedOf(0, { offers: ['Wurmcoil Engine', 'Char'] }).length > 0, 'manifested'),
      q('Where is Char after the manifesting?', 'You graveyard', '701.62a', (s) => s.where('Char'), 'manifested'),
      q('Power/toughness of the manifested creature', '4/4', '708.2a', (s) => s.pt('Wurmcoil Engine'), 'manifested'),
      q('How many Phyrexian Wurm tokens do you control at the end?', 0, '603.10a', (s) => s.count('Phyrexian Wurm', 0)),
      q('Where is Wurmcoil Engine at the end?', 'You graveyard', '701.21a', (s) => s.where('Wurmcoil Engine')),
      q("Daredevil's power/toughness at the end", '5/5', '702.6a', (s) => s.pt(D)),
    ],
  },
  {
    id: 'S-ND8-05', seam: 'equip whose cost sacrifices its own target × a dies trigger that returns the card later',
    setup: `You: Dissection Tools attached to Lab Bear, Resurrection Orb attached to Lab Ox, ${D}. Opp: nothing.`,
    steps: ['You activate the equip ability of Dissection Tools targeting Lab Ox, sacrificing Lab Ox; everything resolves', 'You activate it again targeting Daredevil, sacrificing Lab Bear; everything resolves', "The turn goes on to Opp's main phase"],
    seats: [{ battlefield: ['Dissection Tools', 'Lab Bear', 'Resurrection Orb', 'Lab Ox', D] }, {}],
    play: (s) => {
      s.attached('Dissection Tools', 'Lab Bear'); s.attached('Resurrection Orb', 'Lab Ox');
      s.choose(0, 'Lab Ox'); s.choose(0, 'Lab Ox'); s.activate('Dissection Tools', 0, 0); s.all_(); s.mark('one');
      s.choose(0, D); s.choose(0, 'Lab Bear'); s.activate('Dissection Tools', 0, 0); s.all_(); s.mark('two');
      s.turnOf(1);
    },
    facts: [
      q('What is Dissection Tools attached to after the first activation?', 'Lab Bear', '608.2b', (s) => s.onto('Dissection Tools'), 'one'),
      q('Where is Lab Ox after the first activation?', 'You graveyard', '603.7', (s) => s.where('Lab Ox'), 'one'),
      q('What is Dissection Tools attached to after the second activation?', D, '702.6a', (s) => s.onto('Dissection Tools'), 'two'),
      q("Where is Lab Ox in Opp's main phase?", 'You battlefield', '603.7c', (s) => s.where('Lab Ox')),
      q("What is Resurrection Orb attached to in Opp's main phase?", 'nothing', '400.7', (s) => s.onto('Resurrection Orb')),
      q("Where is Lab Bear in Opp's main phase?", 'You graveyard', '701.21a', (s) => s.where('Lab Bear')),
    ],
  },
  {
    id: 'S-ND8-06', seam: 'copy of the next spell × new target for the copy only × the original without a legal target',
    setup: `You: Cursed Recording (no counters), ${D}, Char in hand. Opp: Lab Ox, Lab Bounce in hand. Cara: nothing. 40 life each.`,
    steps: ["You activate Cursed Recording's tap ability; it resolves", "You cast Char on Lab Ox; Cursed Recording's two triggers resolve (either order), and you choose Opp as the new target of the copy", 'With the copy and Char on the stack, Opp casts Lab Bounce on Lab Ox', "Everything resolves; Daredevil's triggers, if any, target Cara"],
    seats: [{ battlefield: ['Cursed Recording', D], hand: ['Char'] }, { battlefield: ['Lab Ox'], hand: ['Lab Bounce'] }, {}],
    play: (s) => {
      s.activate('Cursed Recording', 0, 0); s.all_();
      s.order(0, 'copy it', 'time counter'); s.casts('Char', 0, { at: 'Lab Ox' }); s.choose(0, 'Opp'); s.resolve(2); s.mark('copied');
      s.casts('Lab Bounce', 1, { at: 'Lab Ox' }); s.choose(0, 'Cara'); s.all_();
    },
    facts: [
      q('How many spells are on the stack once both triggers of Cursed Recording have resolved?', 2, '707.10', (s) => s.stack().length, 'copied'),
      q('How many time counters are on Cursed Recording at the end?', 1, '707.10', (s) => s.counter('Cursed Recording', 'time')),
      q('Your life at the end', 38, '608.2b', (s) => s.life(0)),
      q("Opp's life at the end", 36, '707.10c', (s) => s.life(1)),
      q("Cara's life at the end", 38, '608.2b', (s) => s.life(2)),
      q('Where is Lab Ox?', 'Opp hand', '608.2b', (s) => s.where('Lab Ox')),
    ],
  },
  {
    id: 'S-ND8-07', seam: 'one ability damaging a creature and its controller × lifelink and deathtouch × two enchantment and creature triggers',
    setup: `You: Orcish Cannoneers with Basilisk Collar attached, Repercussion, ${D}. Opp: Lab Ox (3/3). Cara: nothing. 40 life each.`,
    steps: ['You activate Orcish Cannoneers targeting Lab Ox', "Everything resolves; Daredevil's triggers target Cara"],
    seats: [{ battlefield: ['Orcish Cannoneers', 'Basilisk Collar', 'Repercussion', D] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => { s.attached('Basilisk Collar', 'Orcish Cannoneers'); s.activate('Orcish Cannoneers', 0, 0, { at: 'Lab Ox' }); s.choose(0, 'Cara'); s.all_(); },
    facts: [
      q('Your life at the end', 42, '120.3f', (s) => s.life(0)),
      q("Opp's life at the end", 38, '603.2', (s) => s.life(1)),
      q("Cara's life at the end", 37, '603.2', (s) => s.life(2)),
      q('Where is Lab Ox?', 'Opp graveyard', '702.2b', (s) => s.where('Lab Ox')),
      q('Where is Orcish Cannoneers?', 'You battlefield', '120.3', (s) => s.where('Orcish Cannoneers')),
    ],
  },
  {
    id: 'S-ND8-08', seam: 'activated ability × its source killed in response, lifelink as it last was',
    setup: `You: Orcish Cannoneers with Shadowspear attached, ${D}. Opp: Lab Kill in hand. Cara: nothing. 40 life each.`,
    steps: ['You activate Orcish Cannoneers targeting Opp', 'In response Opp casts Lab Kill on Orcish Cannoneers', "Everything resolves; Daredevil's trigger targets Cara"],
    seats: [{ battlefield: ['Orcish Cannoneers', 'Shadowspear', D] }, { hand: ['Lab Kill'] }, {}],
    play: (s) => { s.attached('Shadowspear', 'Orcish Cannoneers'); s.activate('Orcish Cannoneers', 0, 0, { at: 'Opp' }); s.casts('Lab Kill', 1, { at: 'Orcish Cannoneers' }); s.choose(0, 'Cara'); s.all_(); },
    facts: [
      q('Where is Orcish Cannoneers?', 'You graveyard', '701.8a', (s) => s.where('Orcish Cannoneers')),
      q("Opp's life", 38, '113.7a', (s) => s.life(1)),
      q('Your life', 42, '702.15c', (s) => s.life(0)),
      q("Cara's life", 37, '608.2h', (s) => s.life(2)),
      q('What is Shadowspear attached to?', 'nothing', '704.5n', (s) => s.onto('Shadowspear')),
    ],
  },
  {
    id: 'S-ND8-09', seam: "an opponent's copy of an activated ability × who 'you' is, whose source it is × a trigger on damage to an opponent",
    setup: "You: Orcish Cannoneers, Chandra's Incinerator. Opp: Lab Ox (3/3), Return the Favor in hand. Cara: no creatures. 40 life each.",
    steps: ['You activate Orcish Cannoneers targeting Cara', "Opp casts Return the Favor with only its first mode (copy), targeting that ability; it resolves and Opp chooses You as the copy's new target", "Everything resolves; whenever Chandra's Incinerator triggers and Lab Ox can be targeted, it is"],
    seats: [{ battlefield: ['Orcish Cannoneers', "Chandra's Incinerator"] }, { battlefield: ['Lab Ox'], hand: ['Return the Favor'] }, {}],
    play: (s) => {
      s.activate('Orcish Cannoneers', 0, 0, { at: 'Cara' });
      s.modes(1, 0); s.casts('Return the Favor', 1, { at: 'Orcish Cannoneers' }); s.choose(1, 'You'); s.resolve(); s.mark('copied');
      s.choose(0, 'Lab Ox'); s.all_();
    },
    facts: [
      q('How many abilities are on the stack once Return the Favor has resolved?', 2, '707.10', (s) => s.stack().length, 'copied'),
      q('Your life at the end', 35, '707.10', (s) => s.life(0)),
      q("Opp's life at the end", 37, '707.10', (s) => s.life(1)),
      q("Cara's life at the end", 38, '707.10c', (s) => s.life(2)),
      q('Where is Lab Ox?', 'Opp graveyard', '603.2', (s) => s.where('Lab Ox')),
    ],
  },
  {
    id: 'S-ND8-10', seam: 'damage counted from lands on resolution × a land sacrificed in response × life that stops at 1',
    setup: `You (3 life): Fortune Thief (face up), ${D}, 4 Mountain, Barbarian Ring, Acidic Soil in hand, 7 Island in the graveyard. Opp (40): 2 Forest. Cara (40): no lands.`,
    steps: ['You cast Acidic Soil with three Mountains', "In response you activate Barbarian Ring's sacrifice ability targeting Opp, paying with the fourth Mountain", "Everything resolves; Daredevil's trigger targets Cara"],
    seats: [{ battlefield: ['Fortune Thief', D, ...n(4, 'Mountain'), 'Barbarian Ring'], hand: ['Acidic Soil'], graveyard: n(7, 'Island') }, { battlefield: n(2, 'Forest') }, {}],
    play: (s) => { lives(s, 3); s.casts('Acidic Soil', 0, { pay: n(3, 'Mountain') }); s.activate('Barbarian Ring', 0, 0, { at: 'Opp', pay: ['Mountain'] }); s.choose(0, 'Cara'); s.all_(); },
    facts: [
      q('Where is Barbarian Ring?', 'You graveyard', '602.2b', (s) => s.where('Barbarian Ring')),
      q('Your life at the end', 1, '120.4c', (s) => s.life(0)),
      q("Opp's life at the end", 36, '608.2h', (s) => s.life(1)),
      q("Cara's life at the end", 36, '120.4c', (s) => s.life(2)),
      q('Have You lost the game?', false, '704.5a', (s) => s.lost(0)),
    ],
  },
  {
    id: 'S-ND8-11', seam: 'mana counted from tapped lands × a copy of the spell, each counting for itself × floating mana spent on X',
    setup: 'You: Cursed Recording (no counters), 5 Mountain, hand Mana Geyser and Rolling Earthquake. Opp: 4 Mountain, 2 Forest, Char in hand. Cara: 3 Mountain, Orcish Cannonade in hand. 40 life each, no creatures.',
    steps: ['Cara casts Orcish Cannonade at Opp with three Mountains; it resolves', "You activate Cursed Recording's tap ability; it resolves", "You cast Mana Geyser with your five Mountains; Cursed Recording's two triggers resolve (either order), then the copy resolves", 'With Mana Geyser still on the stack, Opp casts Char at You with four Mountains', 'Char resolves, then Mana Geyser', 'In the same phase you try to cast Rolling Earthquake with X = 10', 'You then cast it with X = 9; it resolves'],
    seats: [{ battlefield: ['Cursed Recording', ...n(5, 'Mountain')], hand: ['Mana Geyser', 'Rolling Earthquake'] }, { battlefield: [...n(4, 'Mountain'), ...n(2, 'Forest')], hand: ['Char'] }, { battlefield: n(3, 'Mountain'), hand: ['Orcish Cannonade'] }],
    play: (s) => {
      s.casts('Orcish Cannonade', 2, { at: 'Opp', pay: n(3, 'Mountain') }); s.all_();
      s.activate('Cursed Recording', 0, 0); s.all_();
      s.order(0, 'copy it', 'time counter'); s.casts('Mana Geyser', 0, { pay: 'lands' }); s.resolve(3); s.mark('copy gone');
      s.casts('Char', 1, { at: 'You', pay: n(4, 'Mountain') }); s.all_(); s.mark('mana');
      note(s).a = s.tries(() => s.casts('Rolling Earthquake', 0, { x: 10, pay: 'lands' }));
      note(s).b = s.tries(() => s.casts('Rolling Earthquake', 0, { x: 9, pay: 'lands' })); s.all_();
    },
    facts: [
      q('What is on the stack once the copy has resolved?', ['Mana Geyser'], '707.10', (s) => s.stack(), 'copy gone'),
      q('The life of You, Opp and Cara before Rolling Earthquake', [36, 36, 37], '120.3a', (s) => [s.life(0), s.life(1), s.life(2)], 'mana'),
      q('Could You cast Rolling Earthquake with X = 10?', false, '608.2h', (s) => note(s).a),
      q('Could You cast Rolling Earthquake with X = 9?', true, '106.4', (s) => note(s).b),
      q('The life of You, Opp and Cara at the end', [27, 27, 28], '107.3a', (s) => [s.life(0), s.life(1), s.life(2)]),
      q('How many time counters are on Cursed Recording at the end?', 2, '707.10', (s) => s.counter('Cursed Recording', 'time')),
    ],
  },
  {
    id: 'S-ND8-12', seam: 'seventh counter × copy of the same spell × damage from three sources passed on',
    setup: `You: Cursed Recording with six time counters, ${D}, 2 Mountain, Flame Rift in hand. Opp and Cara: nothing. 40 life each.`,
    steps: ["You activate Cursed Recording's tap ability; it resolves", 'You cast Flame Rift with the two Mountains', "Everything resolves (Cursed Recording's two triggers in either order); every trigger of Daredevil targets Opp"],
    seats: [{ battlefield: ['Cursed Recording', D, ...n(2, 'Mountain')], hand: ['Flame Rift'] }, {}, {}],
    play: (s) => {
      s.counters('Cursed Recording', 'time', 6); s.activate('Cursed Recording', 0, 0); s.all_();
      s.casts('Flame Rift', 0, { pay: 'lands' }); s.choose(0, 'Opp'); s.choose(0, 'Opp'); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('How many time counters are on Cursed Recording at the end?', 0, '608.2c', (s) => s.counter('Cursed Recording', 'time')),
      q('Where is Cursed Recording?', 'You battlefield', '608.2c', (s) => s.where('Cursed Recording')),
      q('Your life at the end', 12, '707.10', (s) => s.life(0)),
      q("Opp's life at the end", 4, '603.2', (s) => s.life(1)),
      q("Cara's life at the end", 32, '707.10', (s) => s.life(2)),
    ],
  },
  {
    id: 'S-ND8-13', seam: 'commander dying with an Equipment that returns it × its own damage trigger from beyond × command zone declined',
    setup: `You: commander ${D} on the battlefield with Resurrection Orb attached, Char in hand. Opp: nothing. Cara: nothing. 40 life each.`,
    steps: ['You cast Char targeting Daredevil; it resolves', "Daredevil's trigger targets Opp; You leave Daredevil in the graveyard when asked about the command zone", 'All triggers resolve', "The turn goes on to Opp's main phase"],
    seats: [{ command: [D], battlefield: ['Resurrection Orb'], hand: ['Char'] }, {}, {}],
    play: (s) => { s.bring(D); s.attached('Resurrection Orb', D); s.casts('Char', 0, { at: D }); s.no(0); s.choose(0, 'Opp'); s.all_(); s.mark('main'); s.turnOf(1); },
    facts: [
      q('Were you asked whether to put Daredevil into the command zone?', true, '903.9a', (s) => s.askedOf(0, { kind: 'may' }).length > 0, 'main'),
      q('Where is Daredevil once all triggers have resolved, still in your main phase?', 'You graveyard', '603.7', (s) => s.where(D), 'main'),
      q("Opp's life then", 38, '603.2', (s) => s.life(1), 'main'),
      q('Your life then', 40, '702.15c', (s) => s.life(0), 'main'),
      q("Where is Daredevil in Opp's main phase?", 'You battlefield', '603.7c', (s) => s.where(D)),
      q("What is Resurrection Orb attached to in Opp's main phase?", 'nothing', '400.7', (s) => s.onto('Resurrection Orb')),
    ],
  },
  {
    id: 'S-ND8-14', seam: 'double-faced creature × land played from exile transforms it × dies on its back face and returns',
    setup: "You: Voltaic Visionary (front face up) with Resurrection Orb attached; Fogwell's Gym on top of your library. Opp: Lab Kill in hand. 40 life each.",
    steps: ["You activate Voltaic Visionary's ability; it resolves", "You play Fogwell's Gym from exile; the trigger resolves", 'Opp casts Lab Kill on the creature; everything resolves', "The turn goes on to Opp's main phase"],
    seats: [{ battlefield: [V, 'Resurrection Orb'], library: ["Fogwell's Gym"] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.attached('Resurrection Orb', V); s.activate(V, 0, 0); s.all_(); s.mark('exiled');
      s.land("Fogwell's Gym", 0); s.all_(); s.mark('played');
      s.casts('Lab Kill', 1, { at: V }); s.all_(); s.turnOf(1);
    },
    facts: [
      q('Your life after the ability has resolved', 40, '120.3f', (s) => s.life(0), 'exiled'),
      q("Where is Fogwell's Gym then?", 'You exile', '608.2c', (s) => s.where("Fogwell's Gym"), 'exiled'),
      q("The creature's power/toughness after the land was played and the trigger resolved", '4/3', '701.27a', (s) => s.pt(V), 'played'),
      q("The creature's power/toughness in Opp's main phase", '3/1', '712.11', (s) => s.pt(V)),
      q("Is it tapped in Opp's main phase?", false, '110.5b', (s) => s.tapped(V)),
    ],
  },
  {
    id: 'S-ND8-15', seam: 'living weapon × the token left bare × lifelink gone before the ability resolves',
    setup: 'You: Orcish Cannoneers (1/3), 13 Mountain, Batterskull in hand. Opp: nothing. 40 life each.',
    steps: ['You cast Batterskull with five Mountains; it and its trigger resolve', "You activate Batterskull's equip ability with five Mountains, targeting Orcish Cannoneers; it resolves", 'You activate Orcish Cannoneers targeting Opp', "In response you activate Batterskull's return ability with three Mountains", 'Everything resolves'],
    seats: [{ battlefield: ['Orcish Cannoneers', ...n(13, 'Mountain')], hand: ['Batterskull'] }, {}],
    play: (s) => {
      s.casts('Batterskull', 0, { pay: 'lands' }); s.all_(); s.mark('weapon');
      s.activate('Batterskull', 1, 0, { at: 'Orcish Cannoneers', pay: 'lands' }); s.all_(); s.mark('equipped');
      s.activate('Orcish Cannoneers', 0, 0, { at: 'Opp' }); s.activate('Batterskull', 0, 0, { pay: 'lands' }); s.all_();
    },
    facts: [
      q('Power/toughness of the Phyrexian Germ after the living weapon trigger', '4/4', '702.92a', (s) => s.pt('Phyrexian Germ', 0), 'weapon'),
      q('How many Phyrexian Germs do you control after the equip ability has resolved?', 0, '704.5f', (s) => s.count('Phyrexian Germ', 0), 'equipped'),
      q("Orcish Cannoneers' power/toughness then", '5/7', '702.6a', (s) => s.pt('Orcish Cannoneers'), 'equipped'),
      q('Your life at the end', 37, '608.2h', (s) => s.life(0)),
      q("Opp's life at the end", 38, '120.3a', (s) => s.life(1)),
      q('Where is Batterskull at the end?', 'You hand', '400.7', (s) => s.where('Batterskull')),
    ],
  },
  {
    id: 'S-ND8-16', seam: 'attack trigger with the mana value of a modal double-faced card with X × lifelink on every part of the damage',
    setup: `You: ${D} with Batterskull attached; Shatterskull Smashing on top of your library. Opp and Cara: no creatures. 40 life each.`,
    steps: ['You attack Opp with Daredevil', "Its attack trigger resolves; Daredevil's other trigger targets Cara and resolves", 'No blocks; combat damage is dealt', 'You do not play the exiled card'],
    seats: [{ battlefield: [D, 'Batterskull'], library: ['Shatterskull Smashing // Shatterskull, the Hammer Pass'] }, {}, {}],
    play: (s) => { s.attached('Batterskull', D); s.choose(0, 'Cara'); s.attacks([D], 1); s.all_(); s.mark('triggers'); s.blocks(); s.damage(); },
    facts: [
      q('Your life after the triggers, before blocks', 42, '702.15b', (s) => s.life(0), 'triggers'),
      q("Cara's life then", 38, '202.3', (s) => s.life(2), 'triggers'),
      q('Is Daredevil tapped then?', false, '702.20b', (s) => s.tapped(D), 'triggers'),
      q("Opp's life after combat", 33, '510.2', (s) => s.life(1)),
      q('Your life after combat', 49, '702.15b', (s) => s.life(0)),
      q('Where is Shatterskull Smashing?', 'You exile', '608.2c', (s) => s.where('Shatterskull Smashing')),
    ],
  },
  {
    id: 'S-ND8-17', seam: 'half of each life total × doubled × losing players gone before the next trigger chooses',
    setup: `You (21 life): Heartless Hidetsugu, Furnace of Rath, ${D}. Opp (40 life), Cara (39 life), Dani (15 life): nothing.`,
    steps: ["You activate Heartless Hidetsugu's ability; it resolves", "Daredevil's trigger targets Cara and resolves"],
    seats: [{ battlefield: ['Heartless Hidetsugu', 'Furnace of Rath', D] }, {}, {}, {}],
    play: (s) => { lives(s, 21, 40, 39, 15); s.activate('Heartless Hidetsugu', 0, 0); s.choose(0, 'Cara'); s.resolve(); s.mark('half'); s.all_(); },
    facts: [
      q("The life of You, Cara and Dani when Hidetsugu's ability has resolved", [1, 1, 1], '107.1a', (s) => [s.life(0), s.life(2), s.life(3)], 'half'),
      q('Has Opp lost the game then?', true, '704.5a', (s) => s.lost(1), 'half'),
      q("Were you offered Opp as a target for Daredevil's trigger?", false, '704.3', (s) => s.askedOf(0, { offers: ['Opp'] }).length > 0),
      q('Has Cara lost the game at the end?', true, '704.5a', (s) => s.lost(2)),
      q('Have You or Dani lost the game at the end?', [false, false], '704.5a', (s) => [s.lost(0), s.lost(3)]),
    ],
  },
  {
    id: 'S-ND8-18', seam: "a player who can't lose at negative life × half of that life × life totals exchanged",
    setup: 'You (1 life): Platinum Angel, Heartless Hidetsugu, Soul Conduit, Flame Rift in hand. Opp and Cara: 40 life, nothing.',
    steps: ['You cast Flame Rift; it resolves', "You activate Heartless Hidetsugu's ability; it resolves", "You activate Soul Conduit's ability targeting You and Opp; it resolves"],
    seats: [{ battlefield: ['Platinum Angel', 'Heartless Hidetsugu', 'Soul Conduit'], hand: ['Flame Rift'] }, {}, {}],
    play: (s) => {
      lives(s, 1); s.casts('Flame Rift', 0); s.all_(); s.mark('rift');
      s.activate('Heartless Hidetsugu', 0, 0); s.all_(); s.mark('half');
      s.choose(0, 'You', 'Opp'); s.activate('Soul Conduit', 0, 0); s.all_();
    },
    facts: [
      q('Your life after Flame Rift', -3, '120.3a', (s) => s.life(0), 'rift'),
      q("The life of You, Opp and Cara after Hidetsugu's ability", [-3, 18, 18], '107.1b', (s) => [s.life(0), s.life(1), s.life(2)], 'half'),
      q('Your life after the exchange', 18, '701.12c', (s) => s.life(0)),
      q('Has Opp lost the game at the end?', true, '704.5a', (s) => s.lost(1)),
      q('Have You or Cara lost the game at the end?', [false, false], '101.2', (s) => [s.lost(0), s.lost(2)]),
    ],
  },
  {
    id: 'S-ND8-19', seam: 'coins flipped again and again within one spell × one trigger per time damaged × once each turn',
    setup: `You: ${D}, Stick, Fearless Mentor, Mana Clash in hand; Char on top of your library, Blasphemous Act second. Opp and Cara: nothing. 40 life each.`,
    steps: ['You cast Mana Clash targeting Opp', 'First flips: You tails, Opp tails. Second: You tails, Opp heads. Third: both heads', "All triggers resolve; one trigger of Daredevil targets Opp, and if there is another it targets Cara; nothing exiled is played"],
    seats: [{ battlefield: [D, 'Stick, Fearless Mentor'], hand: ['Mana Clash'], library: ['Char', 'Blasphemous Act'] }, {}, {}],
    play: (s) => {
      s.casts('Mana Clash', 0, { at: 'Opp' });
      s.rolls(0, 2); s.rolls(1, 2); s.rolls(0, 2); s.rolls(1, 1); s.rolls(0, 1); s.rolls(1, 1);
      s.choose(0, 'Opp'); s.choose(0, 'Cara'); s.all_();
    },
    facts: [
      q('Your life at the end', 38, '608.2c', (s) => s.life(0)),
      q("Opp's life at the end", 38, '603.2c', (s) => s.life(1)),
      q("Cara's life at the end", 39, '603.2c', (s) => s.life(2)),
      q('Where is Char?', 'You exile', '603.2', (s) => s.where('Char')),
      q('Where is Blasphemous Act?', 'You library', '603.2', (s) => s.where('Blasphemous Act')),
    ],
  },
  {
    id: 'S-ND8-20', seam: 'cost counted from creatures and reduced again × a trigger for each creature dealt damage, many of them dead',
    setup: `You: ${D}, Repercussion, Ruby Medallion, 6 Mountain, Blasphemous Act in hand. Opp: Lab Ox, Lab Bear. Cara: Wurmcoil Engine. 40 life each.`,
    steps: ['You cast Blasphemous Act, paying with Mountains', 'Everything resolves'],
    seats: [{ battlefield: [D, 'Repercussion', 'Ruby Medallion', ...n(6, 'Mountain')], hand: ['Blasphemous Act'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }, { battlefield: ['Wurmcoil Engine'] }],
    play: (s) => { s.casts('Blasphemous Act', 0, { pay: 'lands' }); s.mark('cast'); s.all_(); },
    facts: [
      q('How many of your 6 Mountains are untapped after casting?', 2, '601.2f', (s) => free(s, 0, 'Mountain'), 'cast'),
      q('Your life at the end', 27, '603.2c', (s) => s.life(0)),
      q("Opp's life at the end", 14, '603.2c', (s) => s.life(1)),
      q("Cara's life at the end", 27, '603.2c', (s) => s.life(2)),
      q('How many Phyrexian Wurm tokens does Cara control?', 2, '603.10a', (s) => s.count('Phyrexian Wurm', 2)),
    ],
  },
  {
    id: 'S-ND8-21', seam: 'blockers exchanged after blocks × a land that hurts its own side as it is tapped',
    setup: `You: Sorrow's Path, Volcano Hellion (6/5), Orcish Artillery (1/3), ${D}. Opp: Lab Ox (3/3), Lab Bear (2/2). Cara: nothing. 40 life each. The creatures have been there since before this turn.`,
    steps: ['You attack Opp with Volcano Hellion and Orcish Artillery', 'Lab Bear blocks Volcano Hellion, Lab Ox blocks Orcish Artillery', "You activate Sorrow's Path targeting Lab Bear and Lab Ox; everything resolves; Daredevil's trigger targets Opp", 'Combat damage is dealt'],
    seats: [{ battlefield: ["Sorrow's Path", 'Volcano Hellion', 'Orcish Artillery', D] }, { battlefield: ['Lab Ox', 'Lab Bear'] }, {}],
    play: (s) => {
      s.attacks(['Volcano Hellion', 'Orcish Artillery'], 1); s.blocks([['Lab Bear', 'Volcano Hellion'], ['Lab Ox', 'Orcish Artillery']]);
      s.choose(0, 'Lab Bear', 'Lab Ox'); s.activate("Sorrow's Path", 0, 0); s.choose(0, 'Opp'); s.all_(); s.mark('path'); s.damage();
    },
    facts: [
      q("The life of You and Opp once Sorrow's Path is done, before combat damage", [38, 38], '603.2', (s) => [s.life(0), s.life(1)], 'path'),
      q('Where is Lab Bear after combat?', 'Opp battlefield', '510.1c', (s) => s.where('Lab Bear')),
      q('Where is Lab Ox after combat?', 'Opp graveyard', '510.1c', (s) => s.where('Lab Ox')),
      q('Where is Volcano Hellion after combat?', 'You graveyard', '704.5g', (s) => s.where('Volcano Hellion')),
      q('Where is Orcish Artillery after combat?', 'You graveyard', '704.5g', (s) => s.where('Orcish Artillery')),
    ],
  },
  {
    id: 'S-ND8-22', seam: "blockers that can't be exchanged (flying) × the land's own trigger × a trigger for each creature dealt damage",
    setup: "You: Sorrow's Path, Platinum Angel (4/4 flying), Orcish Artillery (1/3), Repercussion. Opp: Lab Dragon (5/5 flying), Lab Bear (2/2). 40 life each. The creatures have been there since before this turn.",
    steps: ['You attack Opp with Platinum Angel and Orcish Artillery', 'Lab Dragon blocks Platinum Angel, Lab Bear blocks Orcish Artillery', "You activate Sorrow's Path targeting Lab Dragon and Lab Bear; everything resolves", 'Combat damage is dealt and all triggers resolve'],
    seats: [{ battlefield: ["Sorrow's Path", 'Platinum Angel', 'Orcish Artillery', 'Repercussion'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }],
    play: (s) => {
      s.attacks(['Platinum Angel', 'Orcish Artillery'], 1); s.blocks([['Lab Dragon', 'Platinum Angel'], ['Lab Bear', 'Orcish Artillery']]);
      s.choose(0, 'Lab Dragon', 'Lab Bear'); s.activate("Sorrow's Path", 0, 0); s.all_(); s.mark('path'); s.damage();
    },
    facts: [
      q("Your life once Sorrow's Path and everything it triggered is done, before combat damage", 34, '603.2c', (s) => s.life(0), 'path'),
      q('Where is Lab Bear after combat?', 'Opp battlefield', '509.1b', (s) => s.where('Lab Bear')),
      q('Where is Platinum Angel after combat?', 'You graveyard', '704.5g', (s) => s.where('Platinum Angel')),
      q("Opp's life at the end", 35, '603.2c', (s) => s.life(1)),
      q('Your life at the end', 27, '603.2c', (s) => s.life(0)),
    ],
  },
  {
    id: 'S-ND8-23', seam: 'enters trigger with two recipients × a cost reduced by damage dealt to opponents this turn',
    setup: `You: ${D}, 8 Mountain, hand Spicy Oatmeal Pizza and Chandra's Incinerator. Opp: Lab Ox. Cara: nothing. 40 life each.`,
    steps: ['You cast Spicy Oatmeal Pizza with Mountains; its trigger targets Lab Ox', "Everything resolves; Daredevil's trigger targets Cara", "You cast Chandra's Incinerator with Mountains; it resolves", "You activate Spicy Oatmeal Pizza's sacrifice ability with two Mountains; it resolves"],
    seats: [{ battlefield: [D, ...n(8, 'Mountain')], hand: ['Spicy Oatmeal Pizza', "Chandra's Incinerator"] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => {
      s.casts('Spicy Oatmeal Pizza', 0, { pay: 'lands' }); s.choose(0, 'Lab Ox'); s.choose(0, 'Cara'); s.all_(); s.mark('pizza');
      s.casts("Chandra's Incinerator", 0, { pay: 'lands' }); s.all_(); s.mark('incinerator');
      s.activate('Spicy Oatmeal Pizza', 0, 0, { pay: 'lands' }); s.all_();
    },
    facts: [
      q("The life of You, Opp and Cara before Chandra's Incinerator is cast", [37, 40, 37], '120.3a', (s) => [s.life(0), s.life(1), s.life(2)], 'pizza'),
      q('Where is Lab Ox then?', 'Opp graveyard', '704.5g', (s) => s.where('Lab Ox'), 'pizza'),
      q("How many of your 8 Mountains are untapped after Chandra's Incinerator was cast?", 2, '601.2f', (s) => free(s, 0, 'Mountain'), 'incinerator'),
      q('Your life at the end', 40, '119.3', (s) => s.life(0)),
      q('Where is Spicy Oatmeal Pizza at the end?', 'You graveyard', '602.2b', (s) => s.where('Spicy Oatmeal Pizza')),
    ],
  },
  {
    id: 'S-ND8-24', seam: 'mana ability that deals damage as it resolves × triggers on tapping lands × damage passed on',
    setup: `You: Tarnished Citadel, Mountain, Manabarbs, ${D}, Flame Rift in hand. Opp and Cara: nothing. 40 life each.`,
    steps: ["You activate Tarnished Citadel's second ability for one red mana", "The triggers resolve; every trigger of Daredevil in this scene targets Opp", 'In the same phase you cast Flame Rift with that mana and the Mountain', 'Everything resolves'],
    seats: [{ battlefield: ['Tarnished Citadel', 'Mountain', 'Manabarbs', D], hand: ['Flame Rift'] }, {}, {}],
    play: (s) => {
      s.choose(0, 'ed'); for (let i = 0; i < 4; i++) s.choose(0, 'Opp');
      s.activate('Tarnished Citadel', 1, 0, { mana: true }); s.mark('tapped'); s.all_(); s.mark('settled');
      note(s).a = s.tries(() => s.casts('Flame Rift', 0, { pay: 'lands' })); s.all_();
    },
    facts: [
      q('Your life right after the mana ability, before anything on the stack resolves', 37, '605.3b', (s) => s.life(0), 'tapped'),
      q('How many abilities are on the stack at that moment?', 2, '603.3', (s) => s.stack().length, 'tapped'),
      q('The life of You and Opp when those triggers and what they caused have resolved', [36, 36], '603.2', (s) => [s.life(0), s.life(1)], 'settled'),
      q('Could You cast Flame Rift that way?', true, '106.4', (s) => note(s).a),
      q('The life of You, Opp and Cara at the end', [31, 27, 36], '603.2', (s) => [s.life(0), s.life(1), s.life(2)]),
    ],
  },
]);
