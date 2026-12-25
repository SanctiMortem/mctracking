import type { Scene } from '../../judge-sim/scene';
import { asYedoraForest, type HandTest, type Played, type Position } from '../position';

/** Decision tests for the Yedora deck (docs/STRATEGY_COUNCIL.md; the pilot's guide after the rival's review). */
const YED = 'Yedora, Grave Gardener';
const GORO = 'Goro-Goro and Satoru';
const ATLA = 'Atla Palani, Nest Tender';
const f = (n: number) => Array<string>(n).fill('Forest');
const base = { deck: 'Yedora' as const };
/** When it made its land drop (−1: never). */
const landAt = (r: Played) => r.did.findIndex((d) => d.kind === 'play_land');
/** The spell was cast before the land drop, and the land was played too. */
const spellThenLand = (r: Played, spell: string) => r.cast(spell) && landAt(r) > r.castAt(spell);
/** An ability of a permanent that isn't a mana ability. */
const nonMana = (r: Played, name: string) => r.did.some((d) => d.kind === 'activate' && d.card === name && !/add_mana/.test(d.ability ?? ''));
const won = (r: Played) => r.life(1) <= 0 || !!r.s.t.players[1].lost;
/** She has been cast this many times already (each adds two to her cost from the command zone). */
const casts = (n: number) => (s: Scene) => {
  const def = s.t.cards[s.find(YED)].defId;
  s.t = { ...s.t, players: s.t.players.map((p, i) => (i ? p : { ...p, commanderCasts: { ...p.commanderCasts, [def]: n } })) };
};
const count = (r: Played, name: string, seat: 0 | 1 = 0) => r.s.t.players[seat].zones.battlefield.filter((i) => r.s.name(i) === name).length;

