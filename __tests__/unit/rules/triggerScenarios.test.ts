/**
 * Trigger scenarios end to end (rules/engine/scenarios.ts): detect → stack →
 * resolve → state-based actions → triggers again. Records come from the
 * reader run on the card text below, or from committed council records for
 * cards the reader can't read, so this runs without the generated database.
 * `rules/scripts/trigger-bench.ts` runs the same scenarios against rules.db.
 */
import type { CardDef } from '@/game/types';
import { readCard } from '@/rules/behaviour/read';
import { loadCouncilFiles } from '@/rules/behaviour/store';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { SCENARIOS } from '@/rules/engine/scenarios';
import { keywordMatcher } from '@/rules/oracle/analyze';

const CARDS: Record<string, { type: string; text?: string; pt?: [string, string]; council?: true; colors?: string[]; mv?: number }> = {
  "Blood Artist": { type: "Creature \u2014 Vampire", text: "Whenever this creature or another creature dies, target player loses 1 life and you gain 1 life.", pt: ["0", "1"] },
  "Zulaport Cutthroat": { type: "Creature \u2014 Human Rogue Ally", text: "Whenever this creature or another creature you control dies, each opponent loses 1 life and you gain 1 life.", pt: ["1", "1"] },
  "Grizzly Bears": { type: "Creature \u2014 Bear", text: "", pt: ["2", "2"], colors: ["G"] },
  "Wrath of God": { type: "Sorcery", text: "Destroy all creatures. They can't be regenerated." },
  "Forest": { type: "Basic Land \u2014 Forest", text: "({T}: Add {G}.)" },
  "Cruel Celebrant": { type: "Creature \u2014 Vampire", text: "Whenever this creature or another creature or planeswalker you control dies, each opponent loses 1 life and you gain 1 life.", pt: ["1", "2"] },
  "Teysa Karlov": { type: "Legendary Creature \u2014 Human Advisor", pt: ["2", "4"], council: true },
  "Murder": { type: "Instant", text: "Destroy target creature." },
  "Young Pyromancer": { type: "Creature \u2014 Human Shaman", text: "Whenever you cast an instant or sorcery spell, create a 1/1 red Elemental creature token.", pt: ["2", "1"] },
  "Guttersnipe": { type: "Creature \u2014 Goblin Shaman", text: "Whenever you cast an instant or sorcery spell, this creature deals 2 damage to each opponent.", pt: ["2", "2"] },
  "Soul Warden": { type: "Creature \u2014 Human Cleric", text: "Whenever another creature enters, you gain 1 life.", pt: ["1", "1"] },
  "Lightning Bolt": { type: "Instant", text: "Lightning Bolt deals 3 damage to any target.", colors: ["R"] },
  "Essence Warden": { type: "Creature \u2014 Elf Shaman", text: "Whenever another creature enters, you gain 1 life.", pt: ["1", "1"] },
  "Panharmonicon": { type: "Artifact", council: true },
  "Impact Tremors": { type: "Enchantment", text: "Whenever a creature you control enters, this enchantment deals 1 damage to each opponent." },
  "Raise the Alarm": { type: "Instant", text: "Create two 1/1 white Soldier creature tokens." },
  "Ravenous Chupacabra": { type: "Creature \u2014 Beast Horror", text: "When this creature enters, destroy target creature an opponent controls.", pt: ["2", "2"] },
  "Viscera Seer": { type: "Creature \u2014 Vampire Wizard", text: "Sacrifice a creature: Scry 1. (Look at the top card of your library. You may put that card on the bottom.)", pt: ["1", "1"] },
  "Esper Sentinel": { type: "Artifact Creature \u2014 Human Soldier", pt: ["1", "1"], council: true },
  "Divination": { type: "Sorcery", text: "Draw two cards." },
  "Counterspell": { type: "Instant", text: "Counter target spell." },
  "Massacre Wurm": { type: "Creature \u2014 Phyrexian Wurm", text: "When this creature enters, creatures your opponents control get -2/-2 until end of turn.\nWhenever a creature an opponent controls dies, that player loses 2 life.", pt: ["6", "5"] },
  "Kokusho, the Evening Star": { type: "Legendary Creature \u2014 Dragon Spirit", text: "Flying\nWhen Kokusho dies, each opponent loses 5 life. You gain life equal to the life lost this way.", pt: ["5", "5"] },
  "Grave Pact": { type: "Enchantment", council: true },
  "Mentor of the Meek": { type: "Creature \u2014 Human Soldier", pt: ["2", "2"], council: true },
  "Phyrexian Arena": { type: "Enchantment", text: "At the beginning of your upkeep, you draw a card and lose 1 life." },
  "Sulfuric Vortex": { type: "Enchantment", text: "At the beginning of each player's upkeep, this enchantment deals 2 damage to that player.\nIf a player would gain life, that player gains no life instead." },
  "Giant Growth": { type: "Instant", text: "Target creature gets +3/+3 until end of turn." },
  "Ball Lightning": { type: "Creature — Elemental", text: "Trample\nHaste\nAt the beginning of the end step, sacrifice this creature.", pt: ["6", "1"] },
  "Valakut, the Molten Pinnacle": { type: "Land", council: true },
  "Mountain": { type: "Basic Land — Mountain", text: "({T}: Add {R}.)" },
  "Beast Within": { type: "Instant", text: "Destroy target permanent. Its controller creates a 3/3 green Beast creature token." },
  "Morbid Opportunist": { type: "Creature — Human Rogue", pt: ["1", "3"], council: true },
  "Circuit Mender": { type: "Artifact Creature — Insect", text: "When this creature enters, you gain 2 life.\nWhen this creature leaves the battlefield, draw a card.", pt: ["2", "3"] },
  "Unsummon": { type: "Instant", text: "Return target creature to its owner's hand." },
  "Bloodghast": { type: "Creature — Vampire Spirit", pt: ["2", "1"], council: true },
  "Sanguine Bond": { type: "Enchantment", council: true },
  "Exquisite Blood": { type: "Enchantment", council: true },
  "Serra Angel": { type: "Creature — Angel", text: "Flying\nVigilance", pt: ["4", "4"], colors: ["W"] },
  "Boggart Brute": { type: "Creature — Goblin Warrior", text: "Menace", pt: ["3", "2"] },
  "Giant Spider": { type: "Creature — Spider", text: "Reach", pt: ["2", "4"] },
  "Fencing Ace": { type: "Creature — Human Soldier", text: "Double strike", pt: ["1", "1"] },
  "Youthful Knight": { type: "Creature — Human Knight", text: "First strike", pt: ["2", "1"] },
  "Colossal Dreadmaw": { type: "Creature — Dinosaur", text: "Trample", pt: ["6", "6"] },
  "Vampire Nighthawk": { type: "Creature — Vampire Shaman", text: "Flying\nDeathtouch\nLifelink", pt: ["2", "3"] },
  "Typhoid Rats": { type: "Creature — Rat", text: "Deathtouch", pt: ["1", "1"] },
  "Craw Wurm": { type: "Creature — Wurm", text: "", pt: ["6", "4"] },
  "Oran-Rief, the Vastwood": { type: "Land", council: true },
  "Llanowar Elves": { type: "Creature — Elf Druid", text: "{T}: Add {G}.", pt: ["1", "1"], colors: ["G"] },
  "Reliquary Tower": { type: "Land", text: "You have no maximum hand size.\n{T}: Add {C}." },
  "Faithless Looting": { type: "Sorcery", text: "Draw two cards, then discard two cards.\nFlashback {2}{R}", colors: ["R"] },
  "Witch's Clinic": { type: "Land", text: "{T}: Add {C}.\n{2}, {T}: Target commander gains lifelink until end of turn." },
  "Overprotect": { type: "Instant", text: "Target creature you control gets +3/+3 and gains trample, hexproof, and indestructible until end of turn.", colors: ["G"] },
  "Hieromancer's Cage": { type: "Enchantment", text: "When this enchantment enters, exile target nonland permanent an opponent controls until this enchantment leaves the battlefield.", colors: ["W"] },
  "Gilt-Leaf Palace": { type: "Land", text: "As this land enters, you may reveal an Elf card from your hand. If you don't, this land enters tapped.\n{T}: Add {B} or {G}." },
  "Ghalta, Primal Hunger": { type: "Legendary Creature — Elder Dinosaur", pt: ["12", "12"], council: true },
  "Hellrider": { type: "Creature — Devil", text: "Haste\nWhenever a creature you control attacks, this creature deals 1 damage to the player or planeswalker it's attacking.", pt: ["3", "3"] },
  "Thieving Magpie": { type: "Creature — Bird", text: "Flying\nWhenever this creature deals damage to an opponent, draw a card.", pt: ["1", "3"] },
  "Glistener Elf": { type: "Creature — Phyrexian Elf Warrior", text: "Infect", pt: ["1", "1"] },
  "Glorious Anthem": { type: "Enchantment", text: "Creatures you control get +1/+1." },
  "Turn to Frog": { type: "Instant", text: "Until end of turn, target creature loses all abilities and becomes a blue Frog with base power and toughness 1/1." },
  "Control Magic": { type: "Enchantment — Aura", text: "Enchant creature\nYou control enchanted creature." },
  "Threaten": { type: "Sorcery", text: "Untap target creature and gain control of it until end of turn. That creature gains haste until end of turn. (It can attack and {T} this turn.)" },
  "Prismatic Omen": { type: "Enchantment", council: true },
  "Ajani's Pridemate": { type: "Creature — Cat Soldier", text: "Whenever you gain life, put a +1/+1 counter on this creature.", pt: ["2", "2"] },
  "Doubling Season": { type: "Enchantment", text: "If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.\nIf an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead." },
  "Hardened Scales": { type: "Enchantment", text: "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead." },
  "Rest in Peace": { type: "Enchantment", text: "When this enchantment enters, exile all graveyards.\nIf a card or token would be put into a graveyard from anywhere, exile it instead." },
  "Watery Grave": { type: "Land — Island Swamp", text: "({T}: Add {U} or {B}.)\nAs this land enters, you may pay 2 life. If you don't, it enters tapped." },
  "Savai Triome": { type: "Land — Mountain Plains Swamp", text: "({T}: Add {R}, {W}, or {B}.)\nThis land enters tapped.\nCycling {3} ({3}, Discard this card: Draw a card.)" },
  "Spelunking": { type: "Enchantment", council: true },
  "City on Fire": { type: "Enchantment", council: true },
  "Torbran, Thane of Red Fell": { type: "Legendary Creature — Dwarf Noble", pt: ["2", "4"], council: true, colors: ["R"] },
  "Fog": { type: "Instant", council: true },
  "Cultivate": { type: "Sorcery", text: "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.", mv: 3 },
  "Plains": { type: "Basic Land — Plains", text: "({T}: Add {W}.)", mv: 0 },
  "Fierce Empath": { type: "Creature — Elf", text: "When this creature enters, you may search your library for a creature card with mana value 6 or greater, reveal it, put it into your hand, then shuffle.", pt: ["1", "1"], mv: 3 },
  "Worldly Tutor": { type: "Instant", text: "Search your library for a creature card, reveal it, then shuffle and put the card on top.", mv: 1 },
  "Demonic Tutor": { type: "Sorcery", text: "Search your library for a card, put that card into your hand, then shuffle.", mv: 2 },
  "Clone": { type: "Creature — Shapeshifter", text: "You may have this creature enter as a copy of any creature on the battlefield.", pt: ["0", "0"] },
  "Phyrexian Metamorph": { type: "Artifact Creature — Phyrexian Shapeshifter", council: true, pt: ["0", "0"] },
  "Vaultborn Tyrant": { type: "Creature — Dinosaur", council: true, pt: ["6", "6"] },
  "Helm of the Host": { type: "Legendary Artifact — Equipment", council: true },
  "Ephemerate": { type: "Instant", council: true },
  "Growth Spiral": { type: "Instant", council: true, mv: 2 },
  "Reanimate": { type: "Sorcery", council: true, mv: 1 },
  "Banisher Priest": { type: "Creature \u2014 Human Cleric", text: "When this creature enters, exile target creature an opponent controls until this creature leaves the battlefield.", pt: ["2", "2"] },
  "Kiki-Jiki, Mirror Breaker": { type: "Legendary Creature \u2014 Goblin Shaman", council: true, pt: ["2", "2"] },
  "Krenko, Mob Boss": { type: "Legendary Creature \u2014 Goblin Warrior", council: true, pt: ["3", "3"] },
  "Impulse": { type: "Instant", text: "Look at the top four cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.", mv: 2 },
  "Collected Company": { type: "Instant", text: "Look at the top six cards of your library. Put up to two creature cards with mana value 3 or less from among them onto the battlefield. Put the rest on the bottom of your library in any order.", mv: 4 },
  "Satyr Wayfinder": { type: "Creature \u2014 Satyr", council: true, pt: ["1", "1"], mv: 4 },
  "Ponder": { type: "Sorcery", council: true, mv: 1 },
  "Mayhem Devil": { type: "Creature \u2014 Devil", council: true, pt: ["3", "3"] },
  "Burgeoning": { type: "Enchantment", council: true },
  "Rite of Replication": { type: "Sorcery", council: true },
  "Martial Coup": { type: "Sorcery", council: true },
  "Monologue Tax": { type: "Enchantment", text: "Whenever an opponent casts their second spell each turn, you create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")" },
  "Grapeshot": { type: "Sorcery", text: "Grapeshot deals 1 damage to any target.\nStorm (When you cast this spell, copy it for each spell cast before it this turn. You may choose new targets for the copies.)" },
  "Twincast": { type: "Instant", text: "Copy target instant or sorcery spell. You may choose new targets for the copy." },
  "Electrodominance": { type: "Instant", council: true, mv: 2 },
  "Light Up the Stage": { type: "Sorcery", council: true, mv: 3 },
};

