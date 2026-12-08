/**
 * "Does this object fit that description?" — one matcher for trigger filters,
 * conditions and effects. Works on a snapshot (`ObjInfo`), so a creature that
 * just died can still be described as it last was (603.10a).
 *
 * Returns null when the description uses something the engine can't check
 * yet; callers treat null as "ask the players", never as yes or no.
 */
import type { CardInstance, SeatId, TableState } from '@/game/types';

/** The definition a card's characteristics come from: what it copies (layer 1, 707.2), else itself. */
/** '' for a card this phone can't see (a placeholder id in another player's hand or library): no behaviour. */
export const defIdOf = (c: Pick<CardInstance, 'defId' | 'copyOf'> | undefined): string => (c ? c.copyOf ?? c.defId : '');
import type { Comparison, ObjectSpec } from '../behaviour/types';

export interface ObjInfo {
  iid?: string;
  name?: string;
  controller: SeatId;
  owner?: SeatId;
  typeLine: string;
  isToken?: boolean;
  tapped?: boolean;
  commander?: boolean;
  /** Face down (708): Yarus's "face-down creatures you control". */
  faceDown?: boolean;
  power?: number;
  toughness?: number;
  counters?: Record<string, number>;
  keywords?: string[];
  /** Colour codes: W U B R G. */
  colors?: string[];
  /** It is every creature type (Maskwood Nexus), like changeling (702.73a). */
  allCreatureTypes?: boolean;
  manaValue?: number;
  /** It entered the battlefield this turn / came under its controller's control this turn (turnMeta), when known. */
  enteredThisTurn?: boolean;
  controlledThisTurn?: boolean;
  /** In combat now / "modified" (700.9), when known (the layered characteristics know). */
  attacking?: boolean;
  blocking?: boolean;
  modified?: boolean;
}

/** Whose point of view: the source's controller, the source itself, and the event's object/player. */
export interface Perspective {
  controller: SeatId;
  sourceIid?: string | null;
  thatIid?: string;
  thatPlayer?: SeatId;
  /** What the source (an Aura or Equipment) is attached to, for "equipped / enchanted creature". undefined = unknown. */
  attachedTo?: string | null;
  /** What was chosen for the source ("the chosen creature type"): overrides what the source's card remembers. */
  chosen?: Record<string, string>;
}

/**
 * The table the engine is working on, so "of the chosen type" can read what a source remembers
 * (`CardInstance.chosen`) without every caller passing it. Set wherever the engine picks up a table
 * (rules/engine/characteristics.ts `charsFor`, run.ts as events apply).
 */
let choiceTable: TableState | null = null;
export function rememberTable(table: TableState): void { choiceTable = table; }
const chosenFor = (p: Perspective): Record<string, string> | undefined => p.chosen ?? (p.sourceIid ? choiceTable?.cards[p.sourceIid]?.chosen : undefined);

export const SUPERTYPES = ['legendary', 'basic', 'snow', 'world'];

/** Subtypes that aren't creature types (205.3): what changeling doesn't make a creature. */
const NON_CREATURE_SUBTYPES = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'desert', 'gate', 'cave', 'lair', 'locus', 'mine', 'power-plant', 'tower', 'sphere', 'urza\'s', 'town',
  'aura', 'cartouche', 'case', 'class', 'curse', 'role', 'room', 'rune', 'saga', 'shard', 'shrine', 'background',
  'equipment', 'vehicle', 'treasure', 'food', 'clue', 'blood', 'gold', 'map', 'powerstone', 'incubator', 'fortification', 'contraption', 'attraction', 'bobblehead', 'junk', 'lander', 'spacecraft',
  'adventure', 'arcane', 'chorus', 'lesson', 'omen', 'trap']);

export function splitType(typeLine: string): { types: string[]; subtypes: string[] } {
  const [front, back = ''] = typeLine.split(/ — | - /);
  return {
    types: front.toLowerCase().split(/\s+/).filter(Boolean),
    subtypes: back.toLowerCase().split(/\s+/).filter(Boolean),
  };
}

export function hasType(typeLine: string, t: string): boolean {
  const { types, subtypes } = splitType(typeLine);
  const w = t.toLowerCase();
  return types.includes(w) || subtypes.includes(w);
}

export function compare(a: number, op: Comparison, b: number): boolean {
  switch (op) {
    case '<': return a < b;
    case '<=': return a <= b;
    case '==': return a === b;
    case '>=': return a >= b;
    case '>': return a > b;
    case '!=': return a !== b;
  }
}

