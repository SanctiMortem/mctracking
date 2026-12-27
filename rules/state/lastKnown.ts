/**
 * Last known information (608.2h, 113.7a): what an object was when it was last on the battlefield.
 *
 * A permanent that leaves is a new object wherever it goes, also when it comes back with the same card id (400.7).
 * An ability that still speaks of the old one reads it here, never on the card with its id. One snapshot serves them
 * all: it is taken as the object leaves (`asItLeft`, on the event of its leaving), kept by the abilities that speak of
 * it (`lki`, `lkis`, `srcLki` of their context: rules/stack/markLeft.ts) and read through `whatLeft` and `sourceWas`.
 */
import type { CastInfo, TableState } from '@/game/types';
import type { CopyExceptions } from '../behaviour/types';
import { attachmentLines, lastSize, type ObjInfo } from '../engine/objects';
import type { TriggerContext } from '../stack/stack';
import type { GameEvent } from '../stack/triggers';
import type { RulesOverlay } from './overlay';

/** What the battlefield alone knew of a permanent, as it left: gone from the card itself once it has moved (400.7). */
export interface AsItLeft {
  /** Which time it was on the battlefield (`overlay.entered`), and the turn it had entered. Absent: there before the engine watched. */
  entered?: { seq: number; turn: number };
  /** Its choices and the designations kept with them ("choose a color", "suspected"). */
  chosen?: Record<string, string>;
  /** How it was cast (what was spent, its X, kicked: 601.2h, 107.3m); absent for one that wasn't cast. Never for a face-down permanent. */
  cast?: CastInfo;
  /** What it was attached to, and which time that was on the battlefield. */
  host?: { iid: string; seq?: number };
  /** Type lines of what was attached to it (603.10a: "whenever an equipped creature dies"). */
  wearing?: string[];
  /** The card or token it was, or was a copy of, with the face that was up, for a copy of it (707.2, 707.8). Never for a face-down permanent. */
  copy?: { defId: string; faceIndex?: number; exceptions?: CopyExceptions };
}

/** What an ability may still ask about an object that left. */
export type LastKnown = Partial<Omit<ObjInfo, 'iid'>>;

const KEPT = ['name', 'controller', 'owner', 'typeLine', 'isToken', 'commander', 'faceDown', 'manaValue', 'keywords', 'colors', 'allCreatureTypes', 'tapped', 'attacking', 'blocking', 'modified', 'manaCost', 'goaded', 'suspected', 'ringBearer', 'renowned', 'monstrous', 'createdWith', 'was'] as const;

/** The snapshot of an object, from how it was described as it left. (A flag that doesn't hold isn't written, but for tapped and combat, where "no" is an answer.) */
export function lastKnown(o: ObjInfo): LastKnown {
  const out: Record<string, unknown> = { ...lastSize(o) };
  for (const k of KEPT) {
    const v = o[k];
    if (v !== undefined && (v !== false || k === 'tapped' || k === 'attacking' || k === 'blocking' || k === 'modified')) out[k] = v;
  }
  if (o.counters && Object.keys(o.counters).length) out.counters = o.counters;
  return out as LastKnown;
}

/** `o`, the permanent `iid` of `table`, with what only the battlefield knows of it. Asked as it leaves, or as a cost takes it. */
export function asItLeft(table: TableState, overlay: RulesOverlay | undefined, iid: string, o: ObjInfo): ObjInfo {
  const c = table.cards[iid];
  if (!c) return o;
  const at = overlay?.entered?.[iid], exceptions = overlay?.copyExceptions?.[iid];
  const hostAt = c.attachedTo ? overlay?.entered?.[c.attachedTo]?.seq : undefined;
  const wearing = o.attachedLines ?? attachmentLines(table, iid);
  const was: AsItLeft = {
    ...(at ? { entered: { seq: at.seq, turn: at.turn } } : {}),
    ...(c.chosen && Object.keys(c.chosen).length ? { chosen: c.chosen } : {}),
    ...(!c.faceDown && overlay?.castOf?.[iid] ? { cast: overlay.castOf[iid] } : {}),
    ...(c.attachedTo ? { host: { iid: c.attachedTo, ...(hostAt !== undefined ? { seq: hostAt } : {}) } } : {}),
    ...(wearing.length ? { wearing } : {}),
    ...(!c.faceDown ? { copy: { defId: c.copyOf ?? c.defId, ...(c.faceIndex ? { faceIndex: c.faceIndex } : {}), ...(exceptions ? { exceptions } : {}) } } : {}),
  };
  return { ...o, was };
}

const onBattlefield = (table: TableState, iid: string) => table.players.some((p) => p.zones.battlefield.includes(iid));

/** The object an ability is about, as it last was, once it has left the battlefield; undefined while it is still there, or nothing is known. */
export function whatLeft(table: TableState, context: TriggerContext | undefined, iid: string | null | undefined): LastKnown | undefined {
  if (!context || !iid) return undefined;
  const was = context.lkis?.[iid] ?? (iid === context.iid && !context.costChosen ? context.lki : undefined);
  // (Known to have left: another object has its id if that is on the battlefield, 400.7.)
  return was && (context.returned === iid || context.left?.includes(iid) || !onBattlefield(table, iid)) ? was : undefined;
}

