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
 * overlay (`pumps`, `effects`). Dependencies (613.8) are worked out in layer 4
 * only (types); elsewhere a permanent that loses all abilities simply stops
 * applying its own static abilities.
 */
import { ownTypeLine } from './halves';
import type { CardDef, CardInstance, SeatId, TableState } from '@/game/types';
import type { Ability, Amount, ObjectSpec, StaticEffect } from '../behaviour/types';
import { currentPT, stationCreatureAt, turnMeta, type RulesOverlay } from '../state/overlay';
import { evalAmount } from './conditions';
import { defIdOf, fitsObject, NON_CREATURE_SUBTYPES, objInfo, offTheBattlefield, type ObjInfo, rememberTable } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { activeStatics, covers, judgedAgain, staticStands, timestampOf, type ActiveStatic } from './statics';
import { tick } from './budget';
import { definesPT } from './copyExceptions';
import { oncePerMoment } from './viewCache';
import { manaCostValue } from './mana';
import { publicName } from '@/game/faceDown';
import { CREATURE_TYPES } from '../data/creatureTypes';

const CREATURE_TYPE_SET = new Set(CREATURE_TYPES);

export interface Chars extends ObjInfo {
  iid: string;
  power?: number;
  toughness?: number;
  /** What the board may show on a permanent that isn't a creature and so has no power or toughness (`noPt`): the numbers in its box (a Vehicle's). No rule reads them. */
  box?: { power: number; toughness: number };
  keywords: string[];
  colors: string[];
  /** It lost all abilities (layer 6). */
  noAbilities?: boolean;
  /** The timestamp of the effect that took its abilities: what it was given before that is gone too, what came later stays (613.7). Always a finite number: this is kept in the table, and JSON has no -Infinity. */
  lostAbilitiesAt?: number;
}

/**
 * A permanent's characteristics now. `everyType`: the cards off the battlefield (hand, library,
 * graveyard, exile, command zone) an effect makes every creature type (Maskwood Nexus's second sentence).
 */
export type CharsOf = ((iid: string) => Chars | null) & { everyType?: Set<string> };

const COLOR_CODE: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const BASIC_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
/** 205.3g-i: the subtypes of lands, artifacts and enchantments. */
const LAND_TYPES = ['Cave', 'Desert', 'Forest', 'Gate', 'Island', 'Lair', 'Locus', 'Mine', 'Mountain', 'Plains', 'Planet', 'Power-Plant', 'Sphere', 'Swamp', 'Tower', 'Town', "Urza's", 'Urza’s'];
const ARTIFACT_TYPES = new Set(['Attraction', 'Blood', 'Bobblehead', 'Book', 'Clue', 'Communicator', 'Contraption', 'Equipment', 'Food', 'Fortification', 'Gold', 'Heartwood', 'Incubator', 'Infinity', 'Junk', 'Lander', 'Map', 'Mutagen', 'Powerstone', 'Spacecraft', 'Stone', 'Treasure', 'Vehicle', 'Vibranium']);
const ENCHANTMENT_TYPES = new Set(['Aura', 'Background', 'Cartouche', 'Case', 'Class', 'Curse', 'Plan', 'Role', 'Room', 'Rune', 'Saga', 'Shard', 'Shrine']);
/** The card types a subtype belongs to (205.3b). One in none of the lists is a planeswalker's (205.3j has them all; no other permanent type here has any). */
export const typesOfSubtype = (sub: string): string[] => (CREATURE_TYPE_SET.has(sub) ? ['creature', 'kindred', 'tribal'] : LAND_TYPES.includes(cap(sub)) ? ['land'] : ARTIFACT_TYPES.has(sub) ? ['artifact'] : ENCHANTMENT_TYPES.has(sub) ? ['enchantment'] : ['planeswalker']);
/** 205.1a: a card type that is gone takes its subtypes with it, but for those that are also subtypes of a type the object has. */
function loseSubtypes(w: { types: string[]; subtypes: string[]; allCreatureTypes?: boolean }, gone: string[]) {
  const has = new Set(w.types.map((t) => t.toLowerCase())), lost = new Set(gone.map((t) => t.toLowerCase()));
  w.subtypes = w.subtypes.filter((s) => { const of = typesOfSubtype(s); return !of.some((t) => lost.has(t)) || of.some((t) => has.has(t)); });
  if (lost.has('creature') && !has.has('kindred') && !has.has('tribal')) w.allCreatureTypes = false;
}

/** Printed keywords of the face that's up. */
export function printedKeywords(table: TableState, behaviourOf: BehaviourOf, iid: string, /** The part being cast, when it isn't the face that is up. */ face?: number): string[] {
  const c = table.cards[iid];
  const up = c && behaviourOf(defIdOf(c))?.faces[face ?? c.faceIndex];
  return up ? [...faceKeywords(up)] : [];
}
/** The keywords of one face of a record, worked out once per face (never handed out to be changed). */
const faceKeywordsCache = new WeakMap<object, readonly string[]>();
function faceKeywords(face: { abilities: Ability[] }): readonly string[] {
  let k = faceKeywordsCache.get(face);
  if (!k) { k = (face.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [keywordWithQuality(a.name, a.param)] : [])); faceKeywordsCache.set(face, k); }
  return k;
}

/**
 * What the table alone says of a permanent (`objInfo`), kept per card instance: an instance is never changed in
 * place (game/core.ts copies the ones an event touches), so on a big board only the cards that changed are read
 * again. For permanents only: a Room's name depends on being on the battlefield. Read-only.
 */
const baseCache = new WeakMap<CardInstance, { def: CardDef; info: ObjInfo }>();
function baseInfo(table: TableState, iid: string): ObjInfo {
  const c = table.cards[iid];
  const def = table.defs[defIdOf(c)];
  const hit = baseCache.get(c);
  if (hit && hit.def === def && hit.info.iid === iid) return hit.info;
  const info = objInfo(table, iid)!;
  if (info) baseCache.set(c, { def, info });
  return info;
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

/** A keyword an effect gives as an ability: with its cost when it has one ("ward {1}"), like the string form. */
function keywordWithCost(name: string, param?: string): string {
  const k = keywordWithQuality(name, param);
  return k === name.toLowerCase() && param && /^(\{[^}]+\})+$/.test(param.trim()) ? `${k} ${param.trim().toLowerCase()}` : k;
}

function printed(v: string | null | undefined): number | undefined {
  return v != null && /^-?\d+$/.test(v.trim()) ? Number(v) : undefined;
}

