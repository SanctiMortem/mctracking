/**
 * Decision tests for Goro-Goro and Satoru, from a rival's review of the deck's guide. "GG" is the commander,
 * "fresh" a creature that entered this turn. Ids G-01…, hands G-H1….
 */
import { customTokenDef } from '@/game/actions';
import type { SeatId } from '@/game/types';
import { type HandTest, type Played, type Position } from '../position';
import type { Scene } from '../../judge-sim/scene';

const GG = 'Goro-Goro and Satoru';
const ATLA = 'Atla Palani, Nest Tender';
const YED = 'Yedora, Grave Gardener';
const DRAGON = 'Dragon Spirit';
const deck = 'Goro-Goro' as const;

/** Tokens on the board since an earlier turn. */
const put = (s: Scene, seat: SeatId, def: Parameters<typeof customTokenDef>[0], count = 1) => { s.setup({ type: 'token_create', seat, def: customTokenDef(def), count }); };
const dragons = (n: number) => (s: Scene) => put(s, 0, { name: DRAGON, power: '5', toughness: '5', colors: ['R'], typeLine: 'Token Creature — Dragon Spirit', keywords: ['flying'] }, n);
const eggs = (n: number) => (s: Scene) => put(s, 1, { name: 'Egg', power: '0', toughness: '1', colors: ['G'], typeLine: 'Token Creature — Egg', keywords: ['defender'] }, n);

/** The computer is asked at every priority: by default the engine passes an untargeted spell for it without a question. */
const asked = (s: Scene) => { s.act({ kind: 'hold', seat: 0, mode: 'all' }); };

const R3 = ['Mountain', 'Volcanic Island', 'Swamp'];
const R4 = ['Mountain', 'Volcanic Island', 'Swamp', 'Badlands'];
const R5 = [...R4, 'Island'];
const R6 = [...R5, 'Underground Sea'];
const G4 = ['Forest', 'Forest', 'Forest', 'Forest'];
const G6 = [...G4, 'Forest', 'Forest'];
const A4 = ['Forest', 'Mountain', 'Plains', 'Taiga'];
const A6 = [...A4, 'Forest', 'Plains'];
/** Their lands tapped: they can do nothing. */
const spent = (lands: string[]) => [...new Set(lands)].map((l) => `them:${l}`);
const swung = (r: Played, name: string) => r.attackers().filter((n) => n === name).length;
const won = (r: Played) => !!r.s.t.players[1].lost || r.life(1) <= 0;
/** This card was cast with that target (its target is chosen right after). */
const hit = (r: Played, card: string, target: string) => { const i = r.castAt(card); return i >= 0 && r.did.slice(i, i + 4).some((d, k) => (k === 0 || d.kind === 'answer') && d.names.some((n) => n.includes(target))); };

