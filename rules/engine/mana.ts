/**
 * The floating mana pool (106.4): a helper beside the table, not a gate. Mana abilities activated
 * through the engine add to it; casting and activating spend from it when it covers the cost;
 * it empties at the end of each step and phase. When it doesn't cover a cost, the player's word
 * stands (they paid with mana the engine didn't see).
 */
import type { Amount, Effect } from '../behaviour/types';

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

/**
 * The mana an ability's effects add, when the record says it plainly; "any colour" choices go to `any`.
 * A counted amount ("{G} for each Elf you control", "equal to your devotion to green") is worked out
 * by `amountOf` (rules/engine/manaBoost.ts `abilityMana`, on the table as it is); without it, or when
 * it can't be counted, null: the player says how much.
 */
export function manaFromEffects(effects: Effect[], amountOf?: (a: Amount) => number | null): ManaPool | null {
  let out: ManaPool = {};
  let found = false;
  for (const e of effects) {
    if (e.kind !== 'add_mana' || (e.who && e.who !== 'you')) continue;
    const counted = typeof e.amount === 'number' ? e.amount : e.amount === undefined ? 1 : amountOf ? amountOf(e.amount) : null;
    if (counted === null) return null; // "add X mana": the player says how much
    const times = Math.max(0, counted);
    found = true;
    // "Add an amount of mana of that color" (Nykthos): the colour is chosen as it resolves, so it's "any" here.
    if (e.choice === 'chosen_color' && !e.produces.length) { found = true; out = addPool(out, { any: times }); continue; }
    if (e.choice && e.choice !== 'chosen_color') {
      // One of several colours (any colour, commander's identity, one of {B}/{R}, any combination): the
      // amount is the total, whatever colours the record lists ("X mana in any combination of colors" is X, not 5X).
      out = addPool(out, { any: times });
      continue;
    }
    // "{B}{B}{B}" written as one string is three symbols.
    for (const sym of e.produces.flatMap((p) => p.match(/\{[^}]+\}/g) ?? [p])) {
      const s = sym.replace(/[{}]/g, '');
      if (/^\d+$/.test(s)) out = addPool(out, { C: Number(s) * times });
      else if ((MANA_KEYS as readonly string[]).includes(s)) out = addPool(out, { [s]: times } as ManaPool);
      else out = addPool(out, { any: times });
    }
  }
  return found ? out : null;
}

/**
 * The colours a "one of several" mana ability lets you choose ({B} or {G}: ['B','G']; any colour:
 * all five), for the pay sheet to ask which. Empty when it makes fixed mana.
 */
export function manaOptions(effects: Effect[]): ManaKey[] {
  const out = new Set<ManaKey>();
  for (const e of effects) {
    // "In any combination of colors": it stays "any" in the pool, each mana's colour chosen as it's spent.
    if (e.kind !== 'add_mana' || (e.who && e.who !== 'you') || !e.choice || e.choice === 'chosen_color' || e.choice === 'any_combination' || e.choice === 'each_color_among') continue;
    if (e.choice === 'one_of') for (const sym of e.produces) { const s = sym.replace(/[{}]/g, ''); if ((MANA_KEYS as readonly string[]).includes(s) && s !== 'any') out.add(s as ManaKey); }
    else for (const c of COLORS) out.add(c);
  }
  return [...out];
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

// ─── Colour-aware costs (pay sheet) ───────────────────────────────────────────

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;

/** A mana cost split up: generic, coloured symbols, colourless {C}, and hybrid choices ({G/W}, {2/G}, {G/P}). */
export interface CostParts {
  generic: number;
  colored: Partial<Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>>;
  /** Each hybrid symbol: the colours that can pay it (and/or 'generic2' for {2/G}, 'life' for Phyrexian). */
  hybrid: string[][];
}

/** "{2}{G}{G}" (X counted as `x`, extra generic such as commander tax added) → its parts. */
export function parseCost(cost: string, x = 0, extraGeneric = 0): CostParts {
  const out: CostParts = { generic: extraGeneric, colored: {}, hybrid: [] };
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
    const s = m[1].toUpperCase();
    if (/^\d+$/.test(s)) out.generic += Number(s);
    else if (s === 'X') out.generic += x;
    else if ((COLORS as readonly string[]).includes(s) || s === 'C') out.colored[s as 'W'] = (out.colored[s as 'W'] ?? 0) + 1;
    else if (s.includes('/')) out.hybrid.push(s.split('/').map((p) => (p === 'P' ? 'life' : p === '2' ? 'generic2' : p)));
    else out.generic += 1;
  }
  return out;
}

