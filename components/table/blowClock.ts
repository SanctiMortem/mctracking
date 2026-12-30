/**
 * The damage moment under way (combatBlow.ts), told only to what shows it: the lane, the lives in the players' row and the
 * two lines over the table's foot. The table itself stands still meanwhile (useStill) and is drawn once, when the lane closes.
 */
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';

import { type BeatPlan, landsAt, planOf } from './blowPlan';
import { beatAt, type Blow, blowOf } from './combatBlow';
import { COMBAT_TIMES } from './combatTimes';
import type { StageModel } from './stageModel';

/** What the lane draws itself for: a blow begins, goes on to its next beat, ends. The same object while arrows land. */
export interface BlowPhase { blow: Blow; model: StageModel; plans: BeatPlan[]; /** The beat whose arrows are out (-1: the pause before the first). */ beat: number }
export interface BlowNow { phase: BlowPhase; /** How many arrows of its beat have landed. */ hits: number; /** The last beat all of whose results are there. */ landed: number }

let now: BlowNow | null = null;
const tell = new Set<() => void>();
/** A tap is heard this long after the finger lifts, at the latest: only then may anything move under it. */
const LIFTED_MS = 60;
/** A finger nobody saw lift holds nothing longer than this. */
const HELD_MOST_MS = 3000;
const listen = (f: () => void) => { tell.add(f); return () => { tell.delete(f); }; };
const set = (n: BlowNow | null) => { if (now === n) return; now = n; for (const f of [...tell]) f(); };
export const useBlowNow = (): BlowNow | null => useSyncExternalStore(listen, () => now);
export const useBlowPhase = (): BlowPhase | null => useSyncExternalStore(listen, () => now?.phase ?? null);
/** Everything of the blow is there (or there is none). */
export const useBlowDone = (): boolean => useSyncExternalStore(listen, () => !now || now.landed >= now.phase.blow.beats.length - 1);

/** Has what this beat did to it been seen: its last arrow landed. */
const seen = (n: BlowNow, iid: string): boolean => { const p = n.phase.plans[n.phase.beat]; return !!p && n.hits > 0 && n.hits >= Math.min(p.arrows.length || 1, p.cards.get(iid) ?? 1e3); };
/**
 * One creature, or a pile, of the lane, as the blow has left it so far: down, or with this much damage on its first. Only
 * the card this changes is drawn again.
 */
export function useBlowOn(iids: readonly string[]): { dead: boolean; hurt: number | undefined } {
  const said = useSyncExternalStore(listen, () => {
    if (!now) return '';
    const n = now, { blow, beat } = n.phase, was = beatAt(blow, n.landed), is = blow.beats[beat];
    const by = (x: string) => (is && n.landed < beat && seen(n, x) ? is : was);
    return `${iids.length > 0 && iids.every((x) => by(x)?.dead.has(x)) ? 'dead' : ''}|${by(iids[0])?.hurt[iids[0]] ?? ''}`;
  });
  const [dead, hurt] = said.split('|');
  return { dead: dead === 'dead', hurt: hurt ? Number(hurt) : undefined };
}
/** A player's life, counted down as each arrow at them lands; `life` when no blow is under way. Only the number is told. */
export function useBlowLife(seat: number, life: number): number {
  return useSyncExternalStore(listen, () => {
    if (!now) return life;
    const { blow, beat, plans } = now.phase, from = beatAt(blow, now.landed)?.lives[seat] ?? blow.before.players[seat].life, plan = plans[beat], is = blow.beats[beat];
    if (!plan || !is || now.landed >= beat) return from;
    const takes = plan.lives.get(seat) ?? [], hits = now.hits;
    // (After its last one it is what it really is: life gained in the same blow is in it.)
    if (takes.length && takes.every((t) => t.at <= hits)) return is.lives[seat];
    return from - takes.reduce((n, t) => n + (t.at <= hits ? t.n : 0), 0);
  });
}

/** How long after its start the first arrows go out. */
export const blowLead = (b: Pick<Blow, 'late' | 'wait'>): number => COMBAT_TIMES.blowIn + Math.max(b.late ? COMBAT_TIMES.grow.edge : 0, b.wait ?? 0);
/** When each beat's arrows go out, when each of them lands, and when the lane lets go, in ms from the start. */
export function blowTimes(b: Pick<Blow, 'beats' | 'late' | 'wait'>, plans: readonly Pick<BeatPlan, 'arrows' | 'step'>[]): { at: number; beat: number; hits: number; landed: number }[] {
  const T = COMBAT_TIMES, out: { at: number; beat: number; hits: number; landed: number }[] = [];
  let t: number = blowLead(b);
  b.beats.forEach((x, k) => {
    const last = k === b.beats.length - 1, n = Math.max(1, plans[k].arrows.length);
    out.push({ at: t, beat: k, hits: 0, landed: k - 1 });
    for (let i = 0; i < n; i++) out.push({ at: t + landsAt(i, plans[k].step), beat: k, hits: i + 1, landed: i === n - 1 ? k : k - 1 });
    t += last ? T.blow + T.hold : T.strike + T.strikeRest;
  });
  return [...out, { at: t, beat: b.beats.length, hits: 0, landed: b.beats.length - 1 }];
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
  const plans = useMemo(() => (blow && model ? blow.beats.map((x, k) => planOf(x, model, blow.before, k === blow.beats.length - 1)) : null), [blow, model]);
  useLayoutEffect(() => { set(blow && model && plans ? { phase: { blow, model, plans, beat: -1 }, hits: 0, landed: -1 } : null); }, [blow, model, plans]);
  useEffect(() => {
    if (!blow || !model || !plans) return;
    const phases = blow.beats.map((_, beat): BlowPhase => ({ blow, model, plans, beat }));
    const timers = blowTimes(blow, plans).map((s) => setTimeout(() => (s.beat === blow.beats.length ? free(end) : set({ phase: phases[s.beat], hits: s.hits, landed: s.landed })), s.at));
    return () => timers.forEach(clearTimeout);
  }, [blow, model, plans, end, free]);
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
/** The players' row: as it was drawn until the lane lets go. The lives in it change by themselves as arrows land (useBlowLife). */
export function HeldLives({ on, state, draw }: { on: boolean; state: TableState; draw: (s: TableState) => ReactNode }) {
  const last = useRef(state);
  if (!on) last.current = state;
  return draw(last.current);
}
