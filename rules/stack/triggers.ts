/**
 * Trigger detection: turn what just happened on the table into the triggered
 * abilities it sets off (603.2), using the cards' behaviour records.
 *
 * - "Leaves the battlefield" triggers (dies) look back in time (603.10a): the
 *   listeners are the permanents on the battlefield BEFORE the event, so a
 *   Blood Artist dying in a Wrath sees itself and everything dying with it.
 * - Other triggers look at the table after the event (603.10).
 * - "Triggers an additional time" replacements (Panharmonicon, Teysa) are
 *   applied per trigger, from the same look-back/forward table.
 * - A filter field this file doesn't know yet makes the listener report
 *   `unsure` instead of guessing.
 */
import type { SeatId, Step, TableState } from '@/game/types';
import type { Ability, CardBehaviour, ObjectSpec, TriggerEvent } from '../behaviour/types';
import { stackItemFrom, targetSlots, type TargetSlot } from './resolve';
import type { NewItem, Target, TriggerContext } from './stack';

export type GameEvent =
  | { kind: 'enters'; iid: string; controller: SeatId; typeLine: string; isToken: boolean }
  | { kind: 'dies'; iid: string; controller: SeatId; typeLine: string; isToken: boolean }
  /** A step or phase began (the "at the beginning of …" triggers, 503.1, 504.2, 513.1, 507.1). */
  | { kind: 'step'; step: Step; activeSeat: SeatId }
  | { kind: 'cast'; seat: SeatId; name: string; typeLine: string; /** 1-based count of spells this seat cast this turn, including this one. */ castIndex: number; priorCasts: string[] };

export interface Triggered {
  sourceIid: string;
  controller: SeatId;
  behaviour: CardBehaviour;
  face: number;
  index: number;
  event: GameEvent;
  /** Copy number from "triggers an additional time" (0 = the original). */
  copy: number;
  /** What "that player", "that creature" refer to. */
  context: TriggerContext;
  /** Things about this trigger the engine doesn't check yet (an "if" condition, once each turn). */
  caveats: string[];
}

export interface Detection {
  triggered: Triggered[];
  /** Listeners whose filter uses something this detector can't check yet. */
  unsure: string[];
}

const KNOWN_FIELDS = new Set(['quantifier', 'types', 'anyTypes', 'notTypes', 'controller', 'is', 'noun', 'stat']);

function front(typeLine: string): string {
  return typeLine.split(' — ')[0].toLowerCase();
}
function hasType(typeLine: string, t: string): boolean {
  return new RegExp(`\\b${t.toLowerCase()}\\b`).test(front(typeLine)) ||
    new RegExp(`\\b${t.toLowerCase()}\\b`).test((typeLine.split(' — ')[1] ?? '').toLowerCase());
}

/** Does the object in `ev` fit `spec`, seen from the listener? null = can't tell. */
function fits(
  spec: ObjectSpec, obj: { iid?: string; controller: SeatId; typeLine: string; isToken?: boolean; power?: number },
  listener: { iid: string; controller: SeatId },
): boolean | null {
  for (const k of Object.keys(spec)) if (!KNOWN_FIELDS.has(k)) return null;
  switch (spec.quantifier) {
    case 'this': if (obj.iid !== listener.iid) return false; break;
    case 'another': if (obj.iid === listener.iid) return false; break;
    case 'this_or_another': case 'a': case 'each': case 'one_or_more': break;
    default: return null;
  }
  if (spec.types && !spec.types.every((t) => hasType(obj.typeLine, t))) return false;
  if (spec.anyTypes && !spec.anyTypes.some((t) => hasType(obj.typeLine, t))) return false;
  if (spec.notTypes && spec.notTypes.some((t) => hasType(obj.typeLine, t))) return false;
  if (spec.controller === 'you' && obj.controller !== listener.controller) return false;
  if (spec.controller === 'opponent' && obj.controller === listener.controller) return false;
  if (spec.is) {
    for (const i of spec.is) {
      if (i === 'token' && !obj.isToken) return false;
      else if (i === 'nontoken' && obj.isToken) return false;
      else if (i !== 'token' && i !== 'nontoken') return null;
    }
  }
  if (spec.stat) {
    if (spec.stat.stat !== 'power' || typeof spec.stat.value !== 'number' || obj.power === undefined) return null;
    const v = spec.stat.value, p = obj.power;
    const ok = { '<': p < v, '<=': p <= v, '==': p === v, '>=': p >= v, '>': p > v, '!=': p !== v }[spec.stat.op];
    if (!ok) return false;
  }
  return true;
}

