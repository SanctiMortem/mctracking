/**
 * Delayed triggers (603.7) whose objects have left the battlefield: which ones still do something.
 *
 * An object that leaves is a new object if it comes back (400.7), so a delayed trigger no longer finds it
 * (603.7c). The trigger itself still happens: "exile this and up to one creature that saddled it" has the second
 * part left. "Sacrifice it at the beginning of the next end step" has nothing left: it isn't kept, so nobody has
 * to pass priority over an ability that does nothing.
 */
import type { Effect, TriggerEvent } from '../behaviour/types';
import { lastSize, type ObjInfo } from '../engine/objects';
import type { TurnMemory } from '../stack/triggers';

/** The source of an ability as it left the battlefield: when (a place in that turn's memory) and what it last was (608.2h). */
export interface SourceLeft {
  turn: number;
  /** Its leaving in `memory.events` of that turn: what it did before then is the old object's, what comes after isn't. */
  at: number;
  lki: { power?: number; toughness?: number; noPt?: true; counters?: Record<string, number>; keywords?: string[]; colors?: string[]; typeLine?: string };
}

/** What an ability may still ask about an object that left (608.2h). */
export const lastKnown = (o: ObjInfo): SourceLeft['lki'] => ({
  ...lastSize(o),
  ...(o.counters && Object.keys(o.counters).length ? { counters: o.counters } : {}),
  ...(o.keywords ? { keywords: o.keywords } : {}),
  ...(o.colors ? { colors: o.colors } : {}),
  ...(o.typeLine ? { typeLine: o.typeLine } : {}),
});

/** The last time this permanent left the battlefield, in this turn's memory; null when it didn't. */
export function lastLeft(memory: TurnMemory | undefined, iid: string): SourceLeft | null {
  for (let at = (memory?.events.length ?? 0) - 1; at >= 0; at--) {
    const e = memory!.events[at];
    if (e.kind === 'leaves' && e.obj.iid === iid) return { turn: memory!.turn, at, lki: lastKnown(e.obj) };
  }
  return null;
}

/** Which of the objects a delayed trigger speaks of are gone: its source ("this"), every object it is about ("that"). */
interface Gone { source: boolean; objects: boolean }

const isGone = (what: unknown, gone: Gone): boolean => {
  const q = what && typeof what === 'object' ? (what as { quantifier?: string; zone?: string }) : null;
  // ("This" in a graveyard or in exile isn't the permanent that left: the effect finds it there, or not, as it resolves.)
  return !!q && (q.quantifier === 'that' ? gone.objects : q.quantifier === 'this' ? gone.source && (q.zone ?? 'battlefield') === 'battlefield' : false);
};

/** Effects that do something to `what` and nothing else: with it gone, they do nothing. */
const ONLY_TO_WHAT = new Set(['sacrifice', 'exile', 'bounce', 'destroy', 'move', 'tap', 'untap', 'add_counters', 'remove_counters', 'pump', 'grant', 'return_from_graveyard']);

function doesNothing(e: Effect, gone: Gone): boolean {
  const all = (list: Effect[] | undefined) => (list ?? []).every((x) => doesNothing(x, gone));
  switch (e.kind) {
    case 'if': return all(e.then) && all(e.else);
    // "You may / unless you pay": no choice worth asking for when neither answer does anything.
    case 'may': return all(e.effects) && all(e.ifNot);
    case 'unless_pays': return all(e.effects);
    // "When you do" follows what the effects before it did (603.12): nothing.
    case 'reflexive': return true;
    default: return ONLY_TO_WHAT.has(e.kind) && 'what' in e && isGone(e.what, gone);
  }
}

/** It waits for something only a gone object could do ("whenever that creature deals combat damage this turn"). */
const cantHappen = (ev: TriggerEvent, gone: Gone): boolean =>
  ev.on === 'any_of' ? ev.events.every((x) => cantHappen(x, gone)) : 'what' in ev && (isGone(ev.what, gone) || (gone.objects && (ev.what as { quantifier?: string } | undefined)?.quantifier === 'one_of_those'));

/** With these objects gone, would the delayed trigger never happen, or do nothing when it does? */
export const isSpent = (d: { event: TriggerEvent; effects: Effect[] }, gone: Gone): boolean =>
  cantHappen(d.event, gone) || d.effects.every((e) => doesNothing(e, gone));
