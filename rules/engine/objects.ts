/**
 * "Does this object fit that description?" — one matcher for trigger filters,
 * conditions and effects. Works on a snapshot (`ObjInfo`), so a creature that
 * just died can still be described as it last was (603.10a).
 *
 * Returns null when the description uses something the engine can't check
 * yet; callers treat null as "ask the players", never as yes or no.
 */
import { bestowedLine, cardFront, costColors, defManaValue, halfManaValue, isModalDfc, ownName, ownTypeLine, roomNow } from './halves';
import type { CardInstance, SeatId, TableEvent, TableState } from '@/game/types';

/** The definition a card's characteristics come from: what it copies (layer 1, 707.2), else itself. */
/** '' for a card this phone can't see (a placeholder id in another player's hand or library): no behaviour. */
export const defIdOf = (c: Pick<CardInstance, 'defId' | 'copyOf'> | undefined): string => (c ? c.copyOf ?? c.defId : '');
import type { Amount, Comparison, ObjectSpec } from '../behaviour/types';

/** One target of a spell, for what looks at them ("a spell that targets this creature"): a player, a permanent or card, or a spell or ability on the stack. */
export interface SpellTarget { seat?: SeatId; obj?: ObjInfo; permanent?: boolean; onStack?: 'spell' | 'ability' }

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
  /** 208.3: a permanent that isn't a creature: it HAS no power or toughness (not: the engine doesn't know them), whatever is printed on it. */
  noPt?: true;
  counters?: Record<string, number>;
  keywords?: string[];
  /** Colour codes: W U B R G. */
  colors?: string[];
  /** The type lines, as they are now, of what is attached to it (Auras, Equipment); absent when nothing is, or nobody worked it out. */
  attachedLines?: string[];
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
  /** Whom it is attacking (a seat), when it is attacking and the caller knows the combat. */
  attackingSeat?: SeatId;
  /** It attacked this turn (508.1), when the caller has the turn's memory. */
  attackedThisTurn?: boolean;
  /** For a card in a library: where it is. */
  libraryPosition?: 'top' | 'bottom' | 'middle';
  /** For a spell being cast: what it targets (601.2c); absent: not known (yet). */
  targets?: SpellTarget[];
  /** For a spell: the zone it was cast from. */
  castFrom?: string;
  /** Its mana cost has {X} in it. */
  hasXInCost?: boolean;
  /** For a spell: how much mana was spent to cast it, when the engine saw it paid. */
  manaSpent?: number;
  /** It was exiled with these cards' abilities (the sources that exiled it), when the caller tracks that. */
  exiledWith?: string[];
  /** Its printed mana cost ("{1}{G}"; '' for none, as a land), when known. */
  manaCost?: string;
  /** For a token: the permanent whose ability created it, when the engine noted it (once that left: which object it was, `objectKey` in rules/state/lastKnown.ts). */
  createdWith?: string;
  /** The permanents this creature saddled this turn (702.171c). */
  saddled?: string[];
  /** For a spell: type lines of the permanents whose mana paid for it; `manaFromUnsure`: other mana was floating too, so the engine can't tell which was spent. */
  manaFrom?: string[];
  manaFromUnsure?: boolean;
  /** Goaded now (701.15): by an effect (the table remembers who goaded it) or by a static ability ("enchanted creature is goaded"). */
  goaded?: boolean;
  /** Suspected (701.60). */
  suspected?: boolean;
  /** Its controller's Ring-bearer (701.54). */
  ringBearer?: boolean;
  /** Renowned (702.112b) / monstrous (701.37b): designations it keeps until it leaves the battlefield. */
  renowned?: boolean;
  monstrous?: boolean;
  /** On the events of its leaving the battlefield: what only the battlefield knew of it (608.2h, rules/state/lastKnown.ts). */
  was?: import('../state/lastKnown').AsItLeft;
}

/**
 * The cards a table event puts onto the battlefield: moved there, or found there by a search (tokens have no id yet).
 * Ask this, never `type === 'move'` alone: a searched-for card enters like any other (603.6a, 614.12).
 */
export const cardsIn = (e: TableEvent): string[] => (e.type === 'move' && e.to === 'battlefield' ? e.iids : e.type === 'search_library' ? e.found.flatMap((f) => (f.to === 'battlefield' ? [f.iid] : [])) : []);

