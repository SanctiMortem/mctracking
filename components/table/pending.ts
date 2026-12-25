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
import type { Effect, ObjectSpec, TriggerEvent } from '@/rules/behaviour/types';
import type { Continuous, Delayed, RulesOverlay } from '@/rules/state/overlay';
import { effectWords } from '@/rules/stack/words';

import { effectsEs } from './askSpanish';
import type { TypeChip } from './cardIcons';
import { theirWords } from './layered';
import { linkedName } from './linked';
import { untilWords } from './stateWords';
import { spanish, tw } from './words';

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

/** An effect in words, as `viewer` reads it: in Spanish where it has words there ("Robar dos cartas", "Ana roba dos cartas"), else the engine's own. */
function sayEffect(state: TableState, e: Effect, by: SeatId, viewer: SeatId): string {
  const es = spanish() ? effectsEs({ effects: [e], ...(by === viewer ? {} : { actor: 'nobody', you: state.players[by]?.name ?? tw('status.aPlayer') }) }) : null;
  if (es) return cap(es);
  try { return cap(effectWords(e)) || tw('pending.something'); } catch { return tw('pending.something'); }
}

/** What it will do, as a past participle about the object: "Sacrificed", "Exiled", "Returned to its owner's hand"; every effect of it, in order. */
const whatWords = (state: TableState, effects: Effect[], by: SeatId, viewer: SeatId): string => effects.map((x) => oneWord(state, x, by, viewer)).join(' · ') || tw('pending.something');

function oneWord(state: TableState, effect: Effect, by: SeatId, viewer: SeatId): string {
  const e = effect as { kind: string } & Record<string, unknown>;
  // ("Destroy each creature" isn't about the object it remembers.)
  const about = (e.what as { quantifier?: string } | undefined)?.quantifier;
  if (about && ['each', 'another_each', 'a', 'another', 'target'].includes(about) && ['sacrifice', 'exile', 'destroy'].includes(e.kind)) return sayEffect(state, effect, by, viewer);
  switch (e.kind) {
    case 'sacrifice': return tw('pending.sacrificed');
    case 'exile': return tw('pending.exiled');
    case 'destroy': return tw('pending.destroyed');
    case 'bounce': return e.to === 'hand' ? tw('pending.toHand') : tw('pending.toLibrary');
    case 'move': return e.to === 'battlefield' ? tw('pending.returns') : e.to === 'hand' ? tw('pending.toHand') : sayEffect(state, effect, by, viewer);
    // Rebound (702.88a): "you may cast this card from exile without paying its mana cost".
    case 'cast_free': return tw('pending.castFree');
    default: return sayEffect(state, effect, by, viewer);
  }
}

/** When: "at the next end step", "at your next upkeep", "when X leaves the battlefield". */
function whenWords(state: TableState, d: Delayed, viewer: SeatId): string {
  if (d.atOnce) return tw('pending.whenLeaves', { name: d.sourceName });
  const said = eventWords(state, d, d.event, viewer);
  // 603.7c: one that triggers every time says until when ("whenever … · until end of turn").
  return d.repeats ? [said, untilWords(d.until ?? 'end_of_turn')].filter(Boolean).join(' · ') : said;
}

function eventWords(state: TableState, d: Delayed, ev: TriggerEvent, viewer: SeatId): string {
  const mine = d.controller === viewer;
  const name = state.players[d.controller]?.name ?? tw('status.aPlayer');
  const when = tw(d.repeats ? 'sc.whenever' : 'sc.when');
  const which = (s: ObjectSpec) => theirWords(state, s, d.controller, viewer);
  const isIt = (s: ObjectSpec | undefined) => !s || s.quantifier === 'that' || s.quantifier === 'this';
  switch (ev.on) {
    case 'leaves': return tw('pending.whenLeaves', { name: d.sourceName });
    case 'step': {
      const step = tw(`pendingStep.${ev.step ?? 'end'}`);
      if (ev.whose === 'your_next' || ev.whose === 'your') return mine ? tw('pending.atYourNext', { step }) : tw('sc.atTheirNext', { name, step });
      if (ev.whose === 'that_turn') return tw('sc.atThatTurn', { step });
      return tw(ev.whose === 'each' ? 'sc.atEach' : 'pending.atNext', { step });
    }
    // "At the beginning of your next main phase": the first or the second, whichever comes first.
    case 'any_of':
      if (ev.events.every((x) => x.on === 'step' && (x.step === 'main1' || x.step === 'main2'))) return mine ? tw('sc.atYourMain') : tw('sc.atTheirMain', { name });
      return [...new Set(ev.events.map((x) => eventWords(state, d, x, viewer)))].join(' / ');
    case 'dies': return isIt(ev.what) ? tw('pending.whenDies') : tw('sc.ev.dies', { when, what: which(ev.what) });
    case 'enters': return tw('sc.ev.enters', { when, what: which(ev.what) });
    case 'deals_combat_damage_to_player': return isIt(ev.what) ? tw('sc.ev.damageIt', { when }) : tw('sc.ev.damage', { when, what: which(ev.what) });
    case 'tapped_for_mana': return tw('sc.ev.tapped', { when, what: which(ev.what) });
    case 'mana_spent': return tw('sc.ev.spent', { when });
    default: return tw('sc.ev.other');
  }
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
    const what = whatWords(state, d.effects ?? [], d.controller, viewer);
    const when = whenWords(state, d, viewer);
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
