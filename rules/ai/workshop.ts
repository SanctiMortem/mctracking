/**
 * What the computer could do with its engines in a main phase: every ability that gives something up, makes or copies a
 * token, moves an Equipment, turns a card up, takes a land, brings a commander back or untaps a land, each with what it is
 * worth now (engines.ts). The player (rules/ai/player.ts) chooses among them and its spells; nothing here changes anything.
 */
import { defManaValue } from '@/rules/engine/halves';
import type { Ability, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { ManaSource } from '@/rules/engine/mana';
import type { CharsOf } from '@/rules/engine/characteristics';
import { LETHAL, type Fighter } from './combat';
import { bestCopy, bestFood, bestWearer, deathsWorth, endgame, forVictim, isCreature, landImportance, landLine, lossOf, sacCost, tokenDeath, wayToDie, type EngineCx } from './engines';
import { boosted, boostOf, knownCombat } from './tricks';
import { fitting, flat, withX } from './worth';

export type Pay = { sources: { iid: string; index: number }[] } | 'none';
type Activated = Extract<Ability, { kind: 'activated' }>;

export interface Play {
  key: string;
  up?: boolean;
  iid: string;
  index: number;
  x?: number;
  pay: Pay;
  mana: number;
  worth: number;
  why: string;
  /** What the cost gives up, and what the target or choice should be. */
  food?: string;
  aim?: string;
  /** Equipment: what moving it does this turn (engines.ts); null: nothing yet. */
  now?: 'death' | 'attack' | null;
}

/** What the player lends: its readings of the table. */
export interface Host extends EngineCx {
  early: boolean;
  pay: (iid: string, mana: string, x?: number) => Pay | null;
  total: (mana: string) => number;
  /** Not now: refused, or used this turn and nothing gained since. */
  spent: (key: string) => boolean;
  /** The engine would take it now (timing and targets). */
  legal: (iid: string, index: number) => boolean;
  skip: (iid: string, a: Activated) => boolean;
  /** Why these effects would do nothing good. */
  idle: (effects: Effect[], iid: string, costs?: readonly Cost[]) => string | null;
  sick: (iid: string) => boolean;
  /** Its {T} abilities can't be used yet (sick, and nothing lets it use them all the same). */
  cantTap: (iid: string) => boolean;
  /** The engine refused it this turn. */
  refused: (key: string) => boolean;
  /** The card in hand it would miss least for a discard cost, and how much; and the mana value it can cast by next turn. */
  discards: (what: ObjectSpec | undefined) => { iid: string; keep: number } | null;
  wants: number;
  evades: (iid: string) => boolean;
  /** What a creature that entered this turn brings when it connects. */
  fresh: (iid: string) => number;
  /** What turning this face-down card up costs, in mana; null: it can't be. */
  up: (iid: string) => string | null;
  /** The abilities printed on its own face-down card. */
  own: (iid: string) => Ability[];
  name: (iid: string) => string;
  note: (key: string, verb: string, iid: string, why?: string, value?: number) => void;
  /** The best card this much more mana would let it cast, less what it can cast without; and the mana its abilities make. */
  unlocks: (extra: ManaSource[], /** What is paid and tapped for that extra mana first. */ first?: { iid: string; mana: string }) => { name: string; gain: number } | null;
  makes: (iid: string, index: number, effects: Effect[]) => ManaSource | null;
  /** Its tapped lands' best mana, by land. */
  landMana: (iid: string) => ManaSource | null;
  /** Its commander in the command zone could be cast from the hand with the mana left without this land, and not (or for 4 more) from there. */
  commanderHome: (without: string) => { name: string; gain: number } | null;
}

const MANA = 0.3;
const manaCost = (a: Activated) => a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
const taps = (a: Activated) => a.costs.some((x) => x.kind === 'tap');
const only = (a: Activated, kinds: string[]) => a.costs.every((x) => kinds.includes(x.kind));

export function plays(h: Host): Play[] {
  const out: Play[] = [];
  const upCost = (i: string) => { const u = h.up(i); return u === null ? null : h.total(u); };
  const usable = (iid: string, a: Activated) => !(taps(a) && (h.view.cards[iid]?.tapped || (isCreature(h, iid) && h.cantTap(iid))));
  for (const iid of h.mine) {
    const c = h.view.cards[iid];
    if (!c) continue;
    if (c.faceDown) { const p = turnUp(h, iid); if (p) out.push(p); continue; }
    h.abilities(iid).forEach((a, index) => {
      const key = `act:${iid}:${index}`;
      const word = a.kind === 'keyword' && a.name.toLowerCase() === 'equip';
      if ((!word && a.kind !== 'activated') || h.spent(key)) return;
      if (a.kind === 'activated' && ((a.zone ?? 'battlefield') !== 'battlefield' || !usable(iid, a) || h.skip(iid, a))) return;
      const add = (p: Omit<Play, 'key' | 'iid' | 'index' | 'pay' | 'mana'> & { mana?: string }, least = 0.5, price = MANA) => {
        const mana = p.mana ?? (a.kind === 'activated' ? manaCost(a) : a.kind === 'keyword' ? a.param ?? '' : '');
        const pay = h.pay(iid, mana, p.x);
        if (pay === null) { h.note(key, 'activate', iid, "can't pay"); return; }
        const n = h.total(mana.replace(/\{X\}/g, '')) + (p.x ?? 0);
        const worth = p.worth - price * n;
        h.note(key, 'activate', iid, worth > least ? undefined : 'it costs more than it brings', worth);
        if (worth > least && h.legal(iid, index)) out.push({ ...p, key, iid, index, pay, mana: n, worth });
      };
      // Equipment: on the creature it does most for.
      if (word || (a.kind === 'activated' && (a.keyword === 'equip' || a.keyword === 'reconfigure'))) {
        // (Reconfigure, 702.151: attached, it is no creature itself; it comes off only by hand.)
        const own = a.kind === 'activated' && a.keyword === 'reconfigure';
        if (own && (c.attachedTo || !a.effects.some((e) => e.kind === 'attach'))) return;
        // (An Equipment that is a creature now can't be attached to anything, 301.5c.)
        if (!own && isCreature(h, iid)) return;
        const best = bestWearer(h, iid, h.early, h.sick)[0];
        if (best && own) best.gain -= 0.6 * h.threat(iid) + swing(h, iid);
        if (best) add({ worth: best.gain, why: `equip ${h.name(iid)} to ${h.name(best.iid)}`, aim: best.iid, now: best.now }, 0.1, 0.1);
        return;
      }
      if (a.kind !== 'activated') return;
      const p = use(h, iid, a, index, upCost, (s, x) => usable(s, x) && !h.spent(`act:${s}:${h.abilities(s).indexOf(x)}`));
      if (p?.tap) out.push({ key: `act:${p.tap.iid}:${p.tap.index}`, iid: p.tap.iid, index: p.tap.index, pay: 'none', mana: 0, worth: p.worth, why: p.why });
      else if (p) add(p, p.food ? 0.1 : 0.5);
    });
  }
  return out.sort((a, b) => b.worth - a.worth);
}

/** Its own face-down card turned up: the trigger and the body it becomes, less the 2/2 (or the land) it is. */
function turnUp(h: Host, iid: string): Play | null {
  const key = `up:${iid}`;
  const cost = h.up(iid);
  if (cost === null || h.spent(key)) return null;
  const pay = h.pay(iid, cost);
  const c = h.view.cards[iid], def = h.view.defs[c.defId];
  if (pay === null || !def) return null;
  const own = h.own(iid);
  const shown = own.reduce((n, a) => n + (a.kind === 'triggered' && a.event.on === 'turned_face_up' ? Math.max(0, h.worth(a.effects, iid, iid)) : 0), 0);
  const creature = /\bCreature\b/i.test(def.typeLine ?? '');
  const body = (defManaValue(def) ?? 0) + (creature ? (Number(def.power) || 0) + (Number(def.toughness) || 0) : 0);
  const land = landLine(h.chars(iid)?.typeLine);
  // A land gives up its mana, a 2/2 its attack; what is under it does as much once it is shown.
  const now = land ? (c.tapped ? 2 : 3.5) : Math.max(0, h.chars(iid)?.power ?? 2) + Math.max(0, h.chars(iid)?.toughness ?? 2);
  const mana = h.total(cost);
  const worth = shown + body - now - MANA * mana;
  h.note(key, 'turn up', iid, worth > 0.5 ? undefined : 'not worth its cost yet', worth);
  return worth > 0.5 ? { key, up: true, iid, index: -1, pay, mana, worth, why: `turn ${h.name(iid)} face up for ${cost}` } : null;
}

type Use = { /** This land's mana ability instead, for now. */ tap?: { iid: string; index: number }; worth: number; why: string; x?: number; food?: string; aim?: string };

function use(h: Host, iid: string, a: Activated, index: number, upCost: (i: string) => number | null, usable: (i: string, a: Activated) => boolean): Use | null {
  const name = h.name(iid);
  const selfSac = a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this');
  // Something of its own given up to it.
  if (sacCost(a.costs)) {
    if (selfSac || !only(a, ['mana', 'tap', 'sacrifice'])) return null;
    if (a.isManaAbility) {
      const food = bestFood(h, { costs: a.costs, effects: [] }, iid, upCost);
      if (!food) return null;
      const extra = h.makes(iid, index, a.effects);
      const buys = food.net <= 0.5 && extra ? h.unlocks([extra]) : null;
      // (A land given up is tapped for its own mana first: that mana waits in the pool.)
      const own = buys && !h.view.cards[food.iid].tapped && landLine(h.chars(food.iid)?.typeLine) ? h.landMana(food.iid) : null;
      if (buys && own && buys.gain + food.net > 2) return { worth: food.net + buys.gain, why: `tap ${h.name(food.iid)}, then give it up to ${name} for the mana of ${buys.name}`, tap: { iid: food.iid, index: own.index } };
      return { worth: food.net + (buys && buys.gain + food.net > 2 ? buys.gain : 0), why: `give up ${h.name(food.iid)} to ${name}${buys ? ` for the mana of ${buys.name}` : ''}`, food: food.iid };
    }
    // A copy to make: worth what that copy does (one that goes at the end of the turn, nothing after the attack but its entering).
    const copy = /\{X\}/.test(manaCost(a)) ? undefined : copyWorth(h, iid, a);
    if (copy !== undefined) {
      const food = bestFood(h, { costs: a.costs, effects: [] }, iid, upCost);
      if (food && copy && copy.iid !== food.iid && copy.worth > 0) return { worth: food.worth + copy.worth, why: `give up ${h.name(food.iid)} to ${name}: a copy of ${h.name(copy.iid)}`, food: food.iid, aim: copy.iid };
      return food && food.net > 0 ? { worth: food.net, why: `give up ${h.name(food.iid)} to ${name}`, food: food.iid } : null;
    }
    const idle = h.idle(a.effects, iid, a.costs);
    const food = bestFood(h, { costs: a.costs, effects: idle ? [] : a.effects }, iid, upCost);
    // (A land of theirs is worth what it does, not its cost: Dust Bowl, Wasteland.)
    const razes = a.effects.find((e) => e.kind === 'destroy' && e.what.quantifier === 'target' && e.what.types?.includes('land'));
    const most = razes?.kind === 'destroy' ? Math.max(0, ...fitting(razes.what, { ...h, sourceIid: iid }).filter((i) => h.view.cards[i].controller !== h.seat).map((i) => landImportance(h, i, h.abilities(i)))) - 4 : Infinity;
    return food && { worth: Math.min(food.worth, most), why: `give up ${h.name(food.iid)} to ${name}`, food: food.iid };
  }
  const flatly = flat(a.effects);
  if (selfSac) {
    if (!landLine(h.chars(iid)?.typeLine) || !only(a, ['mana', 'tap', 'sacrifice'])) return null;
    // A land of theirs that does more than this one.
    const hit = a.effects.find((e) => e.kind === 'destroy' && e.what.quantifier === 'target');
    if (hit?.kind === 'destroy' && hit.what.types?.includes('land')) {
      const gift = flatly.some((e) => e.kind === 'search_library') ? 2.5 : 0;
      const theirs = fitting(hit.what, { ...h, sourceIid: iid }).filter((i) => h.view.cards[i].controller !== h.seat && !h.chars(i)?.keywords?.includes('indestructible'))
        .map((i) => ({ i, n: landImportance(h, i, h.abilities(i)) })).sort((x, y) => y.n - x.n)[0];
      const lands = h.mine.filter((i) => landLine(h.chars(i)?.typeLine)).length;
      return theirs ? { worth: theirs.n - gift - 4 - (lands < 5 ? 1.5 : 0), why: `destroy ${h.name(theirs.i)} with ${name}`, aim: theirs.i } : null;
    }
    // The commander back to the hand when its tax has grown.
    if (a.effects.some((e) => e.kind === 'move' && e.from === 'command' && e.to === 'hand')) {
      const home = h.commanderHome(iid);
      return home && { worth: home.gain, why: `${name}: ${home.name} to my hand, without its tax` };
    }
    return null;
  }
  // A card in hand given up for another one, or for something else.
  const thrown = a.costs.filter((x): x is Extract<Cost, { kind: 'discard' }> => x.kind === 'discard');
  if (thrown.length === 1 && thrown[0].amount === 1 && thrown[0].what?.quantifier !== 'this' && only(a, ['mana', 'tap', 'discard']) && !/X/.test(manaCost(a))) {
    const give = a.isManaAbility || boostOf(a.effects, { ...h, sourceIid: iid }) || h.idle(a.effects, iid, a.costs) ? null : h.discards(thrown[0].what);
    if (!give) return null;
    // (Any creature, any card: the best one it can cast soon.)
    const got = a.effects.reduce((n, e) => n + (e.kind === 'search_library' && e.to === 'hand' && !e.what.stat && !e.what.supertypes?.length && !e.what.subtypes?.length && !e.what.types?.includes('land') ? 2 + h.wants : h.worth([e], iid, null)), 0);
    const w = got - give.keep - (taps(a) ? swing(h, iid) : 0);
    return w > 1 ? { worth: w, why: `discard ${h.name(give.iid)} to ${name}`, food: give.iid } : null;
  }
  if (!only(a, ['mana', 'tap', 'loyalty'])) return null;
  const mana = manaCost(a);
  // "Creatures you control have base power and toughness X/X" with X = 0: all of them die at once.
  const shrinks = a.effects.find((e) => e.kind === 'rule' && (e.rule as { kind?: string }).kind === 'set_pt');
  if (mana === '{X}' && shrinks?.kind === 'rule' && (shrinks.rule as { toughness?: unknown }).toughness === 'X') {
    const what = (shrinks.rule as { what?: never }).what;
    const every = a.effects.some((e) => e.kind === 'rule' && (e.rule as { subtypes?: unknown }).subtypes === 'every_creature_type');
    const all = what ? fitting(what, { ...h, sourceIid: iid }) : [];
    const plus = (i: string) => (h.view.cards[i].counters['+1/+1'] ?? 0) - (h.view.cards[i].counters['-1/-1'] ?? 0);
    const dying = all.filter((i) => h.view.cards[i].controller === h.seat && plus(i) <= 0);
    const got = deathsWorth(h, dying, every);
    return dying.length && got > 0 ? { x: 0, worth: got - dying.reduce((n, i) => n + lossOf(h, i), 0), why: `${name} with X=0: ${dying.length} of mine die` } : null;
  }
  if (/\{X\}/.test(mana)) return null;
  const best = copyWorth(h, iid, a);
  if (best !== undefined) return best && { worth: best.worth, why: `${name} copies ${h.name(best.iid)}`, aim: best.iid };
  // A land untapped for mana it has a card for.
  const untap = a.effects.length === 1 && a.effects[0].kind === 'untap' ? a.effects[0] : null;
  if (untap && taps(a) && !a.isManaAbility) {
    const lands = fitting(untap.what, { ...h, sourceIid: iid }).filter((i) => h.view.cards[i].controller === h.seat && h.view.cards[i].tapped);
    // (All its lands untapped: one of them is tapped first, for mana that waits, when the two together buy something.)
    const idle = lands.length ? [] : fitting(untap.what, { ...h, sourceIid: iid }).filter((i) => h.view.cards[i].controller === h.seat);
    const first = idle.flatMap((i) => { const m = isCreature(h, i) && h.sick(i) ? null : h.landMana(i); return m ? [m] : []; }).sort((x, y) => sum(y) - sum(x))[0]; // (302.6)
    const later = first && h.pay(iid, manaCost(a)) !== null && h.legal(iid, index) ? h.unlocks([first], { iid, mana }) : null;
    if (first && later) return { worth: later.gain, why: `tap ${h.name(first.iid)}, to untap it with ${name} for ${later.name}`, tap: { iid: first.iid, index: first.index } };
    const best = lands.flatMap((i) => { const m = h.landMana(i); return m ? [m] : []; }).sort((x, y) => sum(y) - sum(x))[0];
    const buys = best && h.unlocks([best], { iid, mana });
    return buys ? { worth: buys.gain, why: `untap ${h.name(best.iid)} with ${name} for ${buys.name}`, aim: best.iid } : null;
  }
  // A creature's {T} ability that brings more than its attack; a token made to be given up.
  const made = a.effects.filter((e) => e.kind === 'create_token' && (e.who ?? 'you') === 'you');
  if (a.isManaAbility || (!made.length && !(taps(a) && isCreature(h, iid)))) return null;
  // (A boost for the turn is for combat: once the blocks are known, combatPlays.)
  if (boostOf(a.effects, { ...h, sourceIid: iid }) || h.idle(a.effects, iid, a.costs)) return null;
  const left = h.mana - h.total(mana);
  const later = made.reduce((n, e) => {
    if (e.kind !== 'create_token') return n;
    const t = tokenDeath(h, e.token);
    if (!t) return n;
    const way = wayToDie(h, Number(e.token.toughness) || 0, left, usable);
    return n + (way ? t + way.bonus - MANA * way.mana : 0.4 * t);
  }, 0);
  if (!later && !(taps(a) && isCreature(h, iid))) return null;
  const w = h.worth(a.effects, iid, null) + later;
  // (What it could bring by attacking, and nothing to use it for but that: the attack.)
  const cost = taps(a) && h.early ? swing(h, iid) : 0;
  return w > cost + 0.5 ? { worth: w - cost, why: `activate ${name}` } : null;
}
/** The best thing this ability could make a token copy of, less the attack its {T} costs; undefined: it makes no such copy. */
function copyWorth(h: Host, iid: string, a: Activated): { iid: string; worth: number } | null | undefined {
  const copy = a.effects.find((e) => e.kind === 'create_token' && !!e.token.copyOf);
  if (copy?.kind !== 'create_token') return undefined;
  const ex = copy.token.exceptions as { keywords?: string[]; notLegendary?: boolean } | undefined;
  const stays = !a.effects.some((e) => e.kind === 'delayed');
  const haste = !!ex?.keywords?.includes('haste') || a.effects.some((e) => e.kind === 'grant' && e.keywords.some((k) => /^haste$/i.test(k)));
  const best = bestCopy(h, copy.token.copyOf as never, iid, { haste, stays, canSwing: h.early, keepsLegend: !!ex?.notLegendary, fresh: h.fresh, evades: h.evades, sick: h.sick });
  return best && { iid: best.iid, worth: best.worth - (taps(a) ? swing(h, iid) : 0) };
}
const sum = (m: ManaSource) => Object.values(m.makes).reduce((n: number, v) => n + (v ?? 0), 0);

/** What its attack this turn would be worth, roughly. */
function swing(h: Host, iid: string): number {
  if (!h.early || !h.ready(iid)) return 0;
  const t = h.triggers(iid);
  return 0.5 * Math.max(0, h.chars(iid)?.power ?? 0) + (t.onAttack ?? 0) + 0.5 * (t.onHit ?? 0);
}

// ── Boosts for the turn: after the blocks, or before the attack when they change who can block ──

export interface Fight { a: Fighter; bs: Fighter[]; blocked: boolean }
export interface CombatHost extends Host {
  /** The attackers of this combat with their blockers, as they would be with these characteristics; none outside combat. */
  fights: (chars: CharsOf) => Fight[];
  foe: { life: number; poison?: number };
  /** The worth of the attack it would make with these characteristics (LETHAL: it kills). */
  attack: (chars: CharsOf) => number;
}

const EVADES = new Set(['unblockable', 'flying', 'menace', 'shadow', 'fear', 'intimidate', 'horsemanship', 'skulk', 'haste']);

/** What could untap this permanent now, each paid for by itself; the cheapest first. */
function wakers(h: Host, iid: string): { iid: string; index: number; mana: string }[] {
  return h.mine.flatMap((s) => (s === iid || h.view.cards[s]?.faceDown ? [] : h.abilities(s).flatMap((a, index) => {
    if (a.kind !== 'activated' || a.isManaAbility || (a.zone ?? 'battlefield') !== 'battlefield' || a.effects.length !== 1 || a.effects[0].kind !== 'untap' || !only(a, ['mana', 'tap']) || a.timing === 'sorcery') return [];
    if (h.refused(`act:${s}:${index}`) || (taps(a) && (h.view.cards[s]?.tapped || (isCreature(h, s) && h.cantTap(s))))) return [];
    const mana = manaCost(a);
    // (Itself as the mana for it: no.)
    if (/X/.test(mana) || !/target$/.test(a.effects[0].what.quantifier) || !fitting(a.effects[0].what, { ...h, sourceIid: s }).includes(iid) || h.pay(s, mana) === null) return [];
    return [{ iid: s, index, mana }];
  }))).sort((x, y) => h.total(x.mana) - h.total(y.mana)).filter((x, k, l) => l.findIndex((y) => y.iid === x.iid) === k);
}

/** Boosts worth paying for now, and creatures better given up than left in their fight. `times`: how often in a row. */
export function combatPlays(h: CombatHost, blocks: boolean): (Play & { times: number })[] {
  const out: (Play & { times: number })[] = [];
  let base: number | null = null;
  const now = () => (base ??= blocks ? knownCombat(h.fights(h.chars), h.foe) : h.attack(h.chars));
  const printed = (i: string) => { const d = h.view.defs[h.view.cards[i]?.defId]; return { p: Number(d?.power) || 0, t: Number(d?.toughness) || 0 }; };
  for (const iid of h.mine) {
    const c = h.view.cards[iid];
    if (!c || c.faceDown) continue;
    h.abilities(iid).forEach((a, index) => {
      if (a.kind !== 'activated' || a.isManaAbility || (a.zone ?? 'battlefield') !== 'battlefield' || h.skip(iid, a)) return;
      const key = `act:${iid}:${index}`;
      // (One that taps is held back by its being tapped alone: untapped again, it is used again.)
      const again = blocks && taps(a) ? wakers(h, iid) : [];
      if ((taps(a) ? h.refused(key) : h.spent(key)) || (taps(a) && ((c.tapped && !again.length) || (isCreature(h, iid) && h.cantTap(iid))))) return;
      const mana = manaCost(a);
      const add = (worth: number, why: string, o: { x?: number; times?: number; food?: string; aim?: string } = {}) => {
        const n = h.total(mana.replace(/\{X\}/g, '')) + (o.x ?? 0);
        const net = worth - 0.4 * n * (o.times ?? 1);
        // (Free, any gain will do.)
        if (net < (n ? 1 : 0.2) && worth < LETHAL / 2) return;
        // It is tapped: untapped first, by what is left for that.
        if (taps(a) && c.tapped) {
          const u = again[0], price = h.pay(u.iid, u.mana);
          if (price !== null && net - 0.4 * h.total(u.mana) >= 1) out.push({ key: `act:${u.iid}:${u.index}`, iid: u.iid, index: u.index, pay: price, mana: h.total(u.mana), worth: net, why: `untap ${h.name(iid)} with ${h.name(u.iid)}, to use it again`, times: 1, aim: iid });
          return;
        }
        const pay = h.pay(iid, mana, o.x);
        if (pay === null || !h.legal(iid, index)) return;
        h.note(key, 'activate', iid, undefined, net);
        out.push({ key, iid, index, pay, mana: n, worth: net, why, times: o.times ?? 1, ...(o.x !== undefined ? { x: o.x } : {}), ...(o.food ? { food: o.food } : {}), ...(o.aim ? { aim: o.aim } : {}) });
      };
      if (blocks && sacCost(a.costs) && only(a, ['mana', 'tap', 'sacrifice'])) {
        const fights = h.fights(h.chars);
        const can = new Set(fitting({ ...sacCost(a.costs)!.what, controller: 'you' }, { ...h, sourceIid: iid }));
        for (const f of fights) {
          if (!can.has(f.a.id) || f.a.id === iid) continue;
          const rest = knownCombat(fights.filter((x) => x !== f), h.foe);
          const eff = forVictim(h, a.effects, f.a.id);
          const got = (h.triggers(f.a.id).onDeath ?? 0) + h.worth(eff, iid, f.a.id) + endgame(h, eff);
          add(rest + got - f.a.value - now(), `give up ${h.name(f.a.id)} to ${h.name(iid)}: its fight is lost`, { food: f.a.id });
        }
        return;
      }
      if (!only(a, ['mana', 'tap'])) return;
      const x = /\{X\}/.test(mana);
      const first = boostOf(x ? withX(a.effects, 1) : a.effects, { ...h, sourceIid: iid });
      if (!first || (!blocks && !first.kws.some((k) => EVADES.has(k)) && a.timing !== 'sorcery')) return;
      if (h.pay(iid, mana, x ? 1 : undefined) === null) return;
      const each = h.total(mana.replace(/\{X\}/g, ''));
      const most = x ? Math.max(1, h.mana - each) : taps(a) ? (c.tapped ? 0 : 1) + again.length : !each || !(first.p || first.t) ? 1 : Math.min(12, Math.floor(h.mana / each));
      const spec = first.what;
      const mineIn = (i: string) => h.view.cards[i]?.controller === h.seat;
      const all = spec.quantifier === 'this' ? [iid] : fitting(spec, { ...h, sourceIid: iid }).filter(mineIn);
      const single = ['target', 'another_target', 'up_to_target', 'a', 'another'].includes(spec.quantifier);
      const fighting = blocks ? new Set(h.fights(h.chars).map((f) => f.a.id)) : null;
      const groups = single ? all.filter((i) => (fighting ? fighting.has(i) : !h.view.cards[i].tapped)).sort((p, q) => (h.chars(q)?.power ?? 0) - (h.chars(p)?.power ?? 0)).slice(0, 5).map((i) => [i]) : [all];
      let best: { gain: number; n: number; who: string[] } | null = null;
      for (const who of groups) {
        if (!who.length || (fighting && !who.some((i) => fighting.has(i)))) continue;
        for (let n = 1; n <= most; n++) {
          const b = x ? boostOf(withX(a.effects, n), { ...h, sourceIid: iid }) : { ...first, p: first.p * n, t: first.t * n };
          if (!b) break;
          const board = boosted(h.chars, b, new Set(who), printed);
          const after = blocks ? knownCombat(h.fights(board), h.foe) : h.attack(board);
          const gain = after - now() - 0.4 * each * n - (x ? 0.4 * n : 0);
          if (!best || gain > best.gain) best = { gain, n, who };
          if (after >= LETHAL) break;
        }
      }
      if (best && best.gain >= (each || x ? 1 : 0.2)) add(best.gain + 0.4 * each * best.n + (x ? 0.4 * best.n : 0), `${h.name(iid)}: it wins the fight or the damage`, { ...(x ? { x: best.n } : { times: taps(a) ? 1 : best.n }), ...(single ? { aim: best.who[0] } : {}) });
    });
  }
  return out.sort((a, b) => b.worth - a.worth);
}
