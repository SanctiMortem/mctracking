/**
 * What the computer's engines are worth: a creature given up (what its death brings, less what it was), the ability that
 * takes it, a token made to die, an Equipment on each creature, a copy, a card turned face up, a land destroyed; and when
 * a play may be made again and again (a loop). Pure: the player (rules/ai/player.ts) hands over the table as its seat
 * sees it and a few of its own readings; everything here is read from the records (events, effects, costs), never names.
 *
 * The scale is the player's `value` (mana value plus power and toughness; a card about 3), as in worth.ts.
 */
import type { Ability, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { amountNow, type UsefulCtx } from './useful';
import { fitting, flat } from './worth';

/** The type line's front face, card types only: is it a land? */
export const landLine = (tl: string | null | undefined): boolean => /\bLand\b/i.test((tl ?? '').split(' // ')[0].split(' — ')[0]);

type Activated = Extract<Ability, { kind: 'activated' }>;

export interface EngineCx extends UsefulCtx {
  /** Its own permanents. */
  mine: string[];
  /** A permanent's abilities as they are now. */
  abilities: (iid: string) => Ability[];
  /** What it is worth to its controller, mana makers a little more. */
  threat: (iid: string) => number;
  /** What effects are worth (worth.ts), with what depends on luck counted too (`about`: the object they are about). */
  worth: (effects: Effect[], source: string, about: string | null) => number;
  /** What its controller's triggers bring when this creature dies / attacks / connects. */
  triggers: (iid: string) => { onAttack?: number; onHit?: number; onDeath?: number };
  /** Can it still attack this turn? */
  ready: (iid: string) => boolean;
  /** Mana it could still make this turn. */
  mana: number;
}

const has = (cx: EngineCx, i: string, k: string) => !!cx.chars(i)?.keywords?.includes(k);
export const isCreature = (cx: UsefulCtx, i: string) => /\bCreature\b/i.test(cx.chars(i)?.typeLine ?? '');
const manaOf = (costs: readonly Cost[]) => costs.reduce((n, c) => n + (c.kind === 'mana' ? (c.mana.match(/\{[^}]+\}/g) ?? []).reduce((k, s) => k + (/^\{\d+\}$/.test(s) ? Number(s.slice(1, -1)) : s === '{X}' ? 0 : 1), 0) : 0), 0);

// ── A death ──

/** What happens to this permanent as the turn ends, whatever it does: back to a hand, gone, or given back; null: it stays. */
export function leaving(cx: UsefulCtx, iid: string): 'hand' | 'gone' | 'back' | null {
  const o = cx.ev.overlay;
  if ((o.effects ?? []).some((e) => e.kind === 'control' && e.iid === iid && e.until === 'end_of_turn')) return 'back';
  for (const d of o.delayed ?? []) {
    const ev = d.event as { on?: string; step?: string };
    if (ev.on !== 'step' || !/^end/.test(String(ev.step)) || !(d.tracked ?? d.objects).includes(iid)) continue;
    if (d.effects.some((e) => e.kind === 'bounce')) return 'hand';
    if (d.effects.some((e) => e.kind === 'sacrifice' || e.kind === 'exile')) return 'gone';
  }
  return null;
}

/** What is given up with this permanent: less for one that is about to go anyway; a commander is only cast again for more. */
export function lossOf(cx: EngineCx, iid: string): number {
  const c = cx.view.cards[iid];
  if (!c) return 0;
  // An attack it could still make is part of what is lost.
  const swing = cx.ready(iid) ? 0.5 * Math.max(0, cx.chars(iid)?.power ?? 0) + (cx.triggers(iid).onAttack ?? 0) * 0.7 : 0;
  // A Food, Clue or Treasure is worth what it does.
  const use = c.isToken ? 1.2 * tokenWorth({ types: (cx.chars(iid)?.typeLine ?? '').split(/[^A-Za-z]+/) }, cx.view.players[cx.seat].life) + (/\b(Food|Clue|Treasure|Blood)\b/.test(cx.chars(iid)?.typeLine ?? '') ? 0.6 : 0) : 0;
  const goes = leaving(cx, iid);
  if (goes === 'back') return swing - 0.5 * cx.threat(iid);
  // (It is sacrificed at the end of the turn in any case: its own death brings the same then.)
  if (goes === 'gone') return swing + (cx.triggers(iid).onDeath ?? 0);
  if (goes === 'hand') return swing + Math.min(5, cx.threat(iid));
  return swing + use + cx.threat(iid) - (c.commander ? 5 : 0);
}

