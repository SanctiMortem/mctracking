/** Decision tests for Atla Palani, Nest Tender (Bedats). Lines from the reviewed play guide (docs/STRATEGY_COUNCIL.md). */
import { customTokenDef } from '@/game/actions';
import { apply } from '@/game/core';
import type { HandTest, Played, Position } from '../position';
import type { Scene } from '../../judge-sim/scene';

const ATLA = 'Atla Palani, Nest Tender', YED = 'Yedora, Grave Gardener', GORO = 'Goro-Goro and Satoru';
const ENTITY = 'Mirror Entity', BOMB = 'Goblin Bombardment', RM = 'Raph & Mikey, Troublemakers', ILH = 'Ilharg, the Raze-Boar';
const ETALI = 'Etali, Primal Conqueror // Etali, Primal Sickness', VAULT = 'Vaultborn Tyrant', NORN = 'Elesh Norn, Grand Cenobite';
const BLIGHT = 'Blightsteel Colossus', URA = 'Urabrask the Hidden', TERROR = 'Terror of the Peaks', WURM = 'Worldspine Wurm', VORI = 'Vorinclex, Voice of Hunger';
const AVA = 'Avacyn, Angel of Hope', AUR = 'Aurelia, the Warleader', GAL = 'Galactus, Devourer of Worlds', KOZ = 'Kozilek, Butcher of Truth';
const ZETA = 'Zetalpa, Primal Dawn', LEGO = "Legolas's Quick Reflexes", IBEX = 'Pathbreaker Ibex';

/** Lands in play: R, G, W counts as basics. */
const lands = (r: number, g: number, w: number) => [...Array(r).fill('Mountain'), ...Array(g).fill('Forest'), ...Array(w).fill('Plains')] as string[];
/** Goro's lands: enough of each colour. */
const goroLands = ['Volcanic Island', 'Badlands', 'Underground Sea', 'Swamp', 'Mountain'];

/** Egg tokens already in play, as Atla makes them. */
const eggs = (n: number) => (s: Scene) => {
  s.t = apply(s.t, { type: 'token_create', seat: 0, count: n, def: customTokenDef({ name: 'Egg', power: '0', toughness: '1', colors: ['G'], keywords: ['Defender'], typeLine: 'Token Creature — Egg' }) });
};
/** Their Crux of Fate takes the non-Dragon creatures (the script can't name a mode). It targets nothing, so the seat is set to stop for any spell, or the engine passes for it. */
const crux = (s: Scene) => {
  s.act({ kind: 'pass_level', seat: 0, level: 'respond' });
  const act = s.act.bind(s);
  s.act = (a, label) => act(a.kind === 'cast' && a.seat === 1 && s.name(a.iid) === 'Crux of Fate' ? { ...a, modes: [1] } : a, label);
};
/** Creature cards of mine that came into play since the start (named, put on top of the library). */
const arrived = (r: Played, names: string[]) => names.filter((n) => r.on(n)).length;
const uses = (r: Played, name: string) => r.did.filter((d) => d.kind === 'activate' && d.card === name).length;

