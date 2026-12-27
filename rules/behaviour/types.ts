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

/** Who an effect points at. */
export type Who =
  | 'you'
  | 'each_opponent'
  | 'each_player'
  | 'each_other_player'
  /** Every opponent except the one the ability already singled out. */
  | 'each_other_opponent'
  /** Any single opponent, in a condition or amount ("an opponent controls more lands than you" is true if one of them does). */
  | 'any_opponent'
  | 'target_player'
  | 'target_opponent'
  | 'controller_of_target'
  | 'owner_of_target'
  /** The player in the triggering event ("whenever an opponent casts a spell, … unless that player pays"). */
  | 'that_player'
  /** Controller / owner of the object the ability is talking about ("that creature's controller"). */
  | 'its_controller'
  | 'its_owner'
  | 'defending_player'
  | 'attacking_player'
  /** Of the numbers players chose in secret as this resolves: whoever chose the highest; everyone who didn't choose the lowest. */
  | 'chose_highest_number'
  | 'not_lowest_number'
  | 'chosen_player'
  | 'enchanted_player'
  /** The players chosen as the source entered ("choose two players"): in an event, any one of them. */
  | 'chosen_players'
  /** The chosen player(s) other than the one the event is about ("the other chosen player"). */
  | 'other_chosen_player'
  /** "Each opponent attacking that player": your opponents with a creature attacking the player the ability is about. */
  | 'each_opponent_attacking_that_player'
  | 'it' // the card itself ("this creature")
  /** "The exiled card's owner": the owner of the card this permanent's other ability exiled (607.2a); nobody when it exiled nothing. */
  | 'owner_of_exiled';

export type Comparison = '<' | '<=' | '==' | '>=' | '>' | '!=';

/** A set of objects, described the way card text does ("target nonland permanent an opponent controls"). */
export interface ObjectSpec {
  /**
   * 'target' needs a choice on cast/activation; 'each'/'all' don't; 'this' is the source.
   * 'this_or_another' is "this or another creature"; 'that' is the object the event or the
   * previous effect was about ("that creature", "it", "the exiled card"); 'chosen' is an
   * untargeted choice made on resolution ("a creature of their choice", "choose a creature").
   */
  quantifier:
    | 'target' | 'each' | 'this' | 'up_to_target' | 'another_target' | 'another_each' | 'a'
    | 'equipped' | 'enchanted' | 'this_or_another' | 'another' | 'that' | 'chosen' | 'one_or_more'
    /** "up to N other target …": targets that must differ from the ability's earlier target. */
    | 'up_to_another_target'
    /** "any number of target …" (often with `totalManaValue`). */
    | 'any_number_target'
    /** An untargeted choice of up to `count` ("return up to two creature cards"). */
    | 'up_to'
    /** An untargeted choice of any number ("sacrifice any number of lands"). */
    | 'any_number'
    /** One of the objects the previous effect just produced or moved ("put one of them onto the battlefield"). */
    | 'one_of_those'
    /** The permanent whose ability the effect before this one countered or acted on ("that permanent loses all abilities"). */
    | 'source_of_that'
    /** Every object this ability's own `choose` effects chose as it resolved so far ("destroy one of the chosen permanents"). */
    | 'chosen_this_way';
  /** How many. With 'one_of_those': how many of those may be chosen (default 1; with `min: 0`, "up to N of them"). */
  count?: number | 'X';
  /** Fewest targets allowed when not all `count` are required ("one or two targets": count 2, min 1). With 'one_of_those': fewest chosen (0: "up to"). */
  min?: number;
  /** Card types that must all match: ['artifact','creature'] for "artifact creature". */
  types?: string[];
  /** At least one must match: ['artifact','enchantment'] for "artifact or enchantment". */
  anyTypes?: string[];
  /** What the text calls it: 'permanent', 'card', 'spell' (or 'creature' etc. when that's the noun). */
  noun?: 'permanent' | 'card' | 'spell' | 'object' | 'ability' | 'spell_or_ability' | 'token' | 'graveyard' | 'hand' | 'library';
  /** Types that must not match: ['land'] for "nonland". */
  notTypes?: string[];
  /** Subtypes, any of: ['Plains','Island'] for "Plains or Island". */
  subtypes?: string[];
  notSubtypes?: string[];
  supertypes?: ('legendary' | 'basic' | 'snow')[];
  /** "nonbasic", "nonlegendary". */
  notSupertypes?: ('legendary' | 'basic' | 'snow')[];
  /** Any of these colours ('white', …, 'colorless', 'multicolored'). */
  colors?: string[];
  notColors?: string[];
  /** 'any_opponent': one single opponent's objects, for counts compared with yours. */
  controller?: 'you' | 'opponent' | 'any' | 'that_player' | 'target_player' | 'defending_player' | 'any_opponent'
    /** Inside the number of a `stat` filter: the controller of the object being judged ("the number of cards in its controller's graveyard"). */ | 'its_controller'
    /** That player, by seat: what the engine writes in place of 'its_controller', never a record. */ | { seat: number };
  owner?: 'you' | 'opponent' | 'any' | 'that_player' | 'target_player';
  zone?: Zone;
  /** "From your hand and/or graveyard": in any of these zones, one count for all of them (instead of `zone`). */
  zones?: Zone[];
  /** Milled by this same resolution ("from among those cards", after a mill). */
  milledThisWay?: true;
  /** "A card in your hand drawn this turn": known to its owner's phone only. */
  drawnThisTurn?: true;
  /** "with power 4 or greater", "with mana value 3 or less". */
  stat?: { stat: 'power' | 'toughness' | 'mana_value' | /** Its power and toughness added together ("with total power and toughness 5 or less"). */ 'power_and_toughness'; op: Comparison; value: Amount };
  /** More stat filters that must all hold too ("with power 1 and toughness 1", Pendelhaven). */
  stats?: { stat: 'power' | 'toughness' | 'mana_value' | 'power_and_toughness'; op: Comparison; value: Amount }[];
  /** "With even mana values" / "odd" (zero is even): the object's or spell's mana value (202.3). */
  manaValueParity?: 'even' | 'odd';
  /** States that must hold. */
  is?: (/** 701.54: its controller's Ring-bearer. */ 'ring_bearer' | 'tapped' | 'untapped' | 'attacking' | 'blocking' | 'token' | 'nontoken' | 'commander' | 'face_down' | 'enchanted' | 'equipped' | 'modified' | 'historic' | /** Not face down (708). */ 'face_up' | /** Goaded now (701.15), by an effect or by an Aura that says so. */ 'goaded' | /** Suspected (701.60). */ 'suspected' | /** Renowned (702.112b), monstrous (701.37b). */ 'renowned' | 'monstrous')[];
  /** "with a +1/+1 counter on it". */
  /** A counter kind, or 'any' for a counter of any kind. */
  hasCounter?: string;
  hasKeyword?: string;
  /** "with no counters on it". */
  noCounters?: boolean;
  /** "without a +1/+1 counter on it" (undying, persist: "if it had no +1/+1 counters on it"). */
  lacksCounter?: string;
  /** "without flying". */
  lacksKeyword?: string;
  /** For spells: the zone they were cast from is one of these / none of these. */
  castFrom?: Zone[];
  notCastFrom?: Zone[];
  attackedThisTurn?: boolean;
  /** "with {X} in its cost". */
  hasXInCost?: boolean;
  /** The target may be a player instead ("target opponent or planeswalker", "an opponent or a permanent they control"). */
  orPlayer?: 'any' | 'opponent' | 'that_player' | /** "you or a permanent you control". */ 'you';
  /** "of the chosen type" / "of the chosen colour" (see the card's `as_enters_choose`). */
  ofChosen?: 'creature_type' | 'color' | 'card_type' | 'name';
  /** The card's exact English name is one of these ("a card named …"). */
  named?: string[];
  /** Matches if any of these filters does: "target creature, or target nonbasic land" (each alternative keeps its own restrictions). */
  anyOf?: ObjectSpec[];
  /** Not the card this ability is on ("up to two other target creatures" on a creature). */
  notThis?: boolean;
  /** Not the permanent this Aura or Equipment is attached to ("target creature other than enchanted creature"). */
  notHost?: boolean;
  /** Not the object the ability already picked ("each other creature" after "target creature"). */
  notThat?: boolean;
  /** Has at least one of these keywords. */
  hasKeywordAny?: string[];
  notOfChosen?: 'creature_type' | 'color' | 'card_type' | 'name';
  /** Shares a creature type with your commander / this card / the object just mentioned. */
  sharesCreatureTypeWith?: 'commander' | 'this' | 'that';
  /** "attacking you", "attacking one of your opponents". */
  attackingWhom?: 'you' | 'opponent' | 'that_player';
  /** "cards exiled with this". */
  exiledWith?: 'this';
  /** "the top card of your library" (with zone 'library'). */
  position?: 'top' | 'bottom';
  /** For abilities on the stack: "target triggered ability". */
  abilityKind?: 'triggered' | 'activated';
  /** "with a single target". */
  singleTarget?: boolean;
  /** The chosen objects' mana values add up to this at most / at least. */
  totalManaValue?: { op: Comparison; value: Amount };
  /** "spells that target this": the spell or ability has this among its targets. */
  targets?: ObjectSpec;
  /** The objects chosen must share a creature type with each other. */
  shareCreatureType?: boolean;
  /** "that entered this turn" / "that entered the battlefield this turn". */
  enteredThisTurn?: boolean;
  /** "With toughness greater than its power": each object's own two numbers. */
  toughnessOverPower?: true; /** With `that`, for the words: what a cost took or chose ("the sacrificed creature"). */ paid?: 'sacrificed' | 'discarded' | 'chosen' | 'exiled' | 'revealed';
  /** "that came under your control this turn" (it entered, or its controller changed, this turn). */
  controlledThisTurn?: boolean;
  /** How many, when the number is worked out ("up to X target creatures, where X is …"): overrides `count`. */
  countAmount?: Amount;
  /** Has the same name as the object the ability is about / as this card ("with the same name as that creature"). */
  sameNameAs?: 'that' | 'this';
  /** Its name is none of these ("not named Tiamat"). */
  notNamed?: string[];
  /** The objects chosen must all have different names (a limit on the whole choice). */
  differentNames?: boolean;
  /** The objects chosen must each have a different mana value (a limit on the whole choice). */
  differentManaValues?: boolean;
  /** Its printed mana cost is one of these ("with mana cost {0} or {1}"). */
  manaCostIn?: string[];
  /** The chosen objects' powers add up to this at most / at least (a limit on the whole choice). */
  totalPower?: { op: Comparison; value: Amount };
  /** "a card you didn't control": its controller (its owner, off the battlefield) isn't you. */
  notController?: 'you';
  /** "with a Communicator attached to it": something fitting this is attached to it. */
  attachedWith?: ObjectSpec;
  /** "tokens created with this": tokens an ability of this permanent made (the engine notes it as they are created). */
  createdWith?: 'this';
  /** For a spell: it is the Nth spell fitting the rest of this description its controller cast this turn ("the first spell you cast from exile each turn"). */
  nthThisTurn?: number;
  /** For a spell: mana from a permanent fitting this was spent to cast it ("that mana from a Treasure was spent to cast"). */
  manaSpentFrom?: ObjectSpec;
  /** The objects chosen must each have a different controller ("for each opponent, up to one target permanent that player controls"). */
  differentControllers?: boolean;
  /** The objects chosen must all have the same controller ("two target creatures controlled by the same opponent": a limit on the whole choice). */
  sameController?: boolean;
  /** "Except those that share a creature type with a creature that convoked this spell": it shares none with them. */
  notSharesCreatureTypeWith?: 'convoked';
  /** "That weren't put there this way": not a card this same resolution moved into that zone (Bringer of the Last Gift). */
  notPutThereThisWay?: boolean;
  /** "All nonland permanents not chosen this way": none of what this resolution's own `choose` effects chose. */
  notChosenThisWay?: boolean;
  /** "A creature that saddled it this turn" (702.171c): tapped to pay a saddle cost of this permanent this turn. */
  saddledThis?: boolean;
  /** With `anyTypes`, a limit on the whole choice: at most one for each of the types ("a creature card and/or a land card": count 2). */
  oneOfEach?: boolean;
  /** Extra restrictions the vocabulary doesn't cover yet, kept as text for a human. */
  other?: string;
}

