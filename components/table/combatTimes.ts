/**
 * Every time and distance of the combat lane's motion, in one place (Gabo tunes them after seeing them on his phone).
 * They are the approved board's table "The times, as one table" (docs/design/combat/play.html, branch
 * claude/combat-play-board at 3bd31276), in milliseconds and points. A tap during any of them ends the motion at once and
 * does what it was for.
 */
/** One motion: how long its cards travel, its edge (the hairline, the light, the line itself), and what only fades. */
export interface Motion { cards: number; edge: number; fade: number }
export const COMBAT_TIMES = {
  /** The line opens (three times the drawn one: "3x speed is good"). */
  open: { cards: 840, edge: 960, fade: 600 },
  /** The line closes (three times the drawn one). */
  close: { cards: 840, edge: 960, fade: 600 },
  /** A card settling after a drop, stepping back home, a blocker stepping in. */
  settle: { cards: 280, edge: 320, fade: 200 },
  /** The lane growing its second row when blocks arrive. */
  grow: { cards: 280, edge: 320, fade: 200 },
  /** "Whole table": the lane folds to its step track, and comes back by the same link or when damage arrives. */
  fold: { cards: 280, edge: 280, fade: 200 },
  /** It comes back because a card was lifted: everything is in its place before the finger can arrive. */
  unfoldLift: { cards: 200, edge: 200, fade: 150 },
  /** The light behind the player under a dragged card. */
  light: 140,
  /** A refused block or attack, in a word. */
  refusal: 1100,
  /** The answer to a gesture at the wrong step. */
  notYet: 2400,
  /** The blow (1.5 times the drawn one): a short pause; the first strike's lines, then its rest; */
  blowIn: 350,
  /** (the lane's plan, its totals and what gets through, is gone as the pause ends: it fades this long) */
  planOut: 200,
  strike: 450,
  strikeRest: 750,
  /** the blow, and the hold before the lane closes: together the time the arrows have (blowPlan.ts), one after another; */
  blow: 495,
  hold: 1350,
  /** One arrow of the blow is drawn in this long; its result shows as it lands. The next one starts `arrowStep` after it. */
  arrow: 200,
  arrowStep: 120,
  /** Its number: how long after its arrow it begins, and how long it takes to come up. */
  arrowNumber: 160,
  arrowNumberIn: 120,
  /** All of them leave as one, with the frames; before another beat a little faster. */
  arrowsOut: 200,
  arrowsNext: 150,
  /** Less motion: nothing travels, the same states fade. */
  still: 120,
} as const;

/** cubic-bezier of everything that travels. */
export const COMBAT_EASE = [0.2, 0.8, 0.2, 1] as const;
/** The card under the finger: this much larger, and this far above where it was taken. */
export const CARRY_SCALE = 1.14;
export const CARRY_LIFT = 8;
/** A creature lifted by a tap stands this part of its height nearer the middle: the board's 9 points on a card 62 high. */
export const TAP_LIFT = 9 / 62;
/** Past this many opposing creatures they fade in where they stand instead of travelling. */
export const TRAVEL_MAX = 24;
/** The blow's arrows in one beat; a hit past the last only shows what it did. */
export const BLOW_LINES = 8;
