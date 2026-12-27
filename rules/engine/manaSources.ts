/**
 * What a player could make mana with right now: one finder for the pay sheet, the engine and the computer.
 *
 * `strictSources`: the permanents the engine can tap by itself to pay a cost ({T} abilities, and ones that
 * also sacrifice their own source). `manaCover` answers "can this player pay this mana cost?" with three
 * answers, because the strict list is not everything a player can do (118.3 forbids paying what you can't
 * pay; it never lets the engine refuse a payment it merely can't see):
 *   covered   the floating mana and those sources pay it: the sheet can do it by itself;
 *   unsure    they don't, but another mana ability (or a card the engine can't read) might: ask;
 *   no        nothing else could make mana: not offered (608.2d).
 */
import type { SeatId, ZoneId } from '@/game/types';
import type { Ability, Cost } from '../behaviour/types';
import { charsFor, summoningSick, type CharsOf } from './characteristics';
import { withAllGranted } from './keywordAbilities';
import { abilityMana, manaFromTapping, manaUsableFor, manaYields, spendOrder, tiedMayPay, yieldColours, type PayFor } from './manaBoost';
import { CREATURE_LAND_RANK, SMALL_CREATURE_LAND_RANK, USED_UP_RANK, costTotal, matchUnits, parseCost, payLots, poolTotal, poolUnits, sourcesCover, withSnow, suggestSources, unitsOf, type CostParts, type ManaPool, type ManaSource, type ManaUnit, type TiedMana } from './mana';
import { activateVerdict, activatesAsThoughHaste } from './restrictions';
import type { BehaviourOf, EngineView } from './run';
import { withGrantedAbilities } from './statics';
import { activationProblem } from './timing';

type Activated = Extract<Ability, { kind: 'activated' }>;

/** The steps of a turn before attackers are declared. */
const BEFORE_ATTACK = new Set(['untap', 'upkeep', 'draw', 'main1', 'beginning_of_combat']);

/**
 * How little its player wants this permanent tapped for mana: the one order every automatic choice of mana follows (the
 * pay sheet, the engine, the Mana sheet, the computer), lowest first.
 *   0      a plain land; up to 1: one with a {T} ability besides mana, one that can become a creature, mana that costs something more
 *   1      a creature or artifact that stays
 *   2      a token that stays
 * and, each used only for what nothing before it can pay (mana.ts, sparing):
 *   5+     a land that is a creature now, types read as they are, that loses little: no counters, not attacking, and
 *          summoning sick or with 1 power or less (a Forest with Life and Limb)
 *   8      one used up for good (a Treasure: anything sacrificed or exiled for its mana)
 *   10+    any other creature-land (an earthbent one). Last of them, one that attacks or could still attack this turn, and
 *          one with counters; between equals, the smaller.
 */
export function tapReluctance(view: EngineView, chars: CharsOf, iid: string, a: Activated, abilities: readonly Ability[]): number {
  const c = view.table.cards[iid];
  const now = chars(iid);
  const types = (now?.typeLine ?? view.table.defs[c?.defId]?.typeLine ?? '').split(' — ')[0];
  const land = /\bLand\b/i.test(types);
  const more = a.effects.every((e) => e.kind === 'add_mana') ? 0 : 0.25;
  const gone = a.costs.some((x) => x.kind === 'sacrifice' || x.kind === 'exile');
  if (land && /\bCreature\b/i.test(types)) {
    const t = view.table;
    const attacks = !!view.overlay.combat?.attackers.some((x) => x.iid === iid)
      || (t.activeSeat === c.controller && BEFORE_ATTACK.has(t.step ?? '') && !now?.keywords.includes('defender') && !summoningSick(view, chars, iid));
    const counters = Object.values(c.counters).some((n) => (n ?? 0) > 0);
    const power = Math.min(Math.max(now?.power ?? 0, 0), 99);
    if (!counters && !view.overlay.combat?.attackers.some((x) => x.iid === iid) && !gone && (power <= 1 || summoningSick(view, chars, iid))) return SMALL_CREATURE_LAND_RANK + more + power / 100;
    return CREATURE_LAND_RANK + (attacks ? 4 : 0) + (counters ? 2 : 0) + more + power / 100;
  }
  if (gone) return USED_UP_RANK + more;
  if (land) {
    const busy = abilities.some((x) => x.kind === 'activated' && (x.zone ?? 'battlefield') === 'battlefield'
      && ((!x.isManaAbility && x.costs.some((y) => y.kind === 'tap')) || x.effects.some((e) => e.kind === 'becomes' && e.what.quantifier === 'this')));
    return (busy ? 0.5 : 0) + more;
  }
  return (c?.isToken ? 2 : 1) + more;
}

