/**
 * Excess damage (120.4a, 120.10): how much of a damage is more than what the permanent could take.
 * Pure numbers: the callers (rules/stack/resolve.ts, rules/engine/combat.ts) read the state as the
 * damage is dealt, counting damage dealt just before it in the same event.
 */
export interface ExcessTarget {
  /** Its type line now, after layers. */
  typeLine: string;
  toughness?: number;
  /** Damage already marked on it, with what was dealt just before in the same event. */
  marked: number;
  /** A source with deathtouch already dealt it damage in this same event. */
  deathtouched?: boolean;
  /** Loyalty / defense counters before this damage. */
  loyalty?: number;
  defense?: number;
}

export function excessDamage(amount: number, t: ExcessTarget, deathtouch: boolean): number {
  if (amount <= 0) return 0;
  const tl = t.typeLine.toLowerCase();
  const parts: number[] = [];
  if (/\bcreature\b/.test(tl) && t.toughness !== undefined) {
    // 120.6: lethal is what brings marked damage up to toughness; 702.2c with 120.4a: from a deathtouch source, 1 is lethal.
    let lethal = Math.max(0, t.toughness - t.marked);
    if (t.deathtouched) lethal = 0;
    else if (deathtouch) lethal = Math.min(lethal, 1);
    parts.push(amount - lethal);
  }
  if (/\bplaneswalker\b/.test(tl)) parts.push(amount - Math.max(0, t.loyalty ?? 0));
  if (/\bbattle\b/.test(tl)) parts.push(amount - Math.max(0, t.defense ?? 0));
  // Several of those types: the greatest of the amounts (120.4a, 120.10).
  return Math.max(0, ...parts);
}
