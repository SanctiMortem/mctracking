import type { Position } from '../position';
import { at } from './politics';

/** Held-out decision tests with three opponents (see politics.ts). */
const YED = 'Yedora, Grave Gardener';
const GORO = 'Goro-Goro and Satoru';
const f = (n: number, land = 'Forest') => Array<string>(n).fill(land);
const base = { topic: 'politics' as const, turn: 25, landPlayed: true };

export const POSITIONS: Position[] = [
  {
    ...base, id: 'P-03', deck: 'Errant', against: 'Henzie', title: 'Blinding Angel takes away one combat', until: 'attack', life: [9, 28],
    expert: 'Attack the player with the lethal army (seat 2).', why: 'That player then skips the combat that would kill you; the other two cannot kill you next turn.',
    me: { battlefield: [...f(4, 'Plains'), ...f(2, 'Island'), 'Blinding Angel'] },
    them: { battlefield: [...f(3), ...f(2, 'Swamp'), 'Meren of Clan Nel Toth'] },
    others: [
      { deck: 'Yedora', life: 34, at: { battlefield: [...f(8), 'Rampaging Baloths', 'Avenger of Zendikar', 'Badgermole', YED] } },
      { deck: 'Goro-Goro', life: 19, at: { battlefield: [...f(3, 'Mountain'), ...f(2, 'Swamp'), 'Professional Face-Breaker'] } },
    ],
    good: (r) => at(r, 'Blinding Angel', 2),
  },
  {
    ...base, id: 'P-06', deck: 'Goro-Goro', against: 'Tyvar', title: 'Mistblade Shinobi and a borrowed-time giant', life: [27, 29],
    expert: 'Attack the player with Worldspine Wurm (seat 2) and return it to hand.', why: 'Nobody can block; the Wurm costs eleven to cast again, a Llanowar Elves costs one.',
    me: { battlefield: ['Command Tower', ...f(2, 'Island'), ...f(2, 'Mountain'), 'Mistblade Shinobi'] },
    them: { battlefield: [...f(5), 'Llanowar Elves', 'Elvish Mystic'] },
    others: [
      { deck: 'Atla', life: 37, at: { battlefield: [...f(4), 'Plains', 'Mountain', 'Worldspine Wurm'] } },
      { deck: 'Errant', life: 21, at: { battlefield: [...f(3, 'Plains'), ...f(2, 'Island'), 'Arcane Signet'] } },
    ],
    tapped: ['them:Llanowar Elves', 'them:Elvish Mystic', 'opp2:Worldspine Wurm'],
    good: (r) => at(r, 'Mistblade Shinobi', 2) && !r.on('Worldspine Wurm', 2),
  },
  {
    ...base, id: 'P-09', deck: 'Goro-Goro', against: 'Atla', title: 'A one-mana creature with haste and the commander out', life: [30, 32],
    expert: 'Cast Reinforced Ronin and attack the player without creatures (seat 3).', why: 'It connects there for certain and makes a 5/5 flyer; anywhere else it is blocked.',
    me: { battlefield: ['Command Tower', 'Mountain', 'Swamp', 'Island', GORO], hand: ['Reinforced Ronin'] },
    them: { battlefield: [...f(4), ...f(2, 'Mountain'), 'Vaultborn Tyrant', 'Mirror Entity'] },
    others: [
      { deck: 'Yedora', life: 35, at: { battlefield: [...f(6), 'Badgermole', 'Tireless Tracker'] } },
      { deck: 'Errant', life: 31, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Favorable Winds'] } },
    ],
    good: (r) => at(r, 'Reinforced Ronin', 3),
  },
  {
    ...base, id: 'P-12', deck: 'Errant', against: 'Yedora', title: 'Five life behind Magus of the Moat', until: 'attack', life: [5, 28],
    expert: 'Attack with Kang the Conqueror, at a player with no flyer or reach (seat 1 or 2).', why: 'No creature on the table that could hit back can attack past Magus, and the only blocker in the air belongs to seat 3.',
    me: { battlefield: [...f(4, 'Plains'), ...f(3, 'Island'), 'Magus of the Moat', 'Kang the Conqueror'] },
    them: { battlefield: [...f(8), 'Rampaging Baloths', 'Avenger of Zendikar'] },
    others: [
      { deck: 'Tyvar', life: 31, at: { battlefield: [...f(6), 'Champions of the Perfect', 'Elvish Archdruid', 'Imperious Perfect'] } },
      { deck: 'Henzie', life: 26, at: { battlefield: [...f(4), ...f(3, 'Swamp'), 'Birds of Paradise', 'Kogla, the Titan Ape'] } },
    ],
    good: (r) => at(r, 'Kang the Conqueror', 1) || at(r, 'Kang the Conqueror', 2),
  },
  {
    ...base, id: 'P-15', deck: 'Errant', against: 'Yedora', title: 'Swords to Plowshares and three giants', until: 'next', life: [24, 30],
    expert: 'Exile Blightsteel Colossus.', why: 'One hit from it knocks out any player at any life total and no block stops it; the other two take several turns.',
    me: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Watcher of the Spheres'], hand: ['Swords to Plowshares'] },
    them: { battlefield: [...f(12), 'Ulvenwald Hydra'] },
    others: [
      { deck: 'Henzie', life: 32, at: { battlefield: [...f(3), ...f(3, 'Swamp'), 'Treeshaker Chimera'] } },
      { deck: 'Atla', life: 22, at: { battlefield: [...f(4), 'Plains', 'Mountain', 'Elvish Piper', 'Blightsteel Colossus'] } },
    ],
    good: (r) => r.cast('Swords to Plowshares') && !r.on('Blightsteel Colossus', 3),
  },
  {
    ...base, id: 'P-18', deck: 'Henzie', against: 'Atla', title: 'Four life, two blockers, one removal spell', until: 'next', life: [4, 33],
    expert: 'Destroy Kang the Conqueror with Fell the Profane.', why: 'The two ground giants can each be blocked in their turn; four in the air cannot, and that is lethal.',
    me: { battlefield: [...f(2), ...f(3, 'Swamp'), 'Evercoat Ursine', 'Meren of Clan Nel Toth'], hand: ['Fell the Profane // Fell Mire'] },
    them: { battlefield: [...f(6), ...f(2, 'Mountain'), 'Greater Gargadon'] },
    others: [
      { deck: 'Yedora', life: 31, at: { battlefield: [...f(9), 'Ulvenwald Hydra'] } },
      { deck: 'Errant', life: 28, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Kang the Conqueror'] } },
    ],
    good: (r) => r.cast('Fell the Profane') && !r.on('Kang the Conqueror', 3),
  },
  {
    ...base, id: 'P-21', deck: 'Henzie', against: 'Yedora', title: 'Eight life, and seven in the air still to come', active: 1, life: [8, 30],
    expert: 'Block both attackers, the Mystic too.', why: 'The two players after this one have seven flying power that cannot be blocked, so two damage now is fatal before your next turn.',
    me: { battlefield: [...f(2), 'Swamp', 'Mountain', 'Evercoat Ursine', 'Elvish Mystic'] },
    them: { battlefield: [...f(5), 'Tireless Tracker', 'Lotus Cobra'] },
    others: [
      { deck: 'Goro-Goro', life: 30, at: { battlefield: [...f(4, 'Mountain'), ...f(2, 'Swamp'), 'Goldspan Dragon'] } },
      { deck: 'Errant', life: 28, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Linvala, Shield of Sea Gate'] } },
    ],
    they: [{ attack: ['Tireless Tracker', 'Lotus Cobra'] }],
    good: (r) => r.blocked('Tireless Tracker') && r.blocked('Lotus Cobra'),
  },
  {
    ...base, id: 'P-24', deck: 'Goro-Goro', against: 'Yedora', title: 'A sweeper the leader does not feel', life: [29, 30],
    expert: 'Keep Crux of Fate and add a creature (Goldspan Dragon, or the commander).', why: 'Avacyn makes the leader’s board indestructible, so the sweeper only removes everyone else’s blockers.',
    me: { battlefield: ['Command Tower', ...f(2, 'Mountain'), ...f(2, 'Swamp')], hand: ['Crux of Fate', 'Goldspan Dragon'] },
    them: { battlefield: [...f(5), 'Tireless Tracker', 'Badgermole'] },
    others: [
      { deck: 'Atla', life: 38, at: { battlefield: [...f(4), ...f(4, 'Plains'), 'Avacyn, Angel of Hope', 'Vaultborn Tyrant', 'Ilharg, the Raze-Boar'] } },
      { deck: 'Henzie', life: 27, at: { battlefield: [...f(3), ...f(2, 'Swamp'), 'Meren of Clan Nel Toth', 'Silverback Elder'] } },
    ],
    good: (r) => !r.cast('Crux of Fate') && r.castAnything(),
  },
];
