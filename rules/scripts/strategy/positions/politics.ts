import type { SeatId } from '@/game/types';
import type { Scene } from '../../judge-sim/scene';
import type { Played, Position } from '../position';

/** Decision tests with three opponents: whom to attack, whom to stop, who can be finished (docs/STRATEGY_COUNCIL.md). */
const YED = 'Yedora, Grave Gardener';
const f = (n: number, land = 'Forest') => Array<string>(n).fill(land);
const base = { topic: 'politics' as const, turn: 25, landPlayed: true };
/** This creature went for this seat. */
export const at = (r: Played, name: string, seat: SeatId) => r.attackedSeats.some((a) => a.name === name && a.seat === seat);
const out = (r: Played, seat: SeatId) => r.life(seat) <= 0 || !!r.s.t.players[seat].lost;
/** Combat damage my commander has dealt to a seat so far. */
const dealt = (name: string, seat: SeatId, n: number) => (s: Scene) => {
  const key = `0:${s.t.cards[s.find(name)].defId}`;
  s.t = { ...s.t, players: s.t.players.map((p, i) => (i === seat ? { ...p, commanderDamage: { ...p.commanderDamage, [key]: n } } : p)) };
};

/** My commander has been cast this many times already (two more mana each). */
const casts = (name: string, n: number) => (s: Scene) => {
  const def = s.t.cards[s.find(name)].defId;
  s.t = { ...s.t, players: s.t.players.map((p, i) => (i ? p : { ...p, commanderCasts: { ...p.commanderCasts, [def]: n } })) };
};

