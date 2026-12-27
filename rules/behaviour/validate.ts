/**
 * Runtime check that a behaviour record fits the schema in ./types.ts.
 *
 * Records written by the council (agents) and by players arrive as JSON, so
 * TypeScript can't vouch for them. This walks a record and reports every
 * unknown kind, unknown field, missing field and wrong value, with its path.
 *
 * The tables below mirror types.ts by hand: when a type gains a kind or a
 * field, add it here too (the committed records are re-checked by the tests,
 * so a forgotten entry shows up as a failing record, not a silent pass).
 *
 * Field specs: 'string' | 'number' | 'boolean' | a named type | 'a|b|c'
 * literals in quotes | T[] | T? (optional) | alternatives joined by ' / '.
 */

type Fields = Record<string, string>;

const ZONE = `'library'|'hand'|'battlefield'|'graveyard'|'exile'|'command'|'stack'`;
const PLAYER3 = `'you'|'opponent'|'any'`;
const STAT = `'power'|'toughness'|'mana_value'`;
const CMP = `'<'|'<='|'=='|'>='|'>'|'!='`;

const ENUMS: Record<string, string> = {
  Zone: ZONE,
  Who: `'chose_highest_number'|'not_lowest_number'|'you'|'each_opponent'|'each_player'|'each_other_player'|'each_other_opponent'|'any_opponent'|'target_player'|'target_opponent'|'controller_of_target'|'owner_of_target'|'that_player'|'its_controller'|'its_owner'|'defending_player'|'attacking_player'|'chosen_player'|'enchanted_player'|'chosen_players'|'other_chosen_player'|'it'|'each_opponent_attacking_that_player'|'owner_of_exiled'`,
  Duration: `'end_of_turn'|'permanent'|'until_your_next_turn'|'until_end_of_your_next_turn'|'this_combat'|'while_source_on_battlefield'|'while_you_control_source'|'until_your_next_end_step'|'rest_of_game'|'until_controllers_next_untap'`,
  Choice: `'color'|'creature_type'|'card_type'|'card_name'|'player'|'opponent'|'number'|'basic_land_type'|'object'`,
};

const OBJECT_SPEC: Fields = {
  quantifier: `'target'|'each'|'this'|'up_to_target'|'another_target'|'another_each'|'a'|'equipped'|'enchanted'|'this_or_another'|'another'|'that'|'chosen'|'one_or_more'|'up_to_another_target'|'any_number_target'|'up_to'|'any_number'|'one_of_those'|'source_of_that'|'chosen_this_way'`,
  count: `number / 'X'?`, min: 'number?',
  types: 'string[]?', anyTypes: 'string[]?', notTypes: 'string[]?', subtypes: 'string[]?', notSubtypes: 'string[]?',
  noun: `'permanent'|'card'|'spell'|'object'|'ability'|'spell_or_ability'|'token'|'graveyard'|'hand'|'library'?`,
  supertypes: `'legendary'|'basic'|'snow'[]?`, notSupertypes: `'legendary'|'basic'|'snow'[]?`,
  colors: 'string[]?', notColors: 'string[]?',
  controller: `'you'|'opponent'|'any'|'that_player'|'target_player'|'defending_player'|'any_opponent'|'its_controller'?`,
  owner: `'you'|'opponent'|'any'|'that_player'|'target_player'?`,
  zone: 'Zone?', zones: 'Zone[]?', milledThisWay: 'boolean?', drawnThisTurn: 'boolean?',
  stat: 'StatFilter?',
  stats: 'StatFilter[]?',
  manaValueParity: `'even'|'odd'?`,
  is: `'tapped'|'untapped'|'attacking'|'blocking'|'token'|'nontoken'|'commander'|'face_down'|'enchanted'|'equipped'|'modified'|'historic'|'face_up'|'goaded'|'suspected'|'renowned'|'monstrous'|'ring_bearer'[]?`,
  hasCounter: 'string?', hasKeyword: 'string?', noCounters: 'boolean?', lacksCounter: 'string?', lacksKeyword: 'string?', castFrom: 'Zone[]?', notCastFrom: 'Zone[]?',
  attackedThisTurn: 'boolean?', hasXInCost: 'boolean?', orPlayer: `'any'|'opponent'|'that_player'|'you'?`,
  ofChosen: `'creature_type'|'color'|'card_type'|'name'?`,
  named: 'string[]?', anyOf: 'ObjectSpec[]?', notThis: 'boolean?', notHost: 'boolean?', notThat: 'boolean?', hasKeywordAny: 'string[]?',
  notOfChosen: `'creature_type'|'color'|'card_type'|'name'?`, sharesCreatureTypeWith: `'commander'|'this'|'that'?`,
  attackingWhom: `'you'|'opponent'|'that_player'?`, exiledWith: `'this'?`, position: `'top'|'bottom'?`,
  abilityKind: `'triggered'|'activated'?`, singleTarget: 'boolean?', totalManaValue: 'StatTotal?',
  targets: 'ObjectSpec?', enteredThisTurn: 'boolean?', toughnessOverPower: 'boolean?', paid: `'sacrificed'|'discarded'|'chosen'|'exiled'|'revealed'?`, controlledThisTurn: 'boolean?', shareCreatureType: 'boolean?',
  countAmount: 'Amount?', sameNameAs: `'that'|'this'?`, notNamed: 'string[]?', differentNames: 'boolean?', differentManaValues: 'boolean?', manaCostIn: 'string[]?', totalPower: 'StatTotal?',
  notController: `'you'?`, createdWith: `'this'?`, attachedWith: 'ObjectSpec?', nthThisTurn: 'number?', manaSpentFrom: 'ObjectSpec?',
  differentControllers: 'boolean?', sameController: 'boolean?',
  notSharesCreatureTypeWith: `'convoked'?`,
  notPutThereThisWay: 'boolean?', notChosenThisWay: 'boolean?', saddledThis: 'boolean?', oneOfEach: 'boolean?',
  other: 'string?',
};

