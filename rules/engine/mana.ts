/**
 * The floating mana pool (106.4): a helper beside the table, not a gate. Mana abilities activated
 * through the engine add to it; casting and activating spend from it when it covers the cost;
 * it empties at the end of each step and phase. When it doesn't cover a cost, the player's word
 * stands (they paid with mana the engine didn't see).
 */
import type { Amount, Effect, ObjectSpec } from '../behaviour/types';

export const MANA_KEYS = ['W', 'U', 'B', 'R', 'G', 'C', 'any'] as const;
export type ManaKey = (typeof MANA_KEYS)[number];
export type ManaPool = Partial<Record<ManaKey, number>>;
/**
 * A pool as costs are paid from it: `snow` is how much of each of those came from a snow source (107.4h: {S} is paid only
 * with such mana). Only passed around: what is kept (the snapshot, tied mana) holds the snow part beside the plain pool,
 * so a pool can always be summed as it is.
 */
export type SnowPool = ManaPool & { snow?: ManaPool };
/** A plain pool with the snow part kept beside it. */
export const withSnow = (mana: ManaPool | undefined, snow: ManaPool | undefined): SnowPool | undefined => (mana && snow ? { ...mana, snow } : mana);
/** The two apart again, to be kept. */
export function splitSnow(p: SnowPool): { mana: ManaPool; snow?: ManaPool } {
  const { snow, ...mana } = keptSnow(p);
  return { mana, ...(snow ? { snow } : {}) };
}
/** A seat's floating mana, with which of it is snow. */
export const poolOf = (snap: { pool?: Record<string, ManaPool>; snow?: Record<string, ManaPool> } | null | undefined, seat: number | string): SnowPool | undefined => withSnow(snap?.pool?.[String(seat)], snap?.snow?.[String(seat)]);

/** The pool with no more snow mana than there is mana of each type: mana spent on other things is the one not from a snow source, where the payer may choose (601.2h). */
function keptSnow(p: SnowPool): SnowPool {
  if (!p.snow) return p;
  const snow: ManaPool = {};
  for (const k of MANA_KEYS) { const n = Math.min(p.snow[k] ?? 0, p[k] ?? 0); if (n > 0) snow[k] = n; }
  const { snow: _s, ...rest } = p;
  void _s;
  return Object.keys(snow).length ? { ...rest, snow } : rest;
}
/** All of this mana marked as made by a snow source. */
export const asSnow = (p: SnowPool): SnowPool => { const { snow: _s, ...mana } = p; void _s; return poolTotal(p) ? { ...mana, snow: mana } : p; };
export const snowTotal = (p: SnowPool | undefined): number => MANA_KEYS.reduce((n, k) => n + Math.min(p?.snow?.[k] ?? 0, p?.[k] ?? 0), 0);

export const poolTotal = (p: ManaPool | undefined) => MANA_KEYS.reduce((n, k) => n + (p?.[k] ?? 0), 0);

export function addPool(p: ManaPool | undefined, add: ManaPool): ManaPool;
export function addPool(p: SnowPool | undefined, add: SnowPool): SnowPool;
export function addPool(p: SnowPool | undefined, add: SnowPool): SnowPool {
  const out: SnowPool = { ...(p ?? {}) };
  for (const k of MANA_KEYS) if (add[k]) out[k] = (out[k] ?? 0) + add[k]!;
  if (add.snow) out.snow = MANA_KEYS.reduce((s, k) => (add.snow![k] ? { ...s, [k]: (s[k] ?? 0) + add.snow![k]! } : s), out.snow ?? {});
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
    // "{R}{R} or {G}{G}" (several symbols at once): not one colour to pick; the engine asks which (manaYields).
    if (e.choice === 'one_of' && e.produces.some((sym) => (sym.match(/\{/g) ?? []).length > 1)) continue;
    if (e.choice === 'one_of') for (const sym of e.produces) { const s = sym.replace(/[{}]/g, ''); if ((MANA_KEYS as readonly string[]).includes(s) && s !== 'any') out.add(s as ManaKey); }
    else for (const c of COLORS) out.add(c);
  }
  return [...out];
}

/** Pay `amount` from the pool if it covers it (colourless first, then colours, then "any"); null when it doesn't. */
export function spendPool(p: SnowPool | undefined, amount: number): SnowPool | null {
  if (amount <= 0) return p ?? {};
  if (poolTotal(p) < amount) return null;
  const out: SnowPool = { ...(p ?? {}) };
  let left = amount;
  for (const k of ['C', 'W', 'U', 'B', 'R', 'G', 'any'] as ManaKey[]) {
    const take = Math.min(left, out[k] ?? 0);
    if (take) { out[k] = (out[k] ?? 0) - take; left -= take; }
    if (!out[k]) delete out[k];
    if (!left) break;
  }
  return keptSnow(out);
}

