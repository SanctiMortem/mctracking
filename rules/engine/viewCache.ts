/**
 * Work about one moment of the game (the layers, the static abilities in effect), done once and used again while
 * nothing it looked at has changed.
 *
 * The engine makes a new overlay for every small thing it notes (an event remembered, a delayed trigger, a card
 * linked), and asks for the characteristics of the whole board several times on the way through one resolution. The
 * table is the same object all along; of the overlay, the layers read a handful of fields. So the overlay is handed
 * over wrapped, the fields read are written down, and a later overlay for the same table gets the same answer when
 * those fields hold the same. A field nobody read can't have changed the answer. On a board of 120 permanents that
 * is more than half of the work of a step.
 */
import type { TableState } from '@/game/types';
import type { RulesOverlay } from '../state/overlay';
import type { BehaviourOf, EngineView } from './run';

type Reads = Set<string>;
/** Wrapped overlays, with the real one and what has been read through them. */
const wrapped = new WeakMap<RulesOverlay, { real: RulesOverlay; reads: Reads }>();
/** Everything was read (the overlay was copied or listed): only the same overlay will do. */
const ALL = '*';

function watch(real: RulesOverlay): { overlay: RulesOverlay; reads: Reads } {
  const reads: Reads = new Set();
  const overlay = new Proxy(real, {
    get(target, key) { if (typeof key === 'string') reads.add(key); return (target as unknown as Record<PropertyKey, unknown>)[key]; },
    has(target, key) { if (typeof key === 'string') reads.add(key); return key in target; },
    ownKeys(target) { reads.add(ALL); return Reflect.ownKeys(target); },
  });
  wrapped.set(overlay, { real, reads });
  return { overlay, reads };
}

/** The same facts: plain data compared by value, the same object never looked into. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, k) => same(x, b[k]));
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  // (The order of the keys counts too: what lists them may depend on it.)
  return ka.length === kb.length && ka.every((k, i) => kb[i] === k && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
/** The turn's memory grows with every event: the same object or not at all (comparing it would cost more than it saves). */
const sameField = (key: string, a: RulesOverlay, b: RulesOverlay): boolean => {
  const x = (a as unknown as Record<string, unknown>)[key], y = (b as unknown as Record<string, unknown>)[key];
  return key === 'memory' ? x === y : same(x, y);
};

interface Entry<T> { overlay: RulesOverlay; reads: Reads; value: T }
/** How many different answers are kept for one table. */
const KEPT = 4;
/**
 * For how many tables, the last ones used. The phone's undo holds hundreds of earlier tables: answers kept for as
 * long as their table is there would be tens of megabytes on a big board, for tables nobody looks at.
 */
const TABLES = 16;

/**
 * `work` for a view, kept as described above. `again`: done each time an answer already there is used (what `work`
 * does besides answering).
 */
export function oncePerMoment<T>(work: (view: EngineView, behaviourOf: BehaviourOf) => T, again?: (view: EngineView) => void): (view: EngineView, behaviourOf: BehaviourOf) => T {
  const kept = new Map<TableState, Map<BehaviourOf, { by: WeakMap<RulesOverlay, Entry<T>>; last: Entry<T>[] }>>();
  return (view, behaviourOf) => {
    // Called from other work of this kind: what is read here was read there too.
    const outer = wrapped.get(view.overlay);
    const real = outer?.real ?? view.overlay;
    let byB = kept.get(view.table);
    if (byB) kept.delete(view.table); // (put back as the last one used)
    else {
      byB = new Map();
      for (const oldest of kept.keys()) { if (kept.size < TABLES) break; kept.delete(oldest); }
    }
    kept.set(view.table, byB);
    let here = byB.get(behaviourOf);
    if (!here) { here = { by: new WeakMap(), last: [] }; byB.set(behaviourOf, here); }
    let entry = here.by.get(real);
    if (entry) again?.(view);
    else {
      entry = here.last.find((e) => !e.reads.has(ALL) && [...e.reads].every((k) => sameField(k, e.overlay, real)));
      if (entry) again?.(view);
      else {
        const { overlay, reads } = watch(real);
        entry = { overlay: real, reads, value: work({ table: view.table, overlay }, behaviourOf) };
        here.last = [entry, ...here.last].slice(0, KEPT);
      }
      here.by.set(real, entry);
    }
    if (outer) for (const k of entry.reads) outer.reads.add(k);
    return entry.value;
  };
}
