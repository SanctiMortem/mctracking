# The council: how card behaviour records are written and checked

Plan: `docs/RULES_ENGINE_PLAN.md` §4 and §6. Schema: `rules/behaviour/types.ts` (read it fully before writing anything).

Each batch (~25 cards) goes through three roles. Two **writers** each describe every card as data, without seeing the other's work. A **checker** compares the two, settles differences from the card text, Wizards' rulings and the Comprehensive Rules, and ties the result to rulings with checks. What the checker can't settle goes to Gabo.

```bash
npx tsx rules/scripts/app-decks.ts                 # refresh the cards people added in the app (needs DATABASE_URL; read-only)
npx tsx rules/scripts/council.ts coverage
npx tsx rules/scripts/council.ts export <batch> 25  # → rules/data/generated/council/<batch>/input.json
#   writers write a.json and b.json there; the checker writes final.json
npx tsx rules/scripts/council.ts validate <file>
npx tsx rules/scripts/council.ts diff <batch>
npx tsx rules/scripts/council.ts accept <batch>     # → rules/data/behaviours/<batch>.json, disputed.json, DISPUTED.md
npx tsx rules/scripts/build-rules-db.ts             # loads accepted records as versions above the reader's draft
npx tsx rules/scripts/rulings-coverage.ts           # the engine replays every ruling check; "fails" must stay 0
```

## Sources — and what is off limits

Use only: the batch's `input.json` (card text, rulings, tags, keyword rules, the reader's draft), `rules/behaviour/types.ts`, and the Comprehensive Rules in `rules/data/generated/rules.db` (table `cr_rules`, read-only).

Never look at Forge or Magarena (GPL), any other rules engine's code, or the web. Never write to any database.

Card text and rulings are Wizards'. They must not be copied into `a.json`, `b.json` or `final.json` beyond a few words: every free-text field (`other`, `text`, `detail`, `except`, `spendOnly`, a string condition, `says`, `notes`, `question`) is a short description in your own words.

## Conventions (so two writers land on the same record)