/**
 * A Gold token's kind of mana: "sacrifice this" and nothing else, on a permanent that isn't a creature (one that could
 * still attack or block is its player's own choice to give up).
 */
export const onlySacrifice = (a: Activated, chars: CharsOf, iid: string) => a.costs.length === 1 && a.costs[0].kind === 'sacrifice' && a.costs[0].what.quantifier === 'this'
  && !/\bCreature\b/i.test(chars(iid)?.typeLine ?? 'Creature');

/** A mana ability the engine can use by itself: {T}, and at most "sacrifice this" besides. */
const simple = (a: Activated) => a.isManaAbility && a.costs.some((x) => x.kind === 'tap')
  && a.costs.every((x) => x.kind === 'tap' || (x.kind === 'sacrifice' && x.what.quantifier === 'this'));

/** Every ability of these permanents of this seat that the engine can tap for mana now, several per permanent (a pain land's two). */
function allSources(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, payFor: PayFor | undefined, skip: (iid: string) => boolean): ManaSource[] {
  const out: ManaSource[] = [];
  const chars = charsFor(view, behaviourOf);
  for (const iid of view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = view.table.cards[iid];
    if (!c || c.controller !== seat || c.tapped || skip(iid)) continue;
    // 302.6: a summoning-sick creature (Llanowar Elves cast this turn) isn't a mana source yet.
    if (summoningSick(view, chars, iid) && !activatesAsThoughHaste(view, behaviourOf, iid)) continue;
    // "Its activated abilities can't be activated", "your opponents can't activate abilities … during your turn": not a source now.
    if (activateVerdict(view, behaviourOf, seat, iid).refuse) continue;
    // Its own mana abilities and granted ones (Goldspan's Treasures make two).
    const b = withGrantedAbilities(view, behaviourOf, iid, behaviourOf(c.copyOf ?? c.defId));
    (b?.faces[c.faceIndex]?.abilities ?? []).forEach((a, index) => {
      if (a.kind !== 'activated' || !(simple(a) || (a.isManaAbility && onlySacrifice(a, chars, iid)))) return;
      // 602.5b: "Activate only if you control five or more lands", "only once each turn": not a source while that doesn't hold.
      if (activationProblem(view, behaviourOf, seat, iid, c.faceIndex, index, a, b?.name)) return;
      // 106.6: mana that may only be spent on something else isn't a source for this cost.
      if (!manaUsableFor(view, behaviourOf, seat, iid, a.effects, payFor)) return;
      // Counted on the table as it is ("{G} for each Elf you control": Elvish Archdruid makes 5 with 5 Elves).
      const printed = abilityMana(view, behaviourOf, seat, iid, a.effects);
      if (!printed || !poolTotal(printed)) return;
      // What it really makes for this seat (Mirari's Wake +1 for a land, Nyxbloom ×3), so the sheet counts it.
      const tapped = manaFromTapping(view, behaviourOf, seat, iid, printed);
      const makes = tapped.pools[String(seat)] ?? printed;
      // The colours it can be tapped for (a dual, any colour, the commander's identity, what an opponent's lands could make).
      const yields = manaYields(view, behaviourOf, seat, iid, a.effects);
      let options = yieldColours(yields);
      // Fixed mana, and more "of any type that land produced" (Zendikar Resurgent on a Gruul Turf): that part is one of those types.
      const open = tapped.choose.filter((x) => x.seat === seat);
      if (!options.length && open.length && open.reduce((n, x) => n + x.n, 0) === (makes.any ?? 0)) options = [...new Set(open.flatMap((x) => x.among))];
      // A dual land with Mirari's Wake: both mana are of the one type it made ({G}{G} or {W}{W}).
      const each = options.length > 1 && (makes.any ?? 0) > 1 && !open.length ? options.map((k) => [k, manaFromTapping(view, behaviourOf, seat, iid, Object.fromEntries(Object.entries(printed).map(([x, n]) => [x === 'any' ? k : x, n])) as ManaPool)] as const) : [];
      const alike = yields?.length === 1 && 'oneOf' in yields[0].made && each.length && each.every(([, m]) => !m.choose.length && !m.pools[String(seat)]?.any) ? Object.fromEntries(each.map(([k, m]) => [k, m.pools[String(seat)]])) : undefined;
      const snow = /\bSnow\b/.test((chars(iid)?.typeLine ?? '').split(' — ')[0]) ? { snow: Math.min(poolTotal(makes), poolTotal(printed) * tapped.factor) } : {};
      out.push({ iid, index, makes, ...snow, ...(options.length ? { options } : {}), ...(alike ? { alike } : {}), rank: tapReluctance(view, chars, iid, a, b!.faces[c.faceIndex].abilities) });
    });
  }
  return out;
}

