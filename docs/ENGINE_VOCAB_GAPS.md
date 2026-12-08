# Engine and vocabulary gaps (deck cards)

What the pod's 1,018 deck cards still need before every one of them reads whole and plays through the engine. Written after the twelve-reviewer comparison of text and reading (138 findings) and the reader work that followed. Nothing here invents vocabulary: each entry names the cards, what they need, and a proposed field for `rules/behaviour/types.ts` (plus `validate.ts`). Entries are grouped by need and, inside each part, ordered by how many deck cards they unblock.

State on this branch: 944 of 1,018 deck cards have nothing unparsed and nothing left in words (941 before). The 74 that remain are all listed in parts 2 to 5; none of them can be finished with today's vocabulary.

## 1. Engine fixes that need no new vocabulary

These records are already right as data. The engine does not act on them, or acts wrongly.

| # | Cards in decks | What is wrong | Where |
|---|---|---|---|
| 1 | 25 (Triomes, cycling lands, Void Beckoner, Titanoth Rex, The Balrog of Moria, …) | **Cycling** is a bare keyword: no activated ability from hand, and the `cycles` event is never raised, so "when you cycle" triggers never fire. Expand it like equip: `{ kind: 'activated', zone: 'hand', keyword: 'cycling', costs: [mana, { kind: 'discard', amount: 1, what: this }], effects: [draw 1] }`, and emit `cycles`. | `rules/engine/catalog.ts` (keyword expansion), `rules/stack/triggers.ts` |
| 2 | 9 (Lotus Field, Goldspan Dragon, Command Chair, Wirewood Channeler, Branch of Vitu-Ghazi, Overgrown Zealot, Bigger on the Inside, Matzalantli, The Legend of Kyoshi) | **Done (night pass 2, mana stream).** "N mana of any **one** color" was recorded as `amount: N, choice: 'any_color'`, which the pool treats as N mana of freely different colours. See 2.1 for the field. | `rules/engine/mana.ts` |
| 3 | 5 (Cascade Bluffs, Fire-Lit Thicket, Mystic Gate, Twilight Mire, Rivaz of the Claw) | **Done (night pass 2, mana stream).** `choice: 'any_combination'` ignored `produces`: a filter land (`produces: ['{U}','{R}'], amount: 2`) must give only those colours. The reader now reads filter lands this way (it read them as one mana of any colour before). | `rules/engine/mana.ts` |
| 4 | 3 council cards with a ward cost that is not mana (Sauron, the Dark Lord; Hexing Squelcher; any record with `cost` and no `param`) | **Done (night pass 2, mana stream).** `wardCost()` read only `param` (now `wardOf` reads `cost` first and charges it); a keyword with `cost: Cost[]` and no `param` comes out as ward `{0}`, i.e. **free**. Read `cost` first. Reader readings and Captain Howler now carry both `param` (words) and `cost` (data), so they keep today's "by hand" behaviour until this is fixed. | `rules/engine/live.ts` `wardCost` |
| 5 | 2 (Collective Defiance, Collective Resistance) | **Escalate** (702.120) is not charged: extra modes are free. The cost is on the keyword's `param`. | casting costs |
| 6 | 2 (Dollmaker's Shop // Porcelain Gallery, Restricted Office // Lecture Hall) | **Done (night pass 2, mana stream).** The catalog puts both doors on one face, each ability marked `door`; `chosen.door0/door1`; the `unlock` action. **Rooms** (709.5). The reader now gives one face per door. The engine needs locked/unlocked doors: cast either half, unlock the other for its mana cost as a sorcery, and a face's abilities work only while its door is unlocked. Today face 0 is always on and face 1 never. | faces, casting |
| 7 | 2 (Brazen Borrower // Petty Theft, and any other adventure card) | **Done (night pass 2, mana stream).** Adventure cards are two faces (permanent, then the adventure spell); the reader now reads them that way too. The engine never offers casting the adventure half. | casting |
| 8 | 1 each | **Toxic** on tokens (White Sun's Twilight); **champion** (Wren's Run Packmaster: written out as two triggers in night-001, drop them if the keyword gets expanded); **hexproof from** activated and triggered abilities (Volatile Stormdrake, 702.11d); `up_to_another_target` must exclude the ability's earlier target, not the source (Drakuseth, Maw of Flames), and belongs in `TARGETED_OBJECT`. | various |
| 9 | 1 (Starfleet Communicator) | **Done (night pass 2, mana stream).** "When you cast this spell, copy it" on a permanent spell: with `copy_spell` of `this` on a cast trigger the card lab never settles (120 steps). The reader leaves "copy it" in words until the engine makes the token copy (707.10f) without retriggering. | `rules/stack/resolve.ts` copy |
| 10 | — | `move_counters` from an object that has left the battlefield must use last known information and `counter: 'any'` must mean every kind (The Ozolith, new record in night-001). `{ ref: 'that_much' }` on a "one or more … attack" trigger is the batch size (The Ur-Dragon, new record): already so in `triggers.ts`, worth a live test. | resolve |

## 2. Small additive vocabulary (one field each)

### 2.1 Mana

| Cards | Need | Proposed |
|---|---|---|
| 9 (see 1.2) | Several mana of one colour | `add_mana.choice: 'any_one_color'` — **done** (13 records in night-002) |
| Smaug, Wicked Worm; Rain of Riches | "mana from a Treasure was spent to cast it" | `Condition { kind: 'mana_spent_from'; what: ObjectSpec }`, and the engine remembering which permanents' mana paid for a spell |
| Bigger on the Inside | Mana for another player | resolve `add_mana.who` other than you — **done** for spells and abilities that resolve; a mana ability that gives someone else mana is still by hand |
| Opal Palace | Mana that gives the spell it pays for extra counters | `grantsSpell.entersWithCounters: { counter, amount, if?: ObjectSpec }` |
| Overgrown Zealot | Mana only for turning permanents face up | `spendOn` entry for the special action, e.g. `{ noun: 'permanent', is: ['face_down'] }` meaning "to turn it face up" |
| War Room | Life equal to the colours in your commanders' identity | `Amount { ref: 'commander_identity_colors' }` |

### 2.2 "You or a permanent you control"

Siren Stormtamer, Reidane // Valkmira (two abilities), Gisela, Blade of Goldnight (second ability): `ObjectSpec.orPlayer: 'you'`. The same three need a partial prevention: `ReplacementEffect prevent.amount?: Amount | 'half'` with `round`.

### 2.3 Trigger events

Status (events stream, pass 2): done in the vocabulary, the engine and tests (`__tests__/unit/rules/liveEvents2.test.ts`, `liveEvents3.test.ts`, `liveEvents4.test.ts`, reader wordings in `behaviourReadEvents.test.ts`): `put_into_command_zone`, `dealt_damage.combat`, `searches_library`, `becomes_unblocked`, `attacks.target` + `attacks.perPlayerAttacked`, `enters.notFrom`, `mana_ability_resolves` + `{ ref: 'mana_produced' }`, `triggered.conditionOnTrigger`, `Condition { kind: 'step' }`, and mana spent from a kind of permanent (`ObjectSpec.manaSpentFrom` on the spell, `Condition mana_spent_from`, `CastInfo.manaFrom`; `mana_spent` triggers and a mana ability's "when that mana is spent" rider now fire). Records: Myth Unbound, Reyhan, Smaug the Impenetrable, Tyvar the Bellicose, Wargling (night-003); the reader now reads Wan Shi Tong, The Lost and the Damned, Smaug, Wicked Worm, the Dollmaker's Shop door. Still open: Master of Cruelties ("assigns no combat damage", part 4), Sower of Discord, Restricted Office (Rooms), Misleading Signpost's effect, Sephiroth (`as_transforms`), Averna.

| Cards | Need | Proposed |
|---|---|---|
| Myth Unbound, Reyhan, Last of the Abzan | Put into the command zone (903.9a and 903.9b both) | `{ on: 'put_into_command_zone'; what; from?: Zone | 'anywhere' }` |
| Smaug the Impenetrable | Dealt noncombat damage | `dealt_damage.combat?: boolean` |
| Wan Shi Tong, Librarian | A player searches their library | `{ on: 'searches_library'; who }` |
| Master of Cruelties | Attacks and isn't blocked | `{ on: 'becomes_unblocked'; what; attacking?: 'player' }` |
| Dollmaker's Shop | "attack a player", once per player attacked, with a filter on the attackers | `attacks.target?: 'player'` and `perPlayerAttacked` on `attacks` |
| The Lost and the Damned | Enters from anywhere but your hand | `enters.notFrom?: Zone` |
| Tyvar the Bellicose | A mana ability of this resolves; the mana it made | `{ on: 'mana_ability_resolves'; what }`, `Amount { ref: 'mana_produced' }` |
| Sower of Discord | Damage dealt to a chosen player; the other chosen player | `as_enters_choose.count`, `Who 'other_chosen_player'` |
| Restricted Office | You unlock this door | `{ on: 'unlocked'; what: this }` (with 1.6) — **done** |
| Wargling | "attacks while …": checked when it triggers only | `triggered.conditionOnTrigger?: true` |
| Misleading Signpost | Enters during the declare attackers step | `Condition { kind: 'step'; step: 'declare_attackers' }` |
| Sephiroth (back face) | "As this transforms into …" (not a trigger) | `ReplacementEffect { kind: 'as_transforms'; effects }` |
| Averna, the Chaos Bloom | A hook inside cascade | static `{ kind: 'during_keyword_action'; name: 'cascade'; effects }` |

### 2.4 Filters and amounts

Status (events stream, pass 2): done with tests (`liveAmounts2.test.ts`, `liveEvents4.test.ts`): `{ ref: 'greatest_discarded_this_way' }`, each player's own `did` kept for a later `for_each` (discard, draw, "may" inside a loop), `countPlayers.where`, `{ counters, on: Who }`, `ObjectSpec.countAmount` (untargeted choices and target slots), `cards_discarded_this_way` with a filter in `of`, `{ ref: 'commander_identity_colors' }`, `{ sharedCardTypes: { with } }`; filters `sameNameAs`, `notNamed` + `differentNames`, `manaCostIn`, `totalPower` with the new effect `sacrifice_rest`, `notController`, `createdWith: 'this'` (and cards exiled with this, noted as they are exiled), `is: 'face_up'`, `attachedWith`, `nthThisTurn`; "attacking the player with the most life" is the dethrone comparison. Records in night-003: Windfall, Snort, Teysa, Opulent Oligarch, Toph, Guardian Project, Tiamat, Urza's Saga, Slaughter the Strong, Tombstone Stairwell, Cemetery Prowler, Wild-Magic Sorcerer, Rain of Riches, Scourge of the Throne; the reader reads War Room and Whisperwood Elemental. Still open: Starfleet Communicator (copy on cast), Seasoned Cryomancer (a reflexive trigger's own "that many" and "each of them"), Ajani (record not written; `sacrifice_rest.keep` takes several entries), Valgavoth (the replacement itself), Everything Comes to Dust, Call the Spirit Dragons, Crystalline Giant.

| Cards | Need | Proposed |
|---|---|---|
| Windfall (and Jace's Archivist) | The greatest number of cards one player discarded this way | `Amount { ref: 'greatest_discarded_this_way' }` |
| Snort (and Kwain) | "each opponent who discarded / drew this way" | `Who 'each_player_who_did'`, or `did` evaluated per player inside `for_each` |
| Teysa, Opulent Oligarch | Number of opponents who lost life this turn | `countPlayers` with `where: Condition` |
| Toph, Earthbending Master | Experience counters you have, as an amount (then earthbend X reads) | `{ counters, on }` accepting a `Who` |
| Starfleet Communicator, Seasoned Cryomancer | A computed "up to X" | `ObjectSpec.countAmount?: Amount`; `attachedWith?: ObjectSpec`; `cards_discarded_this_way` with a filter |
| Guardian Project | Same name as the entering creature | `ObjectSpec.sameNameAs: 'that' | 'this'` |
| Tiamat | Not named X, all with different names | `ObjectSpec.notNamed: string[]`, `differentNames: true` |
| Urza's Saga (chapter III) | Printed mana cost {0} or {1} | `ObjectSpec.manaCostIn: string[]` |
| Slaughter the Strong | Total power 4 or less; the ones not chosen | `ObjectSpec.totalPower`, effect `sacrifice_rest` |
| Ajani, Nacatl Avenger | Keep one of each of four kinds, sacrifice the rest | `{ kind: 'sacrifice_rest'; who; among; keep: ObjectSpec[] }` |
| Valgavoth, Terror Eater | A card you didn't control | `ObjectSpec.notController` |
| Tombstone Stairwell | Tokens created with this | `ObjectSpec.createdWith: 'this'` |
| Whisperwood Elemental | Face-up creatures | `is: 'face_up'` |
| Everything Comes to Dust | Shares no type with a creature that convoked this | `notSharesCreatureTypeWith: 'convoked'` |
| Cemetery Prowler | Card types a spell shares with the exiled cards | `Amount { sharedCardTypes: { with: ObjectSpec } }` |
| Wild-Magic Sorcerer, Rain of Riches | The first such spell each turn | `ObjectSpec.nthThisTurn: 1` |
| Call the Spirit Dragons | For each colour; five different Dragons got counters | `for_each` over colours, `Amount { ref: 'objects_affected_this_way' }` |
| Scourge of the Throne | Attacking the player with the most life | `Condition { kind: 'attacking_most_life' }` (as dethrone) |
| Crystalline Giant | A random counter kind it doesn't have | `add_counters.counter: { randomAmong: string[]; notAlreadyOn }` |

## 3. New effects

| Cards | Need | Proposed |
|---|---|---|
| The Earth Crystal, Forgotten Ancient | Distribute N counters among targets | `add_counters.distribute?: true`; `move_counters` with per-destination amounts |
| Call the Coppercoats, Great Train Heist (third mode) | Any number of target opponents; "choose target opponent" with nothing done to them yet | `Who 'any_number_target_opponents'`; an effect `{ kind: 'target'; who }` that only declares the target |
| Rhys, the Evermore | Remove any number of counters of any kinds | `remove_counters.amount: 'any_number'`, `counter: 'any'` |
| Frantic Scapegoat | "Is no longer suspected"; one of the creatures that just entered | keyword action `unsuspect`; `one_of_those` bound to the batch of a "one or more" trigger |
| Obscuring Aether | Turn face down | `{ kind: 'turn_face_down'; what }` |
| Tree of Redemption | Exchange life total with toughness | `{ kind: 'exchange'; a: Amount; b: Amount }` |
| Volatile Stormdrake | Exchange control; energy with a computed amount | `{ kind: 'exchange_control'; a; b }`, `Cost keyword.amount?: Amount` |
| Merciful Mandate | End the combat phase, in any player's combat | keyword action `end_combat`, `Condition { kind: 'combat' }` |
| Misleading Signpost | Reselect what an attacker attacks | `{ kind: 'reselect_attack_target'; what }` |
| Spikefield Hazard | "If it would die this turn, exile it instead" on what was damaged | `damage.exileIfWouldDie?: Duration` |
| Panoptic Projektor (first ability), Bigger on the Inside | The next spell only | `rule` with `next: true`; `{ kind: 'grant_next_spell'; who; keywords }` |
| Nashi, Moon Sage's Scion; Valgavoth, Terror Eater; Soul Partition | Play exiled cards with a limit, a life cost in place of mana, an extra cost for opponents | `impulse`/`may_play`/`play_from`: `limit?: number`, `altCosts?: Cost[]`, `costChangeIf?: Condition` |
| The Irencrag, Unctus, Proteus Machine | `becomes`: a new name and supertypes, a colour added, the chosen creature type replacing the others | `becomes.name`, `setSupertypes`, `addColors`, `setSubtypes: 'chosen_type'` |
| Song of the Dryads | A static that sets types and removes abilities | `animate.setTypes`, `setSubtypes`, `loseAbilities` |
| Corrupted Shapeshifter, Windcrag Siege | Choose a shape, or a named side, as it enters | `as_enters_choose` with `options`, and a per-ability `chosen` gate (as `level`) |
| Printlifter Ooze, Chief Montgomery Scott | Enters with counters: tokens, and two kinds at once | `TokenSpec.counters`, `move.withCounters` as an array |
| Underworld Breach | Escape with an extra cost on a granted keyword | `grant_all.keywordExtraCosts: Cost[]` |
| Tishana's Tidebinder | The source of that ability | `quantifier: 'source_of_that'` |
| Curse of Opulence | Each opponent attacking that player; Gold as a predefined token | `Who 'each_attacker_of_that_player'` |

## 4. Statics and restrictions

| Cards | Need | Proposed |
|---|---|---|
| Master of Cruelties | Can only attack alone; assigns no combat damage | `cant.action: 'attack_with_others' | 'assign_combat_damage'` |
| Wall of Glare | Block any number | `extra_block.amount: number | 'any'` |
| Wall of Frost | Doesn't untap during its controller's next untap step | `Duration 'until_controllers_next_untap'` |
| Weathered Sentinels | Attack despite defender, certain players only | `attack_despite_defender.whom`, and who attacked you last turn |
| The Wandering Emperor | Loyalty abilities at instant speed the turn she entered | `{ kind: 'activate_loyalty_as_though_flash'; what }` |
| Kang the Conqueror | Power-up: once per game, cheaper the turn it entered, locked in the extra turn | keyword expansion, `activated.once`, `Duration 'that_turn'` |
| Detective's Phoenix | Bestow, collect evidence as a cost, cast from graveyard with bestow only | keyword support, `play_from.using: string` |
| Variable Chaser | Prepared | `enters_prepared` and the prepared state |
| Mother of Runes, Serra's Emissary | Protection from the chosen colour / card type | keywords with a parameter: `{ name: 'protection'; from: { ofChosen } }` |
| Hide in Plain Sight | Exactly two of the five | `dig.take.exactly?: true` |
| Adeline, Resplendent Cathar | Token attacks that player or a planeswalker they control | `attackTarget: 'that_player_or_planeswalker'` |
| T'Pring, Never Parted | Both creatures that fought | check that a `delayed` event with `that` binds every object of the previous effect |

## 5. Reader limits worth knowing

- A reading is whole or in words. "X and Y" in one sentence, "If …, …" and a sentence that "… instead" rewrites are read complete or left complete in the card's words. So some cards show one long "by hand" note where they showed two fragments before.
- "It" is the last object named: the target, else the trigger's object, else the card. In an instant or sorcery it is never the spell.
- "That many" is read only when the trigger itself counted something (damage, life, "one or more …"), or after a sacrifice or discard inside "you may … if you do".
- "A creature or Spacecraft card" (a card type or a subtype) is not one flat filter and is not read; it needs `anyOf`.
- "N mana of any one color" is read as `any_one_color` (N > 1); "spend this mana only to cast creature / Dragon / legendary spells" is read as `spendOn`.

## 6. State after the second night pass (effects and statics stream)

Parts 3 and 4, row by row. "Done" means vocabulary, engine and a phone-path test (`__tests__/unit/rules/liveEffects3*.test.ts`, `liveStatics2.test.ts`); cards with a record are in `night-004.json`.

| Row | State |
|---|---|
| Distribute counters (The Earth Crystal) | Done: `add_counters.distribute`; `damage.divided` too. The split is asked on resolution (601.2d says on casting): only matters when there are more counters than targets. Forgotten Ancient's several destinations: not done |
| Any number of target opponents (Call the Coppercoats) | Not done. A bare "choose target opponent" is: `{ kind: 'target', who }` |
| Remove any number of counters (Rhys) | Done: `remove_counters.amount: 'any_number'` |
| Unsuspect, one of the creatures that entered (Frantic Scapegoat) | Engine done (`unsuspect`, `one_of_those` on a "one or more" trigger). No record: its "if this is suspected" is read about the entering creature (`conditions.ts`) |
| Turn face down; exchange life with toughness; exchange control | Done: `turn_face_down`, `exchange_life`, `exchange_control`; energy as an unless-cost with `Cost keyword.amount` |
| End the combat phase (Merciful Mandate) | Done: `end_combat`, `Condition any_combat`. The remaining combat steps still pass (empty) |
| Reselect an attack (Misleading Signpost) | Engine done (`reselect_attack_target`). No record: needs the "enters during the declare attackers step" condition (2.3) |
| "If it would die this turn, exile it instead" | Done: `damage.exileIfWouldDie`, read from text |
| The next spell only (Panoptic Projektor, Bigger on the Inside) | Not done (casting) |
| Play exiled cards with a limit / life for mana (Nashi) | Done: `impulse.limit`, `impulse.altCosts` (life equal to mana value), several libraries. Valgavoth and Soul Partition: not done |
| `becomes`: name, supertypes, added colour, chosen type | Done: `name`, `setSupertypes`, `setSubtypes` (list or `'chosen_type'`), `addColors`, `abilities` |
| Static that sets types and removes abilities (Song of the Dryads) | Done: `animate.setTypes/setSubtypes/loseAbilities/abilities`. "Loses all abilities" now really removes triggered and activated abilities, and what was granted before it (613.7) |
| A shape or named side chosen as it enters | Done: `as_enters_choose` `choice: 'option'` with `options`, and `chosen` on abilities |
| Tokens with counters; two kinds of entering counters | Done: `TokenSpec.counters`, `move.withCounters` as a list |
| Escape with an extra cost (Underworld Breach) | Not done (casting) |
| Source of that ability (Tishana's Tidebinder) | Done: `quantifier: 'source_of_that'`; countering an ability already worked |
| Curse of Opulence | Not done |
| Can only attack alone; assigns no combat damage | Engine done (`cant.detail: 'unless_alone'` was there; `cant.action: 'assign_combat_damage'` is new). Master of Cruelties has no record: needs `becomes_unblocked` (2.3) |
| Block any number; next untap step; loyalty at instant speed | Done: `extra_block 'any'` read from text, `Duration 'until_controllers_next_untap'`, `activate_loyalty_as_though_flash` |
| Weathered Sentinels, Kang (power-up), Detective's Phoenix (bestow, collect evidence), Variable Chaser (prepared), protection from the chosen colour as a keyword parameter | Not done |
| `dig.take.exactly`; token attacks that player or a planeswalker | Done |

Also no longer by hand: copies with new targets (707.10c), prevention with a number or a follow-up (615.5, 615.7), tokens created attacking (508.4), becoming a copy for a while (it turns back at cleanup), "once each turn" mays, "unless they pay" for several players, options of a choice shown in words, "search … if you do", targets inside "for each opponent, up to one target … that player controls".
