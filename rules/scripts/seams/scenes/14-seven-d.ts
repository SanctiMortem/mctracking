import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
const note = (s: Seam) => s as any;
/** Untapped permanents with this name a seat controls. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !note(s).t.cards[i].tapped).length;
const grave = (s: Seam, seat: number): number => note(s).t.players[seat].zones.graveyard.length;
/** This player's life before the play begins (everybody starts at 40). */
const starts = (s: Seam, seat: 1 | 2, life: number) => s.setup({ type: 'life', seat, delta: life - 40 });

const SEVEN = 'Seven of Nine', GARAK = 'Elim Garak, Simple Tailor', TPOL = "Subcommander T'Pol", CHARM = "Archenemy's Charm", SCOTTY = 'Scotty, Miracle Worker';
const NIVAR = "Ni'Var Science Academy", UNI = 'The Unicomplex', HORROR = 'Hullbreaker Horror', OJER = 'Ojer Pakpatiq, Deepest Epoch', PIT = 'Creeping Tar Pit';
const WARNING = "Professor's Warning", JITTE = "Umezawa's Jitte", RELIANT = "U.S.S. Reliant, From Hell's Heart", GUARD = 'You See a Guard Approach', WATERSKIN = "Bender's Waterskin";

export default scenes([
  {
    id: 'S-ND4-01', seam: 'modal spell × two dilemma triggers × exile of a card that returns when it dies',
    setup: 'You: commander Seven of Nine on the battlefield, Elim Garak, 3 Swamp, Archenemy\'s Charm in hand. Opp: Ojer Pakpatiq (front face). Cara: nothing. Everyone has 40 life.',
    steps: ["Your main phase. You cast Archenemy's Charm with the 3 Swamps, choosing 'exile', target Ojer Pakpatiq", "You put Seven of Nine's trigger on the stack first, then Garak's", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: [GARAK, ...n(3, 'Swamp')], hand: [CHARM] }, { battlefield: [OJER] }, {}],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0); s.order(0, 'Seven', 'Garak'); s.casts(CHARM, 0, { at: OJER, pay: 'lands' }); s.mark('cast'); s.resolve(2); s.mark('triggers done'); s.all_(); },
    facts: [
      q('What is on the stack right after the casting, bottom first (by source)?', [CHARM, SEVEN, GARAK], '603.3b', (s) => s.stack(), 'cast'),
      q('Where is Ojer Pakpatiq when two objects of the stack have resolved?', 'Opp battlefield', '405.5', (s) => s.where(OJER), 'triggers done'),
      q('How many cards are in your hand at that moment?', 1, '700.17', (s) => s.handSize(0), 'triggers done'),
      q('Where is Ojer Pakpatiq at the end?', 'Opp exile', '701.13a', (s) => s.where(OJER)),
      q('The life of You, Opp and Cara at the end', [42, 38, 38], '119.3', (s) => [s.life(0), s.life(1), s.life(2)]),
      q('How many of your Swamps are untapped at the end?', 0, '601.2h', (s) => free(s, 0, 'Swamp')),
    ],
  },
  {
    id: 'S-ND4-02', seam: 'returning cards from the graveyard × a trigger that already targets one of them',
    setup: "You: commander Seven of Nine on the battlefield, U.S.S. Reliant and Archenemy's Charm in hand; graveyard: Chasm Skulker, Professor Onyx, Stock Up. Opp: nothing.",
    steps: ['Your main phase. You cast U.S.S. Reliant; it resolves, and its enters trigger targets Chasm Skulker', "In response you cast Archenemy's Charm, choosing 'return one or two cards', targets Chasm Skulker and Professor Onyx", 'Everything resolves'],
    seats: [{ command: [SEVEN], hand: [RELIANT, CHARM], graveyard: ['Chasm Skulker', 'Professor Onyx', 'Stock Up'] }, {}],
    play: (s) => { s.bring(SEVEN); s.choose(0, 'Chasm Skulker'); s.casts(RELIANT, 0); s.resolve(); s.replies(); s.modes(0, 1); s.choose(0, 'Chasm Skulker', 'Professor Onyx'); s.casts(CHARM, 0); s.mark('answered'); s.all_(); },
    facts: [
      q('What is on the stack once the Charm has been cast, bottom first (by source)?', [RELIANT, CHARM, SEVEN], '603.3b', (s) => s.stack(), 'answered'),
      q('Where is Chasm Skulker at the end?', 'You hand', '608.2b', (s) => s.where('Chasm Skulker')),
      q('Where is Professor Onyx at the end?', 'You hand', '608.2c', (s) => s.where('Professor Onyx')),
      q('How many cards are in your hand at the end?', 3, '700.17', (s) => s.handSize(0)),
      q('Was Stock Up offered to you together with Professor Onyx as a target?', false, '601.2c', (s) => s.askedOf(0, { offers: ['Professor Onyx', 'Stock Up'] }).length > 0),
    ],
  },
  {
    id: 'S-ND4-03', seam: 'counters and a granted keyword × becoming a copy × a set base power',
    setup: "You: commander Seven of Nine on the battlefield, Archmage Emeritus, Silent Hallcreeper; hand Archenemy's Charm and Perfected Theory. Opp: nothing. Everyone has 40 life. No mode of the Hallcreeper has been chosen yet.",
    steps: ["Your main phase. You cast Archenemy's Charm, choosing 'two +1/+1 counters', target Silent Hallcreeper; everything resolves", 'You attack Opp with Silent Hallcreeper; no blocks; damage', "For its trigger you choose 'becomes a copy', target Archmage Emeritus; everything resolves", "In the second main phase you cast Perfected Theory, choosing 'base 4/5', target the former Hallcreeper; everything resolves"],
    seats: [{ command: [SEVEN], battlefield: ['Archmage Emeritus', 'Silent Hallcreeper'], hand: [CHARM, 'Perfected Theory'] }, {}],
    play: (s) => {
      s.bring(SEVEN); const h = s.one('Silent Hallcreeper');
      s.modes(0, 2); s.casts(CHARM, 0, { at: 'Silent Hallcreeper' }); s.all_();
      s.modes(0, 2); s.choose(0, 'Archmage Emeritus'); s.attacks(['Silent Hallcreeper'], 1); s.blocks(); s.damage(); s.mark('copied');
      s.modes(0, 1); s.casts('Perfected Theory', 0, { at: h }); s.all_();
    },
    facts: [
      q('The life of You and Opp after combat', [43, 37], '702.15b', (s) => [s.life(0), s.life(1)], 'copied'),
      q('How many permanents named Archmage Emeritus do you control after combat?', 2, '707.2', (s) => s.count('Archmage Emeritus', 0), 'copied'),
      q('Power/toughness of the former Hallcreeper after combat', '4/4', '613.4c', (s) => s.pt('Silent Hallcreeper'), 'copied'),
      q('Does the former Hallcreeper have lifelink then?', true, '613.1f', (s) => s.has('Silent Hallcreeper', 'lifelink'), 'copied'),
      q('How many cards are in your hand after combat?', 4, '700.17', (s) => s.handSize(0), 'copied'),
      q('Power/toughness of the former Hallcreeper at the end', '6/7', '613.4b', (s) => s.pt('Silent Hallcreeper')),
      q('How many cards are in your hand at the end?', 6, '603.2', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-04', seam: 'counters given in response × a dies trigger that counts them × the commander dying',
    setup: "You: commander Seven of Nine on the battlefield, Chasm Skulker without counters; hand Damnation and Archenemy's Charm. Opp: Lab Ox.",
    steps: ['Your main phase. You cast Damnation', "In response you cast Archenemy's Charm, choosing 'two +1/+1 counters', target Chasm Skulker", 'Everything resolves; when Seven of Nine dies you put it into the command zone'],
    seats: [{ command: [SEVEN], battlefield: ['Chasm Skulker'], hand: ['Damnation', CHARM] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.bring(SEVEN); s.casts('Damnation', 0); s.modes(0, 2); s.casts(CHARM, 0, { at: 'Chasm Skulker' }); s.resolve(3); s.mark('only Damnation left'); s.yes(0); s.all_(); },
    facts: [
      q('What is on the stack when three objects have resolved?', ['Damnation'], '405.5', (s) => s.stack(), 'only Damnation left'),
      q('Power/toughness of Chasm Skulker at that moment', '4/4', '613.4c', (s) => s.pt('Chasm Skulker'), 'only Damnation left'),
      q('Does Chasm Skulker have lifelink at that moment?', true, '613.1f', (s) => s.has('Chasm Skulker', 'lifelink'), 'only Damnation left'),
      q('How many Squid tokens do you control at the end?', 3, '603.10a', (s) => s.count('Squid', 0)),
      q('Where is Seven of Nine at the end?', 'You command', '903.9a', (s) => s.where(SEVEN)),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-05', seam: 'a triggered ability countered by a triggered ability × the spell under them',
    setup: "You: commander Seven of Nine on the battlefield, Subcommander T'Pol in hand. Opp: Talrand, School Daze in hand; the library of Opp holds only lands.",
    steps: ["The turn passes to Opp's main phase (Opp has drawn one card in the draw step)", "Opp casts School Daze, choosing 'draw three cards'; Talrand triggers", "In response you cast Subcommander T'Pol; it resolves, and for its trigger you choose 'counter target ability', target Talrand's trigger", 'Everything resolves'],
    seats: [{ command: [SEVEN], hand: [TPOL] }, { battlefield: ['Talrand, Sky Summoner'], hand: ['School Daze'] }],
    play: (s) => { s.bring(SEVEN); s.turnOf(1); s.modes(1, 0); s.casts('School Daze', 1); s.modes(0, 0); s.choose(0, 'Talrand, Sky Summoner'); s.casts(TPOL, 0); s.resolve(); s.mark('she entered'); s.all_(); },
    facts: [
      q("What is on the stack once T'Pol has entered and all triggers are put there, bottom first (by source)?", ['School Daze', 'Talrand, Sky Summoner', TPOL, SEVEN], '603.3b', (s) => s.stack(), 'she entered'),
      q('Was School Daze offered to you as a target?', false, '115.1', (s) => s.askedOf(0, { offers: ['School Daze'] }).length > 0),
      q('How many Drake tokens does Opp control at the end?', 0, '701.6a', (s) => s.count('Drake', 1)),
      q("How many cards are in Opp's hand at the end?", 4, '121.2', (s) => s.handSize(1)),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-06', seam: "a stun counter × an artifact that untaps in other players' untap steps",
    setup: "You: commander Seven of Nine on the battlefield, Subcommander T'Pol in hand. Opp: nothing. Cara: Bender's Waterskin (untapped), Ominous Seas.",
    steps: ["Your main phase. You cast Subcommander T'Pol; for the trigger you choose 'tap up to one target artifact or creature', target Bender's Waterskin; everything resolves", "The game goes on to Opp's main phase, then to Cara's main phase; nobody does anything"],
    seats: [{ command: [SEVEN], hand: [TPOL] }, {}, { battlefield: [WATERSKIN, 'Ominous Seas'] }],
    play: (s) => { s.bring(SEVEN); s.modes(0, 1); s.choose(0, WATERSKIN); s.casts(TPOL, 0); s.all_(); s.mark('stunned'); s.turnOf(1); s.mark('turn of Opp'); s.turnOf(2); },
    facts: [
      q("Is Bender's Waterskin tapped, and how many stun counters has it, in your main phase after the trigger?", [true, 1], '122.1d', (s) => [s.tapped(WATERSKIN), s.counter(WATERSKIN, 'stun')], 'stunned'),
      q("The same in Opp's main phase", [true, 0], '122.1d', (s) => [s.tapped(WATERSKIN), s.counter(WATERSKIN, 'stun')], 'turn of Opp'),
      q("Is Bender's Waterskin tapped in Cara's main phase?", false, '502.3', (s) => s.tapped(WATERSKIN)),
      q("Was Cara's Ominous Seas offered to you as a target?", false, '601.2c', (s) => s.askedOf(0, { offers: ['Ominous Seas'] }).length > 0),
      q("How many cards are in your hand in Cara's main phase?", 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-07', seam: 'a land that enters untapped × its modal trigger × menace in the air',
    setup: "You: commander Seven of Nine on the battlefield, Elim Garak, 2 Island; Ni'Var Science Academy in hand. Opp: Lab Dragon (a 5/5 with flying). Cara: nothing. Everyone has 40 life.",
    steps: ["Your main phase. You play Ni'Var Science Academy; for its trigger you choose 'target creature gains flying', target Elim Garak", "Of the triggers this causes you put Seven of Nine's on the stack first, then Garak's; everything resolves", 'You attack Opp with Elim Garak; no blocks; damage', "The game goes on to Opp's main phase"],
    seats: [{ command: [SEVEN], battlefield: [GARAK, 'Island', 'Island'], hand: [NIVAR] }, { battlefield: ['Lab Dragon'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 0); s.choose(0, GARAK); s.order(0, 'Seven', 'Garak'); s.land(NIVAR, 0); s.mark('land'); s.all_();
      s.attacks([GARAK], 1); s.blocks(); s.damage(); s.mark('after combat'); s.turnOf(1);
    },
    facts: [
      q("Is Ni'Var Science Academy tapped right after it entered?", false, '614.1c', (s) => s.tapped(NIVAR), 'land'),
      q('What is on the stack then, bottom first (by source)?', [NIVAR, SEVEN, GARAK], '603.3b', (s) => s.stack(), 'land'),
      q('The life of You, Opp and Cara after combat', [42, 35, 38], '119.3', (s) => [s.life(0), s.life(1), s.life(2)], 'after combat'),
      q('Does Elim Garak have flying in your second main phase?', true, '611.2a', (s) => s.has(GARAK, 'flying'), 'after combat'),
      q("Does Elim Garak have flying in Opp's main phase?", false, '514.2', (s) => s.has(GARAK, 'flying')),
      q('How many cards are in your hand after combat?', 1, '700.17', (s) => s.handSize(0), 'after combat'),
    ],
  },
  {
    id: 'S-ND4-08', seam: 'lands entering tapped and untapped × landfall × scry and surveil after draws',
    setup: "You: commander Seven of Nine on the battlefield, Retreat to Coralhelm, 1 Swamp; hand Ni'Var Science Academy and The Unicomplex; library from the top: Sky Diamond, Mind Stone, Sol Ring, Damnation, Stock Up, Thought Vessel, Shambling Ghast, then lands. Opp: nothing.",
    steps: ["Your main phase. You play Ni'Var Science Academy; for every trigger that asks for a mode you choose the second one (scry 1 or surveil 1). Everything resolves; the card you look at goes to the bottom", 'The game goes on to your next main phase (you draw for the turn)', "You play The Unicomplex; again the second mode of each trigger; you put The Unicomplex's trigger on the stack first, then Retreat to Coralhelm's", 'Everything resolves; the card of the scry goes to the bottom, the card of the surveil into the graveyard'],
    seats: [{ command: [SEVEN], battlefield: ['Retreat to Coralhelm', 'Swamp'], hand: [NIVAR, UNI], library: ['Sky Diamond', 'Mind Stone', 'Sol Ring', 'Damnation', 'Stock Up', 'Thought Vessel', 'Shambling Ghast'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 1); s.land(NIVAR, 0); s.mark('first land'); s.none(0); s.all_(); s.turnOf(0);
      s.order(0, 'Unicomplex', 'Retreat'); s.modes(0, 1); s.modes(0, 1); s.land(UNI, 0); s.mark('second land'); s.none(0); s.none(0); s.all_();
    },
    facts: [
      q("Is Ni'Var Science Academy tapped right after it entered?", true, '614.1c', (s) => s.tapped(NIVAR), 'first land'),
      q('What is on the stack then, bottom first (by source)?', ['Retreat to Coralhelm', SEVEN], '603.2', (s) => s.stack(), 'first land'),
      q('Is The Unicomplex tapped right after it entered?', false, '614.1c', (s) => s.tapped(UNI), 'second land'),
      q('How many objects are on the stack then?', 4, '603.3b', (s) => s.stack().length, 'second land'),
      q('Where is Shambling Ghast at the end?', 'You graveyard', '701.25a', (s) => s.where('Shambling Ghast')),
      q('Where is Thought Vessel at the end?', 'You library', '701.22a', (s) => s.where('Thought Vessel')),
      q('How many cards are in your hand at the end?', 4, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-09', seam: 'surveil × casting the card from the graveyard by returning a creature × cards that are not drawn',
    setup: "You: commander Seven of Nine on the battlefield, Scotty, Chasm Skulker without counters, Lab Bear, 3 Island; Ni'Var Science Academy in hand; library from the top: Sky Diamond, Stock Up, Damnation, Mind Stone, Sol Ring, Thought Vessel, Shambling Ghast, then lands. Opp: nothing.",
    steps: ["Your main phase. You play Ni'Var Science Academy; for its trigger you choose 'surveil 1'; everything resolves, and the card you surveil goes into the graveyard", 'You cast Stock Up from the graveyard with beam me up, paying with the 3 Islands and returning Lab Bear', 'It resolves; you take Damnation and Sol Ring'],
    seats: [{ command: [SEVEN], battlefield: [SCOTTY, 'Chasm Skulker', 'Lab Bear', ...n(3, 'Island')], hand: [NIVAR], library: ['Sky Diamond', 'Stock Up', 'Damnation', 'Mind Stone', 'Sol Ring', 'Thought Vessel', 'Shambling Ghast'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 1); s.land(NIVAR, 0); s.none(0); s.all_(); s.mark('surveilled');
      s.casts('Stock Up', 0, { from: 'graveyard', alt: 'beam me up', at: 'Lab Bear', pay: n(3, 'Island') }); s.choose(0, 'Damnation', 'Sol Ring'); s.all_();
    },
    facts: [
      q('Where are Sky Diamond and Stock Up when the land\'s trigger has resolved?', ['You hand', 'You graveyard'], '701.25a', (s) => [s.where('Sky Diamond'), s.where('Stock Up')], 'surveilled'),
      q('Was Scotty offered to you together with Lab Bear as the creature to return?', false, '702.196b', (s) => s.askedOf(0, { offers: ['Lab Bear', SCOTTY] }).length > 0),
      q('How many cards of the library did you look at for Stock Up?', 5, '608.2c', (s) => s.askedOf(0, { offers: ['Damnation'] })[0]?.offers.length ?? 0),
      q('Where is Stock Up at the end?', 'You exile', '702.196a', (s) => s.where('Stock Up')),
      q('How many +1/+1 counters are on Chasm Skulker at the end?', 1, '121.1', (s) => s.counter('Chasm Skulker')),
      q('How many cards are in your hand at the end?', 4, '702.196a', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-10', seam: 'a card put on top of the library × the draw its own trigger causes',
    setup: 'You: commander Seven of Nine on the battlefield, 2 Swamp, Mind Stone; The Unicomplex in hand; graveyard: Chasm Skulker, Stock Up; the library holds only lands. Opp: Shambling Ghast in the graveyard.',
    steps: ["Your main phase. You play The Unicomplex; for its trigger you choose 'creature card on top of your library', target Chasm Skulker; everything resolves", "You activate Mind Stone's sacrifice ability, paying {1} with a Swamp; it resolves"],
    seats: [{ command: [SEVEN], battlefield: ['Swamp', 'Swamp', 'Mind Stone'], hand: [UNI], graveyard: ['Chasm Skulker', 'Stock Up'] }, { graveyard: ['Shambling Ghast'] }],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0); s.choose(0, 'Chasm Skulker'); s.land(UNI, 0); s.mark('played'); s.all_(); s.mark('on top'); s.activate('Mind Stone', 0, 0, { pay: ['Swamp'] }); s.all_(); },
    facts: [
      q('What is on the stack right after the land entered, bottom first (by source)?', [UNI, SEVEN], '603.3b', (s) => s.stack(), 'played'),
      q("Where is Chasm Skulker when the land's trigger has resolved?", 'You library', '608.2c', (s) => s.where('Chasm Skulker'), 'on top'),
      q('How many cards are in your hand at that moment?', 1, '700.17', (s) => s.handSize(0), 'on top'),
      q("Was Opp's Shambling Ghast offered to you as a target?", false, '109.5', (s) => s.askedOf(0, { offers: ['Shambling Ghast'] }).length > 0),
      q('Where is Chasm Skulker at the end?', 'You hand', '121.1', (s) => s.where('Chasm Skulker')),
    ],
  },
  {
    id: 'S-ND4-11', seam: "a target's condition counted in a graveyard × a card cast out of that graveyard in response",
    setup: "You: commander Seven of Nine on the battlefield, Drown in the Loch in hand. Opp: Shambling Ghast, empty graveyard. Cara: Archmage Emeritus, Torrential Gearhulk in hand; graveyard: Professor's Warning, Stock Up, Mind Stone, Sky Diamond (4 cards).",
    steps: ["Your main phase. You cast Drown in the Loch, choosing 'destroy target creature', target Archmage Emeritus", "In response Cara casts Torrential Gearhulk; it resolves, its trigger targets Professor's Warning, and Cara casts it: '+1/+1 counter', target Archmage Emeritus", 'Everything resolves'],
    seats: [{ command: [SEVEN], hand: ['Drown in the Loch'] }, { battlefield: ['Shambling Ghast'] }, { battlefield: ['Archmage Emeritus'], hand: ['Torrential Gearhulk'], graveyard: [WARNING, 'Stock Up', 'Mind Stone', 'Sky Diamond'] }],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 1); s.casts('Drown in the Loch', 0, { at: 'Archmage Emeritus' });
      s.choose(2, WARNING); s.yes(2); s.modes(2, 0); s.choose(2, 'Archmage Emeritus'); s.casts('Torrential Gearhulk', 2); s.all_();
    },
    facts: [
      q("Was Opp's Shambling Ghast offered to you as a target?", false, '601.2c', (s) => s.askedOf(0, { offers: ['Shambling Ghast'] }).length > 0),
      q("Where is Professor's Warning at the end?", 'Cara exile', '614.6', (s) => s.where(WARNING)),
      q('Where is Archmage Emeritus at the end?', 'Cara battlefield', '608.2b', (s) => s.where('Archmage Emeritus')),
      q('Where is Drown in the Loch at the end?', 'You graveyard', '608.2b', (s) => s.where('Drown in the Loch')),
      q("How many cards are in Cara's hand at the end?", 1, '601.2i', (s) => s.handSize(2)),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-12', seam: 'destroying a card that comes back with its other face',
    setup: 'You: commander Seven of Nine on the battlefield, 1 Island, 1 Swamp, Drown in the Loch in hand. Opp: Ojer Pakpatiq (front face), Hullbreaker Horror; graveyard: Sol Ring, Mind Stone, Sky Diamond, Stock Up (4 cards).',
    steps: ["Your main phase. You cast Drown in the Loch with the Island and the Swamp, choosing 'destroy target creature', target Ojer Pakpatiq", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Island', 'Swamp'], hand: ['Drown in the Loch'] }, { battlefield: [OJER, HORROR], graveyard: ['Sol Ring', 'Mind Stone', 'Sky Diamond', 'Stock Up'] }],
    play: (s) => { s.bring(SEVEN); s.modes(0, 1); s.casts('Drown in the Loch', 0, { at: OJER, pay: 'lands' }); s.all_(); },
    facts: [
      q("Was Opp's Hullbreaker Horror offered to you as a target?", false, '202.3', (s) => s.askedOf(0, { offers: [HORROR] }).length > 0),
      q('Where is the card Ojer Pakpatiq at the end?', 'Opp battlefield', '603.6', (s) => s.where(OJER)),
      q('Is it a creature at the end?', false, '712.11a', (s) => s.types(OJER).includes('Creature')),
      q('Is it tapped, and how many time counters has it?', [true, 3], '614.1c', (s) => [s.tapped(OJER), s.counter(OJER, 'time')]),
      q("How many cards are in Opp's graveyard at the end?", 4, '400.7', (s) => grave(s, 1)),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-13', seam: "a spell that can't be countered × being returned to the hand × nested dilemma triggers",
    setup: 'You: commander Seven of Nine on the battlefield, Hullbreaker Horror, You See a Guard Approach in hand. Opp: 7 Island, Hullbreaker Horror in hand.',
    steps: ["The turn passes to Opp's main phase. Opp casts their Hullbreaker Horror with the 7 Islands", "In response you cast You See a Guard Approach, choosing 'gains hexproof', target your Hullbreaker Horror", "You put Seven of Nine's trigger on the stack first, then your Horror's, for which you choose 'return target spell', target Opp's Hullbreaker Horror", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: [HORROR], hand: [GUARD] }, { battlefield: n(7, 'Island'), hand: [HORROR] }],
    play: (s) => { s.bring(SEVEN); s.turnOf(1); s.casts(HORROR, 1, { pay: 'lands' }); s.modes(0, 1); s.modes(0, 0); s.order(0, 'Seven', 'Hullbreaker'); s.choose(0, HORROR); s.casts(GUARD, 0, { at: HORROR }); s.mark('answered'); s.all_(); },
    facts: [
      q('What is on the stack once all triggers are put there, bottom first (by source)?', [HORROR, GUARD, SEVEN, HORROR, SEVEN], '603.3b', (s) => s.stack(), 'answered'),
      q('Where are the two cards named Hullbreaker Horror at the end (sorted list)?', ['Opp hand', 'You battlefield'], '400.7', (s) => s.where(HORROR)),
      q("How many of Opp's Islands are untapped at the end?", 0, '601.2h', (s) => free(s, 1, 'Island')),
      q('Does your Hullbreaker Horror have hexproof at the end?', true, '702.11b', (s) => s.has(HORROR, 'hexproof', 0)),
      q('How many cards are in your hand at the end?', 2, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-14', seam: '"choose up to one" answered with none × the same trigger returning permanents, the commander too',
    setup: 'You: commander Seven of Nine on the battlefield, Hullbreaker Horror; hand Sol Ring and Mind Stone. Opp: nothing.',
    steps: ["Your main phase. You cast Sol Ring; for the Horror's trigger you choose no mode; everything resolves", "You cast Mind Stone; for the trigger you choose 'return target nonland permanent', target Sol Ring; everything resolves", "You cast Sol Ring again; for the trigger you choose 'return target nonland permanent', target Seven of Nine; everything resolves, and you put Seven of Nine into the command zone instead of your hand"],
    seats: [{ command: [SEVEN], battlefield: [HORROR], hand: ['Sol Ring', 'Mind Stone'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.modes(0); s.casts('Sol Ring', 0); s.mark('no mode'); s.all_(); s.mark('one');
      s.modes(0, 1); s.choose(0, 'Sol Ring'); s.casts('Mind Stone', 0); s.all_(); s.mark('two');
      s.modes(0, 1); s.choose(0, SEVEN); s.casts('Sol Ring', 0); s.yes(0); s.all_();
    },
    facts: [
      q('What is on the stack after the first casting, before anything resolves?', ['Sol Ring'], '603.3c', (s) => s.stack(), 'no mode'),
      q('How many cards are in your hand when the first Sol Ring has resolved?', 1, '700.17', (s) => s.handSize(0), 'one'),
      q('Where are Sol Ring and Mind Stone when the second casting has resolved?', ['You hand', 'You battlefield'], '405.5', (s) => [s.where('Sol Ring'), s.where('Mind Stone')], 'two'),
      q('How many cards are in your hand at that moment?', 2, '700.17', (s) => s.handSize(0), 'two'),
      q('Where is Seven of Nine at the end?', 'You command', '903.9b', (s) => s.where(SEVEN)),
      q('How many cards are in your hand at the end?', 2, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-15', seam: 'three draws in one resolution × "your second card each turn" × a modal trigger that draws again',
    setup: "You: commander Seven of Nine on the battlefield, Graviton, Ominous Seas without counters, 5 Island; School Daze in hand. Opp: Lab Ox (untapped).",
    steps: ["The turn passes to Opp's main phase; you have drawn no card this turn", "You cast School Daze with the 5 Islands, choosing 'draw three cards'", "For Graviton's trigger you choose 'tap target creature', target Lab Ox", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Graviton, Fundamental Force', 'Ominous Seas', ...n(5, 'Island')], hand: ['School Daze'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.bring(SEVEN); s.turnOf(1); s.modes(0, 0); s.modes(0, 1); s.choose(0, 'Lab Ox'); s.casts('School Daze', 0, { pay: 'lands' }); s.mark('cast'); s.all_(); },
    facts: [
      q('What is on the stack right after the casting, bottom first (by source)?', ['School Daze', SEVEN], '603.3b', (s) => s.stack(), 'cast'),
      q('How many cards are in your hand at the end?', 5, '700.17', (s) => s.handSize(0)),
      q('How many foreshadow counters are on Ominous Seas at the end?', 5, '121.2', (s) => s.counter('Ominous Seas', 'foreshadow')),
      q('Is Lab Ox tapped at the end?', true, '603.2', (s) => s.tapped('Lab Ox')),
      q('Where is School Daze at the end?', 'You graveyard', '608.2n', (s) => s.where('School Daze')),
    ],
  },
  {
    id: 'S-ND4-16', seam: 'rebound given to a modal spell × mana value of a spell cast for free',
    setup: 'You: commander Seven of Nine on the battlefield, Ojer Pakpatiq (front face), Metallurgic Summonings; School Daze in hand. Opp: nothing.',
    steps: ["Your main phase. You cast School Daze from your hand, choosing 'draw three cards'; everything resolves", 'The game goes on to your next upkeep; you cast School Daze from exile without paying, again choosing \'draw three cards\'; everything resolves', 'The game goes on to your main phase (you draw for the turn)'],
    seats: [{ command: [SEVEN], battlefield: [OJER, 'Metallurgic Summonings'], hand: ['School Daze'] }, {}],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0); s.casts('School Daze', 0); s.all_(); s.mark('first'); s.yes(0); s.modes(0, 0); s.turnOf(0); },
    facts: [
      q('Where is School Daze after its first resolution?', 'You exile', '702.88a', (s) => s.where('School Daze'), 'first'),
      q('How many cards are in your hand at that moment?', 4, '700.17', (s) => s.handSize(0), 'first'),
      q('Where is School Daze in your next main phase?', 'You graveyard', '702.88a', (s) => s.where('School Daze')),
      q('Power/toughness of each Construct you control then (list)', ['5/5', '5/5'], '202.3', (s) => s.perms('Construct', 0).map((i) => { const c = note(s).chars(i); return `${c.power}/${c.toughness}`; })),
      q('How many cards are in your hand then?', 9, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-17', seam: 'all attackers into the library × a land that is a creature × a commander',
    setup: 'You (40 life): 5 Island, Aetherspouts in hand. Opp: commander Talrand on the battlefield, Creeping Tar Pit, Lab Ox, Lab Bear, 1 Island, 2 Swamp.',
    steps: ["The turn passes to Opp's main phase. Opp activates Creeping Tar Pit with the Island and the 2 Swamps; it resolves", 'Opp attacks you with Creeping Tar Pit, Lab Ox and Talrand; Lab Bear stays home', 'Before blocks you cast Aetherspouts with the 5 Islands; it resolves. Whoever has the choice between top and bottom chooses freely (no question below depends on it); Opp puts Talrand into the command zone', 'Combat goes on to the second main phase'],
    seats: [{ battlefield: n(5, 'Island'), hand: ['Aetherspouts'] }, { command: ['Talrand, Sky Summoner'], battlefield: [PIT, 'Lab Ox', 'Lab Bear', 'Island', 'Swamp', 'Swamp'] }],
    play: (s) => {
      s.bring('Talrand, Sky Summoner', 1); s.turnOf(1); s.activate(PIT, 0, 1, { pay: ['Island', 'Swamp', 'Swamp'] }); s.all_(); s.mark('awake');
      s.attacks([PIT, 'Lab Ox', 'Talrand, Sky Summoner'], 0); s.casts('Aetherspouts', 0, { pay: 'lands' }); s.yes(1); s.all_(); s.damage();
    },
    facts: [
      q('Power/toughness of Creeping Tar Pit once its ability has resolved', '3/2', '613.4b', (s) => s.pt(PIT), 'awake'),
      q('Where is Creeping Tar Pit at the end?', 'Opp library', '508.1k', (s) => s.where(PIT)),
      q('Where are Lab Ox and Lab Bear at the end?', ['Opp library', 'Opp battlefield'], '608.2c', (s) => [s.where('Lab Ox'), s.where('Lab Bear')]),
      q('Where is Talrand at the end?', 'Opp command', '903.9b', (s) => s.where('Talrand, Sky Summoner')),
      q('Were you asked anything about where Lab Ox goes?', false, '608.2d', (s) => s.askedOf(0, { offers: ['Lab Ox'] }).length > 0),
      q('Your life at the end', 40, '506.4', (s) => s.life(0)),
    ],
  },
  {
    id: 'S-ND4-18', seam: 'an Equipment on a land that is a creature for a turn × a modal activated ability',
    setup: "You (40 life): commander Seven of Nine on the battlefield, Creeping Tar Pit, Umezawa's Jitte without counters, 1 Island, 2 Swamp. Opp (40 life): Lab Ox.",
    steps: ["Your main phase. You activate Creeping Tar Pit with the Island and the 2 Swamps; it resolves; Umezawa's Jitte becomes attached to it (count this as an equip already done)", 'You attack Opp with Creeping Tar Pit; no blocks; damage; the trigger resolves', "In the second main phase you remove a charge counter from the Jitte, choosing '+2/+2'; everything resolves", "You remove another one, choosing 'gain 2 life'; everything resolves", "The game goes on to Opp's main phase"],
    seats: [{ command: [SEVEN], battlefield: [PIT, JITTE, 'Island', 'Swamp', 'Swamp'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.bring(SEVEN); s.activate(PIT, 0, 0, { pay: ['Island', 'Swamp', 'Swamp'] }); s.all_(); s.attached(JITTE, PIT);
      s.attacks([PIT], 1); s.blocks(); s.damage(); s.mark('hit');
      s.modes(0, 0); s.activate(JITTE, 0, 0); s.all_(); s.modes(0, 2); s.activate(JITTE, 0, 0); s.all_(); s.mark('used'); s.turnOf(1);
    },
    facts: [
      q("Opp's life and the charge counters on Umezawa's Jitte after combat", [37, 2], '510.2', (s) => [s.life(1), s.counter(JITTE, 'charge')], 'hit'),
      q('Power/toughness of Creeping Tar Pit after both activations', '5/4', '613.4c', (s) => s.pt(PIT), 'used'),
      q('Your life and the number of cards in your hand then', [42, 2], '700.17', (s) => [s.life(0), s.handSize(0)], 'used'),
      q("Is Creeping Tar Pit a creature in Opp's main phase?", false, '514.2', (s) => s.types(PIT).includes('Creature')),
      q("What is Umezawa's Jitte attached to in Opp's main phase?", 'nothing', '704.5n', (s) => s.onto(JITTE)),
    ],
  },
  {
    id: 'S-ND4-19', seam: 'a mana ability with a condition × a tapped land that meets it',
    setup: "You: commander Seven of Nine on the battlefield, Gloomlake Verge; hand Professor's Warning and Undercity Sewers; library from the top: Mind Stone, Sol Ring, then lands. Opp: nothing.",
    steps: ["Your main phase. You try to cast Professor's Warning with mana from Gloomlake Verge", 'You play Undercity Sewers; its trigger resolves, and the card you surveil goes into the graveyard', "You try again to cast Professor's Warning with mana from Gloomlake Verge: '+1/+1 counter', target Seven of Nine; if it works everything resolves"],
    seats: [{ command: [SEVEN], battlefield: ['Gloomlake Verge'], hand: [WARNING, 'Undercity Sewers'], library: ['Mind Stone', 'Sol Ring'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 0); note(s).a = s.tries(() => s.casts(WARNING, 0, { at: SEVEN, pay: ['Gloomlake Verge'] }));
      s.land('Undercity Sewers', 0); s.none(0); s.all_(); s.mark('Sewers');
      s.modes(0, 0); note(s).b = s.tries(() => s.casts(WARNING, 0, { at: SEVEN, pay: ['Gloomlake Verge'] })); s.all_();
    },
    facts: [
      q("Could you cast Professor's Warning the first time?", false, '602.5', (s) => note(s).a),
      q('Is Undercity Sewers tapped after its trigger has resolved?', true, '614.1c', (s) => s.tapped('Undercity Sewers'), 'Sewers'),
      q("Could you cast Professor's Warning the second time?", true, '305.6', (s) => note(s).b),
      q('How many +1/+1 counters are on Seven of Nine at the end?', 1, '122.1', (s) => s.counter(SEVEN)),
      q('Where are Mind Stone and Sol Ring at the end?', ['You graveyard', 'You hand'], '701.25a', (s) => [s.where('Mind Stone'), s.where('Sol Ring')]),
    ],
  },
  {
    id: 'S-ND4-20', seam: "a land that looks at life totals × a drain just before × the land's mana at once",
    setup: "You (40 life): Elim Garak; hand Professor's Warning, Murky Sewer, You See a Guard Approach. Opp: 15 life, Lab Ox (untapped). Cara: 40 life.",
    steps: ["Your main phase. You cast Professor's Warning, choosing '+1/+1 counter', target Elim Garak; everything resolves", 'You play Murky Sewer', "You cast You See a Guard Approach with mana from Murky Sewer, choosing 'tap target creature', target Lab Ox; everything resolves"],
    seats: [{ battlefield: [GARAK], hand: [WARNING, 'Murky Sewer', GUARD] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => {
      starts(s, 1, 15); s.modes(0, 0); s.casts(WARNING, 0, { at: GARAK }); s.all_(); s.land('Murky Sewer', 0); s.mark('land');
      s.modes(0, 0); note(s).a = s.tries(() => s.casts(GUARD, 0, { at: 'Lab Ox', pay: ['Murky Sewer'] })); s.all_();
    },
    facts: [
      q("Opp's life when Murky Sewer has entered", 13, '119.3', (s) => s.life(1), 'land'),
      q('Is Murky Sewer tapped right after it entered?', false, '614.1c', (s) => s.tapped('Murky Sewer'), 'land'),
      q('Could you cast You See a Guard Approach with its mana?', true, '605.3', (s) => note(s).a),
      q('Is Lab Ox tapped at the end?', true, '701.26a', (s) => s.tapped('Lab Ox')),
      q('The life of You, Opp and Cara at the end', [44, 11, 36], '700.17', (s) => [s.life(0), s.life(1), s.life(2)]),
    ],
  },
  {
    id: 'S-ND4-21', seam: 'a land that looks at life totals × a player who has left the game',
    setup: "You (40 life): Elim Garak; hand Professor's Warning, Murky Sewer, Perfected Theory. Opp: 2 life. Cara: 16 life.",
    steps: ["Your main phase. You cast Professor's Warning, choosing '+1/+1 counter', target Elim Garak; everything resolves", 'You play Murky Sewer', "You cast Perfected Theory, choosing 'base 4/5', target Elim Garak; everything resolves"],
    seats: [{ battlefield: [GARAK], hand: [WARNING, 'Murky Sewer', 'Perfected Theory'] }, {}, {}],
    play: (s) => { starts(s, 1, 2); starts(s, 2, 16); s.modes(0, 0); s.casts(WARNING, 0, { at: GARAK }); s.all_(); s.land('Murky Sewer', 0); s.mark('land'); s.modes(0, 1); s.casts('Perfected Theory', 0, { at: GARAK }); s.all_(); },
    facts: [
      q('Has Opp lost the game when Murky Sewer enters?', true, '704.5a', (s) => s.lost(1), 'land'),
      q("Cara's life at that moment", 14, '119.3', (s) => s.life(2), 'land'),
      q('Is Murky Sewer tapped right after it entered?', true, '800.4a', (s) => s.tapped('Murky Sewer'), 'land'),
      q('Power/toughness of Elim Garak at the end', '5/6', '613.4c', (s) => s.pt(GARAK)),
      q('The life of You and Cara at the end', [44, 12], '700.17', (s) => [s.life(0), s.life(2)]),
    ],
  },
  {
    id: 'S-ND4-22', seam: 'beam me up × a cost reduction × the spell countered × only in your main phase, only instants and sorceries',
    setup: "You: commander Seven of Nine on the battlefield, Scotty, Geist of Saint Thalia, Subcommander T'Pol, 3 Island, empty hand; graveyard: Amazing Acrobatics, Mind Stone, Perfected Theory. Opp: Lab Ox (untapped), Lab No in hand.",
    steps: ['Your main phase. You try to cast Mind Stone from the graveyard with beam me up', "You cast Amazing Acrobatics from the graveyard with beam me up, paying with Islands and returning Subcommander T'Pol, choosing only 'tap one or two target creatures', target Lab Ox", 'Opp counters it with Lab No; everything resolves', "In Opp's next main phase you try to cast Perfected Theory from the graveyard with beam me up"],
    seats: [{ command: [SEVEN], battlefield: [SCOTTY, 'Geist of Saint Thalia', TPOL, ...n(3, 'Island')], graveyard: ['Amazing Acrobatics', 'Mind Stone', 'Perfected Theory'] }, { battlefield: ['Lab Ox'], hand: ['Lab No'] }],
    play: (s) => {
      s.bring(SEVEN); const was = s.t; note(s).a = s.tries(() => s.casts('Mind Stone', 0, { from: 'graveyard', alt: 'beam me up' })); s.t = was;
      s.modes(0, 1); s.casts('Amazing Acrobatics', 0, { from: 'graveyard', alt: 'beam me up', at: ['Lab Ox', TPOL], pay: 'lands' }); s.mark('cast');
      s.casts('Lab No', 1, { at: 'Amazing Acrobatics' }); s.all_(); s.mark('countered');
      s.turnOf(1); note(s).b = s.tries(() => s.casts('Perfected Theory', 0, { from: 'graveyard', alt: 'beam me up' }));
    },
    facts: [
      q('Could you cast Mind Stone from the graveyard?', false, '702.196a', (s) => note(s).a),
      q('How many of your 3 Islands are untapped once Amazing Acrobatics is cast?', 1, '118.9d', (s) => free(s, 0, 'Island'), 'cast'),
      q("Where is Subcommander T'Pol at that moment?", 'You hand', '601.2h', (s) => s.where(TPOL), 'cast'),
      q('Where is Amazing Acrobatics when everything has resolved?', 'You exile', '702.196a', (s) => s.where('Amazing Acrobatics'), 'countered'),
      q('Is Lab Ox tapped, and how many cards are in your hand, at that moment?', [false, 2], '700.17', (s) => [s.tapped('Lab Ox'), s.handSize(0)], 'countered'),
      q("Could you cast Perfected Theory from the graveyard in Opp's main phase?", false, '601.3', (s) => note(s).b),
    ],
  },
  {
    id: 'S-ND4-23', seam: 'beam me up × spree × a token returned as the cost',
    setup: 'You (40 life): commander Seven of Nine on the battlefield, Scotty, Talrand, 6 Swamp; Insatiable Avarice in hand. Opp: 40 life, empty hand.',
    steps: ["Your main phase. You cast Insatiable Avarice from hand with 3 Swamps, choosing only the '{B}{B}: draw three, lose 3' option, target You; everything resolves", 'You cast Insatiable Avarice from the graveyard with beam me up, with the other 3 Swamps, returning the Drake token, choosing the same option, target Opp; everything resolves'],
    seats: [{ command: [SEVEN], battlefield: [SCOTTY, 'Talrand, Sky Summoner', ...n(6, 'Swamp')], hand: ['Insatiable Avarice'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 1); s.casts('Insatiable Avarice', 0, { at: 'You', pay: 'lands' }); s.all_(); s.mark('first');
      s.modes(0, 1); s.casts('Insatiable Avarice', 0, { from: 'graveyard', alt: 'beam me up', at: ['Opp', 'Drake'], pay: 'lands' }); s.mark('second cast'); s.all_();
    },
    facts: [
      q('Your life, the cards in your hand and your Drake tokens after the first casting has resolved', [37, 4, 1], '700.17', (s) => [s.life(0), s.handSize(0), s.count('Drake', 0)], 'first'),
      q('How many Drake tokens do you control right after the second casting, before anything resolves?', 0, '601.2h', (s) => s.count('Drake', 0), 'second cast'),
      q('How many Drake tokens do you control at the end?', 1, '601.2i', (s) => s.count('Drake', 0)),
      q('How many of your 6 Swamps are untapped at the end?', 0, '118.9d', (s) => free(s, 0, 'Swamp')),
      q("Opp's life and the number of cards in Opp's hand at the end", [37, 3], '119.3', (s) => [s.life(1), s.handSize(1)]),
      q('Where is Insatiable Avarice at the end?', 'You exile', '702.196a', (s) => s.where('Insatiable Avarice')),
      q('How many cards are in your hand at the end?', 5, '111.7', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND4-24', seam: "each end step × a dilemma this turn × casting an opponent's modal card for free",
    setup: "You: commander Seven of Nine on the battlefield, The Caretaker, Professor's Warning in hand. Opp: library from the top: Swamp, Island, Island, School Daze, Mind Stone, then lands. Cara: nothing.",
    steps: ["The turn passes to Opp's main phase (Opp has drawn the Swamp)", "You cast Professor's Warning, choosing '+1/+1 counter', target The Caretaker; everything resolves", "In Opp's end step The Caretaker's trigger targets Opp; you cast the nonland card it exiles, choosing 'draw three cards'; everything resolves", "The game goes on through Cara's turn, in which nobody casts anything, to your next main phase (you draw for the turn)"],
    seats: [{ command: [SEVEN], battlefield: ['The Caretaker'], hand: [WARNING] }, { library: ['Swamp', 'Island', 'Island', 'School Daze', 'Mind Stone'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.turnOf(1); s.modes(0, 0); s.casts(WARNING, 0, { at: 'The Caretaker' }); s.all_(); s.mark('warned');
      s.choose(0, 'Opp'); s.yes(0); s.modes(0, 0); s.turnOf(2); s.mark('turn of Cara'); s.turnOf(0);
    },
    facts: [
      q("How many cards are in your hand in Opp's main phase, when Professor's Warning has resolved?", 1, '700.17', (s) => s.handSize(0), 'warned'),
      q("Where is School Daze in Cara's main phase?", 'Opp graveyard', '608.2n', (s) => s.where('School Daze'), 'turn of Cara'),
      q("How many cards are in your hand in Cara's main phase?", 5, '608.2g', (s) => s.handSize(0), 'turn of Cara'),
      q('Where are the two Islands of Opp in your next main phase?', ['Opp exile', 'Opp exile'], '406.1', (s) => s.where('Island')),
      q('How many cards are in your hand in your next main phase?', 6, '603.4', (s) => s.handSize(0)),
    ],
  },
]);