export type Amount =
  | number
  | 'X'
  | { countOf: ObjectSpec }
  /** "for each mana from a Treasure spent to cast them" (with `enters_with_counters` about another permanent): how much mana permanents like this made that paid for the permanent entering. */
  | { manaSpentFrom: ObjectSpec }
  /** "equal to its power", "equal to that card's mana value". */
  | { stat: 'power' | 'toughness' | 'mana_value'; of: ObjectSpec }
  /** "the greatest power among creatures you control" / "the total power of …". */
  | { aggregate: 'greatest' | 'total'; stat: 'power' | 'toughness' | 'mana_value'; among: ObjectSpec }
  /** "for each burden counter on this". */
  | { counters: string; /** A permanent, or a player ("the number of experience counters you have", poison included). */ on: ObjectSpec | Who }
  | { devotion: string[] | 'chosen_color' }
  /** How many different names / powers / card types / colours there are among these ("lands with different names"). */
  | { distinct: 'name' | 'power' | 'card_type' | 'color'; among: ObjectSpec }
  /** How many times this happened so far this turn ("cards you've discarded this turn"). */
  | { thisTurn: TriggerEvent; /** Count the different objects involved, each once ("three or more creatures"), instead of the events. */ different?: true; /** Add up this stat of the objects involved instead of counting them. */ total?: 'mana_value' | 'power' | /** The damage dealt in those events ("dealt 4 or more damage this turn"). */ 'damage' }
  /** "the number of opponents you have" / players in the game. */
  | { countPlayers: 'opponents' | 'players'; /** Only the players for whom this holds, each taken as "that player" ("each opponent who lost life this turn"). */ where?: Condition }
  /** How many card types the object the ability is about (a spell being cast) shares with these cards ("for each card type they share with cards exiled with this"). */
  | { sharedCardTypes: { with: ObjectSpec } }
  /** A number produced earlier in the same ability: "that much", "the life lost this way". */
  | { ref: 'that_much' | 'life_lost_this_way' | 'life_gained_this_way' | 'damage_dealt_this_way' | 'cards_discarded_this_way' | 'cards_drawn_this_way' | 'number_chosen' | 'die_result' | 'times_kicked' | 'spells_cast_this_turn' | 'cards_in_hand' | 'life_total' | 'colors_among' | 'life_lost_this_turn' | 'mana_spent_to_cast' | 'damage_prevented' | 'times_resolved_this_turn' | 'life_gained_this_turn' | 'opponents_attacked_this_turn' | 'party_size' | 'destroyed_this_way' | 'sacrificed_this_way' | 'commander_casts' | /** The highest life total among the players still in the game (dethrone). */ 'greatest_life_total' | /** The life total players start the game with (40 in Commander). */ 'starting_life_total' | /** How many objects this resolution exiled so far ("that many" after "exile all …"). */ 'exiled_this_way'
      /** The most cards any one player discarded as this resolved (Windfall). */
      | 'greatest_discarded_this_way'
      /** The highest of the numbers players chose in secret as this resolved. */
      | 'highest_number_chosen'
      /** The mana the mana ability that triggered this produced. */
      | 'mana_produced'
      /** Melee (702.121a): the opponents (players, not their planeswalkers) you attacked with a creature in this combat's declaration. */
      | 'opponents_attacked_this_combat'
      /** How many different permanents this resolution put counters on ("if you put +1/+1 counters on five Dragons this way"). */
      | 'permanents_countered_this_way'
      /** The number of colours in your commanders' colour identity (903.4). */
      | 'commander_identity_colors'
      /** How much unspent mana that player has now ("as long as you have six or more unspent mana"). */
      | 'unspent_mana'
      /** The excess damage (120.4a, 120.10) this resolution dealt to permanents so far; with `of`, only to the permanents fitting it ("the excess damage dealt to that creature this way"). */
      | 'excess_damage_dealt_this_way'
      /** How many cards this resolution manifested or cloaked so far (701.40). */
      | 'manifested_this_way'; of?: ObjectSpec | Who }
  | { multiply: Amount; by: number; round?: 'down' | 'up' }
  /** Worked out as the spell is cast and kept on it ("creatures you controlled as you cast this spell"), whatever happens before it resolves. */
  | { asCast: Amount }
  | { sum: Amount[] }
  | { text: string };

export type Duration =
  | 'end_of_turn'
  | 'permanent'
  | 'until_your_next_turn'
  | 'until_end_of_your_next_turn'
  | 'this_combat'
  /** "for as long as this remains on the battlefield / you control this". */
  | 'while_source_on_battlefield'
  /** "for as long as you control this" (611.2b): also ends when the source changes controller. */
  | 'while_you_control_source'
  | 'until_your_next_end_step'
  | 'rest_of_game'
  /** "Doesn't untap during its controller's next untap step": until that untap step is over. */
  | 'until_controllers_next_untap';

/** A condition checked on resolution or continuously. `text` is the human-readable fallback. */
export type Condition =
  | string
  | { kind: 'controls'; who: Who; what: ObjectSpec; atLeast?: number; exactly?: number; fewerThan?: number }
  | { kind: 'compare'; left: Amount; op: Comparison; right: Amount }
  | { kind: 'turn'; whose: 'your' | 'not_your' | 'opponent' | 'that_player' }
  | { kind: 'kicked' | 'cast_from_graveyard' | 'cast_from_hand' | 'cast_from_exile' | 'was_cast' | 'did' | 'did_not' | 'foretold' | 'not_exerted_this_turn' | 'suspected' | /** 702.112b, 701.37b: designations on this permanent. */ 'renowned' | 'monstrous' | /** 720.3b (a Case), 701.64b: this permanent is solved / harnessed, until it leaves the battlefield. What works only then carries it: a static's or trigger's `condition`, an activated ability's `restriction` (702.169, 702.186). The keyword actions `solve` and `harness` give it. */ 'solved' | 'harnessed' | 'saddled' | 'full_party' | 'cleave_paid' | 'your_combat' | 'first_combat_this_turn' | 'city_blessing' | 'gift_promised' | 'bargained' | 'your_main_phase' | 'attached' | /** "If it's a combat phase" (anyone's), as an effect resolves. */ 'any_combat' | /** This turn's attackers haven't been declared yet ("cast only before attackers are declared"). */ 'before_attackers' | /** It is a combat phase (anyone's). */ 'during_combat' }
  /** The object the ability is about passes this filter ("if it's a creature card"). */
  /** 701.54c: the Ring has tempted you this many times or more this game. */
  | { kind: 'ring_tempted'; atLeast: number }
  | { kind: 'that_is'; what: ObjectSpec; /** About what this resolution's last effect moved ("if another Desert was returned this way", "if you put a Cave onto the battlefield this way"), not what the trigger is about. */ justMoved?: true }
  /** 702.138b: it was cast from a graveyard with an escape ability (the spell, or the permanent that spell became). */
  | { kind: 'escaped' }
  /** That player discarded a card like this as this resolves ("each opponent who didn't discard a nonland card this way", inside a `for_each` of players). */
  | { kind: 'discarded_this_way'; who: Who; what: ObjectSpec }
  /** It is this step or phase now ("during the declare attackers step"); `whose`: of your turn / an opponent's turn only. */
  | { kind: 'step'; step: 'upkeep' | 'draw' | 'main1' | 'main2' | 'combat' | 'declare_attackers' | 'declare_blockers' | 'combat_damage' | 'end_combat' | 'end'; whose?: 'your' | 'opponent' }
  /** Mana from a permanent fitting `what` was spent to cast it (the spell the ability is about, else this). */
  | { kind: 'mana_spent_from'; what: ObjectSpec }
  /** Something happened earlier this turn: give the `event` ("you created a token this turn"); `happened` is the worded fallback. */
  | { kind: 'this_turn'; event?: TriggerEvent; happened?: string }
  /** Something happened during the turn before this one ("if you had another creature enter under your control last turn"). */
  | { kind: 'last_turn'; event: TriggerEvent }
  | { kind: 'and' | 'or'; of: Condition[] }
  | { kind: 'not'; of: Condition }
  | { kind: 'text'; text: string }
  /** "If the {cost} cost was paid": the spell was cast for the card's own printed alternative cost (118.9), not for its mana cost or another permission's. */
  | { kind: 'alt_cost_paid' }
  /** 702.30a (echo): this came under your control since the beginning of your last upkeep. */
  | { kind: 'new_since_last_upkeep' }
  /** "If you do" after "you may cast this card from your graveyard …": it was cast through this card's own permission to be cast from there, not another card's. */
  | { kind: 'cast_this_way' };

