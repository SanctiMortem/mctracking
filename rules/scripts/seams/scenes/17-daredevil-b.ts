import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
/** Untapped Mountains You controls: what a payment left over. */
const free = (s: Seam): number => s.perms('Mountain', 0).filter((i) => !(s as any).t.cards[i].tapped).length;
/** Tries to play a land and says how many of that name You controls after it. */
const tryLand = (s: Seam, name: string): number => { s.tries(() => { s.land(name, 0); return true; }); return s.count(name, 0); };
const note = (s: Seam) => s as any;
const DD = 'Daredevil, Fearless Fighter';
const EL = 'Elektra, Femme Fatale';
const ST = 'Stick, Fearless Mentor';
const BOMBS = 'Pumpkin Bombs';

export default scenes([
  {
    id: 'S-ND7-01', seam: 'an artifact that changes hands × whose source it is × noncombat damage triggers',
    setup: "You: Pumpkin Bombs with one fuse counter, Chandra's Incinerator, Daredevil, Fearless Fighter; hand Lab Bolt, Lab Rite, Mountain. Opp: Lab Ox (3/3). Cara: Lab Bear (2/2), Lab Elf (1/1); hand Lab Zap, Lab Kill. Everyone has 40 life.",
    steps: ["You activate Pumpkin Bombs targeting Cara, discarding Lab Bolt and Lab Rite; it resolves", "If Chandra's Incinerator triggers, You target Lab Bear; everything resolves", "Play goes on to Cara's next main phase (Cara draws a card for the turn)", 'Cara activates Pumpkin Bombs targeting You, discarding Lab Zap and Lab Kill; everything resolves (any opponent Daredevil may target is Opp)'],
    seats: [{ battlefield: [BOMBS, "Chandra's Incinerator", DD], hand: ['Lab Bolt', 'Lab Rite', 'Mountain'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Elf'], hand: ['Lab Zap', 'Lab Kill'] }],
    play: (s) => {
      s.counters(BOMBS, 'fuse', 1);
      s.choose(0, 'Lab Bolt', 'Lab Rite'); s.activate(BOMBS, 0, 0, { at: 'Cara' }); s.choose(0, 'Lab Bear'); s.all_(); s.mark('given');
      s.turnOf(2); s.choose(2, 'Lab Zap', 'Lab Kill'); s.activate(BOMBS, 0, 2, { at: 'You' }); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('Who controls Pumpkin Bombs after the first activation, and how many fuse counters are on it?', ['Cara', 2], '608.2c', (s) => [s.controller(BOMBS), s.counter(BOMBS, 'fuse')], 'given'),
      q("Cara's life and the number of cards in the hand of You then", [38, 4], '120.3a', (s) => [s.life(2), s.handSize(0)], 'given'),
      q('Where is Lab Bear then?', 'Cara graveyard', '603.2', (s) => s.where('Lab Bear'), 'given'),
      q('How many times was You offered Lab Ox as a target up to then?', 0, '115.1d', (s) => s.askedOf(0, { offers: ['Lab Ox'] }).length, 'given'),
      q('The life of You at the end', 37, '120.3a', (s) => s.life(0)),
      q("Opp's life at the end", 40, '603.2', (s) => s.life(1)),
      q("Who controls Pumpkin Bombs at the end, and how many cards are in Cara's hand?", ['You', 4], '608.2c', (s) => [s.controller(BOMBS), s.handSize(2)]),
    ],
  },
  {
    id: 'S-ND7-02', seam: 'copy of an activated ability × the source changes hands between the copy and the original',
    setup: "You: Pumpkin Bombs without counters, Chandra's Incinerator, 3 Mountain; hand Return the Favor, Lab Bolt, Lab Rite. Opp: Lab Bear (2/2). Cara: Lab Elf (1/1). Everyone has 40 life.",
    steps: ['You activate Pumpkin Bombs targeting Opp, discarding Lab Bolt and Lab Rite', "In response You cast Return the Favor with only its copying mode, targeting that ability, paying with Mountains", 'It resolves; You choose Cara as the new target of the copy', "The copy resolves, then the rest; whenever Chandra's Incinerator triggers, its target is a creature of the player dealt damage (the only one each has)"],
    seats: [{ battlefield: [BOMBS, "Chandra's Incinerator", ...n(3, 'Mountain')], hand: ['Return the Favor', 'Lab Bolt', 'Lab Rite'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }],
    play: (s) => {
      s.choose(0, 'Lab Bolt', 'Lab Rite'); s.activate(BOMBS, 0, 0, { at: 'Opp' });
      s.modes(0, 0); s.casts('Return the Favor', 0, { at: BOMBS, pay: 'lands' }); s.choose(0, 'Cara'); s.resolve();
      s.choose(0, 'Lab Elf'); s.choose(0, 'Lab Bear'); s.resolve(); s.mark('copy done'); s.all_();
    },
    facts: [
      q('Who controls Pumpkin Bombs once the copy has resolved?', 'Cara', '707.10b', (s) => s.controller(BOMBS), 'copy done'),
      q('Who controls Pumpkin Bombs at the end, and how many fuse counters are on it?', ['Opp', 2], '113.7a', (s) => [s.controller(BOMBS), s.counter(BOMBS, 'fuse')]),
      q("The life of Opp and of Cara at the end", [38, 39], '120.3a', (s) => [s.life(1), s.life(2)]),
      q('How many cards are in the hand of You at the end?', 6, '707.10', (s) => s.handSize(0)),
      q('Where is Lab Elf at the end?', 'Cara graveyard', '603.2', (s) => s.where('Lab Elf')),
      q('Where is Lab Bear at the end?', 'Opp battlefield', '603.2', (s) => s.where('Lab Bear')),
    ],
  },
  {
    id: 'S-ND7-03', seam: 'an ability whose source was destroyed × last known counters × doubling',
    setup: 'You: Pumpkin Bombs with two fuse counters, Furnace of Rath; hand Lab Bolt, Lab Rite. Opp: nothing. Cara: Untimely Malfunction in hand. Everyone has 40 life.',
    steps: ['You activate Pumpkin Bombs targeting Opp, discarding both cards', "Cara responds with Untimely Malfunction, choosing to destroy an artifact: Pumpkin Bombs", 'Everything resolves'],
    seats: [{ battlefield: [BOMBS, 'Furnace of Rath'], hand: ['Lab Bolt', 'Lab Rite'] }, {}, { hand: ['Untimely Malfunction'] }],
    play: (s) => {
      s.counters(BOMBS, 'fuse', 2);
      s.choose(0, 'Lab Bolt', 'Lab Rite'); s.activate(BOMBS, 0, 0, { at: 'Opp' });
      s.modes(2, 0); s.casts('Untimely Malfunction', 2, { at: BOMBS }); s.resolve(); s.mark('destroyed'); s.all_();
    },
    facts: [
      q('Where is Pumpkin Bombs once Untimely Malfunction has resolved, and how many abilities are still on the stack?', ['You graveyard', 1], '113.7a', (s) => [s.where(BOMBS), s.stack().length], 'destroyed'),
      q("Opp's life at the end", 36, '608.2h', (s) => s.life(1)),
      q('How many cards are in the hand of You at the end?', 3, '113.7a', (s) => s.handSize(0)),
      q('Where is Pumpkin Bombs at the end?', 'You graveyard', '400.7', (s) => s.where(BOMBS)),
      q('The life of You and of Cara at the end', [40, 40], '120.3a', (s) => [s.life(0), s.life(2)]),
    ],
  },
  {
    id: 'S-ND7-04', seam: 'one spell dealing damage to two players × doubling × a trigger that repeats the amount',
    setup: 'You: Daredevil, Fearless Fighter, Furnace of Rath, Ruby Medallion, 3 Mountain; hand Orcish Cannonade. Opp, Cara: nothing. Everyone has 40 life.',
    steps: ['You cast Orcish Cannonade targeting Cara, paying with Mountains', "It resolves; Daredevil's trigger targets Opp", 'Everything resolves'],
    seats: [{ battlefield: [DD, 'Furnace of Rath', 'Ruby Medallion', ...n(3, 'Mountain')], hand: ['Orcish Cannonade'] }, {}, {}],
    play: (s) => { s.casts('Orcish Cannonade', 0, { at: 'Cara', pay: 'lands' }); s.mark('cast'); s.choose(0, 'Opp'); s.resolve(); s.mark('resolved'); s.all_(); },
    facts: [
      q('How many of the 3 Mountains are untapped after casting?', 1, '601.2f', (s) => free(s), 'cast'),
      q("Cara's life at the end", 36, '701.10g', (s) => s.life(2)),
      q('The life of You at the end', 34, '701.10g', (s) => s.life(0)),
      q("Opp's life at the end", 28, '701.10g', (s) => s.life(1)),
      q("How many cards are in the hand of You while Daredevil's trigger is still on the stack?", 1, '608.2c', (s) => s.handSize(0), 'resolved'),
    ],
  },
  {
    id: 'S-ND7-05', seam: 'a spell whose only target sacrificed itself × a land put onto the battlefield',
    setup: 'You: Zo-Zu the Punisher, 3 Mountain; hand Orcish Cannonade. Opp: Troop of Ponies, 2 Mountain; Mountain and Forest in the library, empty hand. Everyone has 40 life.',
    steps: ['You cast Orcish Cannonade targeting Troop of Ponies, paying with Mountains', "Opp responds by activating Troop of Ponies, paying with Opp's Mountains", 'As it resolves Opp finds Mountain and Forest, puts Mountain onto the battlefield and Forest into hand', 'Everything resolves'],
    seats: [{ battlefield: ['Zo-Zu the Punisher', ...n(3, 'Mountain')], hand: ['Orcish Cannonade'] }, { battlefield: ['Troop of Ponies', 'Mountain', 'Mountain'], library: ['Mountain', 'Forest'] }],
    play: (s) => {
      s.casts('Orcish Cannonade', 0, { at: 'Troop of Ponies', pay: 'lands' });
      s.choose(1, 'Mountain', 'Forest'); s.choose(1, 'Mountain'); s.activate('Troop of Ponies', 0, 1, { pay: 'lands' }); s.all_();
    },
    facts: [
      q('The life of You at the end', 40, '608.2b', (s) => s.life(0)),
      q('How many cards are in the hand of You at the end?', 0, '608.2b', (s) => s.handSize(0)),
      q('Where is Orcish Cannonade at the end?', 'You graveyard', '608.2b', (s) => s.where('Orcish Cannonade')),
      q("Opp's life at the end", 38, '603.6a', (s) => s.life(1)),
      q("How many Mountains does Opp control and how many cards are in Opp's hand at the end?", [3, 1], '608.2c', (s) => [s.count('Mountain', 1), s.handSize(1)]),
    ],
  },
  {
    id: 'S-ND7-06', seam: 'Equipment moved onto a creature that deals damage from its own ability × deathtouch and lifelink',
    setup: 'You: Fireslinger, Basilisk Collar (attached to nothing), Daredevil, Fearless Fighter, 2 Mountain. Opp: Lab Dragon. Cara: nothing. Everyone has 40 life.',
    steps: ["You activate Basilisk Collar's equip targeting Fireslinger, paying with Mountains; it resolves", "You activate Fireslinger targeting Lab Dragon; it resolves; Daredevil's trigger targets Cara", 'Everything resolves'],
    seats: [{ battlefield: ['Fireslinger', 'Basilisk Collar', DD, 'Mountain', 'Mountain'] }, { battlefield: ['Lab Dragon'] }, {}],
    play: (s) => {
      s.activate('Basilisk Collar', 0, 0, { at: 'Fireslinger', pay: 'lands' }); s.all_(); s.mark('equipped');
      s.activate('Fireslinger', 0, 0, { at: 'Lab Dragon' }); s.choose(0, 'Cara'); s.all_();
    },
    facts: [
      q('What is Basilisk Collar attached to after the equip ability resolves, and how many Mountains of You are untapped?', ['Fireslinger', 0], '702.6a', (s) => [s.onto('Basilisk Collar'), free(s)], 'equipped'),
      q('How many times was You offered Lab Dragon for the equip ability?', 0, '702.6a', (s) => s.askedOf(0, { offers: ['Lab Dragon'] }).length, 'equipped'),
      q('Where is Lab Dragon at the end?', 'Opp graveyard', '702.2b', (s) => s.where('Lab Dragon')),
      q('The life of You at the end', 41, '702.15b', (s) => s.life(0)),
      q("Cara's life at the end", 39, '120.3a', (s) => s.life(2)),
    ],
  },
  {
    id: 'S-ND7-07', seam: 'equip whose target died × an ability whose source died × where the Equipment stays',
    setup: 'You: Daredevil, Fearless Fighter with Basilisk Collar attached, Fireslinger, 2 Mountain. Opp: Lab Kill in hand. Cara: nothing. Everyone has 40 life.',
    steps: ["You activate Basilisk Collar's equip targeting Fireslinger, paying with Mountains", 'In response You activate Fireslinger targeting Cara', 'In response Opp casts Lab Kill on Fireslinger', "Everything resolves; Daredevil's trigger targets Opp"],
    seats: [{ battlefield: [DD, 'Basilisk Collar', 'Fireslinger', 'Mountain', 'Mountain'] }, { hand: ['Lab Kill'] }, {}],
    play: (s) => {
      s.attached('Basilisk Collar', DD);
      s.activate('Basilisk Collar', 0, 0, { at: 'Fireslinger', pay: 'lands' }); s.activate('Fireslinger', 0, 0, { at: 'Cara' }); s.casts('Lab Kill', 1, { at: 'Fireslinger' });
      s.mark('three'); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('What is Basilisk Collar attached to while all three are on the stack?', DD, '702.6a', (s) => s.onto('Basilisk Collar'), 'three'),
      q('What is Basilisk Collar attached to at the end?', DD, '608.2b', (s) => s.onto('Basilisk Collar')),
      q("Cara's life at the end", 39, '113.7a', (s) => s.life(2)),
      q("Opp's life at the end", 39, '603.2', (s) => s.life(1)),
      q('The life of You at the end', 40, '702.15b', (s) => s.life(0)),
    ],
  },
  {
    id: 'S-ND7-08', seam: 'an optional action as an ability resolves × a reflexive trigger beside an ordinary one',
    setup: 'You: Daredevil, Fearless Fighter, 4 Mountain; hand Elektra, Femme Fatale. Opp: Lab Ox (3/3). Cara: nothing. Everyone has 40 life.',
    steps: ['You cast Elektra, paying with Mountains; it resolves', 'Her enters ability resolves and You have her deal the 2 damage to You', "What triggered goes on the stack, Daredevil's ability (targeting Cara) first and Elektra's (targeting Lab Ox) on top of it", 'Everything resolves'],
    seats: [{ battlefield: [DD, ...n(4, 'Mountain')], hand: [EL] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => {
      s.casts(EL, 0, { pay: 'lands' }); s.resolve(); s.mark('entered');
      s.yes(0); s.order(0, 'Daredevil', 'Elektra'); s.choose(0, 'Lab Ox'); s.choose(0, 'Cara'); s.resolve(); s.mark('damaged'); s.all_();
    },
    facts: [
      q('Had You been offered Lab Ox as a target when the enters ability was put on the stack?', false, '603.12', (s) => s.askedOf(0, { offers: ['Lab Ox'] }).length > 0, 'entered'),
      q('What is on the stack once the enters ability has resolved, bottom first (by source)?', [DD, EL], '603.3b', (s) => s.stack(), 'damaged'),
      q('Where is Lab Ox at that moment?', 'Opp battlefield', '603.12', (s) => s.where('Lab Ox'), 'damaged'),
      q('Where is Lab Ox at the end?', 'Opp graveyard', '704.5g', (s) => s.where('Lab Ox')),
      q('The life of You and of Cara at the end', [38, 38], '120.3a', (s) => [s.life(0), s.life(2)]),
    ],
  },
  {
    id: 'S-ND7-09', seam: "an optional action answered no, then yes × damage to a creature seen by an enchantment × play from exile",
    setup: 'You: Stick, Fearless Mentor, Repercussion; hand Elektra, Femme Fatale and Lab Blink; Mountain on top of the library. Opp: Lab Ox (3/3). Cara: nothing. Everyone has 40 life.',
    steps: ["You cast Elektra; she enters; asked about the 2 damage, You say no", 'You cast Lab Blink on Elektra; she returns; this time You say yes, and the 4 damage is aimed at Lab Ox', 'Everything resolves', 'You play the exiled Mountain, if allowed'],
    seats: [{ battlefield: [ST, 'Repercussion'], hand: [EL, 'Lab Blink'], library: ['Mountain'] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => {
      s.no(0); s.casts(EL, 0); s.all_(); s.mark('no');
      s.casts('Lab Blink', 0, { at: EL }); s.yes(0); s.choose(0, 'Lab Ox'); s.all_(); s.mark('yes');
      note(s).got = tryLand(s, 'Mountain');
    },
    facts: [
      q('The life of You after saying no, and how many times had You been offered Lab Ox as a target?', [40, 0], '603.12', (s) => [s.life(0), s.askedOf(0, { offers: ['Lab Ox'] }).length], 'no'),
      q('Where is the Mountain that began on top of the library, after saying no?', 'You library', '603.2', (s) => ([] as unknown[]).concat(s.where('Mountain')).includes('You exile') ? 'You exile' : 'You library', 'no'),
      q('Where is Lab Ox after saying yes?', 'Opp graveyard', '704.5g', (s) => s.where('Lab Ox'), 'yes'),
      q("Opp's life after saying yes", 36, '603.2', (s) => s.life(1), 'yes'),
      q('The life of You after saying yes', 38, '120.3a', (s) => s.life(0), 'yes'),
      q('How many Mountains does You control at the end?', 1, '305.1', (s) => note(s).got),
    ],
  },
  {
    id: 'S-ND7-10', seam: 'damage from a mana ability while casting × a target that must be of two colours',
    setup: 'You: Daredevil, Fearless Fighter, Ancient Tomb; hand Null Elemental Blast. Opp: Pond Prophet, Lab Bear. Cara: Bloodbraid Elf. Everyone has 40 life.',
    steps: ['You cast Null Elemental Blast, choosing to destroy a permanent, targeting Pond Prophet, paying with Ancient Tomb', "Daredevil's trigger targets Cara", 'Everything resolves'],
    seats: [{ battlefield: [DD, 'Ancient Tomb'], hand: ['Null Elemental Blast'] }, { battlefield: ['Pond Prophet', 'Lab Bear'] }, { battlefield: ['Bloodbraid Elf'] }],
    play: (s) => { s.choose(0, 'Cara'); s.modes(0, 1); s.casts('Null Elemental Blast', 0, { at: 'Pond Prophet', pay: ['Ancient Tomb'] }); s.mark('cast'); s.all_(); },
    facts: [
      q('What is on the stack right after the casting, bottom first (by source)?', ['Null Elemental Blast', DD], '603.3b', (s) => s.stack(), 'cast'),
      q('Was You offered both Pond Prophet and Bloodbraid Elf as targets?', true, '202.2d', (s) => s.askedOf(0, { offers: ['Pond Prophet', 'Bloodbraid Elf'] }).length > 0),
      q('How many times was You offered Daredevil or Lab Bear as a target?', 0, '105.2b', (s) => s.askedOf(0, { offers: [DD] }).length + s.askedOf(0, { offers: ['Lab Bear'] }).length),
      q('Where is Pond Prophet at the end?', 'Opp graveyard', '701.8a', (s) => s.where('Pond Prophet')),
      q('The life of You and of Cara at the end', [38, 38], '120.3a', (s) => [s.life(0), s.life(2)]),
    ],
  },
  {
    id: 'S-ND7-11', seam: 'copy of a modal spell × the mode stays, the target may change',
    setup: "You: Witch's Clinic, 3 Mountain; hand Null Elemental Blast, Return the Favor. Opp: Bloodbraid Elf. Cara: Pond Prophet, Lab Bear.",
    steps: ["You cast Null Elemental Blast, choosing to destroy a permanent, targeting Bloodbraid Elf, paying with Witch's Clinic", 'In response You cast Return the Favor with only its copying mode, targeting Null Elemental Blast, paying with Mountains', 'It resolves; You choose Pond Prophet as the new target of the copy', 'Everything resolves'],
    seats: [{ battlefield: ["Witch's Clinic", ...n(3, 'Mountain')], hand: ['Null Elemental Blast', 'Return the Favor'] }, { battlefield: ['Bloodbraid Elf'] }, { battlefield: ['Pond Prophet', 'Lab Bear'] }],
    play: (s) => {
      s.modes(0, 1); s.casts('Null Elemental Blast', 0, { at: 'Bloodbraid Elf', pay: ["Witch's Clinic"] });
      s.modes(0, 0); s.casts('Return the Favor', 0, { at: 'Null Elemental Blast', pay: 'lands' }); s.choose(0, 'Pond Prophet'); s.resolve(); s.mark('copied'); s.all_();
    },
    facts: [
      q('What is on the stack once Return the Favor has resolved, bottom first?', ['Null Elemental Blast', 'Null Elemental Blast'], '707.10', (s) => s.stack(), 'copied'),
      q('How many Mountains of You are untapped then?', 0, '702.172a', (s) => free(s), 'copied'),
      q('Where are Bloodbraid Elf and Pond Prophet at the end?', ['Opp graveyard', 'Cara graveyard'], '707.10c', (s) => [s.where('Bloodbraid Elf'), s.where('Pond Prophet')]),
      q('How many times was You offered Lab Bear as a target?', 0, '707.10c', (s) => s.askedOf(0, { offers: ['Lab Bear'] }).length),
      q('Where is every object named Null Elemental Blast at the end?', 'You graveyard', '707.10a', (s) => s.where('Null Elemental Blast')),
    ],
  },
  {
    id: 'S-ND7-12', seam: 'a spell with two paid modes × copy and change of target of the same spell × who "you" is',
    setup: 'You: Daredevil, Fearless Fighter, Ruby Medallion, 4 Mountain; hand Return the Favor. Opp: Char in hand. Cara: nothing. Everyone has 40 life.',
    steps: ['In the main phase of You, Opp casts Char targeting You', 'You respond with Return the Favor with both modes, each targeting Char, paying with Mountains', 'It resolves; You choose Cara as the new target of the copy, and changes the target of the original Char to Opp', "Everything resolves; Daredevil's triggers target Opp"],
    seats: [{ battlefield: [DD, 'Ruby Medallion', ...n(4, 'Mountain')], hand: ['Return the Favor'] }, { hand: ['Char'] }, {}],
    play: (s) => {
      s.casts('Char', 1, { at: 'You' }); s.modes(0, 0, 1); s.casts('Return the Favor', 0, { at: ['Char', 'Char'], pay: 'lands' }); s.mark('cast');
      s.choose(0, 'Cara'); s.choose(0, 'Opp'); s.resolve(); s.mark('copied'); s.choose(0, 'Opp'); s.all_();
    },
    facts: [
      q('How many of the 4 Mountains are untapped after casting Return the Favor?', 1, '601.2f', (s) => free(s), 'cast'),
      q('What is on the stack once Return the Favor has resolved, bottom first?', ['Char', 'Char'], '707.10', (s) => s.stack(), 'copied'),
      q("Cara's life at the end", 36, '707.10c', (s) => s.life(2)),
      q('The life of You at the end', 38, '707.10', (s) => s.life(0)),
      q("Opp's life at the end", 32, '115.7a', (s) => s.life(1)),
    ],
  },
  {
    id: 'S-ND7-13', seam: "changing a target onto a permanent with ward × who has to pay × paying life",
    setup: 'You: Sire of Seven Deaths, Lab Ox. Opp: Fireslinger; Orcish Cannonade in hand. Cara: 3 Mountain; Return the Favor in hand. Everyone has 40 life.',
    steps: ['In the main phase of You, Opp casts Orcish Cannonade targeting Lab Ox', 'Cara responds with Return the Favor with only its target-changing mode, targeting Orcish Cannonade, paying with Mountains; it resolves and Cara changes the target to Sire of Seven Deaths', 'Whoever is asked to pay for ward says no; everything resolves', 'Then Opp activates Fireslinger targeting Sire of Seven Deaths; whoever is asked to pay for ward says yes; everything resolves'],
    seats: [{ battlefield: ['Sire of Seven Deaths', 'Lab Ox'] }, { battlefield: ['Fireslinger'], hand: ['Orcish Cannonade'] }, { battlefield: n(3, 'Mountain'), hand: ['Return the Favor'] }],
    play: (s) => {
      s.casts('Orcish Cannonade', 1, { at: 'Lab Ox' }); s.modes(2, 1); s.casts('Return the Favor', 2, { at: 'Orcish Cannonade', pay: 'lands' });
      s.choose(2, 'Sire of Seven Deaths'); s.resolve(); s.mark('changed'); s.no(1); s.all_(); s.mark('refused');
      s.activate('Fireslinger', 0, 1, { at: 'Sire of Seven Deaths' }); s.yes(1); s.all_();
    },
    facts: [
      q('What is on the stack once Return the Favor has resolved, bottom first (by source)?', ['Orcish Cannonade', 'Sire of Seven Deaths'], '702.21a', (s) => s.stack(), 'changed'),
      q("Opp's life and the number of cards in Opp's hand after the refusal", [40, 0], '701.6a', (s) => [s.life(1), s.handSize(1)], 'refused'),
      q('How many times was Cara asked to pay for something as an ability resolved?', 0, '702.21a', (s) => s.askedOf(2, { kind: 'pay' }).length),
      q('Where is Lab Ox after the refusal?', 'You battlefield', '115.7a', (s) => s.where('Lab Ox'), 'refused'),
      q("Opp's life at the end", 32, '119.4', (s) => s.life(1)),
      q('The life of You at the end', 40, '120.3a', (s) => s.life(0)),
    ],
  },
  {
    id: 'S-ND7-14', seam: "a land that left before its triggers resolve × each player's lands × damage to you repeated",
    setup: "You: Ankh of Mishra, Zo-Zu the Punisher, Daredevil, Fearless Fighter; Mountain in hand. Opp: Evolving Wilds in hand; Forests in the library. Cara: nothing. Everyone has 40 life.",
    steps: ["In Opp's next main phase Opp plays Evolving Wilds", 'With what triggered still on the stack, Opp activates Evolving Wilds; as it resolves Opp finds a Forest', 'Everything resolves', 'In the next main phase of You, You play Mountain', "Of Daredevil's triggers the first targets Opp and the second Cara; everything resolves"],
    seats: [{ battlefield: ['Ankh of Mishra', 'Zo-Zu the Punisher', DD], hand: ['Mountain'] }, { hand: ['Evolving Wilds'], library: ['Forest', 'Forest'] }, {}],
    play: (s) => {
      s.turnOf(1); s.land('Evolving Wilds', 1); s.choose(1, 'Forest'); s.activate('Evolving Wilds', 0, 1); s.mark('activated'); s.all_(); s.mark('Opp done');
      s.turnOf(0); s.land('Mountain', 0); s.choose(0, 'Opp'); s.choose(0, 'Cara'); s.all_();
    },
    facts: [
      q('How many abilities are on the stack right after Opp activates Evolving Wilds?', 3, '603.3b', (s) => s.stack().length, 'activated'),
      q("Opp's life when everything of Opp's turn has resolved", 32, '608.2h', (s) => s.life(1), 'Opp done'),
      q('The life of You at that moment', 40, '603.2', (s) => s.life(0), 'Opp done'),
      q('The life of You at the end', 36, '603.6a', (s) => s.life(0)),
      q("The life of Opp and of Cara at the end", [30, 38], '603.2c', (s) => [s.life(1), s.life(2)]),
    ],
  },
  {
    id: 'S-ND7-15', seam: 'a land played against a land put onto the battlefield × a linked exiled card',
    setup: 'You: Zo-Zu the Punisher, Troop of Ponies, 4 Mountain; hand Cemetery Gatekeeper; Swamp and Forest in the library. Opp: Island in the graveyard. Everyone has 40 life.',
    steps: ['You cast Cemetery Gatekeeper, paying with two Mountains; its enters ability exiles Island', 'You activate Troop of Ponies, paying with the other two Mountains; You find Swamp and Forest, puts Forest onto the battlefield and Swamp into hand', 'Everything resolves', 'You play Swamp; everything resolves'],
    seats: [{ battlefield: ['Zo-Zu the Punisher', 'Troop of Ponies', ...n(4, 'Mountain')], hand: ['Cemetery Gatekeeper'], library: ['Swamp', 'Forest'] }, { graveyard: ['Island'] }],
    play: (s) => {
      s.casts('Cemetery Gatekeeper', 0, { pay: 'lands' }); s.choose(0, 'Island'); s.all_(); s.mark('exiled');
      s.choose(0, 'Swamp', 'Forest'); s.choose(0, 'Forest'); s.activate('Troop of Ponies', 0, 0, { pay: 'lands' }); s.all_(); s.mark('ponies');
      s.land('Swamp', 0); s.all_();
    },
    facts: [
      q('Where is Island after Cemetery Gatekeeper enters?', 'Opp exile', '406.1', (s) => s.where('Island'), 'exiled'),
      q('The life of You when the ability of Troop of Ponies and what it caused have resolved', 38, '305.4', (s) => s.life(0), 'ponies'),
      q('Is the Forest tapped then, and how many cards are in the hand of You?', [true, 1], '608.2c', (s) => [s.tapped('Forest', 0), s.handSize(0)], 'ponies'),
      q('The life of You at the end', 34, '116.2a', (s) => s.life(0)),
      q("Opp's life at the end", 40, '603.2', (s) => s.life(1)),
    ],
  },
  {
    id: 'S-ND7-16', seam: 'living weapon token left behind × lifelink on damage a creature deals to its own controller',
    setup: 'You: Daredevil, Fearless Fighter, 7 Mountain; hand Batterbone; Wurmcoil Engine on top of the library. Opp, Cara: nothing. Everyone has 40 life.',
    steps: ['You cast Batterbone, paying with two Mountains; its living weapon resolves', 'You activate its equip targeting Daredevil, paying with five Mountains; it resolves', "You attack Cara with Daredevil; the attack trigger resolves; Daredevil's other trigger targets Opp and resolves", 'No blocks; combat damage'],
    seats: [{ battlefield: [DD, ...n(7, 'Mountain')], hand: ['Batterbone'], library: ['Wurmcoil Engine'] }, {}, {}],
    play: (s) => {
      s.casts('Batterbone', 0, { pay: 'lands' }); s.all_(); s.mark('germ');
      s.activate('Batterbone', 0, 0, { at: DD, pay: 'lands' }); s.all_(); s.mark('equipped');
      s.attacks([DD], 2); s.choose(0, 'Opp'); s.blocks(); s.mark('before damage'); s.damage();
    },
    facts: [
      q("The power/toughness of the Phyrexian Germ after living weapon resolves", '1/1', '702.92a', (s) => s.pt('Phyrexian Germ', 0), 'germ'),
      q('How many Phyrexian Germs does You control after the equip ability resolves?', 0, '704.5f', (s) => s.count('Phyrexian Germ', 0), 'equipped'),
      q('The life of You just before combat damage', 46, '702.15b', (s) => s.life(0), 'before damage'),
      q("Opp's life at the end", 34, '202.3', (s) => s.life(1)),
      q("Cara's life and the life of You at the end", [36, 50], '702.15b', (s) => [s.life(2), s.life(0)]),
      q('Is Daredevil tapped at the end, and where is Wurmcoil Engine?', [false, 'You exile'], '702.20b', (s) => [s.tapped(DD), s.where('Wurmcoil Engine')]),
    ],
  },
  {
    id: 'S-ND7-17', seam: 'half of each life total × lifelink over several players × a player who loses from the echo of it',
    setup: 'You: Heartless Hidetsugu with Loxodon Warhammer attached, Daredevil, Fearless Fighter; Lab Zap in hand. Opp, Cara: nothing. Everyone has 40 life.',
    steps: ['You cast Lab Zap at Opp; it resolves', 'You activate Heartless Hidetsugu; it resolves', "Daredevil's trigger targets Opp; it resolves"],
    seats: [{ battlefield: ['Heartless Hidetsugu', 'Loxodon Warhammer', DD], hand: ['Lab Zap'] }, {}, {}],
    play: (s) => {
      s.attached('Loxodon Warhammer', 'Heartless Hidetsugu'); s.casts('Lab Zap', 0, { at: 'Opp' }); s.all_();
      s.activate('Heartless Hidetsugu', 0, 0); s.choose(0, 'Opp'); s.resolve(); s.mark('halved'); s.all_();
    },
    facts: [
      q("Heartless Hidetsugu's power/toughness", '7/3', '301.5a', (s) => s.pt('Heartless Hidetsugu')),
      q("The life of Opp and of Cara once Hidetsugu's ability has resolved, before Daredevil's", [19, 20], '608.2h', (s) => [s.life(1), s.life(2)], 'halved'),
      q('The life of You at that moment', 78, '702.15b', (s) => s.life(0), 'halved'),
      q('Has Opp lost at the end, and has Cara?', [true, false], '704.5a', (s) => [s.lost(1), s.lost(2)]),
      q('The life of You at the end', 78, '702.15b', (s) => s.life(0)),
    ],
  },
  {
    id: 'S-ND7-18', seam: 'trample and deathtouch in dividing damage × doubling after the division × two lifelinks',
    setup: 'You: Sire of Seven Deaths with Basilisk Collar attached, Furnace of Rath. Cara: Lab Dragon, Lab Ox. Opp: nothing. Everyone has 40 life.',
    steps: ['You attack Cara with Sire of Seven Deaths', 'Cara blocks it with both Lab Dragon and Lab Ox', 'You assign 1 damage to each blocker and 5 to Cara; combat damage'],
    seats: [{ battlefield: ['Sire of Seven Deaths', 'Basilisk Collar', 'Furnace of Rath'] }, {}, { battlefield: ['Lab Dragon', 'Lab Ox'] }],
    play: (s) => {
      s.attached('Basilisk Collar', 'Sire of Seven Deaths');
      s.attacks(['Sire of Seven Deaths'], 2); s.blocks([['Lab Dragon', 'Sire of Seven Deaths'], ['Lab Ox', 'Sire of Seven Deaths']]); s.divide(0, 1, 1, 5); s.damage();
    },
    facts: [
      q("Cara's life at the end", 30, '702.19b', (s) => s.life(2)),
      q('The life of You at the end', 54, '702.15f', (s) => s.life(0)),
      q('Where are Lab Dragon and Lab Ox at the end?', ['Cara graveyard', 'Cara graveyard'], '702.2b', (s) => [s.where('Lab Dragon'), s.where('Lab Ox')]),
      q('Where is Sire of Seven Deaths at the end?', 'You battlefield', '702.7b', (s) => s.where('Sire of Seven Deaths')),
      q('Is Sire of Seven Deaths tapped at the end?', false, '702.20b', (s) => s.tapped('Sire of Seven Deaths')),
    ],
  },
  {
    id: 'S-ND7-19', seam: 'an amount chosen as an ability resolves × a cost read from the life total only when it is paid',
    setup: 'You: Daredevil, Fearless Fighter, Spear Spewer, 4 Mountain; hand Volcano Hellion. Opp: Lab Dragon. Two players, 40 life each.',
    steps: ["You cast Volcano Hellion, paying with Mountains; its enters ability targets Lab Dragon and You choose 36; Daredevil's trigger resolves too", "Play goes on to the next upkeep of You", 'With the echo ability on the stack, You activate Spear Spewer; it and what it triggers resolve', 'The echo ability resolves and You pay, with Mountains'],
    seats: [{ battlefield: [DD, 'Spear Spewer', ...n(4, 'Mountain')], hand: ['Volcano Hellion'] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      s.number(0, 36); s.casts('Volcano Hellion', 0, { pay: 'lands' }); s.choose(0, 'Lab Dragon'); s.choose(0, 'Opp'); s.all_(); s.mark('entered');
      s.go('upkeep'); s.go('main1'); s.go('upkeep'); s.mark('upkeep');
      s.activate('Spear Spewer', 0, 0); s.choose(0, 'Opp'); s.yes(0); s.all_();
    },
    facts: [
      q('The life of You and of Opp once everything from Volcano Hellion entering has resolved', [4, 4], '608.2d', (s) => [s.life(0), s.life(1)], 'entered'),
      q('Where is Lab Dragon then?', 'Opp graveyard', '704.5g', (s) => s.where('Lab Dragon'), 'entered'),
      q('What is on the stack in the upkeep of You before You does anything (by source)?', ['Volcano Hellion'], '702.30a', (s) => s.stack(), 'upkeep'),
      q('The life of You and of Opp at the end', [3, 2], '120.3a', (s) => [s.life(0), s.life(1)]),
      q('How many of the 4 Mountains are untapped at the end?', 1, '608.2h', (s) => free(s)),
      q('Where is Volcano Hellion at the end?', 'You battlefield', '702.30a', (s) => s.where('Volcano Hellion')),
    ],
  },
  {
    id: 'S-ND7-20', seam: 'damage to everything, again and again × triggers of a creature that dies in the same event × an end step condition',
    setup: 'You: Pyrohemia, Repercussion, Daredevil, Fearless Fighter (3/3), Zo-Zu the Punisher (2/2), 3 Mountain. Opp: Lab Bear (2/2). Cara: nothing. Everyone has 40 life.',
    steps: ["You activate Pyrohemia, paying with a Mountain; everything resolves (all of Daredevil's triggers target Cara, always)", 'You do the same a second time', 'You do the same a third time', "Play goes on to Opp's main phase"],
    seats: [{ battlefield: ['Pyrohemia', 'Repercussion', DD, 'Zo-Zu the Punisher', ...n(3, 'Mountain')] }, { battlefield: ['Lab Bear'] }, {}],
    play: (s) => {
      for (let i = 0; i < 7; i++) s.choose(0, 'Cara');
      s.activate('Pyrohemia', 0, 0, { pay: 'lands' }); s.all_(); s.activate('Pyrohemia', 0, 0, { pay: 'lands' }); s.all_(); s.mark('two');
      s.activate('Pyrohemia', 0, 0, { pay: 'lands' }); s.all_(); s.mark('three'); s.turnOf(1);
    },
    facts: [
      q('The life of You, Opp and Cara after two activations', [34, 36, 32], '603.2c', (s) => [s.life(0), s.life(1), s.life(2)], 'two'),
      q('Which of Daredevil, Zo-Zu and Lab Bear are on the battlefield after two activations (yes or no for each)?', [true, false, false], '704.5g', (s) => [s.count(DD) > 0, s.count('Zo-Zu the Punisher') > 0, s.count('Lab Bear') > 0], 'two'),
      q('The life of You after three activations', 32, '603.2', (s) => s.life(0), 'three'),
      q("Cara's life after three activations", 30, '603.10', (s) => s.life(2), 'three'),
      q('Where is Pyrohemia after three activations, still in that main phase?', 'You battlefield', '603.2b', (s) => s.where('Pyrohemia'), 'three'),
      q("Where is Pyrohemia in Opp's main phase?", 'You graveyard', '603.4', (s) => s.where('Pyrohemia')),
    ],
  },
  {
    id: 'S-ND7-21', seam: "a trigger that works once each turn, on several players' turns × how long an exiled card may be played",
    setup: "You: Stick, Fearless Mentor, Orcish Artillery, Fireslinger, Goblin Artillery; library from the top Mountain, Swamp, Lab Relic, Lab Relic. Opp, Cara: nothing. Everyone has 40 life.",
    steps: ['You activate Orcish Artillery targeting Cara; everything resolves', 'The same turn You activate Fireslinger targeting Cara; everything resolves', "In Opp's next main phase You activate Goblin Artillery targeting Cara; everything resolves", 'In the next main phase of You, You play the Mountain from exile', 'In the main phase of the turn of You after that one, You try to play the Swamp from exile'],
    seats: [{ battlefield: [ST, 'Orcish Artillery', 'Fireslinger', 'Goblin Artillery'], library: ['Mountain', 'Swamp', 'Lab Relic', 'Lab Relic'] }, {}, {}],
    play: (s) => {
      s.activate('Orcish Artillery', 0, 0, { at: 'Cara' }); s.all_(); s.activate('Fireslinger', 0, 0, { at: 'Cara' }); s.all_(); note(s).a = (s as any).t.players[0].zones.exile.length;
      s.turnOf(1); s.activate('Goblin Artillery', 0, 0, { at: 'Cara' }); s.all_(); note(s).b = (s as any).t.players[0].zones.exile.length;
      s.turnOf(0); note(s).c = tryLand(s, 'Mountain');
      s.turnOf(0); note(s).d = tryLand(s, 'Swamp');
    },
    facts: [
      q('How many cards of You are in exile after the first two activations?', 1, '603.2', (s) => note(s).a),
      q("How many after Goblin Artillery's ability on Opp's turn?", 2, '603.2', (s) => note(s).b),
      q('How many Mountains does You control after trying to play it?', 1, '611.2a', (s) => note(s).c),
      q('How many Swamps does You control after trying to play it?', 0, '611.2a', (s) => note(s).d),
      q('The life of You and of Cara at the end', [33, 35], '120.3a', (s) => [s.life(0), s.life(2)]),
    ],
  },
  {
    id: 'S-ND7-22', seam: 'cast triggers × a copy that is not cast × counters that reach their number',
    setup: 'You: Eidolon of the Great Revel, Cursed Recording with six time counters, Daredevil, Fearless Fighter, 2 Mountain; hand Flame Rift. Opp, Cara: nothing. Everyone has 40 life.',
    steps: ['You activate Cursed Recording; it resolves', "You cast Flame Rift, paying with Mountains", "Everything resolves; every trigger of Daredevil targets Cara"],
    seats: [{ battlefield: ['Eidolon of the Great Revel', 'Cursed Recording', DD, ...n(2, 'Mountain')], hand: ['Flame Rift'] }, {}, {}],
    play: (s) => {
      s.counters('Cursed Recording', 'time', 6); s.activate('Cursed Recording', 0, 0); s.all_();
      for (let i = 0; i < 4; i++) s.choose(0, 'Cara');
      s.casts('Flame Rift', 0, { pay: 'lands' }); s.all_();
    },
    facts: [
      q("Opp's life at the end", 32, '707.10', (s) => s.life(1)),
      q('The life of You at the end', 10, '707.10', (s) => s.life(0)),
      q("Cara's life at the end", 2, '603.2', (s) => s.life(2)),
      q('How many time counters are on Cursed Recording at the end?', 0, '608.2c', (s) => s.counter('Cursed Recording', 'time')),
      q('Where is every object named Flame Rift at the end?', 'You graveyard', '707.10a', (s) => s.where('Flame Rift')),
    ],
  },
  {
    id: 'S-ND7-23', seam: 'lifelink on both halves of an ability × damage passed on by an enchantment × a card that comes back later',
    setup: "You: Orcish Artillery with Resurrection Orb attached, Repercussion. Opp: Lab Bear; Lab Kill in hand. Everyone has 40 life.",
    steps: ['You activate Orcish Artillery targeting Lab Bear; everything resolves', 'Opp casts Lab Kill on Orcish Artillery; everything resolves', "Play goes on to Opp's main phase"],
    seats: [{ battlefield: ['Orcish Artillery', 'Resurrection Orb', 'Repercussion'] }, { battlefield: ['Lab Bear'], hand: ['Lab Kill'] }],
    play: (s) => {
      s.attached('Resurrection Orb', 'Orcish Artillery'); s.activate('Orcish Artillery', 0, 0, { at: 'Lab Bear' }); s.all_(); s.mark('fired');
      s.casts('Lab Kill', 1, { at: 'Orcish Artillery' }); s.all_(); s.mark('killed'); s.turnOf(1);
    },
    facts: [
      q("The life of You after the Artillery's ability and what it triggered", 42, '702.15b', (s) => s.life(0), 'fired'),
      q("Opp's life then, and where is Lab Bear?", [38, 'Opp graveyard'], '603.2', (s) => [s.life(1), s.where('Lab Bear')], 'fired'),
      q('Where is Orcish Artillery once Lab Kill and what it triggered have resolved?', 'You graveyard', '603.7b', (s) => s.where('Orcish Artillery'), 'killed'),
      q("Where is Orcish Artillery in Opp's main phase?", 'You battlefield', '603.7b', (s) => s.where('Orcish Artillery')),
      q('What is Resurrection Orb attached to at the end?', 'nothing', '400.7', (s) => s.onto('Resurrection Orb')),
    ],
  },
  {
    id: 'S-ND7-24', seam: 'copy of an ability without targets × doubling at each step of a chain of damage',
    setup: 'You: Furnace of Rath, Spear Spewer, Daredevil, Fearless Fighter, 3 Mountain; hand Return the Favor. Opp, Cara: nothing. Everyone has 40 life.',
    steps: ['You activate Spear Spewer', 'In response You cast Return the Favor with only its copying mode, targeting that ability, paying with Mountains; it resolves', "Everything resolves; Daredevil's triggers target Opp"],
    seats: [{ battlefield: ['Furnace of Rath', 'Spear Spewer', DD, ...n(3, 'Mountain')], hand: ['Return the Favor'] }, {}, {}],
    play: (s) => {
      s.activate('Spear Spewer', 0, 0); s.modes(0, 0); s.casts('Return the Favor', 0, { at: 'Spear Spewer', pay: 'lands' }); s.resolve(); s.mark('copied');
      s.choose(0, 'Opp'); s.choose(0, 'Opp'); s.resolve(); s.mark('copy done'); s.all_();
    },
    facts: [
      q('What is on the stack once Return the Favor has resolved, bottom first (by source)?', ['Spear Spewer', 'Spear Spewer'], '707.10b', (s) => s.stack(), 'copied'),
      q('What is on the stack once the copy has resolved, bottom first (by source)?', ['Spear Spewer', DD], '603.3b', (s) => s.stack(), 'copy done'),
      q("Cara's life at the end", 36, '701.10g', (s) => s.life(2)),
      q('The life of You at the end', 36, '701.10g', (s) => s.life(0)),
      q("Opp's life at the end", 28, '701.10g', (s) => s.life(1)),
    ],
  },
  {
    id: 'S-ND7-25', seam: 'mana value of a face-down spell and of a spell with X × a trigger on casting',
    setup: 'You: Eidolon of the Great Revel (2/2), Daredevil, Fearless Fighter (3/3), 6 Mountain; hand Fortune Thief, Rolling Earthquake. Opp, Cara: nothing. Everyone has 40 life.',
    steps: ['You cast Fortune Thief face down with morph, paying with three Mountains; everything resolves', 'You cast Rolling Earthquake with X = 2, paying with the other three Mountains; everything resolves', "All of Daredevil's triggers target Cara"],
    seats: [{ battlefield: ['Eidolon of the Great Revel', DD, ...n(6, 'Mountain')], hand: ['Fortune Thief', 'Rolling Earthquake'] }, {}, {}],
    play: (s) => {
      for (let i = 0; i < 3; i++) s.choose(0, 'Cara');
      s.casts('Fortune Thief', 0, { faceDown: 'morph', pay: 'lands' }); s.all_(); s.mark('face down');
      s.casts('Rolling Earthquake', 0, { x: 2, pay: 'lands' }); s.mark('quake cast'); s.all_();
    },
    facts: [
      q('The life of You once the face-down spell and what it triggered have resolved', 38, '202.3a', (s) => s.life(0), 'face down'),
      q('What is on the stack right after Rolling Earthquake is cast, bottom first (by source)?', ['Rolling Earthquake', 'Eidolon of the Great Revel'], '202.3e', (s) => s.stack(), 'quake cast'),
      q('Where are Fortune Thief, Eidolon and Daredevil at the end?', ['You graveyard', 'You graveyard', 'You battlefield'], '708.2', (s) => [s.where('Fortune Thief'), s.where('Eidolon of the Great Revel'), s.where(DD)]),
      q('The life of You at the end', 34, '120.3a', (s) => s.life(0)),
      q("The life of Opp and of Cara at the end", [38, 32], '603.2', (s) => [s.life(1), s.life(2)]),
    ],
  },
]);