/** "G2 · any 3" for the rules bar. */
export function poolText(p: ManaPool | undefined): string {
  return MANA_KEYS.filter((k) => p?.[k]).map((k) => (k === 'any' ? `any ${p![k]}` : `${k}${p![k]! > 1 ? p![k] : ''}`)).join(' · ');
}

const MANA_NAMES: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colourless' };
/** Mana in a sentence: "{G}{G}{G}", "8 colourless", "{U} and 2 mana of any colours". */
export function manaWords(p: ManaPool | undefined): string {
  const parts = MANA_KEYS.filter((k) => p?.[k]).map((k) => {
    const n = p![k]!;
    if (k === 'any') return `${n} mana of any ${n === 1 ? 'colour' : 'colours'}`;
    return n <= 4 ? `{${k}}`.repeat(n) : `${n} ${MANA_NAMES[k] ?? k}`;
  });
  return parts.length ? parts.join(' and ') : 'no mana';
}
/** "Ana adds {G}{G}{G}" (and "You add …" for a seat named You). */
export function addsWords(name: string | undefined, p: ManaPool | undefined): string {
  const who = name || 'Its controller';
  return `${who} ${/^you$/i.test(who) ? 'add' : 'adds'} ${manaWords(p)}`;
}

// ─── Colour-aware costs (pay sheet) ───────────────────────────────────────────

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const;

/** A mana cost split up: generic, coloured symbols, colourless {C}, and hybrid choices ({G/W}, {2/G}, {G/P}). */
export interface CostParts {
  generic: number;
  colored: Partial<Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>>;
  /** Each hybrid symbol: the colours that can pay it (and/or 'generic2' for {2/G}, 'life' for Phyrexian). */
  hybrid: string[][];
  /** How many of `generic` are {S}: paid only with mana from a snow source (107.4h). */
  snow?: number;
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
    else { out.generic += 1; if (s === 'S') out.snow = (out.snow ?? 0) + 1; }
  }
  return out;
}

/** The colours of a Phyrexian symbol, as the player's choice names it: "B" for {B/P}, "G/U" for {G/U/P}. Null: not one. */
export const phyrexianKey = (h: string[]): string | null => (h.includes('life') ? h.filter((x) => x !== 'life').join('/') : null);
/** How many Phyrexian symbols of each kind a cost has (107.4f). */
export function phyrexianIn(c: CostParts): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of c.hybrid) { const k = phyrexianKey(h); if (k) out[k] = (out[k] ?? 0) + 1; }
  return out;
}
/** A cost with so many of each kind of its Phyrexian symbols paid with 2 life (107.4f), and how many those are. */
export function paidByLife(c: CostParts, byLife: Record<string, number>): { parts: CostParts; symbols: number } {
  const left = { ...byLife };
  let symbols = 0;
  const hybrid = c.hybrid.filter((h) => { const k = phyrexianKey(h); if (!k || !(left[k] > 0)) return true; left[k] -= 1; symbols += 1; return false; });
  return { parts: symbols ? { ...c, hybrid } : c, symbols };
}

/** "{3}{G}" from a cost's parts (generic, then colours, then hybrid). */
export function partsText(c: CostParts): string {
  const col = Object.entries(c.colored).flatMap(([k, n]) => Array.from({ length: n ?? 0 }, () => `{${k}}`)).join('');
  const hy = c.hybrid.map((h) => `{${h.map((p) => (p === 'life' ? 'P' : p === 'generic2' ? '2' : p)).join('/')}}`).join('');
  const plain = c.generic - (c.snow ?? 0);
  return `${plain || (!col && !hy && !c.snow) ? `{${plain}}` : ''}${'{S}'.repeat(c.snow ?? 0)}${col}${hy}`;
}

export const costTotal = (c: CostParts) => c.generic + Object.values(c.colored).reduce((n, v) => n + (v ?? 0), 0) + c.hybrid.length;

/**
 * Pay a cost from a pool, colour by colour: coloured symbols from that colour (else "any"),
 * hybrid from either colour, generic from whatever is left (colourless first, "any" last).
 * Returns the pool left, or null when it doesn't cover the cost.
 */