/** Does it come back as good as it was: turned up again for next to nothing, or a land that is a creature by itself? */
export function comesBack(cx: EngineCx, iid: string, upCost: (iid: string) => number | null): boolean {
  if (cx.view.cards[iid]?.isToken) return false;
  const back = cx.mine.some((s) => cx.abilities(s).some((a) => a.kind === 'triggered' && a.event.on === 'dies' && aboutIt(cx, (a.event as { what?: ObjectSpec }).what, s, iid)
    && flat(a.effects).some((e) => e.kind === 'return_from_graveyard' && e.to === 'battlefield' && !!e.faceDown)));
  if (!back) return false;
  const up = upCost(iid);
  // (A land by its own card: a creature that is a land for now comes back as a plain one.)
  return (up !== null && up <= 0) || (landLine(cx.view.defs[cx.view.cards[iid]?.defId]?.typeLine) && isCreature(cx, iid));
}

/** Is `iid` what this event of `source` is about? (`every`: as a creature of every type.) */
export function aboutIt(cx: UsefulCtx, spec: ObjectSpec | undefined, source: string, iid: string, every = false): boolean {
  if (!spec) return false;
  if (spec.quantifier === 'this') return source === iid;
  if (spec.quantifier === 'equipped' || spec.quantifier === 'enchanted') return cx.view.cards[source]?.attachedTo === iid;
  if (/another/.test(spec.quantifier) && source === iid) return false;
  if (spec.is?.includes('nontoken' as never) && cx.view.cards[iid]?.isToken) return false;
  const s = { ...spec, quantifier: 'a', is: spec.is?.filter((x) => (x as string) !== 'nontoken') } as ObjectSpec;
  if (every) delete s.subtypes;
  try { return fitting(s, { ...cx, sourceIid: source }).includes(iid); } catch { return false; }
}

/** What all these creatures dying at the same moment bring (each sees the others go, 603.10a), as creatures of every type or not. */
export function deathsWorth(cx: EngineCx, dying: string[], every = false): number {
  let n = 0;
  for (const s of cx.mine) for (const a of cx.abilities(s)) {
    if (a.kind !== 'triggered' || a.event.on !== 'dies') continue;
    for (const d of dying) if (aboutIt(cx, (a.event as { what?: ObjectSpec }).what, s, d, every)) n += Math.max(0, Math.min(14, cx.worth(a.effects, s, d)));
  }
  return n;
}

// ── Outlets ──

/** The part of a cost that gives up another permanent (one of them), or null. */
export function sacCost(costs: readonly Cost[]): Extract<Cost, { kind: 'sacrifice' }> | null {
  const all = costs.filter((c): c is Extract<Cost, { kind: 'sacrifice' }> => c.kind === 'sacrifice' && c.what.quantifier !== 'this');
  if (all.length !== 1) return null;
  const w = all[0].what;
  return ['a', 'another'].includes(w.quantifier) && (w.count === undefined || w.count === 1) ? all[0] : null;
}

/** "… equal to the sacrificed creature's power": the number for this one. */
export function forVictim(cx: UsefulCtx, effects: Effect[], iid: string): Effect[] {
  const ch = cx.chars(iid);
  const stats: Record<string, number> = { power: Math.max(0, ch?.power ?? 0), toughness: Math.max(0, ch?.toughness ?? 0), mana_value: cx.view.defs[cx.view.cards[iid]?.defId]?.manaValue ?? 0 };
  const walk = (v: unknown): unknown => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(walk);
    const o = v as { stat?: string; of?: { quantifier?: string } };
    if (typeof o.stat === 'string' && o.of?.quantifier === 'that' && stats[o.stat] !== undefined) return stats[o.stat];
    return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, walk(y)]));
  };
  return walk(effects) as Effect[];
}

