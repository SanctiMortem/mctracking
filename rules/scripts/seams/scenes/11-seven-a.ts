import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
const raw = (s: Seam) => s as any;
/** Untapped permanents with these names a seat controls. */
const free = (s: Seam, seat: number, ...names: string[]): number => names.flatMap((x) => s.perms(x, seat as never)).filter((i) => !raw(s).t.cards[i].tapped).length;
const grave = (s: Seam, seat: number): number => raw(s).t.players[seat].zones.graveyard.length;
/** Power/toughness of one certain object (two on the table can share a name). */
const ptOf = (s: Seam, iid: string): string => { const c = raw(s).chars(iid); return `${c.power}/${c.toughness}`; };
const OJER = 'Ojer Pakpatiq, Deepest Epoch', TEMPLE = 'Temple of Cyclical Time', JITTE = "Umezawa's Jitte", PRIME = 'Consider the Prime Directive', WARNING = "Professor's Warning", RISE = 'Rise of the Deathbringer';

export default scenes([
  {
    id: 'S-ND1-01', seam: 'loyalty ability that puts a card into the hand × abilities that watch drawing × magecraft',
    setup: 'You: Chasm Skulker, Ominous Seas, Professor Onyx in hand. Library of You from the top: Stock Up, Swamp, Damnation, Lab Bear, Sol Ring, Mind Stone, Sky Diamond, Thought Vessel, then Forests. Opp and Cara: nothing. Everybody has 40 life.',
    steps: ['You cast Professor Onyx (all mana comes from elsewhere); it resolves', 'You activate its +1 ability and put Stock Up into the hand', 'You cast Stock Up and put Sol Ring and Mind Stone into the hand; everything resolves', 'In the same main phase You try to activate the −3 ability of Professor Onyx'],
    seats: [{ battlefield: ['Chasm Skulker', 'Ominous Seas'], hand: ['Professor Onyx'], library: ['Stock Up', 'Swamp', 'Damnation', 'Lab Bear', 'Sol Ring', 'Mind Stone', 'Sky Diamond', 'Thought Vessel'] }, {}, {}],
    play: (s) => {
      s.casts('Professor Onyx', 0); s.all_(); s.choose(0, 'Stock Up'); s.activate('Professor Onyx', 0); s.all_(); s.mark('looked');
      s.choose(0, 'Sol Ring', 'Mind Stone'); s.casts('Stock Up', 0); s.all_(); s.mark('stocked');
      raw(s).got = s.tries(() => s.activate('Professor Onyx', 1));
    },
    facts: [
      q('How many cards was You offered in the choice that included Stock Up?', 3, '701.20e', (s) => s.askedOf(0, { offers: ['Stock Up'] })[0]?.offers.length, 'looked'),
      q('Where are Swamp and Damnation after the loyalty ability has resolved (in that order)?', ['You graveyard', 'You graveyard'], '608.2c', (s) => [s.where('Swamp'), s.where('Damnation')], 'looked'),
      q('How many +1/+1 counters are on Chasm Skulker, and how many foreshadow counters on Ominous Seas, after Stock Up has resolved?', [0, 0], '121.1', (s) => [s.counter('Chasm Skulker'), s.counter('Ominous Seas', 'foreshadow')], 'stocked'),
      q('How many cards are in the hand of You after Stock Up has resolved?', 2, '608.2c', (s) => s.handSize(0), 'stocked'),
      q('The life of You, Opp and Cara after Stock Up has resolved', [41, 38, 38], '119.3', (s) => [s.life(0), s.life(1), s.life(2)], 'stocked'),
      q('Could You activate the −3 ability in that main phase?', false, '606.3', (s) => raw(s).got),
      q('How many loyalty counters are on Professor Onyx at the end?', 6, '606.4', (s) => s.counter('Professor Onyx', 'loyalty')),
    ],
  },
  {
    id: 'S-ND1-02', seam: 'greatest power per player × base power set to 1 × a tie × a Spacecraft that is no creature',
    setup: "You: Seven of Nine, hand Professor Onyx and Perfected Theory. Opp: Lab Dragon (5/5), Lab Ox (3/3), U.S.S. Reliant, From Hell's Heart without charge counters. Cara: Shambling Ghast (1/1), Lab Elf (1/1). Dani: Lab Relic. Everybody has 40 life.",
    steps: ['You cast Professor Onyx (all mana comes from elsewhere); it resolves', 'You cast Perfected Theory on Lab Dragon, choosing base power and toughness 1/1; everything resolves', 'You activate the −3 ability of Professor Onyx', 'Where Cara has a choice, Cara picks Shambling Ghast; for its triggered ability Cara chooses the Treasure', 'Everything resolves'],
    seats: [{ battlefield: ['Seven of Nine'], hand: ['Professor Onyx', 'Perfected Theory'] }, { battlefield: ['Lab Dragon', 'Lab Ox', "U.S.S. Reliant, From Hell's Heart"] }, { battlefield: ['Shambling Ghast', 'Lab Elf'] }, { battlefield: ['Lab Relic'] }],
    play: (s) => {
      s.casts('Professor Onyx', 0); s.all_(); s.modes(0, 0); s.casts('Perfected Theory', 0, { at: 'Lab Dragon' }); s.all_(); s.mark('small');
      s.choose(2, 'Shambling Ghast'); s.modes(2, 1); s.activate('Professor Onyx', 1); s.all_();
    },
    facts: [
      q("Lab Dragon's power/toughness after Perfected Theory", '1/1', '613.4b', (s) => s.pt('Lab Dragon'), 'small'),
      q('Where are Lab Dragon and Lab Ox at the end (in that order)?', ['Opp battlefield', 'Opp graveyard'], '701.21a', (s) => [s.where('Lab Dragon'), s.where('Lab Ox')]),
      q("Where is U.S.S. Reliant, From Hell's Heart at the end?", 'Opp battlefield', '702.184b', (s) => s.where("U.S.S. Reliant, From Hell's Heart")),
      q('How many creatures was Cara offered in the choice that included Shambling Ghast?', 2, '608.2d', (s) => s.askedOf(2, { offers: ['Shambling Ghast'] })[0]?.offers.length),
      q('Where are Lab Elf and Seven of Nine at the end (in that order)?', ['Cara battlefield', 'You battlefield'], '701.21a', (s) => [s.where('Lab Elf'), s.where('Seven of Nine')]),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
      q('How many loyalty counters are on Professor Onyx at the end?', 2, '606.4', (s) => s.counter('Professor Onyx', 'loyalty')),
    ],
  },
  {
    id: 'S-ND1-03', seam: 'a process done seven times × hands that run out × losses counted per player × an ability without modes',
    setup: 'You: Elim Garak, Simple Tailor, Professor Onyx in hand. Opp: Lab Bear and Lab Ox in hand. Cara: Lab Elf in hand. Dani: no hand. Everybody has 40 life.',
    steps: ['You cast Professor Onyx (all mana comes from elsewhere); it resolves, and four more loyalty counters are put on it by hand, which makes 9', 'You activate its −8 ability', 'Opp discards Lab Bear the first time and Lab Ox the second time', 'Cara never discards', 'The ability resolves to the end'],
    seats: [{ battlefield: ['Elim Garak, Simple Tailor'], hand: ['Professor Onyx'] }, { hand: ['Lab Bear', 'Lab Ox'] }, { hand: ['Lab Elf'] }, {}],
    play: (s) => {
      s.casts('Professor Onyx', 0); s.all_(); s.counters('Professor Onyx', 'loyalty', 4);
      s.choose(1, 'Lab Bear'); s.choose(1, 'Lab Ox'); s.yes(1); s.yes(1); for (let i = 0; i < 7; i++) { s.no(2); s.none(2); }
      s.activate('Professor Onyx', 2); s.all_();
    },
    facts: [
      q("Opp's life at the end", 25, '608.2c', (s) => s.life(1)),
      q("How many cards are in Opp's hand at the end?", 0, '701.9a', (s) => s.handSize(1)),
      q('How many times was Cara asked whether to discard?', 7, '608.2d', (s) => s.askedOf(2).length),
      q("Cara's life, and the number of cards in Cara's hand, at the end", [19, 1], '119.3', (s) => [s.life(2), s.handSize(2)]),
      q("Dani's life at the end", 19, '119.3', (s) => s.life(3)),
      q('The life of You at the end', 40, '700.17', (s) => s.life(0)),
      q('How many loyalty counters are on Professor Onyx at the end?', 1, '606.4', (s) => s.counter('Professor Onyx', 'loyalty')),
    ],
  },
  {
    id: 'S-ND1-04', seam: 'counter unless its controller pays, paid while it resolves × draws from casting and from the mode',
    setup: 'You: Archmage Emeritus, Seven of Nine (not a commander), Consider the Prime Directive in hand. Opp: 3 untapped Swamp, Damnation in hand. Cara: Lab Ox. It is the turn of You; You has no other cards in hand.',
    steps: ["In Opp's next first main phase Opp casts Damnation (with mana from elsewhere: the Swamps stay untapped)", 'You cast Consider the Prime Directive (mana from elsewhere) on Damnation, choosing the mode that counters', 'The two triggered abilities resolve', 'Consider the Prime Directive resolves; Opp pays with the three Swamps', 'Everything resolves'],
    seats: [{ battlefield: ['Archmage Emeritus', 'Seven of Nine'], hand: [PRIME] }, { battlefield: n(3, 'Swamp'), hand: ['Damnation'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.turnOf(1); s.casts('Damnation', 1); s.modes(0, 0); s.casts(PRIME, 0, { at: 'Damnation' }); s.resolve(2); s.mark('drawn'); s.yes(1); s.all_(); },
    facts: [
      q('What is on the stack once the two triggered abilities have resolved, bottom first?', ['Damnation', PRIME], '603.3b', (s) => s.stack(), 'drawn'),
      q('How many cards are in the hand of You at that moment?', 2, '700.17', (s) => s.handSize(0), 'drawn'),
      q("How many of Opp's 3 Swamps are untapped at the end?", 0, '118.12a', (s) => free(s, 1, 'Swamp')),
      q('Where are Lab Ox, Archmage Emeritus and Seven of Nine at the end (in that order)?', ['Cara graveyard', 'You graveyard', 'You graveyard'], '701.8a', (s) => [s.where('Lab Ox'), s.where('Archmage Emeritus'), s.where('Seven of Nine')]),
      q('How many times was You asked to pay?', 0, '118.12a', (s) => s.askedOf(0, { kind: 'pay' }).length),
      q('How many cards are in the hand of You at the end?', 2, '608.2c', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND1-05', seam: "counter unless its controller pays, declined × whose turn a spell is cast in × mana value",
    setup: 'You: Vision, Synthezoid Avenger (3/3), Chrome Host Seedshark, Consider the Prime Directive in hand. Opp: 3 untapped Island, Stock Up in hand. Cara: Lab Elf (1/1), Professor\'s Warning in hand. It is the turn of You.',
    steps: ["In Opp's next first main phase Opp casts Stock Up (with mana from elsewhere: the Islands stay untapped)", 'You cast Consider the Prime Directive (mana from elsewhere) on Stock Up, choosing the mode that counters', "Cara casts Professor's Warning (mana from elsewhere) on Lab Elf, choosing the +1/+1 counter", 'Whenever You chooses for Vision, Synthezoid Avenger, it is the +1/+1 counter', 'Everything resolves; Opp does not pay'],
    seats: [{ battlefield: ['Vision, Synthezoid Avenger', 'Chrome Host Seedshark'], hand: [PRIME] }, { battlefield: n(3, 'Island'), hand: ['Stock Up'] }, { battlefield: ['Lab Elf'], hand: [WARNING] }],
    play: (s) => {
      s.turnOf(1); s.casts('Stock Up', 1); s.mark('Opp has cast'); s.modes(0, 0); s.modes(0, 0); s.casts(PRIME, 0, { at: 'Stock Up' });
      s.modes(0, 0); s.modes(2, 0); s.casts(WARNING, 2, { at: 'Lab Elf' }); s.no(1); s.all_();
    },
    facts: [
      q('What is on the stack right after Opp has cast Stock Up (by source)?', ['Stock Up'], '603.4', (s) => s.stack(), 'Opp has cast'),
      q('Where is Stock Up at the end?', 'Opp graveyard', '701.6a', (s) => s.where('Stock Up')),
      q("How many of Opp's 3 Islands are untapped at the end?", 3, '118.12a', (s) => free(s, 1, 'Island')),
      q('How many times was Opp asked to pay?', 1, '118.12a', (s) => s.askedOf(1, { kind: 'pay' }).length),
      q("Vision, Synthezoid Avenger's power/toughness at the end", '5/5', '603.2c', (s) => s.pt('Vision, Synthezoid Avenger')),
      q('How many Incubator tokens does You control, and how many +1/+1 counters are on the first of them?', [1, 3], '202.3', (s) => [s.count('Incubator', 0), s.counter('Incubator')]),
    ],
  },
  {
    id: 'S-ND1-06', seam: 'counter unless its controller pays × its target returned to the hand first × a mode of a spell and of a trigger',
    setup: 'You: Hullbreaker Horror, Seven of Nine, Consider the Prime Directive in hand and nothing else. Opp: 3 untapped Swamp, Damnation in hand and nothing else. It is the turn of You.',
    steps: ["In Opp's next first main phase, after Opp's normal draw, Opp casts Damnation (with mana from elsewhere: the Swamps stay untapped)", 'You cast Consider the Prime Directive (mana from elsewhere) on Damnation, choosing the mode that counters', "For Hullbreaker Horror's ability You chooses to return a spell, with Damnation as the target", 'Everything resolves; Opp would pay if asked'],
    seats: [{ battlefield: ['Hullbreaker Horror', 'Seven of Nine'], hand: [PRIME] }, { battlefield: n(3, 'Swamp'), hand: ['Damnation'] }],
    play: (s) => { s.turnOf(1); s.casts('Damnation', 1); s.modes(0, 0); s.modes(0, 0); s.casts(PRIME, 0, { at: 'Damnation' }); s.choose(0, 'Damnation'); s.mark('cast'); s.yes(1); s.all_(); },
    facts: [
      q('How many spells and abilities are on the stack in all when You has cast and every trigger has been put there?', 5, '603.3b', (s) => s.stack().length, 'cast'),
      q('Where is Damnation at the end?', 'Opp hand', '400.7', (s) => s.where('Damnation')),
      q('How many times was Opp asked to pay?', 0, '608.2b', (s) => s.askedOf(1, { kind: 'pay' }).length),
      q("How many cards are in Opp's hand at the end?", 2, '608.2c', (s) => s.handSize(1)),
      q('How many cards are in the hand of You at the end?', 2, '700.17', (s) => s.handSize(0)),
      q('Where is Consider the Prime Directive at the end?', 'You graveyard', '608.2b', (s) => s.where(PRIME)),
    ],
  },
  {
    id: 'S-ND1-07', seam: "a modal spell that is countered × an end step ability that asks about the turn × casting an opponent's sorcery",
    setup: "You: The Caretaker, Consider the Prime Directive in hand and nothing else. Library of You from the top: Sol Ring, Sky Diamond, Thought Vessel, Lab Bear, Lab Ox, then Forests. Opp: Mind Stone in hand and nothing else; library from the top: Island, Swamp, Plains, Stock Up, then Forests. Cara: Lab No in hand. It is the turn of You.",
    steps: ["Opp's next turn begins and Opp draws Island", 'In the first main phase Opp casts Mind Stone (mana from elsewhere)', 'You cast Consider the Prime Directive (mana from elsewhere) on it, choosing the mode that counters', 'Cara casts Lab No on Consider the Prime Directive; everything resolves', "In Opp's end step You targets Opp with The Caretaker's ability", 'You casts the card that may be cast; of the cards You then looks at, Sol Ring and Lab Ox go into the hand', "Play goes on to Cara's first main phase"],
    seats: [{ battlefield: ['The Caretaker'], hand: [PRIME], library: ['Sol Ring', 'Sky Diamond', 'Thought Vessel', 'Lab Bear', 'Lab Ox'] }, { hand: ['Mind Stone'], library: ['Island', 'Swamp', 'Plains', 'Stock Up'] }, { hand: ['Lab No'] }],
    play: (s) => {
      s.turnOf(1); s.casts('Mind Stone', 1); s.modes(0, 0); s.casts(PRIME, 0, { at: 'Mind Stone' }); s.casts('Lab No', 2, { at: PRIME }); s.all_(); s.mark('main');
      s.choose(0, 'Opp'); s.yes(0); s.choose(0, 'Sol Ring', 'Lab Ox'); s.turnOf(2);
    },
    facts: [
      q("Where is Mind Stone in Opp's main phase, when everything has resolved?", 'Opp battlefield', '701.6a', (s) => s.where('Mind Stone'), 'main'),
      q('How many times was Opp asked to pay?', 0, '701.6a', (s) => s.askedOf(1, { kind: 'pay' }).length),
      q('Where are Swamp and Plains at the end (in that order)?', ['Opp exile', 'Opp exile'], '700.17', (s) => [s.where('Swamp'), s.where('Plains')]),
      q('Where is Stock Up at the end?', 'Opp graveyard', '608.2n', (s) => s.where('Stock Up')),
      q('Where are Sol Ring and Lab Ox at the end (in that order)?', ['You hand', 'You hand'], '109.5', (s) => [s.where('Sol Ring'), s.where('Lab Ox')]),
      q('How many cards are in the hand of You at the end?', 2, '608.2g', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND1-08', seam: 'base power and toughness set twice × counters × a number read as the spell resolves × a reduction',
    setup: 'You: Geist of Saint Thalia (1/2), Chasm Skulker with three +1/+1 counters, 3 Island, 4 Swamp; hand two Perfected Theory and Rise of the Deathbringer. Library of You: Forests. 40 life.',
    steps: ['You cast Perfected Theory on Chasm Skulker, choosing base power and toughness 4/5; it resolves', 'You cast the other Perfected Theory on Chasm Skulker, choosing 1/1; it resolves', 'You cast Rise of the Deathbringer, choosing to draw cards; everything resolves', 'Every spell is paid for with the lands'],
    seats: [{ battlefield: ['Geist of Saint Thalia', 'Chasm Skulker', ...n(3, 'Island'), ...n(4, 'Swamp')], hand: ['Perfected Theory', 'Perfected Theory', RISE] }, {}],
    play: (s) => {
      s.counters('Chasm Skulker', '+1/+1', 3); s.modes(0, 1); s.casts('Perfected Theory', 0, { at: 'Chasm Skulker', pay: 'lands' }); s.all_(); s.mark('big');
      s.modes(0, 0); s.casts('Perfected Theory', 0, { at: 'Chasm Skulker', pay: 'lands' }); s.all_(); s.mark('small');
      s.modes(0, 0); s.casts(RISE, 0, { pay: 'lands' }); s.all_();
    },
    facts: [
      q("Chasm Skulker's power/toughness after the first Perfected Theory", '7/8', '613.4c', (s) => s.pt('Chasm Skulker'), 'big'),
      q("Chasm Skulker's power/toughness after the second Perfected Theory", '4/4', '613.7', (s) => s.pt('Chasm Skulker'), 'small'),
      q('How many of the 7 lands are untapped after the second Perfected Theory?', 5, '118.7a', (s) => free(s, 0, 'Island', 'Swamp'), 'small'),
      q('How many cards are in the hand of You at the end?', 4, '608.2h', (s) => s.handSize(0)),
      q('The life of You at the end', 36, '119.3', (s) => s.life(0)),
      q("Chasm Skulker's power/toughness at the end", '8/8', '121.2', (s) => s.pt('Chasm Skulker')),
      q('How many of the 7 lands are untapped at the end?', 1, '601.2f', (s) => free(s, 0, 'Island', 'Swamp')),
    ],
  },
  {
    id: 'S-ND1-09', seam: 'a copy that is sacrificed when targeted × a draw that resolves before that × last known counters',
    setup: 'You: Chasm Skulker, Archmage Emeritus; hand Phantasmal Image and Perfected Theory, nothing else. Library of You: Forests.',
    steps: ['You cast Phantasmal Image (all mana comes from elsewhere); it enters as a copy of Chasm Skulker', 'You cast Perfected Theory on Phantasmal Image, choosing base power and toughness 4/5', "You puts the sacrifice ability of Phantasmal Image on the stack first and Archmage Emeritus's ability above it", 'Everything resolves'],
    seats: [{ battlefield: ['Chasm Skulker', 'Archmage Emeritus'], hand: ['Phantasmal Image', 'Perfected Theory'] }, {}],
    play: (s) => {
      s.yes(0); s.choose(0, 'Chasm Skulker'); s.casts('Phantasmal Image', 0); s.all_(); s.mark('copied');
      const image = s.perms('Phantasmal Image', 0)[0]; s.order(0, 'Skulker', 'Emeritus'); s.order(0, 'Image', 'Emeritus');
      s.modes(0, 1); s.casts('Perfected Theory', 0, { at: image }); s.all_();
    },
    facts: [
      q('How many cards are in the hand of You after Phantasmal Image has entered?', 1, '601.2i', (s) => s.handSize(0), 'copied'),
      q('Where is Phantasmal Image at the end?', 'You graveyard', '701.21a', (s) => s.where('Phantasmal Image')),
      q('How many Squid tokens does You control at the end?', 1, '603.10a', (s) => s.count('Squid', 0)),
      q("Chasm Skulker's power/toughness at the end (the original)", '2/2', '121.1', (s) => s.pt('Chasm Skulker', 0)),
      q('How many cards are in the hand of You at the end?', 1, '603.3b', (s) => s.handSize(0)),
      q('Where is Perfected Theory at the end?', 'You graveyard', '608.2b', (s) => s.where('Perfected Theory')),
    ],
  },
  {
    id: 'S-ND1-10', seam: 'base power and toughness of an animated land × the order of the effects × an ability with one meaning only',
    setup: 'You: Creeping Tar Pit, Elim Garak, Simple Tailor, Perfected Theory in hand. Opp: Lab Ox. Cara: nothing. Everybody has 40 life.',
    steps: ['You activate the ability that animates Creeping Tar Pit (all mana comes from elsewhere); it resolves', 'You cast Perfected Theory on Creeping Tar Pit, choosing base power and toughness 4/5; everything resolves', 'You activate the animating ability again; it resolves', 'You attack Opp with Creeping Tar Pit alone; no blocks; damage', "Play goes on to Opp's next first main phase"],
    seats: [{ battlefield: ['Creeping Tar Pit', 'Elim Garak, Simple Tailor'], hand: ['Perfected Theory'] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => {
      s.activate('Creeping Tar Pit', 0); s.all_(); s.mark('awake'); s.modes(0, 1); s.casts('Perfected Theory', 0, { at: 'Creeping Tar Pit' }); s.all_(); s.mark('grown');
      s.activate('Creeping Tar Pit', 0); s.all_(); s.mark('again'); s.attacks(['Creeping Tar Pit'], 1); s.blocks(); s.damage(); s.turnOf(1);
    },
    facts: [
      q("Creeping Tar Pit's power/toughness after Perfected Theory", '4/5', '613.7b', (s) => s.pt('Creeping Tar Pit'), 'grown'),
      q("Creeping Tar Pit's power/toughness after the second activation", '3/2', '613.7b', (s) => s.pt('Creeping Tar Pit'), 'again'),
      q("Opp's life at the end", 35, '510.2', (s) => s.life(1)),
      q("Cara's life at the end", 38, '700.17', (s) => s.life(2)),
      q('The life of You at the end', 42, '700.17', (s) => s.life(0)),
      q("Is Creeping Tar Pit a creature in Opp's main phase?", false, '514.2', (s) => s.types('Creeping Tar Pit').includes('Creature')),
    ],
  },
  {
    id: 'S-ND1-11', seam: "modes not yet chosen this turn × none left × dilemmas counted × a new turn",
    setup: "You: The Vision (2/5), Seven of Nine; hand Sol Ring, Mind Stone, Sky Diamond, Thought Vessel, Perfected Theory. Library of You: Forests. Opp: Lab Ox. Everybody has 40 life. All mana comes from elsewhere.",
    steps: ["You cast Sol Ring and choose double strike for The Vision's ability; everything resolves", 'You cast Mind Stone and choose indestructible; everything resolves', 'You cast Sky Diamond and choose to draw a card; everything resolves', 'You cast Thought Vessel; everything resolves', 'You attack Opp with The Vision; no blocks; damage', "In Opp's next first main phase You cast Perfected Theory on Lab Ox, choosing 1/1, and choose to draw a card for The Vision's ability; everything resolves"],
    seats: [{ battlefield: ['The Vision', 'Seven of Nine'], hand: ['Sol Ring', 'Mind Stone', 'Sky Diamond', 'Thought Vessel', 'Perfected Theory'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.choose(0, 'double strike'); s.casts('Sol Ring', 0); s.all_(); s.choose(0, 'indestructible'); s.casts('Mind Stone', 0); s.all_();
      s.choose(0, 'raw a card'); s.casts('Sky Diamond', 0); s.all_(); s.casts('Thought Vessel', 0); s.mark('fourth'); s.all_(); s.mark('four resolved');
      s.attacks(['The Vision'], 1); s.blocks(); s.damage(); s.mark('hit');
      s.turnOf(1); s.choose(0, 'raw a card'); s.modes(0, 0); s.casts('Perfected Theory', 0, { at: 'Lab Ox' }); s.all_();
    },
    facts: [
      q('What is on the stack right after You has cast Thought Vessel (by source)?', ['Thought Vessel'], '603.3c', (s) => s.stack(), 'fourth'),
      q('How many cards are in the hand of You once the four artifacts have resolved?', 5, '700.17', (s) => s.handSize(0), 'four resolved'),
      q('Does The Vision have double strike and indestructible at that moment (in that order)?', [true, true], '613.1f', (s) => [s.has('The Vision', 'double strike'), s.has('The Vision', 'indestructible')], 'four resolved'),
      q("Opp's life after combat", 36, '702.4b', (s) => s.life(1), 'hit'),
      q('Is The Vision tapped after combat?', false, '702.20b', (s) => s.tapped('The Vision'), 'hit'),
      q('How many cards are in the hand of You at the end?', 7, '700.17', (s) => s.handSize(0)),
      q('Does The Vision have double strike at the end?', false, '514.2', (s) => s.has('The Vision', 'double strike')),
    ],
  },
  {
    id: 'S-ND1-12', seam: 'equip × double strike × a trigger for each time damage is dealt',
    setup: "You: The Vision (2/5), Umezawa's Jitte (not attached, no counters), 3 Island, Perfected Theory in hand. Opp: Lab Ox. Everybody has 40 life.",
    steps: ["You activate the equip ability of Umezawa's Jitte on The Vision, paying with Islands; it resolves", "You cast Perfected Theory on The Vision, choosing base power and toughness 4/5, paying with the last Island; for The Vision's ability You chooses double strike; everything resolves", 'You attack Opp with The Vision; no blocks; all combat damage; triggered abilities resolve', "In the second main phase You removes one charge counter from Umezawa's Jitte, choosing the life; it resolves", "Play goes on to Opp's next first main phase"],
    seats: [{ battlefield: ['The Vision', JITTE, ...n(3, 'Island')], hand: ['Perfected Theory'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.activate(JITTE, 1, 0, { at: 'The Vision', pay: 'lands' }); s.mark('equip'); s.all_();
      s.choose(0, 'double strike'); s.modes(0, 1); s.casts('Perfected Theory', 0, { at: 'The Vision', pay: 'lands' }); s.all_(); s.mark('ready');
      s.attacks(['The Vision'], 1); s.blocks(); s.damage(); s.mark('hit');
      s.modes(0, 2); s.activate(JITTE, 0); s.all_(); s.mark('life'); s.turnOf(1);
    },
    facts: [
      q('What is on the stack right after the equip ability is activated (by source)?', [JITTE], '702.6a', (s) => s.stack(), 'equip'),
      q("What is Umezawa's Jitte attached to, and what is The Vision's power/toughness, before combat?", ['The Vision', '4/5'], '613.4b', (s) => [s.onto(JITTE), s.pt('The Vision')], 'ready'),
      q('How many of the 3 Islands are untapped before combat?', 0, '602.1a', (s) => free(s, 0, 'Island'), 'ready'),
      q("Opp's life after combat", 32, '510.4', (s) => s.life(1), 'hit'),
      q("How many charge counters are on Umezawa's Jitte after combat?", 4, '603.2c', (s) => s.counter(JITTE, 'charge'), 'hit'),
      q('The life of You, and the charge counters left, after the ability has resolved', [42, 3], '119.3', (s) => [s.life(0), s.counter(JITTE, 'charge')], 'life'),
      q("The Vision's power/toughness in Opp's main phase", '2/5', '514.2', (s) => s.pt('The Vision')),
    ],
  },
  {
    id: 'S-ND1-13', seam: "'equipped creature' read as the ability resolves × equip on the stack × a mode chosen as a cost is paid",
    setup: "You: Geist of Saint Thalia (1/2) with Umezawa's Jitte attached, which has two charge counters; Elim Garak, Simple Tailor (3/3); 3 Swamp. Opp and Cara: nothing. Everybody has 40 life.",
    steps: ["You activate the equip ability of Umezawa's Jitte on Elim Garak, paying with Swamps", "In response You removes a charge counter, choosing +2/+2 for the equipped creature", 'Everything resolves', 'You removes the other charge counter, choosing +2/+2 again; everything resolves'],
    seats: [{ battlefield: ['Geist of Saint Thalia', 'Elim Garak, Simple Tailor', JITTE, ...n(3, 'Swamp')] }, {}, {}],
    play: (s) => {
      s.attached(JITTE, 'Geist of Saint Thalia'); s.counters(JITTE, 'charge', 2);
      s.activate(JITTE, 1, 0, { at: 'Elim Garak, Simple Tailor', pay: 'lands' }); s.modes(0, 0); s.activate(JITTE, 0); s.all_(); s.mark('moved');
      s.modes(0, 0); s.activate(JITTE, 0); s.all_();
    },
    facts: [
      q("Geist of Saint Thalia's power/toughness once the first three abilities have resolved", '3/4', '608.2h', (s) => s.pt('Geist of Saint Thalia'), 'moved'),
      q("What is Umezawa's Jitte attached to at that moment?", 'Elim Garak, Simple Tailor', '702.6a', (s) => s.onto(JITTE), 'moved'),
      q('How many of the 3 Swamps are untapped at that moment?', 1, '602.1a', (s) => free(s, 0, 'Swamp'), 'moved'),
      q("Elim Garak's power/toughness at the end", '5/5', '608.2h', (s) => s.pt('Elim Garak, Simple Tailor')),
      q("Geist of Saint Thalia's power/toughness at the end", '3/4', '613.4c', (s) => s.pt('Geist of Saint Thalia')),
      q('The life of You, Opp and Cara at the end', [44, 36, 36], '700.17', (s) => [s.life(0), s.life(1), s.life(2)]),
    ],
  },
  {
    id: 'S-ND1-14', seam: 'an equipped creature that becomes a copy × counters and Equipment that stay × draws before and after the change',
    setup: "You: Silent Hallcreeper (1/1) with Umezawa's Jitte attached (no counters), Chasm Skulker with two +1/+1 counters, Seven of Nine, no hand. Library of You: Forests. Opp: Lab Ox, 40 life.",
    steps: ['You attack Opp with Silent Hallcreeper; no blocks; damage', "For Silent Hallcreeper's ability You chooses to have it become a copy, with Chasm Skulker as the target; everything resolves", "In the second main phase You removes a charge counter from Umezawa's Jitte, choosing +2/+2 for the equipped creature; everything resolves"],
    seats: [{ battlefield: ['Silent Hallcreeper', 'Chasm Skulker', 'Seven of Nine', JITTE] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.attached(JITTE, 'Silent Hallcreeper'); s.counters('Chasm Skulker', '+1/+1', 2); raw(s).old = s.perms('Chasm Skulker', 0)[0]; raw(s).hall = s.perms('Silent Hallcreeper', 0)[0];
      s.modes(0, 2); s.choose(0, 'Chasm Skulker'); s.attacks(['Silent Hallcreeper'], 1); s.blocks(); s.damage(); s.mark('copy');
      s.modes(0, 0); s.activate(JITTE, 0); s.all_();
    },
    facts: [
      q("Power/toughness of the permanent that was Silent Hallcreeper, after combat", '1/1', '707.2', (s) => ptOf(s, raw(s).hall), 'copy'),
      q("The original Chasm Skulker's power/toughness after combat", '4/4', '700.17', (s) => ptOf(s, raw(s).old), 'copy'),
      q("Is Umezawa's Jitte attached to the permanent that was Silent Hallcreeper after combat?", true, '301.5f', (s) => raw(s).t.cards[s.one(JITTE)].attachedTo === raw(s).hall, 'copy'),
      q("How many charge counters are on Umezawa's Jitte after combat?", 2, '603.2', (s) => s.counter(JITTE, 'charge'), 'copy'),
      q('Power/toughness of the permanent that was Silent Hallcreeper at the end', '4/4', '613.4c', (s) => ptOf(s, raw(s).hall)),
      q("The original Chasm Skulker's power/toughness at the end", '5/5', '121.1', (s) => ptOf(s, raw(s).old)),
      q('How many cards are in the hand of You at the end?', 2, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND1-15', seam: 'landfall twice in a turn × the second card drawn × a trigger that makes another trigger',
    setup: 'You: Elven Raft-Steerer, Graviton, Fundamental Force, Seven of Nine; Evolving Wilds in hand and nothing else. You has not drawn a card this turn. Library of You from the top: Sol Ring, Mind Stone, Island, then Forests. Opp: Lab Ox, Lab Bear. Cara: Lab Dragon. All creatures are untapped.',
    steps: ["You play Evolving Wilds; for Elven Raft-Steerer's ability You chooses to tap Lab Ox; everything resolves", 'You activate Evolving Wilds and fetches Island', "For Elven Raft-Steerer's ability You chooses to tap Lab Dragon; whenever Graviton's ability triggers You chooses to tap Lab Bear", 'Everything resolves'],
    seats: [{ battlefield: ['Elven Raft-Steerer', 'Graviton, Fundamental Force', 'Seven of Nine'], hand: ['Evolving Wilds'], library: ['Sol Ring', 'Mind Stone', 'Island'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      s.modes(0, 0); s.choose(0, 'Lab Ox'); s.land('Evolving Wilds', 0); s.mark('landed'); s.all_(); s.mark('one');
      s.choose(0, 'Island'); s.modes(0, 0); s.choose(0, 'Lab Dragon'); s.modes(0, 1); s.choose(0, 'Lab Bear'); s.activate('Evolving Wilds', 0); s.all_();
    },
    facts: [
      q('What is on the stack after Evolving Wilds was played, bottom first (by source)?', ['Elven Raft-Steerer', 'Seven of Nine'], '603.3b', (s) => s.stack(), 'landed'),
      q('Are Lab Ox and Lab Bear tapped once those have resolved (in that order)?', [true, false], '701.26a', (s) => [s.tapped('Lab Ox'), s.tapped('Lab Bear')], 'one'),
      q('Are Lab Dragon and Lab Bear tapped at the end (in that order)?', [true, true], '701.26a', (s) => [s.tapped('Lab Dragon'), s.tapped('Lab Bear')]),
      q('How many cards are in the hand of You at the end?', 3, '700.17', (s) => s.handSize(0)),
      q('Is Island tapped at the end?', true, '701.23a', (s) => s.tapped('Island', 0)),
      q('Where is Evolving Wilds at the end?', 'You graveyard', '602.1a', (s) => s.where('Evolving Wilds')),
    ],
  },
  {
    id: 'S-ND1-16', seam: 'lands that count lands × Islands that are not basic × a card put on top of the library and drawn',
    setup: "You: Island, Watery Grave, Archmage Emeritus (2/2); hand Turbulent Wetlands, Mystic Sanctuary, Professor's Warning; graveyard Damnation and Sol Ring. Library of You: Forests. Opp: 4 Forest. Cara: 3 Forest. Opp and Cara play no lands.",
    steps: ['You play Turbulent Wetlands', 'In the next turn of You, after the normal draw, You play Mystic Sanctuary in the first main phase', 'If its ability triggers, You targets Damnation and puts it on top of the library', "You cast Professor's Warning on Archmage Emeritus, choosing the +1/+1 counter, paying with a land; everything resolves"],
    seats: [{ battlefield: ['Island', 'Watery Grave', 'Archmage Emeritus'], hand: ['Turbulent Wetlands', 'Mystic Sanctuary', WARNING], graveyard: ['Damnation', 'Sol Ring'] }, { battlefield: n(4, 'Forest') }, { battlefield: n(3, 'Forest') }],
    play: (s) => {
      s.land('Turbulent Wetlands', 0); s.all_(); s.mark('first'); s.turnOf(0);
      s.choose(0, 'Damnation'); s.yes(0); s.land('Mystic Sanctuary', 0); s.all_(); s.mark('second');
      s.modes(0, 0); s.casts(WARNING, 0, { at: 'Archmage Emeritus', pay: 'lands' }); s.all_();
    },
    facts: [
      q('Is Turbulent Wetlands tapped right after it was played?', true, '614.1d', (s) => s.tapped('Turbulent Wetlands'), 'first'),
      q('Is Mystic Sanctuary tapped right after it was played?', false, '614.1d', (s) => s.tapped('Mystic Sanctuary'), 'second'),
      q("Where is Damnation before Professor's Warning is cast?", 'You library', '608.2c', (s) => s.where('Damnation'), 'second'),
      q('Was You ever offered Sol Ring?', false, '115.1d', (s) => s.askedOf(0, { offers: ['Sol Ring'] }).length > 0),
      q('Where is Damnation at the end?', 'You hand', '121.1', (s) => s.where('Damnation')),
      q('How many cards are in the hand of You at the end?', 2, '121.1', (s) => s.handSize(0)),
      q("Archmage Emeritus's power/toughness at the end", '3/3', '613.4c', (s) => s.pt('Archmage Emeritus')),
    ],
  },
  {
    id: 'S-ND1-17', seam: "a land that enters tapped × 'when it enters untapped' × landfall with one legal mode",
    setup: 'You: Elven Raft-Steerer (3/2), Elim Garak, Simple Tailor, Island, Undercity Sewers, Tainted Isle, Hidden Lair; Mystic Sanctuary in hand; Damnation in the graveyard. Opp and Cara: no creatures. Everybody has 40 life.',
    steps: ['You attack Opp with Elven Raft-Steerer; no blocks; damage', 'In the second main phase You play Mystic Sanctuary', "For Elven Raft-Steerer's ability You chooses to untap Elven Raft-Steerer", 'Everything resolves; You would put Damnation on top of the library if asked'],
    seats: [{ battlefield: ['Elven Raft-Steerer', 'Elim Garak, Simple Tailor', 'Island', 'Undercity Sewers', 'Tainted Isle', 'Hidden Lair'], hand: ['Mystic Sanctuary'], graveyard: ['Damnation'] }, {}, {}],
    play: (s) => {
      s.attacks(['Elven Raft-Steerer'], 1); s.blocks(); s.damage(); s.mark('hit');
      s.modes(0, 1); s.choose(0, 'Elven Raft-Steerer'); s.land('Mystic Sanctuary', 0); s.mark('landed'); s.choose(0, 'Damnation'); s.yes(0); s.all_();
    },
    facts: [
      q('Is Elven Raft-Steerer tapped after combat?', true, '508.1f', (s) => s.tapped('Elven Raft-Steerer'), 'hit'),
      q('What is on the stack after Mystic Sanctuary was played, bottom first (by source)?', ['Elven Raft-Steerer', 'Elim Garak, Simple Tailor'], '603.3b', (s) => s.stack(), 'landed'),
      q('Is Mystic Sanctuary tapped at the end?', true, '614.1d', (s) => s.tapped('Mystic Sanctuary')),
      q('Where is Damnation at the end?', 'You graveyard', '603.2', (s) => s.where('Damnation')),
      q('Is Elven Raft-Steerer tapped at the end?', false, '701.26b', (s) => s.tapped('Elven Raft-Steerer')),
      q('The life of You, Opp and Cara at the end', [42, 35, 38], '700.17', (s) => [s.life(0), s.life(1), s.life(2)]),
    ],
  },
  {
    id: 'S-ND1-18', seam: "mana abilities with a condition × a land that counts all opponents' lands × a number in an opponent's graveyard",
    setup: 'You: Tainted Isle, Mystic Sanctuary (both untapped); hand Turbulent Wetlands and Drown in the Loch. Opp: 3 Forest, Elven Raft-Steerer (mana value 3), 3 Plains in the graveyard. Cara: 3 Forest. Dani: 2 Forest.',
    steps: ['You try to cast Drown in the Loch on Elven Raft-Steerer, choosing to destroy it, with mana from the lands', 'You play Turbulent Wetlands', 'You try the same again; if it works it resolves'],
    seats: [{ battlefield: ['Tainted Isle', 'Mystic Sanctuary'], hand: ['Turbulent Wetlands', 'Drown in the Loch'] }, { battlefield: [...n(3, 'Forest'), 'Elven Raft-Steerer'], graveyard: n(3, 'Plains') }, { battlefield: n(3, 'Forest') }, { battlefield: n(2, 'Forest') }],
    play: (s) => {
      const go = () => { s.modes(0, 1); return s.tries(() => s.casts('Drown in the Loch', 0, { at: 'Elven Raft-Steerer', pay: 'lands' })); };
      raw(s).a = go(); s.land('Turbulent Wetlands', 0); s.mark('played'); raw(s).b = go(); s.mark('cast'); s.all_();
    },
    facts: [
      q('Could You cast Drown in the Loch before playing Turbulent Wetlands?', false, '602.5', (s) => raw(s).a),
      q('Is Turbulent Wetlands tapped right after it was played?', false, '614.1d', (s) => s.tapped('Turbulent Wetlands'), 'played'),
      q('Could You cast Drown in the Loch after that?', true, '305.6', (s) => raw(s).b),
      q('How many of the three lands of You are untapped right after the casting?', 1, '601.2h', (s) => free(s, 0, 'Tainted Isle', 'Mystic Sanctuary', 'Turbulent Wetlands'), 'cast'),
      q('Where is Elven Raft-Steerer at the end?', 'Opp graveyard', '701.8a', (s) => s.where('Elven Raft-Steerer')),
    ],
  },
  {
    id: 'S-ND1-19', seam: 'a mana ability that asks when the land entered × basic lands × another land with a condition',
    setup: "You: Tainted Isle, Chasm Skulker (1/1); hand Hidden Lair, Island and two Professor's Warning. Library of You: Forests. Opp: nothing.",
    steps: ["You play Hidden Lair and try to cast Professor's Warning on Chasm Skulker, choosing the +1/+1 counter, with mana from the lands; if it works it resolves", 'In the next turn of You, after the normal draw, in the first main phase, You tries the same with the second one before playing a land', 'You play Island and tries it again; if it works it resolves'],
    seats: [{ battlefield: ['Tainted Isle', 'Chasm Skulker'], hand: ['Hidden Lair', 'Island', WARNING, WARNING] }, {}],
    play: (s) => {
      const go = () => { s.modes(0, 0); return s.tries(() => s.casts(WARNING, 0, { at: 'Chasm Skulker', pay: 'lands' })); };
      s.land('Hidden Lair', 0); raw(s).a = go(); s.all_(); s.mark('first'); s.turnOf(0); raw(s).b = go(); s.land('Island', 0); raw(s).c = go(); s.all_();
    },
    facts: [
      q("Could You cast Professor's Warning in the turn Hidden Lair was played?", true, '605.1a', (s) => raw(s).a),
      q('Are Hidden Lair and Tainted Isle tapped then (in that order)?', [true, false], '602.5', (s) => [s.tapped('Hidden Lair'), s.tapped('Tainted Isle')], 'first'),
      q('Could You cast the second one in the next turn before playing a land?', false, '602.5', (s) => raw(s).b),
      q('Could You cast it after playing Island?', true, '305.8', (s) => raw(s).c),
      q('Are Hidden Lair, Tainted Isle and Island tapped at the end (in that order)?', [true, false, false], '601.2h', (s) => [s.tapped('Hidden Lair'), s.tapped('Tainted Isle'), s.tapped('Island', 0)]),
      q("Chasm Skulker's power/toughness at the end", '4/4', '121.1', (s) => s.pt('Chasm Skulker')),
    ],
  },
  {
    id: 'S-ND1-20', seam: 'rebound given to a spell × the second casting from exile × magecraft × a new choice of mode and target',
    setup: "You: Ojer Pakpatiq, Deepest Epoch (4/3), Archmage Emeritus (2/2), Professor's Warning in hand and nothing else. Library of You: Forests. Opp: nothing.",
    steps: ["You cast Professor's Warning (mana from elsewhere) on Archmage Emeritus, choosing the +1/+1 counter; everything resolves", "In the next upkeep of You, You casts Professor's Warning from exile on Ojer Pakpatiq, choosing the +1/+1 counter; everything resolves", 'Play goes on, after the normal draw, to the first main phase of that turn'],
    seats: [{ battlefield: [OJER, 'Archmage Emeritus'], hand: [WARNING] }, {}],
    play: (s) => { s.modes(0, 0); s.casts(WARNING, 0, { at: 'Archmage Emeritus' }); s.all_(); s.mark('first'); s.yes(0); s.modes(0, 0); s.choose(0, OJER); s.turnOf(0); },
    facts: [
      q("Where is Professor's Warning after it has resolved the first time?", 'You exile', '702.88a', (s) => s.where(WARNING), 'first'),
      q('How many cards are in the hand of You at that moment?', 1, '603.2', (s) => s.handSize(0), 'first'),
      q("Where is Professor's Warning at the end?", 'You graveyard', '702.88a', (s) => s.where(WARNING)),
      q("Ojer Pakpatiq's power/toughness at the end", '5/4', '613.4c', (s) => s.pt(OJER)),
      q("Archmage Emeritus's power/toughness at the end", '3/3', '613.4c', (s) => s.pt('Archmage Emeritus')),
      q('How many cards are in the hand of You at the end?', 3, '702.88b', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND1-21', seam: 'a double-faced legend × a token copy with exceptions × both destroyed × counters used up for mana',
    setup: 'You: Ojer Pakpatiq, Deepest Epoch (4/3); hand Ember Island Production and Damnation. Opp: nothing.',
    steps: ['You cast Ember Island Production (all mana for spells comes from elsewhere), choosing the copy of a creature You controls, on Ojer Pakpatiq; it resolves', 'You cast Damnation; everything resolves', 'In the next first main phase of You, You tries to activate the ability that transforms Temple of Cyclical Time', 'Then You taps Temple of Cyclical Time for mana once'],
    seats: [{ battlefield: [OJER], hand: ['Ember Island Production', 'Damnation'] }, {}],
    play: (s) => {
      s.modes(0, 0); s.casts('Ember Island Production', 0, { at: OJER }); s.all_(); s.mark('copied'); s.casts('Damnation', 0); s.all_(); s.mark('wiped');
      s.turnOf(0); raw(s).got = s.tries(() => s.activate(TEMPLE, 0)); s.activate(TEMPLE, 0, 0, { mana: true });
    },
    facts: [
      q('Power/toughness of the creatures named Ojer Pakpatiq that You controls after Ember Island Production (sorted list)', ['4/3', '4/4'], '707.9', (s) => s.perms(OJER, 0).map((i) => ptOf(s, i)).sort(), 'copied'),
      q('Where are all the objects named Ojer Pakpatiq or Temple of Cyclical Time after Damnation?', 'You battlefield', '111.8', (s) => s.where(OJER), 'wiped'),
      q('Is Temple of Cyclical Time a creature, and is it tapped, after Damnation?', [false, true], '712.11a', (s) => [s.types(TEMPLE).includes('Creature'), s.tapped(TEMPLE)], 'wiped'),
      q('How many time counters are on it after Damnation?', 3, '122.6', (s) => s.counter(TEMPLE, 'time'), 'wiped'),
      q('Where is Damnation after it has resolved?', 'You graveyard', '608.2n', (s) => s.where('Damnation'), 'wiped'),
      q('Could You activate the ability that transforms it?', false, '602.5', (s) => raw(s).got),
      q('How many time counters are on Temple of Cyclical Time at the end?', 2, '605.1a', (s) => s.counter(TEMPLE, 'time')),
    ],
  },
  {
    id: 'S-ND1-22', seam: "rebound whose giver died of the same spell × a creature that comes back as a land × lands counted as another enters",
    setup: 'You: Ojer Pakpatiq, Deepest Epoch (4/3), Torrential Gearhulk (5/6, already on the battlefield), Island; hand Rise of the Deathbringer and Shipwreck Marsh, nothing else. Library of You: Forests. 40 life. Opp: Lab Ox (3/3).',
    steps: ['You cast Rise of the Deathbringer (mana from elsewhere), choosing −3/−3 for all creatures; everything resolves', 'You play Shipwreck Marsh', 'In the next upkeep of You, You casts Rise of the Deathbringer from exile if that is possible, choosing to draw cards', 'Play goes on, after the normal draw, to the first main phase of that turn'],
    seats: [{ battlefield: [OJER, 'Torrential Gearhulk', 'Island'], hand: [RISE, 'Shipwreck Marsh'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.modes(0, 1); s.casts(RISE, 0); s.all_(); s.mark('shrunk'); s.land('Shipwreck Marsh', 0); s.all_(); s.mark('marsh'); s.yes(0); s.modes(0, 0); s.turnOf(0); },
    facts: [
      q('Where is Rise of the Deathbringer after it has resolved the first time?', 'You exile', '702.88a', (s) => s.where(RISE), 'shrunk'),
      q("Torrential Gearhulk's power/toughness at that moment", '2/3', '613.4c', (s) => s.pt('Torrential Gearhulk'), 'shrunk'),
      q('Where is Lab Ox at that moment, and is Temple of Cyclical Time tapped?', ['Opp graveyard', true], '704.5f', (s) => [s.where('Lab Ox'), s.tapped(TEMPLE)], 'shrunk'),
      q('Is Shipwreck Marsh tapped right after it was played?', false, '614.1d', (s) => s.tapped('Shipwreck Marsh'), 'marsh'),
      q('How many cards are in the hand of You at the end?', 6, '603.7', (s) => s.handSize(0)),
      q('The life of You at the end', 35, '119.3', (s) => s.life(0)),
      q('Where is Rise of the Deathbringer at the end?', 'You graveyard', '702.88a', (s) => s.where(RISE)),
    ],
  },
  {
    id: 'S-ND1-23', seam: "two modes of one spell × no mode chosen × a card found and drawn by the same spell",
    setup: 'You: Elim Garak, Simple Tailor, Dreamshackle Geist, 6 Swamp; Insatiable Avarice in hand and nothing else. Library of You: Damnation and Forests. Opp: Lab Ox. Cara: nothing. Everybody has 40 life.',
    steps: ['You cast Insatiable Avarice with both of its modes, You being the target player, paying with the Swamps', 'It resolves; You finds Damnation', "At the beginning of combat You chooses no mode for Dreamshackle Geist's ability; whatever is on the stack resolves"],
    seats: [{ battlefield: ['Elim Garak, Simple Tailor', 'Dreamshackle Geist', ...n(6, 'Swamp')], hand: ['Insatiable Avarice'], library: ['Damnation'] }, { battlefield: ['Lab Ox'] }, {}],
    play: (s) => {
      s.modes(0, 0, 1); s.casts('Insatiable Avarice', 0, { at: 'You', pay: 'lands' }); s.mark('cast'); s.choose(0, 'Damnation'); s.all_(); s.mark('resolved');
      s.modes(0); s.go('beginning_of_combat'); s.all_();
    },
    facts: [
      q('What is on the stack right after the casting, bottom first (by source)?', ['Insatiable Avarice', 'Elim Garak, Simple Tailor'], '700.17', (s) => s.stack(), 'cast'),
      q('How many of the 6 Swamps are untapped after the casting?', 1, '702.172a', (s) => free(s, 0, 'Swamp'), 'cast'),
      q('Where is Damnation after Insatiable Avarice has resolved?', 'You hand', '608.2c', (s) => s.where('Damnation'), 'resolved'),
      q('How many cards are in the hand of You at that moment?', 3, '121.2', (s) => s.handSize(0), 'resolved'),
      q('The life of You, Opp and Cara at the end', [39, 38, 38], '700.17', (s) => [s.life(0), s.life(1), s.life(2)]),
      q('Is Lab Ox tapped at the end?', false, '603.3c', (s) => s.tapped('Lab Ox')),
    ],
  },
  {
    id: 'S-ND1-24', seam: 'spells cast from the graveyard while an ability resolves × a token that does it again × exile instead of the graveyard',
    setup: 'You: Archmage Emeritus; Torrential Gearhulk in hand and nothing else; graveyard Sublime Epiphany and Theorix Charm. Library of You: Forests. Opp: nothing.',
    steps: ['You cast Torrential Gearhulk (mana from elsewhere); its ability targets Sublime Epiphany', 'You casts Sublime Epiphany with two modes: the token copy, of Torrential Gearhulk, and the drawing, for You', "The token's ability targets Theorix Charm; You casts it, choosing to mill three cards and draw", 'Everything resolves'],
    seats: [{ battlefield: ['Archmage Emeritus'], hand: ['Torrential Gearhulk'], graveyard: ['Sublime Epiphany', 'Theorix Charm'] }, {}],
    play: (s) => {
      s.choose(0, 'Sublime Epiphany'); s.yes(0); s.modes(0, 3, 4); s.choose(0, 'Torrential Gearhulk'); s.choose(0, 'You');
      s.choose(0, 'Theorix Charm'); s.yes(0); s.modes(0, 2); s.casts('Torrential Gearhulk', 0); s.all_();
    },
    facts: [
      q('How many permanents named Torrential Gearhulk does You control?', 2, '707.2', (s) => s.count('Torrential Gearhulk', 0)),
      q('Where are Sublime Epiphany and Theorix Charm (in that order)?', ['You exile', 'You exile'], '608.2n', (s) => [s.where('Sublime Epiphany'), s.where('Theorix Charm')]),
      q('How many cards are in the hand of You?', 4, '603.2', (s) => s.handSize(0)),
      q('How many cards are in the graveyard of You?', 3, '701.17a', (s) => grave(s, 0)),
      q('Was You offered both Sublime Epiphany and Theorix Charm in one choice?', true, '115.1d', (s) => s.askedOf(0, { offers: ['Sublime Epiphany', 'Theorix Charm'] }).length > 0),
    ],
  },
]);
