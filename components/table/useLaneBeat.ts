/**
 * The damage moment on the lane, the shared part (laneBeat.ts): when a combat ends with damage dealt, the lane stays
 * for a moment, drawn from what the engine keeps of that combat, then closes. A phone that opens on a finished combat
 * shows nothing: only a combat that ends while it is on screen is held.
 *
 * Cheap on purpose. Whether the lane is held is worked out in the drawing itself (no state, so the drawing in which
 * the combat ends is the one that holds it, and the table is not drawn a second time for it); ONE timeout closes it,
 * which is the only drawing of the table this costs. The parts of the moment (`phases`) are for whatever draws them:
 * they tick nothing here. Any tap ends it (`end`), so does a question for this phone or a new combat.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';

import { BEAT_MS, beatPhases, readLastFight, type BeatPhase, type LastFight } from './laneBeat';

const SEAT = 0;

export interface LaneBeat {
  /** The combat being held on the lane now. */
  fight: LastFight | null;
  /** The parts of its moment, in order, each `ms[part]` long (the shared part draws them alike; the picked option will not). */
  phases: BeatPhase[];
  end: () => void;
}

const NONE: BeatPhase[] = [];

export function useLaneBeat(state: TableState, rules: RulesControls | null, /** The lane can be on screen (GoldfishTable). */ lane: { current: boolean }, ms: Record<BeatPhase, number> = BEAT_MS): LaneBeat {
  const overlay = rules?.snap?.overlay;
  const last = useMemo(() => readLastFight(state, overlay), [state, overlay]);
  const combat = overlay?.combat ?? null;
  const on = !!combat?.attackers.length;
  const key = last?.key ?? null;
  // What this phone saw of the combat while it was on: the blocks, and a first-strike step of its own.
  const seen = useRef({ blocks: false, first: false });
  if (on) {
    if (state.step === 'declare_blockers' || state.step === 'combat_damage' || combat!.attackers.some((a) => a.blocked || a.blockedBy.length) || combat!.damageSteps > 0) seen.current.blocks = true;
    if (combat!.damageSteps > 0) seen.current.first = true;
  }
  // The combat already shown, or over before this phone opened: not played (again).
  const [done, setDone] = useState<string | null>(key);
  const asked = rules?.snap?.pending?.seat === SEAT;
  const fight = last && !on && !asked && key !== done && lane.current ? last : null;
  // Its parts, settled once as it starts (what was seen is forgotten for the next combat).
  const plan = useRef<{ key: string; phases: BeatPhase[] } | null>(null);
  if (fight && plan.current?.key !== fight.key) { plan.current = { key: fight.key, phases: beatPhases(fight, seen.current) }; seen.current = { blocks: false, first: false }; }
  const phases = fight ? plan.current!.phases : NONE;
  const end = useCallback(() => setDone((d) => (keyRef.current && d !== keyRef.current ? keyRef.current : d)), []);
  const keyRef = useRef(key);
  keyRef.current = key;
  const total = phases.reduce((n, p) => n + ms[p], 0);
  const held = fight?.key ?? null;
  useEffect(() => {
    if (!held) return;
    const t = setTimeout(() => setDone(held), total);
    return () => clearTimeout(t);
  }, [held, total]);
  // A new combat, a question for this phone, no lane to hold it on: that combat is not played later.
  useEffect(() => { if (key && key !== done && (on || asked || !lane.current) && last && !on) setDone(key); }, [key, done, on, asked, last, lane]);
  return { fight, phases, end };
}
