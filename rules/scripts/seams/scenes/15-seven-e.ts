import { n, scenes, type Fact, type Seam } from '../kit';

const q = (ask: string, be: Fact['be'], rule: string, see: Fact['see'], at?: string): Fact => ({ ask, be, rule, see, ...(at ? { at } : {}) });
const raw = (s: Seam) => s as any;
/** Untapped permanents with this name a seat controls. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !raw(s).t.cards[i].tapped).length;
const grave = (s: Seam, seat: number): number => raw(s).t.players[seat].zones.graveyard.length;
/** Power/toughness, and +1/+1 counters, of each permanent with this name a seat controls, sorted. */
const pts = (s: Seam, name: string, seat: number): string[] => s.perms(name, seat as never).map((i) => { const c = raw(s).chars(i); return `${c.power}/${c.toughness}`; }).sort();
const plus = (s: Seam, name: string, seat: number): number[] => s.perms(name, seat as never).map((i) => (raw(s).t.cards[i].counters['+1/+1'] ?? 0) as number).sort((a, b) => a - b);
/** A life total other than 40 from the start, set on the table before anything is played. */
const startLife = (s: Seam, seat: number, life: number) => { const t = raw(s).t; raw(s).t = { ...t, players: t.players.map((p: { seat: number }) => (p.seat === seat ? { ...p, life } : p)) }; };
/** Questions about modes put to a seat. */
const modeAsks = (s: Seam, seat: number) => s.askedOf(seat as never, { kind: ['choose_modes', 'choose_option'] });

const TIDE = 'Consuming Tide', RISE = 'Rise of the Deathbringer', GEIST = 'Dreamshackle Geist', INV = 'Phenomenon Investigators', SCORN = "Tyrant's Scorn", REMORA = 'Mystic Remora', GHAST = 'Shambling Ghast';
const ACRO = 'Amazing Acrobatics', GRAV = 'Graviton, Fundamental Force', UHURA = 'Nyota Uhura, Communications', SEVEN = 'Seven of Nine', EPI = 'Sublime Epiphany', HULK = 'Torrential Gearhulk';
const ELIM = 'Elim Garak, Simple Tailor', SKULK = 'Chasm Skulker', TAL = 'Talrand, Sky Summoner', VISION = 'Vision, Synthezoid Avenger', OJER = 'Ojer Pakpatiq, Deepest Epoch', EMBER = 'Ember Island Production';

