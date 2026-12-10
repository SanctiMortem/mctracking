/**
 * A permanent's characteristics right now (rule 613): the printed card, then
 * continuous effects applied layer by layer, each layer in timestamp order.
 *
 *   1  copy                     — not yet (copies keep their printed values)
 *   2  control                  — "You control enchanted creature", Threaten
 *   3  text                     — not yet
 *   4  types                    — Prismatic Omen, animate effects, "becomes a Frog"
 *   5  colours                  — animate / "becomes" colours
 *   6  abilities                — "creatures you control have flying", "loses all abilities"
 *   7a characteristic-defining  — "power and toughness each equal to …"
 *   7b set base P/T             — "base power and toughness 1/1", animate
 *   7c modify P/T               — anthems, counters, "+3/+3 until end of turn"
 *   7d switch                   — not yet (no record uses it)
 *
 * Statics come from rules/engine/statics.ts; one-shot effects from the rules
 * overlay (`pumps`, `effects`). Simplifications, said out loud: dependencies
 * (613.8) aren't computed, and a permanent that loses all abilities simply
 * stops applying its own static abilities.
 */
import { ownTypeLine } from './halves';
import type { SeatId, TableState } from '@/game/types';
import type { Amount, ObjectSpec, StaticEffect } from '../behaviour/types';
import { stationCreatureAt, turnMeta, type RulesOverlay } from '../state/overlay';
import { evalAmount } from './conditions';
import { defIdOf, fitsObject, objInfo, type ObjInfo, rememberTable } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { activeStatics, covers, timestampOf, type ActiveStatic } from './statics';
import { tick } from './budget';

export interface Chars extends ObjInfo {
  iid: string;
  power?: number;
  toughness?: number;
  keywords: string[];
  colors: string[];
  /** It lost all abilities (layer 6). */
  noAbilities?: boolean;
  /** The timestamp of the effect that took its abilities: what it was given before that is gone too, what came later stays (613.7). */
  lostAbilitiesAt?: number;
}

/**
 * A permanent's characteristics now. `everyType`: the cards off the battlefield (hand, library,
 * graveyard, exile, command zone) an effect makes every creature type (Maskwood Nexus's second sentence).
 */
export type CharsOf = ((iid: string) => Chars | null) & { everyType?: Set<string> };

const COLOR_CODE: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const BASIC_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];

/** Printed keywords of the face that's up. */
export function printedKeywords(table: TableState, behaviourOf: BehaviourOf, iid: string): string[] {
  const c = table.cards[iid];
  const b = c && behaviourOf(defIdOf(c));
  return b ? (b.faces[c.faceIndex]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [keywordWithQuality(a.name, a.param)] : [])) : [];
}

/**
 * Protection and "hexproof from" keep what they are from (702.16a, 702.11d): "protection from red",
 * "hexproof from black" (rules/engine/protection.ts reads the words). Other keywords: just the name.
 */