/** Does trigger condition `te` match game event `ev` for this listener? */
function matches(te: TriggerEvent, ev: GameEvent, listener: { iid: string; controller: SeatId }, power: (iid: string) => number | undefined): boolean | null {
  if (te.on === 'any_of') {
    let unsure = false;
    for (const sub of te.events) {
      const m = matches(sub, ev, listener, power);
      if (m) return true;
      if (m === null) unsure = true;
    }
    return unsure ? null : false;
  }
  if (te.on === 'enters' && ev.kind === 'enters') {
    if (te.untapped || te.from) return null;
    return fits(te.what, { ...ev, power: power(ev.iid) }, listener);
  }
  if (te.on === 'dies' && ev.kind === 'dies') return fits(te.what, ev, listener);
  if (te.on === 'step' && ev.kind === 'step') {
    const STEP_OF: Record<string, Step> = {
      untap: 'untap', upkeep: 'upkeep', draw: 'draw', main1: 'main1', main2: 'main2',
      combat: 'beginning_of_combat', end_combat: 'end_of_combat', end: 'end',
    };
    if (STEP_OF[te.step] !== ev.step) return false;
    switch (te.whose) {
      case 'your': return ev.activeSeat === listener.controller;
      case 'each': return true;
      case 'opponent': return ev.activeSeat !== listener.controller;
      // "enchanted player's upkeep", "the next end step", delayed ones: not from a permanent's own record yet.
      default: return null;
    }
  }
  if (te.on === 'cast' && ev.kind === 'cast') {
    if (te.orCopy) return null;
    if (te.who === 'you' && ev.seat !== listener.controller) return false;
    if (te.who === 'opponent' && ev.seat === listener.controller) return false;
    const spellFits = (typeLine: string) => fits({ ...te.what, quantifier: 'a', noun: undefined } as ObjectSpec, { controller: ev.seat, typeLine }, listener);
    const now = spellFits(ev.typeLine);
    if (!now) return now;
    if (te.nth !== undefined) {
      // "your/their Nth <kind of> spell each turn": count matching spells this seat cast this turn.
      const before = ev.priorCasts.filter((t) => spellFits(t)).length;
      return before + 1 === te.nth;
    }
    return true;
  }
  return false;
}

export interface Permanent {
  iid: string;
  controller: SeatId;
  behaviour: CardBehaviour | null;
}

/** Permanents on the battlefield of `table`, with their behaviour records. */
export function permanentsOf(table: TableState, behaviourOf: (defId: string) => CardBehaviour | null): Permanent[] {
  return table.players.flatMap((p) => p.zones.battlefield).map((iid) => ({
    iid, controller: table.cards[iid].controller, behaviour: behaviourOf(table.cards[iid].defId),
  }));
}

/** Extra copies from "triggers an additional time" effects the listener's controller has. */
function additionalTimes(ev: GameEvent, listener: Permanent, all: Permanent[], power: (iid: string) => number | undefined): number {
  let extra = 0;
  for (const p of all) {
    if (p.controller !== listener.controller || !p.behaviour) continue;
    for (const f of p.behaviour.faces) for (const a of f.abilities) {
      if (a.kind !== 'replacement' || a.effect.kind !== 'multiply' || a.effect.what !== 'triggers') continue;
      const e = a.effect;
      if (e.cause && !matches(e.cause, ev, { iid: p.iid, controller: p.controller }, power)) continue;
      extra += e.plus ?? ((e.factor ?? 2) - 1);
    }
  }
  return extra;
}

export function detectTriggers(
  events: GameEvent[],
  lookBack: Permanent[],
  lookForward: Permanent[],
  power: (iid: string) => number | undefined = () => undefined,
): Detection {
  const out: Detection = { triggered: [], unsure: [] };
  for (const ev of events) {
    const listeners = ev.kind === 'dies' ? lookBack : lookForward;
    for (const l of listeners) {
      if (!l.behaviour) continue;
      l.behaviour.faces.forEach((f, face) => f.abilities.forEach((a: Ability, index) => {
        if (a.kind !== 'triggered') return;
        const m = matches(a.event, ev, l, power);
        if (m === null) { out.unsure.push(`${l.behaviour!.name}: can't check "${a.event.on}" filter ${JSON.stringify(a.event)}`); return; }
        if (!m) return;
        const times = 1 + additionalTimes(ev, l, listeners, power);
        const context: TriggerContext =
          ev.kind === 'cast' ? { player: ev.seat } : ev.kind === 'step' ? { player: ev.activeSeat } : { player: ev.controller, iid: ev.iid };
        const caveats = [
          a.condition !== undefined && `only if: ${typeof a.condition === 'string' ? a.condition : JSON.stringify(a.condition)} (check it now and again on resolution, 603.4)`,
          a.oncePerTurn && 'triggers only once each turn',
          a.firstTimeEachTurn && 'only the first time each turn',
          a.optional && 'optional ("may")',
        ].filter((x): x is string => typeof x === 'string');
        for (let copy = 0; copy < times; copy++) {
          out.triggered.push({ sourceIid: l.iid, controller: l.controller, behaviour: l.behaviour!, face, index, event: ev, copy, context, caveats });
        }
      }));
    }
  }
  return out;
}

/**
 * Stack items for detected triggers, ready for a `trigger` stack event.
 * `choose` picks targets per slot (the controller's choice in the real game);
 * a slot left empty is shown on the item so the table can fill it with a fix.
 */
export function triggerItems(
  triggered: Triggered[],
  choose: (t: Triggered, slot: TargetSlot) => Target[] = () => [],
): NewItem[] {
  return triggered.map((t) => {
    const ability = t.behaviour.faces[t.face].abilities[t.index];
    const effects = ability.kind === 'triggered' ? ability.effects : [];
    const targets: Record<string, Target[]> = {};
    for (const slot of targetSlots(effects)) targets[slot.slot] = choose(t, slot);
    return stackItemFrom({ behaviour: t.behaviour, face: t.face, index: t.index, sourceIid: t.sourceIid, controller: t.controller, targets, context: t.context });
  });
}