const STRUCTS: Record<string, Fields> = {
  ObjectSpec: OBJECT_SPEC,
  StatFilter: { stat: `${STAT}|'power_and_toughness'`, op: CMP, value: 'Amount' },
  StatTotal: { op: CMP, value: 'Amount' },
  SharedWith: { with: 'ObjectSpec' },
  CopyExceptions: { notLegendary: 'boolean?', addTypes: 'string[]?', addSubtypes: 'string[]?', setCreatureTypes: 'string[]?', power: 'Amount?', toughness: 'Amount?', keywords: 'string[]?', counters: 'CounterGrant?', abilities: 'Ability[]?', colors: 'string[]?', noManaCost: 'boolean?', manaCost: 'string?' },
  CounterGrant: { counter: 'string', amount: 'Amount' },
  GrantsSpell: { keywords: 'string[]?', cantBeCountered: 'boolean?', ifSpell: 'ObjectSpec?', entersWith: 'EntersWith?' },
  EntersWith: { counter: 'string', amount: 'Amount', ifSpell: 'ObjectSpec?' },
  TokenSpec: {
    name: 'string', power: 'string?', toughness: 'string?', sizeAmount: 'Amount?', colors: 'string[]?', types: 'string[]', keywords: 'string[]?',
    abilities: 'Ability[]?', copyOf: 'ObjectSpec?', except: 'string?', exceptions: 'CopyExceptions?', tapped: 'boolean?', attacking: 'boolean?', attackTarget: `'that_player'|'chosen'|'that_player_or_planeswalker'?`, counters: 'CounterGrant[]?',
  },
  OrTo: { what: 'ObjectSpec', to: 'Zone', tapped: 'boolean?' },
  Take: { upTo: `number / 'any'`, all: 'boolean?', reveal: 'boolean?', tapped: 'boolean?', what: 'ObjectSpec?', to: `Zone / 'library_top'`, optional: 'boolean?', faceDown: 'boolean?', as: 'string?', exactly: 'boolean?', oneOfEach: 'boolean?' },
  WithCounters: { counter: 'string', amount: 'Amount', if: 'ObjectSpec?' },
  UntilLeaves: { leaves: 'ObjectSpec' },
  UnlessPay: { who: 'Who', costs: 'Cost[]', per: 'ObjectSpec?' },
  CostChange: { delta: 'string', per: 'Amount?', condition: 'Condition?' },
  Would: { would: 'string' },
  DieResult: { min: 'number', max: 'number', effects: 'Effect[]' },
  Face: { name: 'string', abilities: 'Ability[]', manaCost: 'string?', loyalty: 'number?', defense: 'number?' },
};

/** Amount objects are told apart by their first key. */
const AMOUNT_BY_KEY: Record<string, Fields> = {
  countOf: { countOf: 'ObjectSpec' },
  manaSpentFrom: { manaSpentFrom: 'ObjectSpec' },
  stat: { stat: STAT, of: 'ObjectSpec' },
  aggregate: { aggregate: `'greatest'|'total'`, stat: STAT, among: 'ObjectSpec' },
  counters: { counters: 'string', on: 'ObjectSpec / Who' },
  sharedCardTypes: { sharedCardTypes: 'SharedWith' },
  devotion: { devotion: `string[] / 'chosen_color'` },
  distinct: { distinct: `'name'|'power'|'card_type'|'color'`, among: 'ObjectSpec' },
  thisTurn: { thisTurn: 'TriggerEvent', different: 'boolean?', total: `'mana_value'|'power'|'damage'?` },
  countPlayers: { countPlayers: `'opponents'|'players'`, where: 'Condition?' },
  ref: {
    ref: `'highest_number_chosen'|'that_much'|'life_lost_this_way'|'life_gained_this_way'|'damage_dealt_this_way'|'cards_discarded_this_way'|'cards_drawn_this_way'|'number_chosen'|'die_result'|'times_kicked'|'spells_cast_this_turn'|'cards_in_hand'|'life_total'|'colors_among'|'life_lost_this_turn'|'mana_spent_to_cast'|'damage_prevented'|'times_resolved_this_turn'|'life_gained_this_turn'|'opponents_attacked_this_turn'|'party_size'|'destroyed_this_way'|'sacrificed_this_way'|'commander_casts'|'greatest_life_total'|'greatest_discarded_this_way'|'mana_produced'|'commander_identity_colors'|'unspent_mana'|'starting_life_total'|'exiled_this_way'|'permanents_countered_this_way'|'excess_damage_dealt_this_way'|'manifested_this_way'`,
    of: 'ObjectSpec / Who?',
  },
  asCast: { asCast: 'Amount' },
  multiply: { multiply: 'Amount', by: 'number', round: `'down'|'up'?` },
  sum: { sum: 'Amount[]' },
  text: { text: 'string' },
};