/** An ability's own source as it last was, once it has left the battlefield (113.7a); undefined while it is still there. */
export function sourceWas(table: TableState, context: TriggerContext | undefined, sourceIid: string | null | undefined): LastKnown | undefined {
  if (!context || !sourceIid) return undefined;
  // (An activated ability whose cost took its own source names no other object: that is what it knows.)
  const own = context.iid === undefined && !context.iids && !context.spell && !context.costChosen && !onBattlefield(table, sourceIid) ? context.lki : undefined;
  return context.srcLki ?? whatLeft(table, context, sourceIid) ?? own;
}

/** How the permanent with that id was cast: the old object's word once it left (400.7, 608.2h). Undefined: it wasn't cast; null: the engine can't tell. */
export function howCast(overlay: RulesOverlay | undefined, table: TableState, iid: string, was: LastKnown | undefined): CastInfo | undefined | null {
  if (was) return was.was && !was.faceDown ? was.was.cast : null;
  return overlay?.castOf?.[iid] ?? (onBattlefield(table, iid) ? undefined : null);
}

/** What was chosen for an ability's source, and the designations it had: the old object's once it left (607.2d, 608.2h). */
export function chosenOf(table: TableState, sourceIid: string | null | undefined, was: LastKnown | undefined): Record<string, string> | undefined {
  return was?.was ? was.was.chosen : sourceIid ? table.cards[sourceIid]?.chosen : undefined;
}

/** What an ability's source is attached to, or last was: null for nothing (left: that host only while it is the same object, 400.7). */
export function hostOf(table: TableState, overlay: RulesOverlay | undefined, sourceIid: string | null | undefined, was: LastKnown | undefined): string | null {
  if (!was?.was) return (sourceIid && table.cards[sourceIid]?.attachedTo) || null;
  const host = was.was.host;
  return host && onBattlefield(table, host.iid) && overlay?.entered?.[host.iid]?.seq === host.seq ? host.iid : null;
}

/**
 * The turn-memory key of something an object does so many times a turn. The one place that builds them: the card id
 * alone would take a permanent that left and came back for the one that left (400.7). `seq`: which time it was on the
 * battlefield, when the overlay no longer says (it left).
 * ("Do this only once each turn", `may`, too: the limit is that ability's, of that object. Lead's ruling D-12.)
 */
export function onceKey(kind: 'may' | 'playfrom' | 'res', overlay: Pick<RulesOverlay, 'entered'> | undefined, iid: string, ability?: string, seq?: number): string {
  return `${kind}:${iid}@${seq ?? overlay?.entered?.[iid]?.seq ?? 0}${ability !== undefined ? `:${ability}` : ''}`;
}
/** The name of an object that left, among all that had its card id. */
export const objectKey = (iid: string, was: LastKnown): string => `${iid}@${was.was?.entered?.seq ?? 0}`;
/** For an ability whose source may have left: which object it was, for `onceKey`. */
export const seqOf = (was: LastKnown | undefined): number | undefined => (was?.was ? was.was.entered?.seq ?? 0 : undefined);

/** Does this event name the card `iid`, in whatever part? */
const names = (e: GameEvent, iid: string): boolean => {
  const x = e as { obj?: ObjInfo; source?: ObjInfo; toObj?: ObjInfo; attacker?: ObjInfo; by?: unknown };
  return x.obj?.iid === iid || x.source?.iid === iid || x.toObj?.iid === iid || x.attacker?.iid === iid || (Array.isArray(x.by) && x.by.some((b) => b === iid || (b as ObjInfo | null)?.iid === iid));
};

/**
 * The turn's events without what another object with the same card id did (400.7): "if this attacked this turn" isn't
 * about the permanent that left and came back as this one, nor about the one that came back when this one left (`was`).
 * (How a spell was cast stays: the permanent it became may ask, 400.7d.)
 */
export function eventsOfObject(events: readonly GameEvent[], iid: string | null | undefined, was?: LastKnown): readonly GameEvent[] {
  if (!iid) return events;
  let at = events.length;
  if (was) at = events.reduce((k, e, n) => (e.kind === 'leaves' && e.obj.iid === iid && (!was.was || e.obj.was?.entered?.seq === was.was.entered?.seq) ? n : k), -1);
  let start = 0, end = events.length, came = false;
  events.forEach((e, k) => {
    if (e.kind !== 'enters' || e.obj.iid !== iid) return;
    came = true;
    if (k < at) start = k; else if (k < end) end = k;
  });
  if (!came && at >= 0) return events;
  return events.filter((e, k) => e.kind === 'cast' || !names(e, iid) || (at >= 0 && k >= start && k < end));
}

/** Objects that did something, each counted once: one that left and came back is another (400.7). */
export function differentObjects(events: readonly GameEvent[], hits: readonly GameEvent[]): number {
  const seen = new Set<string>(), times: Record<string, number> = {}, wanted = new Set(hits);
  for (const e of events) {
    const iid = 'obj' in e ? e.obj?.iid : undefined;
    if (!iid) continue;
    if (e.kind === 'enters') times[iid] = (times[iid] ?? 0) + 1;
    if (wanted.has(e)) seen.add(`${iid}@${times[iid] ?? 0}`);
  }
  return seen.size;
}
