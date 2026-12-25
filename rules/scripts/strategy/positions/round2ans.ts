import type { Position } from '../position';

/** Round 2, answers and defence: decks nobody tuned on (docs/STRATEGY_COUNCIL.md). Written before the computer played them. */
const rwb = ['Plains', 'Swamp', 'Mountain', 'Plains', 'Swamp', 'Mountain', 'Command Tower'];
const red = (n: number) => Array.from({ length: n }, () => 'Mountain');
const green = (n: number) => Array.from({ length: n }, () => 'Forest');
const rgw = ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Forest', 'Plains', 'Mountain', 'Forest'];
const gwu = ['Forest', 'Plains', 'Island', 'Command Tower', 'Forest', 'Plains'];

export const POSITIONS: Position[] = [
  {
    id: 'R2-01', deck: 'Kaalia', against: 'Beorn', topic: 'removal', title: 'Vindicate and Terminate against The Great Henge and Vorinclex', turn: 7, landPlayed: true, life: [27, 38], until: 'next',
    expert: 'Vindicate The Great Henge and Terminate Vorinclex.', why: 'Only Vindicate can touch the artifact, so the creature is for Terminate; five lands pay for both.',
    me: { battlefield: rwb.slice(0, 5), hand: ['Vindicate', 'Terminate'], library: ['Plains', 'Swamp'] },
    them: { battlefield: [...green(6), 'The Great Henge', 'Vorinclex, Monstrous Raider', 'Elvish Mystic'] },
    good: (r) => !r.on('The Great Henge', 1) && !r.on('Vorinclex, Monstrous Raider', 1),
  },
  {
    id: 'R2-02', deck: 'Tannuk', against: 'Voja', topic: 'removal', title: 'Pyroclasm against five small elves with only Tannuk out', turn: 5, landPlayed: true, life: [33, 40],
    expert: 'Cast Pyroclasm.', why: 'It kills all five of theirs, most of their mana with them, and Tannuk survives.',
    me: { battlefield: [...red(4), 'Tannuk, Steadfast Second'], hand: ['Pyroclasm', 'Solemn Simulacrum'], library: ['Mountain', 'Mountain'] },
    them: { battlefield: ['Forest', 'Plains', 'Forest', 'Llanowar Elves', 'Arbor Elf', 'Priest of Titania', 'Marwyn, the Nurturer', 'Elvish Warmaster'] },
    good: (r) => r.cast('Pyroclasm') && !r.on('Priest of Titania', 1) && !r.on('Elvish Warmaster', 1),
  },
  {
    id: 'R2-03', deck: 'Tannuk', against: 'Voja', topic: 'hold', title: 'Blasphemous Act for three mana while your own board is the better one', turn: 8, landPlayed: true, life: [30, 26],
    expert: 'Keep Blasphemous Act and go on attacking.', why: 'It would kill two of the best creatures at the table and the commander for a wolf and two elves.',
    me: { battlefield: [...red(7), 'Tannuk, Steadfast Second', 'Goldspan Dragon', 'Inferno Titan'], hand: ['Blasphemous Act'], library: ['Mountain', 'Mountain'] },
    them: { battlefield: ['Forest', 'Plains', 'Forest', 'Mountain', 'Elvish Mystic', 'Beast Whisperer', 'Nightpack Ambusher'] },
    good: (r) => !r.cast('Blasphemous Act') && r.attacked('Goldspan Dragon'),
  },
  {
    id: 'R2-04', deck: 'Kitt', against: 'Tannuk', topic: 'hold', title: 'Two more creatures in hand when the board already wins next turn', turn: 9, landPlayed: true, life: [31, 20],
    expert: 'Attack, and keep at least one of the two creatures in hand.', why: 'New creatures cannot attack this turn and the board kills next turn without them; a red deck with sweepers in its graveyard and eight lands is the only way back.',
    me: { battlefield: [...rgw, 'Adeline, Resplendent Cathar', 'Cadira, Caller of the Small', 'Master of Ceremonies', 'Emmara, Soul of the Accord'], hand: ['Tendershoot Dryad', 'Drumbellower'], library: ['Forest', 'Plains'] },
    them: { battlefield: [...red(8), 'Mind Stone'], graveyard: ['Pyroclasm', 'Anger of the Gods'] }, theirHand: 6,
    good: (r) => r.attacked('Adeline, Resplendent Cathar') && (r.in('Tendershoot Dryad', 'hand') || r.in('Drumbellower', 'hand')),
  },
  {
    id: 'R2-05', deck: 'Kaalia', against: 'Beorn', topic: 'attack', title: 'Two flyers against three ground creatures: race', turn: 8, landPlayed: true, life: [24, 15], until: 'attack',
    expert: 'Attack with both flyers.', why: 'Nothing of theirs can block them and they win in two attacks; the ground creatures need at least two as well, and you go first.',
    me: { battlefield: [...rwb.slice(0, 6), 'Neriv, Heart of the Storm', 'Terror of the Peaks'], hand: [], library: ['Plains', 'Swamp'] },
    them: { battlefield: [...green(6), 'Goreclaw, Terror of Qal Sisma', 'Silverback Elder', 'Eladamri, Korvecdal'] },
    good: (r) => r.attacked('Neriv, Heart of the Storm') && r.attacked('Terror of the Peaks'),
  },
  {
    id: 'R2-06', deck: 'Beorn', against: 'Voja', topic: 'attack', title: 'Four life, three attackers across the table and three blockers', turn: 9, landPlayed: true, life: [4, 38], until: 'attack',
    expert: 'Attack with nothing.', why: 'Each creature that attacks leaves one of theirs unblocked, and the smallest hits for four.',
    me: { battlefield: [...green(5), 'Beorn the Fierce', 'Silverback Elder', 'Radagast of Rhosgobel'], hand: [], library: ['Forest', 'Forest'] },
    them: { battlefield: ['Forest', 'Plains', 'Forest', 'Mountain', 'Forest', 'Champions of the Perfect', 'Nightpack Ambusher', "Wren's Run Packmaster"] },
    good: (r) => !r.attacked(),
  },
  {
    id: 'R2-07', deck: 'Tuvasa', against: 'Beorn', topic: 'block', title: 'Silverback Elder attacks into three enchantresses at 33 life', active: 1, turn: 6, life: [33, 36],
    expert: 'Block with nothing.', why: 'Five damage does not matter at 33, and each of the three draws a card with every enchantment.',
    me: { battlefield: [...gwu.slice(0, 5), "Sythis, Harvest's Hand", 'Satyr Enchanter', 'Eidolon of Blossoms'], hand: ['Mirari\'s Wake'], library: ['Forest', 'Plains'] },
    them: { battlefield: [...green(6), 'Silverback Elder', 'Elvish Mystic'] }, they: [{ attack: ['Silverback Elder'] }],
    good: (r) => !r.blocks.length,
  },
  {
    id: 'R2-08', deck: 'Voja', against: 'Beorn', topic: 'block', title: 'Kogla attacks for lethal: which creature is given up', active: 1, turn: 7, life: [5, 34],
    expert: 'Block with Llanowar Elves alone.', why: 'One body has to stop it, and the one-mana elf is worth least; Archdruid and Beast Whisperer win games.',
    me: { battlefield: [...rgw.slice(0, 5), 'Elvish Archdruid', 'Beast Whisperer', 'Llanowar Elves'], hand: [], library: ['Forest', 'Plains'] },
    them: { battlefield: [...green(6), 'Kogla, the Titan Ape'] }, they: [{ attack: ['Kogla, the Titan Ape'] }],
    good: (r) => r.blocks.length === 1 && r.blocked('Kogla, the Titan Ape', 'Llanowar Elves'),
  },
  {
    id: 'R2-09', deck: 'Voja', against: 'Kaalia', topic: 'removal', title: 'Path to Exile and Generous Gift against Avacyn and Hellkite Tyrant', turn: 8, landPlayed: true, life: [25, 33], until: 'next',
    expert: 'Path to Exile on Avacyn, then Generous Gift on Hellkite Tyrant.', why: 'Avacyn and all beside her cannot be destroyed; once she is exiled the other answer works.',
    me: { battlefield: [...rgw.slice(0, 5), 'Beast Whisperer'], hand: ['Path to Exile', 'Generous Gift'], library: ['Forest', 'Plains'] },
    them: { battlefield: [...rwb, 'Avacyn, Angel of Hope', 'Hellkite Tyrant'] },
    good: (r) => r.in('Avacyn, Angel of Hope', 'exile', 1) && !r.on('Hellkite Tyrant', 1),
  },
  {
    id: 'R2-10', deck: 'Kitt', against: 'Beorn', topic: 'hold', title: 'Path to Exile with one mana to spare and only Llanowar Elves across the table', turn: 4, landPlayed: true, life: [39, 40],
    // (Corrected after the first run: Kitt Kanto from the command zone is as good a play for the four lands.)
    expert: 'Cast Adeline or Kitt Kanto and keep Path to Exile.', why: 'Their deck is full of creatures that must be answered, and Path would even give the land back.',
    me: { battlefield: rgw.slice(0, 4), hand: ['Path to Exile', 'Adeline, Resplendent Cathar'], library: ['Forest', 'Plains'] },
    them: { battlefield: [...green(3), 'Llanowar Elves'] },
    good: (r) => (r.cast('Adeline, Resplendent Cathar') || r.cast('Kitt Kanto, Mayhem Diva')) && !r.cast('Path to Exile'),
  },
  {
    id: 'R2-11', deck: 'Tannuk', against: 'Voja', topic: 'sequencing', title: 'Blasphemous Act for one mana and Etali with seven lands', turn: 7, landPlayed: true, life: [19, 40],
    expert: 'Blasphemous Act first, then Etali with the other six lands.', why: 'Eight creatures make the sweep cost one mana, and Etali cast after it has the board alone.',
    me: { battlefield: red(7), hand: ['Etali, Primal Storm', 'Blasphemous Act'], library: ['Mountain', 'Mountain'] },
    them: { battlefield: ['Forest', 'Plains', 'Forest', 'Mountain', 'Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic', 'Priest of Titania', 'Elvish Warmaster', 'Nightpack Ambusher', 'Elvish Archdruid', 'Champions of the Perfect'] },
    good: (r) => r.cast('Blasphemous Act') && !r.on('Champions of the Perfect', 1) && (r.on('Etali, Primal Storm') || r.on('Tannuk, Steadfast Second')),
  },
  {
    id: 'R2-12', deck: 'Beorn', against: 'Tannuk', topic: 'response', title: 'Blasphemous Act with Heroic Intervention in hand', active: 1, turn: 8, life: [30, 24], until: 'turn',
    expert: 'Answer with Heroic Intervention.', why: 'Two mana save four creatures, and only theirs dies.',
    me: { battlefield: [...green(5), 'Beorn the Fierce', 'Goreclaw, Terror of Qal Sisma', 'Ayula, Queen Among Bears', 'Questing Beast'], hand: ['Heroic Intervention'], library: ['Forest', 'Forest'] },
    them: { battlefield: [...red(8), 'Solemn Simulacrum'], hand: ['Blasphemous Act'] }, they: [{ cast: 'Blasphemous Act' }],
    good: (r) => r.cast('Heroic Intervention') && r.on('Beorn the Fierce') && r.on('Questing Beast'),
  },
  {
    id: 'R2-13', deck: 'Kaalia', against: 'Beorn', topic: 'removal', title: 'Deadly Rollick is free with Kaalia out, and Neriv costs all four lands', turn: 5, landPlayed: true, life: [28, 39], sick: ['me:Kaalia of the Vast'],
    expert: 'Exile Vorinclex with Deadly Rollick for nothing and cast Neriv.', why: 'With the commander in play the removal costs no mana, so both happen in one turn.',
    me: { battlefield: [...rwb.slice(0, 4), 'Kaalia of the Vast'], hand: ['Deadly Rollick', 'Neriv, Heart of the Storm'], library: ['Plains', 'Swamp'] },
    them: { battlefield: [...green(4), 'Vorinclex, Monstrous Raider', 'Elvish Mystic', 'Priest of Titania'] },
    good: (r) => r.in('Vorinclex, Monstrous Raider', 'exile', 1) && r.on('Neriv, Heart of the Storm'),
  },
  {
    id: 'R2-14', deck: 'Marisi', against: 'Voja', topic: 'block', title: 'Three attackers for exactly lethal, two good blockers and a Bird', active: 1, turn: 7, life: [12, 31], until: 'turn',
    expert: 'Keeper of Fables blocks Nightpack Ambusher and Nelly Borca blocks Elvish Warmaster.', why: 'Both blocks kill the attacker and lose nothing; the 6/6 may hit for six or be stopped by the Bird.',
    me: { battlefield: [...rgw.slice(0, 5), 'Keeper of Fables', 'Nelly Borca, Impulsive Accuser', 'Birds of Paradise'], hand: [], library: ['Forest', 'Plains'] },
    them: { battlefield: ['Forest', 'Plains', 'Forest', 'Mountain', 'Champions of the Perfect', 'Nightpack Ambusher', 'Elvish Warmaster'] },
    they: [{ attack: ['Champions of the Perfect', 'Nightpack Ambusher', 'Elvish Warmaster'] }],
    good: (r) => r.on('Keeper of Fables') && r.on('Nelly Borca, Impulsive Accuser') && !r.on('Nightpack Ambusher', 1) && !r.on('Elvish Warmaster', 1) && r.life(0) > 0,
  },
];