export function payFromPool(p: SnowPool | undefined, c: CostParts): SnowPool | null {
  if (c.snow) {
    // {S}: one mana of any type from a snow source (107.4h), of a type the rest of the cost can do without.
    for (const k of ['C', 'W', 'U', 'B', 'R', 'G', 'any'] as ManaKey[]) {
      const has = Math.min(p?.snow?.[k] ?? 0, p?.[k] ?? 0);
      if (has <= 0) continue;
      const left = payFromPool({ ...p, [k]: p![k]! - 1, snow: { ...p!.snow, [k]: has - 1 } }, { ...c, generic: c.generic - 1, snow: c.snow - 1 });
      if (left) return left;
    }
    return null;
  }
  const pool: SnowPool = { ...(p ?? {}) };
  const take = (k: ManaKey, n = 1) => {
    if ((pool[k] ?? 0) < n) return false;
    pool[k] = (pool[k] ?? 0) - n;
    return true;
  };
  for (const [k, n] of Object.entries(c.colored) as [ManaKey, number][]) {
    // {C} is paid only with colourless mana (107.4c): "any" is mana of a colour still to be named.
    for (let i = 0; i < n; i++) if (!take(k) && !(k !== 'C' && take('any'))) return null;
  }
  for (const h of c.hybrid) {
    const colours = h.filter((x) => (MANA_KEYS as readonly string[]).includes(x)) as ManaKey[];
    if (colours.some((k) => take(k))) continue;
    if (take('any')) continue;
    if (h.includes('generic2') && poolTotal(pool) >= 2) { const left = spendPool(pool, 2); if (left) { Object.assign(pool, { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, any: 0 }, left); continue; } }
    return null; // (a Phyrexian symbol paid with life is taken off the cost before this, 107.4f)
  }
  const left = spendPool(pool, c.generic);
  if (!left) return null;
  for (const k of MANA_KEYS) if (!left[k]) delete left[k];
  return keptSnow(left);
}

/** A permanent that can make mana now: its {T} mana ability and what it makes. */
export interface ManaSource {
  iid: string;
  index: number;
  makes: ManaPool;
  /** For a source that makes one of several colours (a dual land, any colour): the colours it can make. */
  options?: ManaKey[];
  /** When it makes more than one mana that way and all of it follows the one colour chosen (a dual land with Mirari's Wake: {G}{G} or {W}{W}, never one of each): what each colour gives. */
  alike?: Partial<Record<ManaKey, ManaPool>>;
  /** The order to tap in (manaSources.ts, tapReluctance): lands, creatures and artifacts that stay, small creature-lands, ones used up (Treasures), the other creature-lands. */
  rank: number;
  /** How much of what it makes is mana from a snow source: its own, not what another card's trigger adds (106.3, 107.4h). */
  snow?: number;
}

/** One mana still to be made, and the colours it can be (a dual land: two; "any" in the pool: all five). */
export type ManaUnit = ManaKey[];

/**
 * Which colour each undecided mana should be so the cost's coloured (and hybrid) symbols are all
 * paid: a matching of symbols to mana, so one early choice never starves a later symbol. Returns the
 * colour per unit (null: not needed for a coloured symbol, any of its colours will do).
 */
export function matchUnits(units: ManaUnit[], cost: CostParts): (ManaKey | null)[] {
  const pips: ManaKey[][] = [];
  for (const [k, n] of Object.entries(cost.colored) as [ManaKey, number][]) for (let i = 0; i < n; i++) pips.push([k]);
  for (const h of cost.hybrid) { const ks = h.filter((x) => (MANA_KEYS as readonly string[]).includes(x)) as ManaKey[]; if (ks.length) pips.push(ks); }
  // The fewest-choice units first, so a land that makes only {G} pays {G} before a five-colour one does.
  const order = units.map((_, i) => i).sort((x, y) => units[x].length - units[y].length);
  const unitOf: number[] = pips.map(() => -1);
  const colourOf: (ManaKey | null)[] = units.map(() => null);
  const fits = (u: number, pip: ManaKey[]) => pip.find((k) => units[u].includes(k) || (k !== 'C' && units[u].includes('any')));
  const tryPip = (pi: number, seen: Set<number>): boolean => {
    for (const u of order) {
      if (seen.has(u) || !fits(u, pips[pi])) continue;
      seen.add(u);
      const holder = unitOf.indexOf(u);
      if (holder < 0 || tryPip(holder, seen)) { unitOf[pi] = u; return true; }
    }
    return false;
  };
  pips.forEach((_, pi) => { tryPip(pi, new Set()); });
  unitOf.forEach((u, pi) => { if (u >= 0) colourOf[u] = fits(u, pips[pi]) ?? null; });
  return colourOf;
}

/** The mana a source makes as units: fixed colours one each; its undecided mana ("any") limited to its options. */
export function unitsOf(s: ManaSource): ManaUnit[] {
  const out: ManaUnit[] = [];
  for (const k of MANA_KEYS) for (let i = 0; i < (s.makes[k] ?? 0); i++) out.push(k === 'any' && s.options?.length ? [...s.options] : [k]);
  return out;
}