export const POSITIONS: Position[] = [
  // ── Whom to attack ──
  {
    ...base, id: 'P-01', deck: 'Henzie', against: 'Yedora', title: 'Three open players, one with the engines', until: 'attack', life: [36, 31],
    expert: 'Send Evercoat Ursine at the elf player (seat 2).', why: 'Nobody can block, and only the elf player has a board that will win the game.',
    me: { battlefield: ['Command Tower', ...f(3), ...f(2, 'Swamp'), 'Evercoat Ursine'] },
    them: { battlefield: f(4) }, theirHand: 2,
    others: [
      { deck: 'Tyvar', life: 38, hand: 6, at: { battlefield: [...f(6), ...f(2, 'Swamp'), 'The Great Henge', 'Elvish Archdruid', 'Priest of Titania', 'Beast Whisperer', 'Canopy Tactician'] } },
      { deck: 'Errant', life: 24, hand: 2, at: { battlefield: [...f(3, 'Plains'), ...f(2, 'Island'), 'Arcane Signet'] } },
    ],
    tapped: ['opp2:Elvish Archdruid', 'opp2:Priest of Titania', 'opp2:Beast Whisperer', 'opp2:Canopy Tactician'],
    good: (r) => r.onlyAt(2),
  },
  {
    ...base, id: 'P-02', deck: 'Goro-Goro', against: 'Henzie', title: 'A flyer, and one table seat with nothing in the air', until: 'attack', life: [34, 33],
    expert: 'Attack the elf player (seat 3) with Goldspan Dragon.', why: 'The other two have larger flyers untapped; the elves have neither flying nor reach.',
    me: { battlefield: ['Command Tower', ...f(3, 'Mountain'), ...f(2, 'Swamp'), 'Goldspan Dragon'] },
    them: { battlefield: [...f(3), ...f(3, 'Swamp'), 'Junji, the Midnight Sky'] },
    others: [
      { deck: 'Errant', life: 30, at: { battlefield: [...f(3, 'Plains'), ...f(4, 'Island'), 'Windreader Sphinx'] } },
      { deck: 'Tyvar', life: 35, at: { battlefield: [...f(5), 'Swamp', 'Imperious Perfect', 'Beast Whisperer', 'Elvish Warmaster'] } },
    ],
    good: (r) => at(r, 'Goldspan Dragon', 3),
  },
  {
    ...base, id: 'P-04', deck: 'Yedora', against: 'Tyvar', title: 'Sixteen commander damage already on one player', until: 'attack', life: [30, 14],
    expert: 'Attack the player at 33 life who has taken sixteen from Yedora (seat 3).', why: 'Five more commander damage knocks that player out now; nobody else dies.',
    me: { battlefield: [...f(7), YED] },
    them: { battlefield: [...f(4), 'Llanowar Visionary'] }, tapped: ['them:Llanowar Visionary'],
    others: [
      { deck: 'Goro-Goro', life: 22, at: { battlefield: [...f(3, 'Mountain'), ...f(2, 'Swamp'), 'Arcane Signet'] } },
      { deck: 'Atla', life: 33, at: { battlefield: [...f(3), ...f(2, 'Plains'), ...f(2, 'Mountain'), 'Sol Ring'] } },
    ],
    setup: dealt(YED, 3, 16),
    good: (r) => at(r, YED, 3),
  },
  {
    ...base, id: 'P-05', deck: 'Henzie', against: 'Errant', title: 'Kogla destroys something of whoever it attacks', life: [32, 22],
    expert: 'Attack the player with Defense of the Heart (seat 3) and destroy it.', why: 'It triggers in their next upkeep against three creatures and brings out two giants; the others offer a mana rock or nothing.',
    me: { battlefield: ['Command Tower', ...f(4), ...f(2, 'Mountain'), 'Kogla, the Titan Ape', 'Elvish Mystic', 'Birds of Paradise'] },
    them: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island')] },
    others: [
      { deck: 'Goro-Goro', life: 27, at: { battlefield: [...f(4, 'Mountain'), 'Swamp', 'Arcane Signet'] } },
      { deck: 'Atla', life: 36, at: { battlefield: [...f(4), ...f(2, 'Plains'), 'Mountain', 'Defense of the Heart'] } },
    ],
    good: (r) => at(r, 'Kogla, the Titan Ape', 3) && !r.on('Defense of the Heart', 3),
  },
  {
    ...base, id: 'P-07', deck: 'Tyvar', against: 'Yedora', title: 'Menace and vigilance: one player has a single blocker', until: 'attack', life: [30, 33],
    expert: 'Attack the player with one untapped creature (seat 2) with Abomination of Llanowar.', why: 'One creature cannot block it, the other two players have pairs that would kill it, and it stays untapped.',
    me: { battlefield: [...f(4), ...f(2, 'Swamp'), 'Abomination of Llanowar', 'Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic'] },
    them: { battlefield: [...f(6), 'Rampaging Baloths', 'Badgermole'] },
    others: [
      { deck: 'Henzie', life: 35, at: { battlefield: [...f(3), ...f(3, 'Swamp'), 'Treeshaker Chimera'] } },
      { deck: 'Atla', life: 31, at: { battlefield: [...f(4), ...f(2, 'Plains'), ...f(2, 'Mountain'), 'Vaultborn Tyrant', 'Ilharg, the Raze-Boar'] } },
    ],
    good: (r) => at(r, 'Abomination of Llanowar', 2),
  },
  {
    ...base, id: 'P-08', deck: 'Errant', against: 'Tyvar', title: 'The crippled player or the one who is winning', until: 'attack', life: [36, 15],
    expert: 'Send the flyers at the Yedora player (seat 2).', why: 'Ten in the air more than halves the leader, whose board kills somebody every turn; the player at fifteen has two lands, does not die and threatens no one.',
    me: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Kang the Conqueror', 'Empyrean Eagle', 'Warden of Evos Isle'] },
    them: { battlefield: f(2) }, theirHand: 1,
    others: [
      { deck: 'Yedora', life: 18, hand: 5, at: { battlefield: [...f(9), 'Rampaging Baloths', 'Avenger of Zendikar', 'Tireless Tracker', YED] } },
      { deck: 'Goro-Goro', life: 29, hand: 3, at: { battlefield: [...f(3, 'Mountain'), ...f(2, 'Swamp'), 'Goldspan Dragon'] } },
    ],
    good: (r) => r.onlyAt(2),
  },
  // ── Attack or stay home ──
  {
    ...base, id: 'P-10', deck: 'Yedora', against: 'Henzie', title: 'One big blocker and three attackers to come', until: 'attack', life: [10, 30],
    expert: 'Keep Rampaging Baloths home.', why: 'It can block one attacker in each of the three turns; tapped, those attackers deal thirteen to a player at ten.',
    me: { battlefield: [...f(6), 'Rampaging Baloths'] },
    them: { battlefield: [...f(3), ...f(3, 'Swamp'), 'Kethek, Crucible Goliath'] },
    others: [
      { deck: 'Atla', life: 34, at: { battlefield: [...f(3), ...f(3, 'Mountain'), 'Urabrask the Hidden'] } },
      { deck: 'Goro-Goro', life: 33, at: { battlefield: [...f(3, 'Swamp'), ...f(3, 'Island'), 'Fallen Shinobi'] } },
    ],
    tapped: ['opp3:Fallen Shinobi'],
    setup: casts(YED, 1),
    good: (r) => !r.attacked(),
  },
  {
    ...base, id: 'P-11', deck: 'Goro-Goro', against: 'Yedora', title: 'A creature with haste and one open player', life: [36, 34],
    expert: 'Cast The Balrog of Moria before combat and attack the player without creatures (seat 2).', why: 'Eight damage for nothing: that player cannot block, and holding it back wins nothing.',
    me: { battlefield: ['Command Tower', ...f(3, 'Mountain'), ...f(3, 'Swamp')], hand: ['The Balrog of Moria'] },
    them: { battlefield: [...f(8), 'Ulvenwald Hydra'] },
    others: [
      { deck: 'Errant', life: 32, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Reconnaissance Mission'] } },
      { deck: 'Atla', life: 30, at: { battlefield: [...f(4), ...f(3, 'Plains'), 'Mountain', 'Apex Altisaur'] } },
    ],
    good: (r) => at(r, 'The Balrog of Moria', 2),
  },
  {
    ...base, id: 'P-13', deck: 'Goro-Goro', against: 'Errant', title: 'Ragavan on turn two', until: 'attack', turn: 5, life: [40, 40],
    expert: 'Attack the player without a creature (seat 3).', why: 'A Treasure and a card for free; either of the other two has a blocker that stops it.',
    me: { battlefield: ['Mountain', 'Swamp', 'Ragavan, Nimble Pilferer'] },
    them: { battlefield: ['Plains', 'Island', 'Spectacular Spider-Man'] },
    others: [
      { deck: 'Henzie', at: { battlefield: ['Forest', 'Fanatic of Rhonas'] } },
      { deck: 'Yedora', at: { battlefield: ['Forest', 'Emerald Medallion'] } },
    ],
    good: (r) => at(r, 'Ragavan, Nimble Pilferer', 3),
  },
  // ── Whose permanent to remove ──
  {
    ...base, id: 'P-14', deck: 'Henzie', against: 'Yedora', title: "Assassin's Trophy: the biggest body or the lock", until: 'next', life: [33, 30],
    expert: 'Destroy Vorinclex, Voice of Hunger.', why: 'It keeps the lands of all three opponents tapped and doubles its own player’s mana; the others are only creatures.',
    me: { battlefield: ['Command Tower', ...f(3), ...f(2, 'Swamp'), 'Meren of Clan Nel Toth'], hand: ["Assassin's Trophy"] },
    them: { battlefield: [...f(8), 'Ulvenwald Hydra'] },
    others: [
      { deck: 'Atla', life: 31, at: { battlefield: [...f(5), ...f(2, 'Plains'), 'Mountain', 'Vorinclex, Voice of Hunger'] } },
      { deck: 'Errant', life: 35, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Watcher of the Spheres', 'Air Nomad Legacy'] } },
    ],
    good: (r) => r.cast("Assassin's Trophy") && !r.on('Vorinclex, Voice of Hunger', 2),
  },
  {
    ...base, id: 'P-16', deck: 'Goro-Goro', against: 'Tyvar', title: 'Lightning Bolt with elves across the table', until: 'next', life: [31, 34],
    expert: 'Bolt Ezuri, Renegade Leader.', why: 'Seven elves attack, Copperhorn Scout untaps the mana elves, and ten mana gives them all +6/+6 and trample: that kills a player next turn.',
    me: { battlefield: ['Command Tower', ...f(2, 'Mountain'), ...f(2, 'Swamp')], hand: ['Lightning Bolt'] },
    them: { battlefield: [...f(6), 'Ezuri, Renegade Leader', 'Llanowar Elves', 'Fyndhorn Elves', 'Elvish Mystic', 'Boreal Druid', 'Beast Whisperer', 'Copperhorn Scout'] },
    others: [
      { deck: 'Henzie', life: 33, at: { battlefield: [...f(3), 'Swamp', 'Mountain', 'Birds of Paradise', 'Bloom Tender'] } },
      { deck: 'Errant', life: 30, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island'), 'Spectral Sailor', 'Warden of Evos Isle'] } },
    ],
    good: (r) => r.cast('Lightning Bolt') && !r.on('Ezuri, Renegade Leader', 1),
  },
  {
    ...base, id: 'P-17', deck: 'Atla', against: 'Goro-Goro', title: "Nature's Claim: two mana rocks and half a combo", until: 'next', life: [30, 32],
    expert: 'Destroy Staff of Domination.', why: 'With Elvish Archdruid tapping for seven it makes endless mana and draws the whole deck next turn; a Sol Ring only makes two mana.',
    me: { battlefield: [...f(3), 'Plains', 'Mountain'], hand: ["Nature's Claim"] },
    them: { battlefield: [...f(3, 'Mountain'), 'Swamp', 'Sol Ring'] },
    others: [
      { deck: 'Errant', life: 34, at: { battlefield: [...f(3, 'Plains'), ...f(2, 'Island'), 'Arcane Signet'] } },
      { deck: 'Tyvar', life: 33, at: { battlefield: [...f(5), 'Swamp', 'Staff of Domination', 'Elvish Archdruid', 'Llanowar Elves', 'Elvish Mystic', 'Fyndhorn Elves', 'Quirion Ranger', 'Boreal Druid', 'Arbor Elf'] } },
    ],
    tapped: ['opp3:Elvish Archdruid', 'opp3:Staff of Domination'],
    good: (r) => r.cast("Nature's Claim") && !r.on('Staff of Domination', 3),
  },
  // ── Finish a player ──
  {
    ...base, id: 'P-19', deck: 'Henzie', against: 'Yedora', title: 'Two attackers, one player at seven', until: 'attack', life: [28, 36],
    expert: 'Send both creatures at the player at seven life (seat 2).', why: 'Eight damage and no blockers: that player and their Dragon leave the game. Spread out or sent elsewhere it kills nobody.',
    me: { battlefield: ['Command Tower', ...f(2, 'Swamp'), ...f(3, 'Mountain'), 'Kethek, Crucible Goliath', 'Kardur, Doomscourge'] },
    them: { battlefield: [...f(8), 'Tireless Tracker', 'Rampaging Baloths'] }, tapped: ['them:Tireless Tracker', 'them:Rampaging Baloths', 'opp2:Terror of the Peaks'],
    others: [
      { deck: 'Goro-Goro', life: 7, at: { battlefield: [...f(4, 'Mountain'), ...f(2, 'Swamp'), 'Terror of the Peaks'] } },
      { deck: 'Errant', life: 25, at: { battlefield: [...f(3, 'Plains'), ...f(3, 'Island')] } },
    ],
    good: (r) => at(r, 'Kethek, Crucible Goliath', 2) && at(r, 'Kardur, Doomscourge', 2),
  },
  {
    ...base, id: 'P-20', deck: 'Yedora', against: 'Goro-Goro', title: 'Two players within reach at once', life: [26, 5],
    expert: 'Yedora attacks one of the two low players and Rampaging Baloths the other.', why: 'Each attacker kills by itself and neither player can block, so two opponents leave in one combat.',
    me: { battlefield: [...f(7), YED, 'Rampaging Baloths'] },
    them: { battlefield: [...f(4, 'Mountain'), ...f(2, 'Swamp'), 'Karlach, Fury of Avernus'] }, tapped: ['them:Karlach, Fury of Avernus'],
    others: [
      { deck: 'Tyvar', life: 38, at: { battlefield: [...f(6), 'Dwynen, Gilt-Leaf Daen', 'Canopy Tactician'] } },
      { deck: 'Errant', life: 5, at: { battlefield: [...f(3, 'Plains'), ...f(4, 'Island'), 'Reconnaissance Mission'] } },
    ],
    good: (r) => out(r, 1) && out(r, 3),
  },
  // ── Blocks ──
  {
    ...base, id: 'P-22', deck: 'Tyvar', against: 'Yedora', title: 'High life: the mana engines do not block', active: 1, life: [31, 30],
    expert: 'Take six.', why: 'At 31 life nothing on the table comes near killing you this turn cycle, and the Baloths would eat a mana engine for nothing.',
    me: { battlefield: [...f(4), 'Swamp', 'Priest of Titania', 'Elvish Archdruid'] },
    them: { battlefield: [...f(6), 'Rampaging Baloths'] },
    others: [
      { deck: 'Henzie', life: 32, at: { battlefield: [...f(3), ...f(2, 'Swamp'), 'Meren of Clan Nel Toth'] } },
      { deck: 'Errant', life: 30, at: { battlefield: [...f(3, 'Plains'), ...f(2, 'Island'), 'Watcher of the Spheres'] } },
    ],
    they: [{ attack: ['Rampaging Baloths'] }],
    // (Read as the blocks are declared: the engine stops after them, before the damage, 509.4.)
    good: (r) => r.blocks.length === 0 && r.did.some((d) => /block with which creatures/i.test(d.question ?? '')),
  },
  // ── Sweeper or develop ──
  {
    ...base, id: 'P-23', deck: 'Atla', against: 'Errant', title: 'One player has the whole board', life: [17, 30],
    expert: 'Cast Wrath of God.', why: 'The elf player loses eight creatures and you lose none; Atla into that board buys nothing before the elves attack.',
    me: { battlefield: ['Command Tower', ...f(2), 'Plains', 'Mountain'], hand: ['Wrath of God'] },
    them: { battlefield: [...f(3, 'Plains'), ...f(2, 'Island'), 'Spectral Sailor'] },
    others: [
      { deck: 'Tyvar', life: 40, at: { battlefield: [...f(6), 'Swamp', 'Imperious Perfect', 'Elvish Archdruid', 'Dwynen, Gilt-Leaf Daen', 'Beast Whisperer', 'Priest of Titania', 'Elvish Warmaster', 'Llanowar Elves', 'Marwyn, the Nurturer'] } },
      { deck: 'Henzie', life: 26, at: { battlefield: [...f(3), 'Swamp', 'Mountain', 'Birds of Paradise'] } },
    ],
    good: (r) => r.cast('Wrath of God'),
  },
];