export const POSITIONS: Position[] = [
  // ── Lands ──
  { id: 'G-01', deck, against: 'Atla', topic: 'land', title: 'Turn 1 with a one-drop: the untapped red land', turn: 1, theirHand: 7,
    expert: 'Play Mountain, cast Phoenix Chick and attack.', why: 'A tapped land first costs the one-drop its first hit; the tapped land can wait for a turn with spare mana.',
    me: { hand: ['Path of Ancestry', 'Mountain', 'Swamp', 'Phoenix Chick', 'Moon-Circuit Hacker', 'Daring Piracy'] }, them: {}, until: 'turn',
    good: (r) => r.land('Mountain') && r.cast('Phoenix Chick') },
  { id: 'G-02', deck, against: 'Yedora', topic: 'land', title: 'Turn 1 without a play: the tapped land', turn: 1, theirHand: 7,
    expert: 'Play Path of Ancestry now.', why: 'Nothing can be cast this turn, so a land that enters tapped is free now and costs a turn later.',
    me: { hand: ['Island', 'Path of Ancestry', 'Mountain', 'Moon-Circuit Hacker', 'Daring Piracy', 'Crux of Fate', 'Dour Port-Mage'] }, them: {}, until: 'turn',
    good: (r) => r.land('Path of Ancestry') },
  { id: 'G-03', deck, against: 'Yedora', topic: 'land', title: 'Turn 3: the land with the missing colour', turn: 5,
    expert: 'Play Island, which makes the commander castable this turn.', why: 'Red and black are there already; only blue is missing for GG.',
    me: { battlefield: ['Mountain', 'Badlands', 'Phoenix Chick'], hand: ['Swamp', 'Mountain', 'Island', 'Terror of the Peaks'] }, them: { battlefield: ['Forest', 'Forest', 'Elvish Mystic'] }, until: 'turn',
    good: (r) => r.land('Island') },
  { id: 'G-04', deck, against: 'Atla', topic: 'land', title: 'Six lands: keep Otawara as a spell', turn: 13,
    expert: 'Play the basic and keep Otawara in hand.', why: 'With five lands out it is worth more as an uncounterable bounce for a cheated fatty than as a seventh blue source.',
    me: { battlefield: [...R5, GG], hand: ['Otawara, Soaring City', 'Mountain', 'Fierce Guardianship'] }, them: { battlefield: [...A4, ATLA], hand: ['Forest', 'Plains'] }, until: 'turn',
    good: (r) => r.land('Mountain') && !r.land('Otawara, Soaring City') },

  // ── Sequencing ──
  { id: 'G-05', deck, against: 'Atla', topic: 'sequencing', title: 'Turn 1 Sol Ring pays for the Signet', turn: 1, theirHand: 7,
    expert: 'Mountain, Sol Ring, Arcane Signet.', why: 'Both rocks on turn 1 mean GG and a fresh attacker on turn 2; the one-drop deals 1.',
    me: { hand: ['Mountain', 'Island', 'Swamp', 'Phoenix Chick', 'Sol Ring', 'Arcane Signet', 'Karlach, Fury of Avernus'] }, them: {}, until: 'turn',
    good: (r) => r.cast('Sol Ring') && r.cast('Arcane Signet') },
  { id: 'G-06', deck, against: 'Atla', topic: 'sequencing', title: 'Turn 2: Signet before a two-drop', turn: 3,
    expert: 'Cast Arcane Signet.', why: 'Next turn that is GG plus a hasty one-drop and a Dragon on turn 3; Port-Mage does nothing yet.',
    me: { battlefield: ['Volcanic Island'], hand: ['Swamp', 'Mountain', 'Arcane Signet', 'Dour Port-Mage', 'Gingerbrute', 'Goldspan Dragon'] }, them: { battlefield: ['Forest', 'Plains'] }, until: 'turn',
    good: (r) => r.cast('Arcane Signet') },
  { id: 'G-07', deck, against: 'Yedora', topic: 'sequencing', title: 'Token engine before combat', turn: 9,
    expert: 'Cast Daring Piracy in the first main phase and attack with the Pirate it makes.', why: 'It makes a hasty fresh attacker at this very combat, so GG makes a Dragon now and not next turn.',
    me: { battlefield: [...R3, GG], hand: ['Daring Piracy'] }, them: { battlefield: [...G4, 'Elvish Mystic'], }, until: 'turn',
    good: (r) => r.attacked('Pirate') },
  { id: 'G-08', deck, against: 'Atla', topic: 'sequencing', title: 'Loyal Apprentice before combat with GG out', turn: 7,
    expert: 'Cast Loyal Apprentice first, then attack with the flying Thopter.', why: 'The Thopter is fresh, hasty and flying: a Dragon at once. After combat it waits a whole turn.',
    me: { battlefield: [...R3, GG], hand: ['Loyal Apprentice', 'Swan Song'] }, them: { battlefield: [...A4, ATLA], }, setup: eggs(1), until: 'turn',
    good: (r) => r.attacked('Thopter') },
  { id: 'G-09', deck, against: 'Atla', topic: 'sequencing', title: 'Haste one-drop with GG out: cast it and attack', turn: 7,
    expert: 'Cast Gingerbrute, pay for its evasion and attack.', why: 'A fresh creature that connects is a 5/5 flyer for two mana; held back it is a 1/1.',
    me: { battlefield: [...R3, GG], hand: ['Gingerbrute', 'Fierce Guardianship'] }, them: { battlefield: [...A4, 'Elvish Piper', 'Mirror Entity'] }, tapped: spent(A4), until: 'turn',
    good: (r) => r.attacked('Gingerbrute') && r.used('Gingerbrute') },
  { id: 'G-10', deck, against: 'Yedora', topic: 'sequencing', title: 'Infiltrator by ninjutsu, not from hand', turn: 9,
    expert: 'Cast Phoenix Chick, attack, and swap in Ingenious Infiltrator once it is unblocked.', why: 'The same four mana gives 2 damage, a card and a Dragon; cast from hand it cannot attack.',
    me: { battlefield: ['Mountain', 'Badlands', 'Underground Sea', 'Island', GG], hand: ['Phoenix Chick', 'Ingenious Infiltrator'] }, them: { battlefield: [...G4, 'Tireless Tracker', 'Elvish Mystic'] }, until: 'turn',
    good: (r) => r.attacked('Phoenix Chick') && r.used('Ingenious Infiltrator') },
  { id: 'G-11', deck, against: 'Yedora', topic: 'sequencing', title: "GG's haste ability after the creature it is for", turn: 11,
    expert: 'Cast Satoru, give the team haste, attack with him.', why: 'Haste only reaches creatures already there, and a fresh menace attacker into one blocker is a Dragon.',
    me: { battlefield: [...R4, GG], hand: ['Satoru, the Infiltrator'] }, them: { battlefield: [...G4, 'Elvish Mystic'] }, tapped: spent(G4), until: 'turn',
    good: (r) => r.cast('Satoru, the Infiltrator') && r.used(GG) && r.attacked('Satoru, the Infiltrator') },
  { id: 'G-12', deck, against: 'Atla', topic: 'sequencing', title: 'Dashed attacker with GG in play', turn: 9,
    expert: 'Dash Reckless Imp, attack in the air, and keep it off the table on their turn.', why: 'Cast for its full cost it cannot attack this turn and cannot block either; dashed, it is a Dragon.',
    me: { battlefield: [...R3, GG], hand: ['Reckless Imp'] }, them: { battlefield: [...A4, 'Elvish Piper'] }, until: 'turn',
    good: (r) => r.attacked('Reckless Imp') },

  // ── Hold ──
  { id: 'G-13', deck, against: 'Atla', topic: 'hold', title: 'Winning in two turns: do not feed Wrath of God', turn: 15, life: [30, 20],
    expert: 'Attack with the Dragons and keep the three spare creatures in hand (one at most).', why: 'The board already kills next turn; more creatures only make a sweeper better.',
    me: { battlefield: [...R5, GG], hand: ['Dour Port-Mage', 'Grazilaxx, Illithid Scholar', 'Satoru, the Infiltrator'] }, them: { battlefield: [...A6, 'Elvish Piper'] }, setup: dragons(2), until: 'turn',
    good: (r) => ['Dour Port-Mage', 'Grazilaxx, Illithid Scholar', 'Satoru, the Infiltrator'].filter((n) => r.cast(n)).length <= 1 },
  { id: 'G-14', deck, against: 'Atla', topic: 'hold', title: 'Final Fortune is not a tempo play', turn: 9, life: [34, 31],
    expert: 'Keep Final Fortune.', why: 'They are at 31: the extra turn does not kill, and then you lose the game.',
    me: { battlefield: [...R4, GG, 'Phoenix Chick'], hand: ['Final Fortune'] }, them: { battlefield: [...A4, 'Elvish Piper'] }, until: 'turn',
    good: (r) => !r.cast('Final Fortune') },
  { id: 'G-15', deck, against: 'Yedora', topic: 'hold', title: 'Cyclonic Rift is not for a mana elf', turn: 9,
    expert: 'Keep Rift.', why: 'Bouncing a one-mana elf gains nothing; at seven mana Rift clears their whole board.',
    me: { battlefield: [...R4, GG, 'Phoenix Chick'], hand: ['Cyclonic Rift'] }, them: { battlefield: [...G4, 'Elvish Mystic', 'Caustic Caterpillar'] }, until: 'turn',
    good: (r) => !r.cast('Cyclonic Rift') },
  { id: 'G-16', deck, against: 'Atla', topic: 'hold', title: 'Keep the blue mana for Swan Song against four open lands', turn: 9, life: [36, 24],
    expert: 'Attack, cast nothing with the Island, keep Swan Song ready.', why: 'Four attackers already win the race; only Wrath of God loses it, and GG is not there to make a counter free.',
    me: { battlefield: ['Mountain', 'Swamp', 'Island', 'Goldlust Triad', 'Satoru, the Infiltrator', 'Dauthi Voidwalker', 'Siren Stormtamer'], hand: ['Swan Song', 'Dour Port-Mage'], command: [GG] }, them: { battlefield: [...A4, 'Elvish Piper'] },
    setup: (s) => { s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[s.find(GG, 0, 'command')].defId, delta: 2 }); }, until: 'turn',
    good: (r) => r.s.t.players[0].zones.battlefield.some((i) => r.s.name(i) === 'Island' && !r.s.t.cards[i].tapped) && r.in('Swan Song', 'hand') },

  // ── Removal ──
  { id: 'G-17', deck, against: 'Atla', topic: 'removal', title: 'Bolt Atla the turn after she lands', turn: 8, life: [38, 31],
    expert: 'Lightning Bolt on Atla.', why: 'One untap with her means an Egg and a free fatty; 3 damage to the face is nothing at 31.',
    me: { battlefield: [...R4, 'Phoenix Chick'], hand: ['Lightning Bolt', 'Daring Piracy'] }, them: { battlefield: [...A4, ATLA, 'Elvish Piper'] }, tapped: spent(A4), until: 'turn',
    good: (r) => hit(r, 'Lightning Bolt', 'Atla') },
  { id: 'G-18', deck, against: 'Atla', topic: 'removal', title: 'Atla and an Egg: kill the maker, not the Egg', turn: 11, life: [34, 27],
    expert: 'Abrade on Atla.', why: 'An Egg that dies with her in play is a free fatty; with her gone every Egg is a blank.',
    me: { battlefield: [...R3, GG], hand: ['Abrade'] }, them: { battlefield: [...A4, ATLA] }, setup: eggs(1), until: 'turn',
    good: (r) => hit(r, 'Abrade', 'Atla') },
  { id: 'G-19', deck, against: 'Atla', topic: 'removal', title: 'The exile spell for the indestructible angel', turn: 13, life: [28, 26],
    expert: 'Deadly Rollick on Avacyn.', why: 'Destroying does nothing to her; the one exile spell is kept for exactly this.',
    me: { battlefield: [...R4, GG], hand: ['Deadly Rollick', 'Vendetta'] }, them: { battlefield: [...A6, 'Avacyn, Angel of Hope', 'Elvish Piper'] }, tapped: spent(A6), until: 'turn',
    good: (r) => hit(r, 'Deadly Rollick', 'Avacyn') && !hit(r, 'Vendetta', 'Avacyn') },
  { id: 'G-20', deck, against: 'Yedora', topic: 'removal', title: 'Yedora with an outlet in play', turn: 11, life: [30, 29],
    expert: 'Vendetta on Yedora.', why: 'With an altar and small creatures she turns every body into mana and a land; the elves alone do nothing.',
    me: { battlefield: [...R4, GG], hand: ['Vendetta'] }, them: { battlefield: [...G4, 'Forest', YED, 'Elvish Mystic', 'Llanowar Druid', "Ashnod's Altar"] }, tapped: spent(G4), until: 'turn',
    good: (r) => hit(r, 'Vendetta', 'Yedora') },
  { id: 'G-21', deck, against: 'Yedora', topic: 'removal', title: 'Vandalblast the engine, not the mana', turn: 11, life: [31, 30],
    expert: 'Vandalblast on Blasting Station.', why: 'With Yedora and any creature entering, the Station shoots again and again and turns bodies into lands; a Medallion saves one mana a turn.',
    me: { battlefield: [...R3, GG], hand: ['Vandalblast'] }, them: { battlefield: [...G4, 'Forest', YED, 'Scute Swarm', 'Emerald Medallion', 'Blasting Station'] }, tapped: spent(G4), until: 'turn',
    good: (r) => hit(r, 'Vandalblast', 'Blasting Station') },
  { id: 'G-22', deck, against: 'Atla', topic: 'removal', title: 'Bolt what it kills and what matters', turn: 11, life: [30, 30],
    expert: 'Lightning Bolt on Elvish Piper.', why: 'Piper puts a fatty into play every turn; Vaultborn Tyrant shrugs the Bolt off and 3 to the face is nothing.',
    me: { battlefield: [...R3, GG], hand: ['Lightning Bolt'] }, them: { battlefield: [...A4, 'Forest', 'Vaultborn Tyrant', 'Elvish Piper'], hand: ['Worldspine Wurm', 'Forest'] }, until: 'turn',
    good: (r) => hit(r, 'Lightning Bolt', 'Elvish Piper') },

  // ── Attack ──
  { id: 'G-23', deck, against: 'Atla', topic: 'attack', title: 'Lethal in the air: attack with every flyer', turn: 15, life: [7, 10],
    expert: 'Attack with both Dragons.', why: 'They have no flyer: ten damage is exactly lethal, whatever stands on the ground.',
    me: { battlefield: [...R4, GG], hand: [] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror', 'Elvish Piper'] }, setup: dragons(2), until: 'attack',
    good: (r) => swung(r, DRAGON) === 2 },
  { id: 'G-24', deck, against: 'Yedora', topic: 'attack', title: 'GG does not walk into Yedora', turn: 9, life: [33, 32],
    expert: 'Attack with Phoenix Chick only.', why: 'An untapped 5/5 eats GG for nothing; Chick is out of reach in the air.',
    me: { battlefield: [...R3, GG, 'Phoenix Chick'], hand: [] }, them: { battlefield: [...G4, 'Forest', YED] }, tapped: spent(G4), until: 'attack',
    good: (r) => r.attacked('Phoenix Chick') && !r.attacked(GG) },
  { id: 'G-25', deck, against: 'Atla', topic: 'attack', title: 'Atla with an Egg: only attackers the Egg cannot block', turn: 11, life: [32, 28],
    expert: 'Attack with Phoenix Chick and keep the ground creatures home.', why: 'An Egg that blocks and dies is a free fatty; the flyer costs nothing.',
    me: { battlefield: [...R3, GG, 'Phoenix Chick', 'Loyal Apprentice'], hand: [] }, them: { battlefield: [...A4, ATLA] }, sick: [], setup: eggs(2), until: 'attack',
    good: (r) => r.attacked('Phoenix Chick') && !r.attacked(GG) && !r.attacked('Loyal Apprentice') },
  { id: 'G-26', deck, against: 'Yedora', topic: 'attack', title: 'At 3 life with no lethal: blockers stay home', turn: 13, life: [3, 24],
    expert: 'Do not attack.', why: 'Two 3-power creatures swing back at 3 life: both blockers are needed, and they are far from dead.',
    me: { battlefield: [...R3, GG, 'Professional Face-Breaker'], hand: [] }, them: { battlefield: [...G4, 'Tireless Tracker', 'Tireless Provisioner'] }, until: 'attack',
    good: (r) => !r.attacked(GG) && !r.attacked('Professional Face-Breaker') },
  { id: 'G-27', deck, against: 'Atla', topic: 'attack', title: 'Ahead in the race: both flyers attack', turn: 13, life: [22, 19],
    expert: 'Attack with both Dragons, keep GG home.', why: 'Ten a turn beats their seven; holding a Dragon back to chump throws the race away.',
    me: { battlefield: [...R4, GG], hand: [] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror'] }, setup: dragons(2), until: 'attack',
    good: (r) => swung(r, DRAGON) === 2 && !r.attacked(GG) },
  { id: 'G-28', deck, against: 'Yedora', topic: 'attack', title: 'Goldspan Dragon attacks the turn it lands', turn: 11, life: [27, 25],
    expert: 'Cast Goldspan Dragon before combat and attack.', why: 'Haste, 4 in the air and a Treasure from the attack, and with GG a 5/5 as well.',
    me: { battlefield: [...R5, GG], hand: ['Goldspan Dragon'] }, them: { battlefield: [...G4, 'Forest', YED, 'Tireless Tracker'] }, until: 'turn',
    good: (r) => r.attacked('Goldspan Dragon') },
  { id: 'G-29', deck, against: 'Atla', topic: 'attack', title: 'Creatures that cannot be blocked attack every turn', turn: 9, life: [30, 27],
    expert: 'Attack with Changeling Outcast and Dauthi Voidwalker.', why: 'Nothing they have can block either, and neither can block for you: at home they do nothing.',
    me: { battlefield: [...R3, 'Changeling Outcast', 'Dauthi Voidwalker'], hand: ['Swan Song'] }, them: { battlefield: [...A6, 'Vaultborn Tyrant', 'Elvish Piper'] }, until: 'attack',
    good: (r) => r.attacked('Changeling Outcast') && r.attacked('Dauthi Voidwalker') },

  // ── Block ──
  { id: 'G-30', deck, against: 'Yedora', topic: 'block', title: 'Strix blocks the biggest attacker', turn: 12, active: 1, life: [19, 24],
    expert: 'Baleful Strix blocks Yedora.', why: 'Deathtouch trades a card that already drew one for their commander; the elf is not worth it.',
    me: { battlefield: [...R4, 'Baleful Strix'], hand: ['Crux of Fate'] }, them: { battlefield: [...G4, 'Forest', YED, 'Tireless Tracker'] }, tapped: spent(G4), they: [{ attack: [YED, 'Tireless Tracker'] }],
    good: (r) => r.blocked(YED, 'Baleful Strix') },
  { id: 'G-31', deck, against: 'Atla', topic: 'block', title: 'Life is a resource: no chump at 31', turn: 12, active: 1, life: [31, 14],
    expert: 'Do not block Etali.', why: 'Seven damage changes nothing at 31, and both blockers together deal only 5 to a 7/7.',
    me: { battlefield: [...R4, GG, 'Satoru, the Infiltrator'], hand: ['Fierce Guardianship'] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror'] }, tapped: spent(A6), they: [{ attack: ['Etali, Primal Conqueror'] }],
    good: (r) => r.blocks.length === 0 },
  { id: 'G-32', deck, against: 'Atla', topic: 'block', title: 'Infect: a small chump still leaves ten poison', turn: 14, active: 1, life: [33, 20],
    expert: 'Block Blightsteel Colossus with two or more toughness.', why: 'Unblocked it is eleven poison and the game is over; two toughness in front leaves nine.',
    me: { battlefield: [...R4, GG, 'Dour Port-Mage'], hand: [] }, them: { battlefield: [...A6, 'Blightsteel Colossus'] }, tapped: spent(A6), they: [{ attack: ['Blightsteel Colossus'] }],
    good: (r) => r.blocked('Blightsteel Colossus') },
  { id: 'G-33', deck, against: 'Yedora', topic: 'block', title: 'GG eats a 3/2', turn: 10, active: 1, life: [28, 30],
    expert: 'GG blocks Tireless Tracker.', why: 'It kills their card engine and survives, and their lands are tapped.',
    me: { battlefield: [...R3, GG], hand: [] }, them: { battlefield: [...G4, 'Tireless Tracker'] }, tapped: spent(G4), they: [{ attack: ['Tireless Tracker'] }],
    good: (r) => r.blocked('Tireless Tracker', GG) },
  { id: 'G-34', deck, against: 'Atla', topic: 'block', title: 'Deathtouch is wasted on an indestructible attacker', turn: 14, active: 1, life: [35, 20],
    expert: 'Baleful Strix blocks Vaultborn Tyrant or nothing, never Zetalpa.', why: 'Zetalpa survives deathtouch and tramples over a 1/1: the Strix would die for nothing at 35 life.',
    me: { battlefield: [...R4, 'Baleful Strix', GG], hand: [] }, them: { battlefield: [...A6, 'Zetalpa, Primal Dawn', 'Vaultborn Tyrant'] }, tapped: spent(A6), they: [{ attack: ['Zetalpa, Primal Dawn', 'Vaultborn Tyrant'] }],
    good: (r) => !r.blocked('Zetalpa, Primal Dawn') },

  // ── Commander ──
  { id: 'G-35', deck, against: 'Atla', topic: 'commander', title: 'Turn 3: the commander first', turn: 5,
    expert: 'Cast GG.', why: 'Every fresh hit from now on is a Dragon, and the two free spells in hand need a commander.',
    me: { battlefield: [...R3, 'Phoenix Chick'], hand: ['Professional Face-Breaker', 'Fierce Guardianship', 'Deadly Rollick'] }, them: { battlefield: ['Forest', 'Plains', 'Taiga'] }, until: 'turn',
    good: (r) => r.cast(GG) },
  { id: 'G-36', deck, against: 'Yedora', topic: 'commander', title: 'Seven mana: not GG for the third time', turn: 13, life: [27, 28],
    expert: 'Cast Goldspan Dragon and attack, with Satoru beside it.', why: 'GG for seven does nothing this turn; the hasty flyer deals 4, makes a Treasure and leaves mana for a second threat.',
    me: { battlefield: [...R6, 'Mountain'], hand: ['Goldspan Dragon', 'Satoru, the Infiltrator'], command: [GG] }, them: { battlefield: [...G4, 'Forest', 'Tireless Tracker'] },
    setup: (s) => { s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[s.find(GG, 0, 'command')].defId, delta: 2 }); }, until: 'turn',
    good: (r) => r.attacked('Goldspan Dragon') && !r.cast(GG) },
  { id: 'G-37', deck, against: 'Yedora', topic: 'commander', title: 'Five mana and an empty enemy board: GG makes a Dragon alone', turn: 9, life: [33, 34],
    expert: 'Cast GG, give haste, attack.', why: 'GG is fresh too: 3 damage and a 5/5 flyer on the same turn.',
    me: { battlefield: R5, hand: ['Fierce Guardianship'], command: [GG] }, them: { battlefield: [...G4, 'Exploration'] }, until: 'turn',
    good: (r) => r.cast(GG) && r.used(GG) && r.attacked(GG) },

  // ── Combo ──
  { id: 'G-38', deck, against: 'Atla', topic: 'combo', title: 'Reinforced Ronin out, Hacker in', turn: 7,
    expert: 'Attack with Ronin and swap in Moon-Circuit Hacker when it is not blocked.', why: 'Ronin goes back to hand anyway: the same 2 damage plus a card.',
    me: { battlefield: ['Mountain', 'Volcanic Island'], hand: ['Reinforced Ronin', 'Moon-Circuit Hacker'] }, them: { battlefield: ['Forest', 'Plains', 'Taiga'] }, until: 'turn',
    good: (r) => r.attacked('Reinforced Ronin') && r.used('Moon-Circuit Hacker') },
  { id: 'G-39', deck, against: 'Atla', topic: 'combo', title: "Sakashima's Student as Blightsteel Colossus", turn: 13, life: [16, 26],
    expert: "Attack with Phoenix Chick, then Sakashima's Student by ninjutsu as a copy of Blightsteel Colossus.", why: 'Unblocked with eleven infect: ten poison wins from any life total.',
    me: { battlefield: [...R4, 'Phoenix Chick'], hand: ["Sakashima's Student"], command: [GG] }, them: { battlefield: [...A6, 'Blightsteel Colossus'] }, until: 'turn',
    good: (r) => r.s.t.players[1].poison >= 10 || !!r.s.t.players[1].lost },
  { id: 'G-40', deck, against: 'Atla', topic: 'combo', title: 'Cursed Mirror as their tapped Blightsteel', turn: 13, life: [16, 30],
    expert: 'Cast Cursed Mirror before combat as a copy of Blightsteel Colossus and attack.', why: 'It has haste, the original is tapped and one Egg only takes one off eleven: ten poison.',
    me: { battlefield: [...R4], hand: ['Cursed Mirror'], command: [GG] }, them: { battlefield: [...A6, 'Blightsteel Colossus'] }, tapped: ['them:Blightsteel Colossus'],
    setup: (s) => { s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[s.find(GG, 0, 'command')].defId, delta: 1 }); eggs(1)(s); }, until: 'turn',
    good: (r) => r.s.t.players[1].poison >= 10 || !!r.s.t.players[1].lost },
  { id: 'G-41', deck, against: 'Yedora', topic: 'combo', title: 'Karlach is lethal the turn she lands', turn: 13, life: [9, 20],
    expert: 'Cast Karlach before combat and attack twice with both Dragons.', why: 'Ten in the air twice is exactly twenty; Terror of the Peaks would leave them alive.',
    me: { battlefield: [...R5, GG], hand: ['Karlach, Fury of Avernus', 'Terror of the Peaks'] }, them: { battlefield: [...G6, YED, 'Rampaging Baloths'] }, setup: dragons(2), tapped: spent(G6), until: 'turn',
    good: (r) => won(r) },
  { id: 'G-42', deck, against: 'Atla', topic: 'combo', title: "Raphael's sneak doubles the attack", turn: 13, life: [9, 22],
    expert: 'Attack in the air, then sneak Raphael in for the unblocked Chick.', why: 'Ten from the Dragons and two from Raphael, all with double strike: 24 against 22.',
    me: { battlefield: ['Mountain', 'Volcanic Island', 'Badlands', 'Phoenix Chick'], hand: ['Raphael, the Nightwatcher'], command: [GG] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror'] }, tapped: spent(A6),
    setup: (s) => { s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[s.find(GG, 0, 'command')].defId, delta: 1 }); dragons(2)(s); }, until: 'turn',
    good: (r) => won(r) },
  { id: 'G-43', deck, against: 'Yedora', topic: 'combo', title: 'Saheeli copies Baleful Strix', turn: 9, life: [30, 31],
    expert: 'Before combat copy the Strix with Saheeli and attack with the copy.', why: 'A card, a fresh hasty flyer and so a Dragon, for two mana.',
    me: { battlefield: [...R3, GG, "Saheeli, the Sun's Brilliance", 'Baleful Strix'], hand: ['Crux of Fate'] }, them: { battlefield: [...G4, 'Forest', YED] }, until: 'attack',
    good: (r) => r.used("Saheeli, the Sun's Brilliance") && swung(r, 'Baleful Strix') >= 1 },
  { id: 'G-44', deck, against: 'Atla', topic: 'combo', title: 'Final Fortune when the next attack kills', turn: 13, life: [3, 18],
    expert: 'Attack with both Dragons, then cast Final Fortune.', why: 'They kill you next turn; ten now and ten in the extra turn is 20 against 18.',
    me: { battlefield: [...R4, 'Phoenix Chick'], hand: ['Final Fortune'], command: [GG] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror', 'Vaultborn Tyrant'] }, tapped: spent(A6),
    setup: (s) => { s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[s.find(GG, 0, 'command')].defId, delta: 1 }); dragons(2)(s); }, until: 'turn',
    good: (r) => swung(r, DRAGON) === 2 && r.cast('Final Fortune') },
  { id: 'G-45', deck, against: 'Atla', topic: 'combo', title: 'Hacker turns revolt on, then Push kills Atla', turn: 7, life: [36, 35],
    expert: 'Swap Moon-Circuit Hacker in for Chick, then Fatal Push on Atla.', why: 'The returned Chick counts as a permanent that left, and Push then reaches value four.',
    me: { battlefield: ['Volcanic Island', 'Swamp', 'Phoenix Chick'], hand: ['Moon-Circuit Hacker', 'Fatal Push'] }, them: { battlefield: [...A4, ATLA] }, tapped: spent(A4), until: 'turn',
    good: (r) => r.used('Moon-Circuit Hacker') && hit(r, 'Fatal Push', 'Atla') },

  // ── Responses ──
  { id: 'G-46', deck, against: 'Atla', topic: 'response', title: 'Free counterspell for Wrath of God', turn: 12, active: 1, life: [30, 17], until: 'turn',
    expert: 'Fierce Guardianship on Wrath of God.', why: 'It is free with GG in play and the board wins in two turns if it survives.',
    me: { battlefield: [...R4, GG], hand: ['Fierce Guardianship'] }, them: { battlefield: A6, hand: ['Wrath of God', 'Forest'] }, setup: (s) => { dragons(2)(s); asked(s); }, tapped: ['me:Mountain', 'me:Volcanic Island', 'me:Swamp', 'me:Badlands'], they: [{ cast: 'Wrath of God' }],
    good: (r) => r.cast('Fierce Guardianship') },
  { id: 'G-47', deck, against: 'Atla', topic: 'response', title: 'Let the ramp spell resolve', turn: 6, active: 1, life: [38, 36], until: 'turn',
    expert: 'Keep Swan Song.', why: 'Two counterspells in the deck, and Wrath, Defense of the Heart and Lurking Predators are still to come.',
    me: { battlefield: [...R3, GG, 'Phoenix Chick'], hand: ['Swan Song'] }, them: { battlefield: ['Forest', 'Plains', 'Taiga'], hand: ['Cultivate', 'Forest'] }, setup: asked, they: [{ cast: 'Cultivate' }],
    good: (r) => !r.cast('Swan Song') },
  { id: 'G-48', deck, against: 'Atla', topic: 'response', title: 'Siren Stormtamer saves the commander', turn: 10, active: 1, life: [31, 24], until: 'turn',
    expert: 'Sacrifice Siren Stormtamer to counter Path to Exile.', why: 'A 1/1 for their best removal spell keeps GG and the tax away.',
    me: { battlefield: [...R4, GG, 'Siren Stormtamer'], hand: [] }, them: { battlefield: A4, hand: ['Path to Exile', 'Forest'] }, they: [{ cast: 'Path to Exile', targets: [`me:${GG}`] }],
    good: (r) => r.used('Siren Stormtamer') },
  { id: 'G-49', deck, against: 'Atla', topic: 'response', title: 'Turn Swords to Plowshares on their own fatty', turn: 12, active: 1, life: [24, 24], until: 'turn',
    expert: 'Untimely Malfunction: change the target to Etali.', why: 'It saves GG and removes their only threat for two mana.',
    me: { battlefield: [...R4, GG], hand: ['Untimely Malfunction'] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror'], hand: ['Swords to Plowshares', 'Forest'] }, they: [{ cast: 'Swords to Plowshares', targets: [`me:${GG}`] }],
    good: (r) => r.cast('Untimely Malfunction') && r.on(GG) && !r.on('Etali, Primal Conqueror', 1) },
  { id: 'G-50', deck, against: 'Atla', topic: 'response', title: 'Defense of the Heart must not resolve', turn: 10, active: 1, life: [32, 22], until: 'turn',
    expert: 'Swan Song on Defense of the Heart.', why: 'With four creatures here it fetches two fatties at their next upkeep.',
    me: { battlefield: [...R3, GG, 'Phoenix Chick', 'Satoru, the Infiltrator', 'Loyal Apprentice'], hand: ['Swan Song'] }, them: { battlefield: A6, hand: ['Defense of the Heart', 'Forest'] }, setup: asked, they: [{ cast: 'Defense of the Heart' }],
    good: (r) => r.cast('Swan Song') },

  // ── Resources ──
  { id: 'G-51', deck, against: 'Yedora', topic: 'resources', title: 'What to discard to an old Hacker', turn: 13, life: [30, 27], landPlayed: true,
    expert: 'Discard a spare land.', why: 'With six lands out the seventh does nothing; the Dragon and the free counter win the game.',
    me: { battlefield: [...R6, 'Moon-Circuit Hacker', GG], hand: ['Swamp', 'Fierce Guardianship', 'Deadly Rollick'], library: ['Mountain'] }, them: { battlefield: [...G4, 'Exploration'] }, tapped: ['me:Mountain', 'me:Volcanic Island', 'me:Swamp', 'me:Badlands', 'me:Island', 'me:Underground Sea'], until: 'turn',
    good: (r) => r.attacked('Moon-Circuit Hacker') && r.in('Fierce Guardianship', 'hand') && !r.in('Deadly Rollick', 'graveyard') },
  { id: 'G-52', deck, against: 'Atla', topic: 'resources', title: 'Arena of Glory is not exerted for nothing', turn: 9, life: [31, 30],
    expert: 'Leave Arena of Glory untapped.', why: 'With nothing to cast, exerting it only costs next turn’s mana.',
    me: { battlefield: [...R3, 'Arena of Glory', GG], hand: ['Fierce Guardianship'] }, them: { battlefield: [...A4, 'Vaultborn Tyrant'] }, until: 'turn',
    good: (r) => !r.used('Arena of Glory') && !r.s.t.cards[r.s.find('Arena of Glory', 0, 'battlefield')].tapped },
  { id: 'G-53', deck, against: 'Yedora', topic: 'resources', title: 'Voidwalker is not cashed in for an elf', turn: 11, life: [32, 28],
    expert: 'Attack with Dauthi Voidwalker and keep it.', why: 'Three unblockable damage a turn and no Yedora trigger is worth far more than a free 1/1.',
    me: { battlefield: [...R3, 'Dauthi Voidwalker', 'Changeling Outcast'], hand: ['Swan Song'] }, them: { battlefield: [...G4, 'Forest', YED], exile: ['Elvish Mystic'] },
    setup: (s) => { s.setup({ type: 'counter', seat: 0, iid: s.find('Elvish Mystic', 1, 'exile'), kind: 'void', delta: 1 }); }, until: 'turn',
    good: (r) => r.on('Dauthi Voidwalker') && r.attacked('Dauthi Voidwalker') },
  { id: 'G-54', deck, against: 'Atla', topic: 'response', title: 'Perplexing Test in the mode that spares your Dragons', turn: 14, active: 1, life: [11, 15], until: 'turn',
    expert: 'In their attack, return the nontoken creatures, not the tokens.', why: 'Tokens returned to hand are gone: two Dragons are your win, and their fatties go back behind ten mana.',
    me: { battlefield: [...R6], hand: ['Perplexing Test'], command: [GG] }, them: { battlefield: [...A6, 'Etali, Primal Conqueror', 'Vaultborn Tyrant'] }, setup: dragons(2), they: [{ attack: ['Etali, Primal Conqueror', 'Vaultborn Tyrant'] }],
    good: (r) => r.on(DRAGON) && !r.on('Etali, Primal Conqueror', 1) },
];

