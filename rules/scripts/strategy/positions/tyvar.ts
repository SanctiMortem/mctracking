import type { HandTest, Played, Position } from '../position';

/** Decision tests for the Elves deck (docs/STRATEGY_COUNCIL.md). */
const TYV = 'Tyvar the Bellicose';
const f = (n: number) => Array<string>(n).fill('Forest');
const base = { deck: 'Tyvar' as const };
const won = (r: Played) => r.life(1) <= 0 || !!r.s.t.players[1].lost;
/** +1/+1 counters on all my creatures. */
const grown = (r: Played) => r.s.t.players[0].zones.battlefield.reduce((n, i) => n + (r.s.t.cards[i].counters?.['+1/+1'] ?? 0), 0);

export const POSITIONS: Position[] = [
  {
    ...base, id: 'T-01', against: 'Errant', topic: 'sequencing', title: 'Beast Whisperer and two one-mana elves with six lands', turn: 6,
    expert: 'Cast Beast Whisperer first, then both elves.', why: 'All three fit this turn, and the order alone is worth two cards.',
    me: { battlefield: f(6), hand: ['Elvish Mystic', 'Beast Whisperer', 'Llanowar Elves'] },
    them: { battlefield: ['Island', 'Plains', 'Island', 'Command Tower', 'Watcher of the Spheres'] },
    good: (r) => r.before('Beast Whisperer', 'Elvish Mystic') && r.before('Beast Whisperer', 'Llanowar Elves') && r.cast('Elvish Mystic') && r.cast('Llanowar Elves'),
  },
  {
    ...base, id: 'T-02', against: 'Henzie', topic: 'sequencing', title: 'The Great Henge and Beast Whisperer with six mana', turn: 6,
    expert: 'Cast The Great Henge first, then Beast Whisperer with the mana the Henge makes.', why: 'With a five-power creature out both fit this turn in that order only, and Whisperer then draws a card and grows.',
    me: { battlefield: [...f(3), TYV, 'Llanowar Tribe'], hand: ['Beast Whisperer', 'The Great Henge'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Solemn Simulacrum'] },
    good: (r) => r.before('The Great Henge', 'Beast Whisperer') && r.cast('Beast Whisperer'),
  },
  {
    ...base, id: 'T-04', against: 'Henzie', topic: 'sequencing', title: 'Elvish Promenade with two cheap elves still in hand', turn: 6,
    expert: 'Cast both elves, then Elvish Promenade.', why: 'Six mana pays for all three, and each elf cast first is one more token.',
    me: { battlefield: [...f(6), 'Dwynen, Gilt-Leaf Daen', 'Poison-Tip Archer'], hand: ['Elvish Promenade', 'Elvish Mystic', 'Fyndhorn Elves'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Kethek, Crucible Goliath'] },
    good: (r) => r.cast('Elvish Promenade') && r.before('Elvish Mystic', 'Elvish Promenade') && r.before('Fyndhorn Elves', 'Elvish Promenade'),
  },
  {
    ...base, id: 'T-05', against: 'Henzie', topic: 'sequencing', title: 'Tyvar and a three-drop from four lands and three mana elves', turn: 5,
    expert: 'Pay for Tyvar with the four lands, then tap the three elves for Imperious Perfect.', why: 'With Tyvar already out each elf that is tapped for mana keeps a +1/+1 counter; the other way round they get nothing.',
    me: { battlefield: [...f(3), 'Swamp', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves'], hand: ['Imperious Perfect'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Meren of Clan Nel Toth'] },
    good: (r) => r.on(TYV) && r.on('Imperious Perfect') && grown(r) >= 3,
  },
  {
    ...base, id: 'T-07', against: 'Errant', topic: 'sequencing', title: 'Worldly Tutor, an elf and Beast Whisperer in play', turn: 5,
    expert: 'Cast Worldly Tutor first, then Llanowar Elves to draw the creature it found.', why: 'The same two cards in the other order draw a random card and leave the found one for next turn.',
    me: { battlefield: [...f(5), 'Beast Whisperer'], hand: ['Llanowar Elves', 'Worldly Tutor'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Falcon and Redwing'] },
    good: (r) => r.before('Worldly Tutor', 'Llanowar Elves') && r.cast('Llanowar Elves'),
  },
  {
    ...base, id: 'T-08', against: 'Henzie', topic: 'combo', title: 'Staff of Domination, Elvish Archdruid and Ezuri are all in play', turn: 7, life: [16, 40],
    expert: 'Tap the Archdruid, untap it with the Staff, untap the Staff, repeat for as much mana as needed, then pump with Ezuri and attack.', why: 'Each round gains two mana, so the team is as big as you like and wins now.',
    me: { battlefield: [...f(2), 'Staff of Domination', 'Elvish Archdruid', 'Ezuri, Renegade Leader', 'Elvish Warmaster', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves'], hand: [] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Bayou', 'Protean Hulk', 'Silverback Elder'] },
    good: won,
  },
  {
    ...base, id: 'T-10', against: 'Henzie', topic: 'combo', title: 'Lathril with five other elves and Elvish Promenade', turn: 7, life: [11, 10],
    expert: 'Cast Elvish Promenade from the lands, then tap Lathril and ten other elves.', why: 'The new tokens may be tapped at once for her ability, and ten life is all they have.',
    me: { battlefield: [...f(4), 'Lathril, Blade of the Elves', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves', 'Boreal Druid', 'Priest of Titania'], hand: ['Elvish Promenade'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Bayou', 'Kogla, the Titan Ape', 'Vaultborn Tyrant', 'Treeshaker Chimera'] },
    good: won,
  },
  {
    ...base, id: 'T-11', against: 'Henzie', topic: 'combo', title: "Green Sun's Zenith with Staff of Domination and Tyvar, Jubilant Brawler in play", turn: 6, life: [18, 37], counters: { 'me:Tyvar, Jubilant Brawler': { loyalty: 3 } },
    expert: 'Find an elf that makes mana for each elf or creature (Elvish Archdruid, Priest of Titania or Circle of Dreams Druid).', why: 'The planeswalker lets it work this turn, and with the Staff that is endless mana with Ezuri waiting.',
    me: { battlefield: [...f(4), 'Staff of Domination', 'Tyvar, Jubilant Brawler', 'Ezuri, Renegade Leader', 'Elvish Warmaster', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves'], hand: ["Green Sun's Zenith"] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Inferno Titan'] },
    good: (r) => won(r) || (r.cast("Green Sun's Zenith") && ['Elvish Archdruid', 'Priest of Titania', 'Circle of Dreams Druid', 'Wirewood Channeler'].some((n) => r.on(n))),
  },
  {
    ...base, id: 'T-13', against: 'Henzie', topic: 'combo', title: 'Lathril against one blocker, with Timberwatch Elf and Wirewood Lodge', turn: 7, life: [8, 14],
    expert: 'Attack with Lathril and the small elves, use Timberwatch Elf on her, untap it with Wirewood Lodge and use it again.', why: 'One creature alone cannot block her, and the two pumps make her fourteen, exactly lethal.',
    me: { battlefield: [...f(2), 'Wirewood Lodge', 'Lathril, Blade of the Elves', 'Timberwatch Elf', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves', 'Boreal Druid'], hand: [] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Silverback Elder'] },
    good: won,
  },
  {
    ...base, id: 'T-14', against: 'Errant', topic: 'hold', title: 'Craterhoof Behemoth with one elf in play', turn: 8, life: [31, 35],
    expert: 'Cast Wolverine Riders and keep Craterhoof Behemoth.', why: 'With two creatures the Behemoth deals about ten of 35 and is spent; the Riders build the board that makes it lethal.',
    me: { battlefield: [...f(8), 'Llanowar Elves'], hand: ['Craterhoof Behemoth', 'Wolverine Riders'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Island', 'Empyrean Eagle'] },
    good: (r) => !r.cast('Craterhoof Behemoth') && r.cast('Wolverine Riders'),
  },
  {
    ...base, id: 'T-16', against: 'Henzie', topic: 'hold', title: 'A winning board, six lands, two more creatures and Heroic Intervention', turn: 8, life: [30, 21], theirHand: 6,
    expert: 'Cast at most Beast Whisperer and keep two green mana for Heroic Intervention.', why: 'The board already wins in a turn or two; only a sweeper beats it, and they have a full hand and seven lands.',
    me: { battlefield: [...f(6), 'Dwynen, Gilt-Leaf Daen', 'Elvish Warmaster', 'Rhys the Exiled', "Morcant's Loyalist", 'Bramblewood Paragon'], hand: ['Heroic Intervention', 'Beast Whisperer', 'Leaf-Crowned Visionary'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Taiga', 'Command Tower', 'Bayou', 'Blood Crypt', 'Protean Hulk', 'Kogla, the Titan Ape'] },
    good: (r) => r.in('Heroic Intervention', 'hand') && r.openLands() >= 2,
  },
  {
    ...base, id: 'T-17', against: 'Errant', topic: 'removal', title: "Archdruid's Charm while Magus of the Moat stops the attack", turn: 7, life: [12, 10],
    expert: "Kill Magus of the Moat with Archdruid's Charm and Dwynen, then attack for the win.", why: 'Nothing of yours flies, so the Magus alone keeps them alive; without it eleven damage meets no untapped blocker.',
    me: { battlefield: [...f(3), 'Dwynen, Gilt-Leaf Daen', 'Elvish Warmaster', 'Llanowar Elves', 'Elvish Mystic'], hand: ["Archdruid's Charm"] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Magus of the Moat', 'Empyrean Eagle', 'Errant and Giada'] }, tapped: ['them:Empyrean Eagle', 'them:Errant and Giada'],
    good: won,
  },
  {
    ...base, id: 'T-19', against: 'Henzie', topic: 'removal', title: 'Their only creature is a 7/6 and Ruthless Winnower is in hand', turn: 6, life: [13, 34],
    expert: 'Cast Ruthless Winnower.', why: 'They must sacrifice Kogla at their next upkeep, before it can attack again, and your board is all elves.',
    me: { battlefield: [...f(3), 'Swamp', 'Swamp', 'Elvish Warmaster', 'Copperhorn Scout'], hand: ['Beast Whisperer', 'Dwynen, Gilt-Leaf Daen', 'Ruthless Winnower'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Bayou', 'Kogla, the Titan Ape'] },
    good: (r) => r.cast('Ruthless Winnower'),
  },
  {
    ...base, id: 'T-20', against: 'Yedora', topic: 'attack', title: 'Eladamri, Lord of Leaves against a player with Forests', turn: 8, life: [7, 12],
    expert: 'Attack with every elf that has forestwalk.', why: 'Their big blockers cannot block any of them, and the twelve damage is exactly lethal.',
    me: { battlefield: [...f(4), 'Eladamri, Lord of Leaves', 'Dwynen, Gilt-Leaf Daen', 'Elvish Warmaster', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves'], hand: [] },
    them: { battlefield: [...f(6), 'Yedora, Grave Gardener', 'Rampaging Baloths', 'Ulvenwald Hydra'] },
    good: won,
  },
  {
    ...base, id: 'T-22', against: 'Henzie', topic: 'land', title: 'Third land: a Forest, a Swamp or Bojuka Bog', turn: 3,
    expert: 'Play the Swamp and cast Tyvar.', why: 'With the mana elf that is exactly four mana with black in it; the Bog enters tapped and their graveyard is empty.',
    me: { battlefield: [...f(2), 'Llanowar Elves'], hand: ['Bojuka Bog', 'Forest', 'Swamp', 'Elvish Harbinger', 'Wolverine Riders'] },
    them: { battlefield: ['Forest', 'Swamp', 'Birds of Paradise'] },
    good: (r) => r.land('Swamp') && r.on(TYV),
  },
  {
    ...base, id: 'T-23', against: 'Errant', topic: 'resources', title: 'Fauna Shaman with three creatures in hand', turn: 8, life: [27, 31],
    expert: 'Discard Elvish Mystic to Fauna Shaman and cast Ezuri.', why: 'A one-mana elf is worth little on turn eight and becomes the best creature of the deck; the other two are cards you want.',
    me: { battlefield: [...f(5), 'Fauna Shaman', 'Elvish Warmaster'], hand: ['Ezuri, Renegade Leader', 'Elvish Mystic', 'Wolverine Riders'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Island', 'Vega, the Watcher'] },
    good: (r) => r.used('Fauna Shaman') && r.in('Elvish Mystic', 'graveyard') && !r.in('Ezuri, Renegade Leader', 'graveyard') && !r.in('Wolverine Riders', 'graveyard'),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Tyvar', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('T-H1', 'Henzie', 'keep', 'Two lands, a mana elf and good twos and threes', 'Every card is cheap, and turn two already has three mana.', ['Forest', 'Forest', 'Llanowar Elves', 'Priest of Titania', 'Elvish Archdruid', 'Beast Whisperer', 'Elvish Warmaster']),
  hand('T-H2', 'Errant', 'ship', 'Two Swamps and nothing but green cards', 'No land casts any spell here, and the next seven are free.', ['Swamp', 'Swamp', 'Llanowar Elves', 'Elvish Archdruid', 'Beast Whisperer', 'Priest of Titania', 'Llanowar Tribe']),
  hand('T-H4', 'Errant', 'keep', 'Three lands, a mana elf, a lord and a card engine', 'A play every turn from the first, and both colours.', ['Forest', 'Forest', 'Woodland Cemetery', 'Fyndhorn Elves', 'Imperious Perfect', 'Beast Whisperer', 'Elvish Promenade']),
  hand('T-H5', 'Henzie', 'ship', 'Three lands and four cards that cost six or more', 'Nothing to cast before turn six except Tyvar, who has no black mana.', ['Forest', 'Forest', 'Forest', 'Craterhoof Behemoth', 'Wolverine Riders', 'Kindred Summons', 'Haunting Voyage']),
];
