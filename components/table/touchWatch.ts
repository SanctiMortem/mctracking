/**
 * The table's safety net for touches (Gabo, 2026-12-24: "the match sometimes gets stuck … can't tap on Cast, or
 * on hide hand, or on the battlefield"). Two things can leave the table silently dead, and both show in the touches:
 *
 *  - `buttons`: a finger lands on a card (the gesture layer says so) but React Native never hears of that touch, so
 *    no button can answer. Seen twice in a row, the table's views are made anew, which drops the stuck recognizer.
 *  - `covered`: a sheet counts as open, yet a finger reaches the board under it. A sheet on screen covers the
 *    board, so that sheet is not on screen (iOS drops a Modal shown while another closes), and everything that
 *    waits for it waits for nothing. The table then says so, with one tap to put it right.
 *
 * No timers guessing at what is visible: a touch is the only sure sign (see QuestionPrompt).
 */

/** The gesture layer and React Native report the same finger within this time. */
export const TOUCH_MATCH_MS = 300;
/** A sheet fading in does not cover the board yet. */
export const SHEET_IN_MS = 1200;
/** This many card touches in a row unheard by React Native: the buttons are dead. */
export const DEAD_AFTER = 2;

export class TouchWatch {
  private heardAt = -Infinity;
  private unheard = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private onDead: () => void, private now: () => number = Date.now) {}
  /** React Native heard a finger on the board (its root's onTouchStart). */
  heard() { this.heardAt = this.now(); this.unheard = 0; }
  /** The gesture layer felt a finger on a card. */
  card() {
    if (this.timer) return;
    const at = this.now();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.heardAt >= at - TOUCH_MATCH_MS) return;
      this.unheard += 1;
      if (this.unheard >= DEAD_AFTER) { this.unheard = 0; this.onDead(); }
    }, TOUCH_MATCH_MS);
  }
  stop() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
}

let listener: (() => void) | null = null;
/** Called by every card's gesture (DragLayer) as a finger comes down. */
export function noteCardTouch() { listener?.(); }
export function onCardTouch(f: (() => void) | null) { listener = f; }

/** What went wrong with touches on this phone, newest last, for "Copy game state". */
const reports: string[] = [];
export const touchReports = (): readonly string[] => reports;
export function noteTouchReport(line: string) {
  reports.push(`${new Date().toISOString()} ${line}`);
  if (reports.length > 10) reports.shift();
  console.warn('[table-touch]', line);
}
