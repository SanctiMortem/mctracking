/**
 * Card behaviour: what a card DOES, as data (docs/RULES_ENGINE_PLAN.md §4).
 *
 * One record per card (Scryfall oracle_id), not per pair of cards. The
 * engine works out interactions by combining these records with the rules:
 * Blood Artist's record says "when a creature dies → target player loses 1
 * life, you gain 1"; Ashnod's Altar's says "sacrifice a creature: add {C}{C}".
 * Nobody has to write down the Blood Artist + Ashnod's Altar pair.
 *
 * Records come from three places, and keep where they came from:
 *   'reader'    produced automatically from oracle text (rules/behaviour/read.ts)
 *   'council'   written or checked by a batch review (several agents, cross-checked against rulings)
 *   'confirmed' accepted or corrected by a player during a game
 * Every change is a new version; nothing is overwritten (same soft-history
 * rule as match_events).
 *
 * Vocabulary is deliberately small and grows by need. Anything the schema
 * can't express yet is kept as `{ kind: 'unparsed', text }`, so a card is
 * never silently wrong: the table falls back to manual play for that ability.
 */

export type Zone = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'command' | 'stack';

/** Who or what an effect points at. */
export type Who =
  | 'you'
  | 'each_opponent'
  | 'each_player'
  | 'target_player'
  | 'target_opponent'
  | 'controller_of_target'
  | 'it'; // the card itself ("this creature")

/** A set of objects, described the way card text does ("target nonland permanent an opponent controls"). */
export interface ObjectSpec {
  /** 'target' needs a choice on cast/activation; 'each'/'all' don't; 'this' is the source. */
  quantifier: 'target' | 'each' | 'this' | 'up_to_target' | 'another_target' | 'another_each' | 'a' | 'equipped' | 'enchanted';
  count?: number | 'X';
  /** Card types that must all match: ['artifact','creature'] for "artifact creature". */
  types?: string[];
  /** At least one must match: ['artifact','enchantment'] for "artifact or enchantment". */
  anyTypes?: string[];
  /** What the text calls it: 'permanent', 'card', 'spell' (or 'creature' etc. when that's the noun). */
  noun?: 'permanent' | 'card' | 'spell' | 'object';
  /** Types that must not match: ['land'] for "nonland". */
  notTypes?: string[];
  subtypes?: string[];
  controller?: 'you' | 'opponent' | 'any';
  zone?: Zone;
  /** Extra restrictions the vocabulary doesn't cover yet, kept as text for a human. */
  other?: string;
}

export type Amount = number | 'X' | { countOf: ObjectSpec } | { text: string };

export type Effect =
  | { kind: 'draw'; who: Who; amount: Amount }
  | { kind: 'discard'; who: Who; amount: Amount; random?: boolean }
  | { kind: 'mill'; who: Who; amount: Amount }
  | { kind: 'damage'; to: ObjectSpec | Who | 'any_target'; amount: Amount }
  | { kind: 'gain_life'; who: Who; amount: Amount }
  | { kind: 'lose_life'; who: Who; amount: Amount }
  | { kind: 'destroy'; what: ObjectSpec; noRegenerate?: boolean }
  | { kind: 'exile'; what: ObjectSpec }
  | { kind: 'sacrifice'; who: Who; what: ObjectSpec }
  | { kind: 'bounce'; what: ObjectSpec; to: 'hand' | 'library_top' | 'library_bottom' }
  | { kind: 'counter_spell'; what: ObjectSpec }
  | { kind: 'tap' | 'untap'; what: ObjectSpec }
  | { kind: 'pump'; what: ObjectSpec; power: Amount; toughness: Amount; duration: 'end_of_turn' | 'permanent' }
  | { kind: 'grant'; what: ObjectSpec; keywords: string[]; duration: 'end_of_turn' | 'permanent' }
  | { kind: 'add_counters'; what: ObjectSpec; counter: string; amount: Amount }
  | { kind: 'create_token'; who: Who; amount: Amount; token: { name: string; power?: string; toughness?: string; colors?: string[]; types: string[]; keywords?: string[] } }
  | { kind: 'add_mana'; produces: string[]; amount?: Amount; choice?: 'one_of' | 'any_color' | 'commander_identity' }
  | { kind: 'search_library'; who: Who; what: ObjectSpec; to: Zone; tapped?: boolean; reveal?: boolean }
  | { kind: 'scry' | 'surveil'; who: Who; amount: Amount }
  | { kind: 'return_from_graveyard'; what: ObjectSpec; to: Zone }
  | { kind: 'choose_modes'; min: number; max: number; modes: Effect[][] }
  | { kind: 'unparsed'; text: string };