/**
 * Power and toughness to remember an object by once it is gone (608.2h). One that had none counts as 0 where a number
 * is asked for (107.2), and still fits no "with power …" (`noPt`).
 */
export const lastSize = (o: Pick<ObjInfo, 'power' | 'toughness' | 'noPt'>): { power?: number; toughness?: number; noPt?: true } => (o.noPt ? { power: 0, toughness: 0, noPt: true }
  : { ...(o.power !== undefined ? { power: o.power } : {}), ...(o.toughness !== undefined ? { toughness: o.toughness } : {}) });

/** A number about "its controller": the same with that player in place of the words. */
const ofItsController = <T,>(a: T, seat: SeatId | undefined): T => {
  const text = JSON.stringify(a);
  return seat !== undefined && text?.includes('"its_controller"') ? JSON.parse(text.replaceAll('"controller":"its_controller"', `"controller":{"seat":${seat}}`)) as T : a;
};

/** A number of an object, for an amount: 0 for the power of a permanent that has none (208.3, 107.2); undefined when the engine doesn't know it. */
export const statOf = (o: ObjInfo | null | undefined, stat: 'power' | 'toughness' | 'mana_value'): number | undefined =>
  (!o ? undefined : stat === 'mana_value' ? o.manaValue : o.noPt ? 0 : o[stat]);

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
  /** Works out a number the description compares with ("power less than this creature's power"); absent or null = unknown. */
  amount?: (a: Amount) => number | null;
  /**
   * The creature types (lower case, one list per card; ['*'] = every type) of your commander(s), of the
   * source, or of the object the ability is about, for "shares a creature type with …". null = unknown.
   */
  creatureTypesOf?: (which: 'commander' | 'this' | 'that' | 'convoked') => string[][] | null;
  /** Collects, in plain words, each part of a description the engine couldn't judge (so callers can say it). */
  unsure?: string[];
  /** For "the first spell you cast … each turn": the spells its controller cast earlier this turn. Absent = unknown. */
  earlierSpells?: ObjInfo[];
  /** The name of the object the ability is about / of the source, for "with the same name as …" (default: read from the table). */
  nameOf?: (which: 'that' | 'this') => string | null;
}

/**
 * The table the engine is working on, so "of the chosen type" can read what a source remembers
 * (`CardInstance.chosen`) without every caller passing it. Set wherever the engine picks up a table
 * (rules/engine/characteristics.ts `charsFor`, run.ts as events apply).
 */
let choiceTable: TableState | null = null;
export function rememberTable(table: TableState): void { choiceTable = table; }
/** The table the engine last picked up (see `rememberTable`), for the few facts a snapshot doesn't carry. */
export function rememberedTable(): TableState | null { return choiceTable; }
/** The player an Aura is attached to ("enchant player", 303.4): remembered on the Aura as its chosen player. null = none known. */
export function enchantedPlayerOf(iid: string | null | undefined): SeatId | null {
  const v = iid ? choiceTable?.cards[iid]?.chosen?.player : undefined;
  return v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
}
const chosenFor = (p: Perspective): Record<string, string> | undefined => p.chosen ?? (p.sourceIid ? choiceTable?.cards[p.sourceIid]?.chosen : undefined);

export const SUPERTYPES = ['legendary', 'basic', 'snow', 'world'];

/** Subtypes that aren't creature types (205.3): what changeling doesn't make a creature. */
export const NON_CREATURE_SUBTYPES = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'desert', 'gate', 'cave', 'lair', 'locus', 'mine', 'power-plant', 'tower', 'sphere', 'urza\'s', 'town',
  'aura', 'cartouche', 'case', 'class', 'curse', 'role', 'room', 'rune', 'saga', 'shard', 'shrine', 'background',
  'equipment', 'vehicle', 'treasure', 'food', 'clue', 'blood', 'gold', 'map', 'powerstone', 'incubator', 'fortification', 'contraption', 'attraction', 'bobblehead', 'junk', 'lander', 'spacecraft',
  'adventure', 'arcane', 'chorus', 'lesson', 'omen', 'trap']);

// Type lines repeat endlessly (every filter check of every permanent, on every table change): split each once.
const splitCache = new Map<string, { types: readonly string[]; subtypes: readonly string[] }>();

