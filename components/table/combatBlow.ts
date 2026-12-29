/**
 * The damage of a combat as the lane shows it before it closes (the approved board's scene 7, "The lane holds for the
 * blow"): who struck whom, beat by beat, who fell in which, and the lives after each. Read from what the engine wrote
 * down (`dealt`, with the step of every line) between the table as it was drawn and the table as it is now. Pure.
 */
import type { TableState } from '@/game';
import { snapshotOf } from '@/rules/engine/live';
import type { CombatState, DealtLine } from '@/rules/state/overlay';

import { BLOW_LINES } from './combatTimes';

/** One line on the lane: from a creature to the one it fights, or to the player it hits (`p2`) or their planeswalker's card. */
export interface Stroke { from: string; to: string; seat?: number; n: number }
export interface Beat { firstStrike: boolean; strokes: Stroke[]; /** All that have fallen by the end of it. */ dead: ReadonlySet<string>; /** Lives by the end of it, by seat. */ lives: readonly number[]; /** The damage marked by the end of it on each creature still standing after all of it, as the engine wrote it down. */ hurt: Readonly<Record<string, number>> }
export interface Blow {
  /** The table as it was drawn: what the lane goes on showing. */
  before: TableState;
  /** The combat as it was fought, its attackers and blockers all standing. */
  combat: CombatState;
  beats: Beat[];
  /** Its blockers were not known here yet (nobody could answer them): they step in first. */
  late: boolean;
  /** The lane was folded ("Whole table"): it comes back first, this long. */
  wait?: number;
  /** What each attacker dealt past its blockers. */
  through: Record<string, number>;
  /** It came while the beat before it was still held: what was down and what lives were left by then stays so meanwhile. */
  so?: Beat;
}
/** How things stand with this many beats landed (-1: none yet). */
export const beatAt = (b: Blow, landed: number): Beat | null => b.beats[landed] ?? b.so ?? null;

const iidOf = (l: DealtLine) => ('iid' in l.to ? l.to.iid : null);

/** Null: no combat damage between the two. */
/** `drawn`: the table the lane still shows, when this one lands while the beat before it is held. */
export function blowOf(before: TableState, now: TableState, drawn: TableState = before): Blow | null {
  const was = snapshotOf(before)?.overlay, is = snapshotOf(now)?.overlay;
  const live = was?.combat ?? null, done = is?.combat ?? is?.lastCombat ?? null;
  if (!done?.dealt?.length || before.turn !== now.turn) return null;
  // (A second combat in the turn starts its count again; the last one, still written down, is not a new one.)
  if (!live && !is?.combat && JSON.stringify(was?.lastCombat?.dealt ?? null) === JSON.stringify(done.dealt)) return null;
  const lines = done.dealt.slice(live?.dealt?.length ?? 0).filter((l) => l.amount > 0);
  if (!lines.length) return null;

  const onField = (s: TableState) => new Set(s.players.flatMap((p) => p.zones.battlefield));
  // (`fought` is everybody who was ever in it: one that fell in the first-strike beat is no longer there for the next.)
  const stood = onField(drawn);
  const fought = [...(done.fought ?? []), ...done.attackers.filter((a) => !done.fought?.some((f) => f.iid === a.iid))];
  // (One that fell has left them: the lines still say who fought whom.)
  const attackers = fought.filter((a) => stood.has(a.iid)).map((a) => ({ ...a, blockedBy: [...new Set([...a.blockedBy, ...(live?.attackers.find((x) => x.iid === a.iid)?.blockedBy ?? []), ...lines.flatMap((l) => (l.source === a.iid && iidOf(l) && iidOf(l) !== a.planeswalker ? [iidOf(l)!] : iidOf(l) === a.iid ? [l.source] : []))])].filter((x) => stood.has(x)) }));
  const attacks = new Map(attackers.map((a) => [a.iid, a]));
  const then = onField(before), left = onField(now);
  const fell = [...new Set(attackers.flatMap((a) => [a.iid, ...a.blockedBy]))].filter((x) => then.has(x) && !left.has(x));

  // (What it is marked with now, less what a later step dealt it: damage that became counters, was regenerated or prevented is not in it.)
  const marked = (step: number) => Object.fromEntries(Object.entries(is!.damage).filter(([id]) => left.has(id)).map(([id, n]) => [id, Math.max(was?.damage[id] ?? 0, n - lines.reduce((t, l) => t + (l.step > step && iidOf(l) === id ? l.amount : 0), 0))]));
  const steps = [...new Set(lines.map((l) => l.step))].sort((a, b) => a - b);
  const through: Record<string, number> = {};
  const lives = before.players.map((p) => p.life);
  const beats = steps.map((step, k): Beat => {
    const of = lines.filter((l) => l.step === step), strokes = new Map<string, Stroke>();
    for (const l of of) {
      const iid = iidOf(l), mine = attacks.get(l.source);
      if (!iid && 'seat' in l.to) {
        through[l.source] = (through[l.source] ?? 0) + l.amount;
        lives[l.to.seat] = (lives[l.to.seat] ?? 0) - l.amount;
        const key = `${l.source}>p${l.to.seat}`;
        strokes.set(key, { from: l.source, to: `p${l.to.seat}`, seat: l.to.seat, n: (strokes.get(key)?.n ?? 0) + l.amount });
        continue;
      }
      // One line per fight, from the attacker; from the blocker only where the attacker deals nothing (it strikes first).
      const key = mine ? `${l.source}>${iid}` : `${iid}>${l.source}`, had = strokes.get(key);
      if (mine && iid === mine.planeswalker) through[l.source] = (through[l.source] ?? 0) + l.amount;
      if (mine) strokes.set(key, { from: l.source, to: iid!, n: (had && had.from === l.source ? had.n : 0) + l.amount });
      else if (!had) strokes.set(key, { from: l.source, to: iid!, n: l.amount });
    }
    const last = k === steps.length - 1;
    const later = lines.filter((l) => l.step > step);
    const dead = new Set(last ? fell : fell.filter((x) => lines.some((l) => l.step <= step && iidOf(l) === x) && !later.some((l) => l.source === x || iidOf(l) === x)));
    return { firstStrike: of.some((l) => l.firstStrike), strokes: [...strokes.values()].sort((a, b) => b.n - a.n).slice(0, BLOW_LINES), dead, lives: last ? now.players.map((p) => p.life) : [...lives], hurt: marked(step) };
  });
  const late = attackers.some((a) => a.blockedBy.length) && !live?.attackers.some((a) => a.blocked || a.blockedBy.length);
  return { before, combat: { ...done, attackers, dealt: [] }, beats, late, through };
}
