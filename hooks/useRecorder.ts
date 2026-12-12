/** M2 — the recorder's live state, for the indicator and the record screen. */
import { useEffect, useState } from 'react';

import { type RecorderSnapshot, getRecorderSnapshot, subscribeRecorder } from '@/services/recording/recorder';

export function useRecorder(): RecorderSnapshot {
  const [snap, setSnap] = useState(getRecorderSnapshot);
  useEffect(() => subscribeRecorder(setSnap), []);
  return snap;
}

/** A clock that ticks once a second while `on`. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
