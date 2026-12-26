/** Which games the stability gate plays (rules/scripts/stability.ts), and the invariants with it. */
export interface Game { seats: 2 | 4; seed: number; decks: number[] }

/** The games: the decks walked so that each plays as often as the others, against ones that change every round. */
export function theGames(decks: number, TWO: number, FOUR: number, SEED: number): Game[] {
  const two = Array.from({ length: TWO }, (_, g) => { const a = g % decks; return { seats: 2 as const, seed: SEED + g, decks: [a, (a + 1 + (Math.floor(g / decks) * 11 + 5) % Math.max(1, decks - 1)) % decks] }; });
  const four = Array.from({ length: FOUR }, (_, g) => ({ seats: 4 as const, seed: SEED + 1000 + g, decks: [0, 1, 2, 3].map((k) => (g * 4 + k * (1 + Math.floor((g * 4) / decks))) % decks) }));
  // Short and long ones mixed, so the processes end together.
  return [...two, ...four].map((g, i) => ({ g, at: g.seats === 2 ? i / Math.max(1, TWO) : (i - TWO) / Math.max(1, FOUR) })).sort((a, b) => a.at - b.at).map((x) => x.g);
}