/**
 * Predefined tokens (Treasure, Food, Clue, Blood, Map, …: rule 111.10) are given by name and types only;
 * the engine supplies their abilities from the rules, so records don't repeat them.
 */
export interface TokenSpec {
  name: string;
  power?: string;
  toughness?: string;
  /** Power and toughness when they are computed ("an X/X token, where X is …"); `power`/`toughness` then read "X". */
  sizeAmount?: Amount;
  colors?: string[];
  types: string[];
  keywords?: string[];
  /** Abilities the token has, beyond keywords. */
  abilities?: Ability[];
  /** "a token that's a copy of …" (name is then 'copy'). */
  copyOf?: ObjectSpec;
  /** What differs from the original, in a few words. Prefer `exceptions`. */
  except?: string;
  exceptions?: CopyExceptions;
  tapped?: boolean;
  attacking?: boolean;
  /** Whom a token created attacking attacks: the player the ability is about (or, with the longer name, a planeswalker they control), or a player/planeswalker of your choice. */
  attackTarget?: 'that_player' | 'chosen' | 'that_player_or_planeswalker';
  /** Counters the token enters with ("create a 0/0 Ooze token with X +1/+1 counters on it"). */
  counters?: { counter: string; amount: Amount }[];
}

/** How a copy differs from what it copies (rule 707.9). */
export interface CopyExceptions {
  notLegendary?: boolean;
  addTypes?: string[];
  addSubtypes?: string[];
  /** "Except it's a Zombie": these creature types replace the original's (707.9b, 205.1a); its other subtypes stay, and an ability of it that defines its creature types isn't copied (707.9d). */
  setCreatureTypes?: string[];
  power?: Amount;
  toughness?: Amount;
  keywords?: string[];
  /** Enters with these extra counters. */
  counters?: { counter: string; amount: Amount };
  abilities?: Ability[];
  /** "Except it's black": these colours instead of the original's ('white', …; [] = colourless). */
  colors?: string[];
  /** "… with no mana cost" (embalm, eternalize): its mana value is 0. */
  noManaCost?: boolean;
  /** A prototyped permanent (702.160a): this mana cost instead of the printed one. */
  manaCost?: string;
}

/**
 * "Create a Soldier. Then create a Treasure": this instruction is an event of its own, separate from what the same
 * resolution did before it, so "whenever you create one or more tokens" triggers again (603.2c, 608.2c). Not for
 * "create an X and a Y" (one instruction). Only needed when both instructions have the same verb: another verb, and
 * each chosen mode, is an event of its own without it (rules/stack/parts.ts `verbOf`). On a `for_each`, all its passes
 * are that one event (608.2f) unless an effect inside says `newEvent` too.
 */
export type NewEvent = true;

