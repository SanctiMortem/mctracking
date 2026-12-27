/**
 * What the computer's engines are worth: a creature given up (what its death brings, less what it was), the ability that
 * takes it, a token made to die, an Equipment on each creature, a copy, a card turned face up, a land destroyed; and when
 * a play may be made again and again (a loop). Pure: the player (rules/ai/player.ts) hands over the table as its seat
 * sees it and a few of its own readings; everything here is read from the records (events, effects, costs), never names.
 *
 * The scale is the player's `value` (mana value plus power and toughness; a card about 3), as in worth.ts.
 */
import { defManaValue } from '@/rules/engine/halves';
import type { Ability, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { evalCondition } from '@/rules/engine/conditions';
import { amountNow, condEnv, type UsefulCtx } from './useful';
import { boostOf } from './tricks';
import { faceDamage, fitting, flat } from './worth';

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
  const again = recast(cx, iid, cx.abilities(iid));
  return swing + (again !== null ? Math.min(cx.threat(iid), 0.5 + 0.5 * again) : use + cx.threat(iid)) - (c.commander ? 5 : 0);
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
  if (/^another/.test(spec.quantifier) && source === iid) return false; // ("this or another": itself too)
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
  const stats: Record<string, number> = { power: Math.max(0, ch?.power ?? 0), toughness: Math.max(0, ch?.toughness ?? 0), mana_value: defManaValue(cx.view.defs[cx.view.cards[iid]?.defId]) ?? 0 };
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

/** Is it cast again from the graveyard, by its own words and with the table as it is without it? The mana value that takes; null: no. */
export function recast(cx: UsefulCtx, iid: string, abilities: Ability[]): number | null {
  if (cx.view.cards[iid]?.isToken) return null;
  const from = abilities.find((a) => a.kind === 'static' && a.zone === 'graveyard' && a.effect.kind === 'play_from' && a.effect.zone === 'graveyard' && a.effect.what?.quantifier === 'this');
  if (from?.kind !== 'static') return null;
  if (from.condition) {
    const players = cx.ev.table.players.map((p) => ({ ...p, zones: { ...p.zones, battlefield: p.zones.battlefield.filter((i) => i !== iid) } }));
    try { if (!evalCondition(from.condition, condEnv({ ...cx, sourceIid: iid, ev: { ...cx.ev, table: { ...cx.ev.table, players } } }))) return null; } catch { return null; }
  }
  return defManaValue(cx.view.defs[cx.view.cards[iid].defId]) ?? 0;
}

/**
 * Its own creatures given up one after the other until an opponent's life is gone: what the ability that takes them does to
 * that player and what each death does, those whose own words count the deaths last. The first step; null: it isn't enough.
 */
export function deathsThatKill(cx: EngineCx, usable: (iid: string, index: number, a: Activated) => boolean, /** With others left in the game: no more than this much given up. */ most: number): { iid: string; index: number; food: string; seat: number; times: number } | null {
  const hits = (effects: Effect[], source: string) => faceDamage(effects, { ...cx, sourceIid: source });
  const watch = cx.mine.flatMap((s) => cx.abilities(s).flatMap((a) => (a.kind === 'triggered' && !a.condition && !a.oncePerTurn && a.event.on === 'dies' && hits(a.effects, s) > 0 ? [{ s, a, what: (a.event as { what?: ObjectSpec }).what }] : [])));
  const foes = cx.view.players.filter((p) => p.seat !== cx.seat && !p.lost).sort((a, b) => a.life - b.life);
  if (!foes.length) return null;
  let best: { iid: string; index: number; food: string; seat: number; times: number } | null = null;
  for (const iid of cx.mine) for (const [index, a] of cx.abilities(iid).entries()) {
    if (a.kind !== 'activated' || (a.zone ?? 'battlefield') !== 'battlefield') continue;
    const cost = sacCost(a.costs);
    if (!cost || !a.costs.every((c) => ['sacrifice', 'mana', 'tap'].includes(c.kind)) || (!watch.length && !faceDamage(a.effects, { ...cx, sourceIid: iid }) && !JSON.stringify(a.effects).includes('"damage"')) || !usable(iid, index, a)) continue;
    const mana = manaOf(a.costs), rounds = a.oncePerTurn || a.costs.some((c) => c.kind === 'tap') ? 1 : mana ? Math.floor(cx.mana / mana) : 99;
    const counts = (i: string) => watch.filter((w) => w.s === i).length;
    // (The one that takes them goes last of all, when it may take itself.)
    const food = fitting({ ...cost.what, controller: 'you' } as ObjectSpec, { ...cx, sourceIid: iid }).filter((i) => !cx.view.cards[i].commander || foes.length === 1)
      .map((i) => ({ i, n: counts(i), loss: lossOf(cx, i) })).sort((x, y) => Number(x.i === iid) - Number(y.i === iid) || x.n - y.n || x.loss - y.loss);
    const gone = new Set<string>();
    let taken = 0, given = 0, times = 0;
    for (const f of food) {
      if (times >= rounds || taken >= foes[0].life) break;
      taken += hits(forVictim(cx, a.effects, f.i), iid);
      // (It sees its own death; those that went before it see nothing any more.)
      for (const w of watch) if (!gone.has(w.s) && aboutIt(cx, w.what, w.s, f.i)) taken += hits(w.a.effects, w.s);
      gone.add(f.i); given += f.loss; times++;
    }
    if (taken < foes[0].life || (foes.length > 1 && given > most)) continue;
    if (!best || times < best.times) best = { iid, index, food: food[0].i, seat: foes[0].seat, times };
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

export interface Wear { iid: string; gain: number; /** What it does there this very turn: a death it pays for, an attack that wearer could make; null: nothing yet. */ now: 'death' | 'attack' | null }

/** "For each other creature that has a … attached": how many that is, put into the effects; those that count nobody left out. */
function counted(effects: Effect[], n: number): Effect[] {
  const has = (x: unknown): boolean => !!x && typeof x === 'object' && ('countOf' in x ? !!(x as { countOf: ObjectSpec }).countOf.attachedWith : Object.values(x).some(has));
  const put = (x: unknown): unknown => (Array.isArray(x) ? x.map(put) : !x || typeof x !== 'object' ? x : 'countOf' in x && (x as { countOf: ObjectSpec }).countOf.attachedWith ? n : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, put(v)])));
  return effects.flatMap((e) => (!has(e) ? [e] : n ? [put(e) as Effect] : []));
}