export const POSITIONS: Position[] = [
  // ── Land ──
  {
    ...base, id: 'Y-01', against: 'Goro-Goro', topic: 'land', title: 'Second land: a green source or a third colourless one', turn: 2,
    expert: 'Play the Forest and cast Lotus Cobra.', why: 'The only land in play makes no green, so any other land means no play this turn.',
    me: { battlefield: ["Rogue's Passage"], hand: ['War Room', 'High Market', 'Forest', 'Lotus Cobra', 'Tireless Tracker', 'Beast Within'] },
    them: { battlefield: ['Mountain', 'Swamp'] },
    good: (r) => r.land('Forest') && r.cast('Lotus Cobra'),
  },
  {
    ...base, id: 'Y-02', against: 'Atla', topic: 'land', title: 'Lotus Field on turn three', turn: 3,
    expert: 'Play the Forest and keep Lotus Field for later.', why: 'Lotus Field now costs two of three lands and leaves one tapped land and one Forest.',
    me: { battlefield: f(2), hand: ['Lotus Field', 'Forest', 'Tireless Tracker', 'Rampaging Baloths', 'Badgermole'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain'] },
    good: (r) => r.land('Forest') && !r.land('Lotus Field') && r.cast('Tireless Tracker'),
  },
  {
    ...base, id: 'Y-03', against: 'Atla', topic: 'land', title: 'Jungle Basin with one Forest in play', turn: 2,
    expert: 'Leave the Forest untapped, play Jungle Basin and return the Forest to hand.', why: 'If the Forest is already tapped, Jungle Basin is lost.',
    me: { battlefield: ['Forest', 'Elvish Mystic'], hand: ['Jungle Basin', 'Quirion Ranger', 'Lotus Cobra', 'Badgermole'] },
    them: { battlefield: ['Forest', 'Plains'] },
    good: (r) => r.on('Jungle Basin'),
  },
  // ── Sequencing ──
  {
    ...base, id: 'Y-04', against: 'Atla', topic: 'sequencing', title: 'Tireless Tracker and a land, three lands in play', turn: 4,
    expert: 'Cast Tireless Tracker from the lands in play, then play the land.', why: 'The land then makes a Clue at no cost.',
    me: { battlefield: f(3), hand: ['Tireless Tracker', 'Forest'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Fellwar Stone'] },
    good: (r) => spellThenLand(r, 'Tireless Tracker'),
  },
  {
    ...base, id: 'Y-05', against: 'Goro-Goro', topic: 'sequencing', title: 'Lotus Cobra before the land drop', turn: 3,
    expert: 'Cast Lotus Cobra, then play the land and cast Proteus Machine as well.', why: 'With Cobra first the land gives two mana this turn, which is what the second spell needs.',
    me: { battlefield: [...f(2), 'Elvish Mystic'], hand: ['Lotus Cobra', 'Forest', 'Proteus Machine', 'Avenger of Zendikar'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Ragavan, Nimble Pilferer'] },
    good: (r) => r.cast('Lotus Cobra') && r.cast('Proteus Machine'),
  },
  {
    ...base, id: 'Y-06', against: 'Atla', topic: 'sequencing', title: 'Avenger of Zendikar with a land still in hand', turn: 9,
    expert: 'Cast Avenger of Zendikar from seven lands, then play the land.', why: 'Seven plants grow at once; the land first gives one more plant and no growth.',
    me: { battlefield: [...f(7), YED], hand: ['Avenger of Zendikar', 'Forest'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', ATLA] },
    good: (r) => spellThenLand(r, 'Avenger of Zendikar'),
  },
  {
    ...base, id: 'Y-07', against: 'Atla', topic: 'sequencing', title: 'Earthbending Lesson with five lands and an open board', turn: 6, life: [36, 18],
    expert: 'Cast it before combat on the land that stays untapped, and attack with that land for four.', why: 'The land has haste and nothing can block it.',
    me: { battlefield: f(5), hand: ['Earthbending Lesson'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Sol Ring'] },
    setup: casts(1),
    good: (r) => r.life(1) <= 14,
  },
  {
    ...base, id: 'Y-08', against: 'Goro-Goro', topic: 'sequencing', title: 'Sol Ring and a three-drop from three lands', turn: 3,
    expert: 'Cast Sol Ring first and use it for Tireless Provisioner the same turn.', why: 'The ring pays for itself at once, so both cards come down.',
    me: { battlefield: f(2), hand: ['Forest', 'Sol Ring', 'Tireless Provisioner', 'Arcane Signet', 'Rampaging Baloths'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Phoenix Chick'] },
    good: (r) => r.cast('Sol Ring') && r.cast('Tireless Provisioner'),
  },
  {
    ...base, id: 'Y-09', against: 'Goro-Goro', topic: 'sequencing', title: 'Concordant Crossroads and Rampaging Baloths for the win', turn: 8, life: [12, 6],
    expert: 'Cast Concordant Crossroads, then Rampaging Baloths, and attack for six.', why: 'They are at six with no blocker, so haste wins now.',
    me: { battlefield: f(7), hand: ['Rampaging Baloths', 'Concordant Crossroads'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO, 'Terror of the Peaks'] }, tapped: [`them:${GORO}`, 'them:Terror of the Peaks'],
    good: won,
  },
  // ── Hold ──
  {
    ...base, id: 'Y-10', against: 'Atla', topic: 'hold', title: 'Life and Limb without the commander', turn: 4,
    expert: 'Cast Tireless Tracker and keep Life and Limb in hand.', why: 'Every Forest would become a 1/1 that one sweeper destroys, with nothing to bring them back.',
    me: { battlefield: f(4), hand: ['Life and Limb', 'Tireless Tracker', 'Avenger of Zendikar'] },
    them: { battlefield: ['Forest', 'Plains', 'Plains', 'Mountain'] },
    good: (r) => !r.cast('Life and Limb') && r.cast('Tireless Tracker'),
  },
  {
    ...base, id: 'Y-11', against: 'Goro-Goro', topic: 'hold', title: 'Concordant Crossroads with nothing to give haste to', turn: 6,
    expert: 'Keep Concordant Crossroads in hand.', why: 'It gives every creature of theirs haste, which is just what their commander wants.',
    me: { battlefield: [...f(4), 'Tireless Tracker'], hand: ['Concordant Crossroads', 'Avenger of Zendikar'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO, 'Professional Face-Breaker'] },
    good: (r) => !r.cast('Concordant Crossroads'),
  },
  {
    ...base, id: 'Y-12', against: 'Goro-Goro', topic: 'hold', title: 'Eternal Witness with an empty graveyard', turn: 4,
    expert: 'Cast Tireless Tracker and save Eternal Witness.', why: 'Witness has nothing to return yet, and Tracker gives cards every turn.',
    me: { battlefield: f(3), hand: ['Eternal Witness', 'Tireless Tracker', 'Forest'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island'] },
    good: (r) => !r.cast('Eternal Witness') && r.cast('Tireless Tracker'),
  },
  {
    ...base, id: 'Y-13', against: 'Atla', topic: 'hold', title: 'Heroic Intervention on your own quiet turn', turn: 7,
    expert: 'Keep the two lands and Heroic Intervention for their turn.', why: 'Nothing threatens the board now, and they have the mana for Wrath of God.',
    me: { battlefield: [...f(2), 'Rampaging Baloths', 'Tireless Tracker', 'Lotus Cobra'], hand: ['Heroic Intervention'] },
    them: { battlefield: ['Forest', 'Plains', 'Plains', 'Mountain', 'Command Tower'] },
    good: (r) => !r.cast('Heroic Intervention') && r.openLands() >= 2,
  },
  // ── Removal ──
  {
    ...base, id: 'Y-14', against: 'Atla', topic: 'removal', title: 'Beast Within: Atla or the rest of the board', turn: 5,
    expert: 'Destroy Atla Palani.', why: 'She has an outlet beside her and starts making free fatties next turn; nothing else there wins alone.',
    me: { battlefield: [...f(3), 'Lotus Cobra'], hand: ['Beast Within'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', ATLA, 'Goblin Bombardment', 'Fellwar Stone', 'Elvish Piper'] },
    good: (r) => r.cast('Beast Within') && r.in(ATLA, 'command', 1),
  },
  {
    ...base, id: 'Y-15', against: 'Atla', topic: 'removal', title: 'Beast Within with only small things to hit', turn: 4,
    expert: 'Cast Tireless Tracker and keep Beast Within.', why: 'It is the only answer to a real threat in hand, and a 3/3 is too much to pay for a mana rock.',
    me: { battlefield: f(3), hand: ['Beast Within', 'Tireless Tracker'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Fellwar Stone', "Mirri's Guile"] },
    good: (r) => !r.cast('Beast Within') && r.cast('Tireless Tracker'),
  },
  {
    ...base, id: 'Y-16', against: 'Atla', topic: 'removal', title: 'Caustic Caterpillar against Defense of the Heart', turn: 6,
    expert: 'Sacrifice Caustic Caterpillar now to destroy Defense of the Heart.', why: 'With three creatures in play they search out two giants next upkeep, and destroying it then is too late.',
    me: { battlefield: [...f(3), 'Caustic Caterpillar', 'Elvish Mystic', 'Tireless Tracker', 'Lotus Cobra'], hand: ['Avenger of Zendikar'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Defense of the Heart', 'Sol Ring', 'Skullclamp'] },
    good: (r) => r.used('Caustic Caterpillar') && !r.on('Defense of the Heart', 1),
  },
  {
    ...base, id: 'Y-17', against: 'Goro-Goro', topic: 'removal', title: 'Khalni Ambush with Yedora: which creature to fight', turn: 6, landPlayed: true, life: [31, 36],
    expert: 'Yedora fights Goro-Goro and Satoru.', why: 'She kills it and survives; Baleful Strix would kill her and the others matter less.',
    me: { battlefield: [...f(4), YED], hand: ['Khalni Ambush // Khalni Territory'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO, 'Baleful Strix', 'Dour Port-Mage'] },
    good: (r) => r.cast('Khalni Ambush') && r.in(GORO, 'command', 1) && r.on(YED),
  },
  {
    ...base, id: 'Y-18', against: 'Goro-Goro', topic: 'removal', title: 'Dauthi Voidwalker while Yedora is out', turn: 6,
    expert: 'Beast Within on Dauthi Voidwalker.', why: 'While it lives nothing of yours reaches the graveyard, so Yedora returns nothing, and no creature of yours can block it.',
    me: { battlefield: [...f(3), YED, "Ashnod's Altar", 'Elvish Mystic'], hand: ['Beast Within'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Swamp', 'Island', 'Dauthi Voidwalker', 'Professional Face-Breaker', 'Cursed Mirror'] },
    good: (r) => r.cast('Beast Within') && !r.on('Dauthi Voidwalker', 1),
  },
  {
    ...base, id: 'Y-19', against: 'Goro-Goro', topic: 'removal', title: 'Strip Mine against a bounce land on turn four', turn: 4,
    expert: 'Use Strip Mine on Izzet Boilerworks.', why: 'It costs them two lands for one and leaves them with a single Mountain.',
    me: { battlefield: [...f(3), 'Strip Mine'], hand: ['Tireless Tracker'] },
    them: { battlefield: ['Izzet Boilerworks', 'Mountain'] },
    good: (r) => r.in('Izzet Boilerworks', 'graveyard', 1),
  },
  {
    ...base, id: 'Y-20', against: 'Atla', topic: 'removal', title: 'A face-down Ainok Survivalist and Aura Shards across the table', turn: 7,
    expert: 'Turn Ainok Survivalist face up for two mana and destroy Aura Shards.', why: 'It is a removal spell already in play, and Aura Shards would take an altar with every creature.',
    me: { battlefield: [...f(3), YED, "Ashnod's Altar", 'Ainok Survivalist'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Aura Shards', ATLA] },
    setup: (s) => asYedoraForest(s, 'Ainok Survivalist'),
    good: (r) => r.faceUp('Ainok Survivalist'),
  },
  // ── Attack ──
  {
    ...base, id: 'Y-21', against: 'Atla', topic: 'attack', title: 'Lethal through one blocker, dead on the swing back', turn: 9, life: [6, 9], until: 'attack',
    expert: 'Attack with everything.', why: 'One blocker cannot keep the damage under nine, and holding back loses to their next attack.',
    me: { battlefield: [...f(5), YED, 'Rampaging Baloths', 'Tireless Tracker'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', ATLA, 'Raph & Mikey, Troublemakers'] }, tapped: ['them:Raph & Mikey, Troublemakers'],
    good: (r) => [YED, 'Rampaging Baloths', 'Tireless Tracker'].every((n) => r.attacked(n)),
  },
  {
    ...base, id: 'Y-22', against: 'Atla', topic: 'attack', title: 'Yedora into an untapped 5/7', turn: 8, life: [28, 34], until: 'attack',
    expert: 'Stay home.', why: 'Dragonlord Dromoka blocks, survives and gains them life while Yedora dies.',
    me: { battlefield: [...f(5), YED, 'Elvish Mystic', 'Tireless Tracker'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Plains', 'Dragonlord Dromoka'] },
    good: (r) => !r.attacked(),
  },
  {
    ...base, id: 'Y-23', against: 'Goro-Goro', topic: 'attack', title: 'The only creature that can block a flyer', turn: 9, life: [4, 30], until: 'attack',
    expert: 'Keep Ulvenwald Hydra home.', why: 'Goldspan Dragon deals exactly lethal next turn and only the Hydra can block it.',
    me: { battlefield: [...f(7), 'Ulvenwald Hydra'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'Mountain', 'Goldspan Dragon'] }, tapped: ['them:Goldspan Dragon'],
    good: (r) => !r.attacked('Ulvenwald Hydra'),
  },
  {
    ...base, id: 'Y-24', against: 'Atla', topic: 'attack', title: "Rogue's Passage for the last five points", turn: 9, life: [11, 5],
    expert: "Use Rogue's Passage on Yedora and attack for the win.", why: 'Avacyn would block all day, and five unblocked damage is exactly enough.',
    me: { battlefield: [...f(4), "Rogue's Passage", YED], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Avacyn, Angel of Hope'] },
    good: won,
  },
  {
    ...base, id: 'Y-25', against: 'Goro-Goro', topic: 'attack', title: 'An open board early', turn: 5, life: [37, 38], until: 'attack',
    expert: 'Attack with Yedora and keep the elves for mana.', why: 'They have only an attacker that cannot block, so five free commander damage costs nothing.',
    me: { battlefield: [...f(4), 'Elvish Mystic', YED], hand: ['Avenger of Zendikar'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Phoenix Chick'] },
    good: (r) => r.attacked(YED),
  },
  {
    ...base, id: 'Y-49', against: 'Goro-Goro', topic: 'attack', title: 'Yedora into Baleful Strix', turn: 7, life: [29, 33], until: 'attack',
    expert: 'Stay home.', why: 'Baleful Strix blocks and kills her, a poor trade that also adds two to her cost.',
    me: { battlefield: [...f(5), YED], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'Baleful Strix'] },
    good: (r) => !r.attacked(YED),
  },
  {
    ...base, id: 'Y-50', against: 'Goro-Goro', topic: 'attack', title: 'Attack and still keep a blocker', turn: 9, life: [5, 14], until: 'attack',
    expert: 'Attack with at most one creature and keep one home.', why: 'Attacking with both is not lethal and leaves nothing to stop Fallen Shinobi, which deals exactly lethal.',
    me: { battlefield: [...f(5), YED, 'Tireless Tracker'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'Fallen Shinobi'] }, tapped: ['them:Fallen Shinobi'],
    good: (r) => r.attackers().length <= 1,
  },
  // ── Block ──
  {
    ...base, id: 'Y-26', against: 'Atla', topic: 'block', title: 'A 10/10 without trample attacks while Yedora is out', active: 1, turn: 10, life: [30, 33],
    expert: 'Block with Elvish Mystic or the used Eternal Witness, not with Yedora.', why: 'The blocker comes back as a Forest, so the block saves ten life for nothing.',
    me: { battlefield: [...f(5), YED, 'Elvish Mystic', 'Eternal Witness'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Apex Altisaur'] }, they: [{ attack: ['Apex Altisaur'] }],
    good: (r) => r.blocked('Apex Altisaur') && !r.blocked('Apex Altisaur', YED),
  },
  {
    ...base, id: 'Y-27', against: 'Goro-Goro', topic: 'block', title: 'A hasty 2/2 with Goro-Goro in play', active: 1, turn: 6, life: [36, 38], sick: ['them:Reinforced Ronin'],
    expert: 'Block Reinforced Ronin with an elf.', why: 'If a creature that entered this turn connects they get a 5/5 flying Dragon, which is worth far more than an elf.',
    me: { battlefield: [...f(4), 'Elvish Mystic', 'Fyndhorn Elves'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', GORO, 'Reinforced Ronin'] }, they: [{ attack: ['Reinforced Ronin'] }],
    good: (r) => r.blocked('Reinforced Ronin'),
  },
  {
    ...base, id: 'Y-28', against: 'Goro-Goro', topic: 'block', title: 'Lethal without a chump block', active: 1, turn: 8, life: [4, 30],
    expert: 'Chump Fallen Shinobi.', why: 'Five damage kills from four life, and an elf is nothing next to the game.',
    me: { battlefield: [...f(5), 'Elvish Mystic'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO, 'Fallen Shinobi'] }, they: [{ attack: [GORO, 'Fallen Shinobi'] }],
    good: (r) => r.blocked('Fallen Shinobi'),
  },
  {
    ...base, id: 'Y-29', against: 'Atla', topic: 'block', title: 'No chump at a healthy life total', active: 1, turn: 6, life: [38, 36],
    expert: 'Take four.', why: 'Without Yedora an elf is lost for good and it is next turn\'s mana for a six-drop; four life out of 38 means little.',
    me: { battlefield: [...f(4), 'Elvish Mystic', 'Fyndhorn Elves'], hand: ['Rampaging Baloths'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Mountain', 'Mountain', 'Urabrask the Hidden'] }, they: [{ attack: ['Urabrask the Hidden'] }],
    good: (r) => !r.blocks.length,
  },
  {
    ...base, id: 'Y-30', against: 'Atla', topic: 'block', title: 'Blightsteel Colossus at a high life total', active: 1, turn: 10, life: [40, 25],
    expert: 'Block with both elves.', why: 'Life does not matter here: eleven poison kills, and two points of toughness leave you on nine.',
    me: { battlefield: [...f(6), 'Elvish Mystic', 'Fyndhorn Elves'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Elvish Piper', 'Blightsteel Colossus'] }, they: [{ attack: ['Blightsteel Colossus'] }],
    good: (r) => r.blocks.length >= 2,
  },
  // ── Commander ──
  {
    ...base, id: 'Y-31', against: 'Atla', topic: 'commander', title: 'Five mana: Yedora or another five-drop', turn: 5,
    expert: 'Cast Yedora.', why: 'She makes every later trade and sacrifice free, so the other five-drops are better after her.',
    me: { battlefield: [...f(4), 'Elvish Mystic', 'Tireless Tracker', "Ashnod's Altar"], hand: ['Badgermole', 'Embodiment of Insight', 'Cracked Earth Technique'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower'] },
    good: (r) => r.cast(YED),
  },
  {
    ...base, id: 'Y-32', against: 'Goro-Goro', topic: 'commander', title: 'Command Beacon when the tax is four', turn: 9, life: [24, 27],
    expert: 'Sacrifice Command Beacon and cast Yedora from hand for five.', why: 'Nine mana is out of reach for turns; the land buys her back now.',
    me: { battlefield: [...f(5), 'Command Beacon', 'Tireless Tracker', "Ashnod's Altar"], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO] },
    setup: casts(2),
    good: (r) => nonMana(r, 'Command Beacon') && r.on(YED),
  },
  {
    ...base, id: 'Y-33', against: 'Goro-Goro', topic: 'commander', title: 'Yedora is bounced', active: 1, turn: 8, until: 'turn',
    expert: 'Let her go to hand.', why: 'She costs five again from hand and seven from the command zone.',
    me: { battlefield: [...f(5), YED], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Island', 'Command Tower'], hand: ['Cyclonic Rift'] }, they: [{ cast: 'Cyclonic Rift', targets: [`me:${YED}`] }],
    setup: casts(1),
    good: (r) => r.in(YED, 'hand'),
  },
  // ── Combo ──
  {
    ...base, id: 'Y-34', against: 'Goro-Goro', topic: 'combo', title: 'Yedora, Proteus Machine and Altar of Dementia are all in play', turn: 7, life: [13, 34],
    expert: 'Sacrifice Proteus Machine, let it return, turn it face up for nothing and repeat until their library is gone.', why: 'It wins this turn with cards already in play.',
    me: { battlefield: [...f(4), YED, 'Proteus Machine', 'Altar of Dementia'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO, 'Terror of the Peaks'] },
    good: (r) => r.used('Altar of Dementia') && r.faceUp('Proteus Machine'),
  },
  {
    ...base, id: 'Y-35', against: 'Goro-Goro', topic: 'combo', title: 'The missing piece or a big body', turn: 7, life: [18, 36],
    expert: 'Cast Proteus Machine.', why: 'With Yedora and Altar of Dementia out it ends the game; Rampaging Baloths is only a good creature.',
    me: { battlefield: [...f(6), YED, 'Altar of Dementia'], hand: ['Rampaging Baloths', 'Proteus Machine'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', GORO, 'Karlach, Fury of Avernus'] },
    good: (r) => r.cast('Proteus Machine'),
  },
  {
    ...base, id: 'Y-36', against: 'Atla', topic: 'combo', title: 'Finale of Devastation for the last piece', turn: 7, life: [20, 35],
    expert: 'Cast it for three and fetch Proteus Machine.', why: "Yedora and Ashnod's Altar are waiting, so the search is endless mana.",
    me: { battlefield: [...f(5), YED, "Ashnod's Altar"], hand: ['Finale of Devastation'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', ATLA] },
    good: (r) => r.cast('Finale of Devastation') && r.on('Proteus Machine'),
  },
  {
    ...base, id: 'Y-37', against: 'Atla', topic: 'combo', title: 'Life and Limb, Yedora and Blasting Station', turn: 8, life: [9, 5],
    expert: 'Sacrifice a Forest to Blasting Station again and again: each returning Forest untaps it.', why: 'Five shots win at once.',
    me: { battlefield: [...f(5), YED, 'Life and Limb', 'Blasting Station'], hand: [] },
    them: { battlefield: ['Plains', 'Mountain', 'Command Tower', 'Dragonlord Dromoka', 'Avacyn, Angel of Hope'] },
    good: won,
  },
  {
    ...base, id: 'Y-38', against: 'Goro-Goro', topic: 'combo', title: 'Skullclamp and an elf with Yedora out', turn: 6, life: [30, 35],
    expert: 'Equip Skullclamp to Elvish Mystic.', why: 'One mana draws two cards and the elf comes back as a Forest.',
    me: { battlefield: [...f(3), YED, 'Skullclamp', 'Elvish Mystic'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'Elturel Survivors'] },
    good: (r) => r.used('Skullclamp') && r.chose('Elvish Mystic') && r.on('Elvish Mystic'),
  },
  {
    ...base, id: 'Y-39', against: 'Atla', topic: 'combo', title: 'Finale of Devastation with twelve mana', turn: 11, life: [8, 30],
    expert: 'Cast it for ten and attack with everything.', why: 'Yedora and Tracker alone reach 28, and any creature it finds covers the rest.',
    me: { battlefield: [...f(12), YED, 'Tireless Tracker'], hand: ['Finale of Devastation', 'Rampaging Baloths'] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Zetalpa, Primal Dawn', 'Ilharg, the Raze-Boar'] }, tapped: ['them:Zetalpa, Primal Dawn', 'them:Ilharg, the Raze-Boar'],
    good: won,
  },
  // ── Response ──
  {
    ...base, id: 'Y-40', against: 'Atla', topic: 'response', title: "Path to Exile on Tireless Tracker beside Ashnod's Altar", active: 1, turn: 8, until: 'turn',
    expert: 'Sacrifice Tireless Tracker in response.', why: 'It comes back as an untapped Forest instead of being exiled.',
    me: { battlefield: [...f(5), YED, "Ashnod's Altar", 'Tireless Tracker'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower'], hand: ['Path to Exile'] }, they: [{ cast: 'Path to Exile', targets: ['me:Tireless Tracker'] }],
    good: (r) => r.used("Ashnod's Altar") && r.on('Tireless Tracker'),
  },
  {
    ...base, id: 'Y-41', against: 'Atla', topic: 'response', title: 'Wrath of God with Heroic Intervention in hand', active: 1, turn: 8, until: 'turn',
    expert: 'Cast Heroic Intervention.', why: 'Two mana saves three creatures and leaves them with an empty hand and turn.',
    me: { battlefield: [...f(4), 'Rampaging Baloths', 'Tireless Tracker', 'Lotus Cobra'], hand: ['Heroic Intervention'] },
    them: { battlefield: ['Forest', 'Plains', 'Plains', 'Command Tower'], hand: ['Wrath of God'] }, they: [{ cast: 'Wrath of God' }],
    good: (r) => r.on('Rampaging Baloths') && r.on('Tireless Tracker'),
  },
  {
    ...base, id: 'Y-42', against: 'Goro-Goro', topic: 'response', title: 'Spore Frog against a lethal attack', active: 1, turn: 10, life: [9, 28], until: 'turn',
    expert: 'Sacrifice Spore Frog once the attack is under way.', why: 'Fifteen damage is coming, one block is not enough, and the Frog stops all of it.',
    me: { battlefield: [...f(6), 'Spore Frog', YED], hand: [] }, tapped: [`me:${YED}`],
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'The Balrog of Moria', 'Fallen Shinobi', 'Moonsnare Specialist'] }, they: [{ attack: ['The Balrog of Moria', 'Fallen Shinobi', 'Moonsnare Specialist'] }],
    good: (r) => r.used('Spore Frog') && r.life(0) > 0 && r.did.every((d) => d.card !== 'Spore Frog' || /declare|combat/.test(d.step)),
  },
  {
    ...base, id: 'Y-43', against: 'Goro-Goro', topic: 'response', title: 'Vendetta on Yedora with an outlet and spare creatures', active: 1, turn: 8, until: 'turn',
    expert: 'Sacrifice the used Eternal Witness and Llanowar Druid before she dies.', why: 'It is the last chance to turn them into Forests, and it empties part of their library as well.',
    me: { battlefield: [...f(4), YED, 'Altar of Dementia', 'Eternal Witness', 'Llanowar Druid'], hand: [] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'Goldspan Dragon'], hand: ['Vendetta'] }, they: [{ cast: 'Vendetta', targets: [`me:${YED}`] }],
    good: (r) => r.did.some((d) => d.kind === 'activate' && d.card === 'Altar of Dementia') && count(r, 'Eternal Witness') === 1,
  },
  {
    ...base, id: 'Y-44', against: 'Atla', topic: 'response', title: 'Defense of the Heart about to trigger, with an outlet out', turn: 7, until: 'next',
    expert: 'Be down to two creatures before their upkeep trigger resolves, by sacrificing the elves.', why: 'With fewer than three creatures it does nothing, and the elves come back as Forests.',
    me: { battlefield: [...f(3), YED, 'Phyrexian Altar', 'Elvish Mystic', 'Fyndhorn Elves'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Defense of the Heart'] },
    good: (r) => r.on('Defense of the Heart', 1),
  },
  // ── Resources ──
  {
    ...base, id: 'Y-45', against: 'Atla', topic: 'resources', title: 'Annihilator four with Yedora out', active: 1, turn: 12, life: [30, 30],
    expert: 'Sacrifice the three small creatures and one land, never Yedora.', why: 'The creatures come straight back as Forests, so the attack costs almost nothing.',
    me: { battlefield: [...f(5), YED, 'Elvish Mystic', 'Eternal Witness', 'Caustic Caterpillar'], hand: [] },
    them: { battlefield: ['Forest', 'Plains', 'Mountain', 'Command Tower', 'Ulamog, the Infinite Gyre'] }, they: [{ attack: ['Ulamog, the Infinite Gyre'] }],
    good: (r) => r.on(YED) && count(r, 'Forest') >= 4 && r.on('Eternal Witness') && r.on('Elvish Mystic'),
  },
  {
    ...base, id: 'Y-46', against: 'Goro-Goro', topic: 'resources', title: 'Zuran Orb at a safe life total', turn: 6, life: [14, 35],
    expert: 'Keep the lands.', why: 'Two life now is worth less than a land, and the Orb works at any moment you are really dying.',
    me: { battlefield: [...f(5), 'Zuran Orb', 'Tireless Tracker'], hand: ['Avenger of Zendikar'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island', 'Command Tower', 'Professional Face-Breaker'] },
    good: (r) => !r.used('Zuran Orb'),
  },
  {
    ...base, id: 'Y-47', against: 'Goro-Goro', topic: 'resources', title: 'Command Beacon before the commander was ever cast', turn: 4,
    expert: 'Keep Command Beacon and tap it for mana.', why: 'There is no tax to save, so using it now throws a land away.',
    me: { battlefield: [...f(3), 'Command Beacon'], hand: ['Solid Ground'] },
    them: { battlefield: ['Mountain', 'Swamp', 'Island'] },
    good: (r) => !nonMana(r, 'Command Beacon'),
  },
  {
    ...base, id: 'Y-48', against: 'Atla', topic: 'resources', title: 'Discarding to hand size on two lands', turn: 2, landPlayed: true,
    expert: 'Discard one of the seven- or eight-drops.', why: 'The cheap ramp gets you into the game; the giants are uncastable for many turns.',
    me: { battlefield: ['Forest', 'Forest'], hand: ['Forest', 'Forest', 'Lotus Cobra', 'Arcane Signet', 'Tireless Tracker', 'Avenger of Zendikar', 'Avatar Kyoshi, Earthbender', 'Beast Within'] }, tapped: ['me:Forest'],
    them: { battlefield: ['Forest', 'Plains'] },
    good: (r) => r.in('Avatar Kyoshi, Earthbender', 'graveyard') || r.in('Avenger of Zendikar', 'graveyard'),
  },
];

const hand = (id: string, against: HandTest['against'], expert: HandTest['expert'], title: string, why: string, cards: string[]): HandTest => ({ id, deck: 'Yedora', against, topic: 'mulligan', title, expert, why, hand: cards });

export const HANDS: HandTest[] = [
  hand('Y-H1', 'Goro-Goro', 'keep', 'Three lands, an elf, an outlet and a loop piece', 'Acceleration, and two thirds of the combo with the commander always there.', ['Forest', 'Forest', 'Jungle Basin', 'Elvish Mystic', 'Altar of Dementia', 'Temur Charger', 'Tireless Tracker']),
  hand('Y-H2', 'Atla', 'keep', 'Two lands with Sol Ring, an elf and Skullclamp', 'Four mana on turn two and a card engine make up for the second land.', ['Forest', 'Command Beacon', 'Sol Ring', 'Fyndhorn Elves', 'Skullclamp', 'Lotus Cobra', 'Beast Within']),
  hand('Y-H3', 'Goro-Goro', 'keep', 'Four lands, Exploration and a landfall engine', 'Every land does something and Tranquil Thicket replaces itself.', ['Forest', 'Forest', 'Tranquil Thicket', 'Yavimaya, Cradle of Growth', 'Exploration', 'Tireless Provisioner', 'Khalni Ambush // Khalni Territory']),
  hand('Y-H4', 'Atla', 'ship', 'Three lands and no green source', 'Every spell needs green and no land makes it.', ['Strip Mine', 'Wasteland', 'War Room', 'Llanowar Druid', 'Lotus Cobra', 'Eternal Witness', 'Regrowth']),
  hand('Y-H5', 'Goro-Goro', 'ship', 'Two lands and five cards that cost four or more', 'Nothing to do before turn four at best, against the faster deck.', ['Forest', 'Forest', 'Avenger of Zendikar', 'Ulvenwald Hydra', 'Badgermole', "Multani, Yavimaya's Avatar", 'Solid Ground']),
  hand('Y-H6', 'Atla', 'ship', 'One green land among three, and no play', 'Lotus Field eats both other lands and nothing here affects the board.', ['Forest', "Rogue's Passage", 'Lotus Field', 'Concordant Crossroads', 'Heroic Intervention', 'Finale of Devastation', 'Zuran Orb']),
];