/** One source per permanent: the ability that makes the most (the first of those). */
function onePerPermanent(all: ManaSource[], better: (a: ManaSource, b: ManaSource) => boolean): ManaSource[] {
  const out: ManaSource[] = [];
  for (const s of all) {
    const had = out.findIndex((x) => x.iid === s.iid);
    if (had < 0) out.push(s);
    else if (better(s, out[had])) out[had] = s;
  }
  return out;
}

/** The permanents of this seat the engine can tap to pay a cost, one ability each (the one that makes the most). */
export function strictSources(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, o: { exclude?: readonly string[]; payFor?: PayFor } = {}): ManaSource[] {
  return onePerPermanent(allSources(view, behaviourOf, seat, o.payFor, (x) => !!o.exclude?.includes(x)), (a, b) => poolTotal(a.makes) > poolTotal(b.makes));
}

/**
 * 305.6, 305.7: a permanent with several mana abilities (a Forest that is every basic land type has five) can pay any of
 * the colours they make, one of them each time it is tapped. Which ability each permanent uses so that together they pay
 * this cost, by matching the cost's symbols to permanents; null when no such choice pays it. Permanents worth keeping
 * (tapReluctance: a Treasure, a creature-land) are matched only when the others can't do it alone. One whose abilities
 * make different amounts keeps the ability that makes the most.
 */
function settledAbilities(all: ManaSource[], plain: ManaSource[], parts: CostParts, pool: ManaPool | undefined): ManaSource[] | null {
  const floating = poolUnits(pool);
  const colours = (s: ManaSource) => unitsOf(s).flat();
  const of = plain.map((s) => {
    const mine = all.filter((x) => x.iid === s.iid);
    return mine.length > 1 && mine.every((x) => poolTotal(x.makes) === 1) ? mine : [s];
  });
  for (const most of [SMALL_CREATURE_LAND_RANK, USED_UP_RANK, CREATURE_LAND_RANK, Infinity]) {
    const now = plain.map((_, k) => k).filter((k) => Math.min(...of[k].map((x) => x.rank)) < most);
    const units = now.flatMap((k) => (of[k].length > 1 ? [{ k, unit: [...new Set(of[k].flatMap(colours))] }] : unitsOf(of[k][0]).map((unit) => ({ k, unit }))));
    const picked = matchUnits([...floating, ...units.map((u) => u.unit)], parts).slice(floating.length);
    const choice = [...plain];
    units.forEach((u, j) => {
      const c = picked[j];
      if (c && of[u.k].length > 1) choice[u.k] = of[u.k].find((s) => colours(s).includes(c)) ?? of[u.k].find((s) => c !== 'C' && colours(s).includes('any')) ?? choice[u.k];
    });
    if (sourcesCover(pool, parts, now.map((k) => choice[k]))) return choice;
  }
  return null;
}

/**
 * The same for one cost: when a permanent's biggest ability can't pay it (a pain land's {C} for a {G} cost), the
 * ability of it that makes a colour the cost names is the one listed instead.
 */
export function sourcesFor(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, parts: CostParts, pool: ManaPool | undefined, o: { exclude?: readonly string[]; payFor?: PayFor } = {}): ManaSource[] {
  const all = allSources(view, behaviourOf, seat, o.payFor, (x) => !!o.exclude?.includes(x));
  const plain = onePerPermanent(all, (a, b) => poolTotal(a.makes) > poolTotal(b.makes));
  // (A Treasure that could pay is no reason to leave the lands' other colours out.)
  if (sourcesCover(pool, parts, plain.filter((s) => s.rank < SMALL_CREATURE_LAND_RANK))) return plain;
  const settled = settledAbilities(all, plain, parts, pool);
  if (settled) return settled;
  if (sourcesCover(pool, parts, plain)) return plain;
  const wanted = new Set([...Object.entries(parts.colored).flatMap(([k, n]) => (n ? [k] : [])), ...parts.hybrid.flat()]);
  const helps = (s: ManaSource) => Object.entries(s.makes).some(([k, n]) => !!n && (wanted.has(k) || (k === 'any' && (!s.options?.length || s.options.some((x) => wanted.has(x)))))) ? 1 : 0;
  return onePerPermanent(all, (a, b) => helps(a) > helps(b) || (helps(a) === helps(b) && poolTotal(a.makes) > poolTotal(b.makes)));
}

