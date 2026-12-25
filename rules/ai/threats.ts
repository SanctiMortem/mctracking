/**
 * What a permanent does for its controller beyond its body, and how good an answer a removal spell is: read from the
 * card's record (abilities, costs, events), never from names. Pure. The scale is the player's `value` (a creature =
 * mana value plus power and toughness, a card about 3).
 *
 *   - `engineWorth`: triggers that repeat, abilities that can be used again and again, taxes and locks, cheaper spells:
 *     what about two more turns of it bring. An engine left alone wins the game more often than a big body does.
 *   - `answerGrade`: how many things a removal spell could answer: a narrow one is spent first, the one that takes
 *     anything is kept for what nothing else can take.
 */
import type { Ability, Amount, CardBehaviour, Condition, Cost, Effect, ObjectSpec, StaticEffect, TriggerEvent } from '@/rules/behaviour/types';
import { flat } from './worth';

const isSpec = (x: unknown): x is ObjectSpec => !!x && typeof x === 'object' && typeof (x as { quantifier?: unknown }).quantifier === 'string';
const num = (a: Amount | undefined, other = 1.5) => (typeof a === 'number' ? a : a === undefined ? 1 : other);
const manaIn = (cost: string) => (cost.match(/\{([^}]+)\}/g) ?? []).reduce((n, s) => n + (/^\{\d+\}$/.test(s) ? Number(s.slice(1, -1)) : s === '{X}' ? 1 : 1), 0);

/** One use of these effects for the player who controls them, board not looked at. */
export function effectsWorth(effects: Effect[]): number {
  return flat(effects).reduce((n, e) => n + effect1(e), 0);
}

function effect1(e: Effect): number {
  const who = String((e as { who?: unknown }).who ?? 'you');
  // For the other players: bad for them is good for its controller, and the other way round.
  const other = /opponent|that_player|target_player|controller|owner/.test(who);
  const mine = (isSpec((e as { what?: unknown }).what) ? ((e as { what: ObjectSpec }).what.controller ?? '') : '') === 'you';
  switch (e.kind) {
    case 'draw': return other ? (/target/.test(who) ? 3 * num(e.amount) : -2) : who === 'each_player' ? 0 : 3 * num(e.amount);
    case 'discard': case 'mill': return other ? (e.kind === 'mill' ? 0.5 : 2.5) : -0.5;
    case 'damage': return isSpec(e.to) ? 1.2 * num(e.amount, 3) : e.to === 'you' ? -0.5 * num(e.amount) : Math.min(6, 1.2 * num(e.amount, 3.5));
    case 'lose_life': return other || who === 'each_player' ? 0.7 * num(e.amount) : -0.3 * num(e.amount);
    case 'gain_life': return 0.4 * num(e.amount);
    case 'create_token': {
      if (other && !/target/.test(who)) return -2;
      const t = e.token as { power?: unknown; toughness?: unknown };
      const pt = Number(t.power) + Number(t.toughness);
      return num(e.amount) * (e.token.copyOf ? 6 : Number.isFinite(pt) ? Math.max(1.5, 0.8 * pt) : 3);
    }
    case 'search_library': {
      if (other) return -1;
      const n = typeof e.what.count === 'number' ? e.what.count : 1;
      const land = !!e.what.types?.includes('land') || (e.what.supertypes ?? []).includes('basic' as never);
      return n * (land ? 3 : e.to === 'battlefield' ? 9 : 4);
    }
    case 'reveal_until': return e.to === 'battlefield' ? 9 : 3;
    case 'dig': return e.take?.to === 'battlefield' ? 7 : e.take ? 3 : 1;
    case 'impulse': case 'cast_free': case 'may_play': case 'cast_now': return 4;
    case 'copy_spell': return 3;
    case 'move': return e.to === 'battlefield' && (e.from === 'hand' || e.what.zone === 'hand') ? 7 : 1;
    case 'return_from_graveyard': return e.to === 'battlefield' ? 4 : 2.5;
    case 'destroy': case 'exile': return e.what.noun === 'graveyard' || (e.what.zone && e.what.zone !== 'battlefield') ? 0.7 : mine || e.what.quantifier === 'this' || e.what.quantifier === 'that' ? 0 : 5;
    case 'gain_control': return 7;
    case 'bounce': return mine || e.what.quantifier === 'this' ? 0 : 3;
    case 'fight': return 4;
    case 'sacrifice': return other ? 4 : who === 'each_player' ? 1 : -1;
    case 'add_counters': return isSpec(e.what) ? (/^\+1\/\+1$/.test(e.counter) ? (/^(each|all)$/.test(e.what.quantifier) ? 4 : 1.5 * Math.min(4, num(e.amount, 2))) : 0.7) : 2;
    case 'pump': return /^(each|all)$/.test(e.what.quantifier) ? 3 : 1;
    case 'grant': return e.what.quantifier === 'this' ? 0.7 : 1.2;
    case 'extra_turn': return 14;
    case 'extra_combat': return 7;
    case 'extra_land': return 1;
    case 'add_mana': return 1.2 * num(e.amount);
    case 'untap': return 1.5;
    case 'tap': return 1.2;
    case 'keyword_action': return e.name === 'investigate' || e.name === 'discover' ? 2.5 : e.name === 'earthbend' || e.name === 'amass' ? 3 : 1.2;
    case 'win_game': return 20;
    case 'lose_game': return other ? 20 : -10;
    case 'counter_spell': return 4;
    case 'rule': { const r = e.rule as { kind?: string; action?: string }; return r.kind === 'cant' && r.action === 'untap' ? 2 : 0.5; }
    default: return 0.5;
  }
}