export type Effect =
  | { kind: 'draw'; who: Who; amount: Amount }
  | { kind: 'discard'; who: Who; amount: Amount | 'hand'; random?: boolean }
  | { kind: 'mill'; who: Who; amount: Amount }
  | { kind: 'damage'; to: ObjectSpec | Who | 'any_target' | 'target_player_or_planeswalker'; /** Number of targets when `to` is a string target ("up to two targets"). */ targets?: number; upTo?: boolean; amount: Amount; /** Default: this card. */ source?: ObjectSpec; /** "Divided as you choose among" the targets: each gets at least 1 (601.2d). */ divided?: boolean; /** "If a permanent dealt damage this way would die this turn, exile it instead." */ exileIfWouldDie?: boolean; /** "The damage can't be prevented" (615.12): this damage only. */ unpreventable?: boolean }
  | { kind: 'gain_life'; who: Who; amount: Amount }
  | { kind: 'lose_life'; who: Who; amount: Amount }
  /** "Choose two target players. Until your next turn, each creature they control attacks the other chosen player each combat if able" (508.1d): `count` players are targeted, and each one's creatures (later ones too, 611.2c) must attack another of them. */
  | { kind: 'must_attack_each_other'; who: 'target_player' | 'target_opponent'; count: number; duration: Duration }
  /** A creature already on the battlefield becomes an attacking creature (508.4: it never "attacked"), attacking `whom`. */
  | { kind: 'join_attack'; what: ObjectSpec; whom: 'that_player' | 'chosen' }
  | { kind: 'destroy'; what: ObjectSpec; noRegenerate?: boolean; /** "Destroy one of them at random": one of the objects `what` names, picked by a die roll everyone sees. */ random?: boolean }
  | { kind: 'exile'; what: ObjectSpec; /** "until this leaves the battlefield". */ until?: 'source_leaves' | 'end_of_turn' | 'next_end_step' | /** "Until target enchantment you control leaves the battlefield": a second target, after `what` (610.3). */ { leaves: ObjectSpec }; faceDown?: boolean }
  | { kind: 'sacrifice'; who: Who; what: ObjectSpec }
  /**
   * Each of `who` chooses permanents to keep among their `among` (one choice per `keep` entry, each
   * with its own limits), then sacrifices the rest of their `among` ("chooses any number of creatures
   * with total power 4 or less, then sacrifices all other creatures").
   */
  | { kind: 'sacrifice_rest'; who: Who; among: ObjectSpec; keep: ObjectSpec[] }
  | { kind: 'bounce'; what: ObjectSpec; to: 'hand' | 'library_top' | 'library_bottom' }
  | { kind: 'counter_spell'; what: ObjectSpec }
  | { kind: 'tap' | 'untap'; what: ObjectSpec }
  | { kind: 'pump'; what: ObjectSpec; power: Amount; toughness: Amount; duration: Duration }
  | { kind: 'grant'; /** Loses all other abilities. */ removeAll?: boolean; /** A granted keyword's cost is the card's own mana cost. */ keywordCost?: 'its_mana_cost'; what: ObjectSpec; keywords: string[]; /** Quoted abilities gained. */ abilities?: Ability[]; /** Keywords lost. */ remove?: string[]; duration: Duration; /** "For as long as it has a … counter on it": the effect applies only while the object has a counter of this kind. */ whileCounter?: string }
  | { kind: 'add_counters'; what: ObjectSpec | Who; counter: string; amount: Amount; /** "Distribute N counters among" the targets: `amount` is the total, each target gets at least one (601.2d). */ distribute?: boolean; newEvent?: NewEvent }
  | { kind: 'remove_counters'; what: ObjectSpec; counter: string; amount: Amount | 'all' | /** "Remove any number of counters": the player says how many of each kind. */ 'any_number' }
  | { kind: 'move_counters'; from: ObjectSpec; to: ObjectSpec; counter: string; amount: Amount | 'all' | 'any_number' }
  | { kind: 'create_token'; who: Who; amount: Amount; token: TokenSpec; newEvent?: NewEvent }
  | {
      kind: 'add_mana';
      produces: string[];
      amount?: Amount;
      /** Who gets the mana, when not you ("its controller adds an additional {G}"). */
      who?: Who;
      choice?:
        | 'one_of' | 'any_color' | 'commander_identity' | 'any_combination' | 'chosen_color' | 'any_type'
        /** "Three mana of any one color": `amount` mana, all of the one colour chosen (among `produces` when it lists some). */
        | 'any_one_color'
        /** "One mana of any type that land produced" (Mirari's Wake, Heartbeat of Spring): a triggered mana ability's extra. */
        | 'that_land_produced'
        /** Colours/types that lands (or `among`) could produce or have. */
        | 'opponent_lands_could_produce' | 'your_lands_could_produce' | 'colors_among'
        /** One mana of each colour found among `among`. */
        | 'each_color_among';
      among?: ObjectSpec;
      /** "Spend this mana only to cast …", in words. Prefer `spendOn`. */
      spendOnly?: string;
      /** What the mana may be spent on: spells (noun 'spell') and/or abilities (noun 'ability') matching a filter. */
      spendOn?: ObjectSpec[];
      /** What spending it gives the spell paid for. */
      grantsSpell?: { keywords?: string[]; cantBeCountered?: boolean; /** Only a spell like this gets it ("if that mana is spent on a creature spell, …"). */ ifSpell?: ObjectSpec; /** "If you spend this mana to cast your commander, it enters with …": counters the permanent enters with when the spell fits `ifSpell` (`{ quantifier: 'that' }` in the amount is that permanent). */ entersWith?: { counter: string; amount: Amount; ifSpell?: ObjectSpec } };
      /** "You don't lose this mana as steps and phases end" until then. */
      persists?: Duration;
      /** What using the mana does to the spell ("that spell can't be countered"). */
      rider?: string;
      /** "Spend this mana only to turn permanents face up" (with `spendOn`: that as well). */
      spendOnFaceUp?: boolean;
      /** "This mana can't be spent to cast a nonartifact spell": spells it may NOT pay for; anything else is fine (106.6). */
      notSpendOn?: ObjectSpec[];
    }
  | { kind: 'search_library'; /** How many, when computed ("up to X, where X is …"). */ countAmount?: Amount; who: Who; what: ObjectSpec; to: Zone | 'library_top'; tapped?: boolean; reveal?: boolean; optional?: boolean; /** "up to N": `what.count` is a maximum. */ upTo?: boolean; /** The library is shuffled afterwards (nearly always). */ shuffle?: boolean; /** "your library and/or graveyard". */ alsoFrom?: Zone[]; /** Cultivate: the first card goes `to`, the others here. */ restTo?: Zone; /** "… onto the battlefield tapped if it's a land card; otherwise into your hand": where a card of this kind goes instead of `to`. */ orTo?: { what: ObjectSpec; to: Zone; tapped?: boolean }; newEvent?: NewEvent }
  | { kind: 'shuffle'; who: Who; /** Shuffled into the library first, if anything. */ what?: ObjectSpec; /** Whole zones shuffled in ("hand and graveyard"). */ zones?: Zone[] }
  | { kind: 'scry' | 'surveil'; who: Who; amount: Amount }
  | { kind: 'return_from_graveyard'; what: ObjectSpec; to: Zone; tapped?: boolean; underControlOf?: Who; faceDown?: boolean; transformed?: boolean }
  /** Any other zone change: "put a land card from your hand onto the battlefield", "exile target player's graveyard" uses `exile`. */
  | { kind: 'move'; /** At the same time as the effect before it ("put both onto the battlefield"). */ together?: true; what: ObjectSpec; from?: Zone; to: Zone | 'library_top' | 'library_bottom'; tapped?: boolean; underControlOf?: Who; optional?: boolean; faceDown?: boolean; /** With `faceDown`, onto the battlefield: what the effect says the 2/2 face-down permanents are (708.2a), card types and subtypes together ("they're 2/2 Cyberman artifact creatures"), until turned face up. */ faceDownAs?: string[]; transformed?: boolean; /** Enters attacking this player. */ attacking?: 'that_player' | 'defending_player' | 'chosen'; /** With `to: 'library_top'`: that many cards down from the top ("third from the top": 3). */ nthFromTop?: number; /** Enters with these counters (only when it matches `if`). */ withCounters?: { counter: string; amount: Amount; if?: ObjectSpec } | { counter: string; amount: Amount; if?: ObjectSpec }[] }
  /** Reveal cards from the top of a library until one matches; it goes `to`, the others go to `rest`. */
  | { kind: 'reveal_until'; /** Stop after this many matches (default 1). */ count?: Amount; tapped?: boolean; who: Who; until: ObjectSpec; to: Zone | 'library_top'; optional?: boolean; rest: 'bottom_any_order' | 'bottom_random' | 'graveyard' | 'exile' | 'shuffle'; /** "… onto the battlefield tapped and attacking" (508.4): whom it attacks, as on `move`. */ attacking?: 'that_player' | 'defending_player' | 'chosen' }
  /**
   * Look at / reveal the top N cards, take some, put the rest somewhere.
   * Ponder: amount 3, rest 'top_any_order'. Impulse-style: take { upTo: 1, to: 'hand' }, rest 'bottom_any_order'.
   */
  | {
      kind: 'dig';
      who: Who;
      amount: Amount;
      reveal?: boolean;
      take?: { upTo: number | 'any'; /** Every matching card must be taken. */ all?: boolean; /** The taken card is revealed. */ reveal?: boolean; tapped?: boolean; what?: ObjectSpec; to: Zone | 'library_top'; optional?: boolean; faceDown?: boolean; /** Put onto the battlefield with this keyword action (cloak, manifest). */ as?: string; /** Exactly `upTo` of them, not fewer ("cloak two of them"). */ exactly?: boolean; /** "A creature card and/or a land card": at most one card of each type listed in `what.anyTypes`. */ oneOfEach?: boolean };
      rest: 'top_any_order' | 'bottom_any_order' | 'bottom_random' | 'graveyard' | 'exile' | 'shuffle' | 'stay' | 'hand';
    }
  /** Exile cards from the top of a library and let someone play/cast them. */
  | { kind: 'impulse'; who: Who; from: Who; amount: Amount; mode: 'play' | 'cast'; /** 'resolution': only while this ability resolves. */ until: Duration | 'end_of_next_turn' | 'resolution'; free?: boolean; what?: ObjectSpec; faceDown?: boolean; anyManaType?: boolean | 'color'; /** Where unplayed cards go afterwards, when not left in exile. */ rest?: 'bottom_random' | 'bottom_any_order' | 'graveyard'; /** How many of them may be played in all ("you may play one of those cards"). */ limit?: number; /** Only while this holds ("during any turn you attacked with a token"). */ during?: Condition; /** What a spell cast this way costs rather than its mana cost ("pay life equal to its mana value"). */ altCosts?: Cost[] }
  /** Permission to play/cast specific cards (from exile, graveyard, …). */
  | { kind: 'may_play'; who: Who; what: ObjectSpec; mode: 'play' | 'cast'; until: Duration; free?: boolean; anyManaType?: boolean | 'color'; /** How many of them in all ("a spell from among those cards"). */ limit?: number; /** Only while this holds ("during any turn you attacked with a token"). */ during?: Condition; /** "+{2}". */ costChange?: string; /** "A spell cast by an opponent this way costs {2} more": `costChange` applies only when the player allowed is an opponent of this effect's controller. */ costChangeFor?: 'opponent' }
  /** Cast (or, with mode 'play', also play as a land) right now without paying. */
  /** "You may cast that card" during the resolution, paying its costs (608.2g). `exileAfter`: "if that spell would be put into a graveyard, exile it instead". `then`: "if you do, …", done once it has been cast. */
  | { kind: 'cast_now'; who: Who; what: ObjectSpec; exileAfter?: boolean; then?: Effect[] }
  | { kind: 'cast_free'; who: Who; what: ObjectSpec; mode?: 'play' | 'cast'; optional?: boolean; /** Cast by suspend's last-counter trigger (702.62a): a creature cast this way has haste. */ alt?: 'suspend'; /** "Cast it transformed": its back face, whatever its front is (310.12b). */ transformed?: boolean; /** "If that spell would be put into a graveyard, exile it instead." */ exileAfter?: boolean }
  /** 705: each of `players` flips a coin at the same time; `tails` is done for each whose coin comes up tails ("that player"). `untilAllHeads`: "repeat this process until" every coin of one round comes up heads. */
  | { kind: 'flip_coins'; players: Who[]; tails: Effect[]; untilAllHeads?: boolean }
  /** Roll a die; the result is `{ ref: 'die_result' }`. `results` lists what each range does, when the card has a table. */
  | { kind: 'roll_die'; who: Who; sides: number; results?: { min: number; max: number; effects: Effect[] }[] }
  | { kind: 'copy_spell'; /** Who copies it, and so controls the copy (707.10). Default: the player an enclosing "may" is about, else you. */ who?: Who; what: ObjectSpec; newTargets?: boolean; times?: Amount; exceptions?: CopyExceptions }
  | { kind: 'change_targets'; what: ObjectSpec; /** The new target, when the card names it. */ to?: ObjectSpec }
  | { kind: 'turn_face_up'; what: ObjectSpec }
  /** "Turn this face down" (701.x / 708.2a: a 2/2 creature with no name, types or abilities; it may be turned up for its morph / disguise cost). */
  | { kind: 'turn_face_down'; what: ObjectSpec }
  /** Declares a target and does nothing to it yet ("choose target opponent"): later effects name that player. */
  | { kind: 'target'; who: Who; /** "Choose any number of target opponents": none, one or several (the players are "those players" for counts). */ anyNumber?: boolean; /** "Up to two target players": none up to this many. */ upTo?: number }
  /** 701.12: (`who` and `with` both `target_player`: two target players exchange theirs.) `who` exchanges life totals with another player (`with` a Who), or their life total with a creature's toughness (`with` an object). */
  | { kind: 'exchange_life'; who: Who; with: Who | ObjectSpec }
  /** 701.12b: exchange control of two permanents: both change, or neither does. */
  | { kind: 'exchange_control'; a: ObjectSpec; b: ObjectSpec }
  /** Target permanent `a` and target card `b` in the graveyard of `a`'s controller: if both are still legal, that player at once sacrifices `a` and returns `b` to the battlefield. */
  | { kind: 'trade_for_card'; a: ObjectSpec; b: ObjectSpec }
  /** "End the combat phase": every creature leaves combat and the turn goes on after combat (as 511: "this combat" effects end). */
  | { kind: 'end_combat' }
  /** "End the turn" (725.1): the stack is exiled, combat is over, the game goes straight to the cleanup step. */
  | { kind: 'end_turn' }
  /** 508.7-style: "reselect which player or permanent target attacking creature is attacking". */
  | { kind: 'reselect_attack_target'; what: ObjectSpec; optional?: boolean }
  /** Two blocking creatures leave combat, and each then blocks what the other was blocking, if each could block all of it (509.1b, 506.4). */
  | { kind: 'trade_blocks'; what: ObjectSpec }
  /**
   * 701.23: `who` searches those zones of `of` (graveyard, hand, library) for cards that fit; the owner shuffles after, when the library is one of them.
   * Whoever searches sees all of them, nobody else does. `chosenName`: with the card name chosen earlier in this ability (201.4). `all`: the ones in a
   * public zone must be found, those in hidden ones may be left (701.23b).
   */
  | { kind: 'search_player'; who: Who; of: Who; zones: Zone[]; what: ObjectSpec; chosenName?: boolean; upTo: Amount | 'all'; to: Zone }
  | { kind: 'look_at'; who: Who; what: 'hand' | 'top_of_library' | ObjectSpec; of?: Who }
  | { kind: 'gain_control'; what: ObjectSpec; duration: Duration }
  | { kind: 'attach'; what: ObjectSpec; to: ObjectSpec; /** An Aura with "enchant player": the player it becomes attached to (303.4), instead of `to`. */ player?: Who }
  | { kind: 'fight'; a: ObjectSpec; b: ObjectSpec }
  | { kind: 'prevent_damage'; to?: ObjectSpec | Who; from?: ObjectSpec; amount: Amount | 'all'; combatOnly?: boolean; noncombatOnly?: boolean; duration: Duration; /** Happens each time damage is prevented this way (`{ ref: 'damage_prevented' }`). */ then?: Effect[]; /** "The next time … would deal damage": the shield is used up by the first damage it prevents. `from` with quantifier 'chosen' is "a source of your choice". */ next?: boolean }
  | { kind: 'phase_out'; what: ObjectSpec }
  | { kind: 'regenerate'; what: ObjectSpec }
  /** "If it would die this turn, exile it instead" (a replacement effect on those objects for a while, 614.1a). */
  | { kind: 'exile_if_dies'; what: ObjectSpec; duration: Duration; /** "If it would LEAVE THE BATTLEFIELD, exile it instead of putting it anywhere else": any way of leaving, not only dying. */ leaves?: boolean }
  | { kind: 'transform'; what: ObjectSpec }
  /** Give a player a keyword ("you gain protection from everything", "you gain hexproof"). */
  | { kind: 'grant_player'; who: Who; keywords: string[]; duration: Duration }
  /** For a while, damage dealt to `who` (and, with `permanentsToo`, to permanents they control) is multiplied ("deals double that damage instead"). */
  | { kind: 'multiply_damage'; who: Who; factor: number; permanentsToo?: boolean; duration: Duration }
  | { kind: 'extra_land'; who: Who; amount: number; duration: Duration }
  | { kind: 'extra_turn'; who: Who; /** "During that turn, power-up abilities can't be activated." */ noPowerUp?: boolean }
  | { kind: 'extra_combat'; untap?: ObjectSpec; /** "Only land creatures can attack during that combat phase" (508.1c): the creatures that can, in that phase alone. */ only?: ObjectSpec; /** "followed by an additional main phase". */ thenMainPhase?: boolean }
  | { kind: 'remove_from_combat'; what: ObjectSpec }
  /** "When you do, …": a new trigger made on resolution, with its own targets (rule 603.12). */
  | { kind: 'reflexive'; effects: Effect[]; /** "When you discard one or more nonland cards this way, … that many": the number the new trigger carries (`{ ref: 'that_much' }` inside it); it triggers only when this is 1 or more. */ amount?: Amount; /** "When you create a … token this way": one trigger for each token made in this resolution that this describes (603.12a). */ each?: ObjectSpec }
  | { kind: 'win_game' | 'lose_game'; who: Who }
  | { kind: 'set_life'; who: Who; amount: Amount }
  /** A keyword action with its own rule (701): proliferate, investigate, amass, goad, manifest, explore, connive… */
  | { kind: 'keyword_action'; name: string; param?: string; /** The action's number when it is computed ("discover X"). */ amount?: Amount; /** How long its result lasts, when not the usual ("goaded for the rest of the game"). */ duration?: Duration; who?: Who; what?: ObjectSpec; rule?: string; newEvent?: NewEvent }
  /** One of several effects, chosen as this resolves (not a mode chosen on casting). */
  | { kind: 'choose_one'; who: Who; options: Effect[][] }
  /** 700.3: `by` separates those objects into two piles, `who` chooses one: `chosen` is done with it ("that" = its objects, "that player" = who chose), `rest` with the other. */
  | { kind: 'piles'; by: Who; what: ObjectSpec; who: Who; chosen: Effect[]; rest?: Effect[] }
  | { kind: 'skip'; who: Who; step: 'untap' | 'upkeep' | 'draw' | 'combat' | 'main' | 'turn'; next?: boolean }
  | { kind: 'emblem'; who: Who; abilities: Ability[] }
  /** Class cards: "{cost}: Level N". Abilities gated by level carry `level`. */
  | { kind: 'level_up'; to: number }
  /** Do the effects this many times ("repeat this process X times"). */
  | { kind: 'repeat'; times: Amount; effects: Effect[] }
  /** A one-shot change to what's allowed: "target creature can't be blocked this turn". */
  | { kind: 'rule'; rule: StaticEffect; duration: Duration; /** "The next … spell you cast this turn costs {3} less": a `cost_change` used up by the first spell it applies to. */ next?: boolean }
  /** "becomes a 3/3 Elemental creature until end of turn", "becomes a copy of …". */
  | { kind: 'becomes'; exceptions?: CopyExceptions; what: ObjectSpec; power?: Amount; toughness?: Amount; addTypes?: string[]; setTypes?: string[]; /** Creature types or other subtypes added ("becomes a Frog"). */ addSubtypes?: string[]; colors?: string[]; keywords?: string[]; /** "loses all abilities" (layer 6). */ loseAbilities?: boolean; copyOf?: ObjectSpec; except?: string; duration: Duration;
      /** Subtypes that replace the ones it has ("becomes a Treasure artifact"); 'chosen_type': the creature type chosen for the source. */
      setSubtypes?: string[] | 'chosen_type';
      /** Supertypes that replace the ones it has ("becomes a legendary …"). */
      setSupertypes?: ('legendary' | 'basic' | 'snow')[];
      /** Colours it has as well as its own ("in addition to its other colors"). */
      addColors?: string[];
      /** "… named Excalibur". */
      name?: string;
      /** Abilities it has after becoming this ("with '{T}, Sacrifice this: Add one mana of any color'"). */
      abilities?: Ability[];
      /** "For as long as it has a … counter on it". */
      whileCounter?: string;
    }
  | { kind: 'double'; what: 'power' | 'power_and_toughness' | 'counters' | 'life' | 'mana'; of: ObjectSpec | Who; counter?: string; duration?: Duration }
  | { kind: 'choose'; who: Who; choice: 'color' | 'creature_type' | 'card_type' | 'card_name' | 'player' | 'opponent' | 'number' | 'basic_land_type' | 'object'; what?: ObjectSpec; /** A number each player chooses without the others knowing it, all revealed at once (101.4a). */ secret?: boolean }
  | { kind: 'reveal'; who: Who; what: ObjectSpec | 'hand' | 'top_of_library' }
  | { kind: 'pay'; who: Who; costs: Cost[] }
  /** Do `effects` unless `who` pays ("counter target spell unless its controller pays {1}"). */
  | { kind: 'unless_pays'; who: Who; costs: Cost[]; effects: Effect[] }
  /** "`who` may do X. If they do, Y. If they don't, Z." */
  | { kind: 'may'; who: Who; effects: Effect[]; ifDo?: Effect[]; ifNot?: Effect[]; /** "Do this only once each turn." */ oncePerTurn?: boolean }
  | { kind: 'if'; condition: Condition; then: Effect[]; else?: Effect[] }
  /** Repeat for each object or player ("for each opponent, …"). */
  | { kind: 'for_each'; of: ObjectSpec | Who; effects: Effect[]; newEvent?: NewEvent }
  /** Set up a trigger for later ("at the beginning of the next end step, sacrifice it"). */
  | { kind: 'delayed'; event: TriggerEvent; effects: Effect[]; /** Its event is about one object (a token) and its effects about "the exiled card": the cards this same resolution exiled, as `exiledWith: 'this'` (603.7c, 607.2a). */ holdsExiled?: boolean; /** Triggers every time until then, not just once. */ repeatsUntil?: Duration; /** "When you next … this turn": once, and gone if it hasn't happened by then. */ expires?: Duration }
  | { kind: 'choose_modes'; min: number; max: number; modes: Effect[][]; /** "you may choose both instead" when this holds. */ allIf?: Condition; /** The fewest modes then, when that differs ("choose any number instead": none, 107.1c). */ minIf?: number; /** A mode can't be chosen again this turn. */ notChosenThisTurn?: boolean; /** "Choose one that hasn't been chosen": never again while this is the same object (400.7), whoever chose it. */ notChosenBefore?: boolean; /** "You may choose the same mode more than once" (700.2d): each time is an instruction of its own, with its own target. */ repeat?: true; /** Spree: the extra cost of each mode, in order. */ modeCosts?: string[] }
  /** "Choose a kind of counter at random that `what` doesn't have on it from among …; put a counter of that kind on it." */
  | { kind: 'random_counter'; what: ObjectSpec; among: string[] }
  /** "The next spell `who` casts this turn has cascade": keywords for that one spell, as it is cast. */
  | { kind: 'next_spell'; who: Who; keywords: string[] }
  | { kind: 'unparsed'; text: string }
  /** "Lands you control enter tapped this turn": for a while, permanents fitting `what` (seen from this effect's controller) enter tapped (a replacement effect a resolving spell or ability makes, 614.1c). */
  | { kind: 'enter_tapped'; what: ObjectSpec; duration: Duration }
  /** "If a card would be put into your graveyard from anywhere this turn, exile it instead" (614.1a): `what` says which cards (whose graveyard: `owner`). */
  | { kind: 'exile_not_graveyard'; what: ObjectSpec; duration: Duration };

