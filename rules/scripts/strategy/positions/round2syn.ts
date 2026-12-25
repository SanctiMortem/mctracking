/** Decision tests on synergy, written blind for decks nobody tuned on (docs/STRATEGY_COUNCIL.md, round 2). */
import { predefinedTokenDef } from '../../../engine/tokens';
import { apply } from '@/game/core';
import type { Position } from '../position';
import type { Played } from '../position';

const n = (name: string, k: number) => Array<string>(k).fill(name);
const won = (r: Played) => r.life(1) <= 0 || !!r.s.t.players[1].lost;
const uses = (r: Played, name: string) => r.did.filter((d) => d.kind === 'activate' && d.card === name).length;
/** Where in the turn it was: the step a card was cast in. */
const castBeforeAttack = (r: Played, name: string) => { const i = r.castAt(name); return i >= 0 && /main1|beginning|precombat/.test(r.did[i].step); };
const henzieLands = ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Bayou'];
const errantLands = ['Island', 'Plains', 'Plains', 'Command Tower', 'Island'];

export const POSITIONS: Position[] = [
  {
    id: 'C2-01', deck: 'Kambal', against: 'Henzie', topic: 'combo', title: 'Viscera Seer with Zulaport Cutthroat and Bastion of Remembrance, they are at nine', turn: 9, life: [14, 9], landPlayed: true,
    expert: 'Sacrifice the creatures one by one to Viscera Seer, the Cutthroat last.', why: 'Every death drains two, so five deaths are ten: the game ends now, past their three big blockers.',
    me: { battlefield: [...n('Swamp', 3), 'Plains', 'Viscera Seer', 'Zulaport Cutthroat', 'Bastion of Remembrance', 'Gravecrawler', 'Corpse Knight', 'Ocelot Pride', 'Suture Priest'], hand: ['Smothering Tithe'] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Kogla, the Titan Ape', 'Silverback Elder'] },
    good: (r) => won(r) && r.used('Viscera Seer'),
  },
  {
    id: 'C2-02', deck: 'Kambal', against: 'Henzie', topic: 'combo', title: 'Skullclamp, Gravecrawler, Corpse Knight and a free sacrifice', turn: 6, life: [32, 36], landPlayed: true,
    expert: 'Equip Gravecrawler, sacrifice it for two cards, cast it again from the graveyard, and do it once more.', why: 'Two mana a round for two cards: nothing else four lands can do comes close.',
    me: { battlefield: [...n('Swamp', 3), 'Plains', 'Viscera Seer', 'Skullclamp', 'Gravecrawler', 'Corpse Knight'], hand: ['Sanguine Bond'], library: ['Exquisite Blood', 'Plains', 'Swamp', 'Exquisite Blood', 'Plains', 'Swamp'] },
    them: { battlefield: [...henzieLands, 'Silverback Elder'] },
    // (Widened after the blind run: Kambal in the command zone was forgotten. With him cast, one round on Gravecrawler, the only creature that comes back, uses all four mana as well.)
    good: (r) => (uses(r, 'Skullclamp') >= 2 && r.s.t.players[0].zones.hand.length >= 4) || (r.on('Kambal, Profiteering Mayor') && r.used('Skullclamp') && r.chose('Gravecrawler') && r.on('Viscera Seer') && r.on('Corpse Knight')),
  },
  {
    id: 'C2-03', deck: 'Fynn', against: 'Henzie', topic: 'combo', title: "Eight poison on them, a deathtouch creature and Rogue's Passage", turn: 8, life: [17, 31], landPlayed: true,
    expert: "Make a deathtouch creature unblockable with Rogue's Passage and attack.", why: 'One hit is two poison and that is ten; without the land their three untapped blockers stop both creatures.',
    setup: (s) => { s.t = apply(s.t, { type: 'poison', seat: 1, delta: 8 }); },
    me: { battlefield: [...n('Forest', 4), "Rogue's Passage", 'Fynn, the Fangbearer', 'Moss Viper'], hand: ['Contaminant Grafter'] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Silverback Elder', 'Solemn Simulacrum'] },
    good: (r) => won(r) && r.used("Rogue's Passage"),
  },
  {
    id: 'C2-04', deck: 'Arcades', against: 'Henzie', topic: 'combo', title: 'High Alert with four walls in play and their creatures tapped', turn: 7, life: [22, 24], landPlayed: true,
    expert: 'Cast High Alert and attack with every wall.', why: 'The walls then hit for their toughness, 25 in all, and nothing of theirs can block.',
    me: { battlefield: ['Plains', 'Island', 'Forest', 'Wall of Denial', 'Wall of Junk', 'Rune-Sealed Wall', 'Wall of Omens'], hand: ['High Alert', 'Wall of Blossoms'] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Kogla, the Titan Ape'] }, tapped: ['them:Protean Hulk', 'them:Kogla, the Titan Ape'],
    good: won,
  },
  {
    id: 'C2-05', deck: 'Tuvasa', against: 'Henzie', topic: 'sequencing', title: 'A cost reducer, a card engine and two cheap enchantments with six lands', turn: 6, landPlayed: true,
    expert: "Herald of the Pantheon, Enchantress's Presence, then Journey to Nowhere and Omen of the Sea.", why: 'Only in that order do six mana pay for all four, and the last two each draw a card.',
    me: { battlefield: [...n('Forest', 4), 'Plains', 'Island'], hand: ['Journey to Nowhere', 'Omen of the Sea', "Enchantress's Presence", 'Herald of the Pantheon'] },
    them: { battlefield: [...henzieLands, 'Inferno Titan'] },
    // (Omen has flash: kept for their turn with the Island open is as good.)
    good: (r) => r.before('Herald of the Pantheon', "Enchantress's Presence") && r.before("Enchantress's Presence", 'Journey to Nowhere') && r.cast('Journey to Nowhere')
      && (r.before("Enchantress's Presence", 'Omen of the Sea') || (r.in('Omen of the Sea', 'hand') && r.openLands() >= 1)),
  },
  {
    id: 'C2-06', deck: 'Tuvasa', against: 'Henzie', topic: 'combo', title: 'Idyllic Tutor with eight mana, no creature, and four attackers across the table', turn: 9, life: [12, 33], landPlayed: true,
    expert: 'Find Sphere of Safety and cast it.', why: 'With four enchantments each attacker costs them four, so at most one can come; anything else in the deck lets the lethal attack through.',
    me: { battlefield: [...n('Plains', 4), 'Forest', 'Forest', 'Island', 'Island', "Enchantress's Presence", 'Omen of the Sea', 'Karmic Justice'], hand: ['Idyllic Tutor'] },
    them: { battlefield: [...henzieLands, 'Blood Crypt', 'Protean Hulk', 'Kogla, the Titan Ape', 'Silverback Elder', 'Inferno Titan'] },
    good: (r) => r.on('Sphere of Safety'),
  },
  {
    id: 'C2-07', deck: 'Skullbriar', against: 'Henzie', topic: 'combo', title: 'Demonic Tutor with four lands, an 11/11 Skullbriar and three big blockers', turn: 8, life: [9, 10], landPlayed: true, counters: { 'me:Skullbriar, the Walking Grave': { '+1/+1': 10 } },
    expert: 'Find Rite of Consumption and sacrifice Skullbriar to it.', why: 'Eleven to the face for two mana ends the game, while an attack is stopped by any two of their blockers.',
    me: { battlefield: ['Swamp', 'Swamp', 'Forest', 'Forest', 'Skullbriar, the Walking Grave'], hand: ['Demonic Tutor'] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Kogla, the Titan Ape', 'Silverback Elder'] },
    good: (r) => won(r) && r.cast('Rite of Consumption'),
  },
  {
    id: 'C2-08', deck: 'Skullbriar', against: 'Henzie', topic: 'combo', title: "Luxior, Giada's Gift with a creature full of counters and one without", turn: 8, life: [20, 17], landPlayed: true, counters: { 'me:Skullbriar, the Walking Grave': { '+1/+1': 8 } },
    expert: 'Equip Skullbriar with Luxior and attack.', why: 'Eight counters count twice: seventeen damage, exactly their life, and they have no untapped blocker.',
    me: { battlefield: ['Swamp', 'Swamp', 'Forest', 'Forest', 'Skullbriar, the Walking Grave', "Luxior, Giada's Gift", 'Beast Whisperer'], hand: ['Corpsejack Menace'] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Kogla, the Titan Ape'] }, tapped: ['them:Protean Hulk', 'them:Kogla, the Titan Ape'], sick: ['me:Beast Whisperer'],
    good: won,
  },
  {
    id: 'C2-09', deck: 'Kaalia', against: 'Henzie', topic: 'combo', title: 'Kaalia, Lightning Greaves and six lands with a Demon and a Dragon in hand', turn: 6, life: [31, 36], landPlayed: true,
    expert: 'Cast both, give Kaalia the Greaves and attack, putting a big one in for free.', why: 'It is a seven-drop into play two turns early, nothing of theirs can block a flyer, and the Greaves protect her.',
    me: { battlefield: ['Mountain', 'Mountain', 'Plains', 'Plains', 'Swamp', 'Swamp'], hand: ['Lightning Greaves', 'Balefire Dragon', 'Rune-Scarred Demon', 'Read the Bones'] },
    them: { battlefield: [...henzieLands, 'Kethek, Crucible Goliath'] },
    good: (r) => r.attacked('Kaalia of the Vast') && (r.on('Balefire Dragon') || r.on('Rune-Scarred Demon')),
  },
  {
    id: 'C2-10', deck: 'Kaalia', against: 'Henzie', topic: 'sequencing', title: 'Dragon Tempest and Terror of the Peaks with seven lands', turn: 7, life: [28, 34], landPlayed: true,
    expert: 'Dragon Tempest first; then Terror of the Peaks attacks at once (or Kaalia does, bringing it along).', why: 'All the mana is used either way, and Tempest first is a hasty flyer and a point of damage more.',
    me: { battlefield: [...n('Mountain', 3), 'Plains', 'Plains', 'Swamp', 'Swamp'], hand: ['Terror of the Peaks', 'Dragon Tempest', "Night's Whisper"] },
    them: { battlefield: [...henzieLands, 'Kethek, Crucible Goliath'] },
    good: (r) => r.cast('Dragon Tempest') && r.on('Terror of the Peaks') && (r.attacked('Terror of the Peaks') || r.attacked('Kaalia of the Vast')),
  },
  {
    id: 'C2-11', deck: 'Voja', against: 'Errant', topic: 'sequencing', title: 'Elvish Promenade with Voja and three elves ready to attack', turn: 7, life: [30, 34], landPlayed: true,
    expert: 'Cast Elvish Promenade before combat, then attack with Voja.', why: 'Three more elves double the counters on every creature, and the new elves get them too.',
    me: { battlefield: ['Forest', 'Forest', 'Mountain', 'Plains', 'Voja, Jaws of the Conclave', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves'], hand: ['Elvish Promenade'] },
    them: { battlefield: [...errantLands, 'Watcher of the Spheres', 'Falcon and Redwing'] },
    good: (r) => castBeforeAttack(r, 'Elvish Promenade') && r.attacked('Voja, Jaws of the Conclave'),
  },
  {
    id: 'C2-12', deck: 'Voja', against: 'Henzie', topic: 'combo', title: 'Elvish Archdruid makes the mana for Craterhoof Behemoth', turn: 7, life: [21, 38], landPlayed: true,
    expert: 'Tap the lands and the Archdruid for Craterhoof Behemoth and attack with everything else.', why: 'Seven creatures with +7/+7 and trample are over fifty damage, far past three blockers.',
    me: { battlefield: ['Forest', 'Forest', 'Forest', 'Plains', 'Elvish Archdruid', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves', 'Imperious Perfect', 'Elvish Warmaster'], hand: ['Craterhoof Behemoth', "Kodama's Reach"] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Kogla, the Titan Ape', 'Solemn Simulacrum'] },
    good: won,
  },
  {
    id: 'C2-13', deck: 'Vihaan', against: 'Henzie', topic: 'combo', title: 'Vihaan with five Treasures, they are at seventeen with nothing untapped', turn: 7, life: [24, 17], landPlayed: true,
    expert: 'Keep the Treasures, turn them into 3/3s at combat and attack with everything.', why: 'They have haste as Assassins: fifteen and three from Vihaan is lethal, if none is spent on a spell first.',
    setup: (s) => { s.t = apply(s.t, { type: 'token_create', seat: 0, count: 5, def: predefinedTokenDef('Treasure')! }); },
    me: { battlefield: ['Mountain', 'Mountain', 'Swamp', 'Plains', 'Vihaan, Goldwaker'], hand: ['Goldspan Dragon', 'Grim Hireling'] },
    them: { battlefield: [...henzieLands, 'Protean Hulk', 'Kogla, the Titan Ape'] }, tapped: ['them:Protean Hulk', 'them:Kogla, the Titan Ape'],
    good: won,
  },
  {
    id: 'C2-14', deck: 'Kambal', against: 'Errant', topic: 'response', title: 'Swords to Plowshares on Blood Artist with Viscera Seer in play', turn: 6, active: 1, until: 'turn', life: [27, 25],
    expert: 'Sacrifice Blood Artist to Viscera Seer in response.', why: 'It is lost anyway: this way it drains one, scries, and stays in the graveyard, and exile would give no life for a creature without power.',
    me: { battlefield: ['Swamp', 'Swamp', 'Plains', 'Viscera Seer', 'Blood Artist', 'Kambal, Profiteering Mayor'], hand: ['Sanguine Bond'] },
    them: { battlefield: [...errantLands], hand: ['Swords to Plowshares', 'Island'] },
    they: [{ cast: 'Swords to Plowshares', targets: ['me:Blood Artist'] }],
    good: (r) => r.in('Blood Artist', 'graveyard') && r.on('Viscera Seer') && r.on('Kambal, Profiteering Mayor'),
  },
];
