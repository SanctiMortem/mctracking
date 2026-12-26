/**
 * Last known information (608.2h, 113.7a): what an object was when it was last on the battlefield.
 *
 * A permanent that leaves is a new object wherever it goes, also when it comes back with the same card id (400.7).
 * An ability that still speaks of the old one reads it here, never on the card with its id. One snapshot serves them
 * all: it is taken as the object leaves (`asItLeft`, on the event of its leaving), kept by the abilities that speak of
 * it (`lki`, `lkis`, `srcLki` of their context: rules/stack/markLeft.ts) and read through `whatLeft` and `sourceWas`.
 */
import type { TableState } from '@/game/types';
import type { CopyExceptions } from '../behaviour/types';
import { attachmentLines, lastSize, type ObjInfo } from '../engine/objects';
import type { TriggerContext } from '../stack/stack';
import type { RulesOverlay } from './overlay';

/** What the battlefield alone knew of a permanent, as it left: gone from the card itself once it has moved (400.7). */
export interface AsItLeft {
  /** Which time it was on the battlefield (`overlay.entered`), and the turn it had entered. Absent: there before the engine watched. */
  entered?: { seq: number; turn: number };
  /** Its choices and the designations kept with them ("choose a color", "suspected"). */
  chosen?: Record<string, string>;
  /** What it was attached to, and which time that was on the battlefield. */
  host?: { iid: string; seq?: number };
  /** Type lines of what was attached to it (603.10a: "whenever an equipped creature dies"). */
  wearing?: string[];
  /** What it copied, or the token or the face it was, for a copy of it (707.2). Never for a face-down permanent. */
  copy?: { defId: string; faceIndex?: number; exceptions?: CopyExceptions };
}

/** What an ability may still ask about an object that left. */
export type LastKnown = Partial<Omit<ObjInfo, 'iid'>>;

const KEPT = ['name', 'controller', 'owner', 'typeLine', 'isToken', 'commander', 'faceDown', 'manaValue', 'keywords', 'colors', 'allCreatureTypes', 'attacking', 'blocking', 'goaded', 'suspected', 'ringBearer', 'renowned', 'monstrous', 'createdWith', 'was'] as const;

/** The snapshot of an object, from how it was described as it left. (A flag that doesn't hold isn't written, but for combat, where "no" is an answer.) */
export function lastKnown(o: ObjInfo): LastKnown {
  const out: Record<string, unknown> = { ...lastSize(o) };
  for (const k of KEPT) {
    const v = o[k];
    if (v !== undefined && (v !== false || k === 'attacking' || k === 'blocking')) out[k] = v;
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
  const wearing = attachmentLines(table, iid);
  const was: AsItLeft = {
    ...(at ? { entered: { seq: at.seq, turn: at.turn } } : {}),
    ...(c.chosen && Object.keys(c.chosen).length ? { chosen: c.chosen } : {}),
    ...(c.attachedTo ? { host: { iid: c.attachedTo, ...(hostAt !== undefined ? { seq: hostAt } : {}) } } : {}),
    ...(wearing.length ? { wearing } : {}),
    ...(!c.faceDown && (c.copyOf || c.isToken || c.faceIndex || exceptions) ? { copy: { defId: c.copyOf ?? c.defId, ...(c.faceIndex ? { faceIndex: c.faceIndex } : {}), ...(exceptions ? { exceptions } : {}) } } : {}),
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
export function sourceWas(table: TableState, context: TriggerContext | undefined, sourceIid: string | null | undefined, /** An activated ability whose cost took its own source names no other object. */ activated = false): LastKnown | undefined {
  if (!context || !sourceIid) return undefined;
  return context.srcLki ?? whatLeft(table, context, sourceIid) ?? (activated && context.iid === undefined && !context.costChosen && !onBattlefield(table, sourceIid) ? context.lki : undefined);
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
 */
export function onceKey(kind: 'may' | 'playfrom' | 'res', overlay: Pick<RulesOverlay, 'entered'> | undefined, iid: string, ability?: string, seq?: number): string {
  return `${kind}:${iid}@${seq ?? overlay?.entered?.[iid]?.seq ?? 0}${ability !== undefined ? `:${ability}` : ''}`;
}
/** For an ability whose source may have left: which object it was, for `onceKey`. */
export const seqOf = (was: LastKnown | undefined): number | undefined => (was?.was ? was.was.entered?.seq ?? 0 : undefined);