/** Game events a triggered ability listens for. Mirrors what TableEvents (and later steps) can report. */
export type TriggerEvent =
  | { on: 'enters'; what: ObjectSpec; /** "enters untapped". */ untapped?: boolean; /** "enters from exile / from a graveyard". */ from?: Zone; /** "enters from anywhere other than your hand". */ notFrom?: Zone }
  | { on: 'dies'; what: ObjectSpec }
  | { on: 'leaves'; what: ObjectSpec; /** "leaves the battlefield without dying". */ withoutDying?: boolean; /** Only when it goes to one of these zones ("dies or is put into exile"). */ to?: Zone[] }
  | { on: 'attacks'; what: ObjectSpec; /** "attacks alone", "attacks a player". */ how?: string; /** "attack a player": not a planeswalker or battle. */ target?: 'player'; /** With "one or more": once for each player attacked (not once for the whole attack). */ perPlayerAttacked?: boolean; /** With `what.attackingWhom`: a planeswalker that player controls counts too. */ orPlaneswalker?: boolean }
  /** "attacks and isn't blocked": as blockers are declared and it has none (509.1h). */
  | { on: 'becomes_unblocked'; what: ObjectSpec; /** Only when it attacks a player. */ attacking?: 'player' }
  /** "is put into the command zone" from anywhere (903.9a-b both). */
  | { on: 'put_into_command_zone'; what: ObjectSpec; from?: Zone | 'anywhere' }
  /** "Whenever a player searches their library" (701.19). */
  | { on: 'searches_library'; who: 'you' | 'opponent' | 'any' }
  /** "Whenever a mana ability of … resolves" (605): `{ ref: 'mana_produced' }` is the mana it made. */
  | { on: 'mana_ability_resolves'; what: ObjectSpec }
  | { on: 'blocks' | 'becomes_blocked'; what: ObjectSpec; /** "blocks a creature": once for each attacker it blocks (509.3b), not once for the block (509.3a). */ perAttacker?: boolean; /** With `becomes_blocked`, "… by a creature": once for each such blocker (509.3d), and "that creature" is the blocker. */ by?: ObjectSpec }
  /** "Whenever you attack" (with at least `min` creatures). */
  | { on: 'attack_declared'; who: 'you' | 'opponent' | 'any'; min?: number; /** "… with creatures with total power N or greater": the attackers' powers as they are declared add up to at least this. */ totalPower?: number; /** Triggers once for each player attacked. */ perPlayerAttacked?: boolean; /** "Whenever this and at least N other creatures attack": this creature is one of the attackers (`min` counts it). */ withThis?: boolean }
  /** "When this Class becomes level N." */
  | { on: 'level_reached'; level: number }
  /** A state trigger (603.8): it triggers as soon as this is so, and not again while it is waiting or on the stack. */
  | { on: 'state'; condition: Condition }
  | { on: 'cycles'; who: 'you' | 'opponent' | 'any'; what: ObjectSpec; /** "cycle or discard" (702.29d): a plain discard counts too. */ orDiscard?: boolean }
  | { on: 'land_played'; who: 'you' | 'opponent' | 'any'; from?: Zone; what?: ObjectSpec }
  | { on: 'deals_combat_damage_to_player'; /** Also triggers on combat damage to a planeswalker. */ orPlaneswalker?: boolean; /** … or to a battle. */ orBattle?: boolean; what: ObjectSpec; /** Only damage to this player counts. */ player?: 'target_player' | 'that_player' | 'opponent'; /** "to one or more players": one trigger for the whole batch, not one for each player dealt damage. */ oncePerBatch?: boolean }
  | { on: 'deals_damage'; what: ObjectSpec; to?: 'player' | 'opponent' | 'creature' | 'any' | /** This ability's controller. */ 'you'; combat?: boolean; /** "deals excess damage": only damage beyond what the permanent could take (120.10). */ excess?: boolean }
  | { on: 'dealt_damage'; what: ObjectSpec | Who; /** true: combat damage only; false: noncombat damage only. */ combat?: boolean; /** "is dealt excess damage": only damage beyond lethal / loyalty / defense (120.10). */ excess?: boolean; /** "One or more opponents are dealt …": once for everything dealt at the same time (603.2c). */ oncePerBatch?: boolean }
  | { on: 'cast'; what: ObjectSpec; who: 'you' | 'opponent' | 'any'; /** "their second spell each turn". */ nth?: number; /** Magecraft: "cast or copy". */ orCopy?: boolean; /** Cast for this alternative cost ("a spell was warped"). */ alt?: string }
  | { on: 'step'; step: 'upkeep' | 'draw' | 'end' | 'combat' | 'main1' | 'main2' | 'end_combat' | 'untap'; whose: 'your' | 'each' | 'opponent' | 'enchanted_player' | 'next' | 'your_next' | /** The extra turn this ability just granted. */ 'that_turn'; /** With `main2`: "your second main phase" (505.1b): only the second main phase of the turn, not one an extra combat phase adds after it. */ second?: boolean }
  | { on: 'draws'; who: 'you' | 'opponent' | 'any'; nth?: number; /** "except the first one they draw in each of their draw steps". */ exceptFirstInDrawStep?: boolean }
  | { on: 'gains_life' | 'loses_life'; who: 'you' | 'opponent' | 'any' }
  | { on: 'landfall'; who: 'you' | 'opponent' | 'any' }
  | { on: 'becomes_target'; what: ObjectSpec; by?: 'spell' | 'ability' | 'spell_or_ability'; of?: 'you' | 'opponent' | 'any' }
  | { on: 'becomes_tapped' | 'untaps' | 'tapped_for_mana'; what: ObjectSpec; /** 'tapped_for_mana' only: the mana it was tapped for includes this symbol ("tap a land for {C}"). */ forMana?: string }
  | { on: 'discards' | 'mills'; who: 'you' | 'opponent' | 'any'; what?: ObjectSpec }
  /** Destroyed by a spell's or ability's effect (701.8), never by damage or a state-based action; `by`: whose spell or ability (Karmic Justice). "That player" is its controller. */
  | { on: 'destroyed'; what: ObjectSpec; by?: 'you' | 'opponent' | 'any' }
  | { on: 'sacrifices'; who: 'you' | 'opponent' | 'any'; what: ObjectSpec }
  | { on: 'token_created'; who: 'you' | 'opponent' | 'any'; what?: ObjectSpec }
  | { on: 'counter_placed'; counter?: string; what: ObjectSpec | Who; /** Who put them there. */ by?: 'you' | 'opponent' | 'any'; /** "When the twelfth hour counter is put on this": only when these counters make that many. */ nth?: number }
  /** "When the last time counter is removed from this card" (702.62a). */
  | { on: 'last_counter_removed'; counter: string; what: ObjectSpec }
  /** "Whenever a player / enchanted player is attacked". */
  | { on: 'player_attacked'; who: 'you' | 'opponent' | 'any' | 'enchanted_player' }
  /** "is put into a graveyard from anywhere". */
  | { on: 'put_into_graveyard'; what: ObjectSpec; from?: Zone | 'anywhere' | 'not_battlefield' }
  | { on: 'leaves_graveyard'; what: ObjectSpec }
  /** A triggered ability of a permanent fitting `what` triggers because of `cause` ("a creature you control attacking causes a triggered ability of that creature to trigger"); that ability is "that ability". Each time it triggers. */
  | { on: 'ability_triggers'; what: ObjectSpec; /** That same permanent attacking. */ cause: 'attacks' }
  | { on: 'activates'; who: 'you' | 'opponent' | 'any'; what?: ObjectSpec; manaAbility?: boolean }
  | { on: 'chapter'; chapters: number[] }
  | { on: 'turned_face_up'; what: ObjectSpec }
  /** "When you unlock this door" (709.5h): the Room gets that door's unlocked designation, as it enters or later. `door`: which one (set by the catalog). */
  | { on: 'unlocked'; what: ObjectSpec; door?: number; /** "Whenever you fully unlock a Room" (709.5i): only when the Room gets its second unlocked designation (or both at once). */ fully?: boolean }
  /** "When that mana is spent to cast …": mana from this card's own ability pays for `what`. */
  | { on: 'mana_spent'; what?: ObjectSpec }
  | { on: 'keyword_action'; name: string; who: 'you' | 'opponent' | 'any'; /** The object that did it ("a creature you control explores"). */ what?: ObjectSpec }
  /** "Whenever this enters or attacks": any of several events. */
  | { on: 'any_of'; events: TriggerEvent[] }
  | { on: 'unparsed'; text: string };

