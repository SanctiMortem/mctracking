/**
 * The table's safety net, wired to the board (touchWatch.ts says what it watches and why).
 *
 * `openKey`: what should be covering the board now (a sheet, the engine's question), null when nothing.
 * `covered`: a finger reached the board although something should cover it: the pill "Something is waiting" shows.
 * `viewKey`: bumped when the buttons were found dead, to make the board's views (and their gestures) anew.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { noteTouchReport, onCardTouch, SHEET_IN_MS, TouchWatch } from './touchWatch';

export function useTouchNet(openKey: string | null): { viewKey: number; covered: boolean; onTouchStart: () => void; clear: () => void } {
  const [viewKey, setViewKey] = useState(0);
  const [coveredBy, setCoveredBy] = useState<string | null>(null);
  const open = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  if (open.current.key !== openKey) open.current = { key: openKey, at: Date.now() };

  const look = useCallback(() => {
    const { key, at } = open.current;
    if (!key || Date.now() - at < SHEET_IN_MS) return;
    setCoveredBy((was) => {
      if (was !== key) noteTouchReport(`"${key}" counts as open, but the board was touched under it`);
      return key;
    });
  }, []);

  const watch = useRef<TouchWatch | null>(null);
  watch.current ??= new TouchWatch(() => {
    // Under a sheet a card can't be touched: `covered` handles that one. The web has no such gesture layer.
    if (open.current.key || Platform.OS === 'web') return;
    noteTouchReport('cards feel the finger but the buttons do not: the board was made anew');
    setViewKey((k) => k + 1);
  });
  useEffect(() => {
    onCardTouch(() => { watch.current!.card(); look(); });
    return () => { onCardTouch(null); watch.current!.stop(); };
  }, [look]);

  const onTouchStart = useCallback(() => { watch.current!.heard(); look(); }, [look]);
  const clear = useCallback(() => setCoveredBy(null), []);
  return { viewKey, covered: openKey !== null && coveredBy === openKey, onTouchStart, clear };
}