/** What effects bring besides `worth`: the last cards of a library, and never drawing the last of its own. */
export function endgame(cx: EngineCx, effects: Effect[]): number {
  let n = 0;
  const mineLeft = cx.view.players[cx.seat].zones.library.length;
  for (const e of flat(effects)) {
    if (e.kind === 'mill' && /opponent|target/.test(String(e.who))) {
      const left = Math.min(...cx.view.players.filter((p) => p.seat !== cx.seat && !p.lost).map((p) => p.zones.library.length || Infinity));
      const k = amountNow(e.amount, cx) ?? 1;
      if (left === Infinity) n -= 0.3 * k + 1; else if (k >= left) n += 30;
    }
    if (e.kind === 'draw' && (e.who ?? 'you') === 'you' && (amountNow(e.amount, cx) ?? 1) >= mineLeft - 1) n -= 50;
  }
  return n;
}

export interface Food { iid: string; /** The ability's effects for this one, what its death brings less what it was, and the two together. */ effects: number; net: number; worth: number; loops: boolean }

/** The best of its own permanents to give up to this ability (`source`'s), and what the whole thing is worth. */
export function bestFood(cx: EngineCx, a: { costs: readonly Cost[]; effects: Effect[] }, source: string, upCost: (iid: string) => number | null): Food | null {
  const cost = sacCost(a.costs);
  if (!cost) return null;
  let best: Food | null = null;
  const all = fitting({ ...cost.what, controller: 'you' } as ObjectSpec, { ...cx, sourceIid: source }).filter((i) => i !== source && !(a.costs.some((c) => c.kind === 'tap_other') && cx.view.cards[i]?.tapped));
  const seen = new Set<string>();
  for (const i of all) {
    // Copies in the same state are one choice (eight Forests).
    const c = cx.view.cards[i], ch = cx.chars(i);
    const like = `${c.copyOf ?? c.defId}|${c.tapped}|${c.faceDown}|${c.attachedTo ?? ''}|${ch?.power}/${ch?.toughness}|${JSON.stringify(c.counters)}|${cx.ready(i)}|${leaving(cx, i)}|${cx.view.players[cx.seat].zones.battlefield.some((x) => cx.view.cards[x]?.attachedTo === i)}`;
    if (seen.has(like)) continue;
    seen.add(like);
    const loops = comesBack(cx, i, upCost);
    const death = isCreature(cx, i) || !landLine(ch?.typeLine) ? cx.triggers(i).onDeath ?? 0 : 0;
    // A land untapped is mana not used yet.
    const land = landLine(ch?.typeLine) && !isCreature(cx, i) ? (c.tapped ? 0 : 1) + 2 : 0;
    const net = (loops ? Math.max(death, lossOf(cx, i)) : death) - lossOf(cx, i) - land;
    const eff = forVictim(cx, a.effects, i);
    const e = cx.worth(eff, source, i) + endgame(cx, eff);
    const w = net + e;
    if (!best || w > best.worth) best = { iid: i, effects: e, net, worth: w, loops };
  }
  return best;
}

// ── Tokens made to die ──