const HANDLED = new Set([
  'quantifier', 'count', 'types', 'anyTypes', 'notTypes', 'noun', 'subtypes', 'notSubtypes', 'supertypes', 'notSupertypes',
  'controller', 'owner', 'is', 'stat', 'hasCounter', 'noCounters', 'lacksCounter', 'named', 'notThis', 'notThat', 'hasKeyword', 'lacksKeyword', 'zone', 'anyOf',
  'colors', 'notColors', 'enteredThisTurn', 'controlledThisTurn', 'ofChosen', 'notOfChosen',
  // "a permanent or player": the object part is checked here; the player part by the caller.
  'orPlayer',
]);

/** Does `obj` fit `spec` from this perspective? null = the engine can't tell. */
export function fitsObject(spec: ObjectSpec, obj: ObjInfo, p: Perspective): boolean | null {
  for (const k of Object.keys(spec)) if (!HANDLED.has(k)) return null;
  switch (spec.quantifier) {
    case 'this': if (!obj.iid || obj.iid !== p.sourceIid) return false; break;
    case 'another': case 'another_each': case 'another_target': case 'up_to_another_target':
      if (obj.iid && obj.iid === p.sourceIid) return false; break;
    case 'that': if (p.thatIid !== undefined && obj.iid !== p.thatIid) return false; break;
    case 'equipped': case 'enchanted':
      if (p.attachedTo === undefined) return null;
      if (!obj.iid || obj.iid !== p.attachedTo) return false; break;
    default: break;
  }
  if (spec.notThis && obj.iid && obj.iid === p.sourceIid) return false;
  if (spec.notThat && obj.iid && obj.iid === p.thatIid) return false;
  const { types, subtypes } = splitType(obj.typeLine);
  const has = (t: string) => types.includes(t.toLowerCase()) || subtypes.includes(t.toLowerCase());
  if (spec.noun === 'token' && !obj.isToken) return false;
  if (spec.types && !spec.types.every(has)) return false;
  if (spec.anyTypes && !spec.anyTypes.some(has)) return false;
  if (spec.notTypes && spec.notTypes.some(has)) return false;
  // 702.73a: changeling is every creature type (not land, artifact or other subtypes); so is a creature
  // an effect makes every creature type (Maskwood Nexus, layer 4).
  const changeling = ((obj.keywords ?? []).includes('changeling') || obj.allCreatureTypes === true) && types.includes('creature');
  const isSub = (t: string) => subtypes.includes(t.toLowerCase()) || (changeling && !NON_CREATURE_SUBTYPES.has(t.toLowerCase()));
  if (spec.subtypes && !spec.subtypes.some(isSub)) return false;
  if (spec.notSubtypes && spec.notSubtypes.some(isSub)) return false;
  // "of the chosen type / colour / card type / name" (the source's `as it enters, choose …`, or a choice as it resolved).
  for (const [want, kind] of [[true, spec.ofChosen], [false, spec.notOfChosen]] as const) {
    if (!kind) continue;
    const chosen = chosenFor(p)?.[kind];
    if (chosen === undefined) return null; // nothing chosen (yet): the players judge
    const CODES: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    // Several values when each player chose one ("a type chosen this way"): any of them.
    const values = chosen.split('|');
    const one = (value: string) => (kind === 'creature_type' ? isSub(value)
      : kind === 'color' ? (obj.colors ? obj.colors.includes(CODES[value] ?? value) : null)
      : kind === 'card_type' ? types.includes(value.toLowerCase())
      : obj.name ? obj.name === value : null);
    const each = values.map(one);
    const is = each.some((x) => x === true) ? true : each.some((x) => x === null) ? null : false;
    if (is === null) return null;
    if (is !== want) return false;
  }
  if (spec.supertypes && !spec.supertypes.every((t) => types.includes(t))) return false;
  if (spec.notSupertypes && spec.notSupertypes.some((t) => types.includes(t))) return false;
  const whose = (w: string | undefined, seat: SeatId | undefined): boolean | null => {
    if (w === undefined || w === 'any') return true;
    if (seat === undefined) return null;
    if (w === 'you') return seat === p.controller;
    if (w === 'opponent' || w === 'any_opponent') return seat !== p.controller;
    if (w === 'that_player') return p.thatPlayer === undefined ? null : seat === p.thatPlayer;
    return null;
  };
  const c = whose(spec.controller, obj.controller);
  if (c !== true) return c;
  const o = whose(spec.owner, obj.owner);
  if (o !== true) return o;
  for (const i of spec.is ?? []) {
    if (i === 'token' && !obj.isToken) return false;
    if (i === 'nontoken' && obj.isToken) return false;
    if (i === 'tapped' && obj.tapped !== true) return obj.tapped === undefined ? null : false;
    if (i === 'untapped' && obj.tapped !== false) return obj.tapped === undefined ? null : false;
    if (i === 'commander' && !obj.commander) return false;
    if (i === 'face_down') {
      if (obj.faceDown === undefined) return null;
      if (!obj.faceDown) return false;
      continue;
    }
    if (i === 'attacking' || i === 'blocking' || i === 'modified') {
      const v = obj[i];
      if (v === undefined) return null;
      if (!v) return false;
      continue;
    }
    if (!['token', 'nontoken', 'tapped', 'untapped', 'commander'].includes(i)) return null;
  }
  if (spec.stat) {
    const v = spec.stat.value;
    const got = spec.stat.stat === 'power' ? obj.power : spec.stat.stat === 'toughness' ? obj.toughness : obj.manaValue;
    if (typeof v !== 'number' || got === undefined) return null;
    if (!compare(got, spec.stat.op, v)) return false;
  }
  if (spec.hasCounter) {
    if (!obj.counters) return null;
    const any = Object.values(obj.counters).some((n) => n > 0);
    if (spec.hasCounter === 'any' ? !any : !(obj.counters[spec.hasCounter] > 0)) return false;
  }
  if (spec.lacksCounter) {
    if (!obj.counters) return null;
    if (obj.counters[spec.lacksCounter] > 0) return false;
  }
  if (spec.noCounters) {
    if (!obj.counters) return null;
    if (Object.values(obj.counters).some((n) => n > 0)) return false;
  }
  const CODE: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
  if (spec.colors || spec.notColors) {
    if (!obj.colors) return null;
    const has = (c: string) => (c === 'colorless' ? obj.colors!.length === 0 : c === 'multicolored' ? obj.colors!.length > 1 : obj.colors!.includes(CODE[c] ?? c));
    if (spec.colors && !spec.colors.some(has)) return false;
    if (spec.notColors && spec.notColors.some(has)) return false;
  }
  // "that entered this turn", "that came under your control this turn": unknown → ask, never guess.
  if (spec.enteredThisTurn && obj.enteredThisTurn !== true) return obj.enteredThisTurn === undefined ? null : false;
  if (spec.controlledThisTurn && obj.controlledThisTurn !== true) return obj.controlledThisTurn === undefined ? null : false;
  if (spec.named && (!obj.name || !spec.named.includes(obj.name))) return obj.name ? false : null;
  if (spec.hasKeyword && !(obj.keywords ?? []).includes(spec.hasKeyword.toLowerCase())) return obj.keywords ? false : null;
  if (spec.lacksKeyword && (obj.keywords ?? []).includes(spec.lacksKeyword.toLowerCase())) return false;
  if (spec.anyOf) {
    let unsure = false;
    for (const alt of spec.anyOf) {
      const m = fitsObject({ ...alt, quantifier: alt.quantifier ?? spec.quantifier }, obj, p);
      if (m) return true;
      if (m === null) unsure = true;
    }
    return unsure ? null : false;
  }
  return true;
}

/** A snapshot of a card on the table, with power/toughness and keywords if the caller knows them. */
export function objInfo(
  table: TableState, iid: string,
  extra: { pt?: { power: number; toughness: number } | null; keywords?: string[] } = {},
): ObjInfo | null {
  const c = table.cards[iid];
  const d = c && table.defs[defIdOf(c)];
  if (!c || !d) return null;
  const face = d.faces?.[c.faceIndex];
  return {
    // 708.2: face down it has no name, no colour, no mana cost (and the shared state must not carry them).
    iid, name: c.faceDown ? '' : face?.name ?? d.name, controller: c.controller, owner: c.owner,
    typeLine: c.faceDown ? 'Creature' : face?.typeLine ?? d.typeLine ?? '',
    isToken: c.isToken, tapped: c.tapped, commander: c.commander === true, faceDown: c.faceDown === true, counters: c.counters, colors: c.faceDown ? [] : d.colors ?? [],
    ...(c.faceDown ? { manaValue: 0 } : typeof d.manaValue === 'number' ? { manaValue: d.manaValue } : {}),
    ...(extra.pt ? { power: extra.pt.power, toughness: extra.pt.toughness } : {}),
    ...(extra.keywords ? { keywords: extra.keywords } : {}),
  };
}
