/**
 * The computer opponent (Labs "Play against the computer"): the seam every opponent fits.
 *
 * An opponent is given the table as ITS seat may see it (`viewFor(state, seat)`: other hands and
 * libraries are placeholders, the rules snapshot holds only its own question) and returns one rules
 * action the engine offers (rules/engine/live.ts `RulesAction`). The engine is the referee: anything
 * it refuses is noted with `noteRefusal` and the driver (driver.ts) falls back to a plain choice, so
 * an opponent can never take an illegal action or stall the game.
 *
 * Today there is one built-in opponent (player.ts, `AiPlayer`). Another (an LLM, a stronger search)
 * only has to implement `Opponent`; nothing else changes.
 */
import type { SeatId, TableState } from '@/game/types';
import type { RulesAction } from '@/rules/engine/live';

/** One play the opponent weighed in a decision (its own data, with its own hidden cards: never public table text). */
export interface Considered {
  /** The play in plain words, with the card's name ("cast Llanowar Elves"). */
  what: string;
  /** How good it looked, on the scale of that decision. */
  value?: number;
  /** Why it was chosen, or passed over ("can't pay", "would do nothing: …", "held for ninjutsu"). */
  why?: string;
  chosen?: boolean;
}

/** A creature that didn't attack, or was kept in hand past the first main phase, and why (its own data, like `Considered`). */
export interface StayedHome { what: string; why: string }

export interface Opponent {
  readonly seat: SeatId;
  /** The next action for this seat, or null when it has nothing to say (the driver then passes). */
  decide(view: TableState): RulesAction | null;
  /** The engine refused `key` (`cast:<iid>`, `act:<iid>:<index>`, `land:<iid>`, or an action kind): don't try it again this turn. */
  noteRefusal(key: string, turn: number): void;
  /** The reason behind the last decision, in words (tests and the simulation read it). */
  readonly why: string;
  /** The last decision: the play chosen, then the best others it weighed (5 in all at most). */
  readonly considered?: readonly Considered[];
  /** Every possible attacker the last decision left at home, and any creature it held until main 2 (20 lines at most). */
  readonly stayedHome?: readonly StayedHome[];
}

/** A seeded random source (0 ≤ x < 1). */
export type Rng = () => number;

/** mulberry32: small and seeded, so a seed replays the same choices. */
export function rngOf(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * How the built-in opponent weighs its choices. One level ships ("normal"); "easy" and "hard" are
 * meant to be new weight sets, not new code (weights.ts).
 */
export interface Weights {
  /** 0 = always the best-scored choice; 1 = choices mostly random among the legal ones. */
  randomness: number;
  /** Chance to skip developing (casting a permanent) on a turn: an easy opponent builds slower. */
  skipDevelop: number;
  /** Score for each point of mana value of a spell to cast. */
  manaValue: number;
  /** Extra score for casting the commander. */
  commander: number;
  /** Extra score for a creature, per point of power + toughness. */
  body: number;
  /** Extra score for ramp (mana rocks, dorks, land searches) while it has fewer than `rampUntil` lands. */
  ramp: number;
  rampUntil: number;
  /** Extra score for removal aimed at an opponent's permanent. */
  removal: number;
  /** A board wipe only when the opponents have at least this many more creatures than it does. */
  wipeMargin: number;
  /** Attack into a block that trades when its creature is worth at most this share of the blocker's value. */
  tradeRatio: number;
  /** Keep blockers home while the opponents' crack-back would leave it at this much life or less. */
  safetyLife: number;
  /** Chump-block once the damage coming through would leave it at this much life or less. */
  chumpLife: number;
  /** Most non-pass actions in one priority window (same turn, step and stack size) before it just passes. */
  maxActionsPerWindow: number;
}
