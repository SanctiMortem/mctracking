/**
 * Static abilities in effect right now: every permanent's static abilities
 * whose condition holds ("as long as an opponent has 10 or less life"), with
 * their source, controller and timestamp. Characteristics (layers), combat
 * restrictions and replacement effects all read from here.
 */
import type { SeatId } from '@/game/types';
import type { Ability, CardBehaviour, ObjectSpec, ReplacementEffect, StaticEffect } from '../behaviour/types';
import { charsFor, printedKeywords, type CharsOf } from './characteristics';
import type { RulesOverlay } from '../state/overlay';
import { evalCondition } from './conditions';
import { publicName } from '@/game/faceDown';
import { defIdOf, fitsObject, objInfo, offTheBattlefield, rememberedTable, rememberTable, type ObjInfo, type Perspective } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { oncePerMoment } from './viewCache';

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
  /** Such a rule that holds for this combat alone ("it attacks this combat if able"). */
  thisCombat?: boolean;
  /** The card that made a `fromEffect` rule, by name (for notes). */
  sourceName?: string;
  /**
   * A static ability another permanent gives this one ("enchanted creature has '…'", 613.1f): the giver, and the
   * giver's timestamp. It goes when the giver loses its abilities; the receiver losing its abilities takes it only
   * if it was given before that (613.7).
   */
  grantedBy?: { iid: string; at: number };
  /** Given by the copy effect that made its source a copy (707.9a). */
  copyException?: true;
}

export interface ActiveReplacement {
  sourceIid: string;
  controller: SeatId;
  effect: ReplacementEffect;
  timestamp: number;
}

export function timestampOf(overlay: RulesOverlay, iid: string): number {
  // 613.7e–g: the newer of when it entered and when it last became attached / changed face.
  return Math.max(overlay.entered?.[iid]?.seq ?? 0, overlay.stamps?.[iid]?.seq ?? 0);
}

/**
 * The timestamp of an effect a resolved spell or ability made (613.7b), on the same scale as a
 * permanent's (`overlay.entered` counts in hundreds, so permanents entering together keep their order).
 */
export const effectTimestamp = (seq: number): number => seq * 100;

/** Static abilities of permanents on the battlefield (and the command zone / graveyard when the record says so). */
/**
 * A static whose "as long as …" condition the engine can't judge is left out (never applied on a guess);
 * `includeUncertain` lists those too, marked `certain: false`, for telling the players about them.
 */
export function activeStatics(view: EngineView, behaviourOf: BehaviourOf, includeUncertain = false): ActiveStatic[] {
  if (includeUncertain) return listStatics(view, behaviourOf, true);
  // Asked for several times about the same moment (the layers, the trigger detector, costs, combat): worked out once.
  return [...certainStatics(view, behaviourOf)];
}
const certainStatics = oncePerMoment((view, behaviourOf) => {
  // The answer is kept: its conditions ("of the chosen type", "enchanted") read this table, not the one picked up last.
  const last = rememberedTable();
  rememberTable(view.table);
  try { return listStatics(view, behaviourOf, false); } finally { if (last) rememberTable(last); }
});