/** How often this happens in a turn cycle, about; 0: only as the permanent itself enters or leaves (that is not an engine). */
function rate(ev: TriggerEvent): number {
  switch (ev.on) {
    case 'any_of': return Math.max(0, ...ev.events.map(rate));
    case 'step': return ev.whose === 'opponent' || ev.whose === 'your' ? 1 : ev.whose === 'each' ? 1.6 : 0.5;
    case 'enters': return ev.what.quantifier === 'this' ? 0 : ev.what.controller === 'opponent' ? 0.6 : 0.9;
    case 'dies': case 'leaves': return ev.what.quantifier === 'this' ? 0 : 0.7;
    case 'landfall': case 'cast': return 'who' in ev && ev.who === 'opponent' ? 0.7 : 0.9;
    case 'attacks': case 'attack_declared': return 0.7;
    case 'deals_combat_damage_to_player': case 'deals_damage': return 0.6;
    case 'turned_face_up': case 'unlocked': case 'chapter': case 'last_counter_removed': case 'level_reached': return 0;
    case 'becomes_target': return 0.2;
    case 'tapped_for_mana': return ev.what.quantifier === 'this' ? 1 : 3; // (each land, each turn)
    default: return 0.4;
  }
}

function staticWorth(e: StaticEffect): number {
  const own = (s: ObjectSpec | undefined) => s?.quantifier === 'this';
  switch (e.kind) {
    case 'cost_change': {
      if (own(e.what) || own(e.what.targets)) return 0;
      const less = e.delta.startsWith('-');
      if (e.who === 'opponent') return less ? -2 : 4;
      return less ? 3.5 : e.who === 'you' ? -2 : 1.5;
    }
    case 'cant': {
      if (own(e.what)) return 0;
      if (/^(cast_spells|activate_abilities|untap|attack_you|search_libraries|gain_life|draw_extra)$/.test(e.action)) return e.who === 'you' || e.what?.controller === 'you' ? 0 : e.action === 'untap' ? 5 : 4;
      return 1;
    }
    case 'pump_all': {
      if (own(e.what) || e.what.quantifier === 'enchanted' || e.what.quantifier === 'equipped') return 0;
      const n = Math.abs(num(e.power as Amount)) + Math.abs(num(e.toughness as Amount));
      return Math.min(6, 1.5 * n);
    }
    case 'grant_all': return own(e.what) || e.what.quantifier === 'enchanted' ? 0 : e.what.controller === 'you' ? 3 : e.what.controller === 'opponent' ? 2 : 0.5;
    case 'no_triggers': return 4;
    case 'free_cast': return 6;
    case 'play_from': return 4;
    case 'extra_land': return 1.5;
    case 'skip': return e.who === 'you' ? -2 : 5;
    case 'animate': return own(e.what) ? 0 : 1.5;
    case 'untap_during': return 3;
    default: return 0.5;
  }
}

const once = (costs: Cost[]) => costs.some((c) => (c.kind === 'sacrifice' || c.kind === 'exile') && c.what.quantifier === 'this');