/** Do these units pay the cost, each as the colour the matching gives it? */
function unitsPay(units: ManaUnit[], cost: CostParts): boolean {
  if (units.length < costTotal(cost)) return false;
  if (cost.snow) cost = { ...cost, snow: undefined }; // (told apart in `sourcesCover`)
  const picked = matchUnits(units, cost);
  let have: ManaPool = {};
  units.forEach((u, i) => { have = addPool(have, { [picked[i] && u[0] !== 'any' ? picked[i]! : u[0]]: 1 } as ManaPool); });
  return !!payFromPool(have, cost);
}

/**
 * One result for each source whose mana all follows one colour (`alts`: its results), so that with `units` they pay the
 * cost: the index per source, null when no choice does, undefined when there are too many to try.
 */
export function pickAlike(units: ManaUnit[], alts: ManaPool[][], cost: CostParts): number[] | null | undefined {
  const wanted = new Set<string>([...Object.entries(cost.colored).flatMap(([k, n]) => (n ? [k] : [])), ...cost.hybrid.flat()]);
  const keys = alts.map((a) => JSON.stringify(a));
  // Colours the cost doesn't name are all the same to it: one of them is enough.
  const tries = alts.map((a) => { const useful = a.map((_, i) => i).filter((i) => Object.keys(a[i]).some((k) => wanted.has(k) || k === 'any')); const other = a.findIndex((_, i) => !useful.includes(i)); return other < 0 ? useful : [...useful, other]; });
  const order = alts.map((_, i) => i).sort((x, y) => (keys[x] < keys[y] ? -1 : keys[x] > keys[y] ? 1 : 0));
  const out: number[] = alts.map(() => 0);
  let left = 400;
  const go = (k: number, from: number, have: ManaUnit[]): boolean => {
    if (k === order.length) { left--; return unitsPay(have, cost); }
    const at = order[k];
    for (let t = from; t < tries[at].length && left > 0; t++) {
      out[at] = tries[at][t];
      // (Two lands that make the same: their order doesn't matter.)
      if (go(k + 1, k + 1 < order.length && keys[order[k + 1]] === keys[at] ? t : 0, [...have, ...poolUnits(alts[at][out[at]])])) return true;
    }
    return false;
  };
  if (go(0, 0, units)) return out;
  return left > 0 ? null : undefined;
}

/** Do these sources, with the pool, cover the cost — each source making only colours it really can? */
export function sourcesCover(pool: SnowPool | undefined, cost: CostParts, sources: ManaSource[]): boolean {
  if (cost.snow) {
    // 107.4h: which snow mana pays {S}, each kind of it tried, so the others still pay the rest.
    const units = [...MANA_KEYS.flatMap((k) => Array.from({ length: pool?.[k] ?? 0 }, (_, i) => ({ u: [k] as ManaUnit, snow: i < (pool?.snow?.[k] ?? 0) }))), ...sources.flatMap((s) => unitsOf(s).map((u, i) => ({ u, snow: i < (s.snow ?? 0) })))];
    const go = (left: typeof units, snow: number): boolean => {
      if (!snow) return unitsPay(left.map((x) => x.u), { ...cost, generic: cost.generic - cost.snow!, snow: undefined });
      const tried = new Set<string>();
      return left.some((x, i) => { const key = x.u.join(); if (!x.snow || tried.has(key)) return false; tried.add(key); return go(left.filter((_, j) => j !== i), snow - 1); });
    };
    return go(units, cost.snow);
  }
  const units: ManaUnit[] = [];
  for (const k of MANA_KEYS) for (let i = 0; i < (pool?.[k] ?? 0); i++) units.push([k]);
  const fixed = units.length;
  for (const s of sources) units.push(...unitsOf(s));
  if (!unitsPay(units, cost)) return false;
  const alike = sources.flatMap((s) => { const r = s.alike ? (s.options ?? []).flatMap((k) => (s.alike![k] ? [s.alike![k]!] : [])) : []; return r.length > 1 ? [{ s, r }] : []; });
  if (!alike.length) return true;
  return pickAlike([...units.slice(0, fixed), ...sources.filter((s) => !alike.some((x) => x.s === s)).flatMap(unitsOf)], alike.map((x) => x.r), cost) !== null;
}

/**
 * The ranks tapped only for what the ones before can't pay, in this order: a land that is a creature now and loses little
 * by it (SMALL_CREATURE_LAND), a source used up for good (USED_UP: a Treasure), a creature-land worth more (CREATURE_LAND).
 */
export const SMALL_CREATURE_LAND_RANK = 5;
export const USED_UP_RANK = 8;
export const CREATURE_LAND_RANK = 10;