/** What this Equipment does for each creature of its own, less what it does where it is; best first. */
export function bestWearer(cx: EngineCx, eq: string, /** Before its attack this turn. */ early: boolean, sick: (iid: string) => boolean, /** Another one just like it, on nobody yet. */ another = false): Wear[] {
  const list = cx.abilities(eq);
  const at = another ? null : cx.view.cards[eq]?.attachedTo ?? null;
  let p = 0, t = 0, own = 0, hitting = 0;
  const kws = new Set<string>();
  // What it gives its wearer to do as it attacks or connects; and whether that counts the others who wear one.
  const given = list.flatMap((a) => (a.kind === 'static' && a.effect.kind === 'grant_all' && a.effect.what.quantifier === 'equipped' ? (a.effect.abilities ?? []) as Ability[] : []));
  const onSwing = given.flatMap((a) => (a.kind === 'triggered' && /^(attacks|deals_combat_damage)/.test(a.event.on) ? [a.effects] : []));
  const mate = JSON.stringify(onSwing).includes('"attachedWith"');
  const alike = (i: string) => cx.view.cards[i]?.defId === cx.view.cards[eq]?.defId;
  const wears = (i: string) => cx.mine.some((e) => (e !== eq || another) && alike(e) && cx.view.cards[e].attachedTo === i);
  const swingWorth = (i: string, n: number) => onSwing.reduce((sum, e) => { const l = counted(e, n); return sum + (l.length ? Math.max(0, cx.worth(l, i, i)) : 0); }, 0);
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
    if (onSwing.length) {
      const others = mate ? cx.mine.filter((j) => j !== i && isCreature(cx, j) && wears(j)) : [];
      if (swings) n += swingWorth(i, others.length);
      // The others count one more with it on a creature that had none; a second one on the same creature adds nobody.
      if (early && mate && !wears(i)) n += others.filter((j) => cx.ready(j)).reduce((sum, j) => sum + swingWorth(j, others.length) - swingWorth(j, others.length - 1), 0);
      // The first of a pair: only with a second one, and a second attacker for it.
      if (swings && mate && !others.length && cx.mine.some((e) => e !== eq && alike(e) && !cx.view.cards[e].attachedTo) && cx.mine.some((j) => j !== i && isCreature(cx, j) && cx.ready(j))) n += 0.5 * swingWorth(i, 1);
    }
    // (What it does isn't known: on somebody, the best of them.)
    if (!p && !t && !kws.size && !own && !hitting && !given.length) n += 1 + 0.02 * cx.threat(i);
    // The one that dies first keeps its card drawing.
    // (Sacrificed at the end of the turn in any case: all of it, for certain.)
    if (own > 0) n += leaving(cx, i) === 'gone' ? own : own * (0.35 - 0.02 * Math.min(10, cx.threat(i)));
    return n;
  };
  const now = at && cx.view.cards[at]?.controller === cx.seat && isCreature(cx, at) ? onIt(at) : 0;
  const does = (i: string): Wear['now'] => (own > 0 || (cx.chars(i)?.toughness ?? 1) + t <= 0 ? 'death' : early && !has(cx, i, 'defender') && (cx.ready(i) || (kws.has('haste') && sick(i) && !cx.view.cards[i]?.tapped)) ? 'attack' : null);
  return cx.mine.filter((i) => i !== at && i !== eq && isCreature(cx, i)).map((i) => ({ iid: i, gain: onIt(i) - now, now: does(i) })).sort((a, b) => b.gain - a.gain);
}

