import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
const raw = (s: Seam) => s as any;
/** Untapped permanents with this name a seat controls. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !raw(s).t.cards[i].tapped).length;
/** How many cards a zone of a seat holds. */
const size = (s: Seam, seat: number, zone: string): number => (raw(s).t.players[seat].zones[zone] ?? []).length;
/** Power/toughness of all permanents of this name a seat controls, sorted. */
const pts = (s: Seam, name: string, seat: number): string[] => s.perms(name, seat as never).map((i) => { const c = raw(s).chars(i); return `${c.power}/${c.toughness}`; }).sort();
const line = (s: Seam, iid: string): string => raw(s).chars(iid).typeLine;
/** The questions where modes were chosen by You and one of them reads like this. */
const modeAsks = (s: Seam, word: string) => s.askedOf(0, { kind: ['choose_modes', 'choose_option'], offers: [word] });

const SEVEN = 'Seven of Nine', CLOCK = 'Midnight Clock', EMBER = 'Ember Island Production', WARN = "Professor's Warning", RELIANT = "U.S.S. Reliant, From Hell's Heart";
const FORESTS = 'Libraries hold only Forests.';

export default scenes([
  {
    id: 'S-ND2-01', seam: 'costs × a reduction for spells only × an upkeep trigger in every turn',
    setup: `You: Geist of Saint Thalia, 5 Island, Midnight Clock in hand. Opp and Cara: nothing (three players). ${FORESTS}`,
    steps: ['In your main phase You cast Midnight Clock, paying with Islands; it resolves', "You activate the Clock's ability that puts an hour counter on it, paying with 2 Islands and the Clock's own mana; it resolves", "The turns of Opp and Cara pass, and play goes on to your next main phase"],
    seats: [{ battlefield: ['Geist of Saint Thalia', ...n(5, 'Island')], hand: [CLOCK] }, {}, {}],
    play: (s) => {
      s.casts(CLOCK, 0, { pay: 'lands' }); s.all_(); s.mark('cast');
      s.activate(CLOCK, 0, 0, { pay: ['Island', 'Island', CLOCK] }); s.all_(); s.mark('activated');
      s.turnOf(1); s.mark('Opp'); s.turnOf(0);
    },
    facts: [
      q('How many of the 5 Islands are untapped after Midnight Clock has resolved?', 3, '118.7a', (s) => free(s, 0, 'Island'), 'cast'),
      q("How many Islands are untapped after the Clock's ability has resolved?", 1, '602.2b', (s) => free(s, 0, 'Island'), 'activated'),
      q('Is the Clock tapped then, and how many hour counters does it have?', [true, 1], '302.6', (s) => [s.tapped(CLOCK), s.counter(CLOCK, 'hour')], 'activated'),
      q("How many hour counters does the Clock have in Opp's main phase?", 2, '503.1a', (s) => s.counter(CLOCK, 'hour'), 'Opp'),
      q('How many hour counters does the Clock have in your next main phase?', 4, '503.1a', (s) => s.counter(CLOCK, 'hour')),
      q('Is the Clock tapped in your next main phase?', false, '502.3', (s) => s.tapped(CLOCK)),
    ],
  },
  {
    id: 'S-ND2-02', seam: 'the twelfth counter in the upkeep of another player × triggers on every card drawn',
    setup: `You: Midnight Clock with 11 hour counters, Ominous Seas, Chasm Skulker (1/1); hand Talisman of Dominance and Damnation; graveyard Stock Up, School Daze and Sol Ring. Opp: nothing. ${FORESTS}`,
    steps: ["You do nothing in your turn; play goes on to Opp's main phase, everything that triggers resolving on the way"],
    seats: [{ battlefield: [CLOCK, 'Ominous Seas', 'Chasm Skulker'], hand: ['Talisman of Dominance', 'Damnation'], graveyard: ['Stock Up', 'School Daze', 'Sol Ring'] }, {}],
    play: (s) => { s.counters(CLOCK, 'hour', 11); s.turnOf(1); s.all_(); },
    facts: [
      q("Where is Midnight Clock in Opp's main phase?", 'You exile', '608.2c', (s) => s.where(CLOCK)),
      q('How many cards are in your hand?', 7, '121.2', (s) => s.handSize(0)),
      q('How many cards are in your graveyard?', 0, '701.24a', (s) => size(s, 0, 'graveyard')),
      q('How many foreshadow counters are on Ominous Seas?', 7, '121.2', (s) => s.counter('Ominous Seas', 'foreshadow')),
      q("Chasm Skulker's power/toughness", '8/8', '121.2', (s) => s.pt('Chasm Skulker')),
    ],
  },
  {
    id: 'S-ND2-03', seam: 'a trigger whose source left in response × the card goes on with the hand × face a dilemma',
    setup: `You: commander Seven of Nine on the battlefield, Midnight Clock with 11 hour counters, You Come to a River in hand, empty graveyard. Opp: nothing. ${FORESTS}`,
    steps: ["You activate the Clock's ability that puts an hour counter on it; it resolves and the Clock's last ability triggers", "With that trigger on the stack You cast You Come to a River, choosing 'return target nonland permanent to its owner's hand', on Midnight Clock", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: [CLOCK], hand: ['You Come to a River'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.counters(CLOCK, 'hour', 11); s.activate(CLOCK); s.resolve(); s.modes(0, 0);
      s.casts('You Come to a River', 0, { at: CLOCK }); s.mark('cast'); s.resolve(2); s.mark('returned'); s.all_();
    },
    facts: [
      q('What is on the stack after You Come to a River is cast, bottom first (by source)?', [CLOCK, 'You Come to a River', SEVEN], '700.17', (s) => s.stack(), 'cast'),
      q('Once You Come to a River has resolved: where is Midnight Clock, and how many cards are in your hand?', ['You hand', 2], '608.2c', (s) => [s.where(CLOCK), s.handSize(0)], 'returned'),
      q('How many cards are in your hand at the end?', 7, '113.7a', (s) => s.handSize(0)),
      q('How many cards are in your graveyard at the end?', 0, '701.24a', (s) => size(s, 0, 'graveyard')),
      q('How many cards do You have in exile at the end?', 0, '400.7', (s) => size(s, 0, 'exile')),
    ],
  },
  {
    id: 'S-ND2-04', seam: 'two modes, two targets in the graveyard × one dilemma × a two-faced card',
    setup: `You: commander Seven of Nine on the battlefield, Aid the Fallen in hand; graveyard: Shambling Ghast, Torrential Gearhulk, Glasspool Mimic, Creeping Tar Pit, Mind Stone and Professor Onyx. Opp: nothing. ${FORESTS}`,
    steps: ['You cast Aid the Fallen, choosing both modes: the creature card is Glasspool Mimic, the planeswalker card Professor Onyx', 'Everything resolves'],
    seats: [{ command: [SEVEN], hand: ['Aid the Fallen'], graveyard: ['Shambling Ghast', 'Torrential Gearhulk', 'Glasspool Mimic', 'Creeping Tar Pit', 'Mind Stone', 'Professor Onyx'] }, {}],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0, 1); s.casts('Aid the Fallen', 0, { at: ['Glasspool Mimic', 'Professor Onyx'] }); s.mark('cast'); s.all_(); },
    facts: [
      q('How many objects are on the stack right after the casting?', 2, '700.17', (s) => s.stack().length, 'cast'),
      q('How many cards was You offered as the target creature card?', 3, '601.2c', (s) => s.askedOf(0, { offers: ['Shambling Ghast', 'Torrential Gearhulk'] })[0]?.offers.length),
      q('Where is Glasspool Mimic at the end?', 'You hand', '608.2c', (s) => s.where('Glasspool Mimic')),
      q('Where is Professor Onyx at the end?', 'You hand', '608.2c', (s) => s.where('Professor Onyx')),
      q('How many cards are in your hand at the end?', 3, '700.17', (s) => s.handSize(0)),
      q('Where is Shambling Ghast at the end?', 'You graveyard', '700.2c', (s) => s.where('Shambling Ghast')),
    ],
  },
  {
    id: 'S-ND2-05', seam: 'face a dilemma × the modal spell is countered × four players',
    setup: `You: commander Seven of Nine and Elim Garak, Simple Tailor on the battlefield, Aid the Fallen in hand; graveyard: Shambling Ghast. Opp: Lab No in hand. Cara and Dani: nothing. ${FORESTS}`,
    steps: ["You cast Aid the Fallen, choosing only 'return target creature card' (Shambling Ghast)", 'With the triggered abilities on the stack Opp casts Lab No on Aid the Fallen', 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Elim Garak, Simple Tailor'], hand: ['Aid the Fallen'], graveyard: ['Shambling Ghast'] }, { hand: ['Lab No'] }, {}, {}],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0); s.casts('Aid the Fallen', 0, { at: 'Shambling Ghast' }); s.casts('Lab No', 1, { at: 'Aid the Fallen' }); s.mark('countering'); s.all_(); },
    facts: [
      q('How many spells and abilities are on the stack after Lab No is cast?', 4, '603.3', (s) => s.stack().length, 'countering'),
      q('The life of You, Opp, Cara and Dani at the end (all start at 40)', [42, 38, 38, 38], '119.3', (s) => [s.life(0), s.life(1), s.life(2), s.life(3)]),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
      q('Where is Shambling Ghast?', 'You graveyard', '701.6a', (s) => s.where('Shambling Ghast')),
      q('Where is Aid the Fallen?', 'You graveyard', '701.6a', (s) => s.where('Aid the Fallen')),
    ],
  },
  {
    id: 'S-ND2-06', seam: 'a token copy of a legendary commander with exceptions × both see the next dilemma',
    setup: `You: commander Seven of Nine on the battlefield; hand Ember Island Production and Professor's Warning. Opp: Lab Ox. ${FORESTS}`,
    steps: ["You cast Ember Island Production, choosing the 4/4 Hero copy of a creature You control, on Seven of Nine; everything resolves", "You cast Professor's Warning, choosing the +1/+1 counter, on the token; everything resolves"],
    seats: [{ command: [SEVEN], hand: [EMBER, WARN] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.bring(SEVEN); const first = s.one(SEVEN, 0);
      s.modes(0, 0); s.casts(EMBER, 0, { at: SEVEN }); s.all_(); s.mark('copied');
      raw(s).token = s.perms(SEVEN, 0).find((i) => i !== first);
      s.modes(0, 0); s.casts(WARN, 0, { at: raw(s).token }); s.mark('warned'); s.all_();
    },
    facts: [
      q('Power/toughness of every Seven of Nine You control once Ember Island Production has resolved (sorted)', ['2/4', '4/4'], '707.9b', (s) => pts(s, SEVEN, 0), 'copied'),
      q('How many of them are legendary?', 1, '707.9b', (s) => s.perms(SEVEN, 0).filter((i) => line(s, i).includes('Legendary')).length, 'copied'),
      q('Is the token an artifact, a Scientist and a Hero (in that order)?', [true, true, true], '707.2', (s) => ['Artifact', 'Scientist', 'Hero'].map((w) => line(s, raw(s).token).includes(w)), 'copied'),
      q("How many objects are on the stack right after Professor's Warning is cast?", 3, '707.2', (s) => s.stack().length, 'warned'),
      q('How many cards are in your hand at the end?', 3, '700.17', (s) => s.handSize(0)),
      q('Power/toughness of every Seven of Nine You control at the end (sorted)', ['2/4', '5/5'], '613.4c', (s) => pts(s, SEVEN, 0)),
    ],
  },
  {
    id: 'S-ND2-07', seam: "a token copy of an opponent's creature × its own modal enters trigger × a stun counter",
    setup: `You: commander Seven of Nine on the battlefield, Ember Island Production in hand. Opp: Subcommander T'Pol (3/1) and Talrand, Sky Summoner, both untapped. ${FORESTS}`,
    steps: ["You cast Ember Island Production, choosing the 2/2 Coward copy of a creature an opponent controls, on Subcommander T'Pol", "The token enters; for its enters ability You choose the mode that taps and stuns, on Talrand", "Everything resolves, and play goes on to Opp's main phase"],
    seats: [{ command: [SEVEN], hand: [EMBER] }, { battlefield: ["Subcommander T'Pol", 'Talrand, Sky Summoner'] }],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 1); s.casts(EMBER, 0, { at: "Subcommander T'Pol" });
      s.modes(0, 1); s.choose(0, 'Talrand, Sky Summoner'); s.all_(); s.mark('entered'); s.turnOf(1);
    },
    facts: [
      q("Power/toughness of the T'Pol You control, and is it legendary?", ['2/2', false], '707.9b', (s) => [s.pt("Subcommander T'Pol", 0), s.types("Subcommander T'Pol", 0).includes('Legendary')], 'entered'),
      q('Is Talrand tapped, and how many stun counters does it have, once all has resolved?', [true, 1], '608.2c', (s) => [s.tapped('Talrand, Sky Summoner'), s.counter('Talrand, Sky Summoner', 'stun')], 'entered'),
      q('How many cards are in your hand then?', 2, '700.17', (s) => s.handSize(0), 'entered'),
      q("Is Talrand tapped in Opp's main phase, and how many stun counters does it have?", [true, 0], '122.1d', (s) => [s.tapped('Talrand, Sky Summoner'), s.counter('Talrand, Sky Summoner', 'stun')]),
      q("How many creatures named Subcommander T'Pol does Opp control?", 1, '704.5j', (s) => s.count("Subcommander T'Pol", 1)),
    ],
  },
  {
    id: 'S-ND2-08', seam: 'a copy with a drawback of its own × becoming a target × the spell loses its only target',
    setup: `You: commander Seven of Nine on the battlefield; hand Phantasmal Image and Ember Island Production. Opp: Lab Dragon (5/5 flyer). ${FORESTS}`,
    steps: ["You cast Phantasmal Image; it enters as a copy of Opp's Lab Dragon", 'You cast Ember Island Production, choosing the 4/4 Hero copy of a creature You control, on Phantasmal Image', 'Everything resolves'],
    seats: [{ command: [SEVEN], hand: ['Phantasmal Image', EMBER] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      s.bring(SEVEN); s.yes(0); s.choose(0, 'Lab Dragon'); s.casts('Phantasmal Image', 0); s.all_(); s.mark('copied');
      s.modes(0, 0); s.casts(EMBER, 0, { at: s.one('Phantasmal Image', 0) }); s.mark('targeted'); s.all_();
    },
    facts: [
      q('Power/toughness of Phantasmal Image after it has entered, and does it fly?', ['5/5', true], '707.2', (s) => [s.pt('Phantasmal Image', 0), s.has('Phantasmal Image', 'flying', 0)], 'copied'),
      q('How many objects are on the stack right after Ember Island Production is cast?', 3, '707.9a', (s) => s.stack().length, 'targeted'),
      q('Where is Phantasmal Image at the end?', 'You graveyard', '701.21a', (s) => s.where('Phantasmal Image')),
      q('How many creatures named Lab Dragon do You control at the end?', 0, '608.2b', (s) => s.count('Lab Dragon', 0)),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND2-09', seam: 'a copy of a copy × magecraft of all three × indestructible on one of them',
    setup: `You: Archmage Emeritus (2/2); hand Glasspool Mimic, Ember Island Production, Professor's Warning and Damnation. Opp: Lab Ox. ${FORESTS}`,
    steps: ['You cast Glasspool Mimic; it enters as a copy of Archmage Emeritus', 'You cast Ember Island Production, choosing the 4/4 Hero copy of a creature You control, on Glasspool Mimic; everything resolves', "You cast Professor's Warning, choosing indestructible, on the token; everything resolves", 'You cast Damnation; everything resolves'],
    seats: [{ battlefield: ['Archmage Emeritus'], hand: ['Glasspool Mimic', EMBER, WARN, 'Damnation'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.yes(0); s.choose(0, 'Archmage Emeritus'); s.casts('Glasspool Mimic', 0); s.all_();
      const was = s.perms('Archmage Emeritus', 0);
      s.modes(0, 0); s.casts(EMBER, 0, { at: s.one('Glasspool Mimic', 0) }); s.all_(); s.mark('three');
      raw(s).token = s.perms('Archmage Emeritus', 0).find((i) => !was.includes(i));
      s.modes(0, 1); s.casts(WARN, 0, { at: raw(s).token }); s.all_(); s.casts('Damnation', 0); s.all_();
    },
    facts: [
      q('How many creatures named Archmage Emeritus do You control once Ember Island Production has resolved?', 3, '707.2', (s) => s.count('Archmage Emeritus', 0), 'three'),
      q('Is the token a Wizard, a Rogue and a Hero (in that order)?', [true, true, true], '707.9b', (s) => ['Wizard', 'Rogue', 'Hero'].map((w) => line(s, raw(s).token).includes(w)), 'three'),
      q('How many cards are in your hand at that moment?', 4, '601.2i', (s) => s.handSize(0), 'three'),
      q('How many cards are in your hand at the end?', 8, '601.2i', (s) => s.handSize(0)),
      q('Power/toughness of every creature named Archmage Emeritus You control at the end', ['4/4'], '702.12b', (s) => pts(s, 'Archmage Emeritus', 0)),
      q('Where is Glasspool Mimic at the end?', 'You graveyard', '701.8a', (s) => s.where('Glasspool Mimic')),
    ],
  },
  {
    id: 'S-ND2-10', seam: 'a counter in response × a draw in response × what the creature was when it died',
    setup: `You: commander Seven of Nine and Chasm Skulker (1/1) on the battlefield, Professor's Warning in hand. Opp: Lab Kill in hand. ${FORESTS}`,
    steps: ['In your main phase Opp casts Lab Kill on Chasm Skulker', "You respond with Professor's Warning, choosing the +1/+1 counter, on Chasm Skulker", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Chasm Skulker'], hand: [WARN] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.bring(SEVEN); s.casts('Lab Kill', 1, { at: 'Chasm Skulker' }); s.modes(0, 0); s.casts(WARN, 0, { at: 'Chasm Skulker' }); s.mark('warned');
      s.resolve(3); s.mark('before the kill'); s.all_();
    },
    facts: [
      q("What is on the stack after Professor's Warning is cast, bottom first (by source)?", ['Lab Kill', WARN, SEVEN], '700.17', (s) => s.stack(), 'warned'),
      q("Chasm Skulker's power/toughness when only Lab Kill is left on the stack", '3/3', '613.4c', (s) => s.pt('Chasm Skulker'), 'before the kill'),
      q('How many Squid tokens do You control at the end?', 2, '603.10a', (s) => s.count('Squid', 0)),
      q('Where is Chasm Skulker at the end?', 'You graveyard', '701.8a', (s) => s.where('Chasm Skulker')),
      q('How many cards are in your hand at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND2-11', seam: 'returned with a finality counter × a creature that would die × its dies trigger',
    setup: `You: U.S.S. Reliant, From Hell's Heart in hand; graveyard: Shambling Ghast, Archmage Emeritus, Hullbreaker Horror and Talisman of Dominance. Opp: Lab Ox, Lab Kill in hand. ${FORESTS}`,
    steps: ['You cast U.S.S. Reliant; it resolves, and its trigger returns Shambling Ghast', 'Opp casts Lab Kill on Shambling Ghast', 'Everything resolves'],
    seats: [{ hand: [RELIANT], graveyard: ['Shambling Ghast', 'Archmage Emeritus', 'Hullbreaker Horror', 'Talisman of Dominance'] }, { battlefield: ['Lab Ox'], hand: ['Lab Kill'] }],
    play: (s) => { s.choose(0, 'Shambling Ghast'); s.casts(RELIANT, 0); s.all_(); s.mark('returned'); s.casts('Lab Kill', 1, { at: 'Shambling Ghast' }); s.all_(); },
    facts: [
      q("How many cards was You offered as the target of the Reliant's trigger?", 2, '601.2c', (s) => s.askedOf(0, { offers: ['Shambling Ghast'] })[0]?.offers.length),
      q('How many finality counters does Shambling Ghast have after it has returned?', 1, '122.6', (s) => s.counter('Shambling Ghast', 'finality'), 'returned'),
      q('Is U.S.S. Reliant a creature then?', false, '722.2', (s) => s.types(RELIANT).includes('Creature'), 'returned'),
      q('Where is Shambling Ghast at the end?', 'You exile', '122.1h', (s) => s.where('Shambling Ghast')),
      q('How many times was You asked to choose a mode?', 0, '603.2g', (s) => s.askedOf(0, { kind: ['choose_modes', 'choose_option'] }).length),
    ],
  },
  {
    id: 'S-ND2-12', seam: 'station twice × becomes a creature mid-turn and attacks × its combat damage trigger',
    setup: `You: U.S.S. Reliant, From Hell's Heart (no counters), Torrential Gearhulk (5/6) and Hullbreaker Horror (7/8), all under your control since before this turn; graveyard: Talrand, Sky Summoner and Chasm Skulker. Opp: no creatures. ${FORESTS}`,
    steps: ["You activate the Reliant's station ability, tapping Torrential Gearhulk; it resolves", 'You activate it again, tapping Hullbreaker Horror; it resolves', 'You attack Opp with U.S.S. Reliant alone; no blocks', 'Its trigger returns Talrand, Sky Summoner'],
    seats: [{ battlefield: [RELIANT, 'Torrential Gearhulk', 'Hullbreaker Horror'], graveyard: ['Talrand, Sky Summoner', 'Chasm Skulker'] }, {}],
    play: (s) => {
      s.activate(RELIANT, 0, 0, { at: 'Torrential Gearhulk' }); s.all_(); s.mark('once'); s.activate(RELIANT, 0, 0, { at: 'Hullbreaker Horror' }); s.all_(); s.mark('twice');
      s.attacks([RELIANT], 1); s.blocks(); s.choose(0, 'Talrand, Sky Summoner'); s.damage(); s.all_();
    },
    facts: [
      q('After the first activation: how many charge counters has the Reliant, and is it a creature?', [5, false], '702.184a', (s) => [s.counter(RELIANT, 'charge'), s.types(RELIANT).includes('Creature')], 'once'),
      q('After the second: how many charge counters, and what is its power/toughness?', [12, '4/3'], '722.2', (s) => [s.counter(RELIANT, 'charge'), s.pt(RELIANT)], 'twice'),
      q('Does it have flying then?', true, '722.2', (s) => s.has(RELIANT, 'flying'), 'twice'),
      q("Opp's life after combat (starts at 40)", 36, '302.6', (s) => s.life(1)),
      q('Where is Talrand, and how many finality counters does it have?', ['You battlefield', 1], '122.6', (s) => [s.where('Talrand, Sky Summoner'), s.counter('Talrand, Sky Summoner', 'finality')]),
      q('Where is Chasm Skulker?', 'You graveyard', '115.1', (s) => s.where('Chasm Skulker')),
    ],
  },
  {
    id: 'S-ND2-13', seam: 'station × the tapped creature dies with a power below zero',
    setup: `You: commander Seven of Nine (2/4), Archmage Emeritus (2/2) and U.S.S. Reliant, From Hell's Heart with 9 charge counters on the battlefield; Rise of the Deathbringer in hand. Opp: Lab Ox (3/3). ${FORESTS}`,
    steps: ["You activate the Reliant's station ability, tapping Archmage Emeritus", 'With it on the stack You cast Rise of the Deathbringer, choosing the mode that gives all creatures -3/-3', 'Everything resolves', 'You activate station again, tapping Seven of Nine; it resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Archmage Emeritus', RELIANT], hand: ['Rise of the Deathbringer'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.bring(SEVEN); s.counters(RELIANT, 'charge', 9); s.activate(RELIANT, 0, 0, { at: 'Archmage Emeritus' });
      s.modes(0, 1); s.casts('Rise of the Deathbringer', 0); s.mark('risen'); s.all_(); s.mark('first'); s.activate(RELIANT, 0, 0, { at: SEVEN }); s.all_();
    },
    facts: [
      q('How many objects are on the stack right after Rise of the Deathbringer is cast?', 4, '601.2i', (s) => s.stack().length, 'risen'),
      q('Where are Archmage Emeritus and Lab Ox once everything has resolved?', ['You graveyard', 'Opp graveyard'], '704.5f', (s) => [s.where('Archmage Emeritus'), s.where('Lab Ox')], 'first'),
      q('How many charge counters does the Reliant have then?', 9, '608.2h', (s) => s.counter(RELIANT, 'charge'), 'first'),
      q('How many cards are in your hand then?', 2, '700.17', (s) => s.handSize(0), 'first'),
      q("At the end: Seven of Nine's power/toughness, and is it tapped?", ['-1/1', true], '107.1b', (s) => [s.pt(SEVEN), s.tapped(SEVEN)]),
      q('How many charge counters does the Reliant have at the end?', 9, '107.1b', (s) => s.counter(RELIANT, 'charge')),
    ],
  },
  {
    id: 'S-ND2-14', seam: 'a target in the graveyard by types and mana value × draws of two sources',
    setup: `You: commander Seven of Nine on the battlefield, Resistance Is Futile in hand; graveyard: Baleful Strix, Diversion Unit, The Vision, Chasm Skulker and Mind Stone. Opp: Lab Ox. ${FORESTS}`,
    steps: ['You cast Resistance Is Futile, choosing the mode that returns a card, on Baleful Strix', 'The triggered ability of Seven of Nine resolves, then everything else'],
    seats: [{ command: [SEVEN], hand: ['Resistance Is Futile'], graveyard: ['Baleful Strix', 'Diversion Unit', 'The Vision', 'Chasm Skulker', 'Mind Stone'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.bring(SEVEN); s.modes(0, 1); s.casts('Resistance Is Futile', 0, { at: 'Baleful Strix' }); s.resolve(); s.mark('drawn'); s.all_(); },
    facts: [
      q('How many cards was You offered as the target?', 2, '601.2c', (s) => s.askedOf(0, { offers: ['Baleful Strix'] })[0]?.offers.length),
      q("After Seven of Nine's trigger has resolved: how many cards are in your hand, and where is Baleful Strix?", [1, 'You graveyard'], '700.17', (s) => [s.handSize(0), s.where('Baleful Strix')], 'drawn'),
      q('Where is Baleful Strix at the end?', 'You battlefield', '608.2c', (s) => s.where('Baleful Strix')),
      q('How many cards are in your hand at the end?', 2, '603.6a', (s) => s.handSize(0)),
      q('Where is Lab Ox at the end?', 'Opp battlefield', '700.2c', (s) => s.where('Lab Ox')),
    ],
  },
  {
    id: 'S-ND2-15', seam: 'a reduction × a target that may not be an artifact × a modal dies trigger',
    setup: `You: commander Seven of Nine, Geist of Saint Thalia, Shambling Ghast and 2 Swamp on the battlefield, Resistance Is Futile in hand. Opp: Lab Elf (1/1) and The Vision. ${FORESTS}`,
    steps: ['You cast Resistance Is Futile, choosing the mode that destroys, on your own Shambling Ghast, paying with Swamps', "Shambling Ghast's trigger: You choose -1/-1, on Lab Elf", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Geist of Saint Thalia', 'Shambling Ghast', 'Swamp', 'Swamp'], hand: ['Resistance Is Futile'] }, { battlefield: ['Lab Elf', 'The Vision'] }],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 0); s.casts('Resistance Is Futile', 0, { at: 'Shambling Ghast', pay: 'lands' }); s.mark('cast');
      s.modes(0, 0); s.choose(0, 'Lab Elf'); s.all_();
    },
    facts: [
      q('How many of the 2 Swamps are untapped after the casting?', 1, '118.7a', (s) => free(s, 0, 'Swamp'), 'cast'),
      q('How many creatures was You offered as the target of Resistance Is Futile?', 3, '601.2c', (s) => s.askedOf(0, { offers: ['Shambling Ghast'] })[0]?.offers.length, 'cast'),
      q('Where is Lab Elf at the end?', 'Opp graveyard', '704.5f', (s) => s.where('Lab Elf')),
      q('How many cards are in your hand at the end?', 2, '700.17', (s) => s.handSize(0)),
      q('How many Treasures do You control at the end?', 0, '700.2b', (s) => s.count('Treasure', 0)),
    ],
  },
  {
    id: 'S-ND2-16', seam: 'three triggers of one land × dilemmas while they go on the stack × who looks at the library when',
    setup: 'You: commander Seven of Nine, Elven Raft-Steerer and Retreat to Coralhelm on the battlefield, Undercity Sewers in hand; library from the top: Mind Stone, Sol Ring, Sky Diamond, Stock Up, then Forests. Opp: Lab Ox (untapped).',
    steps: ['You play Undercity Sewers', "You put the triggers on the stack in this order: the Sewers' surveil first (it resolves last), then Elven Raft-Steerer's (mode: tap a creature an opponent controls, on Lab Ox), then Retreat to Coralhelm's (mode: scry 1)", 'Everything resolves; with the scry You put the card on the bottom, with the surveil You put the card into the graveyard'],
    seats: [{ command: [SEVEN], battlefield: ['Elven Raft-Steerer', 'Retreat to Coralhelm'], hand: ['Undercity Sewers'], library: ['Mind Stone', 'Sol Ring', 'Sky Diamond', 'Stock Up'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.bring(SEVEN); s.order(0, 'Undercity Sewers', 'Elven Raft-Steerer', 'Retreat to Coralhelm'); s.choose(0, 'an opponent controls'); s.choose(0, 'cry 1'); s.choose(0, 'Lab Ox');
      s.land('Undercity Sewers', 0); s.mark('stacked'); s.none(0); s.none(0); s.all_();
    },
    facts: [
      q('How many abilities are on the stack before the first of them resolves?', 5, '700.17', (s) => s.stack().length, 'stacked'),
      q('How many cards are in your hand at the end?', 2, '700.17', (s) => s.handSize(0)),
      q('Where is Sky Diamond at the end?', 'You library', '701.22a', (s) => s.where('Sky Diamond')),
      q('Where is Stock Up at the end?', 'You graveyard', '701.25a', (s) => s.where('Stock Up')),
      q('Are Lab Ox and Undercity Sewers tapped at the end (in that order)?', [true, true], '608.2c', (s) => [s.tapped('Lab Ox'), s.tapped('Undercity Sewers')]),
    ],
  },
  {
    id: 'S-ND2-17', seam: 'surveil fills the graveyard × land types of nonbasic lands × back on top, then drawn',
    setup: "You: commander Seven of Nine, Watery Grave and Turbulent Wetlands on the battlefield; hand Undercity Sewers, Mystic Sanctuary and Professor's Warning; library from the top: Damnation, Stock Up, then Forests. Opp: nothing.",
    steps: ['You play Undercity Sewers; with the surveil You put the card into the graveyard', 'On your next turn (after your draw) You play Mystic Sanctuary; its trigger, if there is one, targets Damnation, and You put it on top of your library', "You cast Professor's Warning, choosing the +1/+1 counter, on Seven of Nine", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Watery Grave', 'Turbulent Wetlands'], hand: ['Undercity Sewers', 'Mystic Sanctuary', WARN], library: ['Damnation', 'Stock Up'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.none(0); s.land('Undercity Sewers', 0); s.all_(); s.mark('surveilled'); s.turnOf(0); s.mark('next turn');
      s.choose(0, 'Damnation'); s.yes(0); s.land('Mystic Sanctuary', 0); s.all_(); s.mark('sanctuary');
      s.modes(0, 0); s.casts(WARN, 0, { at: SEVEN }); s.all_();
    },
    facts: [
      q('After the surveil: where is Damnation, and is Undercity Sewers tapped?', ['You graveyard', true], '701.25a', (s) => [s.where('Damnation'), s.tapped('Undercity Sewers')], 'surveilled'),
      q('Where is Stock Up in your next main phase?', 'You hand', '504.1', (s) => s.where('Stock Up'), 'next turn'),
      q('Did Mystic Sanctuary enter tapped?', false, '305.6', (s) => s.tapped('Mystic Sanctuary'), 'sanctuary'),
      q("Where is Damnation once the Sanctuary's trigger has resolved?", 'You library', '608.2c', (s) => s.where('Damnation'), 'sanctuary'),
      q('Where is Damnation at the end?', 'You hand', '700.17', (s) => s.where('Damnation')),
      q('How many cards are in your hand at the end?', 2, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND2-18', seam: 'all three modes of a trigger × one dilemma × life lost and gained × draws counted one by one',
    setup: `You: commander Seven of Nine, Elim Garak, Simple Tailor, Black Market Connections and Chasm Skulker (1/1) on the battlefield, no hand. Opp and Cara: nothing (three players, 40 life each). ${FORESTS}`,
    steps: ['You do nothing this turn; the turns of the others pass', 'In your next first main phase Black Market Connections triggers and You choose all three modes', 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Elim Garak, Simple Tailor', 'Black Market Connections', 'Chasm Skulker'] }, {}, {}],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0, 1, 2); s.turnOf(0); s.all_(); },
    facts: [
      q('Your life at the end', 36, '119.3', (s) => s.life(0)),
      q('The life of Opp and Cara at the end', [38, 38], '700.17', (s) => [s.life(1), s.life(2)]),
      q('How many cards are in your hand?', 3, '504.1', (s) => s.handSize(0)),
      q("Chasm Skulker's power/toughness", '4/4', '121.2', (s) => s.pt('Chasm Skulker')),
      q('How many Treasures and how many Shapeshifters do You control?', [1, 1], '608.2c', (s) => [s.count('Treasure', 0), s.count('Shapeshifter', 0)]),
      q('At least how many modes did You have to choose for the trigger?', 1, '700.2', (s) => s.askedOf(0, { kind: 'choose_modes' })[0]?.min),
    ],
  },
  {
    id: 'S-ND2-19', seam: 'spree × a reduction of the whole generic cost × the dilemma draw before the search',
    setup: 'You (40 life): commander Seven of Nine, Geist of Saint Thalia and 6 Swamp on the battlefield, Insatiable Avarice in hand; library from the top: Mind Stone, Sol Ring, Hullbreaker Horror, then Forests. Opp: nothing.',
    steps: ['You cast Insatiable Avarice, choosing both modes, with yourself as the target player, paying with Swamps', 'Everything resolves; the card You search for is Hullbreaker Horror'],
    seats: [{ command: [SEVEN], battlefield: ['Geist of Saint Thalia', ...n(6, 'Swamp')], hand: ['Insatiable Avarice'], library: ['Mind Stone', 'Sol Ring', 'Hullbreaker Horror'] }, {}],
    play: (s) => { s.bring(SEVEN); s.modes(0, 0, 1); s.casts('Insatiable Avarice', 0, { at: 'You', pay: 'lands' }); s.mark('cast'); s.resolve(); s.mark('drawn'); s.choose(0, 'Hullbreaker Horror'); s.all_(); },
    facts: [
      q('How many of the 6 Swamps are untapped after the casting?', 2, '601.2f', (s) => free(s, 0, 'Swamp'), 'cast'),
      q("Where is Mind Stone once Seven of Nine's trigger has resolved?", 'You hand', '700.17', (s) => s.where('Mind Stone'), 'drawn'),
      q('Where is Hullbreaker Horror at the end?', 'You hand', '608.2c', (s) => s.where('Hullbreaker Horror')),
      q('How many cards are in your hand at the end?', 4, '121.2', (s) => s.handSize(0)),
      q('Your life at the end', 37, '119.3', (s) => s.life(0)),
    ],
  },
  {
    id: 'S-ND2-20', seam: 'a trigger for each card drawn × counters as a cost while more triggers wait',
    setup: `You: commander Seven of Nine and Ominous Seas with 6 foreshadow counters on the battlefield, School Daze in hand. Opp: nothing. ${FORESTS}`,
    steps: ['You cast School Daze, choosing the mode that draws three cards', "Seven of Nine's trigger and the trigger of Ominous Seas that follows it resolve", 'You try to create a Kraken with the ability of Ominous Seas', 'School Daze resolves, then the first of the triggers waiting on the stack', "With the others still on the stack You activate the Kraken ability of Ominous Seas", 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: ['Ominous Seas'], hand: ['School Daze'] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.counters('Ominous Seas', 'foreshadow', 6); s.modes(0, 0); s.casts('School Daze', 0); s.resolve(2);
      raw(s).early = s.tries(() => s.activate('Ominous Seas')); s.resolve(); s.mark('homework'); s.resolve(); s.activate('Ominous Seas'); s.mark('paid'); s.all_();
    },
    facts: [
      q('Could You activate the Kraken ability before School Daze resolved?', false, '118.3', (s) => raw(s).early),
      q('How many abilities are on the stack right after School Daze has resolved?', 3, '603.2c', (s) => s.stack().length, 'homework'),
      q('How many foreshadow counters are on Ominous Seas right after You activated the Kraken ability?', 0, '601.2h', (s) => s.counter('Ominous Seas', 'foreshadow'), 'paid'),
      q('How many foreshadow counters are on it at the end?', 2, '603.2c', (s) => s.counter('Ominous Seas', 'foreshadow')),
      q('How many Krakens do You control at the end?', 1, '602.2b', (s) => s.count('Kraken', 0)),
      q('How many cards are in your hand at the end?', 4, '121.2', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND2-21', seam: "modes not chosen before × becomes a copy on the battlefield × counters stay",
    setup: `You: commander Seven of Nine, Silent Hallcreeper (1/1) and Archmage Emeritus (2/2) on the battlefield, Professor's Warning in hand. Opp (40 life): no creatures. ${FORESTS}`,
    steps: ["You attack Opp with Silent Hallcreeper alone; for its trigger You choose the two +1/+1 counters", "Opp's turn passes", 'On your next turn You attack Opp with Silent Hallcreeper alone again; for its trigger You choose the copy, of Archmage Emeritus', "In the second main phase You cast Professor's Warning, choosing the +1/+1 counter, on the former Silent Hallcreeper; everything resolves"],
    seats: [{ command: [SEVEN], battlefield: ['Silent Hallcreeper', 'Archmage Emeritus'], hand: [WARN] }, {}],
    play: (s) => {
      s.bring(SEVEN); const h = s.one('Silent Hallcreeper', 0);
      s.attacks(['Silent Hallcreeper'], 1); s.blocks(); s.choose(0, 'counters'); s.damage(); s.all_(); s.turnOf(1); s.turnOf(0);
      s.attacks(['Silent Hallcreeper'], 1); s.blocks(); s.choose(0, 'copy'); s.choose(0, 'Archmage Emeritus'); s.damage(); s.all_(); s.mark('copied');
      s.modes(0, 0); s.casts(WARN, 0, { at: h }); s.all_();
    },
    facts: [
      q("Opp's life at the end", 36, '510.2', (s) => s.life(1)),
      q('How many modes was You offered for the first trigger, and how many for the second?', [3, 2], '700.2b', (s) => { const l = modeAsks(s, 'copy'); return [l[0]?.offers.length, l.at(-1)?.offers.length]; }, 'copied'),
      q('Power/toughness of every creature named Archmage Emeritus You control after the second combat (sorted)', ['2/2', '4/4'], '707.2', (s) => pts(s, 'Archmage Emeritus', 0), 'copied'),
      q('How many cards are in your hand after the second combat?', 4, '700.17', (s) => s.handSize(0), 'copied'),
      q('How many cards are in your hand at the end?', 6, '707.2', (s) => s.handSize(0)),
      q('Power/toughness of every creature named Archmage Emeritus You control at the end (sorted)', ['2/2', '5/5'], '613.4c', (s) => pts(s, 'Archmage Emeritus', 0)),
    ],
  },
  {
    id: 'S-ND2-22', seam: 'phased out through a wrath × counters and chosen modes remembered',
    setup: `You: Silent Hallcreeper (1/1) and Talrand, Sky Summoner (2/2) on the battlefield, Slip Out the Back in hand. Opp (40 life): Damnation in hand, no creatures. ${FORESTS}`,
    steps: ["You attack Opp with Silent Hallcreeper alone; for its trigger You choose the two +1/+1 counters", 'In the second main phase You cast Slip Out the Back on Silent Hallcreeper; everything resolves', "In Opp's main phase Opp casts Damnation; it resolves", 'On your next turn You attack Opp with Silent Hallcreeper; for its trigger You choose to draw a card'],
    seats: [{ battlefield: ['Silent Hallcreeper', 'Talrand, Sky Summoner'], hand: ['Slip Out the Back'] }, { hand: ['Damnation'] }],
    play: (s) => {
      s.attacks(['Silent Hallcreeper'], 1); s.blocks(); s.choose(0, 'counters'); s.damage(); s.all_();
      s.casts('Slip Out the Back', 0, { at: 'Silent Hallcreeper' }); s.all_(); s.mark('slipped');
      s.turnOf(1); s.casts('Damnation', 1); s.all_(); s.mark('wrath'); s.turnOf(0); s.mark('back');
      s.attacks(['Silent Hallcreeper'], 1); s.blocks(); s.choose(0, 'raw a card'); s.damage(); s.all_();
    },
    facts: [
      q('How many Drakes do You control after Slip Out the Back has resolved?', 1, '601.2i', (s) => s.count('Drake', 0), 'slipped'),
      q('After Damnation: where is Talrand, and how many Drakes do You control?', ['You graveyard', 0], '701.8a', (s) => [s.where('Talrand, Sky Summoner'), s.count('Drake', 0)], 'wrath'),
      q("Silent Hallcreeper's power/toughness in your next main phase", '4/4', '702.26d', (s) => s.pt('Silent Hallcreeper'), 'back'),
      q("Opp's life at the end", 35, '510.2', (s) => s.life(1)),
      q('How many times in all was You offered the mode with the two +1/+1 counters?', 1, '700.2b', (s) => modeAsks(s, 'counters').length),
      q('How many cards are in your hand at the end?', 2, '504.1', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND2-23', seam: 'a cost reduced to nothing × colourless or coloured mana from a source that hurts',
    setup: "You (40 life): Geist of Saint Thalia (1/2), Talisman of Dominance and Underground River on the battlefield; hand Sol Ring, Mind Stone and Professor's Warning. Opp: Lab Ox.",
    steps: ['You cast Sol Ring; it resolves', "You cast Mind Stone, paying with colourless mana from Underground River; it resolves", "You cast Professor's Warning, choosing the +1/+1 counter, on Geist of Saint Thalia, paying with black mana from Talisman of Dominance", 'It resolves'],
    seats: [{ battlefield: ['Geist of Saint Thalia', 'Talisman of Dominance', 'Underground River'], hand: ['Sol Ring', 'Mind Stone', WARN] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.casts('Sol Ring', 0, { pay: 'lands' }); s.all_(); s.mark('ring'); s.casts('Mind Stone', 0, { pay: ['Underground River'] }); s.all_(); s.mark('stone');
      s.modes(0, 0); s.casts(WARN, 0, { at: 'Geist of Saint Thalia', pay: ['Talisman of Dominance:B'] }); s.mark('warned'); s.all_();
    },
    facts: [
      q('After Sol Ring has resolved: are Talisman of Dominance and Underground River tapped (in that order)?', [false, false], '118.7', (s) => [s.tapped('Talisman of Dominance'), s.tapped('Underground River')], 'ring'),
      q('After Mind Stone has resolved: your life, and is Talisman of Dominance tapped?', [40, false], '120.3a', (s) => [s.life(0), s.tapped('Talisman of Dominance')], 'stone'),
      q("Right after Professor's Warning is cast: your life", 39, '605.3b', (s) => s.life(0), 'warned'),
      q('How many objects are on the stack at that moment?', 1, '605.3b', (s) => s.stack().length, 'warned'),
      q("Geist of Saint Thalia's power/toughness at the end", '2/3', '613.4c', (s) => s.pt('Geist of Saint Thalia')),
    ],
  },
  {
    id: 'S-ND2-24', seam: 'damage from a mana ability while casting × state-based actions before the trigger that would save',
    setup: 'You (1 life): Professor Onyx (loyalty 5) and Underground River on the battlefield, Professor\'s Warning in hand. Opp (40 life): Lab Bear (2/2). Cara (40 life): nothing.',
    steps: ["You cast Professor's Warning, choosing the +1/+1 counter, on Opp's Lab Bear, paying with black mana from Underground River", 'Everything that can still happen happens'],
    seats: [{ battlefield: ['Professor Onyx', 'Underground River'], hand: [WARN] }, { battlefield: ['Lab Bear'] }, {}],
    play: (s) => { s.setup({ type: 'life', seat: 0, delta: -39 }); s.modes(0, 0); s.casts(WARN, 0, { at: 'Lab Bear', pay: ['Underground River:B'] }); s.all_(); },
    facts: [
      q('Has You lost the game?', true, '704.5a', (s) => s.lost(0)),
      q('The life of Opp and Cara at the end', [40, 40], '117.5', (s) => [s.life(1), s.life(2)]),
      q("Lab Bear's power/toughness at the end", '2/2', '800.4a', (s) => s.pt('Lab Bear')),
      q('How many objects are on the stack at the end?', 0, '800.4a', (s) => s.stack().length),
      q('Has Opp or Cara lost the game (in that order)?', [false, false], '104.3b', (s) => [s.lost(1), s.lost(2)]),
    ],
  },
]);