export type Cost =
  | { kind: 'mana'; mana: string } // "{2}{G}"
  | { kind: 'tap' }
  | { kind: 'untap' }
  | { kind: 'sacrifice'; what: ObjectSpec }
  | { kind: 'pay_life'; amount: Amount }
  | { kind: 'discard'; amount: Amount; /** "Discard this" (channel) or a kind of card. */ what?: ObjectSpec }
  | { kind: 'loyalty'; amount: number | 'X' | '-X' }
  | { kind: 'exile'; what: ObjectSpec; /** How many, when computed. */ amount?: Amount }
  /** Generic mana equal to an amount ("pays {X}, where X is its power"). */
  | { kind: 'mana_amount'; amount: Amount }
  | { kind: 'remove_counters'; counter: string; amount: Amount; from: ObjectSpec }
  /** "Put a page counter on this artifact": counters put on a permanent as a cost. */
  | { kind: 'put_counters'; counter: string; amount: Amount; on: ObjectSpec }
  /** "Cumulative upkeep—Add {R}": the cost adds mana. */
  | { kind: 'add_mana'; produces: string[] }
  | { kind: 'tap_other'; what: ObjectSpec }
  | { kind: 'untap_other'; what: ObjectSpec }
  /** Pay any one of these sets of costs. */
  | { kind: 'one_of'; options: Cost[][] }
  | { kind: 'return_to_hand'; what: ObjectSpec }
  | { kind: 'reveal'; what: ObjectSpec }
  /** "As an additional cost, choose a creature you control": nothing happens to it; it (or the card revealed) is "that" for the spell's effects (601.2b, 608.2h). */
  | { kind: 'choose'; what: ObjectSpec }
  | { kind: 'mill'; amount: Amount }
  /** 701.4: behold a … — choose such a permanent you control or reveal such a card from your hand. `exile`: it is exiled too, linked to this (607: "the exiled card"). */
  | { kind: 'behold'; what: ObjectSpec; exile?: boolean }
  | { kind: 'keyword'; name: string; param?: string; /** How many, when computed ("an amount of {E} equal to its mana value"). */ amount?: Amount } // exert, {E} energy…
  | { kind: 'unparsed'; text: string };