/**
 * Power and toughness of a card that isn't on the battlefield (a spell, a card in a hand): the printed ones of the part it
 * is, or what its characteristic-defining ability makes them now, which works in every zone (604.3, 208.2a). Undefined:
 * it has none, or the engine can't work them out. `face`: the part being cast, when it isn't the front.
 */
export function cardPT(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, face = 0): { power?: number; toughness?: number } {
  const c = view.table.cards[iid];
  const def = c && view.table.defs[defIdOf(c)];
  if (!c || !def) return {};
  if (c.faceDown) return { power: 2, toughness: 2 }; // 708.2a
  if (!face && stationCreatureAt(def) !== null) return {}; // 722.2
  const f = def.faces?.[face];
  const box = face ? f : { power: f?.power ?? def.power, toughness: f?.toughness ?? def.toughness };
  if (!box || (box.power == null && box.toughness == null)) return {};
  let power = printed(box.power), toughness = printed(box.toughness);
  if (power === undefined || toughness === undefined) for (const a of behaviourOf(defIdOf(c))?.faces[face]?.abilities ?? []) {
    if (a.kind !== 'static' || a.effect.kind !== 'set_pt' || a.effect.layer !== '7a' || a.effect.what.quantifier !== 'this') continue;
    const num = (n: Amount | undefined) => (n === undefined ? undefined : typeof n === 'number' ? n : evalAmount(n, { table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory: view.overlay.memory, infoOf: charsFor(view, behaviourOf) }) ?? undefined);
    power ??= num(a.effect.power);
    toughness ??= num(a.effect.toughness);
  }
  return { ...(power !== undefined ? { power } : {}), ...(toughness !== undefined ? { toughness } : {}) };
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
  /** Its type line in words, once layer 4 is done. */
  line?: string;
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

const splitCache = new Map<string, Pick<Work, 'types' | 'subtypes' | 'supers'>>();
/** The parts of a type line, as new lists (the layers change them). */
function split(typeLine: string): Pick<Work, 'types' | 'subtypes' | 'supers'> {
  let s = splitCache.get(typeLine);
  if (!s) { s = splitLine(typeLine); if (splitCache.size > 4000) splitCache.clear(); splitCache.set(typeLine, s); }
  return { supers: [...s.supers], types: [...s.types], subtypes: [...s.subtypes] };
}
function splitLine(typeLine: string): Pick<Work, 'types' | 'subtypes' | 'supers'> {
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
  this_combat: 'this combat', while_source_on_battlefield: 'while its source stays', while_you_control_source: 'while its controller controls its source', until_your_next_end_step: 'until your next end step', rest_of_game: 'for the rest of the game',
};
/** "until end of turn", "this combat": a duration in words. */
const untilWords = (d: unknown) => UNTIL[String(d)] ?? String(d).replace(/_/g, ' ');

export interface Computed {
  of: CharsOf;
  /** Only this of a permanent, without putting the whole answer together (asked of every permanent after every batch of events). */
  plain: (iid: string) => { noAbilities: boolean; keywords: ReadonlySet<string> } | null;
  /** The power/toughness steps of each permanent (empty when it has none). */
  ptSteps: (iid: string) => PtStep[];
  /** Each keyword a permanent has now, with where it came from. */
  keywordSources: (iid: string) => { keyword: string; from: KeywordSource }[];
  /** Statics the engine couldn't be sure about, for the players. */
  warnings: string[];
}

/** Does any card of the game have changeling (604.3)? Kept per set of card definitions and lookup. */
const changelings = new WeakMap<object, WeakMap<BehaviourOf, { of: number; any: boolean }>>();
export function changelingAbout(defs: TableState['defs'], behaviourOf: BehaviourOf): boolean {
  let by = changelings.get(defs);
  if (!by) changelings.set(defs, by = new WeakMap());
  const ids = Object.keys(defs);
  let known = by.get(behaviourOf);
  if (known?.of !== ids.length) by.set(behaviourOf, known = { of: ids.length, any: ids.some((id) => !!behaviourOf(id)?.faces.some((f) => faceKeywords(f).includes('changeling'))) });
  return known.any;
}

/** Characteristics of every permanent on the battlefield, computed once per table/overlay state. */
export function charsFor(view: EngineView, behaviourOf: BehaviourOf): CharsOf {
  return computeChars(view, behaviourOf).of;
}

/** The whole computation, done once per moment of the game (rules/engine/viewCache.ts). */
export const computeChars: (view: EngineView, behaviourOf: BehaviourOf) => Computed = oncePerMoment(compute, (view) => rememberTable(view.table));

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
  const nameOf = (iid: string | null | undefined) => (iid && table.cards[iid] ? publicName(table, iid) : undefined);
  const warnings: string[] = [];
  const iids = table.players.flatMap((p) => p.zones.battlefield);
  const work = new Map<string, Work>();
  for (const iid of iids) {
    const c = table.cards[iid];
    const d = table.defs[defIdOf(c)];
    const face = d?.faces?.[c.faceIndex];
    const tl = c.faceDown ? 'Creature' : face?.typeLine ?? ownTypeLine(d);
    const kws = c.faceDown ? (WARDED.has(overlay.castOf?.[iid]?.faceDown ?? '') ? ['ward {2}'] : []) : printedKeywords(table, behaviourOf, iid);
    work.set(iid, {
      ...split(tl),
      // (712.8: a permanent on its back face has that face's power and toughness, when the card data has them.)
      power: c.faceDown ? 2 : c.faceIndex === 0 ? printed(d?.power) : printed(face?.power),
      toughness: c.faceDown ? 2 : c.faceIndex === 0 ? printed(d?.toughness) : printed(face?.toughness),
      // 702.168a / 701.58a: a face-down disguised or cloaked permanent has ward {2}.
      keywords: new Set(kws),
      colors: c.faceDown ? [] : [...(baseInfo(table, iid)?.colors ?? d?.colors ?? [])],
      controller: overlay.baseController?.[iid] ?? c.controller,
      noAbilities: false,
      pt: [],
      kw: new Map(kws.map((k) => [k, { source: c.faceDown ? 'face down' : 'printed' }])),
    });
    const w0 = work.get(iid)!;
    // 111.4, 205.2a: "Token" on a token's type line is not a card type: a nontoken copy of a token isn't "Creature Token".
    if (!c.isToken) w0.types = w0.types.filter((t) => t.toLowerCase() !== 'token');
    // 702.103b: a bestowed Aura is an Aura enchantment with enchant creature, not a creature, while it stays attached.
    if (c.chosen?.bestowed && !c.faceDown && c.attachedTo) { w0.types = w0.types.filter((t) => t.toLowerCase() !== 'creature'); w0.subtypes = ['Aura']; w0.power = undefined; w0.toughness = undefined; }
    // 722.2: a station card's power/toughness box belongs to its station symbol's ability (208.3: none until then).
    if (!c.faceDown && c.faceIndex === 0 && stationCreatureAt(d) !== null) { w0.power = undefined; w0.toughness = undefined; }
    if (w0.power !== undefined && w0.toughness !== undefined) w0.pt.push({ kind: 'printed', power: w0.power, toughness: w0.toughness, ...(c.faceDown ? { source: 'face down' } : {}) });
  }
  // Layer 1: a copy's "except …" (707.9): part of what it copies.
  for (const iid of iids) {
    const ex = overlay.copyExceptions?.[iid];
    // 613.2b, 708.2a: face-down (layer 1b) comes after copy effects (1a): a plain 2/2, exceptions and all gone.
    if (!ex || table.cards[iid].faceDown) continue;
    const w = work.get(iid)!;
    if (ex.notLegendary) w.supers = w.supers.filter((x) => x.toLowerCase() !== 'legendary');
    for (const t of ex.addTypes ?? []) if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
    // "Except it's a Zombie" (707.9b, 205.1a): instead of the original's creature types, whatever ability defined them (707.9d).
    if (ex.setCreatureTypes) {
      w.subtypes = [...w.subtypes.filter((t) => NON_CREATURE_SUBTYPES.has(t.toLowerCase())), ...ex.setCreatureTypes];
      w.keywords.delete('changeling'); w.kw.delete('changeling');
    }
    for (const t of ex.addSubtypes ?? []) if (!w.subtypes.includes(t)) w.subtypes.push(t);
    if (typeof ex.power === 'number') w.power = ex.power;
    if (typeof ex.toughness === 'number') w.toughness = ex.toughness;
    if (ex.colors) w.colors = ex.colors.map((c) => COLOR_CODE[c] ?? c);
    for (const k of [...(ex.keywords ?? []), ...(ex.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [`${a.name}${a.param ? ` ${a.param}` : ''}`] : []))]) { w.keywords.add(k.toLowerCase()); w.kw.set(k.toLowerCase(), { source: 'printed' }); }
    if (ex.abilities?.some((a) => !['triggered', 'activated', 'static', 'keyword', 'replacement'].includes(a.kind))) warnings.push(`${table.defs[defIdOf(table.cards[iid])]?.name}: a copy with an extra ability the engine doesn't apply — do it by hand`);
  }

  // Combat and "modified" (700.9: counters, or equipped / enchanted by its controller's permanent), for filters.
  const attacking = new Set((overlay.combat?.attackers ?? []).map((a) => a.iid));
  const blocking = new Set(Object.keys(overlay.combat?.blockers ?? {}));
  // Whom each attacker attacks ("creatures attacking your opponents have …").
  const attackingWhom = new Map((overlay.combat?.attackers ?? []).map((a) => [a.iid, a.defender] as const));
  // Worked out once per computation, not once per static per permanent (a board of 100 tokens and a
  // few anthems made this quadratic on every table change: whole seconds on a phone).
  const equippedByOwn = new Set<string>();
  for (const x of iids) {
    const att = table.cards[x].attachedTo;
    if (att && table.cards[att] && table.cards[x].controller === table.cards[att].controller && work.get(x)!.subtypes.some((t) => /^(Equipment|Aura)$/i.test(t))) equippedByOwn.add(att);
  }
  /** What is attached to each permanent, for "equipped" and "enchanted" (301.5, 303.4). */
  const wears = new Map<string, string[]>();
  for (const x of iids) { const att = table.cards[x].attachedTo; if (att) wears.set(att, [...(wears.get(att) ?? []), x]); }
  const modifiedSet = new Set(iids.filter((iid) => equippedByOwn.has(iid) || Object.values(table.cards[iid].counters).some((n) => n > 0)));
  // A permanent as the layers have made it so far. Every static looks at every permanent, and most looks find
  // nothing changed since the last: kept until that permanent changes (`apply` drops the ones it changed; anything
  // else that changes permanents drops them all, `seen.clear()`).
  const seen = new Map<string, ObjInfo>();
  const exceptions = overlay.copyExceptions;
  /** Layer 4 is done: no later layer changes a type line. */
  let typed = false;
  /** The permanent `apply` is changing right now: read afresh each time (its toughness may be counted from the power just set). */
  let changing: string | null = null;
  const info = (iid: string): ObjInfo => {
    if (iid === changing) return look(iid);
    let o = seen.get(iid);
    if (!o) { o = look(iid); seen.set(iid, o); }
    return o;
  };
  // (One copy, then its fields: this runs for every permanent each time the layers are worked out.)
  const isCreatureNow = (w: Work) => !w.types.length || w.types.some((t) => t === 'Creature' || t.toLowerCase() === 'creature');
  const look = (iid: string): ObjInfo => {
    const w = work.get(iid)!;
    const o: ObjInfo = { ...baseInfo(table, iid) };
    if (w.name) o.name = w.name;
    o.controller = w.controller;
    o.typeLine = typed ? (w.line ??= typeLineOf(w)) : typeLineOf(w);
    // 208.3: only a creature has power and toughness, whatever is printed on the card (a Vehicle nobody crewed).
    const creature = isCreatureNow(w);
    o.power = creature ? w.power : undefined;
    o.toughness = creature ? w.toughness : undefined;
    if (!creature) o.noPt = true;
    o.keywords = [...w.keywords];
    o.colors = w.colors;
    o.attacking = attacking.has(iid);
    if (attackingWhom.has(iid)) o.attackingSeat = attackingWhom.get(iid)!;
    o.blocking = blocking.has(iid);
    o.modified = modifiedSet.has(iid);
    if (w.allCreatureTypes) o.allCreatureTypes = true;
    const on = wears.get(iid);
    if (on) o.attachedLines = on.map((x) => typeLineOf(work.get(x)!));
    const ex = exceptions?.[iid];
    if (ex?.noManaCost) { o.manaValue = 0; o.manaCost = ''; }
    else if (ex?.manaCost) { o.manaValue = manaCostValue(ex.manaCost); o.manaCost = ex.manaCost; }
    return o;
  };
  // ("For as long as it has a blight counter on it": such an effect waits while the counter is gone.)
  const effects = (overlay.effects ?? []).filter((e) => work.has(e.iid) && !(e.whileCounter && !((table.cards[e.iid]?.counters[e.whileCounter] ?? 0) > 0))).sort((a, b) => a.seq - b.seq);

  // 613.7: within a layer, effects apply in timestamp order, whether they come from a static ability
  // (its permanent's timestamp) or from a resolved spell or ability (when it was made). Ties keep the
  // order given here: static abilities first.
  let statics = activeStatics(view, behaviourOf);
  /** `s`: a static ability's step, done with `apply` (which keeps `seen` right by itself). `on`: the one permanent this step changes. */
  type Step = { ts: number; run: () => void; s?: ActiveStatic; on?: string };
  /** What a step that has just run changed is read again. */
  const changed = (x: Step) => { if (x.s) return; if (x.on !== undefined) seen.delete(x.on); else seen.clear(); };
  const inOrder = (steps: Step[]) => { steps.map((x, k) => ({ x, k })).sort((a, b) => a.x.ts - b.x.ts || a.k - b.k).forEach(({ x }) => { x.run(); changed(x); }); };
  const stamp = (seq: number) => seq * 100; // rules/engine/statics.ts `effectTimestamp`
  /** An ability its permanent lost (layer 6) doesn't apply from layer 6 on; what it did in earlier layers stays (613.6). */
  const lostWhen = (iid: string) => { const w = work.get(iid); return w?.noAbilities ? w.lostAt ?? -Infinity : undefined; };
  const lost = (s: ActiveStatic) => !staticStands(s, lostWhen);

  const began = new Map<ActiveStatic, Set<string>>();
  const apply = (s: ActiveStatic, kinds: StaticEffect['kind'][], fn: (w: Work, iid: string) => void) => {
    if (!kinds.includes(s.effect.kind)) return;
    if (!s.certain) { warnings.push(`${publicName(table, s.sourceIid, 'an effect')}: a condition the engine can't check`); return; }
    const what = 'what' in s.effect ? (s.effect.what as ObjectSpec | undefined) : undefined;
    // "This creature …" covers its source only, "equipped / enchanted creature" what it's attached to: no
    // need to check every permanent on the battlefield against it (most statics are one of these).
    const q = what?.quantifier;
    const only = q === 'this' ? s.sourceIid : q === 'equipped' || q === 'enchanted' ? s.attachedTo ?? null : undefined;
    // 613.6: an effect that works in several layers (animate) keeps the objects it began with in layer 4.
    const set = s.effect.kind === 'animate' ? began.get(s) : undefined;
    const now = s.effect.kind === 'animate' && !set ? new Set<string>() : undefined;
    if (now) began.set(s, now);
    for (const iid of set ?? (only === undefined ? iids : only && work.has(only) ? [only] : [])) {
      const m = set ? true : covers(what, info(iid), s);
      if (m === null) { warnings.push(`${publicName(table, s.sourceIid, 'an effect')}: check whether it affects ${publicName(table, iid)}`); continue; }
      if (m) { now?.add(iid); changing = iid; fn(work.get(iid)!, iid); changing = null; seen.delete(iid); }
    }
  };
  /** 613.4a, 613.5: a number counted inside the layers sees the types, colours and controllers worked out so far. */
  const infoNow: ((iid: string) => ObjInfo | null) & { everyType?: Set<string> } = (iid) => (work.has(iid) ? info(iid) : objInfo(table, iid));
  const amount = (a: number | Amount, s: ActiveStatic): number | null => {
    if (typeof a === 'number') return a;
    // "… the number of lands defending player controls": the player this permanent is attacking (none while it isn't: 0).
    if (JSON.stringify(a).includes('"defending_player"')) {
      const atk = overlay.combat?.attackers.find((x) => x.iid === s.sourceIid);
      if (!atk) return 0;
      return evalAmount(JSON.parse(JSON.stringify(a).replace(/"defending_player"/g, '"that_player"')) as Amount, { table, overlay, controller: s.controller, sourceIid: s.sourceIid, get memory() { return overlay.memory; }, infoOf: infoNow, context: { player: atk.defender } });
    }
    return evalAmount(a, { table, overlay, controller: s.controller, sourceIid: s.sourceIid, get memory() { return overlay.memory; }, infoOf: infoNow });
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
  // 611.2b: "for as long as you control [its source]" is over once that player doesn't (worked out here, so
  // what it held goes back at once; the overlay drops the effect at its next clean-up).
  const over = (e: (typeof effects)[number]) => e.until === 'while_you_control_source' && !!e.source && e.by !== undefined && work.has(e.source) && work.get(e.source)!.controller !== e.by;
  const layer2 = () => inOrder([
    ...statics.map((s): Step => ({ ts: s.timestamp, s, run: () => apply(s, ['control'], (w) => { if (s.effect.kind === 'control' && s.effect.who === 'you') w.controller = s.controller; }) })),
    ...effects.flatMap((e): Step[] => (e.kind === 'control' && !ended.has(e) ? [{ ts: stamp(e.seq), on: e.iid, run: () => { work.get(e.iid)!.controller = e.controller; } }] : [])),
  ]);
  const ended = new Set<(typeof effects)[number]>();
  layer2();
  for (let guard = 0; guard < 4; guard++) {
    const more = effects.filter((e) => e.kind === 'control' && !ended.has(e) && over(e));
    if (!more.length) break;
    for (const e of more) ended.add(e);
    for (const iid of iids) work.get(iid)!.controller = overlay.baseController?.[iid] ?? table.cards[iid].controller;
    seen.clear();
    layer2();
  }

  // Layer 4: types. 613.3: a changeling's own types come first; they stay when the ability goes in layer 6.
  for (const iid of iids) if (work.get(iid)!.keywords.has('changeling')) work.get(iid)!.allCreatureTypes = true;
  seen.clear();
  const loses = (iid: string, ts: number) => { const w = work.get(iid)!; w.noAbilities = true; w.lostAt = Math.max(w.lostAt ?? -Infinity, ts); };
  const basic = (subs: string[] | undefined) => !!subs?.some((t) => BASIC_TYPES.includes(cap(t)));
  // 305.7, 205.1a: setting a basic land type replaces the LAND types only; on a land that is also a creature
  // (or an artifact, an enchantment) the subtypes of its other card types stay ("Land Creature — Mountain Dryad").
  const landOnly = (w: { types: string[]; subtypes: string[] }, set: string[]) => set.every((t) => BASIC_TYPES.includes(cap(t))) && w.types.some((t) => !/^land$/i.test(t));
  const setSubs = (w: { types: string[]; subtypes: string[] }, set: string[]) => [...set, ...(landOnly(w, set) ? w.subtypes.filter((t) => !LAND_TYPES.includes(cap(t)) && !set.includes(t)) : [])];
  type Step4 = Step & { s?: ActiveStatic; only?: string; /** 305.7: sets a basic land type, so what it covers loses its abilities here. */ blanks: boolean };
  const steps4: Step4[] = [
    // 722.2b: a station permanent with enough charge counters is a creature with its box's power and toughness.
    ...stationed.map((x): Step4 => ({ ts: x.ts, on: x.iid, only: x.iid, blanks: false, run: () => { const w = work.get(x.iid)!; if (!w.types.some((t) => t.toLowerCase() === 'creature')) w.types.push('Creature'); w.power = x.power; w.toughness = x.toughness; } })),
    ...statics.filter((s) => s.effect.kind === 'add_types' || s.effect.kind === 'animate').map((s): Step4 => ({ ts: s.timestamp, s, blanks: s.effect.kind === 'animate' && basic(s.effect.setSubtypes), run: () => apply(s, ['add_types', 'animate'], (w) => {
      const e = s.effect;
      if (e.kind === 'add_types') {
        for (const t of e.supertypes ?? []) if (!w.supers.some((x) => x.toLowerCase() === t.toLowerCase())) w.supers.push(cap(t));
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
        let dropSubs: string[] | undefined;
        if (e.setTypes) w.types = e.setTypes.map(cap);
        if (e.setSubtypes) { if (!landOnly(w, e.setSubtypes)) w.allCreatureTypes = false; w.subtypes = setSubs(w, e.setSubtypes); }
        if (e.removeTypes) {
          w.types = w.types.filter((t) => !e.removeTypes!.some((r) => r.toLowerCase() === t.toLowerCase()));
          dropSubs = e.removeTypes;
        }
        for (const t of e.addTypes ?? []) if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
        // 205.1a: a card type that goes takes its subtypes with it, unless they are also those of a type it has now.
        if (dropSubs) loseSubtypes(w, dropSubs);
        for (const t of e.addSubtypes ?? []) if (!w.subtypes.includes(t)) w.subtypes.push(t);
        if (e.name) w.name = e.name;
      }
    }) })),
    ...effects.flatMap((e): Step4[] => (e.kind !== 'becomes' ? [] : [{ ts: stamp(e.seq), on: e.iid, only: e.iid, blanks: basic(e.setSubtypes) || basic(e.setTypes), run: () => {
      const w = work.get(e.iid)!;
      if ((e.setSubtypes && (e.setTypes || !landOnly(w, e.setSubtypes))) || (e.addSubtypes && e.loseAbilities) || e.setTypes?.some((t) => !CARD_TYPES.has(t.toLowerCase()))) w.allCreatureTypes = false;
      // "It's a Forest land": Forest is a land type, a subtype (205.3i), and its only one ("no other types").
      if (e.setTypes) { w.types = e.setTypes.filter((t) => CARD_TYPES.has(t.toLowerCase())).map(cap); const subs = e.setTypes.filter((t) => !CARD_TYPES.has(t.toLowerCase())).map(cap); if (subs.length) w.subtypes = subs; }
      // "It becomes a Bear in addition to its other types": a creature type is a subtype (205.3).
      for (const t of e.addTypes ?? []) {
        if (!CARD_TYPES.has(t.toLowerCase())) { if (!w.subtypes.includes(cap(t))) w.subtypes.push(cap(t)); continue; }
        if (!w.types.some((x) => x.toLowerCase() === t.toLowerCase())) w.types.push(cap(t));
      }
      if (e.setSubtypes) w.subtypes = setSubs(w, e.setSubtypes);
      if (e.addSubtypes) w.subtypes = e.loseAbilities && !e.setSubtypes ? [...e.addSubtypes] : [...w.subtypes, ...e.addSubtypes.filter((x) => !w.subtypes.includes(x))];
      if (e.setSupertypes) w.supers = e.setSupertypes.map(cap);
      if (e.name) w.name = e.name;
    } }])),
  ].map((x, k) => ({ x, k })).sort((a, b) => a.x.ts - b.x.ts || a.k - b.k).map(({ x }) => x);
  // 613.8: an effect waits for another that would change what it applies to, or whether it exists at all
  // (305.7: a land given a basic land type loses its abilities); a loop falls back to timestamps (613.8b).
  // Checked again after each effect (613.8c).
  const covered = (b: Step4): string[] => (b.only !== undefined ? [b.only] : !b.s!.certain ? [] : began.get(b.s!) ? [...began.get(b.s!)!] : iids.filter((iid) => covers((b.s!.effect as { what?: ObjectSpec }).what, info(iid), b.s!) === true));
  const dependsOn = (a: Step4, b: Step4, hit: string[]): boolean => {
    if (!a.s || !a.s.certain || !hit.length) return false;
    if (b.blanks && !a.s.fromEffect && hit.includes(a.s.sourceIid)) return true;
    const what = (a.s.effect as { what?: ObjectSpec }).what;
    const fits = () => hit.map((iid) => covers(what, info(iid), a.s!) === true).join();
    const pre = fits();
    const saved = hit.map((iid) => { const w = work.get(iid)!; return { w, was: { types: [...w.types], subtypes: [...w.subtypes], supers: [...w.supers], allCreatureTypes: w.allCreatureTypes, name: w.name } }; });
    const hadBegun = b.s ? began.get(b.s) : undefined;
    const said = warnings.length;
    b.run();
    changed(b);
    const post = fits();
    for (const { w, was } of saved) Object.assign(w, was);
    for (const iid of hit) seen.delete(iid);
    if (b.s) { if (hadBegun) began.set(b.s, hadBegun); else began.delete(b.s); }
    warnings.length = said;
    return pre !== post;
  };
  while (steps4.length) {
    let at = 0;
    if (steps4.length > 1 && steps4.some((x) => x.s)) {
      const hits = new Map<Step4, string[]>();
      const hitBy = (b: Step4) => hits.get(b) ?? hits.set(b, covered(b)).get(b)!;
      at = Math.max(0, steps4.findIndex((a) => !steps4.some((b) => b !== a && dependsOn(a, b, hitBy(b)))));
    }
    const [x] = steps4.splice(at, 1);
    const blanked = x.blanks ? covered(x) : [];
    x.run();
    changed(x);
    for (const iid of blanked) {
      // (305.7 takes its own abilities only: what other effects gave it stays, whenever they began.)
      loses(iid, -Infinity);
      // Its own abilities that hadn't begun to apply never do.
      for (let k = steps4.length - 1; k >= 0; k--) { const s = steps4[k].s; if (s && !s.fromEffect && s.sourceIid === iid && s !== x.s) { began.set(s, new Set()); steps4.splice(k, 1); } }
    }
  }

  // 205.1a, 205.3d: a permanent that is no longer a creature (nor kindred) has no creature types: they go with the
  // card type they belong to (a God below its devotion is "Legendary Enchantment"; Enduring Curiosity returned
  // as an enchantment is no Cat). It has no power or toughness either (208.3): `look` leaves them out.
  for (const iid of iids) {
    const w = work.get(iid)!;
    if (w.types.some((t) => /^(creature|kindred|tribal)$/i.test(t))) continue;
    w.allCreatureTypes = false;
    if (w.subtypes.some((t) => CREATURE_TYPE_SET.has(t))) w.subtypes = w.subtypes.filter((t) => !CREATURE_TYPE_SET.has(t));
  }
  typed = true;
  // 208.3: a face-down permanent an effect made a noncreature ("face down as a Forest land", Yedora) has no
  // power and toughness: the 2/2 of 708.2a belongs to a face-down creature only.
  for (const iid of iids) {
    const w = work.get(iid)!;
    if (!table.cards[iid].faceDown || w.types.some((t) => t.toLowerCase() === 'creature')) continue;
    w.power = undefined; w.toughness = undefined; w.pt = [];
  }
  seen.clear();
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
  // Changeling is a characteristic-defining ability (604.3, 702.73a): the card is every creature type in every zone.
  // (Every card of every library: looked through only when some card of the game has it.)
  if (changelingAbout(table.defs, behaviourOf)) for (const p of table.players) for (const z of ['hand', 'library', 'graveyard', 'exile', 'command'] as const) for (const iid of p.zones[z]) {
    const c = table.cards[iid];
    if (!c || c.faceDown || everyType.has(iid)) continue;
    const face = behaviourOf(defIdOf(c))?.faces[c.faceIndex];
    if (face && faceKeywords(face).includes('changeling')) everyType.add(iid);
  }
  // (What is counted from here on, "the number of Elf cards in your graveyard", sees those too, 604.3.)
  Object.assign(infoNow, { everyType });
  // 611.3a, 613.1d-f: "as long as you control an Island", and who is given a static ability, judged with the types they have
  // now. (Keywords and what changes power come later: not known here, but for the counters and pumps `currentPT` reads.)
  statics = judgedAgain(view, behaviourOf, statics, () => Object.assign((iid: string): ObjInfo | null => {
    if (!work.has(iid)) return objInfo(table, iid);
    const o = info(iid), c = table.cards[iid], pt = o.noPt || c.faceDown ? null : currentPT(c, table.defs[defIdOf(c)], overlay);
    return { ...o, ...(pt ?? {}), keywords: undefined, ...(o.keywords?.includes('changeling') ? { allCreatureTypes: true } : {}) };
  }, { everyType }));

  // Layer 5: colours.
  inOrder([
    ...statics.map((s): Step => ({ ts: s.timestamp, s, run: () => apply(s, ['animate'], (w) => { if (s.effect.kind === 'animate' && s.effect.colors) w.colors = s.effect.colors.map((c) => COLOR_CODE[c] ?? c); }) })),
    ...effects.flatMap((e): Step[] => (e.kind === 'becomes' && (e.colors || e.addColors) ? [{ ts: stamp(e.seq), on: e.iid, run: () => {
      const w = work.get(e.iid)!;
      if (e.colors) w.colors = e.colors.map((c) => COLOR_CODE[c] ?? c);
      // "Becomes blue in addition to its other colors".
      for (const c of e.addColors ?? []) { const code = COLOR_CODE[c] ?? c; if (!w.colors.includes(code)) w.colors.push(code); }
    } }] : [])),
  ]);

  // Layer 6: abilities. First, who lost all abilities (one-shot effects and "lose all abilities"
  // statics, read with the types of layer 4): their own abilities stop from here on. An ability that
  // would be removed by another effect waits for it (613.8, dependency), whatever the timestamps.
  // 613.8a, 613.8c: an effect that takes all abilities waits for another that would take the ability it comes from;
  // a loop goes by timestamps (613.8b); one whose ability is gone by its turn never applies (two "all other
  // creatures lose all abilities": the older one wins and keeps its own).
  type Taker = { ts: number; s?: ActiveStatic; hit: () => string[] };
  const takers: Taker[] = [
    ...effects.flatMap((e): Taker[] => ((e.kind === 'becomes' && e.loseAbilities) || (e.kind === 'grant' && e.removeAll) ? [{ ts: stamp(e.seq), hit: () => [e.iid] }] : [])),
    ...statics.flatMap((s): Taker[] => {
      // "… loses all abilities": a static that says so (an Aura's "enchanted creature loses all abilities", "is a Forest land").
      const takes = (s.effect.kind === 'grant_all' && s.effect.removeAll) || (s.effect.kind === 'animate' && s.effect.loseAbilities);
      const what = (s.effect as { what?: ObjectSpec }).what;
      if (!takes || !s.certain || lost(s) || offTheBattlefield(what)) return [];
      return [{ ts: s.timestamp, s, hit: () => (s.effect.kind === 'animate' ? [...(began.get(s) ?? [])] : iids.filter((iid) => covers(what, info(iid), s))) }];
    }),
  ].map((x, k) => ({ x, k })).sort((p, q) => p.x.ts - q.x.ts || p.k - q.k).map(({ x }) => x);
  const hitOf = new Map<Taker, string[]>();
  /** Permanents whose own "lose all abilities" static applied in layer 6: the rest of that ability goes on (613.6, withLoss). */
  const tookFrom = new Set<string>();
  const hitBy = (t: Taker) => hitOf.get(t) ?? hitOf.set(t, t.hit()).get(t)!;
  for (let pending = takers; pending.length; ) {
    const waits = (a: Taker) => !!a.s && pending.some((b) => b !== a && b.s !== a.s && hitBy(b).some((iid) => !staticStands(a.s!, (x) => (x === iid ? b.ts : lostWhen(x)))));
    const at = Math.max(0, pending.findIndex((a) => !waits(a)));
    const [t] = pending.splice(at, 1);
    for (const iid of hitBy(t)) loses(iid, t.ts);
    if (t.s && t.s.effect.kind === 'grant_all' && !t.s.fromEffect) tookFrom.add(t.s.sourceIid);
    pending = pending.filter((x) => !x.s || !lost(x.s));
  }
  /** Given before it lost all abilities: gone with the rest (613.7: the later effect wins). */
  const before = (w: Work, ts: number) => w.lostAt !== undefined && ts < w.lostAt;
  const late = statics.filter((s) => !lost(s));
  for (const iid of iids) if (work.get(iid)!.noAbilities) work.get(iid)!.keywords.clear();
  seen.clear();
  // 122.1b: a keyword counter (flying, deathtouch, lifelink, …) gives the permanent that keyword, with the
  // timestamp of when it was put on (613.7c; one the engine didn't see put on counts as the oldest).
  const counterSteps: (Step & { says: () => string })[] = [];
  for (const iid of iids) {
    const w = work.get(iid)!;
    // 701.60c: suspected (a designation, not an ability: it stays even without abilities).
    if (table.cards[iid].chosen?.suspected) { w.keywords.add('menace'); w.kw.set('menace', { source: 'suspected' }); seen.delete(iid); }
    for (const [kind, n] of Object.entries(table.cards[iid].counters)) {
      const k = kind.toLowerCase();
      if (!n || n < 1 || !KEYWORD_COUNTERS.has(k)) continue;
      const ts = overlay.stamps?.[iid]?.counters?.[kind] ?? 0;
      counterSteps.push({ ts, on: iid, says: () => k, run: () => { if (w.noAbilities && !(w.lostAt !== undefined && ts >= w.lostAt)) return; w.keywords.add(k); w.kw.set(k, { source: `a ${k} counter` }); } });
    }
  }
  // 613.8a: in layer 6 an ability given only to permanents with (or without) a keyword ("other creatures you control
  // with flying have indestructible") waits for the effects that give or take that keyword, whatever the
  // timestamps; a loop goes by timestamps (613.8b). Checked again after each effect (613.8c).
  type Step6 = Step & { s?: ActiveStatic; /** What it gives or takes, in words: a keyword it doesn't name can't change. */ says: () => string };
  const spoken = new Map<unknown, string>();
  const saying = (x: unknown) => () => spoken.get(x) ?? spoken.set(x, JSON.stringify(x).toLowerCase()).get(x)!;
  /** The keywords an effect's own "with …" / "without …" names; null when it names none (no dependency here); '' for one the engine can't read. */
  const keyedOf = new Map<ActiveStatic, string[] | null>();
  const keyed = (s?: ActiveStatic): string[] | null => {
    if (!s || !s.certain) return null;
    const known = keyedOf.get(s);
    if (known !== undefined) return known;
    const words: string[] = [];
    const walk = (v: unknown, named: boolean): void => {
      if (typeof v === 'string') { if (named) words.push(v.toLowerCase()); return; }
      if (named && v !== null && typeof v !== 'object') { words.push(''); return; }
      if (v && typeof v === 'object') for (const [k, y] of Object.entries(v)) walk(y, named || /Keyword/.test(k));
    };
    walk((s.effect as { what?: unknown }).what, false);
    keyedOf.set(s, words.length ? words : null);
    return words.length ? words : null;
  };
  /** Could `b` give or take a keyword `a` asks about? ("Loses all abilities" and a chosen keyword: any of them.) */
  const touches = (b: Step6, words: string[]) => /removeall":true|loseabilities":true|cho(ice|sen)/.test(b.says()) || words.some((w) => b.says().includes(w));
  const inOrder6 = (steps: Step6[]) => {
    const pending = steps.map((x, k) => ({ x, k })).sort((a, b) => a.x.ts - b.x.ts || a.k - b.k).map(({ x }) => x);
    if (!pending.some((x) => keyed(x.s))) { pending.forEach((x) => { x.run(); changed(x); }); return; }
    const dependsOn = (a: Step6, b: Step6): boolean => {
      const words = keyed(a.s);
      if (!words || b.s === a.s || !touches(b, words)) return false;
      const what = (a.s!.effect as { what?: ObjectSpec }).what;
      const hit = b.on !== undefined ? [b.on] : iids; // (an effect on one permanent changes that one only)
      const fits = () => hit.map((iid) => (covers(what, info(iid), a.s!) === true ? 1 : 0)).join('');
      const pre = fits();
      const saved = hit.map((iid) => { const w = work.get(iid)!; return { w, keywords: new Set(w.keywords), kw: new Map(w.kw) }; });
      const said = warnings.length;
      b.run();
      changed(b);
      const post = fits();
      for (const { w, keywords, kw } of saved) { w.keywords = keywords; w.kw = kw; }
      for (const iid of hit) seen.delete(iid);
      warnings.length = said;
      return pre !== post;
    };
    while (pending.length) {
      const at = Math.max(0, pending.findIndex((a) => !pending.some((b) => b !== a && dependsOn(a, b))));
      const [x] = pending.splice(at, 1);
      x.run();
      changed(x);
    }
  };
  inOrder6([
    ...counterSteps,
    ...late.filter((s) => s.effect.kind === 'grant_all').map((s): Step6 => ({ ts: s.timestamp, s, says: saying(s.effect), run: () => apply(s, ['grant_all'], (w) => {
      if (s.effect.kind !== 'grant_all' || before(w, s.timestamp)) return;
      // "Spells you cast … have cascade" is about spells on the stack, never the permanents they become (113.6).
      if (s.effect.what.noun === 'spell') return;
      // "Each nonland card in your graveyard has escape", "cards in your hand have warp": those cards, never a permanent (113.6, 611.3a).
      if (offTheBattlefield(s.effect.what)) return;
      if (s.effect.removeAll) w.keywords.clear();
      for (const r of s.effect.remove ?? []) w.keywords.delete(r.toLowerCase());
      for (const raw of s.effect.keywords) { const k = withChoice(raw.toLowerCase(), s.sourceIid).toLowerCase(); w.keywords.add(k); w.kw.set(k, { source: nameOf(s.sourceIid) ?? 'a static ability' }); }
      // A keyword given as an ability with its cost ("have ward {1}"): the same keyword, cost kept (702.21a).
      for (const a of s.effect.abilities ?? []) if (a.kind === 'keyword') { const k = keywordWithCost(a.name, a.param); w.keywords.add(k); w.kw.set(k, { source: nameOf(s.sourceIid) ?? 'a static ability' }); }
    }) })),
    // "… with flying" / the keyword abilities an animate static gives along with the new shape.
    ...late.filter((s) => s.effect.kind === 'animate').map((s): Step6 => ({ ts: s.timestamp, s, says: saying(s.effect), run: () => apply(s, ['animate'], (w) => {
      if (s.effect.kind !== 'animate' || before(w, s.timestamp)) return;
      for (const a of s.effect.abilities ?? []) if (a.kind === 'keyword') { const k = keywordWithQuality(a.name, a.param); w.keywords.add(k); w.kw.set(k, { source: nameOf(s.sourceIid) ?? 'a static ability' }); }
    }) })),
    ...effects.flatMap((e): Step6[] => (e.kind !== 'grant' && e.kind !== 'becomes' ? [] : [{ ts: stamp(e.seq), on: e.iid, says: saying(e), run: () => {
      const w = work.get(e.iid)!;
      if (before(w, stamp(e.seq))) return;
      if (e.kind === 'grant') {
        if (e.removeAll) w.keywords.clear();
        for (const r of e.remove ?? []) w.keywords.delete(r.toLowerCase());
        const from: KeywordSource = { source: nameOf(e.source) ?? 'an effect', ...(e.until !== 'permanent' ? { until: untilWords(e.until) } : {}) };
        for (const raw of e.keywords) { const k = withChoice(raw.toLowerCase(), e.source).toLowerCase(); w.keywords.add(k); w.kw.set(k, from); }
        for (const a of e.abilities ?? []) if (a.kind === 'keyword') { const k = keywordWithCost(a.name, a.param); w.keywords.add(k); w.kw.set(k, from); }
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
    seen.delete(iid);
  }
  // Layer 7a: characteristic-defining P/T.
  for (const s of late) {
    apply(s, ['set_pt'], (w, iid) => {
      const e = s.effect;
      if (e.kind !== 'set_pt' || e.layer !== '7a') return;
      // 707.9d: a copy "except it's 1/1" doesn't copy the original's own ability that defines its power and toughness
      // (nor does one "except its power and toughness are each equal to the number of …").
      const ex = !s.fromEffect && s.sourceIid === iid ? overlay.copyExceptions?.[iid] : undefined;
      if (ex && !s.copyException && (typeof ex.power === 'number' || typeof ex.toughness === 'number' || definesPT(ex))) return;
      if (e.power !== undefined) { const v = amount(e.power, s); if (v === null) warnings.push('a P/T-setting effect the engine can\'t count'); else w.power = v; }
      if (e.toughness !== undefined) { const v = amount(e.toughness, s); if (v !== null) w.toughness = v; }
      if (w.power !== undefined && w.toughness !== undefined) w.pt.push({ kind: 'set', power: w.power, toughness: w.toughness, source: nameOf(s.sourceIid) });
    });
  }
  // 107.2, 613.4a: a "*" whose defining ability is gone (lost in layer 6) is 0.
  for (const iid of iids) {
    const w = work.get(iid)!;
    const c = table.cards[iid];
    if (!w.noAbilities || c.faceDown || !w.types.some((t) => t.toLowerCase() === 'creature')) continue;
    const d = table.defs[defIdOf(c)];
    const star = (v: string | null | undefined) => (v != null && v.includes('*') ? Number(/\d+/.exec(v)?.[0] ?? 0) : undefined);
    const p = w.power === undefined ? star(c.faceIndex === 0 ? d?.power : d?.faces?.[c.faceIndex]?.power) : undefined;
    const t = w.toughness === undefined ? star(c.faceIndex === 0 ? d?.toughness : d?.faces?.[c.faceIndex]?.toughness) : undefined;
    if (p !== undefined) w.power = p;
    if (t !== undefined) w.toughness = t;
    seen.delete(iid);
    if ((p !== undefined || t !== undefined) && w.power !== undefined && w.toughness !== undefined) w.pt.push({ kind: 'set', power: w.power, toughness: w.toughness });
  }
  // Layer 7b: setting base P/T, newest last ("base power and toughness 1/1", animate, "becomes a 3/3").
  // An animate effect that began in layer 4 goes on here even if its ability was lost in layer 6 (613.6).
  inOrder([
    ...stationed.map((x): Step => ({ ts: x.ts, on: x.iid, run: () => { const w = work.get(x.iid)!; w.power = x.power; w.toughness = x.toughness; w.pt.push({ kind: 'set', power: x.power, toughness: x.toughness, source: nameOf(x.iid) }); } })),
    ...statics.filter((s) => s.effect.kind === 'animate' || !lost(s) || (s.effect.kind === 'set_pt' && s.effect.withLoss && tookFrom.has(s.sourceIid))).map((s): Step => ({ ts: s.timestamp, s, run: () => apply(s, ['set_pt', 'animate'], (w) => {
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
    ...effects.flatMap((e): Step[] => (e.kind !== 'becomes' ? [] : [{ ts: stamp(e.seq), on: e.iid, run: () => {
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
    seen.delete(iid);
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

  seen.clear();
  // 701.15: "enchanted creature is goaded": goaded for as long as that static ability applies to it.
  const goaded = new Set<string>();
  for (const s of late) apply(s, ['goaded'], (_w, iid) => { goaded.add(iid); });
  const out = new Map<string, Chars>();
  const since = { entered: overlay.entered, controlSince: overlay.controlSince, turnStarts: overlay.turnStarts } as RulesOverlay;
  // (Nothing changes any more: each card's answer is put together the first time it is asked for. A step on a board of
  // hundreds asks about a few of them.)
  const charsOf = (iid: string): Chars | null => {
    const known = out.get(iid);
    if (known) return known;
    const w = work.get(iid);
    if (!w) return null;
    const tm = turnMeta(table, since, iid);
    const made: Chars = { ...info(iid), iid, ...(w.power !== undefined && w.toughness !== undefined && !isCreatureNow(w) ? { box: { power: w.power, toughness: w.toughness } } : {}), ...(goaded.has(iid) ? { goaded: true } : {}), keywords: [...w.keywords], colors: w.colors, enteredThisTurn: tm.enteredThisTurn, controlledThisTurn: tm.controlledThisTurn, ...(w.noAbilities ? { noAbilities: true, ...(w.lostAt !== undefined ? { lostAbilitiesAt: Math.max(w.lostAt, -Number.MAX_SAFE_INTEGER) } : {}) } : {}) };
    out.set(iid, made);
    return made;
  };
  const keywordSources = (iid: string) => {
    const w = work.get(iid);
    return w ? [...w.keywords].map((keyword) => ({ keyword, from: w.kw.get(keyword) ?? { source: 'an effect' } })) : [];
  };
  const of: CharsOf = Object.assign(charsOf, { everyType });
  const plain = (iid: string) => { const w = work.get(iid); return w ? { noAbilities: w.noAbilities, keywords: w.keywords as ReadonlySet<string> } : null; };
  return { of, plain, ptSteps: (iid) => work.get(iid)?.pt ?? [], keywordSources, warnings: [...new Set(warnings)] };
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
