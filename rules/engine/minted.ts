/**
 * The ids of the tokens a resolution makes, once replacement effects have had their say (608.2c, 614.1a).
 *
 * A resolution works out the ids its tokens will get before they exist (game/core mints them in order), so that
 * "they gain haste" and "put a counter on it" can name them. A replacement effect that makes more tokens (a
 * doubler, "plus an additional token") or fewer moves those ids along: every token made for one creation is
 * "that token", and what the resolution made afterwards sits further down the line. This maps the ids the
 * resolution named to the ones there really are.
 */
import type { TableEvent, TableState } from '@/game/types';

/** How many ids an event mints (game/core: `token_create` at least one, `copy` one). */
const mints = (e: TableEvent): number => (e.type === 'token_create' ? Math.max(1, e.count) : e.type === 'copy' ? 1 : 0);

/**
 * `proposed`: the events as the resolution wrote them; `replaced`: what became of them, with `origins[k]` the
 * number of the proposed event the k-th came from. `skip`: events that never reach the table. `nextAt`: the next id the
 * table gives out as the k-th happens, where cards take new ids too (into a hidden zone, 400.7). Null when every
 * id is the one the resolution expected (nearly always).
 */
export function mintedMap(proposed: TableEvent[], replaced: TableEvent[], origins: number[], nextIid: number, skip: (e: TableEvent) => boolean = () => false, nextAt?: (k: number) => number): Map<string, string[]> | null {
  if (!proposed.some((e) => mints(e))) return null;
  const real = new Map<number, string[]>();
  let next = nextIid;
  replaced.forEach((e, k) => {
    if (skip(e)) return;
    if (nextAt && mints(e)) next = nextAt(k);
    for (let j = mints(e); j > 0; j--) real.set(origins[k], [...(real.get(origins[k]) ?? []), `c${next++}`]);
  });
  const map = new Map<string, string[]>();
  let moved = false;
  let expected = nextIid;
  proposed.forEach((e, i) => {
    const n = mints(e);
    const got = real.get(i) ?? [];
    for (let j = 0; j < n; j++) {
      const id = `c${expected++}`;
      // Two tokens doubled to four: each of the two stands for itself and one more.
      const those = got.filter((_, k) => k % n === j);
      if (those.length !== 1 || those[0] !== id) moved = true;
      map.set(id, those);
    }
  });
  return moved ? map : null;
}

/**
 * The table to look ahead on while a resolution's events are still by the ids it expected: a card put into a hidden zone
 * takes a new id (400.7) and would push those of the tokens along. Unless the events name such new ids themselves
 * (a library the resolution shuffled or looked into).
 */
export function asResolutionKnows(table: TableState, events: TableEvent[]): TableState {
  if (!table.hiddenIds || !events.some((e) => mints(e))) return table;
  const made = events.reduce((n, e) => n + mints(e), 0);
  const expected = new Set(Array.from({ length: made }, (_, k) => `c${table.nextIid + k}`));
  const named = events.some((e) => e.type === 'shuffle' || (e.type === 'move' && e.iids.some((x) => !table.cards[x] && !expected.has(x))));
  return named ? table : { ...table, hiddenIds: undefined };
}

/** Put the real ids into one value: a list grows with the tokens each id stands for, a single id becomes the first of them. */
export function withMinted<T>(value: T, map: Map<string, string[]>): T {
  if (typeof value === 'string') return ((map.get(value)?.[0] ?? value) as unknown) as T;
  if (Array.isArray(value)) return value.flatMap((x) => (typeof x === 'string' && map.has(x) ? map.get(x)! : [withMinted(x, map)])) as unknown as T;
  if (value && typeof value === 'object') {
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withMinted(v, map)])) as Record<string | symbol, unknown>;
    // The marks of the resolution are symbols (rules/stack/parts.ts): Object.entries leaves them out.
    for (const k of Object.getOwnPropertySymbols(value)) out[k] = (value as Record<symbol, unknown>)[k];
    return out as T;
  }
  return value;
}

/** One event about a created token (a counter on it, haste for it) becomes one for each token there is; one about none of them stays as it is. */
export function eventsForMinted<E extends { type: string }>(e: E, map: Map<string, string[]>): E[] {
  if (e.type === 'memory' || e.type === 'token_create') return [e];
  const about = e as unknown as { iid?: unknown; effect?: { iid?: unknown } };
  const own = typeof about.iid === 'string' ? map.get(about.iid) : undefined;
  if (own) return own.map((iid) => ({ ...withMinted(e, map), iid }));
  const inEffect = typeof about.effect?.iid === 'string' ? map.get(about.effect.iid) : undefined;
  if (inEffect) return inEffect.map((iid) => { const x = withMinted(e, map) as unknown as { effect: object }; return { ...x, effect: { ...x.effect, iid } } as unknown as E; });
  return [withMinted(e, map)];
}
