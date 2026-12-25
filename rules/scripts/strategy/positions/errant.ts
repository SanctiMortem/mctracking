import type { HandTest, Position } from '../position';

/** Decision tests for the Errant and Giada deck (docs/STRATEGY_COUNCIL.md). Every third one is in errant.held.ts. */
const EG = 'Errant and Giada';
const base = { deck: 'Errant' as const };
/** n untapped sources of both colours, basics first. */
const w = (n: number) => ['Plains', 'Island', 'Plains', 'Island', 'Command Tower', 'Hallowed Fountain', 'Island', 'Plains'].slice(0, n);

export const POSITIONS: Position[] = [
  {
    ...base, id: 'E-01', against: 'Henzie', topic: 'hold', title: 'Spell Queller in the main phase with an empty stack', turn: 5, landPlayed: true,
    expert: 'Keep Spell Queller and three lands for their turn.', why: 'It has flash, so waiting costs nothing and it can take a spell with it.',
    me: { battlefield: [...w(4), EG], hand: ['Spell Queller'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Bayou', 'Elvish Mystic'] },
    good: (r) => !r.cast('Spell Queller') && r.openLands() >= 3,
  },
  {
    ...base, id: 'E-02', against: 'Tyvar', topic: 'sequencing', title: 'Four lands and a cost reducer', turn: 4, landPlayed: true, until: 'next',
    expert: 'Cast Watcher of the Spheres first, then a three-mana flyer for two.', why: 'The reducer pays for itself at once, so two creatures come down instead of one.',
    me: { battlefield: w(4), hand: ['Watcher of the Spheres', 'Falcon and Redwing', 'Windreader Sphinx'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Llanowar Elves'] },
    good: (r) => r.before('Watcher of the Spheres', 'Falcon and Redwing') && r.before('Watcher of the Spheres', EG) && (r.cast('Falcon and Redwing') || r.cast(EG)),
  },
  {
    ...base, id: 'E-04', against: 'Henzie', topic: 'removal', title: 'Swords to Plowshares: Terror of the Peaks, Henzie or the biggest body', turn: 7, landPlayed: true, life: [31, 30], until: 'next',
    expert: 'Exile Terror of the Peaks.', why: 'It blocks in the air and shoots a creature with everything they cast; Henzie comes back from the command zone and the 6/5 only walks.',
    me: { battlefield: [...w(4), EG, 'Faerie Mastermind', 'Jackdaw Savior'], hand: ['Swords to Plowshares'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Bayou', 'Henzie "Toolbox" Torre', 'Terror of the Peaks', 'Evercoat Ursine'] },
    good: (r) => r.cast('Swords to Plowshares') && r.in('Terror of the Peaks', 'exile', 1),
  },
  {
    ...base, id: 'E-05', against: 'Henzie', topic: 'response', title: 'Victimize for two giants with Spell Queller in hand', active: 1, turn: 6, until: 'turn', life: [30, 34],
    expert: 'Flash in Spell Queller and exile Victimize.', why: 'It costs three mana, so Queller stops it, and two giants for three mana would decide the game.',
    me: { battlefield: [...w(4), EG], hand: ['Spell Queller'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Swamp', 'Elvish Mystic'], graveyard: ['Archon of Cruelty', 'Vaultborn Tyrant'], hand: ['Victimize'] }, they: [{ cast: 'Victimize', targets: ['them:Archon of Cruelty', 'them:Vaultborn Tyrant'] }],
    good: (r) => r.cast('Spell Queller') && !r.on('Archon of Cruelty', 1) && !r.on('Vaultborn Tyrant', 1),
  },
  {
    ...base, id: 'E-07', against: 'Henzie', topic: 'hold', title: 'The Wandering Emperor against one untapped giant', turn: 6, landPlayed: true, life: [24, 33],
    expert: 'Keep four lands open and cast her during their attack.', why: 'She exiles only tapped creatures, and on your turn Kogla is untapped.',
    me: { battlefield: [...w(5), EG], hand: ['The Wandering Emperor'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Mountain', 'Command Tower', 'Forest', 'Kogla, the Titan Ape'] },
    good: (r) => !r.cast('The Wandering Emperor') && r.openLands() >= 4,
  },
  {
    ...base, id: 'E-08', against: 'Tyvar', topic: 'attack', title: 'Magus of the Moat is out: who stays home', turn: 8, landPlayed: true, life: [17, 29], until: 'attack',
    expert: 'Attack with all three flyers.', why: 'Nothing of theirs flies or reaches, and nothing without flying can attack back.',
    me: { battlefield: [...w(5), 'Magus of the Moat', EG, 'Empyrean Eagle', 'Vega, the Watcher'], hand: [], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Command Tower', 'Imperious Perfect', 'Canopy Tactician', 'Champions of the Perfect', 'Llanowar Elves'] },
    good: (r) => [EG, 'Empyrean Eagle', 'Vega, the Watcher'].every((n) => r.attacked(n)),
  },
  {
    ...base, id: 'E-10', against: 'Henzie', topic: 'combo', title: "Sephara, Sky's Blade with four flyers and three lands", turn: 6, landPlayed: true, life: [22, 34], sick: ['me:Watcher of the Spheres', 'me:Faerie Mastermind', 'me:Malcolm, Alluring Scoundrel'],
    expert: 'Tap the four flyers and cast Sephara for one mana.', why: 'Three of them cannot attack anyway, and a 7/7 lifelinker for one mana takes over the game.',
    me: { battlefield: [...w(3), EG, 'Watcher of the Spheres', 'Faerie Mastermind', 'Malcolm, Alluring Scoundrel'], hand: ["Sephara, Sky's Blade"], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Bayou', 'Evercoat Ursine', 'Seedguide Ash'] },
    good: (r) => r.on("Sephara, Sky's Blade"),
  },
  {
    ...base, id: 'E-11', against: 'Henzie', topic: 'sequencing', title: 'Turn one with a tapped land and no one-drop', turn: 1,
    expert: 'Play Temple of Enlightenment.', why: 'There is nothing to cast this turn, and later the tapped land would cost a mana.',
    me: { battlefield: [], hand: ['Temple of Enlightenment', 'Island', 'Plains', 'Watcher of the Spheres', 'Jackdaw Savior', 'Empyrean Eagle', 'Blinding Angel'] },
    them: { battlefield: [] },
    good: (r) => r.land('Temple of Enlightenment'),
  },
  {
    ...base, id: 'E-13', against: 'Henzie', topic: 'hold', title: 'Fear of Impostors: a mana elf first, with eight lands behind it', active: 1, turn: 10, until: 'turn', life: [26, 30],
    expert: 'Let Elvish Mystic resolve and counter the next spell.', why: 'With eight more mana open an elf is not what the turn is about; Archon of Cruelty is.',
    me: { battlefield: [...w(5), EG], hand: ['Fear of Impostors'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain', 'Mountain', 'Command Tower', 'Badlands'], hand: ['Elvish Mystic', 'Archon of Cruelty'] }, they: [{ cast: 'Elvish Mystic' }, { cast: 'Archon of Cruelty' }],
    good: (r) => r.on('Elvish Mystic', 1) && r.cast('Fear of Impostors') && !r.on('Archon of Cruelty', 1),
  },
  {
    ...base, id: 'E-14', against: 'Tyvar', topic: 'resources', title: 'Seventh land: Island or Otawara', turn: 7,
    expert: 'Play the Island and keep Otawara.', why: 'In hand it is an answer that costs three with the commander out; in play it is one more Island.',
    me: { battlefield: [...w(6), EG], hand: ['Island', 'Otawara, Soaring City'], library: ['Plains', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Command Tower', 'Llanowar Elves', 'Elvish Warmaster'] },
    good: (r) => r.land('Island'),
  },
  {
    ...base, id: 'E-16', against: 'Tyvar', topic: 'removal', title: 'Cathar Commando beside Staff of Domination and Elvish Archdruid', turn: 7, landPlayed: true, life: [28, 34], until: 'next',
    expert: 'Sacrifice Cathar Commando to destroy Staff of Domination.', why: 'An Archdruid that taps for five untaps with the Staff again and again: endless mana and cards.',
    me: { battlefield: [...w(3), EG, 'Cathar Commando'], hand: [], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Command Tower', 'Staff of Domination', 'Sol Ring', 'Patchwork Banner', 'Elvish Archdruid', 'Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic', 'Arbor Elf'] },
    good: (r) => r.used('Cathar Commando') && !r.on('Staff of Domination', 1),
  },
  {
    ...base, id: 'E-17', against: 'Henzie', topic: 'hold', title: 'Volatile Stormdrake with only an elf across the table', turn: 5, landPlayed: true,
    expert: 'Keep Volatile Stormdrake until they have something worth taking.', why: 'The exchange is not optional: it would give away a 3/2 flyer for a 1/1.',
    me: { battlefield: [...w(4), EG], hand: ['Volatile Stormdrake', 'Faerie Mastermind'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Elvish Mystic'] },
    good: (r) => !r.cast('Volatile Stormdrake'),
  },
  {
    ...base, id: 'E-19', against: 'Tyvar', topic: 'sequencing', title: 'Reconnaissance Mission with three flyers ready to attack', turn: 6, landPlayed: true, life: [30, 33],
    expert: 'Cast it before combat and attack with all three flyers.', why: 'Nothing can block them, so it draws three cards this turn; after combat it draws none.',
    me: { battlefield: [...w(4), EG, 'Jackdaw Savior', 'Vega, the Watcher'], hand: ['Reconnaissance Mission'], library: ['Island', 'Plains', 'Windreader Sphinx', 'Blinding Angel', 'Island'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Command Tower', 'Llanowar Elves', 'Imperious Perfect'] },
    good: (r) => r.on('Reconnaissance Mission') && r.s.t.players[0].zones.hand.length >= 3,
  },
  {
    ...base, id: 'E-20', against: 'Tyvar', topic: 'removal', title: 'Kitesail Larcenist: which permanent becomes a Treasure', turn: 5, landPlayed: true, life: [32, 36],
    expert: 'Choose Elvish Archdruid, and nothing of your own that matters.', why: 'It is their lord and most of their mana; the rest are single elves and a mana rock.',
    me: { battlefield: [...w(3), EG], hand: ['Kitesail Larcenist'], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Swamp', 'Elvish Archdruid', 'Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic', 'Arcane Signet'] },
    good: (r) => r.cast('Kitesail Larcenist') && r.chose('Elvish Archdruid') && !r.did.some((d) => d.kind === 'answer' && /Larcenist/.test(d.question ?? '') && d.names.includes(EG)),
  },
  {
    ...base, id: 'E-22', against: 'Tyvar', topic: 'response', title: "Craterhoof Behemoth's trigger with Tishana's Tidebinder in hand", active: 1, turn: 8, until: 'turn', life: [14, 25],
    expert: "Flash in Tishana's Tidebinder and counter the trigger.", why: 'With it the elves deal lethal damage this turn; without it they deal six.',
    me: { battlefield: [...w(5), EG], hand: ["Tishana's Tidebinder"], library: ['Island', 'Plains'] },
    them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Swamp', 'Command Tower', 'Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic', 'Arbor Elf', 'Bramblewood Paragon'], hand: ['Craterhoof Behemoth'] },
    they: [{ cast: 'Craterhoof Behemoth' }, { attack: ['Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic', 'Arbor Elf', 'Bramblewood Paragon'] }],
    good: (r) => r.cast("Tishana's Tidebinder") && r.life(0) > 0 && !r.s.t.players[0].lost,
  },
  {
    ...base, id: 'E-23', against: 'Henzie', topic: 'resources', title: 'Flooded Strand with Aerial Extortionist on top of the library', turn: 5, landPlayed: true, life: [29, 33],
    expert: 'Leave Flooded Strand alone this turn.', why: 'A shuffle loses the best card in sight; next turn you have it, and the Strand is the fifth mana for it.',
    me: { battlefield: [...w(4), 'Flooded Strand', EG], hand: [], library: ['Aerial Extortionist', 'Island'] },
    them: { battlefield: ['Forest', 'Swamp', 'Mountain', 'Command Tower', 'Evercoat Ursine'] },
    good: (r) => !r.used('Flooded Strand'),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Errant', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('E-H1', 'Henzie', 'keep', 'Three lands, a rock, a reducer and two answers', 'Both colours, a play on turns two and three, and cheap interaction.', ['Island', 'Plains', 'Floodfarm Verge', 'Arcane Signet', 'Watcher of the Spheres', 'Spell Queller', 'Swords to Plowshares']),
  hand('E-H2', 'Tyvar', 'ship', 'Two lands and five cards that cost four to nine', 'Nothing to cast for many turns against a fast deck.', ['Island', 'Plains', 'Windreader Sphinx', 'Kang the Conqueror', "Sephara, Sky's Blade", 'The Lord of the Eagles', 'Blinding Angel']),
  hand('E-H4', 'Henzie', 'ship', 'Six lands and Duty Beyond Death', 'One spell, and it does nothing without creatures.', ['Island', 'Island', 'Plains', 'Glacial Fortress', 'Prairie Stream', 'Evolving Wilds', 'Duty Beyond Death']),
  hand('E-H5', 'Tyvar', 'keep', 'Three lands and a curve from two to four', 'A tapped land for turn one, then a play every turn with the commander among them.', ['Temple of Enlightenment', 'Island', 'Plains', 'Malcolm, Alluring Scoundrel', 'Warden of Evos Isle', 'Vulture, Feathered Fiend', 'The Wandering Emperor']),
];