/** Tagged unions: discriminant field → kind → fields (besides the discriminant). */
export const UNIONS: Record<string, { tag: string; kinds: Record<string, Fields> }> = {
  Condition: {
    tag: 'kind',
    kinds: {
      controls: { who: 'Who', what: 'ObjectSpec', atLeast: 'number?', exactly: 'number?', fewerThan: 'number?' },
      compare: { left: 'Amount', op: CMP, right: 'Amount' },
      turn: { whose: `'your'|'not_your'|'opponent'|'that_player'` },
      kicked: {}, foretold: {}, not_exerted_this_turn: {}, suspected: {}, ring_tempted: { atLeast: 'number' }, renowned: {}, monstrous: {}, solved: {}, harnessed: {}, saddled: {}, full_party: {}, cleave_paid: {}, your_combat: {}, first_combat_this_turn: {}, city_blessing: {}, gift_promised: {}, bargained: {}, your_main_phase: {}, attached: {}, any_combat: {}, before_attackers: {}, during_combat: {}, cast_from_graveyard: {}, cast_from_hand: {}, cast_from_exile: {}, was_cast: {}, did: {}, did_not: {},
      that_is: { what: 'ObjectSpec', justMoved: 'boolean?' },
      escaped: {},
      discarded_this_way: { who: 'Who', what: 'ObjectSpec' },
      step: { step: `'upkeep'|'draw'|'main1'|'main2'|'combat'|'declare_attackers'|'declare_blockers'|'combat_damage'|'end_combat'|'end'`, whose: `'your'|'opponent'?` },
      mana_spent_from: { what: 'ObjectSpec' },
      this_turn: { event: 'TriggerEvent?', happened: 'string?' },
      last_turn: { event: 'TriggerEvent' },
      and: { of: 'Condition[]' }, or: { of: 'Condition[]' }, not: { of: 'Condition' },
      text: { text: 'string' },
      alt_cost_paid: {}, new_since_last_upkeep: {},
      cast_this_way: {},
    },
  },
  Effect: {
    tag: 'kind',
    kinds: {
      draw: { who: 'Who', amount: 'Amount' },
      discard: { who: 'Who', amount: `Amount / 'hand'`, random: 'boolean?' },
      mill: { who: 'Who', amount: 'Amount' },
      damage: { to: `ObjectSpec / Who / 'any_target'|'target_player_or_planeswalker'`, targets: 'number?', upTo: 'boolean?', amount: 'Amount', source: 'ObjectSpec?', divided: 'boolean?', exileIfWouldDie: 'boolean?', unpreventable: 'boolean?' },
      gain_life: { who: 'Who', amount: 'Amount' },
      lose_life: { who: 'Who', amount: 'Amount' },
      destroy: { what: 'ObjectSpec', noRegenerate: 'boolean?', random: 'boolean?' },
      must_attack_each_other: { who: `'target_player'|'target_opponent'`, count: 'number', duration: 'Duration' },
      join_attack: { what: 'ObjectSpec', whom: `'that_player'|'chosen'` },
      exile: { what: 'ObjectSpec', until: `UntilLeaves / 'source_leaves'|'end_of_turn'|'next_end_step'?`, faceDown: 'boolean?' },
      sacrifice: { who: 'Who', what: 'ObjectSpec' },
      sacrifice_rest: { who: 'Who', among: 'ObjectSpec', keep: 'ObjectSpec[]' },
      bounce: { what: 'ObjectSpec', to: `'hand'|'library_top'|'library_bottom'` },
      counter_spell: { what: 'ObjectSpec' },
      tap: { what: 'ObjectSpec' }, untap: { what: 'ObjectSpec' },
      pump: { what: 'ObjectSpec', power: 'Amount', toughness: 'Amount', duration: 'Duration' },
      grant: { removeAll: 'boolean?', keywordCost: `'its_mana_cost'?`, what: 'ObjectSpec', keywords: 'string[]', abilities: 'Ability[]?', remove: 'string[]?', duration: 'Duration', whileCounter: 'string?' },
      add_counters: { newEvent: 'boolean?', what: 'ObjectSpec / Who', counter: 'string', amount: 'Amount', distribute: 'boolean?' },
      remove_counters: { what: 'ObjectSpec', counter: 'string', amount: `Amount / 'all'|'any_number'` },
      move_counters: { from: 'ObjectSpec', to: 'ObjectSpec', counter: 'string', amount: `Amount / 'all'|'any_number'` },
      create_token: { newEvent: 'boolean?', who: 'Who', amount: 'Amount', token: 'TokenSpec' },
      add_mana: {
        produces: 'string[]', amount: 'Amount?', who: 'Who?',
        choice: `'one_of'|'any_color'|'any_one_color'|'commander_identity'|'any_combination'|'chosen_color'|'any_type'|'opponent_lands_could_produce'|'your_lands_could_produce'|'colors_among'|'each_color_among'|'that_land_produced'?`,
        among: 'ObjectSpec?', persists: 'Duration?', spendOn: 'ObjectSpec[]?', grantsSpell: 'GrantsSpell?', spendOnly: 'string?', rider: 'string?', spendOnFaceUp: 'boolean?', notSpendOn: 'ObjectSpec[]?',
      },
      search_library: { newEvent: 'boolean?', countAmount: 'Amount?', who: 'Who', what: 'ObjectSpec', to: `Zone / 'library_top'`, tapped: 'boolean?', reveal: 'boolean?', optional: 'boolean?', upTo: 'boolean?', shuffle: 'boolean?', alsoFrom: 'Zone[]?', restTo: 'Zone?', orTo: 'OrTo?' },
      shuffle: { who: 'Who', what: 'ObjectSpec?', zones: 'Zone[]?' },
      scry: { who: 'Who', amount: 'Amount' }, surveil: { who: 'Who', amount: 'Amount' },
      return_from_graveyard: { what: 'ObjectSpec', to: 'Zone', tapped: 'boolean?', underControlOf: 'Who?', faceDown: 'boolean?', transformed: 'boolean?' },
      reveal_until: { count: 'Amount?', tapped: 'boolean?', who: 'Who', until: 'ObjectSpec', to: `Zone / 'library_top'`, optional: 'boolean?', rest: `'bottom_any_order'|'bottom_random'|'graveyard'|'exile'|'shuffle'`, attacking: `'that_player'|'defending_player'|'chosen'?` },
      move: { together: 'boolean?', what: 'ObjectSpec', from: 'Zone?', to: `Zone / 'library_top'|'library_bottom'`, tapped: 'boolean?', underControlOf: 'Who?', optional: 'boolean?', faceDown: 'boolean?', faceDownAs: 'string[]?', transformed: 'boolean?', attacking: `'that_player'|'defending_player'|'chosen'?`, nthFromTop: 'number?', withCounters: 'WithCounters / WithCounters[]?' },
      dig: { who: 'Who', amount: 'Amount', reveal: 'boolean?', take: 'Take?', rest: `'top_any_order'|'bottom_any_order'|'bottom_random'|'graveyard'|'exile'|'shuffle'|'stay'|'hand'` },
      impulse: { who: 'Who', from: 'Who', amount: 'Amount', mode: `'play'|'cast'`, until: `Duration / 'end_of_next_turn'|'resolution'`, free: 'boolean?', what: 'ObjectSpec?', faceDown: 'boolean?', anyManaType: `boolean / 'color'?`, rest: `'bottom_random'|'bottom_any_order'|'graveyard'?`, limit: 'number?', during: 'Condition?', altCosts: 'Cost[]?' },
      may_play: { who: 'Who', what: 'ObjectSpec', mode: `'play'|'cast'`, until: 'Duration', free: 'boolean?', anyManaType: `boolean / 'color'?`, limit: 'number?', during: 'Condition?', costChange: 'string?', costChangeFor: `'opponent'?` },
      cast_now: { who: 'Who', what: 'ObjectSpec', exileAfter: 'boolean?', then: 'Effect[]?' },
      cast_free: { who: 'Who', what: 'ObjectSpec', mode: `'play'|'cast'?`, optional: 'boolean?', exileAfter: 'boolean?' },
      flip_coins: { players: 'Who[]', tails: 'Effect[]', untilAllHeads: 'boolean?' },
      roll_die: { who: 'Who', sides: 'number', results: 'DieResult[]?' },
      copy_spell: { who: 'Who?', what: 'ObjectSpec', newTargets: 'boolean?', times: 'Amount?', exceptions: 'CopyExceptions?' },
      change_targets: { what: 'ObjectSpec', to: 'ObjectSpec?' },
      turn_face_up: { what: 'ObjectSpec' },
      turn_face_down: { what: 'ObjectSpec' },
      target: { who: 'Who', anyNumber: 'boolean?', upTo: 'number?' },
      exchange_life: { who: 'Who', with: 'ObjectSpec / Who' },
      exchange_control: { a: 'ObjectSpec', b: 'ObjectSpec' },
      piles: { by: 'Who', what: 'ObjectSpec', who: 'Who', chosen: 'Effect[]', rest: 'Effect[]?' },
      trade_for_card: { a: 'ObjectSpec', b: 'ObjectSpec' },
      end_combat: {}, end_turn: {},
      reselect_attack_target: { what: 'ObjectSpec', optional: 'boolean?' },
      trade_blocks: { what: 'ObjectSpec' },
      search_player: { who: 'Who', of: 'Who', zones: 'Zone[]', what: 'ObjectSpec', chosenName: 'boolean?', upTo: `Amount / 'all'`, to: 'Zone' },
      look_at: { who: 'Who', what: `ObjectSpec / 'hand'|'top_of_library'`, of: 'Who?' },
      gain_control: { what: 'ObjectSpec', duration: 'Duration' },
      attach: { what: 'ObjectSpec', to: 'ObjectSpec', player: 'Who?' },
      fight: { a: 'ObjectSpec', b: 'ObjectSpec' },
      prevent_damage: { to: 'ObjectSpec / Who?', from: 'ObjectSpec?', amount: `Amount / 'all'`, combatOnly: 'boolean?', noncombatOnly: 'boolean?', duration: 'Duration', then: 'Effect[]?', next: 'boolean?' },
      phase_out: { what: 'ObjectSpec' }, regenerate: { what: 'ObjectSpec' }, exile_if_dies: { what: 'ObjectSpec', duration: 'Duration', leaves: 'boolean?' }, transform: { what: 'ObjectSpec' },
      grant_player: { who: 'Who', keywords: 'string[]', duration: 'Duration' },
      multiply_damage: { who: 'Who', factor: 'number', permanentsToo: 'boolean?', duration: 'Duration' },
      extra_land: { who: 'Who', amount: 'number', duration: 'Duration' },
      extra_turn: { who: 'Who', noPowerUp: 'boolean?' },
      extra_combat: { untap: 'ObjectSpec?', only: 'ObjectSpec?', thenMainPhase: 'boolean?' },
      remove_from_combat: { what: 'ObjectSpec' },
      reflexive: { effects: 'Effect[]', amount: 'Amount?', each: 'ObjectSpec?' },
      win_game: { who: 'Who' }, lose_game: { who: 'Who' },
      set_life: { who: 'Who', amount: 'Amount' },
      keyword_action: { newEvent: 'boolean?', name: 'string', param: 'string?', amount: 'Amount?', duration: 'Duration?', who: 'Who?', what: 'ObjectSpec?', rule: 'string?' },
      choose_one: { who: 'Who', options: 'Effect[][]' },
      skip: { who: 'Who', step: `'untap'|'upkeep'|'draw'|'combat'|'main'|'turn'`, next: 'boolean?' },
      emblem: { who: 'Who', abilities: 'Ability[]' },
      level_up: { to: 'number' },
      repeat: { times: 'Amount', effects: 'Effect[]' },
      rule: { rule: 'StaticEffect', duration: 'Duration', next: 'boolean?' },
      becomes: {
        exceptions: 'CopyExceptions?', what: 'ObjectSpec', power: 'Amount?', toughness: 'Amount?', addTypes: 'string[]?', setTypes: 'string[]?', colors: 'string[]?',
        keywords: 'string[]?', copyOf: 'ObjectSpec?', except: 'string?', duration: 'Duration', loseAbilities: 'boolean?', addSubtypes: 'string[]?',
        setSubtypes: `string[] / 'chosen_type'?`, setSupertypes: `'legendary'|'basic'|'snow'[]?`, addColors: 'string[]?', name: 'string?', abilities: 'Ability[]?', whileCounter: 'string?',
      },
      double: { what: `'power'|'power_and_toughness'|'counters'|'life'|'mana'`, of: 'ObjectSpec / Who', counter: 'string?', duration: 'Duration?' },
      choose: { who: 'Who', choice: 'Choice', what: 'ObjectSpec?', secret: 'boolean?' },
      reveal: { who: 'Who', what: `ObjectSpec / 'hand'|'top_of_library'` },
      pay: { who: 'Who', costs: 'Cost[]' },
      unless_pays: { who: 'Who', costs: 'Cost[]', effects: 'Effect[]' },
      may: { who: 'Who', effects: 'Effect[]', ifDo: 'Effect[]?', ifNot: 'Effect[]?', oncePerTurn: 'boolean?' },
      if: { condition: 'Condition', then: 'Effect[]', else: 'Effect[]?' },
      for_each: { newEvent: 'boolean?', of: 'ObjectSpec / Who', effects: 'Effect[]' },
      delayed: { event: 'TriggerEvent', effects: 'Effect[]', holdsExiled: 'boolean?', repeatsUntil: 'Duration?', expires: 'Duration?' },
      choose_modes: { min: 'number', max: 'number', modes: 'Effect[][]', allIf: 'Condition?', minIf: 'number?', notChosenThisTurn: 'boolean?', notChosenBefore: 'boolean?', repeat: 'boolean?', modeCosts: 'string[]?' },
      next_spell: { who: 'Who', keywords: 'string[]' },
      enter_tapped: { what: 'ObjectSpec', duration: 'Duration' }, exile_not_graveyard: { what: 'ObjectSpec', duration: 'Duration' },
      random_counter: { what: 'ObjectSpec', among: 'string[]' },
      unparsed: { text: 'string' },
    },
  },
  TriggerEvent: {
    tag: 'on',
    kinds: {
      enters: { what: 'ObjectSpec', untapped: 'boolean?', from: 'Zone?', notFrom: 'Zone?' },
      dies: { what: 'ObjectSpec' }, leaves: { what: 'ObjectSpec', withoutDying: 'boolean?', to: 'Zone[]?' },
      attacks: { what: 'ObjectSpec', how: 'string?', target: `'player'?`, perPlayerAttacked: 'boolean?', orPlaneswalker: 'boolean?' },
      becomes_unblocked: { what: 'ObjectSpec', attacking: `'player'?` },
      put_into_command_zone: { what: 'ObjectSpec', from: `Zone / 'anywhere'?` },
      searches_library: { who: PLAYER3 },
      mana_ability_resolves: { what: 'ObjectSpec' },
      blocks: { what: 'ObjectSpec', perAttacker: 'boolean?' }, becomes_blocked: { what: 'ObjectSpec', by: 'ObjectSpec?' },
      attack_declared: { who: PLAYER3, min: 'number?', totalPower: 'number?', perPlayerAttacked: 'boolean?', withThis: 'boolean?' },
      level_reached: { level: 'number' },
      state: { condition: 'Condition' },
      cycles: { who: PLAYER3, what: 'ObjectSpec', orDiscard: 'boolean?' },
      land_played: { who: PLAYER3, from: 'Zone?', what: 'ObjectSpec?' },
      deals_combat_damage_to_player: { orPlaneswalker: 'boolean?', orBattle: 'boolean?', what: 'ObjectSpec', player: `'target_player'|'that_player'|'opponent'?`, oncePerBatch: 'boolean?' },
      deals_damage: { what: 'ObjectSpec', to: `'player'|'opponent'|'creature'|'any'|'you'?`, combat: 'boolean?', excess: 'boolean?' },
      dealt_damage: { what: 'ObjectSpec / Who', oncePerBatch: 'boolean?', combat: 'boolean?', excess: 'boolean?' },
      cast: { what: 'ObjectSpec', who: PLAYER3, nth: 'number?', orCopy: 'boolean?', alt: 'string?' },
      step: { step: `'upkeep'|'draw'|'end'|'combat'|'main1'|'main2'|'end_combat'|'untap'`, whose: `'your'|'each'|'opponent'|'enchanted_player'|'next'|'your_next'|'that_turn'`, second: 'boolean?' },
      draws: { who: PLAYER3, nth: 'number?', exceptFirstInDrawStep: 'boolean?' },
      gains_life: { who: PLAYER3 }, loses_life: { who: PLAYER3 },
      landfall: { who: PLAYER3 },
      becomes_target: { what: 'ObjectSpec', by: `'spell'|'ability'|'spell_or_ability'?`, of: `${PLAYER3}?` },
      becomes_tapped: { what: 'ObjectSpec' }, untaps: { what: 'ObjectSpec' }, tapped_for_mana: { what: 'ObjectSpec', forMana: 'string?' },
      discards: { who: PLAYER3, what: 'ObjectSpec?' }, mills: { who: PLAYER3, what: 'ObjectSpec?' },
      destroyed: { what: 'ObjectSpec', by: `${PLAYER3}?` },
      sacrifices: { who: PLAYER3, what: 'ObjectSpec' },
      token_created: { who: PLAYER3, what: 'ObjectSpec?' },
      counter_placed: { counter: 'string?', what: 'ObjectSpec / Who', by: `${PLAYER3}?`, nth: 'number?' },
      player_attacked: { who: `'you'|'opponent'|'any'|'enchanted_player'` },
      put_into_graveyard: { what: 'ObjectSpec', from: `Zone / 'anywhere'|'not_battlefield'?` },
      leaves_graveyard: { what: 'ObjectSpec' },
      ability_triggers: { what: 'ObjectSpec', cause: `'attacks'` },
      activates: { who: PLAYER3, what: 'ObjectSpec?', manaAbility: 'boolean?' },
      chapter: { chapters: 'number[]' },
      turned_face_up: { what: 'ObjectSpec' },
      unlocked: { what: 'ObjectSpec', door: 'number?', fully: 'boolean?' },
      mana_spent: { what: 'ObjectSpec?' },
      keyword_action: { name: 'string', who: PLAYER3, what: 'ObjectSpec?' },
      any_of: { events: 'TriggerEvent[]' },
      unparsed: { text: 'string' },
    },
  },
  Cost: {
    tag: 'kind',
    kinds: {
      mana: { mana: 'string' }, tap: {}, untap: {},
      sacrifice: { what: 'ObjectSpec' },
      pay_life: { amount: 'Amount' },
      discard: { amount: 'Amount', what: 'ObjectSpec?' },
      loyalty: { amount: `number / 'X'|'-X'` },
      exile: { what: 'ObjectSpec', amount: 'Amount?' },
      mana_amount: { amount: 'Amount' },
      remove_counters: { counter: 'string', amount: 'Amount', from: 'ObjectSpec' },
      put_counters: { counter: 'string', amount: 'Amount', on: 'ObjectSpec' }, behold: { what: 'ObjectSpec', exile: 'boolean?' },
      add_mana: { produces: 'string[]' },
      tap_other: { what: 'ObjectSpec' }, untap_other: { what: 'ObjectSpec' }, one_of: { options: 'Cost[][]' }, return_to_hand: { what: 'ObjectSpec' }, reveal: { what: 'ObjectSpec' }, choose: { what: 'ObjectSpec' },
      mill: { amount: 'Amount' },
      keyword: { name: 'string', param: 'string?', amount: 'Amount?' },
      unparsed: { text: 'string' },
    },
  },
  StaticEffect: {
    tag: 'kind',
    kinds: {
      pump_all: { what: 'ObjectSpec', power: 'Amount', toughness: 'Amount', layer: `'7c'` },
      set_pt: { what: 'ObjectSpec', power: 'Amount?', toughness: 'Amount?', layer: `'7a'|'7b'`, withLoss: 'boolean?' },
      grant_all: { removeAll: 'boolean?', keywordCost: `'its_mana_cost'?`, what: 'ObjectSpec', keywords: 'string[]', abilities: 'Ability[]?', remove: 'string[]?', layer: `'6'`, keywordExtraCosts: 'Cost[]?' },
      add_types: { what: 'ObjectSpec', supertypes: 'string[]?', types: 'string[]?', subtypes: `string[] / 'every_basic_land_type'|'every_creature_type'|'chosen_type'?`, layer: `'4'` },
      control: { what: 'ObjectSpec', who: 'Who', layer: `'2'` },
      cost_change: { what: 'ObjectSpec', delta: 'string', extraCosts: 'Cost[]?', who: `${PLAYER3}?`, per: 'Amount?', condition: 'Condition?', coloredOnly: 'boolean?', minimum: 'number?', onlyAlt: `'blitz'|'dash'|'flashback'|'escape'|'evoke'|'overload'|'warp'|'bestow'|'foretell'|'disturb'|'spectacle'|'surge'?` },
      cant: {
        what: 'ObjectSpec?', who: 'Who?',
        action: `'block'|'attack'|'be_blocked'|'be_countered'|'untap'|'attack_you'|'cast_spells'|'activate_abilities'|'gain_life'|'lose_life'|'life_change'|'search_libraries'|'be_targeted'|'be_sacrificed'|'be_regenerated'|'draw_extra'|'win'|'lose'|'have_counters_put'|'get_counters'|'attack_same_player_again'|'attack_owner'|'have_keyword'|'have_combat_damage_prevented'|'assign_combat_damage'|'play_lands'|'have_damage_prevented'|'be_attacked'|'be_turned_face_up'`,
        during: `'your_turn'|'opponents_turns'|'combat'?`, by: 'ObjectSpec?', whom: 'ObjectSpec?', unless: 'UnlessPay?', detail: 'string?', counter: 'string?', limit: 'number?', planeswalkers: 'boolean?',
      },
      goaded: { what: 'ObjectSpec' },
      may_exert: { what: 'ObjectSpec' },
      choose_combat: { who: 'Who', attackers: 'boolean?', blockers: 'boolean?' },
      must: { what: 'ObjectSpec', action: `'attack'|'block'|'be_blocked'`, all: 'boolean?', whom: `'you'|'opponent'|'opponent_most_life'?` },
      extra_block: { what: 'ObjectSpec', amount: `number / 'any'` },
      free_cast: { who: 'Who', what: 'ObjectSpec', oncePerTurn: 'boolean?' },
      skip: { who: 'Who', step: `'untap'|'upkeep'|'draw'|'combat'|'main'` },
      damage_by_toughness: { what: 'ObjectSpec' },
      crew_power: { what: 'ObjectSpec', plus: 'number?', useToughness: 'boolean?', only: 'string?' },
      damage_life_floor: { who: 'Who', floor: 'number' },
      attack_despite_defender: { what: 'ObjectSpec', whom: `'attacked_you_last_turn'?` },
      assign_as_unblocked: { what: 'ObjectSpec' },
      no_max_hand_size: { who: 'Who' },
      keep_mana: { who: 'Who', becomes: 'string?', only: 'string[]?' },
      counters_remain: {},
      hand_size: { who: 'Who', delta: 'number?', set: 'number?' },
      extra_land: { who: 'Who', amount: 'number' }, top_revealed: { who: 'Who' },
      play_from: { who: 'Who', what: 'ObjectSpec', zone: `Zone / 'library_top'`, mode: `'play'|'cast'`, altCost: 'string?', oncePerTurn: 'boolean?', anyManaType: `boolean / 'color'?`, ownTurnOnly: 'boolean?', lifeForCost: 'boolean?', using: `'bestow'?` },
      look_at_top: { who: 'Who' },
      hand_revealed: { who: 'Who', lookers: `'you'?` },
      cast_as_though_flash: { who: 'Who', what: 'ObjectSpec' },
      alt_cost: { costs: `Cost[] / 'free'`, condition: 'Condition?', what: 'ObjectSpec?' },
      activate_loyalty_as_though_flash: { what: 'ObjectSpec' },
      animate: { what: 'ObjectSpec', addTypes: 'string[]?', addSubtypes: 'string[]?', removeTypes: 'string[]?', colors: 'string[]?', power: 'Amount?', toughness: 'Amount?', layer: `'4'`, setTypes: 'string[]?', setSubtypes: 'string[]?', loseAbilities: 'boolean?', abilities: 'Ability[]?', name: 'string?' },
      can_be_commander: {},
      activate_as_though_haste: { what: 'ObjectSpec' },
      legend_rule_off: { what: 'ObjectSpec' },
      activate_more: { what: 'ObjectSpec', keyword: 'string', times: 'number', during: `'your_turn'?` },
      no_triggers: { cause: 'TriggerEvent', whose: `'opponent'|'you'|'any'` },
      grant_player: { who: 'Who', keywords: 'string[]' },
      untap_during: { what: 'ObjectSpec', when: `'each_other_untap_step'` },
      as_you_cascade: { put: 'ObjectSpec', tapped: 'boolean?' },
      unparsed: { text: 'string' },
      unlock_cost_change: { delta: 'string', who: `${PLAYER3}?` },
    },
  },
  ReplacementEffect: {
    tag: 'kind',
    kinds: {
      enters_tapped: { what: 'ObjectSpec?', unless: 'Condition?', unlessPays: 'Cost[]?' },
      enters_with_counters: { what: 'ObjectSpec?', counter: 'string', amount: 'Amount', condition: 'Condition?' },
      enters_untapped: { what: 'ObjectSpec' },
      opening_hand: { optional: 'boolean', notStartingPlayer: 'boolean?', withCounters: 'CounterGrant?', exileFromHand: 'number?' },
      search_limit: { who: PLAYER3, top: 'number' },
      turned_face_up_with_counters: { counter: 'string', amount: 'Amount' },
      as_transforms: { effects: 'Effect[]' },
      enters_prepared: {},
      as_enters_emblem: { abilities: 'Ability[]' },
      as_enters_choose: { exclude: 'string[]?', choice: `'color'|'creature_type'|'card_type'|'card_name'|'player'|'opponent'|'basic_land_type'|'number'|'option'`, options: 'string[]?', count: 'number?', max: 'number?' },
      enters_as_copy: { of: 'ObjectSpec', optional: 'boolean?', except: 'string?', exceptions: 'CopyExceptions?', duration: 'Duration?' },
      multiply: {
        source: 'ObjectSpec?', noncombatOnly: 'boolean?', during: `'your_turn'|'opponents_turns'?`, to: 'ObjectSpec / Who?', cause: 'TriggerEvent?',
        what: `'tokens'|'counters'|'damage'|'life_gain'|'life_loss'|'triggers'|'mana'|'draws'`, factor: 'number?', round: `'down'|'up'?`, plus: 'number?', plusAmount: 'Amount?', who: `${PLAYER3}?`,
        filter: 'ObjectSpec / string?', counter: 'string?', atLeast: 'Amount?', effectOnly: 'boolean?', also: 'TokenSpec?',
      },
      instead: { event: 'TriggerEvent / Would', effects: 'Effect[]', optional: 'boolean?' },
      prevent: { damageTo: 'ObjectSpec / Who?', damageFrom: 'ObjectSpec?', combatOnly: 'boolean?', noncombatOnly: 'boolean?', then: 'Effect[]?', amount: 'number?', half: `'up'|'down'?` },
      unparsed: { text: 'string' },
    },
  },
  Ability: {
    tag: 'kind',
    kinds: {
      keyword: { name: 'string', param: 'string?', rule: 'string?', cost: 'Cost[]?', amount: 'Amount?' },
      triggered: { event: 'TriggerEvent', condition: 'Condition?', optional: 'boolean?', oncePerTurn: 'boolean?', firstTimeEachTurn: 'boolean?', conditionOnTrigger: 'boolean?', zone: 'Zone?', level: 'number?', chosen: 'string?', door: 'number?', effects: 'Effect[]' },
      activated: {
        costs: 'Cost[]', effects: 'Effect[]', isManaAbility: 'boolean', timing: `'sorcery'|'instant'?`, restriction: 'Condition?',
        oncePerTurn: 'boolean?', zone: 'Zone?', costChange: 'CostChange?', level: 'number?', chosen: 'string?', door: 'number?', keyword: 'string?',
      },
      static: { effect: 'StaticEffect', condition: 'Condition?', zone: 'Zone?', level: 'number?', chosen: 'string?', door: 'number?' },
      replacement: { effect: 'ReplacementEffect', condition: 'Condition?', level: 'number?', chosen: 'string?', door: 'number?' },
      spell: { effects: 'Effect[]', additionalCosts: 'Cost[]?', condition: 'Condition?' },
      unparsed: { text: 'string' },
    },
  },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Does `v` fit one alternative (no ' / ', no '?')? Returns the problems found (empty = fits). */
function checkOne(v: unknown, spec: string, at: string): string[] {
  if (spec.endsWith('[]')) {
    if (!Array.isArray(v)) return [`${at}: expected a list`];
    return v.flatMap((x, i) => check(x, spec.slice(0, -2), `${at}[${i}]`));
  }
  if (spec.startsWith("'")) {
    const allowed = spec.split('|').map((s) => s.replace(/'/g, ''));
    return typeof v === 'string' && allowed.includes(v) ? [] : [`${at}: ${JSON.stringify(v)} is not one of ${allowed.join(', ')}`];
  }
  if (spec === 'string' || spec === 'number' || spec === 'boolean') return typeof v === spec ? [] : [`${at}: expected ${spec}, got ${JSON.stringify(v)}`];
  if (spec in ENUMS) return checkOne(v, ENUMS[spec], at);
  if (spec === 'Amount') {
    if (typeof v === 'number' || v === 'X') return [];
    if (!isObj(v)) return [`${at}: not an amount: ${JSON.stringify(v)}`];
    const key = Object.keys(AMOUNT_BY_KEY).find((k) => k in v && (k !== 'stat' || !('aggregate' in v)));
    return key ? checkFields(v, AMOUNT_BY_KEY['aggregate' in v ? 'aggregate' : key], at) : [`${at}: unknown amount shape {${Object.keys(v).join(', ')}}`];
  }
  if (spec === 'Condition' && typeof v === 'string') return [];
  if (spec in STRUCTS) return isObj(v) ? checkFields(v, STRUCTS[spec], at) : [`${at}: expected ${spec}, got ${JSON.stringify(v)}`];
  if (spec in UNIONS) {
    const u = UNIONS[spec];
    if (!isObj(v)) return [`${at}: expected ${spec}, got ${JSON.stringify(v)}`];
    const kind = v[u.tag];
    if (typeof kind !== 'string' || !(kind in u.kinds)) return [`${at}: unknown ${spec} ${u.tag} ${JSON.stringify(kind)}`];
    return checkFields(v, { [u.tag]: 'string', ...u.kinds[kind] }, `${at}<${kind}>`);
  }
  throw new Error(`validate.ts: unknown spec "${spec}"`);
}

function check(v: unknown, spec: string, at: string): string[] {
  const alts = spec.split(' / ');
  let best: string[] | null = null;
  for (const alt of alts) {
    const problems = checkOne(v, alt, at);
    if (!problems.length) return [];
    // Report the alternative that got furthest (longest path = most specific complaint).
    if (!best || isObj(v) === /^[A-Z]/.test(alt)) best = problems;
  }
  return best ?? [];
}

function checkFields(v: Record<string, unknown>, fields: Fields, at: string): string[] {
  const out: string[] = [];
  for (const k of Object.keys(v)) if (!(k in fields)) out.push(`${at}.${k}: unknown field`);
  for (const [k, raw] of Object.entries(fields)) {
    const optional = raw.endsWith('?');
    const spec = optional ? raw.slice(0, -1) : raw;
    if (v[k] === undefined) {
      if (!optional) out.push(`${at}.${k}: missing`);
      continue;
    }
    out.push(...check(v[k], spec, `${at}.${k}`));
  }
  return out;
}

/** Problems with a record's faces, each with its path; empty when the record fits the schema. */
export function validateFaces(faces: unknown): string[] {
  if (!Array.isArray(faces) || !faces.length) return ['faces: expected a non-empty list'];
  return faces.flatMap((f, i) => check(f, 'Face', `faces[${i}]`));
}
