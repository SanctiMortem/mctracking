/** The sizes and times of the approved prototype (points on a 375 wide phone; ms). */
export const SHOW = {
  spell: 96, corner: 5, overLine: 56, top: 44, from: 30, plate: 9, lit: 1.2,
  /** The plate's foot stays this far over the gold line; with the lane open the spell hangs this far under that line. */
  clear: 8, under: 12,
  /** The plate with one line of words, and what the second adds. */
  oneLine: 31, line: 17,
  go: 420, fade: 300, dim: 360, words: 200, still: 120, back: 200,
  /** The result: what happened to the card, how long it is held, and when everything is gone after the leave began. */
  land: 330, hold: 1100, away: 520,
  /** Its arrows start one after another, this far apart; six of them closer, so the last lands no later. */
  step: 120, stepSix: 90,
  /** The hold gives way to what the steps before it took (drawing, measuring), so the whole is no longer than it says; never under this. */
  leastHold: 700,
  /** Three frames kept for what no clock sees: the drawing it begins with, and the two it leaves with. */
  frames: 50,
  /** On its way to the hand (`go`, which slows down as it ends) it is as good as there by now: the hand takes it, and it fades. */
  take: 230,
  /** How long the spell stays after you passed while the others still think. */
  linger: 1500,
} as const;
export const DIM = 0.62;