export function splitType(typeLine: string): { types: readonly string[]; subtypes: readonly string[] } {
  const hit = splitCache.get(typeLine);
  if (hit) return hit;
  const [front, back = ''] = typeLine.split(/ — | - /);
  const split = {
    types: front.toLowerCase().split(/\s+/).filter(Boolean),
    subtypes: back.toLowerCase().split(/\s+/).filter(Boolean),
  };
  if (splitCache.size > 4000) splitCache.clear();
  splitCache.set(typeLine, split);
  return split;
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
  'controller', 'owner', 'is', 'stat', 'stats', 'hasCounter', 'noCounters', 'lacksCounter', 'named', 'notThis', 'notHost', 'notThat', 'hasKeyword', 'lacksKeyword', 'zone', 'anyOf',
  'colors', 'notColors', 'toughnessOverPower', 'paid', 'enteredThisTurn', 'controlledThisTurn', 'ofChosen', 'notOfChosen',
  // "a permanent or player": the object part is checked here; the player part by the caller.
  'orPlayer',
  'hasKeywordAny', 'attackedThisTurn', 'sharesCreatureTypeWith', 'attackingWhom', 'exiledWith', 'position', 'castFrom', 'notCastFrom', 'hasXInCost',
  'sameNameAs', 'notNamed', 'manaCostIn', 'manaValueParity', 'notController', 'createdWith', 'nthThisTurn', 'manaSpentFrom', 'attachedWith',
  'notSharesCreatureTypeWith', 'saddledThis',
  // How many, not which: the caller counts ("one or two targets", "up to X").
  'min', 'countAmount',
  // About the whole choice, not one object: the caller checks the group (rules/engine/live.ts asks with these words).
  'shareCreatureType', 'totalManaValue', 'differentNames', 'differentManaValues', 'totalPower', 'oneOfEach', 'sameController',
  // "a spell that targets …": judged when the caller knows the spell's targets.
  'targets',
]);

/** The filters fitsObject can judge (given the information), for callers that pass only those on. */
export const JUDGED_KEYS: ReadonlySet<string> = HANDLED;

/** Limits on a whole choice rather than on each object ("that share a creature type", "with total mana value 5 or less"), in words. */
export function groupWords(spec: ObjectSpec | undefined): string {
  if (!spec) return '';
  const out: string[] = [];
  if (spec.shareCreatureType) out.push('they must share a creature type');
  if (spec.differentNames) out.push('they must all have different names');
  if (spec.differentManaValues) out.push('they must all have different mana values');
  if (spec.totalPower) out.push(`their powers must add up to ${spec.totalPower.op === '<=' ? 'at most' : spec.totalPower.op === '>=' ? 'at least' : spec.totalPower.op} ${typeof spec.totalPower.value === 'number' ? spec.totalPower.value : 'the amount the card says'}`);
  if (spec.differentControllers && (spec.zone || !['any_number_target', 'up_to_target'].includes(spec.quantifier))) out.push('at most one for each player');
  if (spec.sameController) out.push('they must have the same controller');
  if (spec.totalManaValue) out.push(`their mana values must add up to ${spec.totalManaValue.op === '<=' ? 'at most' : spec.totalManaValue.op === '>=' ? 'at least' : spec.totalManaValue.op} ${typeof spec.totalManaValue.value === 'number' ? spec.totalManaValue.value : 'the amount the card says'}`);
  return out.join('; ');
}

/** A card's creature types from its type line (lower case); ['*'] when it is every creature type. */
export function creatureTypes(o: Pick<ObjInfo, 'typeLine' | 'keywords' | 'allCreatureTypes'>): string[] {
  if ((o.keywords ?? []).includes('changeling') || o.allCreatureTypes) return ['*'];
  return splitType(o.typeLine).subtypes.filter((t) => !NON_CREATURE_SUBTYPES.has(t));
}

/**
 * A spec that names only cards off the battlefield ("red creature cards in your hand", "each nonland card in
 * your graveyard"): a static that gives such cards a keyword gives nothing to a permanent (611.3a, 113.6).
 */
export function offTheBattlefield(spec: ObjectSpec | undefined): boolean {
  if (!spec) return false;
  if (spec.zone) return spec.zone !== 'battlefield';
  return !!spec.anyOf?.length && spec.anyOf.every((alt) => !!alt.zone && alt.zone !== 'battlefield');
}

