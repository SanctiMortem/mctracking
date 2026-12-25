/**
 * Computer vs computer, whole games, through the real engine with the table's auto-pass, the way
 * a phone runs a game against the computer. Made-up cards in two Commander decks (creatures with
 * keywords, removal, burn, card draw, a mana rock, an Aura, an X spell, a modal spell, and a card
 * the engine can't read). Every game must end with a winner: no stall, no stuck engine, no
 * exception. The same with the app's real decks is `npx tsx rules/scripts/ai-sim.ts` (local data).
 */
import type { CardDef, TableDeck } from '@/game';
import { faults } from '@/rules/ai/driver';
import { simulateGame, type SimResult } from '@/rules/ai/simulate';
import { behaviourFor } from '@/rules/engine/catalog';
import { withTokens } from '@/rules/engine/tokens';
import type { CardBehaviour } from '@/rules/behaviour/types';

type Spec = [typeLine: string, text: string, manaCost: string, manaValue: number, pt?: [string, string], colors?: string[]];

const CARDS: Record<string, Spec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', '', 0],
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)', '', 0],
  Island: ['Basic Land — Island', '({T}: Add {U}.)', '', 0],
  'Moss Warden': ['Legendary Creature — Elf Druid', 'Vigilance', '{2}{G}{R}', 4, ['4', '4'], ['G', 'R']],
  'Tide Sage': ['Legendary Creature — Merfolk Wizard', 'Flying\nWhen Tide Sage enters, draw a card.', '{2}{U}{G}', 4, ['3', '3'], ['G', 'U']],
  'Grove Bear': ['Creature — Bear', '', '{1}{G}', 2, ['2', '2'], ['G']],
  'Ember Hound': ['Creature — Dog', 'Haste', '{1}{R}', 2, ['2', '1'], ['R']],
  'Ridge Brute': ['Creature — Giant', 'Trample', '{3}{G}', 4, ['4', '4'], ['G']],
  'Old Wurm': ['Creature — Wurm', 'Trample', '{5}{G}{G}', 7, ['7', '7'], ['G']],
  'Venom Asp': ['Creature — Snake', 'Deathtouch', '{1}{G}', 2, ['1', '2'], ['G']],
  'Gull Scout': ['Creature — Bird', 'Flying', '{1}{U}', 2, ['1', '1'], ['U']],
  'Reef Serpent': ['Creature — Serpent', '', '{4}{U}{U}', 6, ['5', '6'], ['U']],
  'Cloud Drake': ['Creature — Drake', 'Flying', '{3}{U}', 4, ['3', '3'], ['U']],
  'Mender Monk': ['Creature — Human Monk', 'Lifelink', '{2}{G}', 3, ['2', '3'], ['G']],
  'Spark Bolt': ['Instant', 'Spark Bolt deals 3 damage to any target.', '{R}', 1, undefined, ['R']],
  'Fell Blow': ['Sorcery', 'Destroy target creature.', '{2}{G}', 3, undefined, ['G']],
  'Deep Study': ['Sorcery', 'Draw two cards.', '{2}{U}', 3, undefined, ['U']],
  'Wild Blaze': ['Sorcery', 'Wild Blaze deals X damage to any target.', '{X}{R}', 1, undefined, ['R']],
  'Fork Path': ['Sorcery', 'Choose one —\n• You gain 4 life.\n• Draw a card.', '{1}{G}', 2, undefined, ['G']],
  'Stone Idol': ['Artifact', '{T}: Add one mana of any color.', '{2}', 2],
  'Oak Mantle': ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +2/+2.', '{1}{G}', 2, undefined, ['G']],
  'Moon Riddle': ['Sorcery', 'Rearrange the moons of a distant plane in a way nobody can read.', '{1}{U}', 2, undefined, ['U']],
};

const def = (name: string): CardDef => {
  const [typeLine, oracleText, manaCost, manaValue, pt, colors] = CARDS[name];
  return { id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: colors ?? [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost: manaCost || null, manaValue };
};
const deck = (id: string, commander: string, list: Record<string, number>): TableDeck => ({ deckId: id, name: id, commanders: [def(commander)], library: Object.entries(list).map(([n, quantity]) => ({ def: def(n), quantity })) });

const GREEN_RED = deck('Gruul', 'Moss Warden', { Forest: 14, Mountain: 10, 'Grove Bear': 4, 'Ember Hound': 4, 'Ridge Brute': 3, 'Old Wurm': 2, 'Venom Asp': 3, 'Mender Monk': 3, 'Spark Bolt': 4, 'Fell Blow': 3, 'Wild Blaze': 2, 'Fork Path': 2, 'Stone Idol': 2, 'Oak Mantle': 2, 'Moon Riddle': 1 });
const BLUE_GREEN = deck('Simic', 'Tide Sage', { Forest: 12, Island: 12, 'Grove Bear': 4, 'Gull Scout': 4, 'Cloud Drake': 3, 'Reef Serpent': 2, 'Venom Asp': 3, 'Ridge Brute': 3, 'Deep Study': 3, 'Fell Blow': 3, 'Fork Path': 3, 'Stone Idol': 3, 'Oak Mantle': 2, 'Moon Riddle': 2 });

const behaviours = new Map<string, CardBehaviour | null>(Object.keys(CARDS).map((n) => [n, behaviourFor(def(n), {})]));
const behaviourOf = withTokens((id: string) => behaviours.get(id) ?? null);

const GAMES = 24;

describe('computer vs computer, whole games', () => {
  const results: SimResult[] = [];
  beforeAll(() => {
    const real = Math.random;
    for (let seed = 1; seed <= GAMES; seed++) {
      // The engine's own shuffles use Math.random: seeded, so a failing seed replays.
      let m = seed * 7919;
      Math.random = () => { m = (m * 16807) % 2147483647; return (m - 1) / 2147483646; };
      const decks = seed % 3 === 0 ? [GREEN_RED, GREEN_RED] : seed % 2 ? [GREEN_RED, BLUE_GREEN] : [BLUE_GREEN, GREEN_RED];
      // (90, not 60: seed 9 is a slow mirror match, both hands kept for their lands and curve; it is won on turn 66.)
      results.push(simulateGame(decks, behaviourOf, { seed, maxTurns: 90 }));
    }
    Math.random = real;
  }, 240_000);

  it(`${GAMES} games all end with a winner: no stall, no stuck engine, no exception`, () => {
    const bad = results.map((r, i) => ({ seed: i + 1, ...r })).filter((r) => r.end !== 'win');
    expect(bad).toEqual([]);
    expect(faults).toEqual({ count: 0, last: '' }); // no decision threw
  });

  it('the games are real games: lands, spells and combat, decided by life or commander damage', () => {
    for (const r of results) {
      expect(r.turns).toBeGreaterThan(4);
      expect(r.lost.length).toBe(1);
      expect(['life', 'commander_damage', 'library', 'poison']).toContain(r.lost[0].reason);
    }
    // No window of moves that loops: the longest run without the step changing stays small.
    expect(Math.max(...results.map((r) => r.longestWindow))).toBeLessThan(60);
  });
});