/** Can a creature of this toughness be given up this turn, for how much mana? Null: no way to. */
export function wayToDie(cx: EngineCx, toughness: number, mana: number, usable: (iid: string, a: Activated) => boolean): { bonus: number; mana: number } | null {
  let best: { bonus: number; mana: number } | null = null;
  for (const s of cx.mine) {
    const list = cx.abilities(s);
    for (const a of list) {
      if (a.kind !== 'activated' || (a.zone ?? 'battlefield') !== 'battlefield') continue;
      const cost = manaOf(a.costs);
      if (cost > mana || (a.costs.some((c) => c.kind === 'tap') && cx.view.cards[s]?.tapped)) continue;
      let bonus: number | null = null;
      const sac = sacCost(a.costs);
      if (sac && (!sac.what.types?.length || sac.what.types.includes('creature')) && !sac.what.subtypes?.length && !sac.what.is?.length) bonus = 0;
      else if (a.keyword === 'equip' && toughness + shrink(list) <= 0) bonus = list.reduce((n, t) => n + (t.kind === 'triggered' && t.event.on === 'dies' && (t.event as { what?: ObjectSpec }).what?.quantifier === 'equipped' ? cx.worth(t.effects, s, null) : 0), 0);
      if (bonus === null || !usable(s, a)) continue;
      if (!best || bonus - cost * 0.3 > best.bonus - best.mana * 0.3) best = { bonus, mana: cost };
    }
  }
  return best;
}
const shrink = (list: Ability[]) => list.reduce((n, a) => n + (a.kind === 'static' && a.effect.kind === 'pump_all' && a.effect.what.quantifier === 'equipped' && typeof a.effect.toughness === 'number' ? a.effect.toughness : 0), 0);

/** What its dies triggers would bring for a token like this one (its types only: it isn't there yet). */
export function tokenDeath(cx: EngineCx, token: { types?: string[] }): number {
  const types = (token.types ?? []).map((t) => t.toLowerCase());
  let n = 0;
  for (const s of cx.mine) for (const a of cx.abilities(s)) {
    if (a.kind !== 'triggered' || a.event.on !== 'dies') continue;
    const w = (a.event as { what?: ObjectSpec }).what;
    if (!w || w.quantifier === 'this' || w.quantifier === 'equipped' || w.quantifier === 'enchanted' || w.controller === 'opponent' || w.is?.includes('nontoken' as never) || w.stat || w.hasKeyword || w.supertypes?.length) continue;
    if (![...(w.types ?? []), ...(w.subtypes ?? [])].every((t) => types.includes(t.toLowerCase()))) continue;
    n += Math.max(0, Math.min(14, cx.worth(a.effects, s, null)));
  }
  return n;
}

/** What a token that only has an ability brings beyond being there: mana now, a card, life when it is low. */
export function tokenWorth(token: { types?: string[] }, life: number): number {
  const is = (t: string) => !!token.types?.some((x) => x.toLowerCase() === t);
  return is('treasure') ? 2 : is('clue') || is('blood') ? 1.5 : is('food') ? (life <= 8 ? 2.5 : 0.5) : 0;
}

// ── Equipment ──

export interface Wear { iid: string; gain: number }