/** "Each other creature you control" asked about one object: "another" (never the source itself), else plain "a". */
export const singly = (spec: ObjectSpec): 'a' | 'another' => (/another/.test(spec.quantifier) ? 'another' : 'a');

/** Does `obj` fit `spec` from this perspective? null = the engine can't tell (`p.unsure` gets the reason). */
export function fitsObject(spec: ObjectSpec, obj: ObjInfo, p: Perspective): boolean | null {
  const dunno = (why: string): null => { if (p.unsure && !p.unsure.includes(why)) p.unsure.push(why); return null; };
  for (const k of Object.keys(spec)) if (!HANDLED.has(k) && (spec as unknown as Record<string, unknown>)[k] !== undefined) return dunno(k === 'other' ? `"${spec.other}"` : `"${k.replace(/([A-Z])/g, ' $1').toLowerCase()}"`);
  switch (spec.quantifier) {
    case 'this': if (!obj.iid || obj.iid !== p.sourceIid) return false; break;
    case 'another': case 'another_each': case 'another_target': case 'up_to_another_target':
      if (obj.iid && obj.iid === p.sourceIid) return false; break;
    case 'that': if (p.thatIid !== undefined && obj.iid !== p.thatIid) return false; break;
    case 'equipped': case 'enchanted':
      if (p.attachedTo === undefined) return dunno('what it is attached to');
      if (!obj.iid || obj.iid !== p.attachedTo) return false; break;
    default: break;
  }
  if (spec.notThis && obj.iid && obj.iid === p.sourceIid) return false;
  if (spec.notHost) {
    if (p.attachedTo === undefined) return dunno('what it is attached to');
    if (obj.iid && obj.iid === p.attachedTo) return false;
  }
  if (spec.targets) {
    if (!obj.targets) return dunno('what it targets');
    const want = spec.targets;
    let unsure = false;
    const hit = obj.targets.some((t) => {
      if (t.seat !== undefined) return want.orPlayer === 'any' || (want.orPlayer === 'you' && t.seat === p.controller) || (want.orPlayer === 'opponent' && t.seat !== p.controller);
      const stack = want.noun === 'spell' || want.noun === 'ability' || want.noun === 'spell_or_ability';
      if (!t.obj || (stack ? !t.onStack || (want.noun !== 'spell_or_ability' && want.noun !== t.onStack) : !t.permanent)) return false;
      const fit = fitsObject({ ...want, quantifier: want.quantifier === 'this' ? 'this' : 'a', noun: undefined, zone: undefined, orPlayer: undefined }, t.obj, p);
      if (fit === null) unsure = true;
      return fit === true;
    });
    if (!hit) return unsure ? null : false;
  }
  if (spec.notThat && obj.iid && obj.iid === p.thatIid) return false;
  const { types, subtypes } = splitType(obj.typeLine);
  const has = (t: string) => types.includes(t.toLowerCase()) || subtypes.includes(t.toLowerCase());
  if (spec.noun === 'token' && !obj.isToken) return false;
  // 110.4a: a "permanent card" (in a graveyard, a hand) is one that could be put onto the battlefield: never an instant or a sorcery.
  if (spec.noun === 'permanent' && /\b(instant|sorcery)\b/i.test(obj.typeLine ?? '')) return false;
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
    if (chosen === undefined) return dunno(`the chosen ${kind.replace(/_/g, ' ')}`); // nothing chosen (yet): the players judge
    const CODES: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    // Several values when each player chose one ("a type chosen this way"): any of them.
    const values = chosen.split('|');
    const one = (value: string) => (kind === 'creature_type' ? isSub(value)
      : kind === 'color' ? (obj.colors ? obj.colors.includes(CODES[value] ?? value) : null)
      : kind === 'card_type' ? types.includes(value.toLowerCase())
      : obj.name ? obj.name.toLowerCase() === value.toLowerCase() : null);
    const each = values.map(one);
    const is = each.some((x) => x === true) ? true : each.some((x) => x === null) ? null : false;
    if (is === null) return null;
    if (is !== want) return false;
  }
  if (spec.supertypes && !spec.supertypes.every((t) => types.includes(t))) return false;
  if (spec.notSupertypes && spec.notSupertypes.some((t) => types.includes(t))) return false;
  const whose = (w: ObjectSpec['controller'], seat: SeatId | undefined): boolean | null => {
    if (w === undefined || w === 'any') return true;
    if (seat === undefined) return dunno('who controls it');
    if (typeof w === 'object') return seat === w.seat;
    if (w === 'you') return seat === p.controller;
    if (w === 'opponent' || w === 'any_opponent') return seat !== p.controller;
    if (w === 'that_player') return p.thatPlayer === undefined ? dunno('which player "that player" is') : seat === p.thatPlayer;
    return dunno(`"${w.replace(/_/g, ' ')}"`);
  };
  const c = whose(spec.controller, obj.controller);
  if (c !== true) return c;
  const o = whose(spec.owner, obj.owner);
  if (o !== true) return o;
  for (const i of spec.is ?? []) {
    if (i === 'token' && !obj.isToken) return false;
    if (i === 'nontoken' && obj.isToken) return false;
    if (i === 'tapped' && obj.tapped !== true) return obj.tapped === undefined ? dunno('whether it is tapped') : false;
    if (i === 'untapped' && obj.tapped !== false) return obj.tapped === undefined ? dunno('whether it is tapped') : false;
    if (i === 'commander' && !obj.commander) return false;
    if (i === 'face_down') {
      if (obj.faceDown === undefined) return dunno('whether it is face down');
      if (!obj.faceDown) return false;
      continue;
    }
    // 708.2: face up = not face down.
    if (i === 'face_up') {
      if (obj.faceDown === undefined) return dunno('whether it is face down');
      if (obj.faceDown) return false;
      continue;
    }
    if (i === 'attacking' || i === 'blocking' || i === 'modified') {
      const v = obj[i];
      if (v === undefined) return dunno(`whether it is ${i}`);
      if (!v) return false;
      continue;
    }
    // 700.6: historic = legendary, an artifact, or a Saga.
    if (i === 'historic') { if (!(types.includes('legendary') || types.includes('artifact') || subtypes.includes('saga'))) return false; continue; }
    if (i === 'ring_bearer') { if (!obj.ringBearer) return false; continue; } // 701.54e
    // 701.15 / 701.60: designations the permanent carries.
    if (i === 'goaded' || i === 'suspected' || i === 'renowned' || i === 'monstrous') { if (!obj[i]) return false; continue; }
    // "enchanted" / "equipped": an Aura / Equipment is attached to it (301.5, 303.4).
    if (i === 'enchanted' || i === 'equipped') {
      const on = obj.was ? obj.was.wearing ?? [] : obj.attachedLines ?? attachedTo(obj.iid); // (603.10a: as it left)
      if (on === null) return dunno(`whether it is ${i}`);
      if (!on.some((t) => hasType(t, i === 'enchanted' ? 'aura' : 'equipment'))) return false;
      continue;
    }
    if (!['token', 'nontoken', 'tapped', 'untapped', 'commander'].includes(i)) return dunno(`"${i}"`);
  }
  for (const st of [...(spec.stat ? [spec.stat] : []), ...(spec.stats ?? [])]) {
    // 208.3: a permanent that isn't a creature has no power or toughness: it fits no "with power 4 or greater", nor "2 or less".
    if (obj.noPt && st.stat !== 'mana_value') return false;
    // A number, or one worked out from the table ("power less than this creature's power", "mana value X or less").
    // ("The number of cards in its controller's graveyard": of whoever controls the object being judged.)
    const v = typeof st.value === 'number' ? st.value : p.amount ? p.amount(ofItsController(st.value, obj.controller)) : null;
    // (208.1, 613.4: "total power and toughness": the two current values of that one creature, added.)
    const got = st.stat === 'power_and_toughness' ? (obj.power === undefined || obj.toughness === undefined ? undefined : obj.power + obj.toughness) : st.stat === 'power' ? obj.power : st.stat === 'toughness' ? obj.toughness : obj.manaValue;
    if (v === null || got === undefined) return dunno(v === null ? `the number its ${st.stat.replace(/_/g, ' ')} is compared with` : `its ${st.stat.replace(/_/g, ' ')}`);
    if (!compare(got, st.op, v)) return false;
  }
  // 202.3: "with even (odd) mana values"; zero is even.
  if (spec.manaValueParity) {
    if (obj.manaValue === undefined) return dunno('its mana value');
    if ((obj.manaValue % 2 === 0) !== (spec.manaValueParity === 'even')) return false;
  }
  if (spec.hasKeywordAny) {
    if (!obj.keywords) return dunno('its keywords');
    if (!spec.hasKeywordAny.some((k) => obj.keywords!.includes(k.toLowerCase()))) return false;
  }
  if (spec.attackedThisTurn && obj.attackedThisTurn !== true) return obj.attackedThisTurn === undefined ? dunno('whether it attacked this turn') : false;
  if (spec.attackingWhom) {
    if (obj.attacking === false) return false;
    if (obj.attackingSeat === undefined) return dunno('whom it is attacking');
    if (spec.attackingWhom === 'you' && obj.attackingSeat !== p.controller) return false;
    if (spec.attackingWhom === 'opponent' && obj.attackingSeat === p.controller) return false;
    if (spec.attackingWhom === 'that_player') { if (p.thatPlayer === undefined) return dunno('which player "that player" is'); if (obj.attackingSeat !== p.thatPlayer) return false; }
  }
  if (spec.position) {
    if (!obj.libraryPosition) return dunno('where in the library it is');
    if (obj.libraryPosition !== spec.position) return false;
  }
  if (spec.castFrom || spec.notCastFrom) {
    if (!obj.castFrom) return dunno('where it was cast from');
    if (spec.castFrom && !spec.castFrom.includes(obj.castFrom as never)) return false;
    if (spec.notCastFrom && spec.notCastFrom.includes(obj.castFrom as never)) return false;
  }
  if (spec.hasXInCost && obj.hasXInCost !== true) return obj.hasXInCost === undefined ? dunno('its mana cost') : false;
  if (spec.exiledWith) {
    if (!obj.exiledWith) return obj.castFrom !== undefined && obj.castFrom !== 'exile' ? false : dunno('which card exiled it');
    if (!p.sourceIid || !obj.exiledWith.includes(p.sourceIid)) return false;
  }
  if (spec.sharesCreatureTypeWith) {
    const others = p.creatureTypesOf?.(spec.sharesCreatureTypeWith) ?? null;
    if (others === null) return dunno(`the creature types of ${spec.sharesCreatureTypeWith === 'commander' ? 'your commander' : spec.sharesCreatureTypeWith === 'this' ? 'this card' : 'that card'}`);
    const mine = creatureTypes(obj);
    const shares = (theirs: string[]) => (mine.includes('*') ? theirs.length > 0 : theirs.includes('*') ? mine.length > 0 : mine.some((t) => theirs.includes(t)));
    if (!others.some(shares)) return false;
  }
  if (spec.notSharesCreatureTypeWith) {
    const others = p.creatureTypesOf?.(spec.notSharesCreatureTypeWith) ?? null;
    if (others === null) return dunno('the creature types of the creatures that convoked it');
    const mine = creatureTypes(obj);
    const shares = (theirs: string[]) => (mine.includes('*') ? theirs.length > 0 : theirs.includes('*') ? mine.length > 0 : mine.some((t) => theirs.includes(t)));
    if (others.some(shares)) return false;
  }
  if (spec.hasCounter) {
    if (!obj.counters) return dunno('its counters');
    const any = Object.values(obj.counters).some((n) => n > 0);
    if (spec.hasCounter === 'any' ? !any : !(obj.counters[spec.hasCounter] > 0)) return false;
  }
  if (spec.lacksCounter) {
    if (!obj.counters) return null;
    if (obj.counters[spec.lacksCounter] > 0) return false;
  }
  if (spec.noCounters) {
    if (!obj.counters) return dunno('its counters');
    if (Object.values(obj.counters).some((n) => n > 0)) return false;
  }
  const CODE: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
  if (spec.colors || spec.notColors) {
    if (!obj.colors) return dunno('its colours');
    const has = (c: string) => (c === 'colorless' ? obj.colors!.length === 0 : c === 'multicolored' ? obj.colors!.length > 1 : obj.colors!.includes(CODE[c] ?? c));
    if (spec.colors && !spec.colors.some(has)) return false;
    if (spec.notColors && spec.notColors.some(has)) return false;
  }
  // "that entered this turn", "that came under your control this turn": unknown → ask, never guess.
  if (spec.toughnessOverPower) { if (obj.power === undefined || obj.toughness === undefined) return dunno('its power and toughness'); if (!(obj.toughness > obj.power)) return false; }
  if (spec.enteredThisTurn && obj.enteredThisTurn !== true) return obj.enteredThisTurn === undefined ? dunno('whether it entered this turn') : false;
  if (spec.controlledThisTurn && obj.controlledThisTurn !== true) return obj.controlledThisTurn === undefined ? dunno('whether it came under your control this turn') : false;
  if (spec.named && (!obj.name || !spec.named.includes(obj.name))) return obj.name ? false : dunno('its name');
  // "not named X": a face-down permanent has no name (708.2), so it isn't named X.
  if (spec.notNamed && obj.name === undefined) return dunno('its name');
  if (spec.notNamed && obj.name && spec.notNamed.includes(obj.name)) return false;
  // "with the same name as that creature" (201.2: an object with no name shares a name with nothing).
  if (spec.sameNameAs) {
    const other = p.nameOf ? p.nameOf(spec.sameNameAs) : nameOnTable(spec.sameNameAs === 'this' ? p.sourceIid : p.thatIid);
    if (other === null || obj.name === undefined) return dunno(`the name of ${spec.sameNameAs === 'this' ? 'this card' : 'that card'}`);
    if (!obj.name || obj.name !== other) return false;
  }
  if (spec.manaCostIn) {
    if (obj.manaCost === undefined) return dunno('its mana cost');
    if (!spec.manaCostIn.includes(obj.manaCost)) return false;
  }
  if (spec.attachedWith) {
    const on = obj.was ? obj.was.wearing ?? [] : obj.attachedLines ?? attachedTo(obj.iid);
    if (on === null) return dunno('what is attached to it');
    const each = on.map((typeLine) => fitsObject({ ...spec.attachedWith!, quantifier: 'a', controller: undefined, noun: undefined }, { controller: obj.controller, typeLine }, { controller: p.controller }));
    if (!each.some((x) => x === true)) return each.some((x) => x === null) ? dunno('what is attached to it') : false;
  }
  if (spec.notController === 'you' && obj.controller === p.controller) return false;
  // "tokens created with this": the engine notes the maker on each token as it is created.
  if (spec.saddledThis) {
    if (!obj.saddled) return dunno('which creatures saddled it');
    if (!p.sourceIid || !obj.saddled.includes(p.sourceIid)) return false;
  }
  if (spec.createdWith === 'this' && (!obj.isToken || !p.sourceIid || obj.createdWith !== p.sourceIid)) return false;
  // "that mana from a Treasure was spent to cast".
  if (spec.manaSpentFrom) {
    if (!obj.manaFrom) return dunno("which permanents' mana paid for it");
    const each = obj.manaFrom.map((typeLine) => fitsObject({ ...spec.manaSpentFrom!, quantifier: 'a', controller: undefined, noun: undefined }, { controller: obj.controller, typeLine }, { controller: p.controller }));
    if (!each.some((x) => x === true)) return each.some((x) => x === null) ? dunno("which permanents' mana paid for it") : false;
    // Mana from elsewhere was floating too and not all of it was spent: the engine can't say which paid.
    if (obj.manaFromUnsure && !each.every((x) => x === true)) return dunno("which permanents' mana paid for it");
  }
  // "the first spell you cast from exile each turn": count the earlier ones that fit the same words.
  if (spec.nthThisTurn !== undefined) {
    if (!p.earlierSpells) return dunno('the spells cast earlier this turn');
    const rest: ObjectSpec = { ...spec, nthThisTurn: undefined, quantifier: 'a' };
    const earlier = p.earlierSpells.map((o) => fitsObject(rest, o, { ...p, earlierSpells: undefined, unsure: undefined }));
    if (earlier.some((x) => x === null)) return dunno('the spells cast earlier this turn');
    if (earlier.filter((x) => x === true).length + 1 !== spec.nthThisTurn) return false;
  }
  if (spec.hasKeyword && !(obj.keywords ?? []).includes(spec.hasKeyword.toLowerCase())) return obj.keywords ? false : dunno('its keywords');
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

