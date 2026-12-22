/**
 * What is waiting to happen (603.7, delayed triggered abilities), in plain words: blitz and Sneak Attack
 * style "sacrifice it at the next end step", dash and warp "return / exile it at the next end step",
 * unearth's exile, flickered cards that come back at the next end step, "until this leaves the
 * battlefield" returns. And unearth's "if it would leave the battlefield, exile it instead" (702.84a).
 *
 * Everything here is public (the rules snapshot goes to every phone): the source card, who controls
 * the trigger, what it will do and when. A face-down object is named as the viewer may name it.
 */
import type { SeatId, TableState } from '@/game';
import type { Effect, TriggerEvent } from '@/rules/behaviour/types';
import type { Continuous, Delayed, RulesOverlay } from '@/rules/state/overlay';
import { effectWords } from '@/rules/stack/words';

import type { TypeChip } from './cardIcons';
import { linkedName } from './linked';
import { tw } from './words';

export interface PendingItem {
  id: string;
  controller: SeatId;
  /** The card whose effect made it, when it is still at the table (a tap opens it). */
  sourceIid: string | null;
  sourceName: string;
  /** The objects it is about that are still that object (400.7). */
  objects: string[];
  /** "Sacrificed", "Exiled", "Returns to the battlefield". */
  what: string;
  /** "at the next end step", "when Flickerwisp leaves the battlefield". */
  when: string;
  /** The mechanic, when known: "blitz", "dash", "unearth", "warp". */
  why?: string;
  /** "Sacrificed at the next end step — blitz". */
  line: string;
  /** The objects' names, as this viewer may name them. */
  names: string[];
}

const overlayOf = (state: TableState): Partial<RulesOverlay> => ((state.rules as { overlay?: Partial<RulesOverlay> } | undefined)?.overlay ?? {});
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const onField = (state: TableState, iid: string) => state.players.some((p) => p.zones.battlefield.includes(iid));
const MECHANICS = new Set(['warp', 'dash', 'unearth', 'blitz', 'encore', 'evoke', 'sneak', 'rebound']);

/** What it will do, as a past participle about the object: "Sacrificed", "Exiled", "Returned to its owner's hand". */
function whatWords(effects: Effect[]): string {
  const e = effects[0] as ({ kind: string } & Record<string, unknown>) | undefined;
  if (!e) return tw('pending.something');
  switch (e.kind) {
    case 'sacrifice': return tw('pending.sacrificed');
    case 'exile': return tw('pending.exiled');
    case 'destroy': return tw('pending.destroyed');
    case 'bounce': return e.to === 'hand' ? tw('pending.toHand') : tw('pending.toLibrary');
    case 'move': return e.to === 'battlefield' ? tw('pending.returns') : e.to === 'hand' ? tw('pending.toHand') : cap(effectWords(e as never));
    // Rebound (702.88a): "you may cast this card from exile without paying its mana cost".
    case 'cast_free': return tw('pending.castFree');
    default: {
      try { return cap(effectWords(e as never)); } catch { return tw('pending.something'); }
    }
  }
}

/** When: "at the next end step", "at your next upkeep", "when X leaves the battlefield". */
function whenWords(d: Delayed): string {
  const ev = d.event as TriggerEvent & { step?: string; whose?: string };
  if (d.atOnce || ev.on === 'leaves') return tw('pending.whenLeaves', { name: d.sourceName });
  if (ev.on === 'step') {
    const step = tw(`pendingStep.${ev.step ?? 'end'}`);
    if (ev.whose === 'your_next' || ev.whose === 'your') return tw('pending.atYourNext', { step });
    return tw('pending.atNext', { step });
  }
  if (ev.on === 'dies') return tw('pending.whenDies');
  return tw('pending.whenOther', { what: String(ev.on).replace(/_/g, ' ') });
}

/** Every delayed trigger waiting at the table, oldest first. */
export function pendingAll(state: TableState, viewer: SeatId = 0): PendingItem[] {
  const o = overlayOf(state);
  return ((o.delayed ?? []) as Delayed[]).map((d) => {
    // 400.7: a tracked object that left the battlefield is a new object; the trigger no longer means it.
    const objects = (d.objects ?? []).filter((x) => state.cards[x] && (!d.tracked?.includes(x) || onField(state, x)));
    const suffix = /:([a-z]+)$/.exec(d.id)?.[1];
    const alt = objects.map((x) => o.castOf?.[x]?.alt).find((a): a is NonNullable<typeof a> => !!a && MECHANICS.has(a));
    const why = suffix && MECHANICS.has(suffix) ? suffix : alt;
    const what = whatWords(d.effects ?? []);
    const when = whenWords(d);
    const line = `${what} ${when}${why ? ` — ${why}` : ''}`;
    return { id: d.id, controller: d.controller, sourceIid: d.source && state.cards[d.source] ? d.source : null, sourceName: d.sourceName, objects, what, when, ...(why ? { why } : {}), line, names: objects.map((x) => linkedName(state, x, viewer)) };
  });
}

/** Chips for a card that something is waiting to happen to (on the battlefield, or exiled and coming back). */
export function pendingFor(state: TableState, iid: string, viewer: SeatId = 0): TypeChip[] {
  const out: TypeChip[] = [];
  for (const p of pendingAll(state, viewer)) {
    if (!p.objects.includes(iid)) continue;
    out.push({ name: `⏳ ${p.what}`, source: [p.when + (p.why ? ` — ${p.why}` : ''), tw('status.from', { name: p.sourceName })].join(' · ') });
  }
  // 702.84a (unearth): "if it would leave the battlefield, exile it instead of putting it anywhere else".
  for (const e of (overlayOf(state).effects ?? []) as Continuous[]) {
    if (e.iid === iid && e.kind === 'exile_if_leaves') out.push({ name: tw('pending.exileIfLeaves'), source: tw('pending.exileIfLeavesHint') });
  }
  return out;
}