/**
 * What `solve` finds with the fewest of those: none when the other sources can pay (a dual pays the {G}, not the Forest
 * that could attack, nor a Treasure); else only the ones it can't do without, the least to give up first.
 */
export function sparing<S extends ManaSource>(sources: S[], solve: (from: S[]) => ManaSource[] | null): ManaSource[] | null {
  const all = solve(sources);
  if (!all?.some((s) => s.rank >= SMALL_CREATURE_LAND_RANK)) return all;
  const others = sources.filter((s) => s.rank < SMALL_CREATURE_LAND_RANK);
  let used: S[] = [];
  let got = solve(others);
  for (const s of sources.filter((x) => x.rank >= SMALL_CREATURE_LAND_RANK).sort((a, b) => a.rank - b.rank)) {
    if (got) break;
    used.push(s);
    got = solve([...others, ...used]);
  }
  if (!got) return all;
  for (const s of [...used].reverse()) {
    const without = solve([...others, ...used.filter((x) => x !== s)]);
    if (without) { got = without; used = used.filter((x) => x !== s); }
  }
  return got;
}

/** Pick the simplest set of sources that, with the pool, covers the cost (null when they can't). */
export function suggestSources(pool: SnowPool | undefined, cost: CostParts, sources: ManaSource[]): ManaSource[] | null {
  return sparing(sources, (from) => simplest(pool, cost, from));
}

function simplest(pool: SnowPool | undefined, cost: CostParts, sources: ManaSource[]): ManaSource[] | null {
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
  // Colours still missing: sources that can make that colour among others (a dual land, a Treasure).
  const canMake = (s: ManaSource, k: string) => !!s.makes.any && k !== 'C' && (!s.options?.length || s.options.includes(k as ManaKey));
  for (const k of COLORS) {
    for (const s of ordered) {
      if (need(k) <= 0) break;
      if (chosen.includes(s) || !canMake(s, k)) continue;
      chosen.push(s);
      // Its "any" counts as this colour from here on.
      have = addPool(have, { ...s.makes, any: 0, [k]: (s.makes[k] ?? 0) + (s.makes.any ?? 0) } as ManaPool);
    }
  }
  // {S}: snow sources first, as many as it asks for.
  for (const s of ordered) { if (snowTotal(pool) + chosen.reduce((n, x) => n + (x.snow ?? 0), 0) >= (cost.snow ?? 0)) break; if (s.snow && !chosen.includes(s)) chosen.push(s); }
  // Then generic (and hybrid), from whatever is cheapest to give up.
  for (const s of ordered) {
    if (sourcesCover(pool, cost, chosen)) break;
    if (chosen.includes(s)) continue;
    chosen.push(s);
  }
  if (!sourcesCover(pool, cost, chosen)) return null;
  // Nothing tapped that isn't needed (the dearest to give up go back first).
  for (const s of [...chosen].sort((a, b) => b.rank - a.rank)) {
    const without = chosen.filter((x) => x !== s);
    if (sourcesCover(pool, cost, without)) chosen.splice(chosen.indexOf(s), 1);
  }
  return chosen;
}

// ─── What a mana ability makes, choice by choice ─────────────────────────────

/**
 * What one "add mana" instruction makes: fixed mana; one of several results the player picks
 * ("{B} or {G}", "three mana of any one color": {W}{W}{W}, {U}{U}{U}…); or `n` mana in any
 * combination of some colours (a filter land: {U}{U}, {U}{R} or {R}{R}).
 */
export type ManaYield = { fixed: ManaPool } | { oneOf: ManaPool[]; /** The options' names when they are colours to choose ("choose a color"). */ labels?: string[] } | { split: { n: number; among: ManaKey[] } };

export const FIVE: readonly ManaKey[] = COLORS;

/** "{B}{B}{B}" → { B: 3 }; "{2}" → { C: 2 } (generic numbers in a mana ability are colourless mana). */
export function symbolsPool(text: string, times = 1): ManaPool {
  let out: ManaPool = {};
  for (const sym of text.match(/\{[^}]+\}/g) ?? [text]) {
    const s = sym.replace(/[{}]/g, '').toUpperCase();
    if (/^\d+$/.test(s)) out = addPool(out, { C: Number(s) * times });
    else if ((MANA_KEYS as readonly string[]).includes(s)) out = addPool(out, { [s]: times } as ManaPool);
    else out = addPool(out, { any: times });
  }
  for (const k of MANA_KEYS) if (!out[k]) delete out[k];
  return out;
}

const isFive = (among: ManaKey[]) => among.length === 5 && COLORS.every((c) => among.includes(c));