/** Continuous effects, tagged with their rule 613 layer so the engine can order them. */
export type StaticEffect =
  | { kind: 'pump_all'; what: ObjectSpec; power: number | Amount; toughness: number | Amount; layer: '7c' }
  /** "This creature's power and toughness are each equal to …" (7a when it's a characteristic-defining ability, else 7b). */
  | { kind: 'set_pt'; what: ObjectSpec; power?: Amount; toughness?: Amount; layer: '7a' | '7b'; /** 613.6: the 7b half of one "… lose all abilities and have base power and toughness …" ability: it goes on once its layer-6 half applied, even after that removed the ability. */ withLoss?: boolean }
  | { kind: 'grant_all'; removeAll?: boolean; keywordCost?: 'its_mana_cost'; what: ObjectSpec; keywords: string[]; /** Quoted abilities granted. */ abilities?: Ability[]; /** Keywords removed. */ remove?: string[]; layer: '6'; /** With `keywordCost`: what the granted keyword costs besides ("… plus exile three other cards from your graveyard"). */ keywordExtraCosts?: Cost[] }
  | { kind: 'add_types'; what: ObjectSpec; /** "… is legendary". */ supertypes?: string[]; types?: string[]; subtypes?: string[] | 'every_basic_land_type' | 'every_creature_type' | 'chosen_type'; layer: '4' }
  | { kind: 'control'; what: ObjectSpec; who: Who; layer: '2' }
  | { kind: 'cost_change'; what: ObjectSpec; /** "-{1}", "+{2}", "-{X}"; '' when only `extraCosts` apply. */ delta: string; /** Non-mana costs added ("costs 3 life more"). */ extraCosts?: Cost[]; who?: 'you' | 'opponent' | 'any'; /** Applies once per … */ per?: Amount; condition?: Condition; /** "This effect reduces only the amount of colored mana you pay": a coloured reduction never comes off the generic part (otherwise 118.7c). */ coloredOnly?: boolean; /** "Each spell that would cost less than N mana to cast costs N" (applied last, 601.2f). */ minimum?: number; /** "Blitz costs you pay cost {1} less": the change applies only to a spell cast for this alternative cost (601.2f, 118.9). */ onlyAlt?: 'blitz' | 'dash' | 'flashback' | 'escape' | 'evoke' | 'overload' | 'warp' | 'bestow' | 'foretell' | 'disturb' | 'spectacle' | 'surge' }
  | {
      kind: 'cant';
      /** Objects restricted; or use `who` for players. */
      what?: ObjectSpec;
      who?: Who;
      action:
        | 'block' | 'attack' | 'be_blocked' | 'be_countered' | 'untap' | 'attack_you' | 'cast_spells' | 'activate_abilities'
        | 'gain_life' | 'lose_life' | 'life_change' | 'have_combat_damage_prevented' | 'search_libraries' | 'be_targeted' | 'be_sacrificed' | 'be_regenerated' | 'draw_extra' | 'win' | 'lose' | 'have_counters_put' | /** "Players can't get counters" (122.1, 614.17): with `who`; poison, energy, experience and the like. */ 'get_counters' | 'attack_same_player_again' | 'attack_owner' | 'have_keyword'
        /** "Assigns no combat damage" (510.1: it's in combat but deals none). */
        | 'assign_combat_damage'
        /** "It can't be attacked" (508.1c), about a planeswalker: nothing can be declared attacking it; one already attacking it still is. */
        | 'be_attacked'
        /** "It can't be turned face up" (708): neither by its controller's special action (116.2b) nor by an effect. */
        | 'be_turned_face_up'
        /** "You can't play lands" (with `who`): 305.2's land plays are barred, whatever would allow one. */
        | 'play_lands'
        /** "Damage can't be prevented" (615.12): all damage, or with `what` the damage those sources would deal; prevention effects and protection don't reduce it. */
        | 'have_damage_prevented';
      during?: 'your_turn' | 'opponents_turns' | 'combat';
      /** "can't be blocked by …": the creatures that can't do the blocking. With `be_sacrificed`: only spells and abilities opponents control can't cause it (`{ quantifier: 'each', controller: 'opponent' }`); costs and one's own still can. */
      by?: ObjectSpec;
      /** "can't block …": the creatures that can't be blocked by `what`. */
      whom?: ObjectSpec;
      /** "unless their controller pays {2} for each …". */
      unless?: { who: Who; costs: Cost[]; per?: ObjectSpec };
      /**
       * Combat: with 'attack', 'alone' ("can't attack alone") or 'unless_alone' ("can only attack
       * alone"); with 'block', 'alone' or 'unless_alone'; with 'be_blocked', 'more_than_one'
       * ("can't be blocked by more than one creature"). Otherwise free words.
       */
      detail?: string;
      /** For 'have_counters_put' and 'get_counters': which kind (every kind when left out). */
      counter?: string;
      /**
       * A cap on a whole declaration: with `who` and 'block', those players "can't block with more than
       * `limit` creatures"; with 'attack_you', "no more than `limit` creatures can attack you each combat"; with
       * 'attack', "no more than `limit` creatures can attack each combat" (whoever they attack, 508.1c).
       */
      limit?: number;
      /** With 'attack_you': "… or planeswalkers you control": attacking a planeswalker of that player is covered too (506.2, 508.1c). Without it only the player is. */
      planeswalkers?: boolean;
    }
  /** "Enchanted creature is goaded" (701.15): goaded by this permanent's controller for as long as this applies. */
  | { kind: 'goaded'; what: ObjectSpec }
  /** "You may exert this creature as it attacks" (701.43d): asked as attackers are declared (508.1g). Its "when you do" is a triggered ability on the keyword action `exert` (607.2h). */
  | { kind: 'may_exert'; what: ObjectSpec }
  /** "`who` chooses which creatures attack / block (and how)": the declarations are that player's to make (the rules still bind them). */
  | { kind: 'choose_combat'; who: Who; attackers?: boolean; blockers?: boolean }
  /**
   * "attacks / blocks each combat if able", "must be blocked if able" (508.1d, 509.1c). `all`: "all
   * creatures able to block it do so". `whom`: "attacks you each combat if able" (the source's
   * controller), "attacks an opponent of yours".
   */
  | { kind: 'must'; what: ObjectSpec; action: 'attack' | 'block' | 'be_blocked'; all?: boolean; /** Attacks you / an opponent of yours / an opponent with the most life among your opponents (ties: the attacker's choice among them). */ whom?: 'you' | 'opponent' | 'opponent_most_life' | { /** That player, by seat: what the engine writes for an effect that chose the player (`must_attack_each_other`), never a record. */ seat: number } }
  /** "can block an additional creature each combat"; 'any': "can block any number of creatures". */
  | { kind: 'extra_block'; what: ObjectSpec; amount: number | 'any' }
  /** "You may cast … without paying their mana costs" as a standing permission. */
  | { kind: 'free_cast'; who: Who; what: ObjectSpec; oncePerTurn?: boolean }
  | { kind: 'skip'; who: Who; step: 'untap' | 'upkeep' | 'draw' | 'combat' | 'main' }
  /** "assigns combat damage equal to its toughness rather than its power". */
  | { kind: 'damage_by_toughness'; what: ObjectSpec }
  /** "Damage that would reduce your life total to less than `floor` reduces it to `floor` instead": the damage is dealt in full, the life lost is what changes. */
  | { kind: 'damage_life_floor'; who: Who; floor: number }
  /** "can attack as though it didn't have defender". */
  | { kind: 'attack_despite_defender'; what: ObjectSpec; /** "… can attack players who attacked you during their last turn as though …": only those players. */ whom?: 'attacked_you_last_turn' }
  /** "You may have it assign its combat damage as though it weren't blocked" (510.1c). */
  | { kind: 'assign_as_unblocked'; what: ObjectSpec }
  | { kind: 'no_max_hand_size'; who: Who }
  /** "Counters remain on this as it moves to any zone other than a player's hand or library" (Skullbriar). Works in every zone. */
  | { kind: 'counters_remain' }
  | { kind: 'hand_size'; who: Who; delta?: number; set?: number }
  | { kind: 'extra_land'; who: Who; amount: number }
  /** "Play with the top card of your library revealed" (401.5): `who`: 'you' or 'each_player'. */
  | { kind: 'top_revealed'; who: Who }
  /** "You may play lands / cast spells from the top of your library / your graveyard." */
  | { kind: 'play_from'; who: Who; what: ObjectSpec; zone: Zone | 'library_top'; mode: 'play' | 'cast'; altCost?: string; oncePerTurn?: boolean; anyManaType?: boolean | 'color'; ownTurnOnly?: boolean; /** "If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost" (118.9). */ lifeForCost?: boolean; /** "… using its bestow ability": only cast that way from there. */ using?: 'bestow' }
  | { kind: 'look_at_top'; who: Who }
  /**
   * "Your opponents play with their hands revealed" (`who`: whose hands; revealed = shown to every player, 701.20a),
   * or with `lookers: 'you'`, "you may look at [those players'] hands any time" (this static's controller only).
   */
  | { kind: 'hand_revealed'; who: Who; lookers?: 'you' }
  /** "You may cast spells as though they had flash." */
  | { kind: 'cast_as_though_flash'; who: Who; what: ObjectSpec }
  /** Another way to pay for this card ("if you control a commander, you may cast this without paying its mana cost"). */
  | { kind: 'alt_cost'; costs: Cost[] | 'free'; condition?: Condition; /** Whose cost it replaces, when not this card's ("spells you cast"). */ what?: ObjectSpec }
  /** Permanents become something else while this applies: types, colours and base power/toughness together (layers 4, 5 and 7b). */
  | {
      kind: 'animate'; what: ObjectSpec; addTypes?: string[]; addSubtypes?: string[]; removeTypes?: string[]; colors?: string[]; power?: Amount; toughness?: Amount; layer: '4';
      /** A name it has instead of its own ("… named Legitimate Businessperson", 612.8). */
      name?: string;
      /** Card types that replace the ones it has ("enchanted permanent is a Forest land": no longer a creature). */
      setTypes?: string[];
      /** Subtypes that replace the ones it has (205.1a); with a basic land type, 305.7 applies: it loses its abilities and taps for that mana. */
      setSubtypes?: string[];
      /** "… and loses all abilities" (layer 6). */
      loseAbilities?: boolean;
      /** Abilities it has instead ("with '{T}: Add {C}'"). */
      abilities?: Ability[];
    }
  | { kind: 'can_be_commander' }
  /** "You may activate [these planeswalkers'] loyalty abilities any time you could cast an instant" (606.3 otherwise: sorcery timing). */
  | { kind: 'activate_loyalty_as_though_flash'; what: ObjectSpec }
  /** "You may activate abilities of creatures you control as though they had haste." */
  | { kind: 'activate_as_though_haste'; what: ObjectSpec }
  | { kind: 'legend_rule_off'; what: ObjectSpec }
  /** "Creatures you control can boast twice during each of your turns rather than once" (702.142a): an "only once each turn" ability with this `keyword` of the permanents fitting `what` may be activated `times` times; `during`: only in turns of this static's controller. */
  | { kind: 'activate_more'; what: ObjectSpec; keyword: string; times: number; during?: 'your_turn' }
  /** "Permanents entering don't cause abilities of permanents your opponents control to trigger": events of this kind (`cause`) trigger no ability of the permanents of `whose` (relative to this static's controller). */
  | { kind: 'no_triggers'; cause: TriggerEvent; whose: 'opponent' | 'you' | 'any' }
  | { kind: 'grant_player'; who: Who; keywords: string[] }
  /** "Untap all permanents you control during each other player's untap step." */
  | { kind: 'untap_during'; what: ObjectSpec; when: 'each_other_untap_step' }
  /** "As you cascade, you may put a land card from among the exiled cards onto the battlefield tapped" (after the last card is exiled, before deciding whether to cast). */
  | { kind: 'as_you_cascade'; put: ObjectSpec; tapped?: boolean }
  /**
   * "Crews Vehicles (and saddles Mounts) as though its power were N greater" (`plus`), or "… using its
   * toughness rather than its power" (`useToughness`): what `what` counts for when tapped for a crew or
   * saddle cost (702.122a, 702.171a). `only`: just one of the two.
   */
  | { kind: 'crew_power'; what: ObjectSpec; plus?: number; useToughness?: boolean; only?: 'crew' | 'saddle' }
  /**
   * `who` doesn't lose unspent mana as steps and phases end (a replacement of 500.5's emptying). `becomes`:
   * "that mana becomes red instead" (a mana symbol: "{R}", "{C}"); `only`: just mana of these symbols
   * ("you don't lose unspent red mana": ["{R}"]).
   */
  | { kind: 'keep_mana'; who: Who; becomes?: string; only?: string[] }
  | { kind: 'unparsed'; text: string }
  /** "Unlock costs you pay cost {1} less" (709.5e: the cost of the special action that unlocks a door). `delta`: "-{1}", "+{1}" (generic mana); `who`: whose unlock costs, seen from this permanent's controller (default 'you'). */
  | { kind: 'unlock_cost_change'; delta: string; who?: 'you' | 'opponent' | 'any' };