function keywordWithQuality(name: string, param?: string): string {
  const n = name.toLowerCase().replace(/\s+from$/, '');
  if ((n !== 'protection' && n !== 'hexproof') || !param || !/^(from\b|[a-z])/i.test(param.trim()) || /[{:]/.test(param)) return n;
  return `${n} from ${param.trim().toLowerCase().replace(/^from\s+/, '')}`;
}

function printed(v: string | null | undefined): number | undefined {
  return v != null && /^-?\d+$/.test(v.trim()) ? Number(v) : undefined;
}

interface Work {
  types: string[];
  subtypes: string[];
  supers: string[];
  power?: number;
  toughness?: number;
  keywords: Set<string>;
  colors: string[];
  controller: SeatId;
  noAbilities: boolean;
  /** Every creature type (Maskwood Nexus, layer 4). */
  allCreatureTypes?: boolean;
  /** A name an effect gave it ("becomes … named Everflame"). */
  name?: string;
  /** When it lost all abilities (the latest such effect's timestamp). */
  lostAt?: number;
  /** How power/toughness got where it is, step by step (for the breakdown). */
  pt: PtStep[];
  /** Where each keyword it has came from (the last effect that gave it). */
  kw: Map<string, KeywordSource>;
}

/** Where a permanent's keyword comes from, for the card's icons: printed, or a card's effect and how long. */
export interface KeywordSource {
  /** 'printed': its own; else the card whose effect or static ability grants it. */
  source: string;
  /** "until end of turn" and the like; none for printed keywords and static abilities. */
  until?: string;
}

/** One step of a permanent's power/toughness (layers 7a–7c), with what caused it. */
export interface PtStep {
  kind: 'printed' | 'set' | 'counters' | 'modify';
  power: number;
  toughness: number;
  /** The card that caused it (anthem, aura, equipment, the spell or ability), when known. */
  source?: string;
  /** For counters: how many and which. */
  counters?: { kind: string; n: number };
  /** "until end of turn" and the like. */
  until?: string;
}

const SUPERS = ['legendary', 'basic', 'snow', 'world'];
const CARD_TYPES = new Set(['artifact', 'battle', 'creature', 'enchantment', 'instant', 'kindred', 'land', 'planeswalker', 'sorcery', 'tribal']);

const WARDED = new Set(['disguise', 'cloak']);

/** 122.1b: counters that are keywords. */
const KEYWORD_COUNTERS = new Set(['flying', 'first strike', 'double strike', 'deathtouch', 'decayed', 'exalted', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'shadow', 'trample', 'vigilance']);

function split(typeLine: string): Pick<Work, 'types' | 'subtypes' | 'supers'> {
  const [front, back = ''] = typeLine.split(/ — | - /);
  const words = front.split(/\s+/).filter(Boolean);
  return {
    supers: words.filter((w) => SUPERS.includes(w.toLowerCase())),
    types: words.filter((w) => !SUPERS.includes(w.toLowerCase())),
    subtypes: back.split(/\s+/).filter(Boolean),
  };
}

/** Card types in the order cards print them ("Artifact Creature", "Enchantment Land"). */
const TYPE_ORDER = ['kindred', 'tribal', 'enchantment', 'artifact', 'land', 'creature', 'battle', 'planeswalker', 'instant', 'sorcery'];
const typeRank = (t: string) => { const i = TYPE_ORDER.indexOf(t.toLowerCase()); return i < 0 ? TYPE_ORDER.length : i; };
const typeLineOf = (w: Work) => `${[...w.supers, ...[...w.types].sort((a, b) => typeRank(a) - typeRank(b))].join(' ')}${w.subtypes.length ? ` — ${w.subtypes.join(' ')}` : ''}`;
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const UNTIL: Record<string, string> = {
  end_of_turn: 'until end of turn', until_your_next_turn: 'until your next turn', until_end_of_your_next_turn: 'until the end of your next turn',
  this_combat: 'this combat', while_source_on_battlefield: 'while its source stays', until_your_next_end_step: 'until your next end step', rest_of_game: 'for the rest of the game',
};
/** "until end of turn", "this combat": a duration in words. */
const untilWords = (d: unknown) => UNTIL[String(d)] ?? String(d).replace(/_/g, ' ');

export interface Computed {
  of: CharsOf;
  /** The power/toughness steps of each permanent (empty when it has none). */
  ptSteps: (iid: string) => PtStep[];
  /** Each keyword a permanent has now, with where it came from. */
  keywordSources: (iid: string) => { keyword: string; from: KeywordSource }[];
  /** Statics the engine couldn't be sure about, for the players. */
  warnings: string[];
}

const cache = new WeakMap<TableState, WeakMap<RulesOverlay, Map<BehaviourOf, Computed>>>();

/** Characteristics of every permanent on the battlefield, computed once per table/overlay state. */
export function charsFor(view: EngineView, behaviourOf: BehaviourOf): CharsOf {
  return computeChars(view, behaviourOf).of;
}

export function computeChars(view: EngineView, behaviourOf: BehaviourOf): Computed {
  const byOverlay = cache.get(view.table) ?? new WeakMap();
  cache.set(view.table, byOverlay);
  const byB = byOverlay.get(view.overlay) ?? new Map<BehaviourOf, Computed>();
  byOverlay.set(view.overlay, byB);
  const hit = byB.get(behaviourOf);
  if (hit) return hit;
  const c = compute(view, behaviourOf);
  byB.set(behaviourOf, c);
  return c;
}

function compute(view: EngineView, behaviourOf: BehaviourOf): Computed {
  tick('working out the cards (layers)');
  const { table, overlay } = view;
  rememberTable(table);
  // "Protection from the chosen colour", "is the chosen type": the words filled in with what the source remembers.
  const withChoice = (k: string, source: string | null | undefined): string => {
    if (!/\bchosen\b/.test(k)) return k;
    const ch = source ? table.cards[source]?.chosen : undefined;
    return k.replace(/the chosen (color|colour|creature type|card type|type|name|player)/, (m, what: string) => {
      const key = what === 'colour' ? 'color' : what === 'type' ? (ch?.creature_type !== undefined ? 'creature_type' : 'card_type') : what.replace(' ', '_');
      return ch?.[key] ?? m;
    });
  };
  const nameOf = (iid: string | null | undefined) => (iid ? table.defs[table.cards[iid]?.defId]?.name ?? undefined : undefined);
  const warnings: string[] = [];
  const iids = table.players.flatMap((p) => p.zones.battlefield);
  const work = new Map<string, Work>();
  for (const iid of iids) {
    const c = table.cards[iid];
    const d = table.defs[defIdOf(c)];
    const face = d?.faces?.[c.faceIndex];
    const tl = c.faceDown ? 'Creature' : face?.typeLine ?? ownTypeLine(d);
    work.set(iid, {
      ...split(tl),
      // (712.8: a permanent on its back face has that face's power and toughness, when the card data has them.)
      power: c.faceDown ? 2 : c.faceIndex === 0 ? printed(d?.power) : printed(face?.power),
      toughness: c.faceDown ? 2 : c.faceIndex === 0 ? printed(d?.toughness) : printed(face?.toughness),
      // 702.168a / 701.58a: a face-down disguised or cloaked permanent has ward {2}.
      keywords: new Set(c.faceDown ? (WARDED.has(overlay.castOf?.[iid]?.faceDown ?? '') ? ['ward {2}'] : []) : printedKeywords(table, behaviourOf, iid)),
      colors: c.faceDown ? [] : [...(d?.colors ?? [])],
      controller: overlay.baseController?.[iid] ?? c.controller,
      noAbilities: false,
      pt: [],
      kw: new Map((c.faceDown ? (WARDED.has(overlay.castOf?.[iid]?.faceDown ?? '') ? ['ward {2}'] : []) : printedKeywords(table, behaviourOf, iid)).map((k) => [k, { source: c.faceDown ? 'face down' : 'printed' }])),
    });
    const w0 = work.get(iid)!;
    // 702.103b: a bestowed Aura is an Aura enchantment with enchant creature, not a creature, while it stays attached.
    if (c.chosen?.bestowed && !c.faceDown && c.attachedTo) { w0.types = w0.types.filter((t) => t.toLowerCase() !== 'creature'); w0.subtypes = ['Aura']; w0.power = undefined; w0.toughness = undefined; }
    // 722.2: a station card's power/toughness box belongs to its station symbol's ability (208.3: none until then).
    if (!c.faceDown && c.faceIndex === 0 && stationCreatureAt(d) !== null) { w0.power = undefined; w0.toughness = undefined; }
    if (w0.power !== undefined && w0.toughness !== undefined) w0.pt.push({ kind: 'printed', power: w0.power, toughness: w0.toughness, ...(c.faceDown ? { source: 'face down' } : {}) });
  }
  // Layer 1: a copy's "except …" (707.9): part of what it copies.
  for (const iid of iids) {
    const ex = overlay.copyExceptions?.[iid];
    if (!ex) continue;
    const w = work.get(iid)!;
    if (ex.notLegendary) w.supers = w.supers.filter((x) => x.toLowerCase() !== 'legendary');
    for (const t of ex.addTypes ?? []) if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
    for (const t of ex.addSubtypes ?? []) if (!w.subtypes.includes(t)) w.subtypes.push(t);
    if (typeof ex.power === 'number') w.power = ex.power;
    if (typeof ex.toughness === 'number') w.toughness = ex.toughness;
    if (ex.colors) w.colors = ex.colors.map((c) => COLOR_CODE[c] ?? c);
    for (const k of ex.keywords ?? []) { w.keywords.add(k.toLowerCase()); w.kw.set(k.toLowerCase(), { source: 'printed' }); }
    if (ex.abilities?.some((a) => a.kind !== 'triggered' && a.kind !== 'activated')) warnings.push(`${table.defs[defIdOf(table.cards[iid])]?.name}: a copy with an extra static ability — apply it by hand`);
  }

  // Combat and "modified" (700.9: counters, or equipped / enchanted by its controller's permanent), for filters.
  const attacking = new Set((overlay.combat?.attackers ?? []).map((a) => a.iid));
  const blocking = new Set(Object.keys(overlay.combat?.blockers ?? {}));
  // Worked out once per computation, not once per static per permanent (a board of 100 tokens and a
  // few anthems made this quadratic on every table change: whole seconds on a phone).
  const equippedByOwn = new Set<string>();
  for (const x of iids) {
    const att = table.cards[x].attachedTo;
    if (att && table.cards[att] && table.cards[x].controller === table.cards[att].controller && /\b(Equipment|Aura)\b/.test(table.defs[defIdOf(table.cards[x])]?.typeLine ?? '')) equippedByOwn.add(att);
  }
  const modifiedSet = new Set(iids.filter((iid) => equippedByOwn.has(iid) || Object.values(table.cards[iid].counters).some((n) => n > 0)));
  const bases = new Map<string, ObjInfo>();
  const baseOf = (iid: string) => { let b = bases.get(iid); if (!b) { b = objInfo(table, iid)!; bases.set(iid, b); } return b; };
  const info = (iid: string): ObjInfo => {
    const w = work.get(iid)!;
    return { ...baseOf(iid), ...(w.name ? { name: w.name } : {}), controller: w.controller, typeLine: typeLineOf(w), power: w.power, toughness: w.toughness, keywords: [...w.keywords], attacking: attacking.has(iid), blocking: blocking.has(iid), modified: modifiedSet.has(iid), ...(w.allCreatureTypes ? { allCreatureTypes: true } : {}), ...(overlay.copyExceptions?.[iid]?.noManaCost ? { manaValue: 0, manaCost: '' } : {}) };
  };
  // ("For as long as it has a blight counter on it": such an effect waits while the counter is gone.)
  const effects = (overlay.effects ?? []).filter((e) => work.has(e.iid) && !(e.whileCounter && !((table.cards[e.iid]?.counters[e.whileCounter] ?? 0) > 0))).sort((a, b) => a.seq - b.seq);

  // 613.7: within a layer, effects apply in timestamp order, whether they come from a static ability
  // (its permanent's timestamp) or from a resolved spell or ability (when it was made). Ties keep the
  // order given here: static abilities first.
  const statics = activeStatics(view, behaviourOf);
  type Step = { ts: number; run: () => void };
  const inOrder = (steps: Step[]) => { steps.map((x, k) => ({ x, k })).sort((a, b) => a.x.ts - b.x.ts || a.k - b.k).forEach(({ x }) => x.run()); };
  const stamp = (seq: number) => seq * 100; // rules/engine/statics.ts `effectTimestamp`
  /** An ability its permanent lost (layer 6) doesn't apply from layer 6 on; what it did in earlier layers stays (613.6). */
  const lost = (s: ActiveStatic) => !s.fromEffect && !!work.get(s.sourceIid)?.noAbilities;

  const apply = (s: ActiveStatic, kinds: StaticEffect['kind'][], fn: (w: Work, iid: string) => void) => {
    if (!kinds.includes(s.effect.kind)) return;
    if (!s.certain) { warnings.push(`${table.defs[table.cards[s.sourceIid]?.defId]?.name}: a condition the engine can't check`); return; }
    const what = 'what' in s.effect ? (s.effect.what as ObjectSpec | undefined) : undefined;
    // "This creature …" covers its source only, "equipped / enchanted creature" what it's attached to: no
    // need to check every permanent on the battlefield against it (most statics are one of these).
    const q = what?.quantifier;
    const only = q === 'this' ? s.sourceIid : q === 'equipped' || q === 'enchanted' ? s.attachedTo ?? null : undefined;
    for (const iid of only === undefined ? iids : only && work.has(only) ? [only] : []) {
      const m = covers(what, info(iid), s);
      if (m === null) { warnings.push(`${table.defs[table.cards[s.sourceIid]?.defId]?.name}: check whether it affects ${table.defs[table.cards[iid].defId]?.name}`); continue; }
      if (m) fn(work.get(iid)!, iid);
    }
  };
  const amount = (a: number | Amount, s: ActiveStatic): number | null => {
    if (typeof a === 'number') return a;
    // "… the number of lands defending player controls": the player this permanent is attacking (none while it isn't: 0).
    if (JSON.stringify(a).includes('"defending_player"')) {
      const atk = overlay.combat?.attackers.find((x) => x.iid === s.sourceIid);
      if (!atk) return 0;
      return evalAmount(JSON.parse(JSON.stringify(a).replace(/"defending_player"/g, '"that_player"')) as Amount, { table, overlay, controller: s.controller, sourceIid: s.sourceIid, memory: overlay.memory, context: { player: atk.defender } });
    }
    return evalAmount(a, { table, overlay, controller: s.controller, sourceIid: s.sourceIid, memory: overlay.memory });
  };

  // 722.2b: a station card with as many charge counters as the station symbol its box sits with is a creature
  // with that base power and toughness, in addition to its other types (layers 4 and 7b, its own timestamp;
  // 613.6: what began in layer 4 goes on in 7b even without its abilities).
  const stationed = iids.flatMap((iid) => {
    const c = table.cards[iid];
    const d = table.defs[defIdOf(c)];
    const at = c.faceDown || c.faceIndex !== 0 ? null : stationCreatureAt(d);
    if (at === null) return [];
    if (at === 'unknown') { warnings.push(`${d?.name}: which station symbol makes it a creature isn't in the card data — if it has that many charge counters, treat it as a creature by hand (722.2b)`); return []; }
    const p = printed(d?.power), t = printed(d?.toughness);
    return (c.counters.charge ?? 0) >= at ? [{ iid, ts: timestampOf(overlay, iid), power: p ?? 0, toughness: t ?? 0 }] : [];
  });

  // Layer 2: control (the newest effect wins).
  inOrder([
    ...statics.map((s): Step => ({ ts: s.timestamp, run: () => apply(s, ['control'], (w) => { if (s.effect.kind === 'control' && s.effect.who === 'you') w.controller = s.controller; }) })),
    ...effects.flatMap((e): Step[] => (e.kind === 'control' ? [{ ts: stamp(e.seq), run: () => { work.get(e.iid)!.controller = e.controller; } }] : [])),
  ]);

  // Layer 4: types.
  inOrder([
    ...stationed.map((x): Step => ({ ts: x.ts, run: () => { const w = work.get(x.iid)!; if (!w.types.some((t) => t.toLowerCase() === 'creature')) w.types.push('Creature'); w.power = x.power; w.toughness = x.toughness; } })),
    ...statics.map((s): Step => ({ ts: s.timestamp, run: () => apply(s, ['add_types', 'animate'], (w) => {
      const e = s.effect;
      if (e.kind === 'add_types') {
        for (const t of e.types ?? []) if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
        const subs = e.subtypes === 'every_basic_land_type' ? BASIC_TYPES : Array.isArray(e.subtypes) ? e.subtypes : [];
        // "Creatures you control are every creature type" (Maskwood Nexus): like changeling for every type check.
        if (e.subtypes === 'every_creature_type') w.allCreatureTypes = true;
        if (e.subtypes === 'chosen_type') {
          const t = table.cards[s.sourceIid]?.chosen?.creature_type;
          if (!t) warnings.push(`${nameOf(s.sourceIid) ?? 'A permanent'}: no creature type was chosen for it`);
          else if (!w.subtypes.includes(t)) w.subtypes.push(t);
        }
        for (const t of subs) if (!w.subtypes.includes(t)) w.subtypes.push(t);
      } else if (e.kind === 'animate') {
        // "Enchanted permanent is a Forest land": these replace its card types and subtypes (205.1a); supertypes stay.
        if (e.setTypes) w.types = e.setTypes.map(cap);
        if (e.setSubtypes) w.subtypes = [...e.setSubtypes];
        if (e.removeTypes) w.types = w.types.filter((t) => !e.removeTypes!.some((r) => r.toLowerCase() === t.toLowerCase()));
        for (const t of e.addTypes ?? []) if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
        for (const t of e.addSubtypes ?? []) if (!w.subtypes.includes(t)) w.subtypes.push(t);
      }
    }) })),
    ...effects.flatMap((e): Step[] => (e.kind !== 'becomes' ? [] : [{ ts: stamp(e.seq), run: () => {
      const w = work.get(e.iid)!;
      // "It's a Forest land": Forest is a land type, a subtype (205.3i), and its only one ("no other types").
      if (e.setTypes) { w.types = e.setTypes.filter((t) => CARD_TYPES.has(t.toLowerCase())).map(cap); const subs = e.setTypes.filter((t) => !CARD_TYPES.has(t.toLowerCase())).map(cap); if (subs.length) w.subtypes = subs; }
      // "It becomes a Bear in addition to its other types": a creature type is a subtype (205.3).
      for (const t of e.addTypes ?? []) {
        if (!CARD_TYPES.has(t.toLowerCase())) { if (!w.subtypes.includes(cap(t))) w.subtypes.push(cap(t)); continue; }
        if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
      }
      if (e.setSubtypes) w.subtypes = [...e.setSubtypes];
      if (e.addSubtypes) w.subtypes = e.loseAbilities && !e.setSubtypes ? [...e.addSubtypes] : [...w.subtypes, ...e.addSubtypes.filter((x) => !w.subtypes.includes(x))];
      if (e.setSupertypes) w.supers = e.setSupertypes.map(cap);
      if (e.name) w.name = e.name;
    } }])),
  ]);

  // Layer 5: colours.
  inOrder([
    ...statics.map((s): Step => ({ ts: s.timestamp, run: () => apply(s, ['animate'], (w) => { if (s.effect.kind === 'animate' && s.effect.colors) w.colors = s.effect.colors.map((c) => COLOR_CODE[c] ?? c); }) })),
    ...effects.flatMap((e): Step[] => (e.kind === 'becomes' && (e.colors || e.addColors) ? [{ ts: stamp(e.seq), run: () => {
      const w = work.get(e.iid)!;
      if (e.colors) w.colors = e.colors.map((c) => COLOR_CODE[c] ?? c);
      // "Becomes blue in addition to its other colors".
      for (const c of e.addColors ?? []) { const code = COLOR_CODE[c] ?? c; if (!w.colors.includes(code)) w.colors.push(code); }
    } }] : [])),
  ]);

  // Layer 6: abilities. First, who lost all abilities (one-shot effects and "lose all abilities"
  // statics, read with the types of layer 4): their own abilities stop from here on. An ability that
  // would be removed by another effect waits for it (613.8, dependency), whatever the timestamps.
  const loses = (iid: string, ts: number) => { const w = work.get(iid)!; w.noAbilities = true; w.lostAt = Math.max(w.lostAt ?? -Infinity, ts); };
  for (const e of effects) if (e.kind === 'becomes' && e.loseAbilities) loses(e.iid, stamp(e.seq));
  for (const s of statics.filter((x) => !lost(x))) {
    // "… loses all abilities": a static that says so (an Aura's "enchanted creature loses all abilities", "is a Forest land").
    const takes = (s.effect.kind === 'grant_all' && s.effect.removeAll) || (s.effect.kind === 'animate' && s.effect.loseAbilities);
    if (!takes || !s.certain) continue;
    const what = (s.effect as { what?: ObjectSpec }).what;
    for (const iid of iids) if (covers(what, info(iid), s)) loses(iid, s.timestamp);
  }
  /** Given before it lost all abilities: gone with the rest (613.7: the later effect wins). */
  const before = (w: Work, ts: number) => w.lostAt !== undefined && ts < w.lostAt;
  const late = statics.filter((s) => !lost(s));
  for (const iid of iids) if (work.get(iid)!.noAbilities) work.get(iid)!.keywords.clear();
  // 122.1b: a keyword counter (flying, deathtouch, lifelink, …) gives the permanent that keyword. (When
  // each counter was put isn't kept: they count as the oldest, so a later "loses flying" still removes it.)
  for (const iid of iids) {
    const w = work.get(iid)!;
    // 701.60c: suspected (a designation, not an ability: it stays even without abilities).
    if (table.cards[iid].chosen?.suspected) { w.keywords.add('menace'); w.kw.set('menace', { source: 'suspected' }); }
    if (w.noAbilities) continue;
    for (const [kind, n] of Object.entries(table.cards[iid].counters)) {
      const k = kind.toLowerCase();
      if (!n || n < 1 || !KEYWORD_COUNTERS.has(k)) continue;
      w.keywords.add(k);
      w.kw.set(k, { source: `a ${k} counter` });
    }
  }
  inOrder([
    ...late.map((s): Step => ({ ts: s.timestamp, run: () => apply(s, ['grant_all'], (w) => {
      if (s.effect.kind !== 'grant_all' || before(w, s.timestamp)) return;
      // "Spells you cast … have cascade" is about spells on the stack, never the permanents they become (113.6).
      if (s.effect.what.noun === 'spell') return;
      if (s.effect.removeAll) w.keywords.clear();
      for (const r of s.effect.remove ?? []) w.keywords.delete(r.toLowerCase());
      for (const raw of s.effect.keywords) { const k = withChoice(raw.toLowerCase(), s.sourceIid).toLowerCase(); w.keywords.add(k); w.kw.set(k, { source: nameOf(s.sourceIid) ?? 'a static ability' }); }
    }) })),
    // "… with flying" / the keyword abilities an animate static gives along with the new shape.
    ...late.map((s): Step => ({ ts: s.timestamp, run: () => apply(s, ['animate'], (w) => {
      if (s.effect.kind !== 'animate' || before(w, s.timestamp)) return;
      for (const a of s.effect.abilities ?? []) if (a.kind === 'keyword') { const k = keywordWithQuality(a.name, a.param); w.keywords.add(k); w.kw.set(k, { source: nameOf(s.sourceIid) ?? 'a static ability' }); }
    }) })),
    ...effects.flatMap((e): Step[] => (e.kind !== 'grant' && e.kind !== 'becomes' ? [] : [{ ts: stamp(e.seq), run: () => {
      const w = work.get(e.iid)!;
      if (before(w, stamp(e.seq))) return;
      if (e.kind === 'grant') {
        if (e.removeAll) w.keywords.clear();
        for (const r of e.remove ?? []) w.keywords.delete(r.toLowerCase());
        const from: KeywordSource = { source: nameOf(e.source) ?? 'an effect', ...(e.until !== 'permanent' ? { until: untilWords(e.until) } : {}) };
        for (const raw of e.keywords) { const k = withChoice(raw.toLowerCase(), e.source).toLowerCase(); w.keywords.add(k); w.kw.set(k, from); }
      }
      if (e.kind === 'becomes') for (const k of e.keywords ?? []) { w.keywords.add(k.toLowerCase()); w.kw.set(k.toLowerCase(), { source: nameOf(e.source) ?? 'an effect', ...(e.until !== 'permanent' ? { until: untilWords(e.until) } : {}) }); }
    } }])),
  ]);
  // "Can't have or gain flying" (101.2): whatever gave it, the keyword isn't there. The keyword is the rule's `detail`.
  for (const s of late) {
    // Only those rules: every other "can't" (can't block, can't attack you…) changes no characteristic, and
    // checking each of them against every permanent on every table change made big boards slow.
    if (s.effect.kind !== 'cant' || s.effect.action !== 'have_keyword' || !s.effect.detail) continue;
    const kw = s.effect.detail.toLowerCase();
    apply(s, ['cant'], (w) => { w.keywords.delete(kw); });
  }

  // A permanent an effect made a creature without giving it a power and toughness ("is a creature in addition to
  // its other types" on a planeswalker) has none of its own: the number is 0 (107.2), before anything is added.
  for (const iid of iids) {
    const w = work.get(iid)!;
    if (w.power !== undefined || w.toughness !== undefined || !w.types.some((t) => t.toLowerCase() === 'creature')) continue;
    // (Not a creature card's own face whose size the table doesn't carry, like a back face: that stays unknown.)
    const c = table.cards[iid];
    const d = table.defs[defIdOf(c)];
    const own = c.faceDown ? 'Creature' : d?.faces?.[c.faceIndex]?.typeLine ?? ownTypeLine(d);
    if (/\bcreature\b/i.test((own ?? '').split(/ — | - /)[0])) continue;
    w.power = 0; w.toughness = 0; w.pt.push({ kind: 'set', power: 0, toughness: 0 });
  }
  // Layer 7a: characteristic-defining P/T.
  for (const s of late) {
    apply(s, ['set_pt'], (w) => {
      const e = s.effect;
      if (e.kind !== 'set_pt' || e.layer !== '7a') return;
      if (e.power !== undefined) { const v = amount(e.power, s); if (v === null) warnings.push('a P/T-setting effect the engine can\'t count'); else w.power = v; }
      if (e.toughness !== undefined) { const v = amount(e.toughness, s); if (v !== null) w.toughness = v; }
      if (w.power !== undefined && w.toughness !== undefined) w.pt.push({ kind: 'set', power: w.power, toughness: w.toughness, source: nameOf(s.sourceIid) });
    });
  }
  // Layer 7b: setting base P/T, newest last ("base power and toughness 1/1", animate, "becomes a 3/3").
  // An animate effect that began in layer 4 goes on here even if its ability was lost in layer 6 (613.6).
  inOrder([
    ...stationed.map((x): Step => ({ ts: x.ts, run: () => { const w = work.get(x.iid)!; w.power = x.power; w.toughness = x.toughness; w.pt.push({ kind: 'set', power: x.power, toughness: x.toughness, source: nameOf(x.iid) }); } })),
    ...statics.filter((s) => s.effect.kind === 'animate' || !lost(s)).map((s): Step => ({ ts: s.timestamp, run: () => apply(s, ['set_pt', 'animate'], (w) => {
      const e = s.effect;
      if (e.kind === 'set_pt' && e.layer === '7b') {
        if (e.power !== undefined) { const v = amount(e.power, s); if (v === null) warnings.push('a P/T-setting effect the engine can\'t count'); else w.power = v; }
        if (e.toughness !== undefined) { const v = amount(e.toughness, s); if (v !== null) w.toughness = v; }
        if (w.power !== undefined && w.toughness !== undefined) w.pt.push({ kind: 'set', power: w.power, toughness: w.toughness, source: nameOf(s.sourceIid) });
      }
      if (e.kind === 'animate') {
        if (e.power !== undefined) { const v = amount(e.power, s); if (v !== null) w.power = v; }
        if (e.toughness !== undefined) { const v = amount(e.toughness, s); if (v !== null) w.toughness = v; }
        if ((e.power !== undefined || e.toughness !== undefined) && w.power !== undefined && w.toughness !== undefined) w.pt.push({ kind: 'set', power: w.power, toughness: w.toughness, source: nameOf(s.sourceIid) });
      }
    }) })),
    ...effects.flatMap((e): Step[] => (e.kind !== 'becomes' ? [] : [{ ts: stamp(e.seq), run: () => {
      const w = work.get(e.iid)!;
      if (e.power !== undefined) w.power = e.power;
      if (e.toughness !== undefined) w.toughness = e.toughness;
      if ((e.power !== undefined || e.toughness !== undefined) && w.power !== undefined && w.toughness !== undefined) w.pt.push({ kind: 'set', power: w.power, toughness: w.toughness, ...(e.source ? { source: nameOf(e.source) } : {}) });
    } }])),
  ]);

  // 208.3: a permanent that became a creature with no power or toughness of its own (a planeswalker made a
  // creature by an Equipment) is 0/0 before what modifies it.
  // (Not a card printed as a creature whose size the table doesn't know, like a back face: that stays unknown.)
  for (const iid of iids) {
    const w = work.get(iid)!;
    if (w.power !== undefined || w.toughness !== undefined || ![...w.types].some((t) => t.toLowerCase() === 'creature')) continue;
    const c = table.cards[iid];
    const d = c ? table.defs[c.copyOf ?? c.defId] : undefined;
    const printedLine = c?.faceDown ? 'Creature' : d?.faces?.[c?.faceIndex ?? 0]?.typeLine ?? d?.typeLine ?? '';
    if (/\bcreature\b/i.test(printedLine.split(' — ')[0])) continue;
    w.power = 0; w.toughness = 0; w.pt.push({ kind: 'set', power: 0, toughness: 0 });
  }
  // Layer 7c: modifications — anthems, counters, pumps.
  for (const s of late) {
    apply(s, ['pump_all'], (w) => {
      if (s.effect.kind !== 'pump_all') return;
      const p = amount(s.effect.power, s), t = amount(s.effect.toughness, s);
      if (p === null || t === null) { warnings.push('an anthem the engine can\'t count'); return; }
      if (w.power !== undefined) w.power += p;
      if (w.toughness !== undefined) w.toughness += t;
      if (p || t) w.pt.push({ kind: 'modify', power: p, toughness: t, source: nameOf(s.sourceIid) });
    });
  }
  for (const iid of iids) {
    const w = work.get(iid)!;
    const cnt = table.cards[iid].counters;
    const delta = (cnt['+1/+1'] ?? 0) - (cnt['-1/-1'] ?? 0);
    if (w.power !== undefined) w.power += delta;
    if (w.toughness !== undefined) w.toughness += delta;
    if (cnt['+1/+1']) w.pt.push({ kind: 'counters', power: cnt['+1/+1'], toughness: cnt['+1/+1'], counters: { kind: '+1/+1', n: cnt['+1/+1'] } });
    if (cnt['-1/-1']) w.pt.push({ kind: 'counters', power: -cnt['-1/-1'], toughness: -cnt['-1/-1'], counters: { kind: '-1/-1', n: cnt['-1/-1'] } });
  }
  for (const p of overlay.pumps) {
    const w = work.get(p.iid);
    if (!w) continue;
    if (w.power !== undefined) w.power += p.power;
    if (w.toughness !== undefined) w.toughness += p.toughness;
    w.pt.push({ kind: 'modify', power: p.power, toughness: p.toughness, ...(p.source ? { source: p.source } : {}), until: untilWords(p.until) });
  }

  // 701.15: "enchanted creature is goaded": goaded for as long as that static ability applies to it.
  const goaded = new Set<string>();
  for (const s of late) apply(s, ['goaded'], (_w, iid) => { goaded.add(iid); });
  const out = new Map<string, Chars>();
  for (const iid of iids) {
    const w = work.get(iid)!;
    const tm = turnMeta(table, overlay, iid);
    out.set(iid, { ...info(iid), iid, ...(goaded.has(iid) ? { goaded: true } : {}), keywords: [...w.keywords], colors: w.colors, enteredThisTurn: tm.enteredThisTurn, controlledThisTurn: tm.controlledThisTurn, ...(w.noAbilities ? { noAbilities: true, ...(w.lostAt !== undefined ? { lostAbilitiesAt: w.lostAt } : {}) } : {}) });
  }
  const keywordSources = (iid: string) => {
    const w = work.get(iid);
    return w ? [...w.keywords].map((keyword) => ({ keyword, from: w.kw.get(keyword) ?? { source: 'an effect' } })) : [];
  };
  // Maskwood Nexus's second sentence: creature spells you control and creature cards you own that
  // aren't on the battlefield are every creature type too.
  const everyType = new Set<string>();
  for (const s of statics) {
    if (s.effect.kind !== 'add_types' || s.effect.subtypes !== 'every_creature_type' || !s.certain) continue;
    const alts = s.effect.what.anyOf ?? [s.effect.what];
    for (const p of table.players) {
      for (const z of ['hand', 'library', 'graveyard', 'exile', 'command'] as const) {
        const here = alts.filter((alt) => (alt.zone ?? (alt.noun === 'spell' ? 'hand' : 'battlefield')) === z);
        if (!here.length) continue;
        for (const iid of p.zones[z]) {
          const o = objInfo(table, iid);
          if (o && here.some((alt) => fitsObject({ ...alt, quantifier: 'a', zone: undefined, noun: undefined }, o, { controller: s.controller, sourceIid: s.sourceIid }) === true)) everyType.add(iid);
        }
      }
    }
  }
  const of: CharsOf = Object.assign((iid: string) => out.get(iid) ?? null, { everyType });
  return { of, ptSteps: (iid) => work.get(iid)?.pt ?? [], keywordSources, warnings: [...new Set(warnings)] };
}

/**
 * Summoning sickness (302.6): a creature that hasn't been under its controller's control since their
 * most recent turn began can't attack and can't pay {T} or {Q} in an activation cost, unless it has
 * haste (702.10). Not a creature (a land, an artifact): never sick.
 */
export function summoningSick(view: EngineView, chars: CharsOf, iid: string): boolean {
  const c = chars(iid);
  if (!c || !/\bcreature\b/i.test(c.typeLine.split(' — ')[0]) || c.keywords.includes('haste')) return false;
  return turnMeta(view.table, view.overlay, iid).sick;
}

/** @deprecated The full computation: kept for callers of the first version. */
export const basicChars = charsFor;