/** What one ability brings over the next turns. `holds`: is its condition met now (null: not known)? */
export function abilityWorth(a: Ability, holds?: (c: Condition) => boolean | null): number {
  if (a.kind === 'triggered') {
    if (a.zone && a.zone !== 'battlefield') return 0;
    const met = a.condition ? holds?.(a.condition) ?? null : true;
    // (One that gives itself up works once; the others, turn after turn.)
    const self = flat(a.effects).some((e) => e.kind === 'sacrifice' && e.what.quantifier === 'this');
    return Math.max(0, effectsWorth(a.effects) + (self ? 1 : 0)) * rate(a.event) * (met === true ? 1 : met === null ? 0.6 : 0.35);
  }
  if (a.kind === 'activated') {
    if (a.isManaAbility || (a.zone && a.zone !== 'battlefield') || a.keyword === 'equip') return 0;
    const w = effectsWorth(a.effects);
    const mana = a.costs.reduce((n, c) => n + (c.kind === 'mana' ? manaIn(c.mana) : 0), 0);
    const gives = a.costs.some((c) => c.kind === 'sacrifice' && c.what.quantifier !== 'this') ? 1.5 : 0;
    if (once(a.costs)) return Math.max(0, 0.5 * (w - 0.5 * mana));
    return Math.max(0, w - 0.6 * mana - gives) * (a.costs.some((c) => c.kind === 'tap' || c.kind === 'loyalty') ? 0.9 : 1.1);
  }
  if (a.kind === 'static') return a.zone && a.zone !== 'battlefield' ? 0 : staticWorth(a.effect) * (a.condition && holds?.(a.condition) === false ? 0.4 : 1);
  if (a.kind === 'replacement') return a.effect.kind === 'multiply' ? 4 : a.effect.kind === 'enters_tapped' && a.effect.what && a.effect.what.quantifier !== 'this' ? 3 : 0;
  return 0;
}

const known = new WeakMap<CardBehaviour, Map<number, number>>();
/** All the engines of a permanent together, at most 10 (16 for one about to happen). Without `holds` it is worked out once per card. */
export function engineWorth(b: CardBehaviour | null | undefined, face = 0, holds?: (c: Condition) => boolean | null): number {
  if (!b) return 0;
  const live = !!holds && !!b.faces[face]?.abilities.some((a) => (a.kind === 'triggered' || a.kind === 'static') && a.condition);
  const hit = live ? undefined : known.get(b)?.get(face);
  if (hit !== undefined) return hit;
  // (One whose condition is met already is about to happen: it may count for more.)
  const armed = live && b.faces[face]!.abilities.some((a) => a.kind === 'triggered' && a.condition && a.event.on === 'step' && holds!(a.condition) === true);
  const n = Math.max(0, Math.min(armed ? 16 : 10, (b.faces[face]?.abilities ?? []).reduce((k, a) => k + abilityWorth(a, live ? holds : undefined), 0)));
  if (!live) { if (!known.has(b)) known.set(b, new Map()); known.get(b)!.set(face, n); }
  return n;
}

/** This very table, for `boardWorth`: what a permanent's description reaches, seen from its controller. */
export interface TableSense {
  reach: (s: ObjectSpec) => string[];
  /** Whose is it: its controller's own, mine, or somebody else's? */
  side: (iid: string) => 'own' | 'me' | 'other';
  power: (iid: string) => number;
  /** Mana it makes each turn. */
  mana: (iid: string) => number;
  creature: (iid: string) => boolean;
  /** The mana its controller has each turn, and their life. */
  able: number;
  life: number;
}

/**
 * What a permanent does on this very table beyond the averages of `engineWorth`: a lord with six creatures behind it, a
 * boost for the whole team its controller has the mana for, mana for each creature, the lock that keeps my attackers at
 * home (less when it holds theirs too), an untapper beside a creature that makes more mana than the untapping costs.
 */
export function boardWorth(b: CardBehaviour | null | undefined, face: number, self: string, t: TableSense): number {
  const abilities = b?.faces[face]?.abilities ?? [];
  const all = (s: ObjectSpec) => /^(each|all|another_each)$/.test(s.quantifier);
  let n = 1.5 * Math.min(6, Math.max(0, t.mana(self) - 1));
  for (const a of abilities) {
    if (a.kind === 'static' && (!a.zone || a.zone === 'battlefield')) {
      const e = a.effect;
      if (e.kind === 'pump_all' && all(e.what)) {
        const team = t.reach(e.what).filter((i) => i !== self && t.side(i) === 'own').length;
        const by = num(e.power as Amount) + num(e.toughness as Amount);
        if (by > 0) n += Math.min(10, Math.max(0, 0.6 * by * team - Math.min(6, 1.5 * by)));
      } else if (e.kind === 'cant' && e.what && all(e.what) && (e.action === 'attack' || e.action === 'untap')) {
        const held = t.reach(e.what);
        if (e.action === 'untap') { n += Math.min(12, 1.5 * held.filter((i) => t.side(i) === 'me').length); continue; }
        const sum = (who: 'own' | 'me') => held.filter((i) => t.side(i) === who && t.creature(i)).reduce((k, i) => k + Math.max(0, t.power(i)), 0);
        const net = 0.9 * sum('me') - 0.6 * sum('own');
        // (What it holds back would finish its controller: more again.)
        n += (net > 0 ? Math.min(16, net) : Math.max(-6, 0.5 * net)) + (sum('me') >= t.life ? 8 : 0);
      }
    }
    if (a.kind === 'activated' && !a.isManaAbility && (!a.zone || a.zone === 'battlefield')) {
      const mana = a.costs.reduce((k, c) => k + (c.kind === 'mana' ? manaIn(c.mana) : 0), 0);
      if (mana > t.able) continue;
      const taps = a.costs.some((c) => c.kind === 'tap');
      for (const e of flat(a.effects)) {
        if (e.kind !== 'pump' || !all(e.what)) continue;
        const team = t.reach(e.what).filter((i) => t.side(i) === 'own').length;
        const uses = taps || !mana ? 1 : Math.min(2, Math.floor(t.able / mana));
        n += Math.min(16, Math.max(0, 0.5 * num(e.power) * team * uses - 2));
      }
    }
  }
  return n + loopWorth(abilities, t);
}

