/**
 * Static abilities in effect right now: every permanent's static abilities
 * whose condition holds ("as long as an opponent has 10 or less life"), with
 * their source, controller and timestamp. Characteristics (layers), combat
 * restrictions and replacement effects all read from here.
 */
import type { SeatId } from '@/game/types';
import type { Ability, CardBehaviour, ObjectSpec, ReplacementEffect, StaticEffect } from '../behaviour/types';
import { charsFor } from './characteristics';
import type { RulesOverlay } from '../state/overlay';
import { evalCondition } from './conditions';
import { defIdOf, fitsObject, type ObjInfo } from './objects';
import type { BehaviourOf, EngineView } from './run';

export interface ActiveStatic {
  sourceIid: string;
  controller: SeatId;
  /** What the source is attached to (auras, equipment). */
  attachedTo: string | null;
  effect: StaticEffect;
  /** Timestamp (613.7): when the source entered the battlefield, else 0. */
  timestamp: number;
  /** False when the condition is in words or uses something the engine can't check. */
  certain: boolean;
  /** A rule a resolved spell or ability made (611.2), not an ability of `sourceIid`: it stays when that permanent loses its abilities. */
  fromEffect?: boolean;
  /** The card that made a `fromEffect` rule, by name (for notes). */
  sourceName?: string;
}

export interface ActiveReplacement {
  sourceIid: string;
  controller: SeatId;
  effect: ReplacementEffect;
  timestamp: number;
}

export function timestampOf(overlay: RulesOverlay, iid: string): number {
  return overlay.entered?.[iid]?.seq ?? 0;
}

/**
 * The timestamp of an effect a resolved spell or ability made (613.7b), on the same scale as a
 * permanent's (`overlay.entered` counts in hundreds, so permanents entering together keep their order).
 */
export const effectTimestamp = (seq: number): number => seq * 100;

/** Static abilities of permanents on the battlefield (and the command zone / graveyard when the record says so). */
export function activeStatics(view: EngineView, behaviourOf: BehaviourOf): ActiveStatic[] {
  const out: ActiveStatic[] = [];
  const { table, overlay } = view;
  for (const p of table.players) {
    if (p.lost) continue;
    for (const zone of ['battlefield', 'command', 'graveyard', 'hand', 'exile'] as const) {
      for (const iid of p.zones[zone]) {
        const c = table.cards[iid];
        if (!c) continue; // a card this phone can't see (another player's hand: a placeholder id)
        const b = behaviourOf(defIdOf(c));
        if (!b || c.faceDown) continue;
        for (const a of b.faces[c.faceIndex]?.abilities ?? []) {
          if (a.kind !== 'static' || (a.zone ?? 'battlefield') !== zone) continue;
          // 716.2a: a Class's ability works from its level up.
          if (a.level !== undefined && a.level > levelOf(c)) continue;
          let certain = true;
          if (a.condition !== undefined) {
            const ok = evalCondition(a.condition, { table, overlay, controller: zone === 'battlefield' ? c.controller : c.owner, sourceIid: iid, memory: overlay.memory });
            if (ok === false) continue;
            if (ok === null) certain = false;
          }
          out.push({ sourceIid: iid, controller: zone === 'battlefield' ? c.controller : c.owner, attachedTo: c.attachedTo, effect: a.effect, timestamp: timestampOf(overlay, iid), certain });
        }
      }
    }
  }
  // One-shot rules on a permanent ("can't block this turn"): as a static of that permanent, about itself.
  for (const e of overlay.effects ?? []) {
    if (e.kind !== 'rule' || !table.players.some((p) => p.zones.battlefield.includes(e.iid))) continue;
    const made = e.source ? table.cards[e.source] : undefined;
    out.push({ sourceIid: e.iid, controller: table.cards[e.iid]?.controller ?? 0, attachedTo: null, effect: { ...e.rule, what: { quantifier: 'this' } } as StaticEffect, timestamp: effectTimestamp(e.seq), certain: true, fromEffect: true, ...(made ? { sourceName: table.defs[made.defId]?.name } : {}) });
  }
  // 701.60c: a suspected permanent has "This creature can't block" (and menace: layer 6) while it is suspected.
  for (const iid of table.players.flatMap((p) => p.zones.battlefield)) {
    if (table.cards[iid]?.chosen?.suspected) out.push({ sourceIid: iid, controller: table.cards[iid].controller, attachedTo: null, effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'block' }, timestamp: timestampOf(overlay, iid), certain: true });
  }
  // Rules about a player for a while ("your life total can't change", "target player can't cast spells
  // this turn"): a static with no source permanent, from that player's point of view.
  for (const e of overlay.playerEffects ?? []) {
    if (!e.rule) continue;
    out.push({ sourceIid: '', controller: e.seat, attachedTo: null, effect: e.rule, timestamp: effectTimestamp(e.seq), certain: true, fromEffect: true, ...(e.source ? { sourceName: e.source } : {}) });
  }
  return out.sort((x, y) => x.timestamp - y.timestamp);
}