/** Game events a triggered ability listens for. Mirrors what TableEvents (and later steps) can report. */
export type TriggerEvent =
  | { on: 'enters'; what: ObjectSpec }
  | { on: 'dies'; what: ObjectSpec }
  | { on: 'leaves'; what: ObjectSpec }
  | { on: 'attacks'; what: ObjectSpec }
  | { on: 'deals_combat_damage_to_player'; what: ObjectSpec }
  | { on: 'cast'; what: ObjectSpec; who: 'you' | 'opponent' | 'any' }
  | { on: 'step'; step: 'upkeep' | 'draw' | 'end' | 'combat'; whose: 'your' | 'each' | 'opponent' }
  | { on: 'draws'; who: 'you' | 'opponent' | 'any' }
  | { on: 'gains_life'; who: 'you' | 'opponent' | 'any' }
  | { on: 'landfall'; who: 'you' | 'opponent' | 'any' }
  | { on: 'unparsed'; text: string };

export type Cost =
  | { kind: 'mana'; mana: string } // "{2}{G}"
  | { kind: 'tap' }
  | { kind: 'untap' }
  | { kind: 'sacrifice'; what: ObjectSpec }
  | { kind: 'pay_life'; amount: Amount }
  | { kind: 'discard'; amount: Amount }
  | { kind: 'loyalty'; amount: number }
  | { kind: 'unparsed'; text: string };

/** Continuous effects, tagged with their rule 613 layer so the engine can order them. */
export type StaticEffect =
  | { kind: 'pump_all'; what: ObjectSpec; power: number; toughness: number; layer: '7c' }
  | { kind: 'grant_all'; what: ObjectSpec; keywords: string[]; layer: '6' }
  | { kind: 'cost_change'; what: ObjectSpec; delta: string }
  | { kind: 'cant'; what: ObjectSpec; action: 'block' | 'attack' | 'be_blocked' | 'be_countered' | 'untap' }
  | { kind: 'unparsed'; text: string };

export type Ability =
  | { kind: 'keyword'; name: string; /** "{2}" for Ward {2}, "red" for Protection from red. */ param?: string; rule?: string }
  | { kind: 'triggered'; event: TriggerEvent; condition?: string; optional?: boolean; effects: Effect[] }
  | { kind: 'activated'; costs: Cost[]; effects: Effect[]; isManaAbility: boolean; timing?: 'sorcery' }
  | { kind: 'static'; effect: StaticEffect }
  | { kind: 'replacement'; effect: { kind: 'enters_tapped'; unless?: string } | { kind: 'unparsed'; text: string } }
  | { kind: 'spell'; effects: Effect[]; additionalCosts?: Cost[] }
  | { kind: 'unparsed'; text: string };

export type BehaviourSource = 'reader' | 'council' | 'confirmed';

export interface CardBehaviour {
  oracleId: string;
  name: string;
  /** One entry per face (split, transform, MDFC, adventure); one for normal cards. */
  faces: { name: string; abilities: Ability[] }[];
  source: BehaviourSource;
  /** Bumped on every change; older versions stay in history. */
  version: number;
  /** Schema version, so old records can be re-read when the vocabulary grows. */
  schema: 1;
}

/** True when every ability is understood (nothing left as `unparsed` anywhere inside). */
export function isComplete(b: CardBehaviour): boolean {
  return !JSON.stringify(b.faces).includes('"unparsed"');
}