/** "{3}{G}" from a cost's parts (generic, then colours, then hybrid). */
export function partsText(c: CostParts): string {
  const col = Object.entries(c.colored).flatMap(([k, n]) => Array.from({ length: n ?? 0 }, () => `{${k}}`)).join('');
  const hy = c.hybrid.map((h) => `{${h.map((p) => (p === 'life' ? 'P' : p === 'generic2' ? '2' : p)).join('/')}}`).join('');
  return `${c.generic || (!col && !hy) ? `{${c.generic}}` : ''}${col}${hy}`;
}

export const costTotal = (c: CostParts) => c.generic + Object.values(c.colored).reduce((n, v) => n + (v ?? 0), 0) + c.hybrid.length;

/**
 * Pay a cost from a pool, colour by colour: coloured symbols from that colour (else "any"),
 * hybrid from either colour, generic from whatever is left (colourless first, "any" last).
 * Returns the pool left, or null when it doesn't cover the cost.
 */
export function payFromPool(p: ManaPool | undefined, c: CostParts): ManaPool | null {
  const pool: ManaPool = { ...(p ?? {}) };
  const take = (k: ManaKey, n = 1) => {
    if ((pool[k] ?? 0) < n) return false;
    pool[k] = (pool[k] ?? 0) - n;
    return true;
  };
  for (const [k, n] of Object.entries(c.colored) as [ManaKey, number][]) {
    for (let i = 0; i < n; i++) if (!take(k) && !take('any')) return null;
  }
  for (const h of c.hybrid) {
    const colours = h.filter((x) => (MANA_KEYS as readonly string[]).includes(x)) as ManaKey[];
    if (colours.some((k) => take(k))) continue;
    if (take('any')) continue;
    if (h.includes('generic2') && poolTotal(pool) >= 2) { const left = spendPool(pool, 2); if (left) { Object.assign(pool, { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, any: 0 }, left); continue; } }
    if (h.includes('life')) continue; // Phyrexian: the player pays 2 life by hand
    return null;
  }
  const left = spendPool(pool, c.generic);
  if (!left) return null;
  for (const k of MANA_KEYS) if (!left[k]) delete left[k];
  return left;
}

/** A permanent that can make mana now: its {T} mana ability and what it makes. */
export interface ManaSource {
  iid: string;
  index: number;
  makes: ManaPool;
  /** For a source that makes one of several colours (a dual land, any colour): the colours it can make. */
  options?: ManaKey[];
  /** Lands first, then creatures and artifacts that stay, then ones that go away (Treasures). */
  rank: number;
}

/** Pick the simplest set of sources that, with the pool, covers the cost (null when they can't). */
export function suggestSources(pool: ManaPool | undefined, cost: CostParts, sources: ManaSource[]): ManaSource[] | null {
  const ordered = [...sources].sort((a, b) => a.rank - b.rank || poolTotal(a.makes) - poolTotal(b.makes) || (a.makes.any ? 1 : 0) - (b.makes.any ? 1 : 0));
  const chosen: ManaSource[] = [];
  let have: ManaPool = { ...(pool ?? {}) };
  if (payFromPool(have, cost)) return [];
  // Coloured needs first, from sources that make exactly that colour; then anything.
  const need = (k: string) => (cost.colored[k as 'W'] ?? 0) - (have[k as ManaKey] ?? 0);
  for (const k of [...COLORS, 'C'] as const) {
    for (const s of ordered) {
      if (need(k) <= 0) break;
      if (chosen.includes(s) || !s.makes[k]) continue;
      chosen.push(s);
      have = addPool(have, s.makes);
    }
  }
  // Colours still missing: sources of any colour (a Treasure).
  const missing = () => [...COLORS, 'C'].reduce((n, k) => n + Math.max(0, need(k)), 0);
  for (const s of ordered) {
    if (missing() <= 0) break;
    if (chosen.includes(s) || !s.makes.any) continue;
    chosen.push(s);
    have = addPool(have, s.makes);
    // "any" covers one missing colour each: count it against the need.
    for (const k of [...COLORS, 'C'] as const) if (need(k) > 0) { have = addPool(have, { [k]: s.makes.any ?? 0 } as ManaPool); have = { ...have, any: Math.max(0, (have.any ?? 0) - (s.makes.any ?? 0)) }; break; }
  }
  // Then generic, from whatever is cheapest to give up.
  for (const s of ordered) {
    if (payFromPool(have, cost)) break;
    if (chosen.includes(s)) continue;
    chosen.push(s);
    have = addPool(have, s.makes);
  }
  return payFromPool(have, cost) ? chosen : null;
}
