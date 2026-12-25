import type { Played, Position } from '../position';

/** Round 2, sequencing: ordinary turns of decks the computer was never tuned on (docs/STRATEGY_COUNCIL.md). */
const n = (name: string, k: number) => Array<string>(k).fill(name);
const counters = (r: Played, name: string) => Math.max(0, ...r.s.t.players[0].zones.battlefield.filter((i) => r.s.name(i) === name).map((i) => r.s.t.cards[i].counters?.['+1/+1'] ?? 0));
const theirCreatures = (r: Played) => r.s.t.players[1].zones.battlefield.filter((i) => /Creature/.test(r.s.t.defs[r.s.t.cards[i].defId]?.typeLine ?? '')).length;

export const POSITIONS: Position[] = [
  {
    id: 'S2-01', deck: 'Kaalia', against: 'Henzie', topic: 'sequencing', title: 'Arcane Signet and Night\'s Whisper with three lands', turn: 3, landPlayed: true,
    expert: 'Cast Arcane Signet with the two lands that make no black, then Night\'s Whisper with the Swamp and the Signet.', why: 'Both fit this turn in that order only.',
    me: { battlefield: ['Swamp', 'Plains', 'Clifftop Retreat'], hand: ['Night\'s Whisper', 'Arcane Signet', 'Rune-Scarred Demon', 'Balefire Dragon'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Elvish Mystic'] },
    good: (r) => r.cast('Arcane Signet') && r.cast('Night\'s Whisper'),
  },
  {
    id: 'S2-02', deck: 'Kaalia', against: 'Henzie', topic: 'sequencing', title: 'Kaalia, Lightning Greaves and a dragon with six lands', turn: 6, landPlayed: true,
    expert: 'Cast Kaalia and the Greaves, equip, attack and put Balefire Dragon in.', why: 'Kaalia with haste brings a seven-mana dragon this turn, before they can answer the commander.',
    me: { battlefield: ['Swamp', 'Plains', 'Mountain', 'Clifftop Retreat', 'Blood Crypt', 'Nomad Outpost'], hand: ['Night\'s Whisper', 'Balefire Dragon', 'Lightning Greaves'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Forest', 'Solemn Simulacrum'] },
    good: (r) => r.attacked('Kaalia of the Vast') && r.on('Balefire Dragon'),
  },
  {
    id: 'S2-03', deck: 'Beorn', against: 'Errant', topic: 'sequencing', title: 'Nature\'s Lore and Priest of Titania on turn three', turn: 3,
    expert: 'Land, Nature\'s Lore for a Forest, then Priest of Titania with the new Forest.', why: 'The land comes in untapped, so both fit; the Priest first leaves the Lore in hand.',
    me: { battlefield: n('Forest', 2), hand: ['Forest', 'Priest of Titania', 'Nature\'s Lore', 'Kogla, the Titan Ape'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower'] },
    good: (r) => r.cast('Nature\'s Lore') && r.cast('Priest of Titania'),
  },
  {
    id: 'S2-04', deck: 'Beorn', against: 'Errant', topic: 'sequencing', title: 'Rishkar\'s Expertise with Beorn out', turn: 7,
    expert: 'Cast Rishkar\'s Expertise and put a creature down with its free spell.', why: 'Six cards and a free four- or five-drop beat any creature paid for with the same mana.',
    // (Corrected after the blind run: with Beorn still in the command zone, casting Beorn first and drawing six next turn was as good; the free spell is an answer, not a cast, so the check counts permanents.)
    me: { battlefield: [...n('Forest', 6), 'Beorn the Fierce'], hand: ['Beast Whisperer', 'Priest of Titania', 'Forest', 'Rishkar\'s Expertise'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Plains', 'Island', 'Empyrean Eagle'] },
    good: (r) => r.cast('Rishkar\'s Expertise') && r.s.t.players[0].zones.battlefield.length > 8,
  },
  {
    id: 'S2-05', deck: 'Voja', against: 'Errant', topic: 'sequencing', title: 'Two one-mana elves, Priest of Titania and Elvish Archdruid', turn: 4, landPlayed: true,
    expert: 'Cast both elves with the Forests, then tap the Priest for three and cast the Archdruid.', why: 'The Priest makes one more mana for each elf cast before it is tapped, so all three fit.',
    me: { battlefield: [...n('Forest', 2), 'Priest of Titania'], hand: ['Elvish Archdruid', 'Elvish Mystic', 'Fyndhorn Elves', 'Craterhoof Behemoth'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Plains'] },
    good: (r) => r.on('Elvish Archdruid') && r.on('Elvish Mystic') && r.on('Fyndhorn Elves'),
  },
  {
    id: 'S2-06', deck: 'Voja', against: 'Henzie', topic: 'sequencing', title: 'Voja ready to attack, two elves in hand', turn: 7, landPlayed: true,
    expert: 'Cast both elves, then attack with Voja.', why: 'The attack puts a counter on every creature for each elf, so elves cast afterwards miss it.',
    me: { battlefield: [...n('Forest', 3), 'Plains', 'Voja, Jaws of the Conclave'], hand: ['Elvish Archdruid', 'Elvish Mystic'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Solemn Simulacrum'] },
    good: (r) => r.attacked('Voja, Jaws of the Conclave') && counters(r, 'Elvish Mystic') >= 2 && counters(r, 'Elvish Archdruid') >= 2,
  },
  {
    id: 'S2-07', deck: 'Skullbriar', against: 'Errant', topic: 'sequencing', title: 'Hardened Scales and Fangs of Kalonia before Skullbriar attacks', turn: 4, landPlayed: true,
    expert: 'Hardened Scales, then Fangs of Kalonia on Skullbriar, then attack.', why: 'With the Scales first both steps of the Fangs give one more, and all of it hits this turn.',
    me: { battlefield: [...n('Forest', 2), 'Swamp', 'Skullbriar, the Walking Grave'], hand: ['Fangs of Kalonia', 'Hardened Scales'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Arcane Signet'] },
    counters: { 'me:Skullbriar, the Walking Grave': { '+1/+1': 2 } },
    good: (r) => r.before('Hardened Scales', 'Fangs of Kalonia') && r.attacked('Skullbriar, the Walking Grave') && r.life(1) <= 30,
  },
  {
    id: 'S2-08', deck: 'Skullbriar', against: 'Errant', topic: 'land', title: 'Third land: a tapped one or a Swamp, with Mind Stone in hand', turn: 3,
    expert: 'Temple of Malady, and Mind Stone with the two untapped lands.', why: 'The third mana buys nothing this turn, and next turn the Swamp lets all the mana be used.',
    me: { battlefield: ['Forest', 'Swamp', 'Skullbriar, the Walking Grave'], hand: ['Swamp', 'Temple of Malady', 'Mind Stone', 'Harmonize'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower'] },
    good: (r) => r.land('Temple of Malady') && r.cast('Mind Stone'),
  },
  {
    id: 'S2-09', deck: 'Hearthhull', against: 'Errant', topic: 'land', title: 'Lotus Cobra and a fetch land with three lands out', turn: 4,
    expert: 'Cast Lotus Cobra first, then play and use the fetch land and cast Oracle of Mul Daya (or the commander) with the mana.', why: 'The fetch land makes two extra mana with the Cobra out, so a four-drop fits as well.',
    // (Corrected after the blind run: with Tireless Tracker in hand instead of the Oracle, Tracker first for two Clues was as good.)
    me: { battlefield: ['Forest', 'Forest', 'Mountain'], hand: ['Verdant Catacombs', 'Lotus Cobra', 'Oracle of Mul Daya'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Plains'] },
    good: (r) => r.before('Lotus Cobra', 'Verdant Catacombs') && (r.cast('Oracle of Mul Daya') || r.on('Hearthhull, the Worldseed')),
  },
  {
    id: 'S2-10', deck: 'Tuvasa', against: 'Henzie', topic: 'sequencing', title: 'Herald of the Pantheon and Enchantress\'s Presence with four lands', turn: 4, landPlayed: true,
    expert: 'Herald first, then Enchantress\'s Presence for one less.', why: 'Both fit this turn in that order only, and every later enchantment is cheaper and draws.',
    me: { battlefield: ['Forest', 'Forest', 'Plains', 'Island'], hand: ['Enchantress\'s Presence', 'Herald of the Pantheon', 'Sigil of the Empty Throne'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower'] },
    good: (r) => r.cast('Herald of the Pantheon') && r.cast('Enchantress\'s Presence'),
  },
  {
    id: 'S2-11', deck: 'Fynn', against: 'Errant', topic: 'hold', title: 'Ohran Frostfang with one mana over: Snakeskin Veil or a one-drop', turn: 8, landPlayed: true, until: 'next',
    expert: 'Cast Ohran Frostfang and keep the last Forest for Snakeskin Veil.', why: 'They have white mana up and Vorinclex wins the game if it lives; a 1/2 adds next to nothing.',
    me: { battlefield: [...n('Forest', 6), 'Vorinclex, Monstrous Raider', 'Fynn, the Fangbearer'], hand: ['Narnam Renegade', 'Ohran Frostfang', 'Snakeskin Veil'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Plains', 'Watcher of the Spheres'], hand: ['Swords to Plowshares'] },
    they: [{ cast: 'Swords to Plowshares', targets: ['me:Vorinclex, Monstrous Raider'] }],
    good: (r) => r.cast('Ohran Frostfang') && r.on('Vorinclex, Monstrous Raider'),
  },
  {
    id: 'S2-12', deck: 'Kaalia', against: 'Henzie', topic: 'sequencing', title: 'Damn and Kaalia with eight lands, their board full', turn: 8, landPlayed: true,
    expert: 'Damn for the whole board first, then Kaalia on the empty table.', why: 'They have five creatures and I have none; Kaalia cast first would die with them.',
    me: { battlefield: [...n('Swamp', 2), ...n('Plains', 3), ...n('Mountain', 2), 'Nomad Outpost'], hand: ['Damn', 'Rune-Scarred Demon'] },
    them: { battlefield: ['Forest', 'Swamp', 'Taiga', 'Command Tower', 'Forest', 'Kokusho, the Evening Star', 'Kogla, the Titan Ape', 'Hivespine Wolverine', 'Meren of Clan Nel Toth', 'Inferno Titan'] },
    good: (r) => theirCreatures(r) === 0 && r.on('Kaalia of the Vast'),
  },
  {
    id: 'S2-13', deck: 'Marisi', against: 'Errant', topic: 'sequencing', title: 'Three lands and an attacker that makes a Treasure, commander costs four', turn: 4, landPlayed: true,
    expert: 'Attack first, then cast Marisi after combat with the Treasure.', why: 'The attack can\'t be blocked and pays the fourth mana; a Signet before combat leaves the commander a turn late.',
    me: { battlefield: ['Forest', 'Mountain', 'Plains', 'Professional Face-Breaker', 'Soltari Foot Soldier'], hand: ['Arcane Signet', 'Akroma\'s Will'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Plains'] },
    good: (r) => r.attacked() && r.on('Marisi, Breaker of the Coil'),
  },
  {
    id: 'S2-14', deck: 'Galadriel', against: 'Errant', topic: 'hold', title: 'Restoration Angel and Mana Drain with four lands', turn: 5, landPlayed: true, until: 'next',
    expert: 'Pass with all lands open; the Angel comes down in their turn if there is nothing to counter.', why: 'The Angel has flash: waiting keeps the counterspell open and shows nothing.',
    me: { battlefield: ['Forest', 'Plains', 'Island', 'Island', 'Wood Elves'], hand: ['Restoration Angel', 'Mana Drain'] },
    them: { battlefield: ['Island', 'Plains', 'Command Tower', 'Plains', 'Watcher of the Spheres'] },
    good: (r) => { const i = r.castAt('Restoration Angel'); return i >= 0 && r.did[i].turn > r.did[0].turn; },
  },
];