export type ReplacementEffect =
  | {
      kind: 'enters_tapped';
      /** Default: this card. "Creatures your opponents control enter tapped." */
      what?: ObjectSpec;
      unless?: Condition;
      /** "you may pay 2 life / reveal a Plains card; if you don't, it enters tapped". */
      unlessPays?: Cost[];
    }
  | { kind: 'enters_with_counters'; what?: ObjectSpec; counter: string; amount: Amount; /** "… if you cast it from your hand", "if you do [cast it this way]": only when this holds as it enters (614.12); how it was cast is the spell it was. */ condition?: Condition }
  /** "Lands you control enter untapped." */
  | { kind: 'enters_untapped'; what: ObjectSpec }
  /** "If this is in your opening hand, you may begin the game with it on the battlefield." */
  | { kind: 'opening_hand'; optional: boolean; /** "… and you're not the starting player" (103.6a with 103.1). */ notStartingPlayer?: boolean; /** It begins the game with these counters on it. */ withCounters?: { counter: string; amount: number }; /** "If you do, exile a card from your hand." */ exileFromHand?: number }
  /** A player searching a library looks only at its top N cards. */
  | { kind: 'search_limit'; who: 'you' | 'opponent' | 'any'; top: number }
  | { kind: 'turned_face_up_with_counters'; counter: string; amount: Amount }
  | { kind: 'as_enters_choose'; /** Options that may not be chosen ("a colour other than green"). */ exclude?: string[]; choice: 'color' | 'creature_type' | 'card_type' | 'card_name' | 'player' | 'opponent' | 'basic_land_type' | 'number' | /** One of the card's own named options ("choose Khans or Dragons"): abilities with `chosen` work only for theirs. */ 'option'; /** The names to choose from, for 'option'. */ options?: string[]; /** "Choose two players": how many (with 'player' / 'opponent'); they are `chosen_players`. */ count?: number; /** The highest number that may be chosen (with 'number'). */ max?: number }
  | { kind: 'enters_as_copy'; of: ObjectSpec; optional?: boolean; except?: string; exceptions?: CopyExceptions; duration?: Duration }
  /** Doubling Season, Hardened Scales (plus 1), Panharmonicon (triggers, plus 1). */
  | { kind: 'multiply'; /** The sources whose damage / tokens / counters are multiplied. */ source?: ObjectSpec; noncombatOnly?: boolean; during?: 'your_turn' | 'opponents_turns'; /** Who or what receives the damage / loses the life. */ to?: ObjectSpec | Who; /** Only triggers caused by this event (Panharmonicon-style). */ cause?: TriggerEvent; what: 'tokens' | 'counters' | 'damage' | 'life_gain' | 'life_loss' | 'triggers' | 'mana' | 'draws'; factor?: number; /** Damage only: less than this is raised to this ("deals damage equal to this's power instead"); no multiplying. */ atLeast?: Amount; /** Halving: which way to round. */ round?: 'down' | 'up'; plus?: number; /** Damage only: "that much damage plus X", X worked out as the damage would be dealt. */ plusAmount?: Amount; who?: 'you' | 'opponent' | 'any'; /** Which tokens / counters / triggers. */ filter?: ObjectSpec | string; counter?: string; /** "If an EFFECT would put counters": counters put as a cost (a loyalty ability) aren't changed. */ effectOnly?: boolean; /** Tokens only: "those tokens plus an additional [token] are created instead" (614.1a): one more token of this kind for each creation, made with them; nothing is multiplied (`factor` and `plus` are unused). `filter`: which tokens being created make it apply. */ also?: TokenSpec }
  /** "If X would happen, Y instead." `event` says what is replaced. */
  | { kind: 'instead'; event: TriggerEvent | { would: string }; effects: Effect[]; optional?: boolean }
  /** "This creature enters prepared" (723.3a): a preparation card's permanent enters with the prepared designation. */
  | { kind: 'enters_prepared' }
  /** "As this transforms into [this face], …" (not a trigger: it happens with the transformation, on the face it turns to). */
  /** "As this enters, you get an emblem with …": no trigger, it is there as the permanent is. */
  | { kind: 'as_enters_emblem'; abilities: Ability[] }
  | { kind: 'as_transforms'; effects: Effect[] }
  | { kind: 'prevent'; damageTo?: ObjectSpec | Who; damageFrom?: ObjectSpec; combatOnly?: boolean; noncombatOnly?: boolean; /** What happens after preventing (`{ ref: 'damage_prevented' }` is the amount). */ then?: Effect[]; /** "Prevent 1 of that damage": only this much of each such damage (615.1); absent: all of it. */ amount?: number; /** "Prevent half that damage, rounded up / down": only that part is prevented. */ half?: 'up' | 'down' }
  | { kind: 'unparsed'; text: string };

export type Ability =
  | { kind: 'keyword'; name: string; /** "{2}" for Ward {2}, "red" for Protection from red. */ param?: string; rule?: string; /** The keyword's cost when it is not plain mana ("Ward—Pay 2 life", "Flashback—Sacrifice three creatures"). */ cost?: Cost[]; /** The keyword's number when it is worked out ("Firebending X, where X is this creature's power"): `param` is then "X". */ amount?: Amount }
  | {
      kind: 'triggered';
      event: TriggerEvent;
      condition?: Condition;
      optional?: boolean;
      /** "This ability triggers only once each turn." */
      oncePerTurn?: boolean;
      /** "…for the first time each turn": only the first such event in a turn counts. Not the same as `oncePerTurn`, which lets any one event that turn trigger it. */
      firstTimeEachTurn?: boolean;
      /** "Whenever this attacks while …": the condition is checked only as it triggers, not again as it resolves (not an intervening "if", 603.4). */
      conditionOnTrigger?: boolean;
      /** Zone the card must be in for this to trigger, when not the battlefield. */
      zone?: Zone;
      /** Class cards: works only at this level or higher. */
      level?: number;
      /** Works only while this was the option chosen as the permanent entered (`as_enters_choose` with `options`). */
      chosen?: string;
      /** Rooms (709.5): the door (0 left, 1 right) this ability belongs to; it works only while that door is unlocked. Set by the catalog. */
      door?: number;
      effects: Effect[];
    }
  | {
      kind: 'activated';
      costs: Cost[];
      effects: Effect[];
      isManaAbility: boolean;
      timing?: 'sorcery' | 'instant';
      /** The keyword this ability spells out (Equip {2}: 'equip'), when the engine expanded one; 'exhaust' on an "Exhaust — cost: effect" ability (702.177a: activate only once); 'boast' on a boast ability (702.142a: with `oncePerTurn` and "attacked this turn" as its restriction). */
      keyword?: string;
      /** "Activate only if you control five or more lands." */
      restriction?: Condition;
      oncePerTurn?: boolean;
      /** Zone it is activated from, when not the battlefield (channel: 'hand'). */
      zone?: Zone;
      /** "This ability costs {1} less to activate for each legendary creature you control." */
      costChange?: { delta: string; per?: Amount; condition?: Condition };
      level?: number;
      chosen?: string;
      door?: number;
    }
  | { kind: 'static'; effect: StaticEffect; /** "As long as …". */ condition?: Condition; /** Where it works from, when not the battlefield. */ zone?: Zone; level?: number; chosen?: string; door?: number }
  | { kind: 'replacement'; effect: ReplacementEffect; /** It replaces only while this holds ("while your library has no cards in it"), judged as the event would happen. */ condition?: Condition; level?: number; chosen?: string; door?: number }
  | { kind: 'spell'; effects: Effect[]; additionalCosts?: Cost[]; condition?: Condition }
  | { kind: 'unparsed'; text: string };

export type BehaviourSource = 'reader' | 'council' | 'confirmed';

export interface CardBehaviour {
  oracleId: string;
  name: string;
  /** One entry per face (split, transform, MDFC, adventure); one for normal cards. */
  faces: {
    name: string;
    abilities: Ability[];
    /** A modal double-faced card's back face that can be cast (712.12): its mana cost; absent on faces that can't be cast by themselves. */
    manaCost?: string;
    /** … and its starting loyalty, when that face is a planeswalker. */
    loyalty?: number;
    /** A battle's starting defense (310.4a). */
    defense?: number;
  }[];
  source: BehaviourSource;
  /** Bumped on every change; older versions stay in history. */
  version: number;
  /** Schema version, so old records can be re-read when the vocabulary grows. */
  schema: 1 | 2;
}

/** Fields that hold words for a person, not data for the engine. */
const FREE_TEXT = new Set(['other', 'spendOnly', 'rider', 'detail', 'except', 'altCost', 'happened', 'would', 'how']);
/** Words in free-text fields that the engine does act on (combat: rules/engine/combat.ts, rules/stack/triggers.ts). */
const KNOWN_WORDS: Record<string, RegExp> = { how: /^(alone|(a )?player|(a )?planeswalker)$/i, detail: /^(alone|unless_alone|more_than_one)$/ };
/** Fields that hold a Condition, which may be a plain string. */
const CONDITION_FIELDS = new Set(['condition', 'restriction', 'unless', 'allIf', 'filter']);

/**
 * Everything in a record (or part of one) that the engine can't act on by
 * itself: `unparsed` pieces and every free-text escape hatch (a condition in
 * words, `other`, a `{ text }` amount, a keyword cost written in words).
 * Each is something a player has to judge at the table.
 */
export function looseEnds(value: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown, key: string, parent: Record<string, unknown> | null): void => {
    if (typeof v === 'string') {
      // (The few words the engine acts on in those fields aren't loose: "attacks alone", "can only attack alone".)
      if (KNOWN_WORDS[key]?.test(v)) return;
      if (FREE_TEXT.has(key) || CONDITION_FIELDS.has(key)) out.push(v);
      // A condition in words inside and/or/not.
      else if (key === 'of' && parent && (parent.kind === 'and' || parent.kind === 'or' || parent.kind === 'not')) out.push(v);
      return;
    }
    if (Array.isArray(v)) return v.forEach((x) => walk(x, key, parent));
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (o.kind === 'unparsed' || o.on === 'unparsed' || o.kind === 'text') out.push(String(o.text ?? ''));
    // An amount given in words.
    else if (typeof o.text === 'string' && Object.keys(o).length === 1) out.push(o.text);
    // A keyword whose cost is written in words ("Flashback—Sacrifice three creatures").
    else if (o.kind === 'keyword' && !o.cost && typeof o.param === 'string' && /^(sacrifice|discard|pay|exile|return|tap|remove|reveal|put)\b/i.test(o.param)) out.push(o.param);
    else for (const [k, x] of Object.entries(o)) walk(x, k, o);
  };
  walk(value, '', null);
  return out;
}

/** True when every part is data the engine can act on: nothing unparsed, nothing left in words. */
export function isComplete(b: CardBehaviour): boolean {
  return looseEnds(b.faces).length === 0;
}

/** True when nothing is `unparsed`: every ability is described, though some details may be in words. */
export function isDescribed(b: Pick<CardBehaviour, 'faces'>): boolean {
  return !JSON.stringify(b.faces).includes('"unparsed"');
}
