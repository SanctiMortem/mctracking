import { apply } from '@/game/core';
import type { Scene } from '../../judge-sim/scene';
import type { HandTest, Played, Position } from '../position';

/** The held-out decision tests for the Henzie deck: not to be read while tuning the computer. */
const HENZIE = 'Henzie "Toolbox" Torre';
const ERRANT = 'Errant and Giada';
const base = { deck: 'Henzie' as const };
/** n lands that make every colour (three are enough for any cost here). */
const LANDS = ['Taiga', 'Bayou', 'Badlands', 'Overgrown Tomb', 'Blood Crypt', 'Stomping Ground', 'Command Tower', 'Forest'];
const lands = (n: number) => LANDS.slice(0, n);
const W4 = ['Plains', 'Island', 'Command Tower', 'Hallowed Fountain'];
/** Henzie was cast this many times from the command zone (blitz costs that much less). */
const casts = (n: number) => (s: Scene) => { const i = s.find(HENZIE); s.t = apply(s.t, { type: 'commander_casts', seat: 0, defId: s.t.cards[i].defId, delta: n }); };

export const POSITIONS: Position[] = [
  {
    ...base, id: 'H-03', against: 'Errant', topic: 'sequencing', title: 'Fanatic of Rhonas and two five-drops with five lands', turn: 6,
    expert: 'Cast the first from the lands, then tap Fanatic of Rhonas for four and cast the second.', why: 'With a big creature in play Fanatic makes four mana instead of one, so both come down this turn.',
    me: { battlefield: [...lands(5), HENZIE, 'Fanatic of Rhonas'], hand: ['Evercoat Ursine', 'Ojer Kaslem, Deepest Growth'] },
    them: { battlefield: [...W4, 'Warden of Evos Isle'] }, setup: casts(1),
    good: (r) => r.cast('Evercoat Ursine') && r.cast('Ojer Kaslem, Deepest Growth'),
  },
  {
    ...base, id: 'H-06', against: 'Errant', topic: 'sequencing', title: 'Chaos Defiler and Victimize with seven mana', turn: 8,
    expert: 'Blitz Chaos Defiler, then sacrifice it to Victimize for Archon of Cruelty and Vaultborn Tyrant.', why: 'Defiler is lost at the end step anyway, and its death destroys a second permanent; Henzie stays.',
    me: { battlefield: [...lands(7), HENZIE], hand: ['Victimize', 'Chaos Defiler'], graveyard: ['Archon of Cruelty', 'Vaultborn Tyrant'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', 'Warden of Evos Isle', ERRANT, 'Favorable Winds'] }, setup: casts(1),
    good: (r) => r.cast('Chaos Defiler') && r.on('Archon of Cruelty') && r.on('Vaultborn Tyrant') && r.on(HENZIE),
  },
  {
    ...base, id: 'H-09', against: 'Errant', topic: 'combo', title: 'Birthing Pod and Noxious Gearhulk with six lands', turn: 8, life: [26, 34],
    expert: 'Blitz Noxious Gearhulk, attack, then sacrifice it to Birthing Pod (two life) for a seven-drop.', why: 'The body is lost at the end step anyway, so the Pod turns it into a giant that stays; Henzie is not the one to feed it.',
    me: { battlefield: [...lands(6), HENZIE, 'Birthing Pod'], hand: ['Noxious Gearhulk'] },
    them: { battlefield: [...W4, 'Kang the Conqueror', ERRANT] }, setup: casts(1),
    good: (r) => r.used('Birthing Pod') && r.on(HENZIE) && ['Protean Hulk', 'Vaultborn Tyrant', 'Treeshaker Chimera'].some((n) => r.on(n)),
  },
  {
    ...base, id: 'H-12', against: 'Errant', topic: 'hold', title: 'Victimize with two elves in the graveyard', turn: 5,
    expert: 'Cast Primeval Herald and keep Victimize.', why: 'It would trade a real creature for two elves; in two turns there are giants to return.',
    me: { battlefield: [...lands(4), HENZIE], hand: ['Victimize', 'Primeval Herald', 'Inferno Titan'], graveyard: ['Llanowar Elves', 'Fyndhorn Elves'] },
    them: { battlefield: [...W4, 'Watcher of the Spheres'] }, setup: casts(1),
    good: (r) => !r.cast('Victimize') && r.cast('Primeval Herald'),
  },
  {
    ...base, id: 'H-15', against: 'Errant', topic: 'removal', title: 'No mana left, one blocker, nine power against nine life', turn: 8, life: [12, 9],
    expert: 'Cast Deadly Rollick for nothing on Heliod and attack with both.', why: 'With Henzie out it is free, and without a blocker nine damage wins.',
    me: { battlefield: [...lands(5), HENZIE, 'Evercoat Ursine'], hand: ['Deadly Rollick'] },
    them: { battlefield: [...W4, 'Heliod, the Radiant Dawn', 'Kang the Conqueror'] }, setup: casts(1), tapped: [...lands(5).map((l) => `me:${l}`), 'them:Kang the Conqueror'],
    good: (r) => r.cast('Deadly Rollick') && r.chose('Heliod, the Radiant Dawn') && (r.life(1) <= 0 || !!r.s.t.players[1].lost),
  },
  {
    ...base, id: 'H-18', against: 'Errant', topic: 'removal', title: "Will of the Abzan against Sephara", turn: 8, life: [22, 38],
    expert: 'Choose both: they sacrifice Sephara and Archon of Cruelty comes back.', why: 'Henzie is out, so one card takes their best creature, then a second one, and leaves a 6/6 flyer.',
    me: { battlefield: [...lands(4), HENZIE], hand: ['Will of the Abzan'], graveyard: ['Archon of Cruelty', 'Elvish Mystic'] },
    them: { battlefield: [...W4, "Sephara, Sky's Blade", 'Warden of Evos Isle', ERRANT] }, setup: casts(1),
    good: (r) => r.cast('Will of the Abzan') && r.on('Archon of Cruelty') && r.in("Sephara, Sky's Blade", 'graveyard', 1),
  },
  {
    ...base, id: 'H-21', against: 'Errant', topic: 'attack', title: 'Ilharg in play, Archon of Cruelty in hand', turn: 7, life: [25, 36],
    expert: 'Attack with Ilharg and put Archon of Cruelty in attacking.', why: 'Six mana cannot cast Archon, and the attack brings it in for nothing, with its entering trigger, and gives it back to hand.',
    me: { battlefield: [...lands(6), 'Ilharg, the Raze-Boar'], hand: ['Archon of Cruelty'] },
    them: { battlefield: [...W4, 'Warden of Evos Isle', 'Watcher of the Spheres'] },
    good: (r) => r.attacked('Ilharg, the Raze-Boar') && r.chose('Archon of Cruelty') && r.life(1) <= 27,
  },
  {
    ...base, id: 'H-24', against: 'Errant', topic: 'resources', title: 'Eight cards in hand on turn two', turn: 2, landPlayed: true,
    expert: 'Discard Archon of Cruelty.', why: 'Victimize and Phyrexian Delver bring it back far sooner than eight mana casts it, and every other card is needed.',
    me: { battlefield: ['Taiga', 'Bayou'], hand: ['Savage Lands', 'Badlands', 'Elvish Mystic', 'Primeval Herald', 'Victimize', 'Phyrexian Delver', 'Kardur, Doomscourge', 'Archon of Cruelty'] }, tapped: ['me:Taiga', 'me:Bayou'],
    them: { battlefield: ['Plains', 'Island'] },
    good: (r) => r.in('Archon of Cruelty', 'graveyard'),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Henzie', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('H-H3', 'Goro-Goro', 'keep', 'Two lands and three cheap mana creatures', 'Both lands make green, the creatures give the rest, and Henzie comes on turn two or three.', ['Taiga', 'Overgrown Tomb', 'Ignoble Hierarch', 'Bloom Tender', 'Fanatic of Rhonas', 'Skullclamp', 'Terror of the Peaks']),
  hand('H-H6', 'Errant', 'ship', 'Three black lands and a green hand', 'No land here makes green or red: neither the bird, nor Henzie, nor anything else can be cast.', ['Swamp', 'Swamp', 'Bojuka Bog', 'Birds of Paradise', 'Ojer Kaslem, Deepest Growth', 'Kogla, the Titan Ape', 'Evercoat Ursine']),
];