/** "Untap this" and "untap target creature" on one permanent, with a creature that taps for more than both cost: mana without end. */
function loopWorth(abilities: Ability[], t: TableSense): number {
  let self = Infinity, other = Infinity;
  let what: ObjectSpec | null = null;
  for (const a of abilities) {
    if (a.kind !== 'activated' || a.costs.some((c) => c.kind !== 'mana' && c.kind !== 'tap')) continue;
    const cost = a.costs.reduce((k, c) => k + (c.kind === 'mana' ? manaIn(c.mana) : 0), 0), taps = a.costs.some((c) => c.kind === 'tap');
    for (const e of a.effects) {
      if (e.kind !== 'untap' || !isSpec(e.what)) continue;
      if (e.what.quantifier === 'this') self = Math.min(self, taps ? Infinity : cost);
      else if (/target/.test(e.what.quantifier)) { if (cost < other) { other = cost; what = e.what; } if (!taps) self = Math.min(self, 0); }
    }
  }
  if (!what || other === Infinity) return 0;
  const best = Math.max(0, ...t.reach({ ...what, quantifier: 'each' }).filter((i) => t.side(i) === 'own').map(t.mana));
  // (One short of it: one more creature completes it.)
  return best > other + self ? 22 : best >= other + self ? 12 : best > other ? 3 : 0;
}

/**
 * How much a removal effect can take: 0 nothing, about 1 narrow (2 damage, a bounce), 2 most things of a sort, 3 any
 * creature or more. The narrow answer goes first; the grade also says how good a target it should wait for.
 */
export function answerGrade(effects: Effect[]): number {
  // "Destroy it if its mana value is 2 or less": a condition makes it narrower.
  const outside = new Set<Effect>(flat(effects.filter((e) => e.kind !== 'if')));
  return flat(effects).reduce((best, e) => {
    if (!outside.has(e)) return Math.max(best, Math.min(2, answerGrade([e])));
    if (e.kind === 'damage') return isSpec(e.to) || e.to === 'any_target' ? Math.max(best, Math.min(3, num(e.amount, 4) / 2)) : best;
    if (e.kind === 'fight') return Math.max(best, 1.5);
    if (e.kind === 'pump') return typeof e.toughness === 'number' && e.toughness < 0 ? Math.max(best, Math.min(3, -e.toughness / 2)) : best;
    if (e.kind === 'bounce') return Math.max(best, e.to === 'hand' ? 1 : 3);
    if (e.kind !== 'destroy' && e.kind !== 'exile' && e.kind !== 'gain_control') return best;
    const w = e.what;
    if (!/target|^a$|^another$/.test(w.quantifier) || (w.zone && w.zone !== 'battlefield')) return best;
    const limits = [w.stat, w.stats, w.hasKeyword, w.subtypes, w.is, (w as { colors?: unknown }).colors, (w as { notColors?: unknown }).notColors].filter((x) => x !== undefined && (!Array.isArray(x) || x.length)).length;
    const creatures = !w.types?.length ? !w.anyTypes?.length || w.anyTypes.includes('creature' as never) : w.types.includes('creature' as never);
    return Math.max(best, (creatures ? 3 : 2) - limits + (e.kind === 'destroy' ? 0 : 0.5));
  }, 0);
}

/** Do these effects make their controller lose the game later ("take an extra turn; at its end you lose the game")? */
export function losesLater(effects: Effect[]): boolean {
  return effects.some((e) => e.kind === 'delayed' && e.effects.some((x) => x.kind === 'lose_game' && (x.who ?? 'you') === 'you'));
}
