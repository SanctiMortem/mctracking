import type { HandTest, Position } from '../position';

/** The held-out third of the Errant and Giada tests (see errant.ts and run.ts). */
const EG = 'Errant and Giada';
const base = { deck: 'Errant' as const };
const w = (n: number) => ['Plains', 'Island', 'Plains', 'Island', 'Command Tower', 'Hallowed Fountain', 'Island', 'Plains'].slice(0, n);
const won = (r: { life: (s: 0 | 1) => number; s: { t: { players: { lost?: unknown }[] } } }) => r.life(1) <= 0 || !!r.s.t.players[1].lost;

export const POSITIONS: Position[] = [
  {
    ...base, id: 'E-03', against: 'Henzie', topic: 'hold', title: 'Swords to Plowshares with only mana creatures to hit, late', turn: 9, landPlayed: true, life: [27, 24],
    expert: 'Keep Swords to Plowshares.', why: 'With eight lands they no longer need the elves, and the next giant will need the only answer in hand.',
    me: { battlefield: [...w(5), EG, 'Faerie Mastermind'], hand: ['Swords to Plowshares'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Swamp', 'Mountain', 'Mountain', 'Command Tower', 'Bayou', 'Elvish Mystic', 'Llanowar Elves'] },
    good: (r) => !r.cast('Swords to Plowshares'),
  },
  {
    ...base, id: 'E-06', against: 'Tyvar', topic: 'sequencing', title: 'Brainstorm, a fetch land and two giants stuck in hand', turn: 4, landPlayed: true, until: 'next',
    expert: 'Cast Brainstorm first, put the giants back, then use Flooded Strand to shuffle them away.', why: 'The shuffle turns Brainstorm into three new cards; used first, it leaves the giants to be drawn again.',
    me: { battlefield: ['Island', 'Plains', 'Island', 'Flooded Strand'], hand: ['Brainstorm', 'Windreader Sphinx', 'The Lord of the Eagles'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Llanowar Elves'] },
    good: (r) => r.before('Brainstorm', 'Flooded Strand'),
  },
  {
    ...base, id: 'E-09', against: 'Henzie', topic: 'removal', title: 'Volatile Stormdrake: Meren or a mana creature', turn: 5, landPlayed: true, life: [31, 34],
    expert: 'Take Meren of Clan Nel Toth and pay the energy.', why: 'She costs four, just what the energy covers, and she is the only card there that matters.',
    me: { battlefield: [...w(3), EG], hand: ['Volatile Stormdrake'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Meren of Clan Nel Toth', 'Birds of Paradise', 'Elvish Mystic'] },
    // (The battlefield list is by owner: who controls her is on the card.)
    good: (r) => r.s.t.players.some((p) => p.zones.battlefield.some((i) => r.s.name(i) === 'Meren of Clan Nel Toth' && r.s.t.cards[i].controller === 0)),
  },
  {
    ...base, id: 'E-12', against: 'Henzie', topic: 'response', title: 'Toxic Deluge for four with Guardian of Faith in hand', active: 1, turn: 7, until: 'turn', life: [28, 27],
    expert: 'Flash in Guardian of Faith and phase out the other creatures.', why: 'One three-mana creature dies instead of four, and the team attacks next turn.',
    me: { battlefield: [...w(4), EG, 'Jackdaw Savior', 'Warden of Evos Isle', 'Vega, the Watcher'], hand: ['Guardian of Faith'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Swamp', 'Evercoat Ursine'], hand: ['Toxic Deluge'] }, they: [{ cast: 'Toxic Deluge', x: 4 }],
    good: (r) => r.cast('Guardian of Faith') && [EG, 'Jackdaw Savior', 'Warden of Evos Isle', 'Vega, the Watcher'].every((n) => !r.in(n, 'graveyard') && !r.in(n, 'command')),
  },
  {
    ...base, id: 'E-15', against: 'Tyvar', topic: 'sequencing', title: 'Empyrean Eagle with three flyers and nine to go', turn: 8, landPlayed: true, life: [8, 9],
    expert: 'Cast Empyrean Eagle before combat and attack with the other three.', why: 'Six damage becomes nine, which is exactly lethal.',
    me: { battlefield: [...w(4), EG, 'Faerie Mastermind', 'Malcolm, Alluring Scoundrel'], hand: ['Empyrean Eagle'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Command Tower', 'Imperious Perfect', 'Canopy Tactician', 'Champions of the Perfect'] },
    good: won,
  },
  {
    ...base, id: 'E-18', against: 'Tyvar', topic: 'attack', title: 'One reach blocker, six life left, and dead on the swing back', turn: 9, landPlayed: true, life: [5, 6], until: 'attack',
    expert: 'Attack with all four flyers.', why: 'Nine power less the largest blocked attacker is still six, and waiting loses to their next attack.',
    me: { battlefield: [...w(5), EG, 'Faerie Mastermind', 'Malcolm, Alluring Scoundrel', 'Jackdaw Savior'], hand: [], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Command Tower', 'Poison-Tip Archer', 'Champions of the Perfect', 'Canopy Tactician', 'Imperious Perfect', 'Elvish Warmaster', 'Llanowar Elves'] },
    good: (r) => [EG, 'Faerie Mastermind', 'Malcolm, Alluring Scoundrel', 'Jackdaw Savior'].every((n) => r.attacked(n)),
  },
  {
    ...base, id: 'E-21', against: 'Henzie', topic: 'hold', title: 'Duty Beyond Death on your own quiet turn', turn: 7, landPlayed: true, life: [28, 35],
    expert: 'Keep Duty Beyond Death and two lands.', why: 'Now it costs a creature for a few counters; in their turn it can save the whole team.',
    me: { battlefield: [...w(4), EG, 'Faerie Mastermind', 'Jackdaw Savior', 'Vega, the Watcher'], hand: ['Duty Beyond Death'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Bayou', 'Seedguide Ash'] },
    good: (r) => !r.cast('Duty Beyond Death') && r.openLands() >= 2,
  },
  {
    ...base, id: 'E-24', against: 'Tyvar', topic: 'combo', title: 'Three mana: the flyer in hand or the one on top of the library', turn: 5, landPlayed: true, life: [31, 33],
    expert: 'Cast Falcon and Redwing from the top of the library.', why: 'It is at least as good as the card in hand and costs no card, and the next draw is a new one.',
    me: { battlefield: [...w(3), EG], hand: ['Jubilant Skybonder'], library: ['Falcon and Redwing', 'Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Llanowar Elves', 'Imperious Perfect'] },
    good: (r) => r.cast('Falcon and Redwing'),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Errant', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('E-H3', 'Tyvar', 'keep', 'Two lands with Sol Ring, Arcane Signet and cheap spells', 'Two mana sources beside the lands put the commander down on turn two or three.', ['Island', 'Hallowed Fountain', 'Sol Ring', 'Arcane Signet', 'Malcolm, Alluring Scoundrel', 'Jackdaw Savior', 'Brainstorm']),
  hand('E-H6', 'Henzie', 'ship', 'One land with cheap spells and Brainstorm', 'One land out of seven cards, and Brainstorm rarely finds enough of them.', ['Island', 'Brainstorm', 'Spectral Sailor', 'Faerie Mastermind', 'Watcher of the Spheres', 'Spell Queller', 'Empyrean Eagle']),
];
