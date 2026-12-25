/**
 * The split table (Gabo, 2026-12-25): another player's board and yours share the screen, with a line between them.
 * Pure: where the line goes, and which opponent is drawn large when there are several.
 *
 * The line, in one rule: the board that matters now gets the room.
 *  - Your turn: yours (they keep 40%). Combat you are in: half and half. Somebody else's turn, or you opened their
 *    zones: theirs (58%).
 *  - On a short table yours keeps enough to tap your cards, whatever the moment.
 *  - A board that is full size with less than its part gives the rest to the other one, so few cards leave no hole.
 *  - Dragged, it stays where you left it for as long as that moment lasts, whatever is played. The next moment moves
 *    it, and each moment remembers its own place: on your next turn it goes back to where you put it on your turn.
 *    A double tap on the handle gives the moment back to the rule.
 *
 * Several opponents: one is drawn large, the others small beside them (OpponentGlance.tsx). Large is whoever matters:
 * the one you are sending creatures at, who attacks you, whose turn it is, who has the cards a question asks about.
 * One you tapped stays large until the next of those changes.
 */
import type { TableState } from '@/game';
import type { RulesOverlay } from '@/rules/state/overlay';

const SEAT = 0;

export type Moment = 'mine' | 'combat' | 'theirs';
/** How the panes lie: one above the other, or (a phone on its side) side by side with yours on the left. */
export type Axis = 'y' | 'x';

/** The other player's part of the table. */
export const AUTO_SHARE: Record<Moment, number> = { mine: 0.4, combat: 0.5, theirs: 0.58 };
/** The least each board keeps, in points: a line of cards you can still tell apart. */
export const MIN_THEIRS = 112;
export const MIN_MINE = 150;
/** By itself the line leaves mine at least this, so on a short table (a question's bar is up) my cards can still be tapped. */
export const ROOM_MINE = 165;
/** The line doesn't move by itself for less than this part of the table while the moment lasts. */
export const LINE_STEP = 0.07;

/** Where the line may be, in points from the far edge. On a very short table the least sizes give way. */
export function lineLimits(span: number): { lo: number; hi: number } {
  'worklet';
  const lo = Math.min(MIN_THEIRS, span * 0.3);
  return { lo, hi: Math.max(span - MIN_MINE, span * 0.6, lo) };
}
export function clampLine(at: number, span: number): number {
  'worklet';
  const { lo, hi } = lineLimits(span);
  return Math.min(Math.max(at, lo), hi);
}

/** The line's own place, as their part of `span` points. `need`: the height at which a board's cards are already full size. */
export function autoShare(moment: Moment, span: number, need: { theirs: number; mine: number } = { theirs: Infinity, mine: Infinity }): number {
  if (span <= 0) return AUTO_SHARE[moment];
  let at = Math.min(AUTO_SHARE[moment] * span, need.theirs, Math.max(0, span - ROOM_MINE));
  if (need.mine < span - at) at = Math.min(span - need.mine, Math.max(at, need.theirs));
  return clampLine(at, span) / span;
}

export interface LineState { moment: Moment; share: number; /** Where the player left it, moment by moment. */ held: Partial<Record<Moment, number>> }

/** The line now: another moment moves it; within one it follows the boards in real steps only, and a drag holds it. */
export function nextLine(prev: LineState | null, moment: Moment, auto: number): LineState {
  if (!prev) return { moment, share: auto, held: {} };
  const held = prev.held[moment];
  const share = held ?? (prev.moment === moment && Math.abs(auto - prev.share) < LINE_STEP ? prev.share : auto);
  return prev.moment === moment && prev.share === share ? prev : { ...prev, moment, share };
}
export const holdLine = (prev: LineState, share: number): LineState => ({ ...prev, share, held: { ...prev.held, [prev.moment]: share } });
export function releaseLine(prev: LineState, auto: number): LineState {
  const held = { ...prev.held };
  delete held[prev.moment];
  return { ...prev, share: auto, held };
}

const combatOf = (state: TableState) => {
  const c = (state.rules as { overlay?: RulesOverlay } | undefined)?.overlay?.combat;
  return c?.attackers.length ? c : null;
};

export function momentOf(state: TableState, on: { /** Their zones are open. */ watching?: boolean; /** Attackers or blockers are being picked here. */ picking?: boolean } = {}): Moment {
  if (on.picking) return 'combat';
  if (on.watching) return 'theirs';
  const c = combatOf(state);
  if (c && (c.attackingSeat === SEAT || c.attackers.some((a) => a.defender === SEAT))) return 'combat';
  return state.activeSeat === SEAT ? 'mine' : 'theirs';
}

/** Why an opponent is drawn large: a new `key` takes over from the one tapped before; `seat` null: whoever it was. */
export interface ShownCause { key: string; seat: number | null }

export function shownCause(state: TableState, now: number | null, on: { /** Whom the next attackers go at (useCombatPick `to`: "p2", "p2:planeswalker"). */ to?: string | null; choices?: Iterable<string> | null } = {}): ShownCause {
  const to = on.to ? /^p(\d+)/.exec(on.to) : null;
  if (to) return { key: `to:${to[1]}`, seat: Number(to[1]) };
  if (on.choices) {
    const seats = new Set<number>();
    const drawn = new Map<string, number>();
    for (const p of state.players) for (const id of p.zones.battlefield) drawn.set(id, p.seat);
    for (const id of on.choices) { const s = drawn.get(id); if (s !== undefined) seats.add(s); }
    // Only when none of them is on screen already.
    if (seats.size && !seats.has(SEAT) && (now === null || !seats.has(now))) { const s = Math.min(...seats); return { key: `ask:${s}`, seat: s }; }
  }
  const c = combatOf(state);
  if (c && c.attackingSeat !== SEAT && c.attackers.some((a) => a.defender === SEAT)) return { key: `at-me:${state.turn}`, seat: c.attackingSeat };
  if (c && c.attackingSeat === SEAT) {
    const at = c.attackers.map((a) => a.defender).filter((s) => s > SEAT);
    if (at.length) return { key: `hit:${state.turn}`, seat: now !== null && at.includes(now) ? now : at[0] };
  }
  return state.activeSeat === SEAT ? { key: `mine:${state.turn}`, seat: null } : { key: `turn:${state.turn}`, seat: state.activeSeat };
}

export interface Shown { key: string; seat: number }

/** The opponent drawn large; null without opponents. One who lost gives way to one still playing. */
export function nextShown(state: TableState, prev: Shown | null, cause: ShownCause): Shown | null {
  const others = state.players.filter((p) => p.seat !== SEAT);
  if (!others.length) return null;
  const want = prev?.key === cause.key ? prev.seat : cause.seat ?? prev?.seat;
  const fine = others.find((p) => p.seat === want);
  const seat = (fine && (!fine.lost || others.every((p) => p.lost)) ? fine : others.find((p) => !p.lost) ?? others[0]).seat;
  return prev && prev.key === cause.key && prev.seat === seat ? prev : { key: cause.key, seat };
}

/** The table's height as the cards are packed for it: a banner coming or going (a few points) moves no card. */
export const settleSize = (before: number, now: number) => (before > 0 && Math.abs(now - before) < before * 0.12 ? before : now);