/** What this Equipment does for each creature of its own, less what it does where it is; best first. */
export function bestWearer(cx: EngineCx, eq: string, /** Before its attack this turn. */ early: boolean, sick: (iid: string) => boolean): Wear[] {
  const list = cx.abilities(eq);
  const at = cx.view.cards[eq]?.attachedTo ?? null;
  let p = 0, t = 0, own = 0, hitting = 0;
  const kws = new Set<string>();
  for (const a of list) {
    if (a.kind === 'static' && a.effect.kind === 'pump_all' && a.effect.what.quantifier === 'equipped') { p += amountNow(a.effect.power as never, cx) ?? 1; t += amountNow(a.effect.toughness as never, cx) ?? 1; }
    if (a.kind === 'static' && a.effect.kind === 'grant_all' && a.effect.what.quantifier === 'equipped') for (const k of a.effect.keywords) kws.add(k.toLowerCase());
    if (a.kind === 'static' && a.effect.kind === 'cant' && a.effect.action === 'be_blocked' && JSON.stringify(a.effect).includes('"equipped"')) kws.add('unblockable');
    if (a.kind !== 'triggered' || (a.event as { what?: ObjectSpec }).what?.quantifier !== 'equipped') continue;
    if (a.event.on === 'dies') own += cx.worth(a.effects, eq, null);
    else if (/^(attacks|deals_combat_damage)/.test(a.event.on)) hitting += Math.max(1, cx.worth(a.effects, eq, null));
  }
  const onIt = (i: string): number => {
    const ch = cx.chars(i);
    if (!ch) return -99;
    const here = i === at;
    const tough = (ch.toughness ?? 0) - (cx.ev.overlay.damage?.[i] ?? 0) + (here ? 0 : t);
    const before = cx.triggers(i).onDeath ?? 0;
    // It dies of it: what its death and the Equipment's own trigger bring, less the creature.
    if (tough <= 0) return own + before - lossOf(cx, i);
    const power = Math.max(0, (ch.power ?? 0) + (here ? 0 : p));
    const mine = (k: string) => !here && has(cx, i, k);
    const quick = kws.has('haste') && sick(i) && !mine('haste') && !cx.view.cards[i]?.tapped && !has(cx, i, 'defender');
    const swings = early && (cx.ready(i) || quick) && power > 0;
    const evade = ['flying', 'menace', 'shadow', 'unblockable', 'fear', 'intimidate', 'horsemanship', 'skulk'].some((k) => kws.has(k) && !mine(k));
    const trig = cx.triggers(i);
    let n = 0.4 * p + (tough > 0 ? 0.25 * t : 0);
    if (has(cx, i, 'defender')) n *= 0.3;
    if (swings) n += 0.3 * p + hitting + (evade ? 0.5 * power + 0.5 * (trig.onHit ?? 0) : 0) + (kws.has('double strike') && !mine('double strike') ? 0.7 * power : 0) + (kws.has('trample') || kws.has('lifelink') ? 0.25 * power : 0);
    else if (!early) n += 0.4 * hitting;
    // An attack it couldn't make otherwise.
    if (quick && early) n += 0.6 * power + (trig.onAttack ?? 0) + 0.7 * (trig.onHit ?? 0);
    if (kws.has('haste') && sick(i) && !quick && early && cx.abilities(i).some((a) => a.kind === 'activated' && a.costs.some((c) => c.kind === 'tap')) && !cx.view.cards[i]?.tapped && !mine('haste')) n += 4;
    if (['hexproof', 'shroud', 'indestructible', 'protection'].some((k) => kws.has(k))) n += 0.12 * cx.threat(i);
    // (What it does isn't known: on somebody, the best of them.)
    if (!p && !t && !kws.size && !own && !hitting) n += 1 + 0.02 * cx.threat(i);
    // The one that dies first keeps its card drawing.
    if (own > 0) n += own * (0.35 - 0.02 * Math.min(10, cx.threat(i)));
    return n;
  };
  const now = at && cx.view.cards[at]?.controller === cx.seat && isCreature(cx, at) ? onIt(at) : 0;
  return cx.mine.filter((i) => i !== at && i !== eq && isCreature(cx, i)).map((i) => ({ iid: i, gain: onIt(i) - now })).sort((a, b) => b.gain - a.gain);
}

// ── Copies ──

/** The best thing to make a token copy of, and what the copy is worth: its enters triggers, its attack this turn (haste), its body if it stays. */
export function bestCopy(cx: EngineCx, of: ObjectSpec, source: string, o: { haste: boolean; stays: boolean; canSwing: boolean; keepsLegend?: boolean; fresh: (iid: string) => number; evades: (iid: string) => boolean }): { iid: string; worth: number } | null {
  let best: { iid: string; worth: number } | null = null;
  for (const i of fitting({ ...of, quantifier: /another/.test(of.quantifier) ? 'another' : 'a', count: undefined } as ObjectSpec, { ...cx, sourceIid: source })) {
    const ch = cx.chars(i);
    if (!ch || cx.view.cards[i]?.faceDown) continue;
    // One of two legends goes (704.5j): only what it does as it enters is left.
    const legend = /\bLegendary\b/.test(ch.typeLine) && cx.view.cards[i].controller === cx.seat && !o.keepsLegend;
    let n = 0;
    for (const a of cx.abilities(i)) if (a.kind === 'triggered' && a.event.on === 'enters' && a.event.what.quantifier === 'this') n += Math.max(0, cx.worth(a.effects, i, i));
    if (!legend && isCreature(cx, i)) {
      const p = Math.max(0, ch.power ?? 0);
      if (o.stays) n += 0.7 * cx.threat(i);
      if (o.haste && o.canSwing && p > 0 && !has(cx, i, 'defender')) n += (o.evades(i) ? 1 : 0.4) * (0.5 * p + o.fresh(i)) + (cx.triggers(i).onAttack ?? 0);
    } else if (!legend && o.stays) n += cx.threat(i);
    if (!best || n > best.worth) best = { iid: i, worth: n };
  }
  return best;
}