/** Every way to make `n` mana from these colours ({U}{U}, {U}{R}, {R}{R}); null when there are more than `cap`. */
export function splitOptions(n: number, among: ManaKey[], cap = 6): ManaPool[] | null {
  let out: ManaPool[] = [{}];
  among.forEach((k, i) => {
    const next: ManaPool[] = [];
    for (const p of out) {
      const left = n - poolTotal(p);
      if (i === among.length - 1) { next.push(left ? { ...p, [k]: left } : p); continue; }
      for (let take = left; take >= 0; take--) next.push(take ? { ...p, [k]: take } : p);
    }
    out = next.length > 200 ? next.slice(0, 200) : next;
  });
  return out.length > cap ? null : out;
}

/**
 * A yield with the choice made, when it can be made without asking: fixed mana; a colour given
 * (the pay sheet's or the Mana sheet's) that names one of the options; one mana (or several, in any
 * combination) of any of the five colours, which floats as "any" until it's spent. Null: ask.
 */
export function settledYield(y: ManaYield, color?: ManaKey): ManaPool | null {
  if ('fixed' in y) return y.fixed;
  const pick = color && color !== 'any' ? color : undefined;
  if ('split' in y) {
    const { n, among } = y.split;
    if (n <= 0 || !among.length) return {};
    if (among.length === 1) return { [among[0]]: n } as ManaPool;
    if (pick && among.includes(pick)) return { [pick]: n } as ManaPool;
    return isFive(among) ? { any: n } : null;
  }
  if (!y.oneOf.length) return {};
  if (y.oneOf.length === 1) return y.oneOf[0];
  const only = (p: ManaPool) => { const ks = MANA_KEYS.filter((k) => p[k]); return ks.length === 1 ? ks[0] : null; };
  if (pick) { const hit = y.oneOf.filter((p) => only(p) === pick); if (hit.length === 1) return hit[0]; }
  // One mana of any colour: it floats as "any" (its colour is named as it's spent).
  const singles = y.oneOf.map(only);
  if (y.oneOf.length === 5 && y.oneOf.every((p) => poolTotal(p) === 1) && COLORS.every((c) => singles.includes(c))) return { any: 1 };
  return null;
}

/** How much of a cost's coloured part a pool still leaves unpaid, by colour (hybrid: half a point for each colour that would do). */
function unmet(have: ManaPool, cost: CostParts | undefined): Partial<Record<ManaKey, number>> {
  const out: Partial<Record<ManaKey, number>> = {};
  if (!cost) return out;
  for (const [k, n] of Object.entries(cost.colored) as [ManaKey, number][]) { const d = n - (have[k] ?? 0); if (d > 0) out[k] = d; }
  for (const h of cost.hybrid) for (const k of h) if ((MANA_KEYS as readonly string[]).includes(k) && !(have[k as ManaKey] ?? 0)) out[k as ManaKey] = (out[k as ManaKey] ?? 0) + 0.5;
  return out;
}

/**
 * Auto-pay (the player tapped the source to pay a cost and named no colour): the result that pays
 * the most of what the cost still needs, given the mana already there. The first one when none helps.
 */
export function bestYield(y: ManaYield, have: ManaPool | undefined, cost: CostParts | undefined): ManaPool {
  const settled = settledYield(y);
  if (settled) return settled;
  if ('split' in y) {
    let out: ManaPool = {};
    for (let i = 0; i < y.split.n; i++) {
      const need = unmet(addPool(have, out), cost);
      const k = [...y.split.among].sort((a, b) => (need[b] ?? 0) - (need[a] ?? 0))[0];
      out = addPool(out, { [k]: 1 } as ManaPool);
    }
    return out;
  }
  if (!('oneOf' in y)) return {};
  const need = unmet(have ?? {}, cost);
  const score = (p: ManaPool) => MANA_KEYS.reduce((n, k) => n + Math.min(p[k] ?? 0, need[k] ?? 0), 0);
  return [...y.oneOf].sort((a, b) => score(b) - score(a))[0] ?? {};
}

/** The mana a yield still leaves open, as units (null: not a plain choice of colours). */
export function yieldUnits(y: ManaYield): ManaUnit[] | null {
  if ('fixed' in y) return poolUnits(y.fixed);
  if ('split' in y) return Array.from({ length: y.split.n }, () => [...y.split.among]);
  const n = poolTotal(y.oneOf[0]);
  const keys = y.oneOf.map((p) => { const ks = MANA_KEYS.filter((k) => p[k]); return ks.length === 1 && poolTotal(p) === n ? ks[0] : null; });
  return n === 1 && keys.every((k) => k) ? [keys as ManaKey[]] : null;
}

