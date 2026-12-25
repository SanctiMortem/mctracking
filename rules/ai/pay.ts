/**
 * How the computer pays a mana cost. The engine's `suggestSources` (rules/engine/mana.ts) picks a simple set of
 * sources; on top of it, here:
 *   - the payment that wastes least: a creature or land that makes a lot of mana isn't tapped for {1} when a small
 *     source does it (mana left over is lost as the step ends, 106.4);
 *   - mana abilities that cost mana themselves (a Signet's {1}, a filter land's {R/G}): used when the plain sources
 *     alone don't pay the cost, each fed by the plain source that is worth least.
 * The list returned is in the order to tap: what feeds a filter comes before it.
 */
import { addPool, costTotal, parseCost, payFromPool, poolTotal, sourcesCover, sparing, suggestSources, type CostParts, type ManaPool, type ManaSource } from '@/rules/engine/mana';

/** A mana ability with a mana cost of its own ("{1}, {T}: add {G}{W}"). */
export interface FilterSource extends ManaSource {
  /** What it costs to use. */
  mana: string;
}

const made = (xs: ManaSource[]) => xs.reduce((n, s) => n + poolTotal(s.makes), 0);
const ranks = (xs: ManaSource[]) => xs.reduce((n, s) => n + s.rank, 0);

/** Big sources (more than one mana) tried in every combination for one cost, at most this many. */
const MAX_BIG = 4;
/** A source given up lightly (a land, a rock, a creature that isn't about to attack): using it instead of several small ones is a gain. */
const LIGHT = 1.25;

/**
 * The same payment with what is dearer to tap swapped for a source left over that does as well: a coloured symbol is
 * otherwise paid by whatever makes just that colour, a mana creature before a land that makes two.
 */
function lighter(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[], got: ManaSource[] | null): ManaSource[] | null {
  if (!got?.length || got.length === sources.length) return got;
  const out = [...got];
  for (const s of got.filter((x) => x.rank > 0).sort((a, b) => b.rank - a.rank)) {
    const at = out.indexOf(s);
    const free = sources.filter((x) => !out.includes(x) && x.rank < s.rank - 0.3 && poolTotal(x.makes) === poolTotal(s.makes)).sort((a, b) => a.rank - b.rank);
    const to = free.find((x) => sourcesCover(pool, parts, out.map((y, i) => (i === at ? x : y))));
    if (to) out[at] = to;
  }
  return out;
}

/** The colours these sources can still make between them. */
const colours = (xs: ManaSource[]) => new Set(xs.flatMap((s) => [...Object.entries(s.makes).filter(([k, n]) => k !== 'C' && (n ?? 0) > 0).map(([k]) => k), ...(s.options ?? [])]));

/** The same payment, leaving as many colours as it can among what stays untapped: what is drawn or found next may need any of them. */
function spread(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[], got: ManaSource[] | null): ManaSource[] | null {
  if (!got?.length || got.length === sources.length) return got;
  let out = got;
  for (let k = 0; k < got.length; k++) {
    const left = sources.filter((x) => !out.includes(x)), now = colours(left).size, s = out[k];
    if (left.length < 2) return out;
    const to = left.find((x) => x.rank <= s.rank && poolTotal(x.makes) === poolTotal(s.makes) && colours([...left.filter((y) => y !== x), s]).size > now && sourcesCover(pool, parts, out.map((y) => (y === s ? x : y))));
    if (to) out = out.map((y) => (y === s ? to : y));
  }
  return out;
}

/**
 * The sources to tap for this cost from plain sources only: the fewest mana wasted, then the fewest sources (the
 * creature that makes three pays the {3}, and three lands are left for the next spell), then the least to give up.
 */