/** The source this permanent's ability is, when the engine can tap it for this cost now; null when it can't. */
export function usableSource(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, index: number, payFor?: PayFor): ManaSource | null {
  return allSources(view, behaviourOf, seat, payFor, (x) => x !== iid).find((s) => s.index === index) ?? null;
}

const ADDS_MANA = /\badd\b[^.]*(\{[WUBRGC]\}|\bmana\b)/i;

/** Could this ability's costs, other than its own mana, be paid now as far as the board shows? (Generous: true when unknown.) */
function mayPayCosts(view: EngineView, seat: SeatId, iid: string, costs: Cost[]): boolean {
  const c = view.table.cards[iid];
  const mine = view.table.players.flatMap((p) => p.zones.battlefield).filter((x) => view.table.cards[x]?.controller === seat);
  return costs.every((x) => {
    switch (x.kind) {
      case 'tap': return !c?.tapped;
      case 'untap': return !!c?.tapped;
      case 'pay_life': return typeof x.amount !== 'number' || view.table.players[seat].life >= x.amount;
      case 'tap_other': return mine.some((y) => y !== iid && !view.table.cards[y].tapped);
      case 'sacrifice': return x.what.quantifier === 'this' || mine.length > 0;
      case 'remove_counters': return x.from.quantifier !== 'this' || typeof x.amount !== 'number' || (x.counter === 'any' ? Object.values(c?.counters ?? {}).reduce((n, k) => n + Math.max(0, k), 0) : c?.counters[x.counter] ?? 0) >= x.amount;
      default: return true;
    }
  });
}

/** Does this card make mana from its owner's hand (Elvish Spirit Guide)? Read from its record, or its text when it has none. */
function manaFromHand(view: EngineView, behaviourOf: BehaviourOf, iid: string): boolean {
  const c = view.table.cards[iid];
  const b = c ? behaviourOf(c.defId) : null;
  if (!c) return false;
  if (b?.faces.some((f) => f.abilities.some((a) => a.kind === 'activated' && a.isManaAbility && a.zone === 'hand'))) return true;
  return /from your hand: add\b/i.test(view.table.defs[c.defId]?.oracleText ?? '');
}

/** Is there any other way this seat might make mana now, beyond what the engine taps by itself? */
export function otherManaPossible(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, strict: ManaSource[], pool: ManaPool | undefined, payFor?: PayFor): boolean {
  const p = view.table.players[seat];
  if (!p) return false;
  const chars = charsFor(view, behaviourOf);
  // Mana to start from, for an ability with a mana cost of its own (a filter land, Nykthos).
  const some = (except: string) => poolTotal(pool) > 0 || strict.some((s) => s.iid !== except);
  const possible = (iid: string, zone: ZoneId): boolean => {
    const c = view.table.cards[iid];
    const onField = zone === 'battlefield';
    const own = c.faceDown && onField ? null : behaviourOf(c.copyOf ?? c.defId);
    const b = onField ? withAllGranted(view, behaviourOf, iid, own) : own;
    const face = b?.faces[c.faceIndex] ? c.faceIndex : 0;
    const abilities = b?.faces[face]?.abilities ?? [];
    if (onField && activateVerdict(view, behaviourOf, seat, iid).refuse) return false;
    const sick = onField && summoningSick(view, chars, iid) && !activatesAsThoughHaste(view, behaviourOf, iid);
    const found = abilities.some((a, index) => {
      if (a.kind !== 'activated' || !a.isManaAbility || (a.zone ?? 'battlefield') !== zone) return false;
      if (sick && a.costs.some((x) => x.kind === 'tap' || x.kind === 'untap')) return false;
      if (onField && (simple(a) || onlySacrifice(a, chars, iid)) && strict.some((s) => s.iid === iid)) return false; // already counted
      if (activationProblem(view, behaviourOf, seat, iid, face, index, a, b?.name)) return false;
      if (!manaUsableFor(view, behaviourOf, seat, iid, a.effects, payFor)) return false;
      const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
      if (mana && costTotal(parseCost(mana)) && !some(iid)) return false;
      if (!mayPayCosts(view, seat, iid, a.costs)) return false;
      // One the engine taps by itself and knows makes nothing now (Archdruid with no Elf) is no source; one it can't count may be.
      const made = simple(a) ? abilityMana(view, behaviourOf, seat, iid, a.effects) : null;
      return !made || poolTotal(made) > 0;
    });
    if (found) return true;
    // A card the engine can't read (fully) whose words add mana: the player knows better.
    if (c.tapped || sick || c.faceDown || (onField && chars(iid)?.noAbilities)) return false;
    const def = view.table.defs[c.copyOf ?? c.defId];
    const text = def?.faces?.[c.faceIndex]?.oracleText ?? def?.oracleText ?? '';
    return onField && ADDS_MANA.test(text) && (!b || JSON.stringify(b.faces[face] ?? null).includes('"unparsed"')) && !strict.some((s) => s.iid === iid);
  };
  if (view.table.players.flatMap((x) => x.zones.battlefield).some((iid) => view.table.cards[iid]?.controller === seat && possible(iid, 'battlefield'))) return true;
  if (p.zones.graveyard.some((iid) => possible(iid, 'graveyard'))) return true;
  // From the hand (Elvish Spirit Guide). Whether the player is asked must not tell the table what is in their hand:
  // with any card in hand, they are asked whenever a card like that is in their hand OR their library, so being asked
  // says nothing about the hand.
  return p.zones.hand.length > 0 && [...p.zones.hand, ...p.zones.library].some((iid) => view.table.cards[iid]?.owner === seat && manaFromHand(view, behaviourOf, iid));
}