export default scenes([
  {
    id: 'S-ND5-01', seam: 'each player chooses × a count taken after the return × a commander on its way to hand',
    setup: 'You: commander Seven of Nine (on the battlefield), Chasm Skulker with no counters, Sol Ring, 4 Island; hand Consuming Tide and Island. Opp: Lab Ox, Lab Bear, Lab Relic, empty hand. Cara: Lab Dragon, Lab Elf; hand Lab Rite and Lab Zap. Dani: no permanents; hand 3 Forest.',
    steps: ['You cast Consuming Tide, paying with the 4 Islands', 'As it resolves You choose Chasm Skulker, Opp chooses Lab Ox, Cara chooses Lab Dragon', 'You put Seven of Nine into the command zone when You may', 'Everything resolves'],
    seats: [{ command: [SEVEN], battlefield: [SKULK, 'Sol Ring', ...n(4, 'Island')], hand: [TIDE, 'Island'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Lab Relic'] }, { battlefield: ['Lab Dragon', 'Lab Elf'], hand: ['Lab Rite', 'Lab Zap'] }, { hand: n(3, 'Forest') }],
    play: (s) => { s.bring(SEVEN); s.casts(TIDE, 0, { pay: 'lands' }); s.choose(0, SKULK); s.choose(1, 'Lab Ox'); s.choose(2, 'Lab Dragon'); s.yes(0); s.all_(); },
    facts: [
      q('How many cards are in the hand of You at the end?', 4, '608.2h', (s) => s.handSize(0)),
      q('How many +1/+1 counters are on Chasm Skulker?', 2, '121.2', (s) => s.counter(SKULK)),
      q('Where is Seven of Nine?', 'You command', '903.9b', (s) => s.where(SEVEN)),
      q('How many permanents was You offered to choose from as Consuming Tide resolved?', 3, '608.2d', (s) => s.askedOf(0, { offers: [SKULK, 'Sol Ring'] })[0]?.offers.length ?? 0),
      q('Where are Lab Bear, Lab Relic and Lab Elf?', ['Opp hand', 'Opp hand', 'Cara hand'], '608.2e', (s) => [s.where('Lab Bear'), s.where('Lab Relic'), s.where('Lab Elf')]),
      q('How many Islands do You control?', 4, '608.2c', (s) => s.count('Island', 0)),
    ],
  },
  {
    id: 'S-ND5-02', seam: 'each player chooses × a phased-out creature × tokens returned to hand',
    setup: 'You: Talrand, Sky Summoner, Archmage Emeritus; hand Consuming Tide and Slip Out the Back. Opp: Lab Ox; hand 4 Forest. Cara: Lab Elf, Lab Bear; hand 2 Forest.',
    steps: ['You cast Consuming Tide', 'With its triggers on the stack You cast Slip Out the Back on Talrand', 'Everything resolves; for Consuming Tide You choose a Drake token, Opp chooses Lab Ox, Cara chooses Lab Elf', "Play goes on to the next main phase of You"],
    seats: [{ battlefield: [TAL, 'Archmage Emeritus'], hand: [TIDE, 'Slip Out the Back'] }, { battlefield: ['Lab Ox'], hand: n(4, 'Forest') }, { battlefield: ['Lab Elf', 'Lab Bear'], hand: n(2, 'Forest') }],
    play: (s) => { s.casts(TIDE); s.casts('Slip Out the Back', 0, { at: TAL }); s.choose(0, 'Drake'); s.choose(1, 'Lab Ox'); s.choose(2, 'Lab Elf'); s.all_(); s.mark('tide'); s.turnOf(0); },
    facts: [
      q('How many Drake tokens do You control once Consuming Tide has resolved?', 1, '111.7', (s) => s.count('Drake', 0), 'tide'),
      q('How many cards are in the hand of You then?', 4, '608.2h', (s) => s.handSize(0), 'tide'),
      q('Was You offered Talrand in the same list as a Drake token?', false, '702.26b', (s) => s.askedOf(0, { kind: 'choose_objects', offers: [TAL, 'Drake'] }).length > 0, 'tide'),
      q("Where is Archmage Emeritus then?", 'You hand', '608.2c', (s) => s.where('Archmage Emeritus'), 'tide'),
      q("Talrand's power/toughness in the next main phase of You", '3/3', '702.26d', (s) => s.pt(TAL)),
    ],
  },
  {
    id: 'S-ND5-03', seam: 'draw by greatest power × a creature that grows with each draw × dilemma',
    setup: 'You (40 life): Seven of Nine (2/4), Chasm Skulker with two +1/+1 counters, 5 Swamp; hand only Rise of the Deathbringer. Opp: Lab Dragon (5/5).',
    steps: ['You cast Rise of the Deathbringer with the card-drawing mode, paying with the Swamps', 'Everything resolves'],
    seats: [{ battlefield: [SEVEN, SKULK, ...n(5, 'Swamp')], hand: [RISE] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => { s.counters(SKULK, '+1/+1', 2); s.modes(0, 0); s.casts(RISE, 0, { pay: 'lands' }); s.all_(); },
    facts: [
      q('The life of You at the end', 36, '608.2h', (s) => s.life(0)),
      q('How many cards are in the hand of You at the end?', 5, '608.2h', (s) => s.handSize(0)),
      q("Chasm Skulker's power/toughness at the end", '8/8', '121.2', (s) => s.pt(SKULK)),
      q("Opp's life at the end (starts at 40)", 40, '608.2c', (s) => s.life(1)),
      q('Where is Rise of the Deathbringer?', 'You graveyard', '608.2n', (s) => s.where(RISE)),
    ],
  },
  {
    id: 'S-ND5-04', seam: 'a mass -3/-3 × creatures that arrive afterwards × modes of a dies trigger',
    setup: 'You: Seven of Nine (2/4), Chasm Skulker with one +1/+1 counter, Shambling Ghast; hand only Rise of the Deathbringer. Opp: Lab Dragon (5/5), Lab Ox (3/3).',
    steps: ['You cast Rise of the Deathbringer with the -3/-3 mode', 'Everything resolves', "For Shambling Ghast's trigger You choose the -1/-1 mode, on Lab Dragon"],
    seats: [{ battlefield: [SEVEN, SKULK, GHAST], hand: [RISE] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }],
    play: (s) => { s.counters(SKULK, '+1/+1', 1); s.modes(0, 1); s.casts(RISE); s.modes(0, 0); s.choose(0, 'Lab Dragon'); s.all_(); },
    facts: [
      q('How many Squid tokens do You control?', 2, '603.10a', (s) => s.count('Squid', 0)),
      q("A Squid token's power/toughness, if there is one", '1/1', '611.2c', (s) => s.pt('Squid', 0)),
      q("Lab Dragon's power/toughness, if it is on the battlefield", '1/1', '611.2c', (s) => s.pt('Lab Dragon')),
      q("Seven of Nine's power/toughness, if it is on the battlefield", '-1/1', '611.2c', (s) => s.pt(SEVEN)),
      q('How many cards are in the hand of You?', 2, '700.17', (s) => s.handSize(0)),
      q('How many Treasures do You control?', 0, '700.2b', (s) => s.count('Treasure', 0)),
    ],
  },
  {
    id: 'S-ND5-05', seam: "a beginning-of-combat trigger with 'up to one' mode × dilemma triggers of two cards",
    setup: 'You: Dreamshackle Geist (3/1 flying), Seven of Nine, Elim Garak, Simple Tailor; empty hand. Opp: Lab Dragon (5/5 flying). Cara: nothing. Everyone has 40 life.',
    steps: ["At the beginning of combat You choose the tap mode of Dreamshackle Geist, on Lab Dragon; everything resolves", 'You attack Opp with Dreamshackle Geist; no blocks; damage', "On the next turn of You, at the beginning of combat, You choose no mode; everything resolves"],
    seats: [{ battlefield: [GEIST, SEVEN, ELIM] }, { battlefield: ['Lab Dragon'] }, {}],
    play: (s) => {
      s.modes(0, 0); s.choose(0, 'Lab Dragon'); s.go('beginning_of_combat'); s.all_(); s.mark('tapped');
      s.attacks([GEIST], 1); s.blocks(); s.damage(); s.mark('hit');
      s.turnOf(0); s.modes(0); s.go('beginning_of_combat'); s.all_();
    },
    facts: [
      q('Is Lab Dragon tapped before attackers are declared in the first combat?', true, '701.26a', (s) => s.tapped('Lab Dragon'), 'tapped'),
      q('How many cards are in the hand of You at that moment?', 1, '700.17', (s) => s.handSize(0), 'tapped'),
      q('The life of You, Opp and Cara after that combat', [42, 35, 38], '119.3', (s) => [s.life(0), s.life(1), s.life(2)], 'hit'),
      q('The life of You, Opp and Cara at the end', [42, 35, 38], '700.17', (s) => [s.life(0), s.life(1), s.life(2)]),
      q('How many cards are in the hand of You at the end (one was drawn in the draw step)?', 2, '603.3c', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND5-06', seam: "'doesn't untap in the next untap step' × a stun counter",
    setup: "You: Dreamshackle Geist; hand Subcommander T'Pol. Opp: Lab Dragon (untapped). Two players.",
    steps: ["In your main phase You cast Subcommander T'Pol; for its trigger You choose the tap and stun mode, on Lab Dragon", "At the beginning of combat You choose for Dreamshackle Geist the mode about not untapping, on Lab Dragon; nobody attacks", "Play goes on through Opp's next three turns; nobody attacks, and at each further beginning of combat of You, You choose no mode for Dreamshackle Geist"],
    seats: [{ battlefield: [GEIST], hand: ["Subcommander T'Pol"] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      s.modes(0, 1); s.choose(0, 'Lab Dragon'); s.casts("Subcommander T'Pol"); s.all_(); s.mark('stunned');
      s.modes(0, 1); s.choose(0, 'Lab Dragon'); s.go('beginning_of_combat'); s.all_();
      s.turnOf(1); s.mark('first'); s.modes(0); s.turnOf(1); s.mark('second'); s.modes(0); s.turnOf(1);
    },
    facts: [
      q("Is Lab Dragon tapped, and how many stun counters has it, once T'Pol's trigger has resolved?", [true, 1], '122.1d', (s) => [s.tapped('Lab Dragon'), s.counter('Lab Dragon', 'stun')], 'stunned'),
      q("The same in the main phase of Opp's first turn after that", [true, 1], '502.3', (s) => [s.tapped('Lab Dragon'), s.counter('Lab Dragon', 'stun')], 'first'),
      q("The same in the main phase of Opp's second turn", [true, 0], '122.1d', (s) => [s.tapped('Lab Dragon'), s.counter('Lab Dragon', 'stun')], 'second'),
      q("Is Lab Dragon tapped in the main phase of Opp's third turn?", false, '502.3', (s) => s.tapped('Lab Dragon')),
    ],
  },
  {
    id: 'S-ND5-07', seam: 'a choice made as it enters × a copy that makes its own × dilemma × sacrifice when targeted',
    setup: 'You: Seven of Nine, 2 Island; hand Phenomenon Investigators and Phantasmal Image. Opp: Lab Kill in hand.',
    steps: ['You cast Phenomenon Investigators and choose Doubt', 'You cast Phantasmal Image, have it enter as a copy of Phenomenon Investigators and choose Believe for it', 'Opp casts Lab Kill on Phantasmal Image; everything resolves', 'In your end step You return Phenomenon Investigators to hand with its trigger'],
    seats: [{ battlefield: [SEVEN, 'Island', 'Island'], hand: [INV, 'Phantasmal Image'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.choose(0, 'Doubt'); s.casts(INV); s.all_(); const first = s.one(INV);
      s.yes(0); s.choose(0, INV); s.choose(0, 'Believe'); s.casts('Phantasmal Image'); s.all_(); s.mark('both');
      s.casts('Lab Kill', 1, { at: s.perms(INV, 0).find((i) => i !== first) ?? 'Phantasmal Image' }); s.all_(); s.mark('killed');
      s.yes(0); s.choose(0, INV); s.go('end'); s.all_();
    },
    facts: [
      q('How many cards are in the hand of You once both creatures have entered?', 0, '614.12c', (s) => s.handSize(0), 'both'),
      q('How many Horror tokens do You control once Lab Kill and everything it caused are done?', 1, '603.10a', (s) => s.count('Horror', 0), 'killed'),
      q('Where is Phantasmal Image then?', 'You graveyard', '701.21a', (s) => s.where('Phantasmal Image'), 'killed'),
      q('Where is Phenomenon Investigators at the end?', 'You hand', '608.2d', (s) => s.where(INV)),
      q('How many cards are in the hand of You at the end?', 2, '118.12', (s) => s.handSize(0)),
      q('How many Horror tokens do You control at the end?', 1, '700.4', (s) => s.count('Horror', 0)),
    ],
  },
  {
    id: 'S-ND5-08', seam: "'if you do' × a commander that goes to the command zone instead × the answer no",
    setup: 'You: commander Seven of Nine (on the battlefield, never cast yet), 2 Island, 2 Swamp; hand only Phenomenon Investigators. Opp: nothing.',
    steps: ['You cast Phenomenon Investigators with mana from elsewhere (the lands stay untapped) and choose Doubt', "In your end step You use its trigger and choose Seven of Nine, and put it into the command zone instead", 'On your next turn, main phase, You cast Seven of Nine from the command zone, paying with lands; it resolves', 'In the end step of that turn You decline to return anything'],
    seats: [{ command: [SEVEN], battlefield: ['Island', 'Island', 'Swamp', 'Swamp'], hand: [INV] }, {}],
    play: (s) => {
      s.bring(SEVEN); s.choose(0, 'Doubt'); s.casts(INV); s.all_();
      s.yes(0); s.choose(0, SEVEN); s.yes(0); s.go('end'); s.all_(); s.mark('end one');
      s.turnOf(0); s.casts(SEVEN, 0, { from: 'command', pay: 'lands' }); s.all_(); s.mark('again');
      s.no(0); s.none(0); s.go('end'); s.all_();
    },
    facts: [
      q('Where is Seven of Nine after the first end step trigger?', 'You command', '903.9b', (s) => s.where(SEVEN), 'end one'),
      q('How many cards are in the hand of You then?', 1, '118.12', (s) => s.handSize(0), 'end one'),
      q('Was You offered an Island in the list of permanents that holds Seven of Nine?', false, '608.2d', (s) => s.askedOf(0, { offers: [SEVEN, 'Island'] }).length > 0, 'end one'),
      q('How many of the 4 lands of You are untapped once Seven of Nine has been cast?', 0, '903.8', (s) => free(s, 0, 'Island') + free(s, 0, 'Swamp'), 'again'),
      q('Where is Seven of Nine at the end?', 'You battlefield', '608.2d', (s) => s.where(SEVEN)),
      q('How many cards are in the hand of You at the end (one was drawn in the draw step)?', 2, '118.12', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND5-09', seam: 'destroy all × a dies trigger that returns a card transformed × a token copy of it × a modal dies trigger with one legal mode',
    setup: 'You: commander Seven of Nine (on the battlefield), Ojer Pakpatiq, Deepest Epoch, Shambling Ghast, Geist of Saint Thalia, 4 Swamp; hand Ember Island Production and Damnation. Opp: Lab Ox. Two players.',
    steps: ['You cast Ember Island Production (mana from elsewhere) with the first mode, on Ojer Pakpatiq; it resolves', 'You cast Damnation, paying with Swamps', 'Everything resolves; You put Seven of Nine into the command zone when You may', 'For a mode of Shambling Ghast You choose the -1/-1 one if possible, else the other'],
    seats: [{ command: [SEVEN], battlefield: [OJER, GHAST, 'Geist of Saint Thalia', ...n(4, 'Swamp')], hand: [EMBER, 'Damnation'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 0); s.casts(EMBER, 0, { at: OJER }); s.all_(); s.mark('copied');
      s.casts('Damnation', 0, { pay: 'lands' }); s.yes(0); s.choose(0, 'Treasure'); s.all_();
    },
    facts: [
      q('How many permanents named Ojer Pakpatiq, Deepest Epoch do You control before Damnation?', 2, '707.9b', (s) => s.count(OJER, 0), 'copied'),
      q('How many permanents named Temple of Cyclical Time do You control at the end?', 1, '111.8', (s) => s.count('Temple of Cyclical Time', 0)),
      q('Is Temple of Cyclical Time tapped, and how many time counters are on it?', [true, 3], '712.11a', (s) => [s.tapped('Temple of Cyclical Time'), s.counter('Temple of Cyclical Time', 'time')]),
      q('How many Treasures do You control at the end?', 1, '700.2b', (s) => s.count('Treasure', 0)),
      q('How many cards are in the hand of You at the end?', 1, '603.3c', (s) => s.handSize(0)),
      q('How many of the 4 Swamps are untapped at the end?', 1, '601.2f', (s) => free(s, 0, 'Swamp')),
      q('Where is Seven of Nine at the end?', 'You command', '903.9a', (s) => s.where(SEVEN)),
    ],
  },
  {
    id: 'S-ND5-10', seam: 'destroy by mana value × an animated land × a dilemma trigger that resolves first',
    setup: 'You: Elim Garak, Simple Tailor; hand Tyrant\'s Scorn. Opp: Creeping Tar Pit, The Vision. Cara: Chasm Skulker with three +1/+1 counters, Torrential Gearhulk. Everyone has 40 life. It is the turn of You.',
    steps: ["Opp activates Creeping Tar Pit's last ability; it resolves", "You cast Tyrant's Scorn with the destroy mode, on Creeping Tar Pit", 'Everything resolves'],
    seats: [{ battlefield: [ELIM], hand: [SCORN] }, { battlefield: ['Creeping Tar Pit', 'The Vision'] }, { battlefield: [SKULK, HULK] }],
    play: (s) => {
      s.counters(SKULK, '+1/+1', 3, 2); s.activate('Creeping Tar Pit', 0, 1); s.all_();
      s.modes(0, 0); s.casts(SCORN, 0, { at: 'Creeping Tar Pit' }); s.mark('cast'); s.resolve(); s.mark('one'); s.all_();
    },
    facts: [
      q('Was You offered Creeping Tar Pit and Chasm Skulker in one list of targets?', true, '202.3a', (s) => s.askedOf(0, { offers: ['Creeping Tar Pit', SKULK] }).length > 0),
      q('Was You offered The Vision or Torrential Gearhulk in a list with Creeping Tar Pit?', false, '601.2c', (s) => s.askedOf(0, { offers: ['Creeping Tar Pit', 'The Vision'] }).length + s.askedOf(0, { offers: ['Creeping Tar Pit', HULK] }).length > 0),
      q("What is on the stack right after Tyrant's Scorn is cast, bottom first (by source)?", [SCORN, ELIM], '603.3', (s) => s.stack(), 'cast'),
      q('The life of You, Opp and Cara after one object has resolved, and where is Creeping Tar Pit then?', [42, 38, 38, 'Opp battlefield'], '608.2c', (s) => [s.life(0), s.life(1), s.life(2), s.where('Creeping Tar Pit')], 'one'),
      q('Where is Creeping Tar Pit at the end?', 'Opp graveyard', '701.8a', (s) => s.where('Creeping Tar Pit')),
    ],
  },
  {
    id: 'S-ND5-11', seam: 'cast from the graveyard during a resolution × returning the source itself × exile instead',
    setup: "You: Seven of Nine, 6 Island; hand only Torrential Gearhulk; graveyard Tyrant's Scorn. Opp: Lab Ox.",
    steps: ['You cast Torrential Gearhulk, paying with the Islands; it resolves', "Its trigger targets Tyrant's Scorn and resolves: You cast it without paying, with the return-to-hand mode, on Torrential Gearhulk itself", 'Everything resolves'],
    seats: [{ battlefield: [SEVEN, ...n(6, 'Island')], hand: [HULK], graveyard: [SCORN] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { s.casts(HULK, 0, { pay: 'lands' }); s.choose(0, SCORN); s.yes(0); s.modes(0, 1); s.choose(0, HULK); s.resolve(2); s.mark('scorn cast'); s.all_(); },
    facts: [
      q("What is on the stack once the Gearhulk's trigger has resolved, bottom first (by source)?", [SCORN, SEVEN], '608.2g', (s) => s.stack(), 'scorn cast'),
      q('Where is Torrential Gearhulk at the end?', 'You hand', '608.2c', (s) => s.where(HULK)),
      q("Where is Tyrant's Scorn at the end?", 'You exile', '614.6', (s) => s.where(SCORN)),
      q('How many cards are in the hand of You at the end?', 2, '700.17', (s) => s.handSize(0)),
      q('Was You offered both Torrential Gearhulk and Lab Ox as targets?', true, '601.2c', (s) => s.askedOf(0, { offers: [HULK, 'Lab Ox'] }).length > 0),
      q('How many of the 6 Islands are untapped at the end?', 0, '601.2f', (s) => free(s, 0, 'Island')),
    ],
  },
  {
    id: 'S-ND5-12', seam: "'unless that player pays' × two draws on another player's turn × the second draw of the turn",
    setup: "You: Mystic Remora, Graviton, Fundamental Force; hand only Nyota Uhura, Communications. Opp: Lab Ox, 4 Forest; hand Professor's Warning and You Come to a River.",
    steps: ['In your main phase You cast Nyota Uhura and choose the number 2', "Play goes on to Opp's main phase", "Opp casts Professor's Warning (mana from elsewhere: the Forests stay untapped) with the counter mode, on Lab Ox; Opp pays for Mystic Remora with the Forests; everything resolves", "Opp casts You Come to a River (mana from elsewhere) with the return mode, on Nyota Uhura; Opp can't pay, You draws whenever You may", "For Graviton's trigger You choose the tap mode, on Lab Ox", 'Everything resolves'],
    seats: [{ battlefield: [REMORA, GRAV], hand: [UHURA] }, { battlefield: ['Lab Ox', ...n(4, 'Forest')], hand: ["Professor's Warning", 'You Come to a River'] }],
    play: (s) => {
      s.number(0, 2); s.casts(UHURA); s.all_(); s.turnOf(1);
      s.modes(1, 0); s.casts("Professor's Warning", 1, { at: 'Lab Ox' }); s.yes(1); s.all_(); s.mark('paid');
      s.modes(1, 0); s.casts('You Come to a River', 1, { at: UHURA }); s.yes(0); s.modes(0, 1); s.choose(0, 'Lab Ox'); s.resolve(2); s.mark('two draws'); s.all_();
    },
    facts: [
      q("How many cards are in the hand of You once Professor's Warning is done?", 0, '118.12a', (s) => s.handSize(0), 'paid'),
      q('How many of the 4 Forests are untapped then?', 0, '118.12a', (s) => free(s, 1, 'Forest'), 'paid'),
      q('What is on the stack once two abilities have resolved after You Come to a River was cast, bottom first (by source)?', ['You Come to a River', GRAV], '603.3', (s) => s.stack(), 'two draws'),
      q('How many cards are in the hand of You at the end?', 3, '121.2', (s) => s.handSize(0)),
      q('Where is Nyota Uhura at the end?', 'You hand', '608.2c', (s) => s.where(UHURA)),
      q("Is Lab Ox tapped at the end, and what is its power/toughness?", [true, '4/4'], '701.26a', (s) => [s.tapped('Lab Ox'), s.pt('Lab Ox')]),
    ],
  },
  {
    id: 'S-ND5-13', seam: 'cumulative upkeep paid and then not payable × noncreature spells and an artifact creature × the answer no',
    setup: 'You: Mystic Remora with two age counters, 3 Island; empty hand. Opp: 4 Forest; hand Thought Vessel and The Vision. Two players.',
    steps: ["In Opp's next main phase Opp casts Thought Vessel (mana from elsewhere: the Forests stay untapped); Opp doesn't pay for Mystic Remora, and You doesn't draw", 'Opp casts The Vision (mana from elsewhere); it resolves', "In your next upkeep You pays the cumulative upkeep with the Islands", 'In your upkeep after that You pays if You can'],
    seats: [{ battlefield: [REMORA, ...n(3, 'Island')] }, { battlefield: n(4, 'Forest'), hand: ['Thought Vessel', 'The Vision'] }],
    play: (s) => {
      s.counters(REMORA, 'age', 2); s.turnOf(1);
      s.casts('Thought Vessel', 1); s.no(1); s.no(0); s.all_(); s.casts('The Vision', 1); s.all_(); s.mark('opp');
      s.yes(0); s.turnOf(0); s.mark('kept'); s.yes(0); s.turnOf(0);
    },
    facts: [
      q('How many cards are in the hand of You after both spells?', 0, '608.2d', (s) => s.handSize(0), 'opp'),
      q('How many times was Opp asked to pay during those two spells?', 1, '603.2', (s) => s.askedOf(1, { kind: ['pay', 'may'] }).length, 'opp'),
      q('How many age counters are on Mystic Remora in your next main phase?', 3, '702.24a', (s) => s.counter(REMORA, 'age'), 'kept'),
      q('How many of the 3 Islands are untapped then?', 0, '702.24a', (s) => free(s, 0, 'Island'), 'kept'),
      q('Where is Mystic Remora in the main phase of You after that?', 'You graveyard', '702.24a', (s) => s.where(REMORA)),
      q('How many Islands are untapped then?', 3, '702.24a', (s) => free(s, 0, 'Island')),
    ],
  },
  {
    id: 'S-ND5-14', seam: 'a modal activated ability kills the equipped creature × a modal dies trigger × dilemma twice',
    setup: "You: Shambling Ghast (1/1) with Umezawa's Jitte attached (two charge counters on it), Elim Garak, Simple Tailor. Opp: Chasm Skulker (1/1, no counters). Cara: Lab Ox. Everyone has 40 life.",
    steps: ["You remove a charge counter from Umezawa's Jitte for the -1/-1 mode, on Shambling Ghast", "For Shambling Ghast's trigger You choose the -1/-1 mode, on Chasm Skulker", 'Everything resolves'],
    seats: [{ battlefield: [GHAST, "Umezawa's Jitte", ELIM] }, { battlefield: [SKULK] }, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.attached("Umezawa's Jitte", GHAST); s.counters("Umezawa's Jitte", 'charge', 2);
      s.modes(0, 1); s.activate("Umezawa's Jitte", 0, 0, { at: GHAST }); s.modes(0, 0); s.choose(0, SKULK); s.all_();
    },
    facts: [
      q('The life of You, Opp and Cara', [44, 36, 36], '700.17', (s) => [s.life(0), s.life(1), s.life(2)]),
      q('Where are Shambling Ghast and Chasm Skulker?', ['You graveyard', 'Opp graveyard'], '704.5f', (s) => [s.where(GHAST), s.where(SKULK)]),
      q('How many Squid tokens does Opp control?', 0, '603.10a', (s) => s.count('Squid', 1)),
      q("How many charge counters are on Umezawa's Jitte, and what is it attached to?", [1, 'nothing'], '704.5n', (s) => [s.counter("Umezawa's Jitte", 'charge'), s.onto("Umezawa's Jitte")]),
      q('Was You offered Elim Garak as a target together with Chasm Skulker once Shambling Ghast had died?', false, '603.3d', (s) => s.askedOf(0, { offers: [SKULK, 'Lab Ox'], not: [GHAST] }).some((a) => a.offers.includes(ELIM))),
    ],
  },
  {
    id: 'S-ND5-15', seam: 'one spell with two modes and three targets × one target phases out in response',
    setup: "You: Seven of Nine, 3 Island; hand only Amazing Acrobatics. Opp: Vision, Synthezoid Avenger, Lab Ox; hand Talrand, Sky Summoner.",
    steps: ["In Opp's next main phase Opp casts Talrand", 'You cast Amazing Acrobatics with both modes, paying with the Islands: countering Talrand, tapping Vision and Lab Ox', "For Vision's trigger Opp chooses that Vision phases out", 'Everything resolves'],
    seats: [{ battlefield: [SEVEN, ...n(3, 'Island')], hand: [ACRO] }, { battlefield: [VISION, 'Lab Ox'], hand: [TAL] }],
    play: (s) => {
      s.turnOf(1); s.casts(TAL, 1); s.mark('talrand'); s.modes(0, 0, 1); s.choose(0, VISION, 'Lab Ox'); s.modes(1, 1);
      s.casts(ACRO, 0, { at: TAL, pay: 'lands' }); s.mark('cast'); s.all_();
    },
    facts: [
      q('What is on the stack once Talrand has been cast, bottom first?', [TAL], '603.2', (s) => s.stack(), 'talrand'),
      q('What is on the stack once Amazing Acrobatics has been cast, bottom first (by source)?', [TAL, ACRO, VISION, SEVEN], '603.3b', (s) => s.stack(), 'cast'),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
      q('Where is Talrand at the end?', 'Opp graveyard', '608.2b', (s) => s.where(TAL)),
      q('Is Lab Ox tapped at the end?', true, '608.2b', (s) => s.tapped('Lab Ox')),
      q('How many times was Opp asked to choose a mode?', 1, '603.2', (s) => modeAsks(s, 1).length),
    ],
  },
  {
    id: 'S-ND5-16', seam: "'your second card each turn' × dilemma draws in between × a spell with two paid modes",
    setup: 'You (40 life): Graviton, Fundamental Force, Seven of Nine, 7 Swamp; hand only Insatiable Avarice; library from the top: 3 Swamp, Damnation, then other cards. Opp: nothing.',
    steps: ['On your next turn (one card drawn in the draw step), main phase, You cast Insatiable Avarice with both modes, You being the target player, paying with Swamps', "For Graviton's trigger You choose the flying mode, on Seven of Nine", 'You search for Damnation; everything resolves'],
    seats: [{ battlefield: [GRAV, SEVEN, ...n(7, 'Swamp')], hand: ['Insatiable Avarice'], library: [...n(3, 'Swamp'), 'Damnation'] }, {}],
    play: (s) => {
      s.turnOf(0); s.modes(0, 0, 1); s.casts('Insatiable Avarice', 0, { at: 'You', pay: 'lands' }); s.mark('cast');
      s.modes(0, 0); s.choose(0, SEVEN); s.resolve(); s.mark('one'); s.choose(0, 'Damnation'); s.all_();
    },
    facts: [
      q('How many of the 7 Swamps on the battlefield are untapped after casting?', 2, '702.172a', (s) => free(s, 0, 'Swamp'), 'cast'),
      q('What is on the stack once the first ability has resolved, bottom first (by source)?', ['Insatiable Avarice', GRAV, SEVEN], '603.3b', (s) => s.stack(), 'one'),
      q('How many times was You asked to choose a mode for a spell or ability in all?', 2, '603.2', (s) => modeAsks(s, 0).length),
      q('How many cards are in the hand of You at the end?', 6, '121.2', (s) => s.handSize(0)),
      q('Where is Damnation at the end?', 'You hand', '608.2c', (s) => s.where('Damnation')),
      q('The life of You at the end', 37, '119.3', (s) => s.life(0)),
      q('Does Seven of Nine have flying at the end?', true, '611.2c', (s) => s.has(SEVEN, 'flying')),
    ],
  },
  {
    id: 'S-ND5-17', seam: "a number chosen as it enters × a token copy with its own number × an opponent's free spell and its mana value",
    setup: 'You: hand Nyota Uhura, Communications and Ember Island Production. Opp: commander Elim Garak, Simple Tailor (on the battlefield), 1 Swamp; hand Deadly Rollick and Tyrant\'s Scorn. Everyone has 40 life; two players.',
    steps: ['In your main phase You cast Nyota Uhura and choose the number 4', 'You cast Ember Island Production with the first mode, on Nyota Uhura, and choose the number 2 for the token', "In Opp's next main phase Opp casts Deadly Rollick without paying its mana cost, on the card Nyota Uhura (not the token); everything resolves", "Opp casts Tyrant's Scorn (mana from elsewhere) with the destroy mode, on the token; everything resolves"],
    seats: [{ hand: [UHURA, EMBER] }, { command: [ELIM], battlefield: ['Swamp'], hand: ['Deadly Rollick', SCORN] }],
    play: (s) => {
      s.bring(ELIM, 1); s.number(0, 4); s.casts(UHURA); s.all_(); const card = s.one(UHURA, 0);
      s.modes(0, 0); s.casts(EMBER, 0, { at: card }); s.number(0, 2); s.all_(); s.mark('two');
      const token = s.perms(UHURA, 0).find((i) => i !== card) ?? UHURA;
      raw(s).tokenPt = `${raw(s).chars(token)?.power}/${raw(s).chars(token)?.toughness}`;
      s.turnOf(1); s.casts('Deadly Rollick', 1, { free: true, at: card }); s.all_(); s.mark('rollick');
      s.modes(1, 0); s.casts(SCORN, 1, { at: token }); s.all_();
    },
    facts: [
      q('How many permanents named Nyota Uhura, Communications do You control once Ember Island Production has resolved?', 2, '707.9b', (s) => s.count(UHURA, 0), 'two'),
      q("The token's power/toughness then", '4/4', '707.9b', (s) => raw(s).tokenPt),
      q('How many cards are in the hand of You once Deadly Rollick is done?', 1, '607.2d', (s) => s.handSize(0), 'rollick'),
      q("How many untapped Swamps does Opp control then, and is the card Nyota Uhura in the exile of You?", [1, true], '118.9c', (s) => [free(s, 1, 'Swamp'), s.count(UHURA, 0) === 1 && raw(s).t.players[0].zones.exile.length === 1], 'rollick'),
      q('How many cards are in the hand of You at the end?', 2, '607.2d', (s) => s.handSize(0)),
      q('How many permanents named Nyota Uhura, Communications do You control at the end?', 0, '202.3', (s) => s.count(UHURA, 0)),
      q('The life of You and Opp at the end', [38, 42], '700.17', (s) => [s.life(0), s.life(1)]),
    ],
  },
  {
    id: 'S-ND5-18', seam: 'dilemma × a nonlegendary copy of the commander × one, then several modes at once',
    setup: 'You (40 life): Seven of Nine; hand Black Market Connections, Ember Island Production and Theorix Charm; empty graveyard. Opp: nothing.',
    steps: ['You cast Black Market Connections; it resolves', 'You cast Ember Island Production with the first mode, on Seven of Nine; it resolves', 'You cast Theorix Charm with the mill mode; everything resolves', 'On your next turn, first main phase, You choose all three modes of Black Market Connections; everything resolves'],
    seats: [{ battlefield: [SEVEN], hand: ['Black Market Connections', EMBER, 'Theorix Charm'] }, {}],
    play: (s) => {
      s.casts('Black Market Connections'); s.all_(); s.modes(0, 0); s.casts(EMBER, 0, { at: SEVEN }); s.all_(); s.mark('copied');
      s.modes(0, 2); s.casts('Theorix Charm'); s.all_(); s.mark('charm'); s.modes(0, 0, 1, 2); s.turnOf(0); s.all_();
    },
    facts: [
      q('How many permanents named Seven of Nine do You control once Ember Island Production has resolved, and how many cards are in your hand?', [2, 2], '707.9b', (s) => [s.count(SEVEN, 0), s.handSize(0)], 'copied'),
      q('How many cards are in the hand of You once Theorix Charm is done?', 4, '700.17', (s) => s.handSize(0), 'charm'),
      q('How many cards are in the graveyard of You then?', 5, '701.17a', (s) => grave(s, 0), 'charm'),
      q('How many cards are in the hand of You at the end (one was drawn in the draw step)?', 8, '700.17', (s) => s.handSize(0)),
      q('The life of You at the end', 34, '119.3', (s) => s.life(0)),
      q('How many Treasures and how many Shapeshifter tokens do You control at the end?', [1, 1], '608.2c', (s) => [s.count('Treasure', 0), s.count('Shapeshifter', 0)]),
    ],
  },
  {
    id: 'S-ND5-19', seam: 'all five modes in order × the same creature returned and copied × the spell cast again by what it made',
    setup: "You: Torrential Gearhulk; hand only Sublime Epiphany; empty graveyard. Opp: Talrand, Sky Summoner; hand Damnation. Two players.",
    steps: ["In Opp's next main phase Opp casts Damnation; Talrand triggers", "You cast Sublime Epiphany with all five modes: countering Damnation, countering Talrand's trigger, returning Torrential Gearhulk, copying the same Torrential Gearhulk, You drawing", "The token's trigger targets Sublime Epiphany; You cast it without paying, with the last three modes: returning Talrand, copying the Gearhulk token, You drawing", 'Everything resolves'],
    seats: [{ battlefield: [HULK], hand: [EPI] }, { battlefield: [TAL], hand: ['Damnation'] }],
    play: (s) => {
      s.turnOf(1); s.casts('Damnation', 1);
      s.modes(0, 0, 1, 2, 3, 4); s.casts(EPI, 0, { at: ['Damnation', TAL, HULK, HULK, 'You'] });
      s.choose(0, EPI); s.resolve(); s.mark('first');
      s.yes(0); s.modes(0, 2, 3, 4); s.choose(0, TAL); s.choose(0, HULK); s.choose(0, 'You'); s.all_();
    },
    facts: [
      q('Where is Damnation, and how many Drake tokens does Opp control, once Sublime Epiphany has resolved for the first time?', ['Opp graveyard', 0], '701.6a', (s) => [s.where('Damnation'), s.count('Drake', 1)], 'first'),
      q('How many permanents named Torrential Gearhulk do You control then, and how many cards are in your hand?', [1, 2], '608.2h', (s) => [s.count(HULK, 0), s.handSize(0)], 'first'),
      q('How many permanents named Torrential Gearhulk do You control at the end?', 2, '707.2', (s) => s.count(HULK, 0)),
      q('Where is Sublime Epiphany at the end?', 'You exile', '614.6', (s) => s.where(EPI)),
      q('Where is Talrand at the end?', 'Opp hand', '608.2c', (s) => s.where(TAL)),
      q('How many cards are in the hand of You at the end?', 3, '121.2', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND5-20', seam: 'a token copy × what the original gained × a draw later in the same resolution',
    setup: 'You: Chasm Skulker with three +1/+1 counters, Shark Typhoon; hand only Sublime Epiphany. Opp: Perfected Theory in hand.',
    steps: ['You cast Sublime Epiphany with the copy mode, on Chasm Skulker, and the draw mode, on You', 'Opp responds with Perfected Theory with the 4/5 mode, on Chasm Skulker', 'Everything resolves'],
    seats: [{ battlefield: [SKULK, 'Shark Typhoon'], hand: [EPI] }, { hand: ['Perfected Theory'] }],
    play: (s) => {
      s.counters(SKULK, '+1/+1', 3); s.modes(0, 3, 4); s.casts(EPI, 0, { at: [SKULK, 'You'] });
      s.modes(1, 1); s.casts('Perfected Theory', 1, { at: SKULK }); s.all_();
    },
    facts: [
      q('How many Shark tokens do You control, and what is the power/toughness of one?', [1, '6/6'], '202.3', (s) => [s.count('Shark', 0), s.pt('Shark', 0)]),
      q('How many +1/+1 counters are on each Chasm Skulker of You (sorted)?', [1, 4], '603.2', (s) => plus(s, SKULK, 0)),
      q('The power/toughness of each Chasm Skulker of You (sorted)', ['2/2', '8/9'], '707.2', (s) => pts(s, SKULK, 0)),
      q('How many cards are in the hand of You?', 1, '608.2c', (s) => s.handSize(0)),
      q('Where is Sublime Epiphany?', 'You graveyard', '608.2n', (s) => s.where(EPI)),
    ],
  },
  {
    id: 'S-ND5-21', seam: "a spell cast from the graveyard with 'exile it instead' × being countered × a mode that counts another graveyard",
    setup: "You: no lands; hand only Torrential Gearhulk; graveyard Drown in the Loch. Opp: hand Stock Up and Consider the Prime Directive; graveyard 3 Forest; library from the top: Island, Lab Bear, Lab Ox, then other cards.",
    steps: ["In Opp's next main phase (Opp drew the Island in the draw step) Opp casts Stock Up", "You cast Torrential Gearhulk; it resolves; its trigger targets Drown in the Loch, and You cast that without paying, with the counter mode, on Stock Up", "Opp casts Consider the Prime Directive with the counter mode, on Drown in the Loch; You can't pay", 'Everything resolves; for Stock Up Opp takes Lab Bear and Lab Ox'],
    seats: [{ hand: [HULK], graveyard: ['Drown in the Loch'] }, { hand: ['Stock Up', 'Consider the Prime Directive'], graveyard: n(3, 'Forest'), library: ['Island', 'Lab Bear', 'Lab Ox'] }],
    play: (s) => {
      s.turnOf(1); s.casts('Stock Up', 1); s.casts(HULK);
      s.choose(0, 'Drown in the Loch'); s.yes(0); s.modes(0, 0); s.choose(0, 'Stock Up'); s.resolve(2); s.mark('drown cast');
      s.modes(1, 0); s.casts('Consider the Prime Directive', 1, { at: 'Drown in the Loch' }); s.choose(1, 'Lab Bear', 'Lab Ox'); s.all_();
    },
    facts: [
      q("What is on the stack once the Gearhulk's trigger has resolved, bottom first?", ['Stock Up', 'Drown in the Loch'], '608.2g', (s) => s.stack(), 'drown cast'),
      q('Where is Drown in the Loch at the end?', 'You exile', '614.6', (s) => s.where('Drown in the Loch')),
      q('Where are Lab Bear and Lab Ox at the end?', ['Opp hand', 'Opp hand'], '608.2c', (s) => [s.where('Lab Bear'), s.where('Lab Ox')]),
      q("How many cards are in Opp's hand at the end?", 3, '118.12a', (s) => s.handSize(1)),
      q('Where is Consider the Prime Directive at the end?', 'Opp graveyard', '608.2n', (s) => s.where('Consider the Prime Directive')),
      q("Torrential Gearhulk's power/toughness, if it is on the battlefield", '5/6', '608.3a', (s) => s.pt(HULK)),
    ],
  },
  {
    id: 'S-ND5-22', seam: 'draw by greatest power × the board swept in response × a token that arrives in between',
    setup: 'You (40 life): Talrand, Sky Summoner (2/2), Torrential Gearhulk (5/6); hand only Rise of the Deathbringer. Opp: Lab Dragon (5/5); hand only Perplexing Test.',
    steps: ['You cast Rise of the Deathbringer with the card-drawing mode; Talrand triggers', 'With that trigger still on the stack Opp casts Perplexing Test with the nontoken mode', 'Everything resolves'],
    seats: [{ battlefield: [TAL, HULK], hand: [RISE] }, { battlefield: ['Lab Dragon'], hand: ['Perplexing Test'] }],
    play: (s) => { s.modes(0, 0); s.casts(RISE); s.modes(1, 1); s.casts('Perplexing Test', 1); s.resolve(); s.mark('test'); s.all_(); },
    facts: [
      q('What is on the stack once Perplexing Test has resolved, bottom first (by source)?', [RISE, TAL], '113.7a', (s) => s.stack(), 'test'),
      q('How many cards are in the hand of You then?', 2, '608.2c', (s) => s.handSize(0), 'test'),
      q('How many Drake tokens do You control at the end?', 1, '113.7a', (s) => s.count('Drake', 0)),
      q('The life of You at the end', 38, '608.2h', (s) => s.life(0)),
      q('How many cards are in the hand of You at the end?', 4, '608.2h', (s) => s.handSize(0)),
      q('Where is Lab Dragon?', 'Opp hand', '608.2c', (s) => s.where('Lab Dragon')),
    ],
  },
  {
    id: 'S-ND5-23', seam: 'a player who leaves the game between a trigger going on the stack and its resolution',
    setup: 'You (40 life): Dreamshackle Geist (3/1 flying), Elim Garak, Simple Tailor, Seven of Nine; empty hand. Opp (2 life): Lab Dragon. Cara (40 life): Lab Ox.',
    steps: ['At the beginning of combat You choose for Dreamshackle Geist the mode about not untapping, on Lab Dragon', 'Everything resolves', 'You attack Cara with Dreamshackle Geist; no blocks; damage'],
    seats: [{ battlefield: [GEIST, ELIM, SEVEN] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }],
    play: (s) => { startLife(s, 1, 2); s.modes(0, 1); s.choose(0, 'Lab Dragon'); s.go('beginning_of_combat'); s.all_(); s.mark('gone'); s.attacks([GEIST], 2); s.blocks(); s.damage(); },
    facts: [
      q('Have Opp and Cara lost the game before attackers are declared (in that order)?', [true, false], '704.5a', (s) => [s.lost(1), s.lost(2)], 'gone'),
      q('How many permanents named Lab Dragon are on the battlefield then?', 0, '800.4a', (s) => s.count('Lab Dragon'), 'gone'),
      q('How many objects are on the stack then?', 0, '608.2b', (s) => s.stack().length, 'gone'),
      q("The life of You and Cara after combat", [42, 35], '119.3', (s) => [s.life(0), s.life(2)]),
      q('How many cards are in the hand of You at the end?', 1, '700.17', (s) => s.handSize(0)),
    ],
  },
  {
    id: 'S-ND5-24', seam: "destroy all × a cast trigger with modes 'not chosen this turn' × the commander that drew from the first one",
    setup: 'You: commander Seven of Nine (on the battlefield), The Vision; hand Damnation and Sol Ring. Opp: Lab Ox, Lab Dragon.',
    steps: ["You cast Damnation; for The Vision's trigger You choose the indestructible mode", 'Everything resolves; You put Seven of Nine into the command zone when You may', "You cast Sol Ring; for The Vision's trigger You choose the card-drawing mode; everything resolves"],
    seats: [{ command: [SEVEN], battlefield: ['The Vision'], hand: ['Damnation', 'Sol Ring'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }],
    play: (s) => {
      s.bring(SEVEN); s.modes(0, 1); s.casts('Damnation'); s.yes(0); s.all_(); s.mark('wrath');
      s.choose(0, 'raw a card'); s.casts('Sol Ring'); s.all_();
    },
    facts: [
      q('Where is The Vision once Damnation has resolved?', 'You battlefield', '702.12b', (s) => s.where('The Vision'), 'wrath'),
      q('Where is Seven of Nine then?', 'You command', '903.9a', (s) => s.where(SEVEN), 'wrath'),
      q('How many cards are in the hand of You then?', 2, '700.17', (s) => s.handSize(0), 'wrath'),
      q('How many modes could You choose from for the second trigger of The Vision?', 2, '700.2b', (s) => modeAsks(s, 0).at(-1)?.offers.length ?? 0),
      q('How many cards are in the hand of You at the end?', 2, '603.2', (s) => s.handSize(0)),
      q('Where are Lab Ox and Lab Dragon?', ['Opp graveyard', 'Opp graveyard'], '701.8a', (s) => [s.where('Lab Ox'), s.where('Lab Dragon')]),
    ],
  },
]);