/**
 * Auto-pay with several sources at once: the result for each undecided yield so that together, with
 * the mana already there, they pay the cost's coloured symbols (a matching, not source by source:
 * a {B}-or-{G} rock tapped before a colourless land still makes the {G} the spell needs).
 * An entry is undefined where the yield isn't a plain choice of colours: `bestYield` settles it.
 */
export function settleYields(ys: ManaYield[], have: ManaPool | undefined, cost: CostParts): (ManaPool | undefined)[] {
  const only = (p: ManaPool) => { const ks = MANA_KEYS.filter((k) => p[k]); return ks.length === 1 ? ks[0] : null; };
  const units: ManaUnit[] = [];
  for (const k of MANA_KEYS) for (let i = 0; i < (have?.[k] ?? 0); i++) units.push([k]);
  const at: { y: number; from: number; n: number }[] = [];
  ys.forEach((y, i) => {
    if ('fixed' in y) return;
    if ('split' in y) { at.push({ y: i, from: units.length, n: y.split.n }); for (let j = 0; j < y.split.n; j++) units.push([...y.split.among]); return; }
    const keys = y.oneOf.map(only);
    // One colour per option, the same amount each ({B} or {G}; {R}{R} or {G}{G}).
    const n = poolTotal(y.oneOf[0] ?? {});
    if (!y.oneOf.length || keys.some((k) => !k) || y.oneOf.some((p) => poolTotal(p) !== n) || n < 1) return;
    at.push({ y: i, from: units.length, n: 1 });
    units.push(keys as ManaKey[]);
  });
  const picked = matchUnits(units, cost);
  const out: (ManaPool | undefined)[] = ys.map(() => undefined);
  for (const a of at) {
    const y = ys[a.y];
    if ('split' in y) {
      let pool: ManaPool = {};
      for (let j = 0; j < a.n; j++) pool = addPool(pool, { [picked[a.from + j] ?? y.split.among[0]]: 1 } as ManaPool);
      out[a.y] = pool;
    } else if ('oneOf' in y) {
      const k = picked[a.from];
      out[a.y] = (k ? y.oneOf.find((p) => only(p) === k) : undefined) ?? y.oneOf[0];
    }
  }
  return out;
}

/**
 * The results of a yield its player may choose between when the sources tapped make more than the cost asks: every one
 * that still pays its coloured symbols with the rest, each leaving other mana over. Empty when nothing of it is left over.
 */
export function leftoverWays(y: ManaYield, floating: ManaUnit[], others: ManaUnit[], cost: CostParts): ManaPool[] {
  const ways = 'oneOf' in y ? y.oneOf : 'split' in y ? splitOptions(y.split.n, y.split.among) ?? [] : [];
  // (Of what the sources themselves make: mana that was already there is spent first by its own rules.)
  const needs = cost.generic + Object.values(cost.colored).reduce((n, k) => n + (k ?? 0), 0) + cost.hybrid.length;
  if (ways.length < 2 || Math.min(...ways.map(poolTotal)) < 2 || poolTotal(ways[0]) + others.length <= needs) return [];
  const met = (p: ManaPool) => matchUnits([...floating, ...others, ...poolUnits(p)], cost).filter(Boolean).length;
  const best = Math.max(...ways.map(met));
  return ways.filter((p) => met(p) === best);
}

/** "{U}{R}" for a question's options. */
export function poolSymbols(p: ManaPool): string {
  return MANA_KEYS.flatMap((k) => Array.from({ length: p[k] ?? 0 }, () => (k === 'any' ? '{any}' : `{${k}}`))).join('') || 'nothing';
}

// ─── Mana with strings attached (106.6) ──────────────────────────────────────

/**
 * Mana kept apart from the plain floating pool because something is tied to it: it can be spent
 * only on certain things ("spend this mana only to cast creature spells"), spending it gives the
 * spell something ("that spell can't be countered"), or it doesn't empty as steps end.
 */
export interface TiedMana {
  mana: ManaPool;
  /** How much of it came from a snow source (107.4h). */
  snow?: ManaPool;
  /** The card that made it, for the words shown and for "of the chosen type". */
  source: string;
  sourceIid?: string;
  /** The source's choices as the mana was made ("of the chosen type"), should it leave before the mana is spent. */
  chosen?: Record<string, string>;
  spendOn?: unknown[];
  /** Spells it may not pay for ("can't be spent to cast a nonartifact spell"); it pays for anything else. */
  notSpendOn?: unknown[];
  spendOnly?: string;
  /** It may pay for turning a permanent face up (702.37e), whatever else it may pay for. */
  faceUp?: boolean;
  /** What it may be spent on, in words, for the notes and the question ("creature spells of the chosen type"). */
  only?: string;
  grantsSpell?: { keywords?: string[]; cantBeCountered?: boolean; ifSpell?: ObjectSpec; entersWith?: { counter: string; amount: unknown; ifSpell?: unknown } };
  persists?: string;
  /** "When that mana is spent to cast …": what it must pay for, and what happens then (a trigger). */
  onSpent?: { what?: unknown; effects: unknown[] };
  /** The turn it was made in (mana that lasts "until end of turn"). */
  turn: number;
}