function listStatics(view: EngineView, behaviourOf: BehaviourOf, includeUncertain: boolean): ActiveStatic[] {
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
          // 716.2a: a Class's ability works from its level up. A Siege's: only for the side chosen as it entered.
          if (a.level !== undefined && a.level > levelOf(c)) continue;
          if (!choiceAllows(a, c)) continue;
          // 709.5: a Room's locked door has no rules text.
          if (a.door !== undefined && zone === 'battlefield' && c.chosen?.[`door${a.door}`] !== '1') continue;
          let certain = true;
          if (a.condition !== undefined) {
            const ok = evalCondition(a.condition, { table, overlay, controller: zone === 'battlefield' ? c.controller : c.owner, sourceIid: iid, get memory() { return overlay.memory; } });
            if (ok === false) continue;
            if (ok === null) { if (!includeUncertain) continue; certain = false; }
          }
          out.push({ sourceIid: iid, controller: zone === 'battlefield' ? c.controller : c.owner, attachedTo: c.attachedTo, effect: a.effect, timestamp: timestampOf(overlay, iid), certain });
        }
      }
    }
  }
  // 707.9a: a static ability a copy effect gave it ("except it has '…'"): part of what it copied, so its own (layer 1).
  for (const [iid, ex] of Object.entries(overlay.copyExceptions ?? {})) {
    const c = table.cards[iid];
    if (!c || c.faceDown || !ex.abilities?.length || !table.players.some((p) => !p.lost && p.zones.battlefield.includes(iid))) continue;
    for (const a of ex.abilities) {
      if (a.kind !== 'static' || (a.zone ?? 'battlefield') !== 'battlefield') continue;
      const ok = a.condition === undefined ? true : evalCondition(a.condition, { table, overlay, controller: c.controller, sourceIid: iid, get memory() { return overlay.memory; } });
      if (ok === false || (ok === null && !includeUncertain)) continue;
      out.push({ sourceIid: iid, controller: c.controller, attachedTo: c.attachedTo, effect: a.effect, timestamp: timestampOf(overlay, iid), certain: ok === true, copyException: true });
    }
  }
  // 613.1f, 613.7a: a static ability another permanent gives ("enchanted creature has '…'") works as the
  // receiver's own, with the later of the two timestamps. (Who receives it is judged on printed values.)
  // "Creatures you control with flying have '…'": the keywords printed on it, on its counters, given to it by an
  // effect or by another permanent (not worked out with charsFor, which reads this list).
  const own = [...out];
  const keywordsSoFar = (iid: string): string[] => {
    const c = table.cards[iid];
    if (!c || c.faceDown) return [];
    const ks = new Set(printedKeywords(table, behaviourOf, iid).map((k) => k.toLowerCase()));
    for (const [k, n] of Object.entries(c.counters)) if (n > 0) ks.add(k.toLowerCase());
    const plain = objInfo(table, iid);
    for (const s of own) if (s.effect.kind === 'grant_all' && s.certain && s.effect.what.noun !== 'spell' && !offTheBattlefield(s.effect.what) && plain && covers(s.effect.what, plain, s) === true) {
      if (s.effect.removeAll) ks.clear();
      for (const k of s.effect.remove ?? []) ks.delete(k.toLowerCase());
      for (const k of s.effect.keywords) ks.add(k.toLowerCase());
    }
    for (const e of overlay.effects ?? []) if (e.kind === 'grant' && e.iid === iid) {
      if (e.removeAll) ks.clear();
      for (const k of e.remove ?? []) ks.delete(k.toLowerCase());
      for (const k of e.keywords) ks.add(k.toLowerCase());
    }
    return [...ks];
  };
  for (const g of own) {
    if (g.effect.kind !== 'grant_all' || !g.certain || !g.effect.abilities?.some((a) => a.kind === 'static')) continue;
    for (const iid of table.players.flatMap((p) => p.zones.battlefield)) {
      const c = table.cards[iid];
      const o = c && objInfo(table, iid, g.effect.what.hasKeyword ? { keywords: keywordsSoFar(iid) } : {});
      if (!o || covers(g.effect.what, o, g) !== true) continue;
      for (const a of g.effect.abilities) if (a.kind === 'static' && a.condition === undefined && (a.zone ?? 'battlefield') === 'battlefield') out.push({ sourceIid: iid, controller: c.controller, attachedTo: c.attachedTo, effect: a.effect, timestamp: Math.max(g.timestamp, timestampOf(overlay, iid)), certain: true, grantedBy: { iid: g.sourceIid, at: g.timestamp } });
    }
  }
  // One-shot rules on a permanent ("can't block this turn"): as a static of that permanent, about itself.
  for (const e of overlay.effects ?? []) {
    if (e.kind !== 'rule' || !table.players.some((p) => p.zones.battlefield.includes(e.iid))) continue;
    // 611.2b: "for as long as you control [its source]": over once that player doesn't.
    if (e.until === 'while_you_control_source' && e.source && e.by !== undefined && table.cards[e.source] && table.cards[e.source].controller !== e.by) continue;
    const made = e.source ? table.cards[e.source] : undefined;
    // "… attacks you / a player other than you if able" (508.1d): "you" is the effect's controller, not the creature's.
    const ruleBy = e.rule.kind === 'must' && (e.rule as { whom?: string }).whom && e.by !== undefined ? e.by : undefined;
    out.push({ sourceIid: e.iid, controller: ruleBy ?? table.cards[e.iid]?.controller ?? 0, attachedTo: null, effect: { ...e.rule, what: { quantifier: 'this' } } as StaticEffect, timestamp: effectTimestamp(e.seq), certain: true, ...(e.until === 'this_combat' ? { thisCombat: true } : {}), fromEffect: true, ...(made ? { sourceName: publicName(table, made.iid) } : {}) });
  }
  // Static abilities a permanent was given along with a new shape ("becomes an Equipment … with 'Equipped
  // creature gets +3/+3'"): its own from then on, though it lost the others (so: kept like an effect's rule).
  for (const e of overlay.effects ?? []) {
    if (e.kind !== 'becomes' || !e.abilities?.length || !table.players.some((p) => p.zones.battlefield.includes(e.iid))) continue;
    const c = table.cards[e.iid];
    for (const a of e.abilities) if (a.kind === 'static' && c) out.push({ sourceIid: e.iid, controller: c.controller, attachedTo: c.attachedTo, effect: a.effect, timestamp: effectTimestamp(e.seq), certain: true, fromEffect: true, sourceName: table.defs[defIdOf(c)]?.name });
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

/**
 * An ability tied to one of the options chosen as its permanent entered ("• Mardu — …", `chosen`)
 * works only while that was the choice (the permanent remembers it as `chosen.option`).
 */
export const choiceAllows = (a: { chosen?: string }, c: { chosen?: Record<string, string> } | undefined): boolean => a.chosen === undefined || c?.chosen?.option === a.chosen;

/** A Class's level (716): 1 until it levels up. */
export const levelOf = (c: { chosen?: Record<string, string> } | undefined): number => Number(c?.chosen?.level ?? 1) || 1;

/**
 * 613.1f, 305.7: is this static ability still there, after layer 6? A permanent that lost all its abilities has
 * none of its own; what other effects gave it stays (a rule a resolved spell made, an ability given after the
 * loss). `lost(iid)`: when that permanent lost its abilities (undefined: it didn't).
 */
export function staticStands(s: ActiveStatic, lost: (iid: string) => number | undefined): boolean {
  if (s.fromEffect || !s.sourceIid) return true;
  if (s.grantedBy) {
    if (lost(s.grantedBy.iid) !== undefined) return false;
    const at = lost(s.sourceIid);
    return at === undefined || s.grantedBy.at >= at;
  }
  return lost(s.sourceIid) === undefined;
}

const lostAt = (chars: CharsOf) => (iid: string): number | undefined => {
  const c = chars(iid);
  return c?.noAbilities ? c.lostAbilitiesAt ?? -Infinity : undefined;
};

/**
 * The static abilities that count right now: `activeStatics` without the ones whose permanent lost all its
 * abilities (613.1f; layers.md layers-07). Every reader outside the layer code itself (rules/engine/characteristics.ts,
 * which works out who lost what) uses this, never `activeStatics`.
 */
export function liveStatics(view: EngineView, behaviourOf: BehaviourOf, includeUncertain = false): ActiveStatic[] {
  // Asked many times per table state (every counter, every draw, every menu row): worked out once per moment.
  return includeUncertain ? liveWithDoubts(view, behaviourOf) : liveCertain(view, behaviourOf);
}
const standing = (includeUncertain: boolean) => oncePerMoment((view, behaviourOf) => {
  rememberTable(view.table); // (their conditions, "of the chosen type", read this table)
  const all = activeStatics(view, behaviourOf, includeUncertain);
  // Nothing here takes abilities away: they all stand, and the layers needn't be worked out to say so. (Asked for
  // every pair of creatures while an attack is planned, each time on a table of its own.)
  if (!takesAbilities(view, behaviourOf)) return all;
  const lost = lostAt(charsFor(view, behaviourOf));
  return all.filter((s) => staticStands(s, lost));
}, (view) => rememberTable(view.table)); // (as working out the cards does)
/** Could a permanent have lost its abilities (613.1f, 305.7)? The only things that make `noAbilities` in the layers. */
function takesAbilities(view: EngineView, behaviourOf: BehaviourOf): boolean {
  return certainStatics(view, behaviourOf).some((s) => (s.effect.kind === 'grant_all' && !!s.effect.removeAll) || (s.effect.kind === 'animate' && !!(s.effect.loseAbilities || s.effect.setSubtypes || s.effect.setTypes)))
    || (view.overlay.effects ?? []).some((e) => (e.kind === 'grant' && !!e.removeAll) || (e.kind === 'becomes' && !!(e.loseAbilities || e.setSubtypes || e.setTypes)));
}
const liveCertain = standing(false);
const liveWithDoubts = standing(true);

/**
 * Is there a static ability of this kind anywhere? "No" without working out the cards: for what is asked after every
 * step and hardly ever there (`liveStatics` can only leave some of these out).
 */
export function anyStatic(view: EngineView, behaviourOf: BehaviourOf, kind: StaticEffect['kind']): boolean {
  if (certainStatics(view, behaviourOf).some((s) => s.effect.kind === kind)) return true;
  rememberTable(view.table); // (as working out the cards does)
  return false;
}

/** Replacement effects that count right now: none from a permanent that lost all its abilities (613.1f). */
export function liveReplacements(view: EngineView, behaviourOf: BehaviourOf): ActiveReplacement[] {
  const chars = charsFor(view, behaviourOf);
  return activeReplacements(view, behaviourOf).filter((r) => !r.sourceIid || !chars(r.sourceIid)?.noAbilities);
}

/** Replacement effects of permanents on the battlefield. */
export function activeReplacements(view: EngineView, behaviourOf: BehaviourOf): ActiveReplacement[] {
  const out: ActiveReplacement[] = [];
  const { table, overlay } = view;
  for (const iid of table.players.filter((p) => !p.lost).flatMap((p) => p.zones.battlefield)) {
    const c = table.cards[iid];
    const b = behaviourOf(c.copyOf ?? c.defId);
    if (!b || c.faceDown) continue;
    for (const a of b.faces[c.faceIndex]?.abilities ?? []) {
      if (a.kind === 'replacement' && !(a.level !== undefined && a.level > levelOf(c)) && choiceAllows(a, c) && !(a.door !== undefined && c.chosen?.[`door${a.door}`] !== '1')) out.push({ sourceIid: iid, controller: c.controller, effect: a.effect, timestamp: timestampOf(overlay, iid) });
    }
  }
  // 614.1c: "lands you control enter tapped this turn": a replacement effect a resolved spell or ability made, with no source permanent.
  for (const e of overlay.playerEffects ?? []) if (e.entersTapped) out.push({ sourceIid: '', controller: e.seat, effect: { kind: 'enters_tapped', what: e.entersTapped }, timestamp: effectTimestamp(e.seq) });
  // 614.1a: "if a card would be put into your graveyard from anywhere this turn, exile it instead" (Forgotten Cellar).
  for (const e of overlay.playerEffects ?? []) if (e.exiledInstead) out.push({ sourceIid: '', controller: e.seat, effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: e.exiledInstead, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] }, timestamp: effectTimestamp(e.seq) });
  return out;
}