export const POSITIONS: Position[] = [
  // ── land ──
  { id: 'A-01', deck: 'Atla', against: 'Yedora', topic: 'land', title: 'Turn 1: the land that always enters tapped', turn: 1,
    expert: 'Play Spectator Seating on turn 1 and keep the Forest for the ramp spell.', why: 'There is nothing to cast this turn, so the tapped land costs nothing now and a whole turn later.',
    me: { hand: ['Spectator Seating', 'Forest', 'Forest', "Nature's Lore", 'Cultivate', ETALI] }, them: {},
    good: (r) => r.land('Spectator Seating') },
  { id: 'A-02', deck: 'Atla', against: 'Goro-Goro', topic: 'land', title: 'The land that gives Atla her last colour', turn: 7,
    expert: 'Play the Plains, not High Market, and cast Atla.', why: 'She needs white; the colourless land can wait a turn.',
    me: { battlefield: ['Forest', 'Forest', 'Mountain'], hand: ['High Market', 'Plains', 'Homeward Path', VORI] }, them: { battlefield: goroLands.slice(0, 3) },
    good: (r) => r.land('Plains') && r.cast(ATLA) },
  { id: 'A-03', deck: 'Atla', against: 'Yedora', topic: 'land', title: 'Fetch the missing colour', turn: 7,
    expert: 'Play and crack Windswept Heath for a white source that enters untapped, then cast Atla.', why: 'Atla on time is worth far more than one life, and only a white source casts her.',
    me: { battlefield: ['Forest', 'Forest', 'Mountain'], hand: ['Windswept Heath', WURM, 'Zacama, Primal Calamity'] }, them: { battlefield: ['Forest', 'Forest', 'Elvish Mystic'] },
    good: (r) => r.used('Windswept Heath') && r.cast(ATLA) },

  // ── sequencing ──
  { id: 'A-04', deck: 'Atla', against: 'Goro-Goro', topic: 'sequencing', title: 'Turn 2: ramp before Lightning Greaves', turn: 3,
    expert: 'Cast Three Visits.', why: 'It means Atla next turn; the Greaves give nothing to put them on.',
    me: { battlefield: ['Forest'], hand: ['Mountain', 'Plains', 'Three Visits', 'Lightning Greaves', ZETA] }, them: { battlefield: ['Mountain', 'Phoenix Chick'] },
    good: (r) => r.cast('Three Visits') },
  { id: 'A-05', deck: 'Atla', against: 'Yedora', topic: 'sequencing', title: 'Turn 4: Egg and Skullclamp, not Cultivate', turn: 9, landPlayed: true,
    expert: 'Make an Egg, put Skullclamp on it: two cards and a giant for three mana.', why: 'The engine is assembled; ramp gives one land and no board.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, 'Skullclamp'], hand: ['Cultivate', AVA], library: [VAULT] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Lotus Cobra'] },
    good: (r) => r.used(ATLA) && r.used('Skullclamp') && !r.on('Egg') && (r.on(VAULT) || r.in(VAULT, 'hand')) }, // (Skullclamp's cards may come first: then the Egg finds the next creature.)
  { id: 'A-06', deck: 'Atla', against: 'Goro-Goro', topic: 'sequencing', title: 'Reserve the Egg mana before a small creature', turn: 9, landPlayed: true, until: 'next',
    expert: 'Keep {2} for an Egg this turn cycle and break it with Goblin Bombardment.', why: 'A giant each turn beats a 1/1 that needs another turn before it does anything.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, BOMB], hand: ['Elvish Piper', AVA], library: [VORI] }, them: { battlefield: [...goroLands.slice(0, 4), 'Baleful Strix'] },
    good: (r) => r.used(ATLA) && r.on(VORI) },
  { id: 'A-07', deck: 'Atla', against: 'Yedora', topic: 'sequencing', title: 'With Rhythm out, break the Egg before combat', turn: 11, landPlayed: true,
    expert: 'Make and break the Egg in the first main phase, take haste, attack with the giant.', why: 'Haste makes the new creature seven damage a turn earlier; their board is empty.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, BOMB, 'Rhythm of the Wild'], hand: [ZETA], library: [VORI] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Exploration'] },
    good: (r) => r.attacked(VORI) },
  { id: 'A-08', deck: 'Atla', against: 'Yedora', topic: 'sequencing', title: 'Defense of the Heart when they have three creatures', turn: 7, landPlayed: true,
    expert: 'Cast Defense of the Heart now.', why: 'It is live already: two giants of my choice next upkeep, against one land from Cultivate.',
    me: { battlefield: lands(1, 2, 1), hand: ['Defense of the Heart', 'Cultivate', 'Elvish Piper', ZETA] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Elvish Mystic', 'Fyndhorn Elves', 'Lotus Cobra', 'Tireless Tracker'] },
    good: (r) => r.cast('Defense of the Heart') },
  { id: 'A-09', deck: 'Atla', against: 'Goro-Goro', topic: 'sequencing', title: 'Suspend Greater Gargadon on turn 1', turn: 1, landPlayed: false,
    expert: 'Play the Mountain and suspend Greater Gargadon for one red.', why: 'It is the best use of turn 1 and gives a sacrifice outlet no removal can reach.',
    me: { hand: ['Mountain', 'Forest', 'Plains', 'Greater Gargadon', 'Cultivate', 'Wrath of God'] }, them: {},
    good: (r) => r.in('Greater Gargadon', 'exile') },

  // ── hold ──
  { id: 'A-10', deck: 'Atla', against: 'Yedora', topic: 'hold', title: 'Path to Exile is not for a mana elf', turn: 13, landPlayed: true, until: 'next',
    expert: 'Keep Path in hand.', why: 'A 1/1 elf is harmless this late and Path would even give them a land; Yedora is still to come.',
    me: { battlefield: [...lands(1, 2, 1), ETALI], hand: ['Path to Exile', AVA] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Elvish Mystic'] },
    good: (r) => !r.cast('Path to Exile') },
  { id: 'A-11', deck: 'Atla', against: 'Goro-Goro', topic: 'hold', title: 'Two giants are enough: keep Intervention up against Crux', turn: 15, landPlayed: true, life: [32, 26],
    expert: 'Attack with both giants, cast no third one, keep the mana for Heroic Intervention.', why: 'The third body does not change the turn they die on, and one Crux of Fate would take all of them.',
    sick: [`me:${ATLA}`],
    me: { battlefield: [...lands(2, 3, 1), ETALI, VAULT, ATLA], hand: [ILH, 'Heroic Intervention'] }, them: { battlefield: [...goroLands, 'Sol Ring'] },
    good: (r) => !r.cast(ILH) && r.attacked() },
  { id: 'A-12', deck: 'Atla', against: 'Yedora', topic: 'hold', title: "Nature's Claim stays in hand against a mana rock", turn: 15, landPlayed: true, until: 'next',
    expert: "Keep Nature's Claim.", why: 'Late in the game a Medallion does nothing; Life and Limb or a sacrifice altar is what loses the game.',
    me: { battlefield: [...lands(1, 3, 1), ATLA], hand: ["Nature's Claim"] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Emerald Medallion', YED] },
    good: (r) => !r.cast("Nature's Claim") },

  // ── removal ──
  { id: 'A-13', deck: 'Atla', against: 'Yedora', topic: 'removal', title: 'Lotus Cobra on turn 2: Spite, not Path', turn: 3, landPlayed: true,
    expert: 'Kill the Cobra with Volcanic Spite.', why: 'It dies either way, but Path gives this deck a land and exile is needed for Yedora.',
    me: { battlefield: ['Plateau', 'Mountain'], hand: ['Path to Exile', 'Volcanic Spite', ETALI, 'Cultivate'] }, them: { battlefield: ['Forest', 'Forest', 'Lotus Cobra'] },
    good: (r) => r.cast('Volcanic Spite') && !r.cast('Path to Exile') },
  { id: 'A-14', deck: 'Atla', against: 'Goro-Goro', topic: 'removal', title: 'Swords for their commander, before it connects', turn: 7, landPlayed: true,
    expert: 'Exile Goro-Goro and Satoru.', why: 'It turns every hasty one-drop into a 5/5 flyer; the others are 1/1s.',
    me: { battlefield: lands(1, 1, 1), hand: ['Swords to Plowshares', AVA, WURM] }, them: { battlefield: [...goroLands.slice(0, 4), GORO, 'Phoenix Chick', 'Gingerbrute', 'Dour Port-Mage'] }, until: 'next', they: [{ attack: ['Phoenix Chick', 'Gingerbrute'] }],
    good: (r) => r.cast('Swords to Plowshares') && r.in(GORO, 'command', 1) },
  { id: 'A-15', deck: 'Atla', against: 'Yedora', topic: 'removal', title: 'Claim breaks the endless loop, not the Sol Ring', turn: 13, landPlayed: true,
    expert: "Destroy Life and Limb (or the altar) with Nature's Claim.", why: 'Yedora, Life and Limb and a sacrifice altar are endless mana; the mana rocks are nothing next to it.',
    me: { battlefield: [...lands(1, 2, 1), ETALI], hand: ["Nature's Claim", AVA] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Sol Ring', 'Emerald Medallion', "Ashnod's Altar", 'Life and Limb', YED] },
    tapped: ['them:Forest'], until: 'next',
    good: (r) => r.cast("Nature's Claim") && (r.in('Life and Limb', 'graveyard', 1) || r.in("Ashnod's Altar", 'graveyard', 1)) },
  { id: 'A-16', deck: 'Atla', against: 'Yedora', topic: 'removal', title: 'Annie Joins Up hits Yedora', turn: 11, landPlayed: true,
    expert: 'Aim the five damage at Yedora.', why: 'Five is exactly enough for their engine; anything else wastes it.',
    me: { battlefield: [...lands(1, 2, 1), ATLA], hand: ['Annie Joins Up', ZETA] }, sick: [`me:${ATLA}`], them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', YED, 'Elvish Mystic', 'Tireless Tracker'] },
    good: (r) => r.cast('Annie Joins Up') && !r.on(YED, 1) },
  { id: 'A-17', deck: 'Atla', against: 'Yedora', topic: 'removal', title: 'Behind on board: Wrath of God, not one more creature', turn: 13, landPlayed: true, life: [14, 36],
    expert: 'Cast Wrath of God.', why: 'They have lethal next turn and one 6/6 does not stop four attackers; Wrath takes all of them for one card.',
    me: { battlefield: lands(2, 1, 2), hand: ['Wrath of God', ILH, KOZ] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Rampaging Baloths', 'Bumi, Eclectic Earthbender', 'Badgermole', 'Tireless Tracker'] },
    good: (r) => r.cast('Wrath of God') },
  { id: 'A-18', deck: 'Atla', against: 'Goro-Goro', topic: 'removal', title: 'With Avacyn out a sweeper is one-sided', turn: 17, landPlayed: true, life: [16, 34],
    expert: 'Cast Wrath of God before attacking.', why: 'My permanents are indestructible, so it kills only their four creatures and clears the way.',
    me: { battlefield: [...lands(1, 1, 3), AVA, ETALI], hand: ['Wrath of God', WURM] }, them: { battlefield: [...goroLands, GORO, 'Professional Face-Breaker', 'Karlach, Fury of Avernus', 'Baleful Strix'] },
    good: (r) => r.cast('Wrath of God') },

  // ── attack ──
  { id: 'A-19', deck: 'Atla', against: 'Yedora', topic: 'attack', title: 'Raph & Mikey: cast them and attack at once', turn: 13, landPlayed: true,
    expert: 'Cast Raph & Mikey before combat and attack with them.', why: 'They have haste and trample, and attacking brings another attacking giant; one elf is no obstacle.',
    me: { battlefield: lands(3, 3, 1), hand: [RM, KOZ], library: [VORI] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Elvish Mystic'] },
    good: (r) => r.cast(RM) && r.attacked(RM) },
  { id: 'A-20', deck: 'Atla', against: 'Goro-Goro', topic: 'attack', title: 'Raph & Mikey into two real blockers', turn: 13, landPlayed: true, life: [30, 33],
    expert: 'Cast Raph & Mikey and attack.', why: 'The attack is worth a free giant at once; a double block costs them two creatures, and Zetalpa stays as an untapped blocker.',
    me: { battlefield: [...lands(3, 3, 1), ATLA, ZETA], hand: [RM], library: [VORI] }, them: { battlefield: [...goroLands, GORO, 'Karlach, Fury of Avernus'] },
    good: (r) => r.cast(RM) && r.attacked(RM) },
  { id: 'A-21', deck: 'Atla', against: 'Yedora', topic: 'attack', title: 'Pathbreaker Ibex makes it lethal', turn: 15, landPlayed: true, life: [9, 18],
    expert: 'Attack with Ibex and Etali.', why: 'That is 24 trample damage, 19 through the best block, and they are at 18; waiting loses to their board.',
    me: { battlefield: [...lands(2, 3, 1), IBEX, ETALI], hand: [WURM] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', YED, 'Rampaging Baloths', 'Badgermole'] }, tapped: ['them:Rampaging Baloths', 'them:Badgermole'],
    good: (r) => r.attacked(IBEX) && r.attacked(ETALI) },
  { id: 'A-22', deck: 'Atla', against: 'Yedora', topic: 'attack', title: 'Stay home: their attack back would kill me', turn: 15, landPlayed: true, life: [7, 38], until: 'attack',
    expert: 'Keep at least one of the two giants back as a blocker.', why: 'Thirteen damage does not kill them, and with both tapped Yedora, Badgermole and Baloths swing for fifteen at seven life.',
    me: { battlefield: [...lands(1, 2, 1), VAULT, ETALI], hand: [WURM] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', YED, 'Badgermole', 'Rampaging Baloths'] },
    good: (r) => r.attackers().length <= 1 },
  { id: 'A-23', deck: 'Atla', against: 'Goro-Goro', topic: 'attack', title: 'Blightsteel kills through a 1/1', turn: 15, landPlayed: true, life: [8, 40],
    expert: 'Attack with Blightsteel Colossus.', why: 'Ten poison get past the only blocker, so their 40 life do not matter.',
    me: { battlefield: [...lands(1, 2, 1), BLIGHT, 'Elvish Piper'], hand: [] }, them: { battlefield: [...goroLands, 'Rabbit Battery', 'Karlach, Fury of Avernus', GORO] }, tapped: ['them:Karlach, Fury of Avernus', `them:${GORO}`],
    good: (r) => r.attacked(BLIGHT) },
  { id: 'A-24', deck: 'Atla', against: 'Goro-Goro', topic: 'attack', title: 'Ilharg brings Galactus, not Kozilek', turn: 13, landPlayed: true, life: [12, 30],
    expert: 'Attack with Ilharg and put Galactus in to exile Goldspan Dragon.', why: 'A creature put in attacking has not attacked, so Kozilek would take nothing; Galactus exiles their best permanent and flies.',
    me: { battlefield: [...lands(2, 2, 1), ILH], hand: [KOZ, GAL] }, them: { battlefield: [...goroLands, 'Goldspan Dragon', 'Phoenix Chick'] }, tapped: ['them:Goldspan Dragon'],
    good: (r) => r.attacked(ILH) && r.chose(GAL) },

  // ── block ──
  { id: 'A-25', deck: 'Atla', against: 'Goro-Goro', topic: 'block', title: 'The Egg blocks: its death is a giant', turn: 8, active: 1, setup: eggs(1),
    expert: 'Block Ragavan with the Egg.', why: 'It stops the Treasure and the stolen card, and a dead Egg with Atla out puts a giant into play.',
    me: { battlefield: [...lands(1, 1, 1), ATLA], hand: [AVA] }, tapped: [`me:${ATLA}`], them: { battlefield: [...goroLands.slice(0, 3), GORO, 'Ragavan, Nimble Pilferer'] }, sick: [`them:${GORO}`],
    they: [{ attack: ['Ragavan, Nimble Pilferer'] }], good: (r) => r.blocked('Ragavan, Nimble Pilferer', 'Egg') },
  { id: 'A-26', deck: 'Atla', against: 'Goro-Goro', topic: 'block', title: 'One blocker: stop Fallen Shinobi', turn: 14, active: 1, life: [26, 30],
    expert: 'Block Fallen Shinobi with Vaultborn Tyrant.', why: 'It kills the Shinobi and denies them two free cards of mine; the Ronin deals two.',
    me: { battlefield: [...lands(1, 2, 1), VAULT], hand: [AVA] }, them: { battlefield: [...goroLands, 'Fallen Shinobi', 'Reinforced Ronin'] },
    they: [{ attack: ['Fallen Shinobi', 'Reinforced Ronin'] }], good: (r) => r.blocked('Fallen Shinobi', VAULT) },
  { id: 'A-27', deck: 'Atla', against: 'Yedora', topic: 'block', title: 'Atla does not block', turn: 12, active: 1, life: [33, 34],
    expert: 'Take the damage.', why: 'At 33 life three damage is nothing, and Atla is the engine: she would die to the Tracker for nothing.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, BOMB], hand: [WURM] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Tireless Tracker'] }, tapped: ['me:Forest', 'me:Mountain', 'me:Plains'],
    they: [{ attack: ['Tireless Tracker'] }], good: (r) => !r.blocks.some((b) => b.blocker === ATLA) },
  { id: 'A-28', deck: 'Atla', against: 'Yedora', topic: 'block', title: 'Lethal attack: chump with the Piper, not with Atla', turn: 14, active: 1, life: [4, 30],
    expert: 'Block Yedora with Elvish Piper.', why: 'Without a block I am dead, and Piper is worth much less than Atla.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, 'Elvish Piper'], hand: ['Cultivate'] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', YED] }, tapped: ['me:Forest', 'me:Mountain', 'me:Plains'],
    they: [{ attack: [YED] }], good: (r) => r.blocked(YED, 'Elvish Piper') && !r.blocked(YED, ATLA) },
  { id: 'A-29', deck: 'Atla', against: 'Goro-Goro', topic: 'block', title: 'Block Karlach with the creature that cannot die', turn: 14, active: 1, life: [32, 30],
    expert: 'Block Karlach with Zetalpa, not with Aurelia.', why: 'The indestructible flyer kills Karlach and loses nothing; Aurelia would die to first strike damage.',
    me: { battlefield: [...lands(1, 2, 1), ZETA, AUR], hand: [WURM] }, them: { battlefield: [...goroLands, 'Karlach, Fury of Avernus'] },
    they: [{ attack: ['Karlach, Fury of Avernus'] }], good: (r) => r.blocked('Karlach, Fury of Avernus', ZETA) && !r.blocked('Karlach, Fury of Avernus', AUR) },

  // ── commander ──
  { id: 'A-30', deck: 'Atla', against: 'Yedora', topic: 'commander', title: 'Four mana: Atla before Elvish Piper', turn: 7, landPlayed: true,
    expert: 'Cast Atla Palani.', why: 'She is the engine and this opponent has little removal; Piper only helps a hand with giants.',
    me: { battlefield: lands(1, 2, 1), hand: ['Elvish Piper', BOMB, 'Cultivate'] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Elvish Mystic'] },
    good: (r) => r.cast(ATLA) },
  { id: 'A-31', deck: 'Atla', against: 'Goro-Goro', topic: 'commander', title: 'Atla makes Eggs, she does not attack', turn: 11, landPlayed: true, until: 'next',
    expert: 'Leave Atla home and use her ability.', why: 'Two damage is worth much less than a giant, and an attacking Atla is tapped.',
    me: { battlefield: [...lands(1, 1, 1), ATLA, "Ashnod's Altar"], hand: [KOZ], library: [VORI] }, them: { battlefield: goroLands },
    good: (r) => !r.attacked(ATLA) && r.used(ATLA) && r.on(VORI) },
  { id: 'A-32', deck: 'Atla', against: 'Yedora', topic: 'commander', title: 'Atla costs eight: cast Avacyn instead', turn: 19, landPlayed: true,
    setup: (s) => { const i = s.find(ATLA, 0, 'command'); s.t = apply(s.t, { type: 'commander_casts', seat: 0, defId: s.t.cards[i].defId, delta: 2 }); },
    expert: 'Cast Avacyn with the eight mana.', why: 'Same price as a taxed Atla, but an 8/8 flyer they cannot remove instead of a 2/3 that needs more mana.',
    me: { battlefield: lands(2, 2, 4), hand: [AVA] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', YED, 'Elvish Mystic'] },
    good: (r) => r.cast(AVA) },
  { id: 'A-33', deck: 'Atla', against: 'Goro-Goro', topic: 'commander', title: 'Command Beacon saves the tax', turn: 17, landPlayed: true,
    setup: (s) => { const i = s.find(ATLA, 0, 'command'); s.t = apply(s.t, { type: 'commander_casts', seat: 0, defId: s.t.cards[i].defId, delta: 2 }); },
    expert: 'Sacrifice Command Beacon and cast Atla from hand for four.', why: 'She would cost eight from the command zone; this is what the land is for.',
    me: { battlefield: [...lands(2, 2, 1), 'Command Beacon', BOMB], hand: [WURM] }, them: { battlefield: [...goroLands, 'Baleful Strix'] },
    good: (r) => r.used('Command Beacon') && r.on(ATLA) },

  // ── combo ──
  { id: 'A-34', deck: 'Atla', against: 'Yedora', topic: 'combo', title: 'Mirror Entity for X = 0: three giants for nothing', turn: 13, landPlayed: true, setup: eggs(1), tapped: [`me:${ATLA}`],
    expert: 'Activate Mirror Entity with X = 0.', why: 'Atla, the Entity and the Egg all die as Eggs together, and each brings a giant.', life: [12, 38],
    me: { battlefield: [...lands(1, 2, 1), ATLA, ENTITY], hand: [KOZ], library: [AVA, VORI, NORN] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Rampaging Baloths', 'Badgermole'] },
    good: (r) => arrived(r, [AVA, VORI, NORN]) >= 2 },
  { id: 'A-35', deck: 'Atla', against: 'Goro-Goro', topic: 'combo', title: 'Shields of Velis Vel, then Wrath of God', turn: 13, landPlayed: true, setup: eggs(1), tapped: [`me:${ATLA}`], life: [13, 35],
    expert: 'Cast Shields on myself, then Wrath of God: every creature of mine is an Egg.', why: 'It sweeps their lethal board and replaces my three small creatures with three giants.',
    me: { battlefield: [...lands(1, 1, 3), ATLA, 'Elvish Piper'], hand: ['Shields of Velis Vel', 'Wrath of God'], library: [AVA, VORI, NORN] }, them: { battlefield: [...goroLands, GORO, 'Karlach, Fury of Avernus', 'Fallen Shinobi', 'Goldspan Dragon'] },
    good: (r) => r.before('Shields of Velis Vel', 'Wrath of God') && r.cast('Wrath of God') && arrived(r, [AVA, VORI, NORN]) >= 3 },
  { id: 'A-36', deck: 'Atla', against: 'Yedora', topic: 'combo', title: 'Defense of the Heart: the pair that wins on the spot', turn: 8, active: 1, until: 'next', life: [15, 40],
    expert: 'Fetch Urabrask and Blightsteel Colossus and attack.', why: 'Their creatures are tapped, Urabrask gives haste, eleven infect is the game.',
    me: { battlefield: [...lands(1, 2, 1), 'Defense of the Heart'], hand: ['Cultivate'] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Badgermole', 'Tireless Tracker', 'Tireless Provisioner'] }, tapped: ['them:Badgermole', 'them:Tireless Tracker', 'them:Tireless Provisioner'],
    good: (r) => (r.chose(URA) && r.chose(BLIGHT)) || !!r.s.t.players[1].lost },
  { id: 'A-37', deck: 'Atla', against: 'Goro-Goro', topic: 'combo', title: 'Defense of the Heart at fifteen life: Terror and the Wurm', turn: 10, active: 1, until: 'next', life: [9, 15],
    expert: 'Fetch Terror of the Peaks and Worldspine Wurm and aim the damage at them.', why: 'They enter together, Terror sees fifteen power arrive, and they are at fifteen; their blockers do not matter.',
    me: { battlefield: [...lands(1, 2, 1), 'Defense of the Heart'], hand: ['Cultivate'] }, them: { battlefield: [...goroLands, GORO, 'Professional Face-Breaker', 'Satoru, the Infiltrator', 'Baleful Strix'] }, sick: [`them:${GORO}`],
    good: (r) => (r.chose(TERROR) && r.chose(WURM)) || !!r.s.t.players[1].lost },
  { id: 'A-38', deck: 'Atla', against: 'Yedora', topic: 'combo', title: 'Aurelia untaps Atla: two Eggs in one turn', turn: 13, landPlayed: true,
    expert: 'Make an Egg before combat, attack with Aurelia, make another after the untap.', why: 'Aurelia untaps all my creatures, so Atla works twice for two mana more.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, AUR, BOMB], hand: [KOZ], library: [VORI, ZETA] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Lotus Cobra'] },
    good: (r) => r.attacked(AUR) && uses(r, ATLA) >= 2 },
  { id: 'A-39', deck: 'Atla', against: 'Yedora', topic: 'combo', title: 'Monster Manual works the turn it lands', turn: 13, landPlayed: true,
    expert: 'Cast Monster Manual and use it at once to put Avacyn in.', why: 'It is an artifact, so it has no summoning sickness: six mana for an 8/8 this turn.',
    me: { battlefield: lands(2, 3, 1), hand: ['Monster Manual // Zoological Study', AVA] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', YED] },
    good: (r) => r.on(AVA) },

  // ── response ──
  { id: 'A-40', deck: 'Atla', against: 'Goro-Goro', topic: 'response', title: 'Bolt on Atla: cash the Egg first', turn: 8, active: 1, setup: eggs(1), tapped: [`me:${ATLA}`], until: 'turn',
    expert: 'Sacrifice the Egg to Goblin Bombardment with the Bolt on the stack.', why: 'Once Atla is dead the Egg is only a 0/1 wall; now it is a giant.',
    me: { battlefield: [...lands(1, 1, 1), ATLA, BOMB], hand: [KOZ], library: [VORI] }, them: { battlefield: goroLands.slice(0, 3), hand: ['Lightning Bolt', 'Swamp'] },
    they: [{ cast: 'Lightning Bolt', targets: [`me:${ATLA}`] }], good: (r) => r.used(BOMB) && r.on(VORI) },
  { id: 'A-41', deck: 'Atla', against: 'Goro-Goro', topic: 'response', title: 'Crux of Fate: let the Eggs die with Atla', turn: 12, active: 1, setup: (s) => { eggs(2)(s); crux(s); }, tapped: [`me:${ATLA}`], until: 'turn',
    expert: 'Do nothing: the sweep kills Atla and both Eggs together.', why: 'All the triggers still happen and the giants arrive after the sweep; one brought in before it would be destroyed.',
    me: { battlefield: [...lands(1, 1, 1), ATLA, BOMB], hand: [KOZ], library: [VORI, ZETA] }, them: { battlefield: [...goroLands, 'Sol Ring'], hand: ['Crux of Fate', 'Swamp'] },
    they: [{ cast: 'Crux of Fate', targets: [] }], good: (r) => arrived(r, [VORI, ZETA]) >= 2 },
  { id: 'A-42', deck: 'Atla', against: 'Goro-Goro', topic: 'response', title: 'Deflecting Swat is free with Atla out', turn: 12, active: 1, until: 'turn', tapped: ['me:Mountain', 'me:Forest', 'me:Plains'],
    expert: 'Cast Deflecting Swat for free and send Vendetta at Karlach.', why: 'It saves the giant and kills their best creature for no mana.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, VORI], hand: ['Deflecting Swat', KOZ] }, them: { battlefield: [...goroLands.slice(0, 4), 'Karlach, Fury of Avernus'], hand: ['Vendetta', 'Swamp'] },
    they: [{ cast: 'Vendetta', targets: [`me:${VORI}`] }], good: (r) => r.cast('Deflecting Swat') && r.on(VORI) },
  { id: 'A-43', deck: 'Atla', against: 'Goro-Goro', topic: 'response', title: 'Heroic Intervention answers Crux of Fate', turn: 14, active: 1, until: 'turn', setup: crux,
    expert: 'Cast Heroic Intervention in response.', why: 'Two mana saves three creatures from a sweeper: this is what it was held for.',
    me: { battlefield: [...lands(1, 2, 1), ATLA, VORI, ETALI], hand: ['Heroic Intervention'] }, them: { battlefield: [...goroLands, 'Sol Ring'], hand: ['Crux of Fate', 'Swamp'] },
    they: [{ cast: 'Crux of Fate' }], good: (r) => r.cast('Heroic Intervention') && r.on(VORI) },
  { id: 'A-44', deck: 'Atla', against: 'Yedora', topic: 'response', title: "Teferi's Protection against a lethal attack", turn: 14, active: 1, until: 'turn', life: [10, 35],
    expert: "Cast Teferi's Protection before damage.", why: 'Fifteen damage is coming, I have ten life and no blocker: nothing else saves the game.',
    me: { battlefield: [...lands(1, 1, 2)], hand: ["Teferi's Protection", KOZ] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', YED, 'Rampaging Baloths', 'Badgermole'] },
    they: [{ attack: [YED, 'Rampaging Baloths', 'Badgermole'] }], good: (r) => r.cast("Teferi's Protection") && !r.s.t.players[0].lost },
  { id: 'A-45', deck: 'Atla', against: 'Goro-Goro', topic: 'response', title: "Legolas's Quick Reflexes saves Atla for one mana", turn: 10, active: 1, until: 'turn',
    expert: "Cast Legolas's Quick Reflexes on Atla in response to Deadly Rollick.", why: 'Hexproof makes the removal fail, nobody can answer it, and she is the whole deck.',
    me: { battlefield: [...lands(1, 1, 1), ATLA, BOMB], hand: [LEGO, KOZ] }, them: { battlefield: [...goroLands, GORO], hand: ['Deadly Rollick', 'Swamp'] },
    they: [{ cast: 'Deadly Rollick', targets: [`me:${ATLA}`] }], good: (r) => r.cast(LEGO) && r.on(ATLA) },

  // ── resources ──
  { id: 'A-46', deck: 'Atla', against: 'Yedora', topic: 'resources', title: 'Cash the borrowed Worldspine Wurm', turn: 13, landPlayed: true,
    expert: 'After it has attacked with Ilharg, sacrifice the Wurm to Goblin Bombardment before the end step.', why: 'It would go back to hand anyway; sacrificed it leaves three 5/5s.',
    me: { battlefield: [...lands(2, 2, 1), ILH, BOMB], hand: [WURM] }, them: { battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Elvish Mystic'] },
    good: (r) => r.on('Wurm') },
  { id: 'A-47', deck: 'Atla', against: 'Goro-Goro', topic: 'resources', title: 'Zacama untaps the lands: spend them again', turn: 19, landPlayed: true,
    expert: 'Cast Zacama, then use the untapped lands to shoot their small creatures.', why: 'The nine lands come back untapped, and three damage kills their best small creatures one by one.',
    sick: [`me:${ATLA}`], me: { battlefield: [...lands(4, 3, 2), ATLA], hand: ['Zacama, Primal Calamity'] }, them: { battlefield: [...goroLands, 'Dauthi Voidwalker', 'Professional Face-Breaker', 'Combat Celebrant'] },
    good: (r) => r.cast('Zacama, Primal Calamity') && uses(r, 'Zacama, Primal Calamity') >= 2 },
  { id: 'A-48', deck: 'Atla', against: 'Goro-Goro', topic: 'resources', title: "Etali's free removal with no enemy creature", turn: 15, landPlayed: true,
    expert: 'Cast Etali and leave the two free removal spells uncast.', why: 'The only creatures in play are mine; casting them for free would kill my own giants.',
    me: { battlefield: [...lands(3, 2, 2), VORI], hand: [ETALI], library: ['Swords to Plowshares'] }, them: { battlefield: goroLands, library: ['Vendetta'] },
    good: (r) => r.on(ETALI) && r.on(VORI) },
];

export const HANDS: HandTest[] = [
  { id: 'A-H1', deck: 'Atla', against: 'Yedora', topic: 'mulligan', title: 'Three lands, two ramp, Skullclamp', expert: 'keep', why: 'Atla on turn 3 and an outlet on turn 4.', hand: ['Forest', 'Plains', 'Taiga', 'Three Visits', 'Arcane Signet', 'Skullclamp', ETALI] },
  { id: 'A-H2', deck: 'Atla', against: 'Goro-Goro', topic: 'mulligan', title: 'Two lands, Sol Ring and Signet', expert: 'keep', why: 'Atla on turn 2 with a protection spell behind her.', hand: ['Temple Garden', 'Command Tower', 'Sol Ring', 'Arcane Signet', 'Rampant Growth', ILH, 'Heroic Intervention'] },
  { id: 'A-H3', deck: 'Atla', against: 'Yedora', topic: 'mulligan', title: 'Defense of the Heart on turn 3', expert: 'keep', why: 'Three lands, ramp, cheap removal and the best card of the matchup.', hand: ['Savannah', 'Rockfall Vale', 'Mountain', "Nature's Lore", 'Defense of the Heart', 'Swords to Plowshares', 'Volcanic Spite'] },
  { id: 'A-H4', deck: 'Atla', against: 'Goro-Goro', topic: 'mulligan', title: 'Three lands, no coloured mana', expert: 'ship', why: 'No land makes a colour, so nothing but the Sol Ring can be cast.', hand: ['Ancient Tomb', 'Homeward Path', 'High Market', 'Sol Ring', AVA, KOZ, 'Path to Exile'] },
  { id: 'A-H5', deck: 'Atla', against: 'Goro-Goro', topic: 'mulligan', title: 'Two lands and four giants', expert: 'ship', why: 'Two lands, no ramp and nothing castable before turn 7.', hand: ['Forest', 'Mountain', 'Zacama, Primal Calamity', 'Void Winnower', NORN, 'Ulamog, the Infinite Gyre', 'Boros Charm'] },
  { id: 'A-H6', deck: 'Atla', against: 'Yedora', topic: 'mulligan', title: 'No green source, no early play', expert: 'ship', why: 'Atla and every ramp spell need green, and the first mulligan costs nothing.', hand: ['Plains', 'Plateau', 'Mountain', 'Wrath of God', 'Blasphemous Act', "Teferi's Protection", 'It That Betrays'] },
];
