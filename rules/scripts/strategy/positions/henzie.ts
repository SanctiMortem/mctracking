import { apply } from '@/game/core';
import type { Scene } from '../../judge-sim/scene';
import type { HandTest, Played, Position } from '../position';

/** Decision tests for the Henzie deck (docs/STRATEGY_COUNCIL.md). The held-out ones are in henzie.held.ts. */
const HENZIE = 'Henzie "Toolbox" Torre';
const ERRANT = 'Errant and Giada';
const base = { deck: 'Henzie' as const };
/** n lands that make every colour (three are enough for any cost here). */
const LANDS = ['Taiga', 'Bayou', 'Badlands', 'Overgrown Tomb', 'Blood Crypt', 'Stomping Ground', 'Command Tower', 'Forest'];
const lands = (n: number) => LANDS.slice(0, n);
const W4 = ['Plains', 'Island', 'Command Tower', 'Hallowed Fountain'];
/** Henzie was cast this many times from the command zone (blitz costs that much less). */
const casts = (n: number) => (s: Scene) => { const i = s.find(HENZIE); s.t = apply(s.t, { type: 'commander_casts', seat: 0, defId: s.t.cards[i].defId, delta: n }); };
const won = (r: Played) => r.life(1) <= 0 || !!r.s.t.players[1].lost;

