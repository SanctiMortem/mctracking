/**
 * The damage moment under way (combatBlow.ts), told only to what shows it: the lane, the lives in the players' row and the
 * two lines over the table's foot. The table itself stands still meanwhile (useStill) and is drawn once, when the lane closes.
 */
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';

import { type Beat, beatAt, type Blow, blowOf } from './combatBlow';
import { COMBAT_TIMES } from './combatTimes';
import type { StageModel } from './stageModel';

export interface BlowNow { blow: Blow; model: StageModel; /** The beat whose lines are out (-1: the pause before the first). */ beat: number; /** The last beat whose dead are down and lives are changed. */ landed: number }

let now: BlowNow | null = null;
const tell = new Set<() => void>();
/** A tap is heard this long after the finger lifts, at the latest: only then may anything move under it. */
const LIFTED_MS = 60;
/** A finger nobody saw lift holds nothing longer than this. */
const HELD_MOST_MS = 3000;
const listen = (f: () => void) => { tell.add(f); return () => { tell.delete(f); }; };
const set = (n: BlowNow | null) => { if (now === n) return; now = n; for (const f of [...tell]) f(); };
export const useBlowNow = (): BlowNow | null => useSyncExternalStore(listen, () => now);

/** When each beat's lines go out and land, and when the lane lets go, in ms from the start. */
export function blowTimes(b: Pick<Blow, 'beats' | 'late' | 'wait'>): { at: number; beat: number; landed: number }[] {
  const T = COMBAT_TIMES, out: { at: number; beat: number; landed: number }[] = [];
  let t: number = T.blowIn + Math.max(b.late ? T.grow.edge : 0, b.wait ?? 0);
  b.beats.forEach((x, k) => {
    const last = k === b.beats.length - 1;
    out.push({ at: t, beat: k, landed: k - 1 });
    t += last ? T.blow : T.strike;
    out.push({ at: t, beat: k, landed: k });
    t += last ? T.hold : T.strikeRest;
  });
  return [...out, { at: t, beat: b.beats.length, landed: b.beats.length - 1 }];
}

/**
 * `open`: the lane is on screen. `modelOf`: the fight as it stood, on the table as it was drawn. `holding` comes in the
 * very drawing the damage arrives with, so the lane never blinks.
 */
export function useBlow(state: TableState, open: boolean, modelOf: (b: Blow) => StageModel | null, folded = false, /** The lane stays after it: somebody is asked something then, and the result makes room for that as soon as the lane is at rest. */ stays = false): { holding: boolean; end: () => void; /** A finger came down, or the last one lifted. It ends the moment as it lifts: your cards never change places under a touch. */ finger: (down: boolean) => void; /** What it said last, until the lane has closed. */ said: Blow | null } {
  const [kept, setKept] = useState<{ state: TableState; open: boolean; blow: Blow | null; model: StageModel | null; said: Blow | null }>({ state, open, blow: null, model: null, said: null });
  let at = kept;
  if (kept.state !== state || kept.open !== open) {
    const next = kept.open && kept.state !== state ? blowOf(kept.state, state, kept.blow?.before) : null, over = kept.blow?.beats[kept.blow.beats.length - 1];
    // (One that lands while another is shown: the lane goes on to the new one, on the table that is still drawn.)
    const blow = next && kept.blow ? { ...next, before: kept.blow.before, so: over, beats: next.beats.map((x) => ({ ...x, dead: new Set([...over!.dead, ...x.dead]) })) } : next && folded ? { ...next, wait: COMBAT_TIMES.fold.edge } : next;
    const model = blow ? modelOf(blow) : null;
    at = { state, open, blow: model ? blow : kept.blow, model: model ?? kept.model, said: model ? null : kept.said };
    setKept(at);
  }
  const { blow, model, said } = at;
  const end = useCallback(() => setKept((k) => (k.blow ? { ...k, blow: null, model: null, said: k.blow } : k)), []);
  // What waits for the finger to lift.
  const wait = useRef<{ down: boolean; todo: (() => void)[]; timer: ReturnType<typeof setTimeout> | null }>({ down: false, todo: [], timer: null }).current;
  const soon = useCallback((ms: number) => {
    if (wait.timer) clearTimeout(wait.timer);
    wait.timer = setTimeout(() => { wait.timer = null; for (const f of wait.todo.splice(0)) f(); }, ms);
  }, [wait]);
  const free = useCallback((f: () => void) => { if (!wait.down) f(); else { wait.todo.push(f); if (!wait.timer) soon(HELD_MOST_MS); } }, [wait, soon]);
  const holding = useRef(false);
  holding.current = !!blow;
  const finger = useCallback((down: boolean) => {
    wait.down = down;
    if (down) { if (holding.current) { wait.todo.push(end); if (!wait.timer) soon(HELD_MOST_MS); } } else if (wait.todo.length) soon(LIFTED_MS);
  }, [wait, soon, end]);
  useEffect(() => () => { if (wait.timer) clearTimeout(wait.timer); }, [wait]);
  useLayoutEffect(() => { set(blow && model ? { blow, model, beat: -1, landed: -1 } : null); }, [blow, model]);
  useEffect(() => {
    if (!blow || !model) return;
    const timers = blowTimes(blow).map((s) => setTimeout(() => (s.beat === blow.beats.length ? free(end) : set({ blow, model, beat: s.beat, landed: s.landed })), s.at));
    return () => timers.forEach(clearTimeout);
  }, [blow, model, end, free]);
  useEffect(() => {
    if (blow || !said) return;
    const t = setTimeout(() => free(() => setKept((k) => (k.said === said ? { ...k, said: null } : k))), (stays ? COMBAT_TIMES.settle : COMBAT_TIMES.close).edge);
    return () => clearTimeout(t);
  }, [blow, said, free, stays]);
  useEffect(() => () => set(null), []);
  return { holding: !!blow, end, finger, said: blow ?? said };
}

/** What stands still while `on`: it goes on being what it was, and nothing inside is drawn. (No component of its own: it would be drawn with everything.) */
export function useStill(on: boolean): (node: ReactNode, /** What it stands still as, when that is not what was drawn last. */ as?: ReactNode) => ReactNode {
  const shown = useRef<ReactNode>(null);
  return (node, as) => { if (on && shown.current !== null) return shown.current; shown.current = as ?? node; return node; };
}
/** The players' row: the lives change with the beat that lands, not before. */
export function HeldLives({ on, state, draw }: { on: boolean; state: TableState; draw: (s: TableState) => ReactNode }) {
  const b = useBlowNow(), kept = useRef<{ key: string; of?: Beat; s: TableState }>({ key: '', s: state });
  const last = useRef(state);
  if (!on) { last.current = state; return draw(state); }
  if (!b || b.landed >= b.blow.beats.length - 1) return draw(b ? state : last.current);
  const beat = beatAt(b.blow, b.landed);
  if (!beat) return draw(b.blow.before);
  const key = String(b.landed);
  if (kept.current.key !== key || kept.current.of !== beat) kept.current = { key, of: beat, s: { ...b.blow.before, players: b.blow.before.players.map((p, i) => ({ ...p, life: beat.lives[i] })) } };
  return draw(kept.current.s);
}