/** A Class's level (716): 1 until it levels up. */
export const levelOf = (c: { chosen?: Record<string, string> } | undefined): number => Number(c?.chosen?.level ?? 1) || 1;

/** Replacement effects of permanents on the battlefield. */
export function activeReplacements(view: EngineView, behaviourOf: BehaviourOf): ActiveReplacement[] {
  const out: ActiveReplacement[] = [];
  const { table, overlay } = view;
  for (const iid of table.players.filter((p) => !p.lost).flatMap((p) => p.zones.battlefield)) {
    const c = table.cards[iid];
    const b = behaviourOf(c.defId);
    if (!b || c.faceDown) continue;
    for (const a of b.faces[c.faceIndex]?.abilities ?? []) {
      if (a.kind === 'replacement' && !(a.level !== undefined && a.level > levelOf(c))) out.push({ sourceIid: iid, controller: c.controller, effect: a.effect, timestamp: timestampOf(overlay, iid) });
    }
  }
  return out;
}

/** Does a static's object filter cover `obj`? `this` means its source. */
export function covers(spec: ObjectSpec | undefined, obj: ObjInfo, s: { sourceIid: string; controller: SeatId; attachedTo?: string | null }): boolean | null {
  if (!spec) return true;
  // "equipped creature", "enchanted creature": the permanent the source is attached to.
  if (spec.quantifier === 'equipped' || spec.quantifier === 'enchanted') {
    if (!s.attachedTo || obj.iid !== s.attachedTo) return false;
    return fitsObject({ ...spec, quantifier: 'a' }, obj, { controller: s.controller, sourceIid: s.sourceIid });
  }
  const q = spec.quantifier === 'each' || spec.quantifier === 'a' || spec.quantifier === 'one_or_more' ? 'a' : spec.quantifier;
  return fitsObject({ ...spec, quantifier: q }, obj, { controller: s.controller, sourceIid: s.sourceIid });
}

/**
 * A permanent's behaviour with the activated and triggered abilities other permanents grant it
 * (613.1f, layer 6: Goldspan Dragon's "Treasures you control have '{T}, Sacrifice this: Add two
 * mana …'"), appended after its own so its own keep their numbers.
 */
export function withGrantedAbilities(view: EngineView, behaviourOf: BehaviourOf, iid: string, b: CardBehaviour | null): CardBehaviour | null {
  const c = view.table.cards[iid];
  if (!c || !view.table.players.some((p) => p.zones.battlefield.includes(iid))) return b;
  const chars = charsFor(view, behaviourOf)(iid);
  if (!chars) return b;
  const holds = (e: { whileCounter?: string }) => !e.whileCounter || (c.counters[e.whileCounter] ?? 0) > 0;
  // 613.7: it lost all abilities: only abilities an effect gave it at that moment or later are there
  // ("loses all abilities and has '{T}: Add {C}'").
  const lostAt = chars.noAbilities ? Math.max(-1, ...(view.overlay.effects ?? []).flatMap((e) => (e.iid === iid && holds(e) && ((e.kind === 'becomes' && e.loseAbilities) || (e.kind === 'grant' && e.removeAll)) ? [e.seq] : []))) : -1;
  if (chars.noAbilities && lostAt < 0) return b;
  const extra: Ability[] = [];
  if (!chars.noAbilities) for (const s of activeStatics(view, behaviourOf)) {
    if (s.effect.kind !== 'grant_all' || !s.effect.abilities?.length) continue;
    if (covers(s.effect.what, chars, s) === true) extra.push(...s.effect.abilities);
  }
  // … and the ones a resolved spell or ability gave it for a while.
  for (const e of view.overlay.effects ?? []) if (e.kind === 'grant' && e.iid === iid && e.abilities?.length && holds(e) && e.seq >= lostAt) extra.push(...e.abilities);
  if (!extra.length) return b;
  const base: CardBehaviour = b ?? ({ oracleId: c.defId, name: view.table.defs[c.defId]?.name ?? 'a permanent', faces: [{ name: view.table.defs[c.defId]?.name ?? '', abilities: [] }], source: 'reader', version: 1, schema: 1 } as unknown as CardBehaviour);
  return { ...base, faces: base.faces.map((f, k) => (k === c.faceIndex ? { ...f, abilities: [...f.abilities, ...extra] } : f)) } as CardBehaviour;
}
