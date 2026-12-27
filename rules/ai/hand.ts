/**
 * How good is an opening hand? A number from what its cards do (their records, never their names): lands and cheap
 * mana, whether the colours it can make cast its early cards, what it would do in the first turns, and how many of
 * its cards are too dear for a long time. mulligan.ts keeps or ships by it, and puts on the bottom the cards the hand
 * misses least. Pure.
 */
import { defManaValue } from '@/rules/engine/halves';
import type { CardDef } from '@/game/types';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { parseCost, type ManaKey } from '@/rules/engine/mana';
import { normName, type GamePlan } from './plan';
import { entersPrice, landsNeeded } from './lands';

const BASIC: Record<string, ManaKey> = { plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G' };
const COLOURS: ManaKey[] = ['W', 'U', 'B', 'R', 'G'];

/** One card of a hand, reduced to what the first turns care about. */
export interface HandCard {
  name: string;
  /** It can be played as a land, and is nothing else in front. */
  land: boolean;
  /** Other lands it needs in play before it is worth a land drop (it sacrifices or returns some as it enters). */
  after: number;
  /** A spell with a land on its back: a land when it must be. */
  either: boolean;
  /** Colours it makes as a land or cheap mana source ('C' alone: colourless only). */
  makes: ManaKey[];
  /** Mana it adds each turn (0: not a source by itself, a land that needs mana first). */
  adds: number;
  mv: number;
  pips: Partial<Record<ManaKey, number>>;
  /** It makes mana or finds a land. */
  ramp: boolean;
  /** Counterspells, tricks, removal: nothing to do with them until the other side does something. */
  reactive: boolean;
}

/** Every effect inside these, "may" and "if" included. */
function inside(effects: unknown, out: Effect[] = []): Effect[] {
  if (Array.isArray(effects)) for (const e of effects) inside(e, out);
  else if (effects && typeof effects === 'object') {
    if (typeof (effects as Effect).kind === 'string') out.push(effects as Effect);
    for (const v of Object.values(effects)) if (v && typeof v === 'object') inside(v, out);
  }
  return out;
}

const coloursOfTypes = (tl: string) => tl.toLowerCase().split(/[^a-z]+/).flatMap((w) => (BASIC[w] ? [BASIC[w]] : []));

/** What a card's mana abilities give, `own` being the colours of its commander (what "any colour of your commander" means). */
function manaOf(abilities: readonly Ability[], own: ManaKey[]): { colours: ManaKey[]; adds: number } {
  const colours = new Set<ManaKey>();
  let adds = 0;
  for (const a of abilities) {
    if (a.kind !== 'activated' || !a.isManaAbility || a.costs.some((c) => c.kind !== 'tap' && c.kind !== 'pay_life')) continue;
    for (const e of a.effects) {
      if (e.kind !== 'add_mana') continue;
      const listed = e.produces.map((p) => p.replace(/[{}]/g, '') as ManaKey);
      const n = e.choice === 'one_of' ? 1 : Math.max(listed.length, typeof e.amount === 'number' ? e.amount : 1);
      // (What the opponents' lands make isn't known before the game.)
      if (e.choice === 'opponent_lands_could_produce') { adds = Math.max(adds, 0.5); continue; }
      adds = Math.max(adds, n);
      for (const k of listed.length ? listed : own.length ? own : COLOURS) colours.add(k);
    }
  }
  return { colours: [...colours], adds };
}

/** The colours a land search finds ("a Forest or Plains card", "a basic land"); null when it finds no land. */
export function searchedColours(effects: unknown, own: ManaKey[]): ManaKey[] | null {
  for (const e of inside(effects)) {
    if (e.kind !== 'search_library') continue;
    const w = e.what as { types?: string[]; subtypes?: string[] };
    const named = (w.subtypes ?? []).flatMap((s) => (BASIC[s.toLowerCase()] ? [BASIC[s.toLowerCase()]] : []));
    if (named.length) return named;
    if (w.types?.includes('land')) return own.length ? own : COLOURS;
  }
  return null;
}

export function handCard(def: CardDef, b: CardBehaviour | null, own: ManaKey[], landFaces: number[]): HandCard {
  const front = (def.typeLine ?? '').split(' // ')[0];
  const land = /\bLand\b/.test(front);
  const either = !land && landFaces.length > 0;
  const face = land ? 0 : landFaces[0] ?? 0;
  const abilities = b?.faces[face]?.abilities ?? [];
  const m = manaOf(abilities, own);
  const typed = land || either ? coloursOfTypes((def.typeLine ?? '').split(' // ')[face] ?? front) : [];
  for (const k of typed) if (!m.colours.includes(k)) m.colours.push(k);
  if (typed.length) m.adds = Math.max(1, m.adds);
  // A fetch land is the land it finds.
  if (land) for (const a of abilities) if (a.kind === 'activated' && !a.costs.some((c) => c.kind === 'mana')) { const f = searchedColours(a.effects, own); if (f) { for (const k of f) if (!m.colours.includes(k)) m.colours.push(k); m.adds = Math.max(1, m.adds); } }
  // Not read at all: taken for a land of its colours.
  if (land && !b && !m.colours.length) { m.colours = own.length ? [...own] : [...COLOURS]; m.adds = 1; }
  const spells = land ? [] : b?.faces[0]?.abilities ?? [];
  const cast = inside(spells.flatMap((a) => (a.kind === 'spell' ? a.effects : [])));
  const found = searchedColours(cast.filter((e) => e.kind === 'search_library' && e.to !== 'graveyard'), own);
  const extra = spells.some((a) => (a.kind === 'triggered' && a.event.on === 'landfall' && a.effects.some((e) => e.kind === 'add_mana')));
  const own0 = land ? { colours: [], adds: 0 } : manaOf(spells, own);
  const parts = parseCost(def.manaCost ?? '');
  const ways = spells.flatMap((a) => (a.kind === 'activated' && a.keyword === 'ninjutsu' ? a.costs.flatMap((c) => (c.kind === 'mana' ? [parseCost(c.mana)] : [])) : []));
  const total = (p: typeof parts) => p.generic + Object.values(p.colored).reduce((x, y) => x + (y ?? 0), 0);
  // (A Ninja comes in for its ninjutsu a turn after something else attacks.)
  const early = ways.map((w) => ({ mv: total(w) + 1, pips: w.colored })).sort((x, y) => x.mv - y.mv)[0];
  const mv = defManaValue(def) ?? total(parts);
  const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(front);
  // (A token or card for somebody else, the price of a counterspell, isn't one of its own.)
  const forMe = (kind: string) => cast.some((e) => e.kind === kind && /^(you|each_player|undefined)$/.test(String((e as { who?: unknown }).who)));
  const does = forMe('draw') || forMe('create_token') || !!found;
  return {
    name: def.name, land, either, after: land ? landsNeeded(entersPrice(abilities)) : 0, mv: early && early.mv < mv ? early.mv : mv, pips: (early && early.mv < mv ? early.pips : parts.colored) as HandCard['pips'],
    makes: land || either ? m.colours : found ?? (extra ? own : own0.colours),
    adds: land || either ? m.adds : found || extra ? 1 : own0.adds,
    ramp: !land && (!!found || extra || own0.adds > 0),
    reactive: !land && !permanent && !does,
  };
}

/** What an early play is worth, by its cost: a hand is about its first four turns. */
const PLAY = [1.25, 1.25, 1.1, 0.9, 0.45, 0.2, 0, -0.2];
const LANDS = [-9, -5, -1.5, 0, 0.2, -0.7, -3.5, -7];

export interface HandScore { score: number; why: string }

/** The hand as a number: about 1 and more is a good seven, below 0 it doesn't work. */
export function scoreHand(cards: readonly HandCard[], commanders: readonly HandCard[], plan?: GamePlan | null): HandScore {
  // A spell with a land on its back counts as a land only while the hand is short of them.
  // One that eats or returns other lands is one only once those are there.
  const lands = cards.filter((c) => c.land && !c.after);
  for (const c of cards.filter((x) => x.land && x.after).sort((a, b) => a.after - b.after)) if (lands.length >= c.after) lands.push(c);
  for (const c of cards) if (c.either && lands.length < 3) lands.push(c);
  const spells = cards.filter((c) => !c.land && !lands.includes(c));
  const sources = new Map<ManaKey, number>();
  const add = (c: HandCard) => { for (const k of c.makes) sources.set(k, (sources.get(k) ?? 0) + 1); };
  for (const l of lands) if (l.adds > 0) add(l);
  const casts = (c: HandCard) => Object.entries(c.pips).every(([k, n]) => (sources.get(k as ManaKey) ?? 0) >= Math.min(n ?? 0, c.mv >= 3 ? 1 : 2));
  let score = LANDS[Math.min(7, lands.length)];
  // Cheap mana its lands can pay for stands in for a land (and may give a colour).
  let fast = 0;
  for (const r of spells.filter((c) => c.ramp && c.mv <= 3).sort((a, b) => a.mv - b.mv)) {
    if (lands.length + fast < r.mv || !casts(r)) continue;
    add(r);
    const early = r.mv <= 2;
    fast += early ? r.adds : 0.5;
    if (lands.length <= 2) score += early ? 0.75 + 0.5 * r.adds : 0.3;
  }
  const mana = lands.length + fast;
  // Colours: nothing it holds can be cast without one its commander or its own cards ask for.
  const wanted = new Set([...commanders, ...spells].flatMap((c) => Object.keys(c.pips) as ManaKey[]));
  const has = [...wanted].filter((k) => sources.has(k));
  if (wanted.size && !has.length) score -= 5;
  else for (const c of commanders) score -= 0.25 * Object.keys(c.pips).filter((k) => !sources.has(k as ManaKey)).length;
  // (Of two lands, the one that makes what it needs.)
  score += 0.1 * lands.filter((l) => l.makes.some((k) => wanted.has(k))).length;
  let heavy = 0, plays = 0;
  for (const c of spells) {
    if (c.mv >= 7) heavy++;
    const base = PLAY[Math.min(7, c.mv)];
    if (base <= 0) continue;
    // Out of reach of the lands there are (the next ones may not come).
    const reach = c.mv <= mana ? 1 : c.mv <= mana + 1 ? 0.7 : 0.4;
    const w = casts(c) ? base * reach * (c.reactive ? 0.2 : 1) : 0.1;
    score += w;
    if (w >= 0.6) plays++;
  }
  score -= 0.35 * Math.max(0, heavy - 1);
  // All answers and nothing that does something by itself: it only waits, and draws one card a turn against a whole table.
  if (spells.length >= 3 && spells.every((c) => c.reactive)) score -= 0.8;
  for (const c of commanders) if (casts(c)) score += (c.mv <= 2 ? 1.25 : c.mv === 3 ? 0.9 : c.mv === 4 ? 0.7 : c.mv === 5 ? 0.35 : 0) * (mana >= c.mv - 1 ? 1 : 0.4);
  if (plan) {
    const wants = new Set(plan.mulligan.wants.map(normName));
    const held = spells.filter((c) => wants.has(normName(c.name)) || wants.has(normName(c.name.split(' // ')[0])));
    const key = [...held, ...commanders.filter((c) => wants.has(normName(c.name)))];
    score += 0.5 * Math.min(2, held.length);
    const roles = plan.mulligan.needs ?? [];
    const roleOf = (c: HandCard) => plan.cards.find((x) => normName(x.name) === normName(c.name))?.role;
    if (roles.length && !held.length && !spells.some((c) => { const r = roleOf(c); return !!r && roles.includes(r) && (c.mv <= mana + 1); })) score -= 0.6;
    // Two pieces of one combo already in hand.
    const names = new Set([...spells, ...commanders].map((c) => normName(c.name)));
    const inHand = new Set(spells.map((c) => normName(c.name)));
    if ((plan.combos ?? []).some((c) => { const all = [...c.cards, ...(c.oneOf ?? []).filter((o) => names.has(normName(o))).slice(0, 1)]; return all.filter((n) => names.has(normName(n))).length >= 2 && all.some((n) => inHand.has(normName(n))) && all.every((n) => names.has(normName(n))); })) score += 0.6;
    const { minLands, maxLands } = plan.mulligan;
    const n = lands.length + (minLands > lands.length ? Math.min(1, fast) : 0);
    if (n < minLands || lands.length > maxLands) score -= key.length ? 0.4 : 1;
  }
  const why = lands.length < 2 && mana < 3 ? `only ${lands.length} land${lands.length === 1 ? '' : 's'}`
    : lands.length >= 6 ? `${lands.length} lands and nothing to do with them`
    : wanted.size && !has.length ? 'its lands make none of the colours it needs'
    : !plays ? 'nothing to do in the first turns' : `${lands.length} lands, ${plays} early play${plays === 1 ? '' : 's'}`;
  return { score, why };
}