/** Mana values of cards used in search filters. */
const MV: Record<string, number> = { 'Colossal Dreadmaw': 6, 'Grizzly Bears': 2, Forest: 0, 'Watery Grave': 0, Mountain: 0, Plains: 0, 'Serra Angel': 5, 'Giant Growth': 1, Divination: 3 };

const council = new Map<string, CardBehaviour>();
for (const f of loadCouncilFiles()) {
  for (const [oracleId, r] of Object.entries(f.records)) {
    council.set(r.name, { oracleId, name: r.name, faces: r.faces, source: 'council', version: 2, schema: 1 } as CardBehaviour);
  }
}
const ctx = { keywords: keywordMatcher(['Flying', 'Vigilance', 'Lifelink', 'Deathtouch', 'Trample', 'Haste', 'Reach', 'Menace', 'Double strike', 'First strike', 'Infect', 'Enchant', 'Storm']) };

function card(name: string) {
  const c = CARDS[name];
  if (!c) throw new Error(`Add ${name} to CARDS`);
  const def: CardDef = { id: name, name, typeLine: c.type, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: c.colors ?? [], manaValue: c.mv ?? MV[name] ?? null, power: c.pt?.[0] ?? null, toughness: c.pt?.[1] ?? null };
  const behaviour = c.council ? council.get(name)! : readCard({ oracle_id: name, name, oracle_text: c.text ?? '', type_line: c.type }, ctx);
  if (!behaviour) throw new Error(`No council record for ${name}`);
  return { def, behaviour };
}

describe('trigger scenarios (answers checked against the Comprehensive Rules)', () => {
  it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s', (_id, s) => {
    const { checks, sandbox } = s.play(card);
    for (const c of checks) expect({ what: c.what, got: c.got }).toEqual({ what: c.what, got: c.want });
    expect(sandbox.stack.items).toEqual([]);
  });
});
