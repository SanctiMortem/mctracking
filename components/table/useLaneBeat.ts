/**
 * The damage moment on the lane, the shared part (laneBeat.ts): when a combat ends with damage dealt, the lane stays
 * for a moment, drawn from what the engine keeps of that combat, then closes. Timeouts only, nothing per frame; any
 * tap ends it (`end`), so does a question for this phone or a new combat. A phone that opens on a finished combat
 * shows nothing: only a combat that ends while it is on screen is held.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';

import { BEAT_MS, beatPhases, readLastFight, type BeatPhase, type LastFight } from './laneBeat';

const SEAT = 0;

export interface LaneBeat {
  /** The combat being held on the lane now. */
  fight: LastFight | null;
  /** Which part of the moment it is (the shared part draws them alike; the picked option will not). */
  phase: BeatPhase | null;
  end: () => void;
}

export function useLaneBeat(state: TableState, rules: RulesControls | null, /** The lane can be on screen (GoldfishTable). */ lane: { current: boolean }, ms: Record<BeatPhase, number> = BEAT_MS): LaneBeat {
  const overlay = rules?.snap?.overlay;
  const last = useMemo(() => readLastFight(state, overlay), [state, overlay]);
  const combat = overlay?.combat ?? null;
  const on = !!combat?.attackers.length;
  // What this phone saw of the combat while it was on: the blocks, and a first-strike step of its own.
  const seen = useRef({ blocks: false, first: false });
  if (on) {
    if (state.step === 'declare_blockers' || state.step === 'combat_damage' || combat!.attackers.some((a) => a.blocked || a.blockedBy.length) || combat!.damageSteps > 0) seen.current.blocks = true;
    if (combat!.damageSteps > 0) seen.current.first = true;
  }
  // (The combat that was already over when this phone opened is not played.)
  const shown = useRef<string | null | undefined>(undefined);
  if (shown.current === undefined) shown.current = last?.key ?? null;
  const [now, setNow] = useState<{ fight: LastFight; phases: BeatPhase[]; at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const end = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setNow((n) => (n ? null : n));
  }, []);
  const key = last?.key ?? null;
  useEffect(() => {
    if (!last || on || key === shown.current) return;
    shown.current = key;
    const phases = beatPhases(last, seen.current);
    seen.current = { blocks: false, first: false };
    if (lane.current) setNow({ fight: last, phases, at: 0 });
  }, [key, on]); // eslint-disable-line react-hooks/exhaustive-deps
  // One timeout per part; the last one closes the lane.
  useEffect(() => {
    if (!now) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setNow((n) => (n && n.at + 1 < n.phases.length ? { ...n, at: n.at + 1 } : null));
    }, ms[now.phases[now.at]]);
    return () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  }, [now, ms]);
  // A new combat, or something asked of this phone: the table is needed, the moment is over.
  const asked = rules?.snap?.pending?.seat === SEAT;
  useEffect(() => { if (on || asked) end(); }, [on, asked, end]);
  return { fight: now?.fight ?? null, phase: now ? now.phases[now.at] : null, end };
}