// ── Copies ──

/** The best thing to make a token copy of, and what the copy is worth: its enters triggers, its attack this turn (haste), its body if it stays. */
export function bestCopy(cx: EngineCx, of: ObjectSpec, source: string, o: { haste: boolean; stays: boolean; canSwing: boolean; keepsLegend?: boolean; fresh: (iid: string) => number; evades: (iid: string) => boolean; sick: (iid: string) => boolean }): { iid: string; worth: number } | null {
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
    // Equipment: what its best wearer makes of one more, nothing with nobody to wear it.
    } else if (!legend && o.stays) n += /\bEquipment\b/.test(ch.typeLine) ? Math.max(0, bestWearer(cx, i, o.canSwing, o.sick, true)[0]?.gain ?? 0) : cx.threat(i);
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

// ── Endless mana: a mana maker, what untaps it for less than it makes, and what the mana then wins ──

/** One ability paid with mana (and {T}) alone. */
interface Tool { iid: string; index: number; mana: string; cost: number; taps: boolean; effects: Effect[] }
export interface ManaLoop {
  maker: { iid: string; index: number }; makes: number; colours: Set<string>;
  untap: Tool; /** What untaps the untapper, when it taps itself for it. */ reset: Tool | null;
  /** Mana gained each time round, and what it takes from elsewhere to begin. */
  net: number; start: number;
}
/** What the mana is for: a use paid `times` times (with a way to untap it again when it taps), or the cards in hand. */
export interface LoopUse { kind: 'attack' | 'drain' | 'draw' | 'cast'; tool: Tool | null; reset: Tool | null; times: number; goal: number; why: string }

/**
 * The most mana a loop makes, and the most times it goes round, for one use: long for one that wins, short for one that
 * only brings cards or mana (the others at the table watch every round).
 */
const MOST_MANA = 160, MOST_ROUNDS = 60, MOST_QUIET = 12;
/** Steps of loops in one turn after which only one that wins begins. */
export const QUIET_STEPS = 60;

