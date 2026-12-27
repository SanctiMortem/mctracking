import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
const raw = (s: Seam) => s as any;
/** Untapped permanents with this name a seat controls. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !raw(s).t.cards[i].tapped).length;
const grave = (s: Seam, seat: number): number => raw(s).t.players[seat].zones.graveyard.length;
const line = (s: Seam, i: string): string => raw(s).chars(i).typeLine;
const size = (s: Seam, i: string): string => { const c = raw(s).chars(i); return `${c.power}/${c.toughness}`; };
/** Power/toughness of every permanent of You with this name, sorted. */
const sizes = (s: Seam, name: string): string[] => s.perms(name, 0).map((i) => size(s, i)).sort();
/** The permanent of You with this name and this word in its type line (its name when there is none, so that the play goes on). */
const typed = (s: Seam, name: string, word: string): string => s.perms(name, 0).find((i) => line(s, i).includes(word)) ?? name;
/** Phyrexian creature tokens of You (transformed Incubators). */
const phyrexians = (s: Seam): string[] => (raw(s).t.players[0].zones.battlefield as string[]).filter((i) => /Creature.*Phyrexian/.test(line(s, i)) && !raw(s).name(i).includes('Seedshark'));
const MODES = ['choose_modes', 'choose_option'] as any;
const SEVEN = 'Seven of Nine', SKULKER = 'Chasm Skulker', TALRAND = 'Talrand, Sky Summoner', VISION = 'Vision, Synthezoid Avenger', KOBAYASHI = 'Kobayashi Maru Scenario';
const GARAK = 'Elim Garak, Simple Tailor', SLIP = 'Slip Out the Back', GUARD = 'You See a Guard Approach', JITTE = "Umezawa's Jitte", RETREAT = 'Retreat to Coralhelm', SUMMONINGS = 'Metallurgic Summonings';
/** To the next upkeep of You, `last` being the seat whose turn comes just before. */
const myUpkeep = (s: Seam, last: number) => { s.turnOf(last as never); s.go('upkeep'); };