/** What a cost still needs after the floating mana that may only pay for certain things; `ask` when only the player knows whether some may pay. */
export function afterTiedMana(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, tied: readonly TiedMana[], parts: CostParts, payFor?: PayFor, others: ManaUnit[] = []): { parts: CostParts; ask: boolean } {
  tied = spendOrder(tied);
  const says = tied.map((t) => tiedMayPay(view, behaviourOf, t, seat, payFor));
  // As the engine pays (601.2h): it goes first, on the symbols the other mana can't pay.
  const rest = payLots(tied.filter((_, k) => says[k] === true).map((t) => withSnow(t.mana, t.snow)!), parts, others).rest;
  return { parts: rest, ask: says.includes(null) };
}

/** A cost without the Phyrexian symbols this much life could pay instead (107.4f: 2 life each). */
export function withoutPhyrexian(parts: CostParts, life: number): CostParts {
  let left = Math.max(0, Math.floor(life / 2));
  return { ...parts, hybrid: parts.hybrid.filter((h) => !h.includes('life') || left-- <= 0) };
}

export interface ManaHave { pool?: ManaPool; tied?: readonly TiedMana[] }

/** The sources to tap for this cost, floating mana first ([]: the floating mana does it); null when the engine can't cover it by itself. */
export function autoPayment(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, parts: CostParts, have: ManaHave, o: { exclude?: readonly string[]; payFor?: PayFor; life?: number } = {}): ManaSource[] | null {
  const others = [...poolUnits(have.pool), ...strictSources(view, behaviourOf, seat, o).flatMap(unitsOf)];
  const left = afterTiedMana(view, behaviourOf, seat, have.tied ?? [], parts, o.payFor, others).parts;
  for (const need of left.hybrid.some((h) => h.includes('life')) && o.life !== undefined ? [left, withoutPhyrexian(left, o.life)] : [left]) {
    if (!costTotal(need)) return [];
    const got = suggestSources(have.pool, need, sourcesFor(view, behaviourOf, seat, need, have.pool, o));
    if (got) return got;
  }
  return null;
}

/** Can this seat pay this mana cost now (118.3)? See the file's head for the three answers. {X} counts as 0 (107.3f). */
export function manaCover(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, cost: string, have: ManaHave, o: { exclude?: readonly string[]; payFor?: PayFor; life?: number } = {}): 'covered' | 'unsure' | 'no' {
  return coverOf(view, behaviourOf, seat, parseCost(cost), have, o);
}

/** The same for a cost already worked out (after what changes it, 601.2f). */
export function coverOf(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, parts: CostParts, have: ManaHave, o: { exclude?: readonly string[]; payFor?: PayFor; life?: number } = {}): 'covered' | 'unsure' | 'no' {
  if (autoPayment(view, behaviourOf, seat, parts, have, o)) return 'covered';
  if (afterTiedMana(view, behaviourOf, seat, have.tied ?? [], parts, o.payFor).ask) return 'unsure';
  return otherManaPossible(view, behaviourOf, seat, strictSources(view, behaviourOf, seat, o), have.pool, o.payFor) ? 'unsure' : 'no';
}