const tool = (cx: EngineCx, iid: string, a: Ability, index: number): Tool | null => {
  if (a.kind !== 'activated' || a.isManaAbility || a.oncePerTurn || a.restriction || a.keyword === 'exhaust' || (a.zone ?? 'battlefield') !== 'battlefield' || !a.costs.every((c) => c.kind === 'mana' || c.kind === 'tap')) return null;
  const mana = a.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
  return /X/.test(mana) ? null : { iid, index, mana, cost: manaOf(a.costs), taps: a.costs.some((c) => c.kind === 'tap'), effects: a.effects };
};
const payableWith = (t: Tool | null, colours: Set<string>) => !t || (t.mana.match(/\{[^}]+\}/g) ?? []).every((s) => /^\{\d+\}$/.test(s) || colours.has('any') || s.slice(1, -1).split('/').some((k) => colours.has(k)));

export interface LoopCx extends EngineCx {
  /** The mana one of its abilities makes now, by colour ('any': whichever). */
  yields: (iid: string, index: number, effects: Effect[]) => { n: number; colours: string[] } | null;
  sick: (iid: string) => boolean;
  /** Refused by the engine this turn. */
  refused: (key: string) => boolean;
  /** What this many of a boost make of the attack: does it kill? */
  kills: (t: { iid: string; effects: Effect[] }, times: number) => boolean;
  /** Mana for the cards in its hand and command zone together. */
  handCost: number;
}

/** The loop that gains the most mana each time round (null: none on its side of the table). */
export function manaLoop(cx: LoopCx): ManaLoop | null {
  const tools = cx.mine.flatMap((i) => cx.abilities(i).flatMap((a, k) => { const t = tool(cx, i, a, k); return t && t.effects.length === 1 && t.effects[0].kind === 'untap' && !cx.refused(`act:${i}:${k}`) ? [t] : []; }));
  if (!tools.length) return null;
  const idle = (i: string) => isCreature(cx, i) && cx.sick(i);
  const self = (t: Tool) => (t.effects[0] as { what: ObjectSpec }).what.quantifier === 'this';
  const makers = cx.mine.flatMap((i) => (idle(i) ? [] : cx.abilities(i).flatMap((a, index) => {
    if (a.kind !== 'activated' || !a.isManaAbility || a.oncePerTurn || a.costs.length !== 1 || a.costs[0].kind !== 'tap' || cx.refused(`act:${i}:${index}`)) return [];
    const y = cx.yields(i, index, a.effects);
    return y && y.n > 1 ? [{ iid: i, index, ...y }] : [];
  })));
  let best: ManaLoop | null = null;
  for (const m of makers) for (const t of tools) {
    const what = (t.effects[0] as { what: ObjectSpec }).what;
    const reaches = self(t) ? t.iid === m.iid : /^(enchanted|equipped)$/.test(what.quantifier) ? cx.view.cards[t.iid]?.attachedTo === m.iid
      : /target$|^each$|^all$|^a$/.test(what.quantifier) && fitting(what, { ...cx, sourceIid: t.iid }).includes(m.iid);
    if (!reaches || (t.taps && (t.iid === m.iid || idle(t.iid)))) continue;
    const reset = t.taps ? tools.filter((r) => r.iid === t.iid && self(r) && !r.taps).sort((a, b) => a.cost - b.cost)[0] ?? null : null;
    if (t.taps && !reset) continue;
    const colours = new Set(m.colours), net = m.n - t.cost - (reset?.cost ?? 0);
    if (net <= 0 || !payableWith(t, colours) || !payableWith(reset, colours)) continue;
    const start = cx.view.cards[m.iid].tapped ? t.cost + (t.taps && cx.view.cards[t.iid].tapped ? reset!.cost : 0) : 0;
    if (!best || net > best.net) best = { maker: { iid: m.iid, index: m.index }, makes: m.n, colours, untap: t, reset, net, start };
  }
  return best;
}