function plain(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[]): ManaSource[] | null {
  const first = lighter(pool, parts, sources, suggestSources(pool, parts, sources));
  if (!first || first.length < 2 && made(first) <= costTotal(parts) - poolTotal(pool)) return first;
  const need = costTotal(parts) - poolTotal(pool);
  // (Exact already: one that makes more than the cost can't do better.)
  const exact = made(first) <= need;
  const bigs = sources.filter((s) => poolTotal(s.makes) > 1 && !(exact && poolTotal(s.makes) > need));
  if (!bigs.length) return first;
  const dear = (xs: ManaSource[]) => xs.filter((s) => s.rank > LIGHT).length;
  const better = (a: ManaSource[], b: ManaSource[]) => {
    const waste = Math.max(0, made(a) - need) - Math.max(0, made(b) - need);
    return (waste || dear(a) - dear(b) || a.length - b.length || ranks(a) - ranks(b)) < 0;
  };
  const small = sources.filter((s) => poolTotal(s.makes) <= 1);
  // The biggest that fit in the cost first, then the smallest of the others.
  const tried = [...bigs].sort((a, b) => Number(poolTotal(a.makes) > need) - Number(poolTotal(b.makes) > need)
    || (poolTotal(a.makes) > need ? 1 : -1) * (poolTotal(a.makes) - poolTotal(b.makes)) || a.rank - b.rank).slice(0, MAX_BIG);
  let best = first;
  for (let mask = 0; mask < 1 << tried.length; mask++) {
    const use = tried.filter((_, i) => mask & (1 << i));
    const sum = made(use);
    // One of them more than the cost asks for.
    if (use.some((s) => sum - poolTotal(s.makes) >= need)) continue;
    const rest = suggestSources(use.reduce((p, s) => addPool(p, s.makes), { ...(pool ?? {}) } as ManaPool), parts, small);
    const got = rest && [...use, ...rest];
    if (got && better(got, best) && sourcesCover(pool, parts, got)) best = got;
  }
  return best;
}

/** Most payments tried through filters for one cost (a phone decides this many times a turn). */
const MAX_TRIES = 24;

/** The sources to tap, in order, or null when the cost can't be paid. Creature-lands and Treasures only for what nothing else, a filter included, can pay. */
export function choosePayment(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[], filters: FilterSource[] = [], /** Sources whose mana can't pay a filter's own cost (tied to what is being cast, 106.6). */ tied?: Set<string>): ManaSource[] | null {
  const filter = new Set<ManaSource>(filters);
  return sparing([...sources, ...filters], (from) => payWith(pool, parts, from.filter((s) => !filter.has(s)), from.filter((s): s is FilterSource => filter.has(s)), tied));
}

function payWith(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[], filters: FilterSource[], tied?: Set<string>): ManaSource[] | null {
  const direct = spread(pool, parts, sources, plain(pool, parts, sources));
  if (direct || !filters.length) return direct;
  // Not enough mana whatever the colours: nothing to try.
  const gain = filters.reduce((n, f) => n + Math.max(0, poolTotal(f.makes) - costTotal(parseCost(f.mana))), 0);
  if (poolTotal(pool) + made(sources) + gain < costTotal(parts)) return null;
  let tries = 0;
  const go = (from: ManaSource[], left: FilterSource[], fed: Map<ManaSource, ManaSource[]>): ManaSource[] | null => {
    for (let i = 0; i < left.length; i++) {
      const f = left[i];
      const cost = parseCost(f.mana);
      const rest = from.filter((s) => s.iid !== f.iid);
      // One feeder of each sort (what it makes): two Forests are the same choice.
      const seen = new Set<string>();
      for (const s of rest) {
        const sort = `${JSON.stringify(s.makes)}${(s.options ?? []).join('')}`;
        if (tied?.has(s.iid) || seen.has(sort) || poolTotal(s.makes) !== costTotal(cost) || !sourcesCover(undefined, cost, [s])) continue;
        seen.add(sort);
        if (++tries > MAX_TRIES) return null;
        const pair: ManaSource = { iid: f.iid, index: f.index, makes: f.makes, ...(f.options ? { options: f.options } : {}), rank: f.rank + s.rank };
        const now = [...rest.filter((x) => x !== s), pair];
        const chain = new Map(fed).set(pair, [...(fed.get(s) ?? [s])]);
        const got = suggestSources(pool, parts, now);
        // (Filters and what feeds them first: the engine settles every undecided colour as a filter's own cost is paid.)
        if (got) return [...got.filter((g) => chain.has(g)).flatMap((g) => [...chain.get(g)!, g]), ...got.filter((g) => !chain.has(g))];
        const deeper = go(now, left.slice(i + 1), chain);
        if (deeper) return deeper;
      }
    }
    return null;
  };
  // Floating mana feeds the first filter too: a filter paid from the pool.
  for (const f of filters) {
    const after = payFromPool(pool, parseCost(f.mana));
    if (!after) continue;
    const got = suggestSources(after, parts, [...sources.filter((s) => s.iid !== f.iid), f]);
    if (got?.includes(f)) return [f, ...got.filter((g) => g !== f)];
  }
  return go(sources, filters, new Map());
}
