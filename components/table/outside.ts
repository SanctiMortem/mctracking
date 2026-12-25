/**
 * One rule for everything that floats on the table (Gabo, 2026-12-24: "allow to tap outside the card or popup menus
 * to close them, or collapse them"): a tap outside it closes it, or folds it where a small form is its natural
 * state (the stack card, the combat lines, a reveal). Sheets do the same with the dimmed layer behind them.
 *
 * On the table there is NO layer to catch the tap: one left mounted, unseen, would eat every touch (the stuck
 * taps of the same day). The board only listens as touches bubble through it: what floats marks a touch on itself,
 * and when the finger comes up without having moved, the board closes what the tap was outside of. The tap still
 * does what it hits (a button, a card), and dragging or zooming the table closes nothing.
 *
 * A tap inside one floating thing closes no other one.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import type { GestureResponderEvent } from 'react-native';

/** A finger that travelled further, or stayed longer, was not a tap. */
export const TAP_MOVE = 12;
export const TAP_MS = 400;
/** Taken over by a gesture this close to where it began: a card's own tap. Further: a drag or the table's pan starting. */
const TAKEN_MOVE = 6;

interface Floating {
  close: () => void;
  /** Taps on a card don't close it: they show that card in it, or are about that card (the card panel, the hand). */
  keepOnCard?: boolean;
  /** Only a tap on the table itself closes it, not one on the bars (the open hand: its buttons are in the bar). */
  tableOnly?: boolean;
}
interface Touch { x: number; y: number; at: number; inside: boolean; card: boolean; table: boolean }
type Mark = 'inside' | 'card' | 'table';

export class OutsideTaps {
  private open = new Map<string, Floating>();
  private marks = new Set<Mark>();
  private touch: Touch | null = null;
  constructor(private now: () => number = Date.now) {}

  /** Something floating came up; the returned function takes it off again. */
  add(key: string, f: Floating): () => void {
    this.open.set(key, f);
    return () => { if (this.open.get(key) === f) this.open.delete(key); };
  }
  get size() { return this.open.size; }

  /** On the way up to the board: what the finger came down on. */
  mark(m: Mark) { this.marks.add(m); }

  /** The board's own handlers (the touch has bubbled up to it). */
  start(x: number, y: number, fingers = 1) {
    this.touch = fingers > 1 ? null : { x, y, at: this.now(), inside: this.marks.has('inside'), card: this.marks.has('card'), table: this.marks.has('table') };
    this.marks.clear();
  }
  /** The finger came up, or the gesture layer took the touch over (a card's own tap ends that way on iOS). */
  end(x: number, y: number, taken = false) {
    const t = this.touch;
    this.touch = null;
    if (!t || t.inside || this.now() - t.at > TAP_MS || Math.hypot(x - t.x, y - t.y) > (taken ? TAKEN_MOVE : TAP_MOVE)) return;
    for (const f of [...this.open.values()]) {
      if (t.card && f.keepOnCard) continue;
      if (!t.table && f.tableOnly) continue;
      f.close();
    }
  }
}

export const Outside = createContext<OutsideTaps | null>(null);

/** The board's side: its touches, and the taps object for `Outside.Provider`. */
export function useOutsideTaps() {
  const ref = useRef<OutsideTaps | null>(null);
  ref.current ??= new OutsideTaps();
  const taps = ref.current;
  return useMemo(() => {
    return {
      taps,
      onTouchStart: (e: GestureResponderEvent) => taps.start(e?.nativeEvent?.pageX ?? 0, e?.nativeEvent?.pageY ?? 0, e?.nativeEvent?.touches?.length ?? 1),
      onTouchEnd: (e: GestureResponderEvent) => taps.end(e?.nativeEvent?.pageX ?? 0, e?.nativeEvent?.pageY ?? 0),
      onTouchCancel: (e: GestureResponderEvent) => taps.end(e?.nativeEvent?.pageX ?? 0, e?.nativeEvent?.pageY ?? 0, true),
    };
  }, [taps]);
}

/** Marks a touch on its way up (`<View onTouchStart={useMark('card')}>`). */
export function useMark(m: Mark): () => void {
  const taps = useContext(Outside);
  return useCallback(() => taps?.mark(m), [taps, m]);
}

/** While `open`, a tap outside runs `close`. Spread the result on the floating view, so taps on it don't count. */
export function useOutside(key: string, open: boolean, close: () => void, opts?: Pick<Floating, 'keepOnCard' | 'tableOnly'>): { onTouchStart?: () => void } {
  const taps = useContext(Outside);
  const closeRef = useRef(close);
  closeRef.current = close;
  const { keepOnCard, tableOnly } = opts ?? {};
  useEffect(() => (open && taps ? taps.add(key, { close: () => closeRef.current(), keepOnCard, tableOnly }) : undefined), [open, taps, key, keepOnCard, tableOnly]);
  const inside = useMark('inside');
  return open ? { onTouchStart: inside } : {};
}