export default scenes([
  {
    id: 'S-ND3-01', seam: 'a counterspell with a price nobody pays × triggers on casting and on choosing a mode',
    setup: 'You: Seven of Nine, Talrand, Sky Summoner, Island, Swamp, Theorix Charm in hand (the only card there). Opp: 2 untapped Islands, Lab Kill in hand. It is the main phase of You.',
    steps: ['Opp casts Lab Kill on Talrand (paid with other mana, the Islands stay untapped)', 'You respond with Theorix Charm, paying with Island and Swamp, choosing the counter mode, targeting Lab Kill', 'Everything resolves; if Opp is asked to pay, Opp says no'],
    seats: [{ battlefield: [SEVEN, TALRAND, 'Island', 'Swamp'], hand: ['Theorix Charm'] }, { battlefield: n(2, 'Island'), hand: ['Lab Kill'] }],
    play: (s) => { s.casts('Lab Kill', 1, { at: TALRAND }); s.modes(0, 0); s.casts('Theorix Charm', 0, { at: 'Lab Kill', pay: 'lands' }); s.mark('cast'); s.no(1); s.all_(); },
    facts: [
      q('How many spells and abilities are on the stack when the Charm has been cast and the triggers have been put there?', 4, '603.3b', (s) => s.stack().length, 'cast'),
      q('Was Opp asked whether to pay, and was You?', [true, false], '118.12a', (s) => [s.askedOf(1, { kind: ['pay', 'may'] }).length > 0, s.askedOf(0, { kind: ['pay', 'may'] }).length > 0]),
      q('Where are Lab Kill and Talrand at the end?', ['Opp graveyard', 'You battlefield'], '701.6a', (s) => [s.where('Lab Kill'), s.where(TALRAND)]),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
      q('How many Drake tokens does You control at the end?', 1, '601.2i', (s) => s.count('Drake', 0)),
      q("How many of Opp's 2 Islands are untapped at the end?", 2, '118.12', (s) => free(s, 1, 'Island')),
    ],
  },
  {
    id: 'S-ND3-02', seam: 'a counterspell with a price that is paid × a creature spell beside it × each opponent × a stun counter',
    setup: "You (40 life): Elim Garak, Simple Tailor, Island, Swamp, Theorix Charm in hand. Opp (40): 2 untapped Islands, Lab Zap (3 damage to any target) and Subcommander T'Pol in hand. Cara (40): nothing. It is the main phase of You.",
    steps: ['Opp casts Lab Zap at Cara (paid with other mana)', "With Lab Zap on the stack Opp casts Subcommander T'Pol (paid with other mana)", 'With both on the stack You casts Theorix Charm, paying with Island and Swamp, choosing the counter mode, targeting Lab Zap', 'Everything resolves; Opp pays {2} with the two Islands when asked', "For T'Pol's enters trigger Opp chooses the tap-and-stun mode, targeting Elim Garak", 'The game goes on to the next main phase of You; nobody does anything else'],
    seats: [{ battlefield: [GARAK, 'Island', 'Swamp'], hand: ['Theorix Charm'] }, { battlefield: n(2, 'Island'), hand: ['Lab Zap', "Subcommander T'Pol"] }, {}],
    play: (s) => {
      s.casts('Lab Zap', 1, { at: 'Cara' }); s.casts("Subcommander T'Pol", 1);
      s.modes(0, 0); s.casts('Theorix Charm', 0, { at: 'Lab Zap', pay: 'lands' });
      s.yes(1); s.modes(1, 1); s.choose(1, GARAK); s.all_(); s.mark('resolved'); s.turnOf(0);
    },
    facts: [
      q("Was You offered Subcommander T'Pol as a target?", false, '601.2c', (s) => s.askedOf(0, { offers: ["Subcommander T'Pol"] }).length > 0),
      q("How many of Opp's 2 Islands are untapped when everything has resolved?", 0, '118.12a', (s) => free(s, 1, 'Island'), 'resolved'),
      q('The life of You, Opp and Cara then', [42, 38, 35], '119.3', (s) => [s.life(0), s.life(1), s.life(2)], 'resolved'),
      q('Is Elim Garak tapped then, and how many stun counters does it have?', [true, 1], '701.26a', (s) => [s.tapped(GARAK), s.counter(GARAK, 'stun')], 'resolved'),
      q('Is Elim Garak tapped in the next main phase of You, and how many stun counters does it have?', [true, 0], '122.1d', (s) => [s.tapped(GARAK), s.counter(GARAK, 'stun')]),
    ],
  },
  {
    id: 'S-ND3-03', seam: '-2/-2 × counters gained in response through a chain of triggers × end of turn',
    setup: "You: Chasm Skulker (no counters), Seven of Nine, Swamp, Professor's Warning in hand (the only card there). Opp: Island, Swamp, Theorix Charm in hand. It is the main phase of You.",
    steps: ['Opp casts Theorix Charm, paying with Island and Swamp, choosing the -2/-2 mode, targeting Chasm Skulker', "You respond with Professor's Warning, paying with Swamp, choosing the counter mode, targeting Chasm Skulker", 'Everything resolves', "The game goes on to Opp's main phase"],
    seats: [{ battlefield: [SKULKER, SEVEN, 'Swamp'], hand: ["Professor's Warning"] }, { battlefield: ['Island', 'Swamp'], hand: ['Theorix Charm'] }],
    play: (s) => { s.modes(1, 1); s.casts('Theorix Charm', 1, { at: SKULKER, pay: 'lands' }); s.modes(0, 0); s.casts("Professor's Warning", 0, { at: SKULKER, pay: 'lands' }); s.all_(); s.mark('resolved'); s.turnOf(1); },
    facts: [
      q('How many +1/+1 counters are on Chasm Skulker when everything has resolved?', 2, '603.2', (s) => s.counter(SKULKER), 'resolved'),
      q("Chasm Skulker's power/toughness then", '1/1', '613.4c', (s) => s.pt(SKULKER), 'resolved'),
      q('How many cards are in the hand of You then?', 1, '700.17', (s) => s.handSize(0), 'resolved'),
      q("Chasm Skulker's power/toughness in Opp's main phase", '3/3', '514.2', (s) => s.pt(SKULKER)),
      q('How many Squid tokens does You control at the end?', 0, '700.4', (s) => s.count('Squid', 0)),
    ],
  },
  {
    id: 'S-ND3-04', seam: 'one trigger for each card drawn × the source destroyed with them on the stack × last known information',
    setup: 'You: Chasm Skulker (no counters), Seven of Nine, 5 Island, School Daze in hand (the only card there). Opp: Lab Kill in hand. It is the main phase of You.',
    steps: ['You casts School Daze, paying with the 5 Islands, choosing to draw three cards', "The top of the stack resolves three times: Seven of Nine's ability, the ability that triggers from that, School Daze", 'With what is then on the stack, Opp casts Lab Kill on Chasm Skulker', 'Everything resolves'],
    seats: [{ battlefield: [SKULKER, SEVEN, ...n(5, 'Island')], hand: ['School Daze'] }, { hand: ['Lab Kill'] }],
    play: (s) => { s.modes(0, 0); s.casts('School Daze', 0, { pay: 'lands' }); s.resolve(3); s.mark('drawn'); s.casts('Lab Kill', 1, { at: SKULKER }); s.all_(); },
    facts: [
      q('How many abilities of Chasm Skulker are on the stack when School Daze has resolved?', 3, '121.2', (s) => s.stack().filter((x) => x === SKULKER).length, 'drawn'),
      q('How many +1/+1 counters are on Chasm Skulker at that moment?', 1, '603.3b', (s) => s.counter(SKULKER), 'drawn'),
      q('How many Squid tokens does You control at the end?', 1, '608.2h', (s) => s.count('Squid', 0)),
      q("A Squid token's power/toughness, and does it have islandwalk?", ['1/1', true], '702.14c', (s) => [s.pt('Squid', 0), s.has('Squid', 'islandwalk', 0)]),
      q('Where is Chasm Skulker, and how many cards are in the hand of You, at the end?', ['You graveyard', 4], '121.1', (s) => [s.where(SKULKER), s.handSize(0)]),
    ],
  },
  {
    id: 'S-ND3-05', seam: 'a token copy with other numbers × a land sacrificed to draw × both dying in one event',
    setup: 'You: Chasm Skulker (no counters), Seven of Nine, Waterfront District, 7 Island, 6 Swamp; hand Ember Island Production and Damnation (nothing else). Opp: Lab Ox. It is the main phase of You.',
    steps: ['You casts Ember Island Production, paying with 5 Islands, choosing the 4/4 Hero mode, targeting Chasm Skulker; everything resolves', "You activates Waterfront District's draw ability, paying the mana with 2 Islands and 2 Swamps; everything resolves", 'You casts Damnation, paying with 4 Swamps; everything resolves'],
    seats: [{ battlefield: [SKULKER, SEVEN, 'Waterfront District', ...n(7, 'Island'), ...n(6, 'Swamp')], hand: ['Ember Island Production', 'Damnation'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.modes(0, 0); s.casts('Ember Island Production', 0, { at: SKULKER, pay: n(5, 'Island') }); s.all_(); s.mark('copied');
      s.activate('Waterfront District', 0, 0, { pay: ['Island', 'Island', 'Swamp', 'Swamp'] }); s.all_(); s.mark('drawn');
      s.casts('Damnation', 0, { pay: n(4, 'Swamp') }); s.all_();
    },
    facts: [
      q('The power/toughness of the two Chasm Skulkers when Ember Island Production has resolved, the smaller first', ['2/2', '4/4'], '707.2', (s) => sizes(s, SKULKER), 'copied'),
      q("And when Waterfront District's ability and what followed have resolved?", ['3/3', '5/5'], '613.4c', (s) => sizes(s, SKULKER), 'drawn'),
      q('Where is Waterfront District then?', 'You graveyard', '602.2b', (s) => s.where('Waterfront District'), 'drawn'),
      q('How many Squid tokens does You control at the end?', 3, '603.10a', (s) => s.count('Squid', 0)),
      q('How many cards are in the hand of You at the end?', 2, '121.1', (s) => s.handSize(0)),
      q('Where is Seven of Nine at the end?', 'You graveyard', '701.8a', (s) => s.where(SEVEN)),
    ],
  },
  {
    id: 'S-ND3-06', seam: 'modes used up over the turns × a forced last mode × countering the ability × an upkeep without a mode',
    setup: "You: Kobayashi Maru Scenario (no mode chosen yet), Seven of Nine, Thought Vessel, 3 Island, Subcommander T'Pol in hand (the only card there). Opp: Shambling Ghast, Torrential Gearhulk. Two players; it is the main phase of You. In five turns nobody casts, plays or attacks except as written.",
    steps: ["First upkeep of You: Kobayashi's ability, choosing the two Officers", 'Second upkeep of You: choosing to draw two cards', 'Third upkeep of You: choosing the return mode, targeting Shambling Ghast', "Fourth upkeep of You: You chooses the mode that is left; Seven of Nine's ability resolves; You then casts Subcommander T'Pol, paying with 3 Islands; it resolves and its trigger, with the mode that counters an ability, targets Kobayashi's ability; everything resolves", 'Fifth upkeep of You: everything that triggers resolves'],
    seats: [{ battlefield: [KOBAYASHI, SEVEN, 'Thought Vessel', ...n(3, 'Island')], hand: ["Subcommander T'Pol"] }, { battlefield: ['Shambling Ghast', 'Torrential Gearhulk'] }],
    play: (s) => {
      s.choose(0, 'Officer'); myUpkeep(s, 1); s.all_(); s.mark('first');
      s.choose(0, 'two cards'); myUpkeep(s, 1); s.all_(); s.mark('second');
      s.choose(0, 'mana value 3'); s.choose(0, 'Shambling Ghast'); myUpkeep(s, 1); s.all_(); s.mark('third');
      s.choose(0, 'lose the game'); myUpkeep(s, 1); s.resolve();
      s.casts("Subcommander T'Pol", 0, { pay: 'lands' }); s.modes(0, 0); s.choose(0, KOBAYASHI); s.all_(); s.mark('fourth');
      myUpkeep(s, 1); s.all_(); s.mark('fifth');
    },
    facts: [
      q('How many Officer tokens does You control after the first upkeep, and their power/toughness', [2, '1/1'], '111.1', (s) => [s.count('Officer', 0), s.pt('Officer', 0)], 'first'),
      q('In how many of the upkeeps was You offered the mode that makes Officers?', 1, '700.2b', (s) => s.askedOf(0, { kind: MODES, offers: ['Officer'] }).length),
      q('Where is Shambling Ghast after the third upkeep, and was You offered Torrential Gearhulk as a target?', ['Opp hand', false], '601.2c', (s) => [s.where('Shambling Ghast'), s.askedOf(0, { offers: ['Torrential Gearhulk'] }).length > 0], 'third'),
      q('How many cards are in the hand of You when everything in the second upkeep has resolved?', 6, '700.17', (s) => s.handSize(0), 'second'),
      q('Has You lost when everything in the fourth upkeep has resolved, and how many cards are in the hand of You?', [false, 10], '701.6a', (s) => [s.lost(0), s.handSize(0)], 'fourth'),
      q('Has You lost when everything in the fifth upkeep has resolved, and how many cards are in the hand of You?', [false, 11], '603.3c', (s) => [s.lost(0), s.handSize(0)], 'fifth'),
    ],
  },
  {
    id: 'S-ND3-07', seam: 'losing by an ability × a trigger above it that finishes another player × what leaves with a player',
    setup: 'You (40 life): Kobayashi Maru Scenario (no mode chosen yet), Elim Garak, Simple Tailor. Opp (2 life): Lab Ox. Cara (40): Lab Bear. Dani (40): nothing. It is the main phase of You; nobody does anything until the next upkeep of You.',
    steps: ["In the next upkeep of You, for Kobayashi's ability You chooses the mode that says You loses the game", 'The top of the stack resolves once', 'Everything resolves'],
    seats: [{ battlefield: [KOBAYASHI, GARAK] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }, {}],
    play: (s) => { s.setup({ type: 'life', seat: 1, delta: -38 }); s.choose(0, 'lose the game'); myUpkeep(s, 3); s.mark('chosen'); s.resolve(); s.mark('one'); s.all_(); },
    facts: [
      q('How many abilities are on the stack once the mode has been chosen?', 2, '603.3b', (s) => s.stack().length, 'chosen'),
      q('Have You and Opp lost once the top ability has resolved?', [false, true], '704.5a', (s) => [s.lost(0), s.lost(1)], 'one'),
      q('The life of You, Cara and Dani then', [42, 38, 38], '119.3', (s) => [s.life(0), s.life(2), s.life(3)], 'one'),
      q('Which of You, Opp, Cara and Dani have lost at the end?', [true, true, false, false], '104.3e', (s) => [s.lost(0), s.lost(1), s.lost(2), s.lost(3)]),
      q('How many of Kobayashi Maru Scenario, Elim Garak, Lab Ox and Lab Bear are on the battlefield at the end?', 1, '800.4a', (s) => s.count(KOBAYASHI) + s.count(GARAK) + s.count('Lab Ox') + s.count('Lab Bear')),
    ],
  },
  {
    id: 'S-ND3-08', seam: 'phasing out in response to a sweep × a draw while phased out × the draw after phasing in',
    setup: 'You: Chasm Skulker (no counters), Talrand, Sky Summoner, Waterfront District, 4 Island, 5 Swamp; hand Damnation and Slip Out the Back (nothing else). Opp: Lab Ox, Lab Kill in hand. Two players; it is the main phase of You.',
    steps: ['You casts Damnation, paying with 4 Swamps', "With Damnation and Talrand's trigger on the stack You casts Slip Out the Back on Chasm Skulker, paying with an Island", 'The top of the stack resolves twice, then the rest', 'Opp tries to cast Lab Kill', "You activates Waterfront District's draw ability, paying the mana with 3 Islands and a Swamp; it resolves", 'The game goes on to the next main phase of You, everything that triggers resolving'],
    seats: [{ battlefield: [SKULKER, TALRAND, 'Waterfront District', ...n(4, 'Island'), ...n(5, 'Swamp')], hand: ['Damnation', SLIP] }, { battlefield: ['Lab Ox'], hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts('Damnation', 0, { pay: n(4, 'Swamp') }); s.casts(SLIP, 0, { at: SKULKER, pay: ['Island'] }); s.resolve(2); s.mark('slipped'); s.all_(); s.mark('swept');
      const was = raw(s).t; raw(s).kill = s.tries(() => s.casts('Lab Kill', 1)); raw(s).t = was;
      s.activate('Waterfront District', 0, 0, { pay: [...n(3, 'Island'), 'Swamp'] }); s.all_(); s.turnOf(0); s.all_();
    },
    facts: [
      q('How many Drake tokens does You control when the top of the stack has resolved twice?', 1, '601.2i', (s) => s.count('Drake', 0), 'slipped'),
      q('How many Drakes and how many Squids does You control when Damnation has resolved?', [0, 0], '702.26b', (s) => [s.count('Drake', 0), s.count('Squid', 0)], 'swept'),
      q('Could Opp cast Lab Kill?', false, '702.26b', (s) => raw(s).kill),
      q('How many +1/+1 counters are on Chasm Skulker in the next main phase of You?', 2, '702.26d', (s) => s.counter(SKULKER)),
      q("Chasm Skulker's power/toughness then", '3/3', '702.26c', (s) => s.pt(SKULKER)),
      q('How many cards are in the hand of You then?', 2, '504.1', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND3-09', seam: 'an attacker phasing out with its Equipment × the spell that aimed at it × attacking with both the turn they are back',
    setup: "You: Silent Hallcreeper with Umezawa's Jitte attached (no counters on either), Island, Slip Out the Back in hand (the only card there). Opp (40 life): Lab Kill in hand. Two players; it is the turn of You.",
    steps: ['You attacks Opp with Silent Hallcreeper', 'After attackers are declared Opp casts Lab Kill on Silent Hallcreeper', 'You responds with Slip Out the Back on Silent Hallcreeper, paying with Island; everything resolves', 'The turn goes on to the second main phase', 'The game goes on to the next main phase of You', "You attacks Opp with Silent Hallcreeper, no blocks; for its combat damage trigger You chooses to draw a card"],
    seats: [{ battlefield: ['Silent Hallcreeper', JITTE, 'Island'], hand: [SLIP] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      const h = 'Silent Hallcreeper';
      s.attached(JITTE, h); s.attacks([h], 1); s.casts('Lab Kill', 1, { at: h }); s.casts(SLIP, 0, { at: h, pay: 'lands' }); s.all_(); s.go('main2'); s.mark('after combat');
      s.turnOf(0); s.mark('back'); s.choose(0, 'raw a card'); s.attacks([h], 1); s.blocks(); s.damage();
    },
    facts: [
      q("Opp's life in the second main phase of the first turn", 40, '506.4', (s) => s.life(1), 'after combat'),
      q('Where is Lab Kill then, and where is Silent Hallcreeper in the next main phase of You?', ['Opp graveyard', 'You battlefield'], '608.2b', (s) => [s.where('Lab Kill'), s.where('Silent Hallcreeper')], 'back'),
      q("What is Umezawa's Jitte attached to in the next main phase of You, and how many charge counters does it have?", ['Silent Hallcreeper', 0], '702.26g', (s) => [s.onto(JITTE), s.counter(JITTE, 'charge')], 'back'),
      q("Silent Hallcreeper's power/toughness then, and is it tapped?", ['2/2', false], '702.26a', (s) => [s.pt('Silent Hallcreeper'), s.tapped('Silent Hallcreeper')], 'back'),
      q("Opp's life at the end", 38, '510.1b', (s) => s.life(1)),
      q("How many charge counters are on Umezawa's Jitte, and how many cards are in the hand of You, at the end?", [2, 2], '603.2', (s) => [s.counter(JITTE, 'charge'), s.handSize(0)]),
    ],
  },
  {
    id: 'S-ND3-10', seam: "tapping a blocker × a modal trigger's own dilemma × modes used up this turn × double strike",
    setup: 'You: Seven of Nine (2/4), The Vision (2/5), 3 Island; hand You See a Guard Approach and Sky Diamond (nothing else). Opp (40 life): Lab Ox (3/3, its only creature). It is the first main phase of You.',
    steps: ["You casts You See a Guard Approach, paying with an Island, choosing the tap mode, targeting Lab Ox; for The Vision's trigger You chooses double strike; everything resolves", "You casts Sky Diamond, paying with 2 Islands; for The Vision's trigger You chooses to draw a card; everything resolves", 'You attacks Opp with Seven of Nine and The Vision; no blocks; combat damage'],
    seats: [{ battlefield: [SEVEN, 'The Vision', ...n(3, 'Island')], hand: [GUARD, 'Sky Diamond'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.modes(0, 0); s.choose(0, 'double strike'); s.casts(GUARD, 0, { at: 'Lab Ox', pay: ['Island'] }); s.mark('cast'); s.all_(); s.mark('guard');
      s.choose(0, 'raw a card'); s.casts('Sky Diamond', 0, { pay: n(2, 'Island') }); s.all_(); s.mark('diamond');
      s.attacks([SEVEN, 'The Vision'], 1); s.blocks(); s.damage();
    },
    facts: [
      q('How many spells and abilities are on the stack when You See a Guard Approach has been cast and all triggers have been put there?', 4, '603.3b', (s) => s.stack().length, 'cast'),
      q('Is Lab Ox tapped when that has resolved, and how many cards are in the hand of You?', [true, 3], '701.26a', (s) => [s.tapped('Lab Ox'), s.handSize(0)], 'guard'),
      q('Is Sky Diamond tapped when it has resolved, and how many cards are in the hand of You?', [true, 4], '603.6d', (s) => [s.tapped('Sky Diamond'), s.handSize(0)], 'diamond'),
      q('How many times was You offered the double strike mode in this turn?', 1, '700.2b', (s) => s.askedOf(0, { kind: MODES, offers: ['double strike'] }).length),
      q("Opp's life after combat", 34, '702.4b', (s) => s.life(1)),
      q('Was Opp offered Lab Ox as a blocker?', false, '509.1a', (s) => s.askedOf(1, { offers: ['Lab Ox'] }).length > 0),
    ],
  },
  {
    id: 'S-ND3-11', seam: "hexproof in response × who may still target × until end of turn",
    setup: "You: Talrand, Sky Summoner (2/2), Island, Swamp; hand You See a Guard Approach and Professor's Warning. Opp: Lab Ox; hand Lab Kill and Lab Exile. It is the main phase of You.",
    steps: ['Opp casts Lab Kill on Talrand', 'You responds with You See a Guard Approach, paying with Island, choosing the hexproof mode, targeting Talrand; everything resolves', 'Opp casts Lab Exile on the Drake token; it resolves', "You casts Professor's Warning, paying with Swamp, choosing the counter mode, targeting Talrand; everything resolves", "The game goes on to Opp's main phase"],
    seats: [{ battlefield: [TALRAND, 'Island', 'Swamp'], hand: [GUARD, "Professor's Warning"] }, { battlefield: ['Lab Ox'], hand: ['Lab Kill', 'Lab Exile'] }],
    play: (s) => {
      s.casts('Lab Kill', 1, { at: TALRAND }); s.modes(0, 1); s.casts(GUARD, 0, { at: TALRAND, pay: ['Island'] }); s.mark('guard cast'); s.all_(); s.mark('guarded');
      s.casts('Lab Exile', 1, { at: 'Drake' }); s.all_(); s.mark('exiled'); s.modes(0, 0); s.casts("Professor's Warning", 0, { at: TALRAND, pay: ['Swamp'] }); s.all_(); s.mark('warned'); s.turnOf(1);
    },
    facts: [
      q('Was You offered Lab Ox as a target for You See a Guard Approach?', false, '700.2c', (s) => s.askedOf(0, { offers: ['Lab Ox'] }).length > 0, 'guard cast'),
      q('Where are Talrand and Lab Kill once those spells have resolved, and how many Drakes does You control?', ['You battlefield', 'Opp graveyard', 1], '608.2b', (s) => [s.where(TALRAND), s.where('Lab Kill'), s.count('Drake', 0)], 'guarded'),
      q('Was Opp offered Talrand as a target for Lab Exile, beside the Drake?', false, '702.11b', (s) => s.askedOf(1, { offers: [TALRAND, 'Drake'] }).length > 0),
      q("Talrand's power/toughness when Professor's Warning has resolved, and the number of Drakes", ['3/3', 1], '702.11b', (s) => [s.pt(TALRAND), s.count('Drake', 0)], 'warned'),
      q("Does Talrand have hexproof when Professor's Warning has resolved?", true, '702.11b', (s) => s.has(TALRAND, 'hexproof'), 'warned'),
      q("Does Talrand have hexproof in Opp's main phase?", false, '514.2', (s) => s.has(TALRAND, 'hexproof')),
    ],
  },
  {
    id: 'S-ND3-12', seam: 'a land entering × three enters triggers, two of them modal × what a scry sees after draws',
    setup: 'You (40 life): Seven of Nine, Retreat to Coralhelm, Elven Raft-Steerer, Chasm Skulker (no counters), Romulus in hand (the only card there); library from the top: Mind Stone, Sol Ring, Damnation. Opp: Lab Ox. It is the main phase of You, no land played yet.',
    steps: ['You plays Romulus', "The three enters triggers go on the stack in any order; for Retreat to Coralhelm You chooses scry 1; for Elven Raft-Steerer You chooses to tap an opponent's creature, targeting Lab Ox", 'Everything resolves; You puts the card seen with the scry on the bottom'],
    seats: [{ battlefield: [SEVEN, RETREAT, 'Elven Raft-Steerer', SKULKER], hand: ['Romulus'], library: ['Mind Stone', 'Sol Ring', 'Damnation'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.choose(0, 'cry 1'); s.choose(0, 'opponent controls'); s.choose(0, 'Lab Ox'); s.land('Romulus', 0); s.mark('landed'); s.none(0); s.all_(); },
    facts: [
      q('How many abilities are on the stack before anything resolves?', 5, '603.3b', (s) => s.stack().length, 'landed'),
      q('Is Romulus tapped, and what is the life of You at the end?', [true, 41], '119.3', (s) => [s.tapped('Romulus'), s.life(0)]),
      q('How many cards are in the hand of You, and how many +1/+1 counters are on Chasm Skulker, at the end?', [2, 2], '700.17', (s) => [s.handSize(0), s.counter(SKULKER)]),
      q('Where are Mind Stone, Sol Ring and Damnation at the end?', ['You hand', 'You hand', 'You library'], '701.22a', (s) => [s.where('Mind Stone'), s.where('Sol Ring'), s.where('Damnation')]),
      q('Was You shown Damnation when scrying, and was You shown Mind Stone?', [true, false], '701.22a', (s) => [s.askedOf(0, { offers: ['Damnation'] }).length > 0, s.askedOf(0, { offers: ['Mind Stone'] }).length > 0]),
      q('Is Lab Ox tapped at the end?', true, '701.26a', (s) => s.tapped('Lab Ox')),
    ],
  },
  {
    id: 'S-ND3-13', seam: "second card of a turn × who counts a draw × milling before drawing, on another player's turn",
    setup: "You: Seven of Nine, Graviton, Fundamental Force, Waterfront District, 3 Island, 3 Swamp, Theorix Charm in hand (the only card there); graveyard empty; library from the top: Mind Stone, Sol Ring, Arcane Signet, Thought Vessel, Evolving Wilds, Stock Up, Damnation. Opp: Lab Ox. Two players. The scene is played in Opp's main phase; You has drawn no card in that turn yet.",
    steps: ["In Opp's main phase You activates Waterfront District's draw ability, paying the mana with 2 Islands and 2 Swamps; it resolves", "You casts Theorix Charm, paying with an Island and a Swamp, choosing the mill and draw mode", "Everything resolves; for Graviton's trigger You chooses to tap Lab Ox"],
    seats: [{ battlefield: [SEVEN, 'Graviton, Fundamental Force', 'Waterfront District', ...n(3, 'Island'), ...n(3, 'Swamp')], hand: ['Theorix Charm'], library: ['Mind Stone', 'Sol Ring', 'Arcane Signet', 'Thought Vessel', 'Evolving Wilds', 'Stock Up', 'Damnation'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.turnOf(1); s.activate('Waterfront District', 0, 0, { pay: ['Island', 'Island', 'Swamp', 'Swamp'] }); s.all_(); s.mark('district');
      s.modes(0, 2); s.casts('Theorix Charm', 0, { pay: ['Island', 'Swamp'] }); s.choose(0, 'Tap target'); s.choose(0, 'Lab Ox'); s.all_();
    },
    facts: [
      q("Where are Waterfront District and Mind Stone when the District's ability has resolved?", ['You graveyard', 'You hand'], '602.2b', (s) => [s.where('Waterfront District'), s.where('Mind Stone')], 'district'),
      q('Where are Sol Ring, Arcane Signet and Damnation at the end?', ['You hand', 'You hand', 'You hand'], '608.2c', (s) => [s.where('Sol Ring'), s.where('Arcane Signet'), s.where('Damnation')]),
      q('Where are Thought Vessel, Evolving Wilds and Stock Up at the end?', ['You graveyard', 'You graveyard', 'You graveyard'], '701.17a', (s) => [s.where('Thought Vessel'), s.where('Evolving Wilds'), s.where('Stock Up')]),
      q('How many cards are in the hand and in the graveyard of You at the end?', [4, 5], '121.1', (s) => [s.handSize(0), grave(s, 0)]),
      q("How many times was You asked to choose between Graviton's modes?", 1, '603.2', (s) => s.askedOf(0, { kind: MODES, offers: ['Tap target'] }).length),
      q('Is Lab Ox tapped at the end?', true, '701.26a', (s) => s.tapped('Lab Ox')),
    ],
  },
  {
    id: 'S-ND3-14', seam: 'incubate × a spell cast for free from the graveyard × exile instead of the graveyard × a token turned over',
    setup: 'You: Chrome Host Seedshark, Seven of Nine, 8 Island, Torrential Gearhulk in hand (the only card there), School Daze in the graveyard. Opp: nothing. It is the main phase of You.',
    steps: ["You casts Torrential Gearhulk, paying with 6 Islands; it resolves; its trigger targets School Daze and You casts it that way, choosing to draw three cards; everything resolves", "You activates the Incubator token's ability, paying with 2 Islands; it resolves"],
    seats: [{ battlefield: ['Chrome Host Seedshark', SEVEN, ...n(8, 'Island')], hand: ['Torrential Gearhulk'], graveyard: ['School Daze'] }, {}],
    play: (s) => {
      s.choose(0, 'School Daze'); s.yes(0); s.modes(0, 0); s.casts('Torrential Gearhulk', 0, { pay: n(6, 'Island') }); s.all_(); s.mark('cast');
      s.activate('Incubator', 0, 0, { pay: n(2, 'Island') }); s.all_();
    },
    facts: [
      q('How many Incubator tokens does You control once everything has resolved, and how many +1/+1 counters are on it?', [1, 5], '701.53a', (s) => [s.count('Incubator', 0), s.counter('Incubator', '+1/+1', 0)], 'cast'),
      q('Is the Incubator token a creature then?', false, '111.10i', (s) => s.types('Incubator', 0).includes('Creature'), 'cast'),
      q('How many of the 8 Islands are untapped then?', 2, '118.9', (s) => free(s, 0, 'Island'), 'cast'),
      q('Where is School Daze at the end?', 'You exile', '614.6', (s) => s.where('School Daze')),
      q('How many cards are in the hand of You at the end?', 4, '700.17', (s) => s.handSize(0)),
      q('The power/toughness of the Phyrexian creature tokens You controls at the end', ['5/5'], '701.53b', (s) => phyrexians(s).map((i) => size(s, i))),
    ],
  },
  {
    id: 'S-ND3-15', seam: "a commander that makes a spell free × mana value × base power under counters × 'creature tokens' and a token that is none",
    setup: 'You: Seven of Nine (the commander of You, on the battlefield), Chrome Host Seedshark, 3 Island; hand Deadly Rollick and Perfected Theory (nothing else). Opp: Lab Ox, Perplexing Test in hand. It is the main phase of You.',
    steps: ['You casts Deadly Rollick without paying its mana cost, targeting Lab Ox; everything resolves', "You activates the Incubator token's ability, paying with 2 Islands; it resolves", 'You casts Perfected Theory, paying with an Island, choosing base power and toughness 4/5, targeting the Phyrexian token; everything resolves', 'Opp casts Perplexing Test, choosing the mode for creature tokens; it resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Chrome Host Seedshark', ...n(3, 'Island')], hand: ['Deadly Rollick', 'Perfected Theory'] }, { battlefield: ['Lab Ox'], hand: ['Perplexing Test'] }],
    play: (s) => {
      s.bring(SEVEN); s.casts('Deadly Rollick', 0, { free: true, at: 'Lab Ox', pay: 'lands' }); s.all_(); s.mark('rollick');
      s.activate('Incubator', 0, 0, { pay: n(2, 'Island') }); s.all_(); s.mark('turned');
      s.modes(0, 1); s.casts('Perfected Theory', 0, { at: phyrexians(s)[0] ?? 'Phyrexian Token', pay: ['Island'] }); s.all_(); s.mark('theory');
      s.modes(1, 0); s.casts('Perplexing Test', 1); s.all_();
    },
    facts: [
      q('Where is Lab Ox after Deadly Rollick, and how many of the 3 Islands are untapped?', ['Opp exile', 3], '118.9', (s) => [s.where('Lab Ox'), free(s, 0, 'Island')], 'rollick'),
      q('How many +1/+1 counters are on the Incubator token then?', 4, '118.9c', (s) => s.counter('Incubator', '+1/+1', 0), 'rollick'),
      q('The power/toughness of the Phyrexian creature tokens You controls before Perfected Theory is cast', ['4/4'], '701.27a', (s) => phyrexians(s).map((i) => size(s, i)), 'turned'),
      q('And when Perfected Theory and what it triggered have resolved', ['8/9'], '613.4b', (s) => phyrexians(s).map((i) => size(s, i)), 'theory'),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
      q('After Perplexing Test: how many Phyrexian creature tokens and how many untransformed Incubator tokens does You control, and how many counters does the latter have?', [0, 1, 1], '111.10i', (s) => [phyrexians(s).length, s.count('Incubator', 0) - phyrexians(s).filter((i) => s.perms('Incubator', 0).includes(i)).length, s.counter('Incubator', '+1/+1', 0)]),
    ],
  },
  {
    id: 'S-ND3-16', seam: 'a condition checked only on activation × the source exiled as a cost × cards put into the hand that are not drawn',
    setup: 'You: Metallurgic Summonings, Seven of Nine, Sol Ring, Mind Stone, Thought Vessel, Sky Diamond (five artifacts with Seven of Nine), Chasm Skulker (no counters), 8 Island; hand Stock Up (nothing else); graveyard Theorix Charm and Shambling Ghast; library from the top: Damnation, Romulus, Mystic Remora, Shark Typhoon, Evolving Wilds. Opp: Lab Kill in hand. It is the main phase of You.',
    steps: ["You tries to activate the last ability of Metallurgic Summonings, paying with 5 Islands", 'You casts Stock Up, paying with 3 Islands, putting Damnation and Romulus into the hand; everything resolves', 'You activates the last ability of Metallurgic Summonings, paying with 5 Islands', 'In response Opp casts Lab Kill on the Construct token; everything resolves'],
    seats: [{ battlefield: [SUMMONINGS, SEVEN, 'Sol Ring', 'Mind Stone', 'Thought Vessel', 'Sky Diamond', SKULKER, ...n(8, 'Island')], hand: ['Stock Up'], graveyard: ['Theorix Charm', 'Shambling Ghast'], library: ['Damnation', 'Romulus', 'Mystic Remora', 'Shark Typhoon', 'Evolving Wilds'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      const was = raw(s).t; raw(s).early = s.tries(() => s.activate(SUMMONINGS, 0, 0, { pay: n(5, 'Island') })); raw(s).t = was;
      s.choose(0, 'Damnation', 'Romulus'); s.casts('Stock Up', 0, { pay: n(3, 'Island') }); s.all_(); s.mark('stocked');
      s.activate(SUMMONINGS, 0, 0, { pay: n(5, 'Island') }); s.mark('activated'); s.casts('Lab Kill', 1, { at: 'Construct' }); s.all_();
    },
    facts: [
      q('Could You activate the ability at first?', false, '602.5', (s) => raw(s).early),
      q("The Construct token's power/toughness when Stock Up has resolved", '3/3', '202.3', (s) => s.pt('Construct', 0), 'stocked'),
      q('How many +1/+1 counters are on Chasm Skulker then, and how many cards are in the hand of You?', [0, 2], '121.1', (s) => [s.counter(SKULKER), s.handSize(0)], 'stocked'),
      q('Where is Metallurgic Summonings while its ability is on the stack?', 'You exile', '602.2b', (s) => s.where(SUMMONINGS), 'activated'),
      q('Where are Stock Up, Theorix Charm and Shambling Ghast at the end?', ['You hand', 'You hand', 'You graveyard'], '602.1b', (s) => [s.where('Stock Up'), s.where('Theorix Charm'), s.where('Shambling Ghast')]),
      q('How many Construct tokens does You control, and how many cards are in the hand of You, at the end?', [0, 4], '113.7a', (s) => [s.count('Construct', 0), s.handSize(0)]),
    ],
  },
  {
    id: 'S-ND3-17', seam: 'three triggers from one spell × the spell countered before they resolve × several modes, one dilemma',
    setup: 'You: Metallurgic Summonings, Talrand, Sky Summoner, Seven of Nine, 6 Island, Sublime Epiphany in hand (the only card there). Opp: Lab Ox, Lab No in hand. It is the main phase of You.',
    steps: ["You casts Sublime Epiphany, paying with 6 Islands, choosing two modes: return target nonland permanent (Lab Ox) and target player draws (You)", 'With the triggers still on the stack Opp casts Lab No on Sublime Epiphany; it resolves first', 'Everything else resolves'],
    seats: [{ battlefield: [SUMMONINGS, TALRAND, SEVEN, ...n(6, 'Island')], hand: ['Sublime Epiphany'] }, { battlefield: ['Lab Ox'], hand: ['Lab No'] }],
    play: (s) => { s.modes(0, 2, 4); s.casts('Sublime Epiphany', 0, { at: ['Lab Ox', 'You'], pay: 'lands' }); s.mark('cast'); s.casts('Lab No', 1, { at: 'Sublime Epiphany' }); s.resolve(); s.mark('countered'); s.all_(); },
    facts: [
      q('How many spells and abilities are on the stack when Sublime Epiphany has been cast and the triggers have been put there?', 4, '700.17', (s) => s.stack().length, 'cast'),
      q('How many abilities are on the stack when Lab No has resolved?', 3, '701.6a', (s) => s.stack().length, 'countered'),
      q("The Construct token's power/toughness at the end", '6/6', '608.2h', (s) => s.pt('Construct', 0)),
      q('How many Drake tokens does You control at the end?', 1, '601.2i', (s) => s.count('Drake', 0)),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
      q('Where are Lab Ox and Sublime Epiphany at the end?', ['Opp battlefield', 'You graveyard'], '701.6a', (s) => [s.where('Lab Ox'), s.where('Sublime Epiphany')]),
    ],
  },
  {
    id: 'S-ND3-18', seam: "a copy of a copy × each copy's exceptions × sacrificed for being targeted, then dying as what it was",
    setup: 'You: Chasm Skulker with two +1/+1 counters, Mind Stone, 7 Island; hand Glasspool Mimic, Phantasmal Image and Slip Out the Back (nothing else). Opp: nothing. It is the main phase of You.',
    steps: ['You casts Glasspool Mimic (the creature face), paying with 3 Islands; it enters as a copy of Chasm Skulker', "You casts Phantasmal Image, paying with 2 Islands; it enters as a copy of Glasspool Mimic (which is a copy of Chasm Skulker)", "You activates Mind Stone's draw ability, paying the mana with an Island; everything resolves", "You casts Slip Out the Back, paying with an Island, targeting the Phantasmal Image; everything resolves"],
    seats: [{ battlefield: [SKULKER, 'Mind Stone', ...n(7, 'Island')], hand: ['Glasspool Mimic', 'Phantasmal Image', SLIP] }, {}],
    play: (s) => {
      s.counters(SKULKER, '+1/+1', 2);
      s.yes(0); s.choose(0, SKULKER); s.casts('Glasspool Mimic', 0, { half: 0, pay: n(3, 'Island') }); s.all_();
      s.yes(0); s.choose(0, typed(s, SKULKER, 'Rogue')); s.casts('Phantasmal Image', 0, { pay: n(2, 'Island') }); s.all_(); s.mark('copied');
      s.activate('Mind Stone', 0, 0, { pay: ['Island'] }); s.all_(); s.mark('drawn');
      s.casts(SLIP, 0, { at: typed(s, SKULKER, 'Illusion'), pay: ['Island'] }); s.all_();
    },
    facts: [
      q('Which of the creature types Squid, Horror, Shapeshifter, Rogue and Illusion does the Phantasmal Image have on the battlefield?', [true, true, true, true, true], '707.9', (s) => { const l = line(s, typed(s, SKULKER, 'Illusion')); return ['Squid', 'Horror', 'Shapeshifter', 'Rogue', 'Illusion'].map((x) => l.includes(x)); }, 'copied'),
      q('The power/toughness of the three creatures of You before the draw, smallest first', ['1/1', '1/1', '3/3'], '707.2', (s) => sizes(s, SKULKER), 'copied'),
      q("And once Mind Stone's ability and what followed have resolved", ['2/2', '2/2', '4/4'], '707.2', (s) => sizes(s, SKULKER), 'drawn'),
      q('Where is Phantasmal Image at the end?', 'You graveyard', '707.9a', (s) => s.where('Phantasmal Image')),
      q('How many Squid tokens does You control at the end?', 1, '608.2h', (s) => s.count('Squid', 0)),
      q('The power/toughness of the creatures named Chasm Skulker that You controls at the end, smallest first', ['2/2', '4/4'], '608.2b', (s) => sizes(s, SKULKER)),
    ],
  },
  {
    id: 'S-ND3-19', seam: 'the land face of a two-faced card × a land play × what a nonland target may be × mana from it',
    setup: 'You: Seven of Nine, Retreat to Coralhelm; hand Glasspool Mimic // Glasspool Shore, Slip Out the Back and Romulus (nothing else); no lands on the battlefield; library from the top: Sol Ring, Damnation. Opp: You Come to a River in hand. Two players; it is the main phase of You, no land played yet.',
    steps: ['You plays Glasspool Shore (the land face) from the hand; for Retreat to Coralhelm You chooses scry 1; everything resolves, the card seen with the scry going to the bottom', 'You tries to play Romulus', "In Opp's main phase Opp casts You Come to a River, choosing the return mode, targeting Retreat to Coralhelm; it resolves", 'In the next main phase of You, You casts Slip Out the Back on Seven of Nine, paying with Glasspool Shore; it resolves', 'The game goes on to the main phase of the turn of You after that'],
    seats: [{ battlefield: [SEVEN, RETREAT], hand: ['Glasspool Mimic', SLIP, 'Romulus'], library: ['Sol Ring', 'Damnation'] }, { hand: ['You Come to a River'] }],
    play: (s) => {
      s.choose(0, 'cry 1'); s.land('Glasspool Mimic', 0); s.none(0); s.all_(); s.mark('played');
      const was = raw(s).t; raw(s).again = (s.tries(() => { s.land('Romulus', 0); return true; }), s.count('Romulus', 0)); raw(s).t = was;
      s.turnOf(1); s.modes(1, 0); s.casts('You Come to a River', 1, { at: RETREAT }); s.all_(); s.mark('river');
      s.turnOf(0); s.mark('mine'); s.casts(SLIP, 0, { at: SEVEN, pay: 'lands' }); s.mark('slip cast'); s.all_(); s.turnOf(1); s.turnOf(0);
    },
    facts: [
      q("The type line of the permanent that was played, and is it tapped, when everything has resolved?", ['Land', true], '712.9', (s) => [s.types('Glasspool Shore', 0), s.tapped('Glasspool Shore', 0)], 'played'),
      q('Where are Sol Ring and Damnation then?', ['You hand', 'You library'], '701.22a', (s) => [s.where('Sol Ring'), s.where('Damnation')], 'played'),
      q('How many Romulus does You control after trying to play it?', 0, '305.2', (s) => raw(s).again),
      q('Was Opp offered the Glasspool permanent as a target?', false, '712.6e', (s) => s.askedOf(1, { offers: ['Glasspool'] }).length > 0, 'river'),
      q('Is the Glasspool permanent tapped once Slip Out the Back has been cast?', true, '601.2h', (s) => s.tapped('Glasspool Shore', 0), 'slip cast'),
      q('How many +1/+1 counters are on Seven of Nine at the end?', 1, '702.26d', (s) => s.counter(SEVEN)),
    ],
  },
  {
    id: 'S-ND3-20', seam: 'a copying creature put onto the battlefield from the graveyard × a finality counter × what dies and what does not',
    setup: "You (40 life): Shambling Ghast, Elim Garak, Simple Tailor, 4 Swamp; hand U.S.S. Reliant, From Hell's Heart (nothing else); graveyard Glasspool Mimic. Opp (40): Lab Ox; hand two Lab Kill. Two players; it is the main phase of You.",
    steps: ["You casts U.S.S. Reliant, paying with 4 Swamps; it resolves; its trigger targets Glasspool Mimic and resolves; Glasspool Mimic enters as a copy of Shambling Ghast", 'Opp casts Lab Kill on the Glasspool Mimic; everything resolves', "Opp casts Lab Kill on the real Shambling Ghast; for its trigger You chooses the Treasure; everything resolves"],
    seats: [{ battlefield: ['Shambling Ghast', GARAK, ...n(4, 'Swamp')], hand: ["U.S.S. Reliant, From Hell's Heart"], graveyard: ['Glasspool Mimic'] }, { battlefield: ['Lab Ox'], hand: n(2, 'Lab Kill') }],
    play: (s) => {
      s.choose(0, 'Glasspool Mimic'); s.yes(0); s.choose(0, 'Shambling Ghast'); s.casts("U.S.S. Reliant, From Hell's Heart", 0, { pay: 'lands' }); s.all_(); s.mark('entered');
      s.casts('Lab Kill', 1, { at: typed(s, 'Shambling Ghast', 'Rogue') }); s.all_(); s.mark('first kill');
      s.choose(0, 'Treasure'); s.casts('Lab Kill', 1, { at: 'Shambling Ghast' }); s.all_();
    },
    facts: [
      q('How many permanents named Shambling Ghast does You control once Glasspool Mimic has entered, and how many finality counters does the Rogue one have?', [2, 1], '707.5', (s) => [s.count('Shambling Ghast', 0), raw(s).t.cards[typed(s, 'Shambling Ghast', 'Rogue')]?.counters.finality ?? 0], 'entered'),
      q('Was You offered Lab Ox, and was You offered U.S.S. Reliant, as the creature to copy?', [false, false], '614.12', (s) => [s.askedOf(0, { offers: ['Lab Ox'] }).length > 0, s.askedOf(0, { offers: ['U.S.S. Reliant'] }).length > 0], 'entered'),
      q('Where is Glasspool Mimic after the first Lab Kill?', 'You exile', '122.1h', (s) => s.where('Glasspool Mimic'), 'first kill'),
      q('The life of You and Opp after the first Lab Kill', [40, 40], '700.4', (s) => [s.life(0), s.life(1)], 'first kill'),
      q('The life of You and Opp at the end', [42, 38], '700.17', (s) => [s.life(0), s.life(1)]),
      q('How many Treasure tokens does You control at the end?', 1, '603.6c', (s) => s.count('Treasure', 0)),
    ],
  },
  {
    id: 'S-ND3-21', seam: "a copy of an opponent's creature × its trigger and the original's × sacrificed for being targeted",
    setup: 'You (40 life): Seven of Nine, 2 Island, Phantasmal Image in hand (the only card there). Opp (40): Vision, Synthezoid Avenger (3/3), Lab Zap in hand. It is the main phase of You.',
    steps: ['You casts Phantasmal Image, paying with 2 Islands; it enters as a copy of Vision', "Opp casts Lab Zap on the Phantasmal Image; for each Vision's own trigger its controller chooses the +1/+1 counter; the triggers of You go on the stack in any order", 'Everything resolves'],
    seats: [{ battlefield: [SEVEN, ...n(2, 'Island')], hand: ['Phantasmal Image'] }, { battlefield: [VISION], hand: ['Lab Zap'] }],
    play: (s) => {
      s.yes(0); s.choose(0, VISION); s.casts('Phantasmal Image', 0, { pay: 'lands' }); s.all_(); s.mark('entered');
      s.choose(0, '+1/+1 counter'); s.choose(1, '+1/+1 counter'); s.casts('Lab Zap', 1, { at: s.perms(VISION, 0)[0] ?? VISION }); s.mark('zapped'); s.all_();
    },
    facts: [
      q("How many permanents named Vision, Synthezoid Avenger do You and Opp control once Phantasmal Image has entered, and the power/toughness of Opp's", [1, 1, '3/3'], '704.5j', (s) => [s.count(VISION, 0), s.count(VISION, 1), s.pt(VISION, 1)], 'entered'),
      q("Is the copy an Illusion, a Robot, an artifact, and does it have flying?", [true, true, true, true], '707.9', (s) => [...['Illusion', 'Robot', 'Artifact'].map((x) => s.types(VISION, 0).includes(x)), s.has(VISION, 'flying', 0)], 'entered'),
      q('How many spells and abilities are on the stack once Lab Zap has been cast and all triggers have been put there?', 5, '603.3b', (s) => s.stack().length, 'zapped'),
      q('Where are Phantasmal Image and Lab Zap at the end?', ['You graveyard', 'Opp graveyard'], '608.2b', (s) => [s.where('Phantasmal Image'), s.where('Lab Zap')]),
      q("The power/toughness of Opp's Vision at the end", '4/4', '603.2', (s) => s.pt(VISION, 1)),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND3-22', seam: "whose turn it is when a spell is cast × phasing out in response with an Equipment × no trigger while phased out",
    setup: "You: Vision, Synthezoid Avenger (3/3) with Umezawa's Jitte attached, Seven of Nine, Island, Swamp, Theorix Charm in hand (the only card there). Opp: Lab Ox (3/3), Sky Diamond in hand. Cara: hand Lab Zap and Lab Bolt. Three players. The scene is played in Opp's main phase.",
    steps: ["In Opp's main phase Opp casts Sky Diamond (paid with other mana); everything resolves", 'You casts Theorix Charm, paying with Island and Swamp, choosing the -2/-2 mode, targeting Lab Ox; for Vision You chooses the +1/+1 counter; everything resolves', 'Cara casts Lab Zap on Vision; for Vision You chooses phasing out; everything resolves', 'Cara casts Lab Bolt at Opp; everything resolves', 'The game goes on to the next main phase of You'],
    seats: [{ battlefield: [VISION, JITTE, SEVEN, 'Island', 'Swamp'], hand: ['Theorix Charm'] }, { battlefield: ['Lab Ox'], hand: ['Sky Diamond'] }, { hand: ['Lab Zap', 'Lab Bolt'] }],
    play: (s) => {
      s.attached(JITTE, VISION); s.turnOf(1); s.casts('Sky Diamond', 1); s.all_(); s.mark('diamond');
      s.modes(0, 1); s.casts('Theorix Charm', 0, { at: 'Lab Ox', pay: 'lands' }); s.choose(0, '+1/+1 counter'); s.all_(); s.mark('charm');
      s.casts('Lab Zap', 2, { at: VISION }); s.choose(0, 'phases out'); s.all_(); s.mark('zap');
      s.casts('Lab Bolt', 2, { at: 'Opp' }); s.all_(); s.mark('bolt'); s.turnOf(0);
    },
    facts: [
      q('How many cards are in the hand of You, and how many +1/+1 counters are on Vision, when Sky Diamond has resolved?', [1, 0], '603.2', (s) => [s.handSize(0), s.counter(VISION)], 'diamond'),
      q("Lab Ox's power/toughness when Theorix Charm has resolved, and the number of cards in the hand of You", ['1/1', 2], '700.17', (s) => [s.pt('Lab Ox'), s.handSize(0)], 'charm'),
      q('How many cards are in the hand of You when Lab Zap and all triggers are gone from the stack, and where is Lab Zap?', [3, 'Cara graveyard'], '608.2b', (s) => [s.handSize(0), s.where('Lab Zap')], 'zap'),
      q('How many cards are in the hand of You when Lab Bolt has resolved?', 3, '702.26b', (s) => s.handSize(0), 'bolt'),
      q("Vision's power/toughness in the next main phase of You, and what is Umezawa's Jitte attached to?", ['4/4', VISION], '702.26g', (s) => [s.pt(VISION), s.onto(JITTE)]),
      q('Is Sky Diamond tapped when it has resolved?', true, '603.6d', (s) => s.tapped('Sky Diamond'), 'diamond'),
    ],
  },
  {
    id: 'S-ND3-23', seam: 'an artifact that enters tapped × a reduction × its mana value for incubate × which spells count as instants',
    setup: 'You: Geist of Saint Thalia, Chrome Host Seedshark, Talrand, Sky Summoner, 2 Island; hand Sky Diamond and You See a Guard Approach (nothing else). Opp: Mystic Remora, no cards in hand. It is the main phase of You.',
    steps: ["You casts Sky Diamond, paying with Islands as many as it costs; for Mystic Remora Opp wants to draw and You doesn't pay; everything resolves", "You tries to activate Sky Diamond's mana ability", 'You casts You See a Guard Approach, paying with Islands, choosing the hexproof mode, targeting Talrand; for Mystic Remora Opp chooses not to draw; everything resolves'],
    seats: [{ battlefield: ['Geist of Saint Thalia', 'Chrome Host Seedshark', TALRAND, ...n(2, 'Island')], hand: ['Sky Diamond', GUARD] }, { battlefield: ['Mystic Remora'] }],
    play: (s) => {
      s.casts('Sky Diamond', 0, { pay: 'lands' }); s.yes(1); s.no(0); s.all_(); s.mark('diamond');
      const was = raw(s).t; raw(s).mana = s.tries(() => s.activate('Sky Diamond', 0, 0, { mana: true })); raw(s).t = was;
      s.modes(0, 1); s.casts(GUARD, 0, { at: TALRAND, pay: 'lands' }); s.no(1); s.no(0); s.all_();
    },
    facts: [
      q('How many of the 2 Islands are untapped when Sky Diamond has resolved?', 1, '601.2f', (s) => free(s, 0, 'Island'), 'diamond'),
      q('How many +1/+1 counters are on the Incubator token then, and how many Drakes does You control?', [2, 0], '202.3', (s) => [s.counter('Incubator', '+1/+1', 0), s.count('Drake', 0)], 'diamond'),
      q("Could You activate Sky Diamond's mana ability?", false, '603.6d', (s) => raw(s).mana),
      q('The number of +1/+1 counters on each Incubator token of You at the end, smallest first', [1, 2], '701.53a', (s) => s.perms('Incubator', 0).map((i) => raw(s).t.cards[i].counters['+1/+1'] ?? 0).sort()),
      q('How many Islands are untapped and how many Drakes does You control at the end?', [0, 1], '118.7a', (s) => [free(s, 0, 'Island'), s.count('Drake', 0)]),
      q("How many cards are in Opp's hand at the end?", 1, '118.12a', (s) => s.handSize(1)),
    ],
  },
  {
    id: 'S-ND3-24', seam: 'a spell exiled as it resolves and cast again for free × a trigger on each casting × a new choice of mode',
    setup: 'You: Talrand, Sky Summoner, Ojer Pakpatiq, Deepest Epoch, Island, You See a Guard Approach in hand (the only card there). Opp: Lab Ox. Two players; it is the main phase of You.',
    steps: ['You casts You See a Guard Approach from the hand, paying with Island, choosing the tap mode, targeting Lab Ox; everything resolves', "The game goes on through Opp's turn, in which nobody does anything", 'In the next upkeep of You, You casts You See a Guard Approach again when allowed to, choosing the hexproof mode, targeting Ojer Pakpatiq; everything resolves'],
    seats: [{ battlefield: [TALRAND, 'Ojer Pakpatiq, Deepest Epoch', 'Island'], hand: [GUARD] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.modes(0, 0); s.casts(GUARD, 0, { at: 'Lab Ox', pay: 'lands' }); s.all_(); s.mark('first'); s.turnOf(1); s.mark('theirs');
      s.yes(0); s.modes(0, 1); s.choose(0, 'Ojer Pakpatiq, Deepest Epoch'); s.go('upkeep'); s.all_(); s.mark('again');
    },
    facts: [
      q('Where is You See a Guard Approach when it has resolved the first time, and is Lab Ox tapped?', ['You exile', true], '702.88a', (s) => [s.where(GUARD), s.tapped('Lab Ox')], 'first'),
      q("Is Lab Ox tapped in Opp's main phase?", false, '502.3', (s) => s.tapped('Lab Ox'), 'theirs'),
      q('Where is You See a Guard Approach when it has resolved the second time?', 'You graveyard', '702.88a', (s) => s.where(GUARD), 'again'),
      q('How many Drake tokens does You control then?', 2, '601.2i', (s) => s.count('Drake', 0), 'again'),
      q('Does Ojer Pakpatiq have hexproof then, and is Lab Ox tapped?', [true, false], '700.2a', (s) => [s.has('Ojer Pakpatiq, Deepest Epoch', 'hexproof'), s.tapped('Lab Ox')], 'again'),
      q('Is the Island untapped then?', true, '118.9', (s) => !s.tapped('Island', 0), 'again'),
    ],
  },
]);