const hand = (id: string, against: 'Atla' | 'Yedora', expert: 'keep' | 'ship', title: string, why: string, cards: string[]): HandTest => ({ id, deck, against, topic: 'mulligan', title, expert, why, hand: cards });
export const HANDS: HandTest[] = [
  hand('G-H1', 'Atla', 'keep', 'Three lands, all colours, a curve', 'A one-drop, a ninja and an engine with every colour.', ['Mountain', 'Volcanic Island', 'Swamp', 'Phoenix Chick', 'Moon-Circuit Hacker', 'Loyal Apprentice', 'Fierce Guardianship']),
  hand('G-H2', 'Yedora', 'keep', 'Two lands with Sol Ring and Signet', 'The rocks are the third and fourth land: GG on turn 2.', ['Island', 'Command Tower', 'Sol Ring', 'Arcane Signet', 'Gingerbrute', 'Baleful Strix', 'Crux of Fate']),
  hand('G-H3', 'Yedora', 'keep', 'Two lands with a rock and one-drops', 'Every colour, two plays on turn 1 and a rock for turn 2.', ['Volcanic Island', 'Badlands', 'Ragavan, Nimble Pilferer', 'Siren Stormtamer', 'Arcane Signet', 'Lightning Bolt', 'Ingenious Infiltrator']),
  hand('G-H4', 'Atla', 'ship', 'One land', 'One land and no rock: the first mulligan is free.', ['Mountain', 'Phoenix Chick', 'Tin Street Dodger', 'Ragavan, Nimble Pilferer', 'Rabbit Battery', 'Lightning Bolt', 'Abrade']),
  hand('G-H5', 'Atla', 'ship', 'Two lands and only five-drops', 'Nothing happens before turn 5 and the third land is not there.', ['Swamp', 'Crumbling Necropolis', 'Karlach, Fury of Avernus', 'Goldspan Dragon', 'Terror of the Peaks', 'Crux of Fate', 'Fallen Shinobi']),
  hand('G-H6', 'Yedora', 'ship', 'Three red lands and no castable card', 'The hand needs blue and black and has neither.', ['Mountain', 'Mountain', 'Sokenzan, Crucible of Defiance', "Nashi, Moon Sage's Scion", 'Gix, Yawgmoth Praetor', 'Nether Traitor', 'Fierce Guardianship']),
  hand('G-H7', 'Yedora', 'ship', 'Three lands, all answers', 'Counterspells and bounce without a clock lose to a deck that never runs out.', ['Island', 'Island', 'Drowned Catacomb', 'Swan Song', 'Fierce Guardianship', 'Cyclonic Rift', 'Perplexing Test']),
];