/**
 * 601.2g-h, 106.6: pay a cost with several lots of mana, the first lots first (mana tied to what it may
 * pay for goes before the plain pool), where the payer picks which mana pays which symbol: a lot's
 * "any" takes the {U} the rest can't make, not the {W} a plain {W} is there for. A matching: a lot
 * already paying keeps paying, it only moves to another symbol so later mana finds one it fits.
 * `others`: the mana that pays what is left (the plain pool, sources still to be tapped), counted
 * but not spent here. Returns each lot's mana left, how much each paid, and the cost left.
 */
export function payLots(lots: SnowPool[], cost: CostParts, others: ManaUnit[] = []): { left: SnowPool[]; used: number[]; rest: CostParts } {
  const slots: { pip?: ManaKey[]; colored?: ManaKey; hybrid?: string[]; snow?: boolean }[] = [];
  for (const [k, n] of Object.entries(cost.colored) as [ManaKey, number][]) for (let i = 0; i < n; i++) slots.push({ pip: [k], colored: k });
  for (const h of cost.hybrid) slots.push({ pip: h.filter((x) => (MANA_KEYS as readonly string[]).includes(x)) as ManaKey[], hybrid: h });
  for (let i = 0; i < cost.generic; i++) slots.push(i < (cost.snow ?? 0) ? { snow: true } : {});
  const units: { can: ManaUnit; lot: number; key: ManaKey; snow?: boolean }[] = [];
  lots.forEach((p, lot) => { for (const k of ['C', 'W', 'U', 'B', 'R', 'G', 'any'] as ManaKey[]) for (let i = 0; i < (p[k] ?? 0); i++) units.push({ can: [k], lot, key: k, ...(i >= (p[k] ?? 0) - (p.snow?.[k] ?? 0) ? { snow: true } : {}) }); });
  for (const can of others) units.push({ can, lot: -1, key: can[0] });
  const fits = (can: ManaUnit, pip: ManaKey[] | undefined) => !pip || pip.some((k) => can.includes(k) || (k !== 'C' && can.includes('any')));
  const payer: number[] = slots.map(() => -1);
  const place = (u: number, seen: Set<number>): boolean => {
    for (let s = 0; s < slots.length; s++) {
      if (seen.has(s) || !fits(units[u].can, slots[s].pip) || (slots[s].snow && !units[u].snow)) continue;
      seen.add(s);
      if (payer[s] < 0 || place(payer[s], seen)) { payer[s] = u; return true; }
    }
    return false;
  };
  units.forEach((_, u) => { place(u, new Set()); });
  const left = lots.map((p) => ({ ...p }));
  const used = lots.map(() => 0);
  const rest: CostParts = { generic: 0, colored: {}, hybrid: [] };
  slots.forEach((s, i) => {
    const u = payer[i] >= 0 ? units[payer[i]] : null;
    if (u && u.lot >= 0) { left[u.lot][u.key] = (left[u.lot][u.key] ?? 0) - 1; if (u.snow) left[u.lot].snow = { ...left[u.lot].snow, [u.key]: (left[u.lot].snow?.[u.key] ?? 1) - 1 }; used[u.lot]++; return; }
    if (s.colored) rest.colored[s.colored as 'W'] = (rest.colored[s.colored as 'W'] ?? 0) + 1;
    else if (s.hybrid) rest.hybrid.push(s.hybrid);
    else { rest.generic++; if (s.snow) rest.snow = (rest.snow ?? 0) + 1; }
  });
  for (const p of left) for (const k of MANA_KEYS) if (!p[k]) delete p[k];
  return { left: left.map(keptSnow), used, rest };
}

/** A pool's mana as units, for `payLots` and the matchings above. */
export const poolUnits = (p: ManaPool | undefined): ManaUnit[] => MANA_KEYS.flatMap((k) => Array.from({ length: p?.[k] ?? 0 }, () => [k]));

/**
 * Pay as much of a cost as this mana can: coloured symbols from that colour (else "any"), hybrid
 * from one of its colours, then generic from what is left. Returns the mana left and the cost left.
 */
export function payPartly(p: ManaPool, c: CostParts): { left: ManaPool; rest: CostParts; used: number } {
  const r = payLots([p], c);
  return { left: r.left[0], rest: r.rest, used: r.used[0] };
}
