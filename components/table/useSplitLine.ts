/** The split table's line and its large opponent as the board keeps them (the rules are splitLayout.ts). */
import { useCallback, useRef, useState } from 'react';

import type { TableState } from '@/game';

import { holdLine, type LineState, type Moment, nextLine, nextShown, releaseLine, type Shown, type ShownCause, shownCause } from './splitLayout';
import type { Turn } from './turned';

/** `turn`: each orientation has its own line, dragged or not (turned.ts). */
export function useSplitLine(moment: Moment, auto: number, turn: Turn) {
  const [kept, setLines] = useState<Partial<Record<Turn, LineState>>>({});
  const line = nextLine(kept[turn] ?? null, moment, auto);
  if (line !== kept[turn]) setLines({ ...kept, [turn]: line });
  const now = useRef({ auto, turn });
  now.current = { auto, turn };
  const change = useCallback((to: (l: LineState) => LineState) => setLines((all) => {
    const l = all[now.current.turn];
    return l ? { ...all, [now.current.turn]: to(l) } : all;
  }), []);
  const hold = useCallback((share: number) => change((l) => holdLine(l, share)), [change]);
  const release = useCallback(() => change((l) => releaseLine(l, now.current.auto)), [change]);
  return { share: line.share, hold, release };
}

export function useShownOpponent(state: TableState, on: Parameters<typeof shownCause>[2]) {
  const [kept, setShown] = useState<Shown | null>(null);
  const cause: ShownCause = shownCause(state, kept?.seat ?? null, on);
  const shown = nextShown(state, kept, cause);
  if (shown !== kept) setShown(shown);
  /** Tapped: large until something else takes over. */
  const show = useCallback((seat: number) => setShown((s) => (s && s.seat !== seat ? { ...s, seat } : s)), []);
  return { seat: shown?.seat ?? null, show };
}