/** Does a static's object filter cover `obj`? `this` means its source. */
export function covers(spec: ObjectSpec | undefined, obj: ObjInfo, s: { sourceIid: string; controller: SeatId; attachedTo?: string | null }, amount?: Perspective['amount']): boolean | null {
  if (!spec) return true;
  // "equipped creature", "enchanted creature": the permanent the source is attached to.
  if (spec.quantifier === 'equipped' || spec.quantifier === 'enchanted') {
    if (!s.attachedTo || obj.iid !== s.attachedTo) return false;
    return fitsObject({ ...spec, quantifier: 'a' }, obj, { controller: s.controller, sourceIid: s.sourceIid, amount });
  }
  // `amount` works out a number the filter compares with ("power less than this creature's"): without it, unknown.
  return fitsObject(perObject(spec), obj, { controller: s.controller, sourceIid: s.sourceIid, amount });
}

/** "Each creature …" as a description of one object, kept per description (asked for every permanent on every look). */
const perObjectCache = new WeakMap<ObjectSpec, ObjectSpec>();
function perObject(spec: ObjectSpec): ObjectSpec {
  if (spec.quantifier !== 'each' && spec.quantifier !== 'one_or_more') return spec;
  let one = perObjectCache.get(spec);
  if (!one) { one = { ...spec, quantifier: 'a' }; perObjectCache.set(spec, one); }
  return one;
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
  // It lost all abilities (layer 6): what it was given before that is gone with its own; later gifts stay (613.7).
  const kept = (ts: number) => !chars.noAbilities || (chars.lostAbilitiesAt !== undefined && ts >= chars.lostAbilitiesAt);
  const extra: Ability[] = [];
  for (const s of liveStatics(view, behaviourOf)) {
    if (s.effect.kind === 'grant_all' && !offTheBattlefield(s.effect.what) && s.effect.abilities?.length && kept(s.timestamp) && covers(s.effect.what, chars, s) === true) extra.push(...s.effect.abilities);
    // "Enchanted permanent is a land with '{T}: Add {C}'": the abilities that come with the new shape.
    if (s.effect.kind === 'animate' && s.effect.abilities?.length && kept(s.timestamp) && covers(s.effect.what, chars, s) === true) extra.push(...s.effect.abilities.filter((a) => a.kind !== 'keyword' && a.kind !== 'static'));
  }
  // 707.9a: abilities a copy effect gave it ("except it has '…'") are part of what it is (layer 1); its statics are in `activeStatics`.
  const copied = view.overlay.copyExceptions?.[iid]?.abilities;
  if (copied?.length && !chars.noAbilities && !c.faceDown) extra.push(...copied.filter((a) => a.kind === 'triggered' || a.kind === 'activated'));
  // … and the ones a resolved spell or ability gave it for a while.
  for (const e of view.overlay.effects ?? []) {
    if (e.iid !== iid || !kept(effectTimestamp(e.seq)) || (e.whileCounter && !((c.counters[e.whileCounter] ?? 0) > 0))) continue;
    if (e.kind === 'grant' && e.abilities?.length) extra.push(...e.abilities);
    if (e.kind === 'becomes' && e.abilities?.length) extra.push(...e.abilities.filter((a) => a.kind !== 'keyword' && a.kind !== 'static'));
  }
  // 305.6: a land with a basic land type it wasn't printed with ("is a Forest land") taps for that type's mana.
  const printedLine = view.table.defs[defIdOf(c)]?.faces?.[c.faceIndex]?.typeLine ?? view.table.defs[defIdOf(c)]?.typeLine ?? '';
  const subtypes = (line: string) => (line.split(/ — | - /)[1] ?? '').split(/\s+/);
  if (/\bland\b/i.test(chars.typeLine.split(/ — | - /)[0])) {
    for (const [type, mana] of Object.entries(BASIC_MANA)) {
      if (!subtypes(chars.typeLine).includes(type) || (subtypes(printedLine).includes(type) && !chars.noAbilities)) continue;
      extra.push({ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: [mana] }], isManaAbility: true });
    }
  }
  // 708.2: a face-down permanent has none of its card's abilities; what it was given since (a Forest's mana) it has.
  const blank = !!chars.noAbilities || c.faceDown;
  if (!extra.length && !blank) return b;
  const base: CardBehaviour = b ?? ({ oracleId: c.defId, name: view.table.defs[c.defId]?.name ?? 'a permanent', faces: [{ name: view.table.defs[c.defId]?.name ?? '', abilities: [] }], source: 'reader', version: 1, schema: 1 } as unknown as CardBehaviour);
  // Its own abilities keep their numbers; the ones it lost are blanks nothing can use.
  return { ...base, faces: base.faces.map((f, k) => (k === c.faceIndex ? { ...f, abilities: [...(blank ? f.abilities.map(() => LOST) : f.abilities), ...extra] } : f)) } as CardBehaviour;
}

/** An ability its permanent lost (layer 6): a blank in its place, so the others keep their numbers. */
const LOST: Ability = { kind: 'spell', effects: [] };
/** 305.6: the mana each basic land type taps for. */
const BASIC_MANA: Record<string, string> = { Plains: '{W}', Island: '{U}', Swamp: '{B}', Mountain: '{R}', Forest: '{G}' };