/** Would this creature be given up again and again for nothing (it comes back as good as it was, 603.6), to something that takes their life or library, or draws? */
export function deathLoop(cx: EngineCx, iid: string, upCost: (iid: string) => number | null): boolean {
  const outlet = cx.mine.some((s) => s !== iid && cx.abilities(s).some((a) => a.kind === 'activated' && !a.isManaAbility && !a.oncePerTurn && a.costs.length === 1 && !!sacCost(a.costs)
    && flat(a.effects).some((e) => (e.kind === 'draw' && (e.who ?? 'you') === 'you') || ((e.kind === 'mill' || e.kind === 'lose_life' || e.kind === 'damage') && (e as { who?: unknown }).who !== 'you' && (e as { to?: unknown }).to !== 'you'))
    && fitting({ ...sacCost(a.costs)!.what, controller: 'you' } as ObjectSpec, { ...cx, sourceIid: s }).includes(iid)));
  return outlet && comesBack(cx, iid, upCost);
}

/** The best thing to do with a loop's mana now; null when nothing on the table or in hand has a use for it. */
export function loopUse(cx: LoopCx, loop: ManaLoop, early: boolean): LoopUse | null {
  const foes = cx.view.players.filter((p) => p.seat !== cx.seat && !p.lost), me = cx.view.players[cx.seat];
  const library = me.zones.library.length;
  let draws: LoopUse | null = null;
  const quiet = MOST_QUIET * loop.net;
  const fits = (n: number) => n <= MOST_MANA && n / loop.net <= MOST_ROUNDS;
  let attack: LoopUse | null = null;
  for (const iid of cx.mine) for (const [index, a] of cx.abilities(iid).entries()) {
    const t = tool(cx, iid, a, index);
    if (!t || cx.refused(`act:${iid}:${index}`) || !payableWith(t, loop.colours) || (t.taps && isCreature(cx, iid) && cx.sick(iid))) continue;
    // (One that taps itself needs its own way to untap.)
    const reset = t.taps ? cx.abilities(iid).flatMap((r, k) => { const u = tool(cx, iid, r, k); return u && !u.taps && u.effects.length === 1 && u.effects[0].kind === 'untap' && (u.effects[0] as { what: ObjectSpec }).what.quantifier === 'this' && payableWith(u, loop.colours) ? [u] : []; })[0] ?? null : null;
    if (t.taps && !reset) continue;
    const each = t.cost + (reset?.cost ?? 0);
    const use = (kind: LoopUse['kind'], times: number, why: string): LoopUse | null => (fits(times * each) ? { kind, tool: t, reset, times, goal: times * each, why } : null);
    // Life taken from them, as often as it needs.
    const hits = a.kind === 'activated' ? faceDamage(a.effects, { ...cx, sourceIid: iid }) : 0;
    if (hits > 0) {
      const all = flat(t.effects).some((e) => /each_opponent|each_player/.test(String((e as { who?: unknown }).who ?? (e as { to?: unknown }).to)));
      const lives = foes.map((p) => Math.ceil(p.life / hits));
      const u = use('drain', all ? Math.max(...lives) : lives.reduce((x, y) => x + y, 0), 'it takes all their life') ?? use('drain', Math.min(...lives), 'it takes all the life of one of them');
      if (u) return u;
    }
    // A boost for the attack, as often as makes it kill.
    if (early && !attack && !t.taps && boostOf(t.effects, { ...cx, sourceIid: iid })) {
      for (const n of [1, 2, 3, 4, 5, 6, 8, 10, 13, 16, 20, 26]) {
        if (!fits(n * each)) break;
        if (cx.kills(t, n)) { attack = use('attack', n, 'the attack kills'); break; }
      }
    }
    if (!draws && t.effects.length === 1 && t.effects[0].kind === 'draw' && (t.effects[0].who ?? 'you') === 'you') {
      const k = Math.max(1, amountNow(t.effects[0].amount, cx) ?? 1), n = Math.min(Math.floor(Math.min(12 - me.zones.hand.length, library - 8) / k), Math.floor(quiet / each));
      if (n > 0) { draws = use('draw', n, 'cards'); if (draws) draws.goal = Math.max(draws.goal, Math.min(draws.goal + 14, quiet)); }
    }
  }
  if (attack || draws) return attack ?? draws;
  // Everything in hand at once.
  return cx.handCost > cx.mana && cx.handCost <= quiet && fits(cx.handCost) ? { kind: 'cast', tool: null, reset: null, times: 0, goal: cx.handCost, why: 'the cards in hand' } : null;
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
