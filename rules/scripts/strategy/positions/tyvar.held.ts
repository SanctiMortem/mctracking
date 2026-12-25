import type { HandTest, Played, Position } from '../position';

/** Decision tests for the Elves deck, held out (docs/STRATEGY_COUNCIL.md). */
const f = (n: number) => Array<string>(n).fill('Forest');
const base = { deck: 'Tyvar' as const };
const won = (r: Played) => r.life(1) <= 0 || !!r.s.t.players[1].lost;
const creatures = (r: Played, seat: 0 | 1) => r.s.t.players[seat].zones.battlefield.filter((i) => /Creature/.test(r.s.t.defs[r.s.t.cards[i].defId]?.typeLine ?? '')).length;

export const POSITIONS: Position[] = [
  {
    ...base, id: 'T-03', against: 'Errant', topic: 'sequencing', title: 'Quirion Ranger beside Priest of Titania, with a six-drop and a four-drop', turn: 5,
    expert: 'Tap a Forest and the Priest, return that Forest to untap the Priest, tap it again, and cast both Wolverine Riders and Beast Whisperer.', why: 'The second use of the Priest is worth three mana or more, just enough for both spells; the Forest can be played again.',
    me: { battlefield: [...f(3), 'Quirion Ranger', 'Priest of Titania', 'Llanowar Elves'], hand: ['Wolverine Riders', 'Beast Whisperer'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Empyrean Eagle'] },
    good: (r) => r.cast('Wolverine Riders') && r.cast('Beast Whisperer'),
  },
  {
    ...base, id: 'T-06', against: 'Henzie', topic: 'sequencing', title: 'Copperhorn Scout with a six-drop and a four-drop in hand', turn: 5,
    expert: 'Tap everything for Wolverine Riders, attack with Copperhorn Scout to untap the elves, then cast Beast Whisperer.', why: 'They have no untapped creature, so the attack is free and doubles the mana of the turn.',
    me: { battlefield: [...f(2), 'Copperhorn Scout', 'Elvish Archdruid', 'Llanowar Elves', 'Elvish Mystic'], hand: ['Wolverine Riders', 'Beast Whisperer'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Etali, Primal Storm'] }, tapped: ['them:Etali, Primal Storm'],
    good: (r) => r.attacked('Copperhorn Scout') && r.cast('Wolverine Riders') && r.cast('Beast Whisperer'),
  },
  {
    ...base, id: 'T-09', against: 'Errant', topic: 'combo', title: "Green Sun's Zenith with eleven mana and five small elves", turn: 7, life: [14, 30],
    expert: "Cast Green Sun's Zenith for eight, find Craterhoof Behemoth and attack with everything.", why: 'Lands and the Archdruid pay for it exactly, and the team then has far more than thirty trampling power.',
    me: { battlefield: [...f(4), 'Elvish Archdruid', 'Imperious Perfect', 'Elvish Warmaster', 'Llanowar Elves', 'Elvish Mystic'], hand: ["Green Sun's Zenith", 'Wolverine Riders'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Island', 'Windreader Sphinx', 'Empyrean Eagle'] },
    good: won,
  },
  {
    ...base, id: 'T-12', against: 'Henzie', topic: 'combo', title: 'Ezuri, eleven mana and two good creatures in hand', turn: 7, life: [9, 36],
    expert: 'Use Ezuri twice and attack with everyone but the Archdruid.', why: 'Two pumps are lethal through the one blocker; one pump, or casting the hand, is not.',
    me: { battlefield: [...f(5), 'Elvish Archdruid', 'Ezuri, Renegade Leader', 'Imperious Perfect', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves'], hand: ['Wolverine Riders', 'Beast Whisperer'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Bayou', 'Kogla, the Titan Ape'] },
    good: won,
  },
  {
    ...base, id: 'T-15', against: 'Errant', topic: 'hold', title: 'Elvish Promenade and Elven Ambush with one elf in play', turn: 4,
    expert: 'Cast Beast Whisperer and keep both token spells.', why: 'Now they make one 1/1 each; after a few elves they make an army.',
    me: { battlefield: [...f(4), 'Llanowar Elves'], hand: ['Elvish Promenade', 'Elven Ambush', 'Beast Whisperer'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Sol Ring'] },
    good: (r) => r.cast('Beast Whisperer') && !r.cast('Elvish Promenade') && !r.cast('Elven Ambush'),
  },
  {
    ...base, id: 'T-18', against: 'Errant', topic: 'removal', title: 'Crippling Fear against five small flyers', turn: 6, life: [22, 33],
    expert: 'Cast Crippling Fear and name Elf.', why: 'It destroys their whole board and none of yours, and you have nothing that can block flyers.',
    me: { battlefield: [...f(2), 'Swamp', 'Swamp', 'Imperious Perfect', 'Elvish Warmaster'], hand: ['Beast Whisperer', 'Crippling Fear'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Errant and Giada', 'Watcher of the Spheres', 'Warden of Evos Isle', 'Malcolm, Alluring Scoundrel', 'Aven Mindcensor'] }, tapped: ['them:Island', 'them:Plains', 'them:Command Tower'],
    good: (r) => r.cast('Crippling Fear') && creatures(r, 1) === 0 && r.on('Imperious Perfect') && r.on('Elvish Warmaster'),
  },
  {
    ...base, id: 'T-21', against: 'Henzie', topic: 'attack', title: 'Lathril and two mana elves against one 4/4', turn: 5, life: [34, 36], until: 'attack',
    expert: 'Attack with Lathril alone.', why: 'One creature cannot block her, so she makes two tokens; a mana elf that attacks is simply eaten.',
    me: { battlefield: [...f(4), 'Lathril, Blade of the Elves', 'Llanowar Elves', 'Elvish Mystic'], hand: [] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Kethek, Crucible Goliath'] },
    good: (r) => r.attacked('Lathril, Blade of the Elves') && !r.attacked('Llanowar Elves') && !r.attacked('Elvish Mystic'),
  },
  {
    ...base, id: 'T-24', against: 'Errant', topic: 'resources', title: 'Champions of the Perfect: which elf to exile', turn: 5, life: [33, 35],
    expert: 'Exile Elvish Mystic (after using its mana, if you like).', why: 'It is worth the least; the Archdruid is most of your mana and Ezuri is how you win.',
    me: { battlefield: [...f(4), 'Elvish Archdruid', 'Ezuri, Renegade Leader', 'Elvish Mystic'], hand: ['Champions of the Perfect'] },
    them: { battlefield: ['Island', 'Plains', 'Plains', 'Command Tower', 'Spectral Sailor'] },
    good: (r) => r.on('Champions of the Perfect') && r.on('Elvish Archdruid') && r.on('Ezuri, Renegade Leader'),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Tyvar', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('T-H3', 'Henzie', 'ship', 'Six lands and one mana elf', 'One card that does anything, and it only makes more mana; the next seven are free.', ['Forest', 'Forest', 'Forest', 'Swamp', 'Bojuka Bog', 'Command Tower', 'Elvish Mystic']),
  hand('T-H6', 'Errant', 'keep', 'Two lands with Sol Ring, a two-drop and a three-drop', 'Four mana on turn two, and cheap creatures to spend it on.', ['Gilt-Leaf Palace', 'Forest', 'Sol Ring', 'Elvish Warmaster', 'Imperious Perfect', 'Vitalize', 'Craterhoof Behemoth']),
];