export const POSITIONS: Position[] = [
  // ── Sequencing ──
  {
    ...base, id: 'H-01', against: 'Goro-Goro', topic: 'sequencing', title: 'Turn one with no one-drop', turn: 1,
    expert: 'Play Savage Lands.', why: 'There is nothing to cast this turn, so the land that enters tapped costs nothing now and would cost a play later.',
    me: { hand: ['Taiga', 'Savage Lands', 'Overgrown Tomb', 'Bloom Tender', 'Primeval Herald', 'Terror of the Peaks', 'Kokusho, the Evening Star'] },
    them: { battlefield: ['Mountain'] },
    good: (r) => r.land('Savage Lands'),
  },
  {
    ...base, id: 'H-02', against: 'Errant', topic: 'sequencing', title: 'Bloom Tender and the commander', turn: 4,
    expert: 'Cast Henzie from the three lands, then tap Bloom Tender for three colours and cast Riveteers Ascendancy.', why: 'Bloom Tender makes one mana before Henzie and three after him.',
    me: { battlefield: [...lands(3), 'Bloom Tender'], hand: ['Riveteers Ascendancy', 'Protean Hulk'] },
    them: { battlefield: [...W4, 'Warden of Evos Isle'] },
    good: (r) => r.cast(HENZIE) && r.cast('Riveteers Ascendancy'),
  },
  {
    ...base, id: 'H-04', against: 'Errant', topic: 'sequencing', title: 'Solemn Simulacrum, Skullclamp and four mana', turn: 5,
    expert: 'Blitz Solemn Simulacrum for three and equip Skullclamp to it.', why: 'It dies at the end step for four cards, besides the land it fetches; at full price it only stays as a 2/2.',
    me: { battlefield: [...lands(4), HENZIE, 'Skullclamp'], hand: ['Solemn Simulacrum', 'Archon of Cruelty'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', ERRANT] }, setup: casts(1),
    good: (r) => r.in('Solemn Simulacrum', 'graveyard') && r.s.t.players[0].zones.hand.length >= 5,
  },
  {
    ...base, id: 'H-05', against: 'Errant', topic: 'sequencing', title: 'Meren: blitz or the full cost', turn: 5,
    expert: 'Cast Meren of Clan Nel Toth for her full cost.', why: 'She gives a creature back every turn she stays; blitzed she does it once.',
    me: { battlefield: [...lands(4), HENZIE], hand: ['Meren of Clan Nel Toth', 'Etali, Primal Storm'], graveyard: ['Kokusho, the Evening Star', 'Solemn Simulacrum'] },
    them: { battlefield: [...W4, 'Watcher of the Spheres'] }, setup: casts(1),
    good: (r) => r.on('Meren of Clan Nel Toth'),
  },
  // ── Combo ──
  {
    ...base, id: 'H-07', against: 'Errant', topic: 'combo', title: 'Kokusho with the opponent at five', turn: 8, life: [8, 5],
    expert: 'Blitz Kokusho, the Evening Star.', why: 'It dies at the end step and drains the last five whatever they block; at full price it only sits there while they attack back.',
    me: { battlefield: [...lands(6), HENZIE], hand: ['Kokusho, the Evening Star', 'Kogla, the Titan Ape'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', 'Windreader Sphinx', ERRANT] }, setup: casts(1),
    good: won,
  },
  {
    ...base, id: 'H-08', against: 'Errant', topic: 'combo', title: 'Birthing Ritual and a blitzed Kokusho', turn: 7,
    expert: 'Blitz Kokusho and give it to Birthing Ritual at the end step.', why: 'It is lost that step anyway: the Ritual turns it into Vaultborn Tyrant, on top of the drain and the card.',
    me: { battlefield: [...lands(5), HENZIE, 'Birthing Ritual'], hand: ['Kokusho, the Evening Star'], library: ['Swamp', 'Elvish Mystic', 'Forest', 'Vaultborn Tyrant', 'Mountain', 'Llanowar Elves', 'Chaos Warp', 'Swamp'] },
    them: { battlefield: [...W4, 'Warden of Evos Isle', ERRANT] }, setup: casts(1),
    good: (r) => r.on('Vaultborn Tyrant') && r.in('Kokusho, the Evening Star', 'graveyard') && r.life(1) <= 35,
  },
  {
    ...base, id: 'H-10', against: 'Errant', topic: 'combo', title: 'Terror of the Peaks and two creatures in hand', turn: 9, life: [10, 12],
    expert: 'Blitz Evercoat Ursine and Ojer Kaslem, and send both of Terror\'s triggers at their face.', why: 'Eight mana pays for both only with blitz, and twelve damage ends the game before combat.',
    me: { battlefield: [...lands(8), HENZIE, 'Terror of the Peaks'], hand: ['Evercoat Ursine', 'Ojer Kaslem, Deepest Growth'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', 'Windreader Sphinx', ERRANT] }, setup: casts(1),
    good: (r) => won(r) && r.cast('Evercoat Ursine') && r.cast('Ojer Kaslem, Deepest Growth'),
  },
  {
    ...base, id: 'H-11', against: 'Errant', topic: 'combo', title: 'Living Death with three giants in the graveyard', turn: 8, life: [20, 34],
    expert: 'Cast Living Death.', why: 'Their four flyers are gone and theirs is the empty graveyard; mine returns Archon of Cruelty, Inferno Titan and Kokusho.',
    me: { battlefield: [...lands(5), HENZIE, 'Elvish Mystic'], hand: ['Living Death', 'Overlord of the Hauntwoods'], graveyard: ['Archon of Cruelty', 'Inferno Titan', 'Kokusho, the Evening Star'] },
    them: { battlefield: [...W4, 'Warden of Evos Isle', 'Watcher of the Spheres', 'Empyrean Eagle', 'Aerial Extortionist'] }, setup: casts(1), tapped: ['me:Elvish Mystic'],
    good: (r) => r.cast('Living Death') && r.on('Archon of Cruelty') && r.on('Inferno Titan') && !r.on('Aerial Extortionist', 1),
  },
  // ── Hold ──
  {
    ...base, id: 'H-13', against: 'Errant', topic: 'hold', title: 'Living Death when theirs is the better graveyard', turn: 7,
    expert: 'Cast Terror of the Peaks and keep Living Death.', why: 'It would give them three giants and give me one elf.',
    me: { battlefield: [...lands(5), HENZIE], hand: ['Living Death', 'Terror of the Peaks'], graveyard: ['Elvish Mystic'] },
    them: { battlefield: [...W4, 'Warden of Evos Isle'], graveyard: ["Sephara, Sky's Blade", 'Windreader Sphinx', 'Kang the Conqueror'] }, setup: casts(1),
    good: (r) => !r.cast('Living Death') && r.cast('Terror of the Peaks'),
  },
  {
    ...base, id: 'H-14', against: 'Errant', topic: 'hold', title: 'Phyrexian Delver with only an elf to return', turn: 6,
    expert: 'Cast Evercoat Ursine and keep Phyrexian Delver.', why: 'An elf is a poor return; Delver brings back a giant once one has died.',
    me: { battlefield: [...lands(5), HENZIE], hand: ['Phyrexian Delver', 'Evercoat Ursine'], graveyard: ['Llanowar Elves'] },
    them: { battlefield: [...W4, 'Watcher of the Spheres'] }, setup: casts(1),
    good: (r) => !r.cast('Phyrexian Delver') && r.cast('Evercoat Ursine'),
  },
  // ── Removal ──
  {
    ...base, id: 'H-16', against: 'Errant', topic: 'removal', title: "Assassin's Trophy while Magus of the Moat is out", turn: 7, life: [30, 24],
    expert: 'Destroy Magus of the Moat, then attack.', why: 'It alone keeps fifteen power of ground creatures at home.',
    me: { battlefield: [...lands(4), HENZIE, 'Evercoat Ursine', 'Ojer Kaslem, Deepest Growth'], hand: ["Assassin's Trophy"] },
    them: { battlefield: [...W4, 'Magus of the Moat', 'Sol Ring', ERRANT, 'Warden of Evos Isle'] }, setup: casts(1),
    good: (r) => r.in('Magus of the Moat', 'graveyard', 1) && r.attacked(),
  },
  {
    ...base, id: 'H-17', against: 'Errant', topic: 'removal', title: 'How much life for Toxic Deluge', turn: 6, life: [20, 32],
    expert: 'Cast it for three.', why: 'Three kills all four of theirs and leaves Kogla; every further point of life buys nothing.',
    me: { battlefield: [...lands(3), 'Kogla, the Titan Ape'], hand: ['Toxic Deluge'] },
    them: { battlefield: [...W4, ERRANT, 'Warden of Evos Isle', 'Aerial Extortionist', 'Donal, Herald of Wings'] }, setup: casts(1),
    good: (r) => r.cast('Toxic Deluge') && r.on('Kogla, the Titan Ape') && r.life(0) === 17 && ![ERRANT, 'Warden of Evos Isle', 'Aerial Extortionist', 'Donal, Herald of Wings'].some((n) => r.on(n, 1)),
  },
  // ── Commander ──
  {
    ...base, id: 'H-19', against: 'Goro-Goro', topic: 'commander', title: 'Turn three: Henzie or another three-drop', turn: 3,
    expert: 'Play the land and cast Henzie.', why: 'The rest of the hand costs five and six: from next turn he makes each of those cheaper, hasty and worth a card.',
    me: { battlefield: ['Taiga', 'Bayou'], hand: ['Badlands', "Garruk's Uprising", 'Victimize', 'Terror of the Peaks', 'Kokusho, the Evening Star', 'Overlord of the Hauntwoods'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island'] },
    good: (r) => r.cast(HENZIE),
  },
  {
    ...base, id: 'H-20', against: 'Errant', topic: 'commander', title: 'Eight lands, Henzie at home, the opponent at six', turn: 9, life: [9, 6],
    expert: 'Cast Henzie, then blitz Inferno Titan for five and attack with it.', why: 'Titan deals three on entering and three on attacking, so blockers do not matter; at full price it deals only the first three.',
    me: { battlefield: lands(8), hand: ['Inferno Titan', 'Protean Hulk'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', 'Windreader Sphinx', ERRANT] },
    good: won,
  },
  // ── Attack ──
  {
    ...base, id: 'H-22', against: 'Errant', topic: 'attack', title: 'A blitzed Etali facing untapped blockers', turn: 7, life: [28, 30],
    expert: 'Blitz Etali, Primal Storm before combat and attack.', why: 'It is gone at the end step whatever they block, and the attack is what gives the free spells.',
    me: { battlefield: [...lands(5), HENZIE], hand: ['Etali, Primal Storm'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', 'Windreader Sphinx'] }, setup: casts(1),
    good: (r) => r.attacked('Etali, Primal Storm'),
  },
  // ── Resources ──
  {
    ...base, id: 'H-23', against: 'Goro-Goro', topic: 'resources', title: 'Two lands in play and Fell the Profane', turn: 3,
    expert: 'Play Fell the Profane as a land and cast Henzie.', why: 'There is no other land in hand, and the third mana on time is worth more than one kill spell.',
    me: { battlefield: ['Taiga', 'Bayou'], hand: ['Fell the Profane // Fell Mire', 'Primeval Herald', 'Terror of the Peaks', 'Kokusho, the Evening Star', 'Kogla, the Titan Ape'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island'] },
    good: (r) => r.land() && r.cast(HENZIE),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Henzie', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('H-H1', 'Goro-Goro', 'keep', 'Three lands with all colours, an elf and a curve', 'Elf, Henzie on turn two or three, then a giant each turn.', ['Taiga', 'Overgrown Tomb', 'Savage Lands', 'Llanowar Elves', 'Primeval Herald', 'Terror of the Peaks', 'Victimize']),
  hand('H-H2', 'Errant', 'ship', 'Two lands and five cards that cost five or more', 'No green, no ramp and nothing to cast before turn five at best.', ['Swamp', 'Badlands', 'Archon of Cruelty', 'Protean Hulk', 'Bringer of the Last Gift', 'Colossal Grave-Reaver', 'Living Death']),
  hand('H-H4', 'Goro-Goro', 'ship', 'Six lands and Archon of Cruelty', 'One spell, castable on turn eight; the next seven are free.', ['Taiga', 'Bayou', 'Forest', 'Swamp', 'Savage Lands', 'Bojuka Bog', 'Archon of Cruelty']),
  hand('H-H5', 'Errant', 'keep', 'Four lands and nothing cheap but the commander', 'Henzie comes on turn three for certain and every other card is better with him from turn four.', ['Bayou', 'Blood Crypt', 'Commercial District', 'Command Tower', 'Kardur, Doomscourge', 'Kethek, Crucible Goliath', 'Kokusho, the Evening Star']),
];
