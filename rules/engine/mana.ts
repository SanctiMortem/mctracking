/**
 * The floating mana pool (106.4): a helper beside the table, not a gate. Mana abilities activated
 * through the engine add to it; casting and activating spend from it when it covers the cost;
 * it empties at the end of each step and phase. When it doesn't cover a cost, the player's word
 * stands (they paid with mana the engine didn't see).
 */
import type { Effect } from '../behaviour/types';

export const MANA_KEYS = ['W', 'U', 'B', 'R', 'G', 'C', 'any'] as const;
export type ManaKey = (typeof MANA_KEYS)[number];
export type ManaPool = Partial<Record<ManaKey, number>>;

export const poolTotal = (p: ManaPool | undefined) => MANA_KEYS.reduce((n, k) => n + (p?.[k] ?? 0), 0);

export function addPool(p: ManaPool | undefined, add: ManaPool): ManaPool {
  const out: ManaPool = { ...(p ?? {}) };
  for (const k of MANA_KEYS) if (add[k]) out[k] = (out[k] ?? 0) + add[k]!;
  return out;
}

/** "{2}{G}{G}" → 4 (X counts as `x`, hybrid and Phyrexian as 1). */
export function manaCostValue(cost: string, x = 0): number {
  let n = 0;
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
    const s = m[1];
    if (/^\d+$/.test(s)) n += Number(s);
    else if (s === 'X') n += x;
    else n += 1;
  }
  return n;
}

/** The mana an ability's effects add, when the record says it plainly; "any colour" choices go to `any`. */
export function manaFromEffects(effects: Effect[]): ManaPool | null {
  let out: ManaPool = {};
  let found = false;
  for (const e of effects) {
    if (e.kind !== 'add_mana' || (e.who && e.who !== 'you')) continue;
    const times = typeof e.amount === 'number' ? e.amount : e.amount === undefined ? 1 : null;
    if (times === null) return null; // "add X mana": the player says how much
    found = true;
    if (e.choice && e.choice !== 'chosen_color') {
      // One of several colours (any colour, commander's identity, one of {B}/{R}): one mana per symbol, kind chosen by the player.
      out = addPool(out, { any: times * Math.max(1, e.choice === 'one_of' ? 1 : e.produces.length || 1) });
      continue;
    }
    for (const sym of e.produces) {
      const s = sym.replace(/[{}]/g, '');
      if (/^\d+$/.test(s)) out = addPool(out, { C: Number(s) * times });
      else if ((MANA_KEYS as readonly string[]).includes(s)) out = addPool(out, { [s]: times } as ManaPool);
      else out = addPool(out, { any: times });
    }
  }
  return found ? out : null;
}

/** Pay `amount` from the pool if it covers it (colourless first, then colours, then "any"); null when it doesn't. */
export function spendPool(p: ManaPool | undefined, amount: number): ManaPool | null {
  if (amount <= 0) return p ?? {};
  if (poolTotal(p) < amount) return null;
  const out: ManaPool = { ...(p ?? {}) };
  let left = amount;
  for (const k of ['C', 'W', 'U', 'B', 'R', 'G', 'any'] as ManaKey[]) {
    const take = Math.min(left, out[k] ?? 0);
    if (take) { out[k] = (out[k] ?? 0) - take; left -= take; }
    if (!out[k]) delete out[k];
    if (!left) break;
  }
  return out;
}

/** "G2 · any 3" for the rules bar. */
export function poolText(p: ManaPool | undefined): string {
  return MANA_KEYS.filter((k) => p?.[k]).map((k) => (k === 'any' ? `any ${p![k]}` : `${k}${p![k]! > 1 ? p![k] : ''}`)).join(' · ');
}