/** Type lines of the permanents attached to `iid` on the table the engine holds (Auras, Equipment); null when it can't see. */
function attachedTo(iid: string | undefined): string[] | null {
  const t = choiceTable;
  return t && iid && t.cards[iid] ? attachmentLines(t, iid) : null;
}
export function attachmentLines(t: TableState, iid: string): string[] {
  const out: string[] = [];
  for (const p of t.players) for (const x of p.zones.battlefield) {
    const c = t.cards[x];
    if (!c || c.attachedTo !== iid) continue;
    const d = t.defs[defIdOf(c)];
    out.push(c.faceDown ? 'Creature' : c.chosen?.bestowed ? bestowedLine(d?.typeLine ?? '') : d?.faces?.[c.faceIndex]?.typeLine ?? ownTypeLine(d));
  }
  return out;
}

/** A card's name as the table has it now ('' face down: no name, 708.2); null when the engine can't see it. */
function nameOnTable(iid: string | null | undefined): string | null {
  const c = iid ? choiceTable?.cards[iid] : undefined;
  const d = c && choiceTable?.defs[defIdOf(c)];
  if (!c || !d) return null;
  return c.faceDown ? '' : d.faces?.[c.faceIndex]?.name ?? ownName(d);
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
  // 712.6c-e: a back face that is up has its own colours (its mana cost or colour indicator; a land has none), and a
  // modal one its own mana cost; a transforming one keeps the front's mana value, and a copy of it has 0 (712.6d).
  const back = !c.faceDown && c.faceIndex > 0 && face ? face : null;
  const backCost = back ? back.manaCost : undefined;
  const backColors = back ? back.colors ?? (backCost ? costColors(backCost) : /\bLand\b/.test((back.typeLine ?? '').split(' — ')[0]) ? [] : null) : null;
  const backValue = !back ? null : isModalDfc(d) ? (backCost !== undefined || /\bLand\b/.test((back.typeLine ?? '').split(' — ')[0]) ? halfManaValue(backCost ?? null) : null) : c.copyOf ? 0 : null;
  const value = defManaValue(d);
  // 709.5: a Room on the battlefield is only its unlocked doors.
  const room = !c.faceDown && !face && d.name.includes(' // ') && table.players.some((p) => p.zones.battlefield.includes(iid)) ? roomNow(d, c.chosen) : null;
  return {
    // 708.2: face down it has no name, no colour, no mana cost (and the shared state must not carry them).
    // An adventurer card is only its permanent half off the stack; a Room's doors share one type line (rules/engine/halves.ts).
    iid, name: c.faceDown || d.id === 'token:face-down-copy' ? '' : room ? room.name : face?.name ?? ownName(d), controller: c.controller, owner: c.owner,
    typeLine: c.faceDown ? 'Creature' : face?.typeLine ?? ownTypeLine(d),
    ...(c.goadedBy?.length ? { goaded: true } : {}), ...(c.chosen?.suspected ? { suspected: true } : {}), ...(c.chosen?.ringBearer ? { ringBearer: true } : {}), ...(c.chosen?.renowned ? { renowned: true } : {}), ...(c.monstrous ? { monstrous: true } : {}),
    isToken: c.isToken, tapped: c.tapped, commander: c.commander === true, faceDown: c.faceDown === true, counters: c.counters, colors: c.faceDown ? [] : room ? room.colors : backColors ?? d.colors ?? [],
    // 202.3: the number the card data gives, else worked out from its mana cost; left out when neither is known (never 0 by default).
    ...(c.faceDown ? { manaValue: 0 } : room ? { manaValue: room.manaValue } : backValue !== null ? { manaValue: backValue } : value !== undefined ? { manaValue: value } : {}),
    ...(c.faceDown ? {} : room ? { hasXInCost: false, manaCost: room.manaCost } : back ? { hasXInCost: false, manaCost: (isModalDfc(d) ? backCost : null) ?? '' } : { hasXInCost: /\{X\}/.test(cardFront(d).manaCost ?? ''), manaCost: cardFront(d).manaCost ?? '' }),
    ...(c.isToken && c.chosen?.createdWith ? { createdWith: c.chosen.makerLeft ?? c.chosen.createdWith } : {}),
    // "cards exiled with this": the engine notes the exiling permanent on the card while it stays in exile.
    ...(c.chosen?.exiledWith ? { exiledWith: [c.chosen.exiledWith] } : {}),
    ...(extra.pt ? { power: extra.pt.power, toughness: extra.pt.toughness } : {}),
    ...(extra.keywords ? { keywords: extra.keywords } : {}),
  };
}
