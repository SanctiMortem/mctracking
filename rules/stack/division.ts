/**
 * 601.2d, 603.3d: damage or counters divided "as you choose" among several targets. The division is announced
 * with the targets, as the spell is cast or the ability is put on the stack, and kept on the stack item
 * (`StackItem.division`): one number per target, in the order of that slot's targets. As it resolves a target
 * that has become illegal just loses its share (608.2b): it is not divided again.
 */
import type { Amount, Condition, Effect } from '../behaviour/types';
import type { StackItem, Target } from './stack';

/** The divided part of an effect, inside "if X is 6 or more, … instead" the branch that holds now; null when there is none, or the engine can't tell which branch. */
export function dividedPart(e: Effect | undefined, holds: (c: Condition) => boolean | null): { amount: Amount; what: string } | null {
  if (!e) return null;
  if (e.kind === 'damage' && e.divided) return { amount: e.amount, what: 'damage' };
  if (e.kind === 'add_counters' && e.distribute) return { amount: e.amount, what: `${e.counter} counters` };
  if (e.kind !== 'if') return null;
  const h = holds(e.condition);
  if (h === null) return null;
  for (const x of (h ? e.then : e.else) ?? []) { const d = dividedPart(x, holds); if (d) return d; }
  return null;
}

export const targetKey = (t: Target): string => ('seat' in t ? `p${t.seat}` : 'iid' in t ? t.iid : t.stackId);

/** The announced shares of these targets (still legal ones), or null when none was announced for the slot. */
export function announcedShares(item: Pick<StackItem, 'targets' | 'division'>, slot: string, now: Target[]): number[] | null {
  const shares = item.division?.[slot];
  const all = item.targets[slot];
  if (!shares || !all || shares.length !== all.length) return null;
  return now.map((t) => { const k = all.findIndex((x) => targetKey(x) === targetKey(t)); return k < 0 ? 0 : shares[k]; });
}

/** The divisions that still match the targets: one whose slot now has another number of targets is announced again. */
export function keptDivision(division: Record<string, number[]> | undefined, targets: Record<string, Target[]>): Record<string, number[]> | undefined {
  if (!division) return undefined;
  const kept = Object.entries(division).filter(([slot, n]) => targets[slot]?.length === n.length);
  return kept.length ? Object.fromEntries(kept) : undefined;
}