// ── Lands ──

/** How much a land does for its controller: more mana than one, abilities besides mana, the only source of a colour, a body. */
export function landImportance(cx: EngineCx, iid: string, abilities: Ability[]): number {
  const c = cx.view.cards[iid];
  if (!c) return 0;
  const theirs = cx.ev.table.players[c.controller]?.zones.battlefield.filter((i) => landLine(cx.chars(i)?.typeLine)) ?? [];
  let n = 2;
  const makes = Math.max(0, ...abilities.flatMap((a) => (a.kind === 'activated' && a.isManaAbility ? a.effects.map((e) => (e.kind === 'add_mana' ? (typeof e.amount === 'number' ? e.amount : 1) * (e.choice ? 1 : Math.max(1, e.produces.length)) : 0)) : [])));
  n += 2.5 * Math.max(0, makes - 1);
  for (const a of abilities) {
    if (a.kind === 'activated' && !a.isManaAbility && (a.zone ?? 'battlefield') === 'battlefield') n += sacCost(a.costs) ? 3 : 1.5;
    else if (a.kind === 'activated' && a.isManaAbility && a.costs.some((x) => x.kind === 'mana')) n += 1;
    else if (a.kind === 'static' || a.kind === 'triggered') n += 0.5;
  }
  if (isCreature(cx, iid)) n += (cx.chars(iid)?.power ?? 0) + (cx.chars(iid)?.toughness ?? 0);
  // Short of lands, each one is a turn.
  if (theirs.length <= 3) n += 1.5;
  return Math.min(n, 14);
}

// ── Loops ──

/** The most plays in one priority window while each of them still brings something. */
export const MOST_IN_A_LOOP = 200;
/** Life above this, cards in hand, permanents and mana above these no longer count as getting anywhere. */
const ENOUGH = { life: 120, hand: 14, board: 60, mana: 24 };

/** The table in the few numbers a loop moves, each of them the better the higher, capped where more no longer matters. */
export function progress(cx: EngineCx): number[] {
  const me = cx.view.players[cx.seat];
  const foes = cx.view.players.filter((p) => p.seat !== cx.seat && !p.lost);
  const sum = (f: (p: (typeof foes)[number]) => number) => foes.reduce((n, p) => n + f(p), 0);
  const counters = cx.mine.reduce((n, i) => n + Object.values(cx.view.cards[i]?.counters ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);
  return [
    -sum((p) => p.life), sum((p) => p.poison ?? 0), -sum((p) => p.zones.library.length), -sum((p) => p.zones.battlefield.length), -foes.length,
    Math.min(me.life, ENOUGH.life), Math.min(me.zones.hand.length, ENOUGH.hand), Math.min(cx.mine.length, ENOUGH.board), Math.min(cx.mana, ENOUGH.mana), Math.min(counters, 99),
  ];
}

/**
 * Plays used more than once this turn. One more round is allowed only when something is better than at the last one and
 * the table was never like this before: a loop that brings nothing (any more) stops by itself.
 */
export class Rounds {
  private seen = new Map<string, { last: number[]; at: Set<string>; n: number }>();
  clear() { this.seen.clear(); }
  used(key: string, state: number[]) {
    const x = this.seen.get(key) ?? { last: state, at: new Set<string>(), n: 0 };
    x.at.add(state.join()); x.last = state; x.n++;
    this.seen.set(key, x);
  }
  may(key: string, state: number[]): boolean {
    const x = this.seen.get(key);
    return !x || (x.n < MOST_IN_A_LOOP && state.some((v, k) => v > x.last[k]) && !x.at.has(state.join()));
  }
}