1. One `faces[]` entry per face in `input.json`, same order, same `name`. One ability per printed ability, in printed order. Ignore reminder text (in parentheses) and flavour words.
2. A line of keywords becomes one `keyword` ability per keyword: lower-case `name`, `param` as printed ("{2}", "from red", "creature"), `rule` from `input.keywords` when given. Equip, Enchant, Flashback, Cycling, Ward, Kicker and the like are keywords; do not expand them into their rules meaning.
3. The card itself is `{ "quantifier": "this" }`. "It", "that creature", "the exiled card" — the object the event or the previous effect was about — is `{ "quantifier": "that" }`. A token created by the same ability is also `that`.
4. "Target …" is `target`; "any target" is the string `"any_target"`; "each/all" is `each`; "another target" is `another_target`; "other creatures you control" is `another_each`; "a/an" in a trigger or cost is `a`; "this or another" is `this_or_another`.
5. Types go in `types` (all must match) or `anyTypes` (one must match), lower-case. Subtypes are capitalised in `subtypes`. Use `supertypes`, `colors`, `stat`, `is`, `hasCounter`, `ofChosen` before reaching for `other`.
6. "You may" covering the whole effect of a triggered ability is `optional: true`. "You may" covering one step, or "if you do", is a `may` effect with `ifDo`/`ifNot`.
7. "When/whenever/at …, if X, …" puts X in `condition`. Use a structured `Condition` when one fits; otherwise a short string.
8. Loyalty abilities are `activated` with a `loyalty` cost and `timing: "sorcery"`. Saga chapters are `triggered` with `{ "on": "chapter", "chapters": [n] }`.
9. `isManaAbility` is true only when the ability produces mana, has no target and is not a loyalty ability (rule 605.1a).
10. Mana is written as printed: `"{2}{G}"`. Numbers are numbers; X is `"X"`.
11. Predefined tokens (Treasure, Food, Clue, Blood, Map) are `{ "name": "Treasure", "types": ["artifact", "Treasure"] }` with nothing else.
12. Static abilities carry their rule 613 layer where the schema has a `layer` field.
13. Spells (instants and sorceries): one `spell` ability holding the effects in order; a modal spell is one `choose_modes` effect.
14. **Do not bend the schema.** If a part of the card can't be said with the vocabulary, write `{ "kind": "unparsed", "text": "<what is missing, in a few words>" }` in that place. The card is then listed as blocked on vocabulary, which is useful; a record that looks complete but is wrong is harmful.
15. "Your hand / graveyard / library" is `zone` plus `controller: "you"` (as the reader writes it). Use `owner` only when the text says "you own".
16. A library search that ends in a shuffle is one `search_library` with `shuffle: true`, not a separate `shuffle` effect. Several searches with one shuffle printed at the end: `shuffle: false` on each, then one `shuffle` effect.
17. "Costs {X} less, where X is the number of …" is `delta: "-{1}"` with `per`. Use `"-{X}"` only when X is not a count the schema can express as an Amount.
18. No words. `accept` refuses a record with any free-text field (`other`, a string condition, a `{ text }` amount, `detail`, `except`, `spendOnly`, …): use `enteredThisTurn`, `targets`, `notSupertypes`, `shareCreatureType`, `stat`, `is`, structured conditions and amounts. If no field fits, that part is `unparsed` and the card is blocked on vocabulary.
18a. A static ability about casting the card itself (cost reduction, alternative cost, can't be countered) has `zone: "stack"`. One that works from the graveyard, hand or command zone names that zone.
18b. Fields that exist for things writers used to leave in words — look for them in `types.ts` before giving up: `named`, `anyOf` (one target of alternative kinds), `notThis` / `notThat` / `notHost` (not the permanent this Aura or Equipment is on), `hasKeywordAny`, `notOfChosen`, `sharesCreatureTypeWith`, `attackingWhom`, `exiledWith`, `position`, `abilityKind`, `singleTarget`, `totalManaValue`; amounts `{ distinct }`, `{ thisTurn }`, `{ sum }`, `{ countPlayers }`; `spendOn` and `grantsSpell` on mana; `exceptions` on copies; `reveal_until`, `choose_one`, `reflexive`, `emblem`, `level_up` and `level`; `by` / `whom` on `cant`; `player_attacked`; `faceDown` / `transformed` on returns. Since 25 December: `exile` with `until: { leaves: <second target> }` (gone until another permanent leaves, 610.3), the trigger event `destroyed` with `by` (destroyed by a spell or ability of that player, 701.8), and the effect `join_attack` (a creature already on the battlefield becomes an attacker, 508.4).
18c. Added in the second pass: quantifiers `up_to` (untargeted "up to N") and `one_of_those`; `min` on targets; `lacksKeyword`, `castFrom` / `notCastFrom`, `attackedThisTurn`, `hasXInCost`, `orPlayer`, `hasCounter: "any"`; refs `life_gained_this_turn`, `opponents_attacked_this_turn`, `party_size`; `{ thisTurn, total }`; conditions `not_exerted_this_turn`, `suspected`, `saddled`, `full_party`, `cleave_paid`, `your_combat`, `first_combat_this_turn`; durations `until_your_next_end_step`, `rest_of_game`; `may.oncePerTurn`; `anyManaType`; `animate`, `can_be_commander`, `opening_hand`, `enters_untapped`, `search_limit`; triggers `level_reached`, `cycles`, `land_played`, `enters.from`, `attack_declared.perPlayerAttacked`; costs `untap_other`, `one_of`; `turn_face_up`, `look_at`; `removeAll` on grants.
18d. "During each of your turns, you may cast a … spell from …" allows one spell per turn for each such permanent (rulings on Karador, Gisa and Geralf, One with the Multiverse): `oncePerTurn: true`. "You may cast spells from …" (plural) has no limit.
18e. Added in the third pass: `any_opponent` (one single opponent, in conditions and amounts); quantifier `any_number` (untargeted); `noCounters`; refs `destroyed_this_way`, `sacrificed_this_way`, `commander_casts`; conditions `city_blessing`, `gift_promised`, `bargained`, `your_main_phase`, `attached`; `sizeAmount` on tokens; `reveal` / `tapped` on a dig's `take` (set `reveal` whenever the taken card is revealed — do not drop it); `repeat`; `orPlaneswalker` on combat-damage triggers; `exclude` on entering choices; `source` and `noncombatOnly` on `multiply` (use `source`, not `filter`, for whose damage is multiplied); `activate_as_though_haste`, `legend_rule_off`; `cant` actions `attack_owner`, `have_keyword`; `cost` on a keyword whose cost is not plain mana.
18f. "For the first time each turn" is `firstTimeEachTurn: true` on the triggered ability, never `oncePerTurn`. "An opponent controls more X than you" counts one single opponent: `controller: "any_opponent"`.
18g. Added for the goad and gods decks: `is: 'goaded' | 'suspected'`; `controller: 'target_player'` on an untargeted set ("each creature target player controls": the player is the target); refs `starting_life_total`, `exiled_this_way`; `{ thisTurn, total: 'damage' }`; conditions `last_turn` (with an event), `before_attackers`, `during_combat`; statics `goaded` ("enchanted creature is goaded") and `choose_combat` (via a `rule` effect: "you choose which creatures attack / block"); `limit` on `cant` ("can't block with more than one creature", "no more than one creature can attack you"); `multiply_damage`; `next` on `prevent_damage` (with `from: { quantifier: 'chosen' }` for "a source of your choice"); `nthFromTop` on `move`; `oneOfEach` on a dig's `take`; `atLeast` on a damage `multiply`; `whileCounter` on `grant` / `becomes`; `orPlaneswalker` on `attacks`; `oncePerBatch` on combat-damage triggers; `withThis` on `attack_declared`; `forMana` on `tapped_for_mana`; the keyword action `exile_until_cast` (the cascade procedure with its own mana value and description); `manaCost` / `loyalty` on a modal double-faced card's back face. A card's own "cast this spell only …" is a `cant` / `cast_spells` static about `this` with `zone: "hand"` and the condition negated. A back face's printed power and toughness is written as `set_pt` in layer 7b (the table's card data has none for back faces). "That land" after a target, on a trigger about another object, is `{ quantifier: "that", types: ["land"] }`.
18h. Added for Fynn's deck (2026-12-15): `stats` on an ObjectSpec, more stat filters that must all hold with `stat` ("target creature with power 1 and toughness 1"). `council.ts export <batch> <n> --only "<names>"` (or `--only @file`) exports exactly those cards, queued or not (one deck's pass).
18i. Added for the dec22 decks (2026-12-22): `one_of_those` honours `count` and `min` and the spec's other filters ("mill four, then put up to two land cards from among them into your hand": `{quantifier:'one_of_those', count:2, min:0, types:['land'], zone:'graveyard'}`; a mill is what the next effect's "them" means). Quantifier `chosen_this_way`: every object this ability's own `choose` effects chose so far ("for each opponent, choose a nonland permanent that player controls; destroy one of them at random"). `random: true` on `destroy`: one of the objects `what` names, picked by a die the table sees. ObjectSpec `notPutThereThisWay`: not a card this same resolution moved into that zone ("returns all creature cards from their graveyard that weren't put there this way"). `upTo: N` on a `target` effect ("up to two target players"; with `for_each of: target_player` the loop runs over the chosen ones). Amount ref `manifested_this_way` (cards this resolution manifested or cloaked); `keyword_action manifest` from a hand with `amount` manifests that many, one at a time.
18j. Added for the dec22 decks (2026-12-22): `onlyAlt` on `cost_change` scopes it to one alternative cost ("blitz costs you pay cost {1} less": `onlyAlt: "blitz"`); a granted blitz is a `grant_all` on `{ noun: "spell" }` with `keywordCost: "its_mana_cost"`. `manaValueParity: "even" | "odd"` on an ObjectSpec (spells for `cast_spells`, creatures for `block`; zero is even). Static `no_triggers` with `cause` (a trigger event, e.g. `{ on: "enters", what: { quantifier: "a", noun: "permanent" } }`) and `whose: "opponent" | "you" | "any"`: that event sets off no ability of those players' permanents. `opening_hand` gains `notStartingPlayer`, `withCounters: { counter, amount }` and `exileFromHand: <n>`. `must` attack gains `whom: "opponent_most_life"` (ties: the attacker picks among them). Blitz, squad, spectacle, surge and outlast now run as printed keywords; so do emerge, jump-start, plot and entwine (since the same day: write them as plain keywords, `{ name: 'emerge', param: '{5}{G}{G}' }`, `'jump-start'`, `{ name: 'plot', param: '{2}{G}' }`, `{ name: 'entwine', param: '{2}' }`).
18k. Hands (2026-12-22, A-17): static `hand_revealed { who, lookers? }`. "Your opponents play with their hands revealed": `who: "each_opponent"` (revealed = to every player, 701.20a); "players play with their hands revealed": `each_player`; with `lookers: "you"`, "you may look at [those players'] hands any time" (this static's controller only). A one-time "look at target player's hand" stays `look_at` with `what: "hand"`.
18l. Costs (2026-12-24): cost `choose { what }` ("as an additional cost, choose a creature you control"): nothing happens to the permanent. It, or the card a `reveal` cost showed, is `{ quantifier: "that" }` for the spell's effects (and `that_is` with `noun: "card"` asks about the one card a `discard` cost discarded) ("damage equal to the power of the creature you chose": `{ stat: "power", of: { quantifier: "that" } }`).
18m. Added by the judges' council (2026-12-24): effect `cast_now { who, what, exileAfter?, then? }`: "you may cast that card" as the ability resolves, paying its costs (it asks by itself: no `may` around it); `exileAfter` = "if that spell would be put into a graveyard, exile it instead"; `then` = "if you do", done once it has been cast. Amount `{ manaSpentFrom: spec }`, only on `enters_with_counters` about another permanent: "for each mana from a Treasure spent to cast them". `plusAmount` on a damage `multiply`: "that much damage plus X" with a computed X. "You may exert this creature as it attacks. When you do, …": static `may_exert { what }` (with the condition `not_exerted_this_turn` when the card says so) plus a triggered ability on `{ on: 'keyword_action', name: 'exert', who: 'you', what: { quantifier: 'this' } }`. An ability in a station band: its charge condition with `conditionOnTrigger: true` when it is a trigger (no intervening "if").
18n. Added by the judges' council (2026-12-24): `newEvent: true` on `create_token`, `search_library` or `for_each`: this instruction is an event of its own, separate from what the same resolution did before ("Create a Soldier. Then create a Treasure"), so "one or more" abilities trigger again (603.2c). Never for "create an X and a Y", nor for the passes of a `for_each` (608.2f). `repeat` separates its passes by itself. `oncePerBatch` on `dealt_damage`: "one or more opponents are dealt …". A condition that is part of the trigger event ("whenever you cast a spell while this is attacking", a station band) takes `conditionOnTrigger: true`; only an "if" right after the event is checked again on resolution (603.4).
18o. Added for the play council (2026-12-24): `oneOfEach: true` on an ObjectSpec with `anyTypes`, at most one card for each type ("a creature card and/or a land card from your hand": one `move` of `{quantifier:'up_to', count:2, anyTypes:['creature','land'], oneOfEach:true}`, so they enter together). `saddledThis: true`: a creature tapped to saddle this permanent this turn (702.171c). "Sacrifice any number of / one or more" as an additional cost is a `sacrifice` cost with quantifier `any_number` (or `one_or_more` when at least one must be paid); `sacrificed_this_way` on the spell and on its own cast trigger is how many were.
18p. Separate events (2026-12-25, 603.2c): the engine now cuts a resolution into events by itself where the verb changes ("sacrifices a creature, discards a card"), at each chosen mode, and between what is sacrificed or discarded to pay and what it buys. `newEvent: true` (also on `add_counters` and `keyword_action`) is only needed for a second instruction with the SAME verb ("earthbend 3, then earthbend 3"). One instruction written as two effects of one verb ("destroy target artifact and target enchantment") must not have it.
18q. "It" after an own instruction (2026-12-25): in one ability `{ "quantifier": "that" }` is first what that ability itself targeted, moved, sacrificed, took control of or created just before; only when it did none of these is it the object that set the ability off. "Up to one" with none chosen, or a "you may" not taken: `that` is nothing. To name the trigger's object after an own one, describe it (`{ "quantifier": "that", "types": ["land"] }`, `"noun": "spell"`). `alt` on a `cast` event ("a spell was warped this turn": `{ "on": "cast", "who": "any", "alt": "warp", … }` in `this_turn`). A `may` whose only effect is `cast_free` asks once; its `ifNot` also runs when the card can't be cast.
18r. Added by the coverage work (2026-12-25, gate 1, docs/ENGINE_COVERAGE.md). Battles (310): a face has `defense` (its starting defense); the engine adds the Siege rules itself (protector, defeated, cast transformed), so don't write them; `orBattle: true` on `deals_combat_damage_to_player`; `cast_free { transformed: true }` casts the back face. The Ring (701.54): `keyword_action` "ring tempts you" (as the reader writes it), `is: "ring_bearer"`, condition `ring_tempted { atLeast }`. Designations a permanent keeps: conditions `solved` (Cases, 720) and `harnessed` (701.64), given by `keyword_action` solve / harness. Attack rules: `cant` with action `be_attacked` or `be_turned_face_up`, `cant` "attack" with `limit` for "no more than N creatures can attack each combat"; `must_attack_each_other`; `extra_combat { only }`; `totalPower` on `attack_declared`; `by` on `becomes_blocked` (once for each such blocker). `activate_more { what, keyword, times }` raises an "only once each turn" limit (boast twice). Event `ability_triggers { what, cause }`: "that ability" is the one that triggered. `add_types { supertypes }`. A `move` with `faceDown` may say what the 2/2s are (708.2a).
18s. `python3 rules/scripts/file-record.py <council file> < records.json` files council records by hand (it takes them off DISPUTED.md and the partial drafts); run `build-records.ts` after it.
19. When one part of an ability can't be expressed, keep the parts that can and put a single `unparsed` piece exactly where the missing part belongs.
20. Start from `readerDraft`: the parts that aren't `unparsed` are usually right, but verify each against the text.

## Writer

Write `rules/data/generated/council/<batch>/<a or b>.json`:

```json
{ "<oracleId>": { "faces": [ { "name": "…", "abilities": [ … ] } ] } }
```

One entry for every card in `input.json`. Run `council.ts validate` on your file and fix every complaint. Do not open the other writer's file.

## Checker

Read `input.json`, `a.json`, `b.json`, and run `council.ts diff <batch>`. For every card:

- **Agreed** — the two records mean the same, or one is plainly right from the text, a ruling or a rule (say which in `notes`). Differences that are only two ways of writing the same thing are not disputes: keep the one that follows the conventions. Check identical records against the rulings too; two writers can share a mistake.
- **Disputed** — the records differ in what happens in a game and the text, rulings and rules do not decide it. Give Gabo a question he can answer without reading JSON, and each reading in a sentence.
- **Blocked** — the vocabulary cannot express the card (either record has `unparsed`, or would need to misuse a field). Name the missing concept in a few words, the same words for cards that share it.

For agreed cards, add `checks` wherever a ruling states something the record encodes (0–4 per card; skip rulings about things the record doesn't hold). See `RulingCheck` in `rules/behaviour/store.ts`. `ruling` is the ruling's date, `says` restates it in your own words.

Write `final.json` and run `council.ts validate` on it until it is clean (checks must pass). After a batch is accepted, `rulings-coverage.ts` replays the checks in the engine: a failure there means the record or the engine is wrong, and the batch is not done until it is explained.

```json
{
  "agreed": { "<oracleId>": { "typeLine": "<from input>", "faces": [ … ], "checks": [ … ], "notes": "…" } },
  "disputed": [ { "oracleId": "…", "question": "…", "readingA": "…", "readingB": "…" } ],
  "blocked": [ { "oracleId": "…", "missing": "…" } ]
}
```

## Reviewed drafts of blocked cards (`rules/data/partial/`)

A card blocked on vocabulary used to run the reader's unchecked draft. Since night 2 (2026-12-10) the
council's reviewed draft of it (complete but for its `unparsed` piece) is kept in
`rules/data/partial/<batch>.json` as `{ "drafts": { "<oracleId>": { "name", "faces" } } }`.
`build-records.ts` puts a draft into `records.json` only while the card has no complete record. The
card stays on the blocked list, so the table still says it is not fully known, and the `unparsed`
piece is still "do it by hand". Committed council files (`rules/data/behaviours/`) stay complete-only.
When the vocabulary arrives: write the complete record in a council file and delete the draft.
