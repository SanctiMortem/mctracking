# Class "printed": repaired

Branch claude/seams-printed (the seams branch at d4b63213 is merged in). Commits: 70f70f0e (repairs and tests), 8c1f9153 (merge), 8f7eab63 (guard), a13a0b6b (counters for one that returned face down and was turned up in the same events). Tests: `__tests__/unit/rules/seamPrinted.test.ts`, 26, each failing on the seams branch's engine and passing here.

The accessor is `rules/engine/abilitiesNow.ts`: `abilitiesNow` (a permanent's abilities now), `recordNow` (the same as a record, each ability at its number), `spellAbilities` (of the half or face a spell was cast as). Statics stay with `liveStatics`, replacements with `liveReplacements`. The guard is the kind `abilities` in `rules/scripts/invariants/printedReads.ts`.

## Repaired (all in 70f70f0e)

| Fault | Where | Test |
|---|---|---|
| 1 triggered mana abilities | manaBoost.ts manaFromTapping | mana: "a doubler that lost its abilities…", "nor does one that is face down" |
| 2 what a land could produce | manaBoost.ts landsCouldProduce | mana: "what a land could produce…" |
| 3 finished Sagas; also the lore counter of a Saga without abilities was right already | live.ts sacrificeFinishedSagas | "a Saga that lost its abilities stays…" |
| 4 does anyone listen | live.ts hears | "a trigger a copy effect gave is heard…" |
| 5, 6 face down: hidden abilities, given keywords, the hidden name | keywordAbilities.ts giftsNow, grantedListeners, withGrantedKeywords; statics.ts withGrantedAbilities | "a keyword given to it triggers, and nothing of the hidden card does or is named" |
| 7 who could act | autopass.ts canAct, canRespond | "who could act" (2) |
| 8 locked doors, levels | triggers.ts `works` | "a locked door's…" |
| 9 can't be countered | restrictions.ts uncounterable | "of the half that is cast" |
| 11 given statics by printed types | statics.ts judgedAgain, characteristics.ts after layer 4 | "are handed out by the types it has now" |
| 12 statics a grant effect gave | statics.ts listStatics (`givenAt`) | "an effect that gives one…", "a land made a creature…" |
| 13 given replacements | statics.ts liveReplacements | "a prevention an Equipment gives prevents" |
| 14 equipped, enchanted | objects.ts attachedLines | "\"equipped\" sees…" |
| 15 umbra armor | run.ts armorsOf | "umbra armor that was lost…" |
| 16 loyalty twice | timing.ts loyaltyAllowance | "\"twice each turn\"…" |
| 17 a copy that transforms | game/core.ts transform | "a double-faced card that is a copy…" |
| 18 copy exceptions as it enters | replace.ts entryEvents | "a copy enters as what its exceptions make it" |
| 19 turned face up event | run.ts settle | "a creature is turned face up…" |
| S-LY-37 "as long as you control an Island" | statics.ts judgedAgain | "sees a land type an effect gave", "sees the finished size…" |
| S-LY-38 creature types off the battlefield | conditions.ts offBattlefield, characteristics.ts (everyType worked out before layer 7) | "counts a changeling card…" |
| counters_remain face down | run.ts settle | "counters remain on this" |
| DISPUTE-1, as ruled | run.ts settle, by analogy with 614.12 | "turned face up with no abilities…" |
| DISPUTE-2, as ruled | run.ts attachmentIllegal | "an Aura that lost its enchant ability stays…" |

Repaired with them, from the unsure lines, without a test of their own: shared card types (conditions.ts), a given ability's targets and "when that mana is spent" (live.ts), crew bonus and saddled event, "any player may activate" on a given ability, printed "add mana" words of a permanent without abilities, ascend of the half cast, marks for "created with this" of a given ability, a copied Class's or Room's shut replacements.

## Disputed

None left: both are ruled.

## Open

- 10 (costFitting, usesUp): the costs branch. The guard's list calls both OPEN; after merging, delete or correct those entries.
- A layer 2-4 static with a condition or a receiver that another layer 4 effect changes ("as long as you control an Island, this is a creature") is still judged on the table alone (613.8, dependency). No deck card found.
- Inside the layers, a condition about given keywords or about power from an anthem is judged before layers 6 and 7; rules about costs and what can be done see the finished values.
- An Aura can't be attached to an attached Aura (game/core.ts attach, "no chains"): it goes to the host. Found while writing the umbra armor test; not this class.
- Miracle, ninjutsu, storm, rebound, affinity or undaunted given to a card in a hand or a spell: no record gives them.
- nameOnTable (objects.ts) reads the printed face name: words only.

## Site list, verdicts updated (line numbers of the sweep)

| file:line | function | what it does | verdict | why |
|---|---|---|---|---|
| rules/engine/altCosts.ts:70 (1) | rules | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/altCosts.ts:88, 96, 105, 161, 166, 256, 279, 282, 285, 294, 338, 341 (12) | bestowFromGraveyard, impendingCounters, prototypeOf, b, ownCost | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | cards in hand, graveyard or command zone: their front; what other cards give is read beside it |
| rules/engine/autopass.ts:37, 38, 51, 68, 91, 123, 135, 153, 159 (9) | abilitiesOf, bOf, chars, mana, payable | Whether a player could act is judged from printed abilities | FAULT-7, fixed: abilitiesNow on the battlefield; every graveyard permission | printed record; given and lost abilities ignored |
| rules/engine/autopass.ts:61, 77, 150 (3) | chars, payable | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | a card in hand or exile, its front |
| rules/engine/battles.ts:34, 40, 41, 42, 48 (5) | attackedSeat, withBattleRules, faces | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | definition or face up with the copy picked; face down asked by the caller |
| rules/engine/characteristics.ts:74, 76, 83, 98, 134, 138, 248, 282, 322, 323, 361, 416, 701, 706, 716, 738, 764, 765, 804, 850, 870, 881, 897 (23) | printedKeywords, up, faceKeywords, info, def, ids, work, look, infoNow, inOrder6, charsOf, everyType, c | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the layered reader itself: copy, face and face-down picked, then the layers |
| rules/engine/characteristics.ts:280 (1) | work | A double-faced card that is a copy of a one-faced card loses its power, toughness and abilities when it transforms | FAULT-17, fixed: only ownFace is turned | physical face used on a copied card |
| rules/engine/combat.ts:215 (1) | tax | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | layered reader first; a battle stays a battle |
| rules/engine/conditions.ts:50, 64, 146, 253, 350, 606, 607 (7) | want, o, out, each, evalOne | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | layered reader on the battlefield, a card elsewhere |
| rules/engine/conditions.ts:244 (1) | each | reads the card or its record | fixed: env.infoOf | shared card types read from the printed card; a permanent changed by an effect not played |
| rules/engine/conditions.ts:618 (1) | evalOne | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/costs.ts:61, 63, 105, 158, 223, 284, 285, 354, 357, 406, 407 (11) | b, abilities, spell, real, own, has, k | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the part being cast is picked first |
| rules/engine/costs.ts:289, 295 (2) | own | reads the card or its record | open (no card meets it, see "Open") | affinity or undaunted given to a spell is not seen; no record gives it |
| rules/engine/entryOrder.ts:25, 28, 78 (3) | says, look | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | walks an effect, not an object |
| rules/engine/identity.ts:17 (1) | text | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | deck data (903.4) |
| rules/engine/keywordAbilities.ts:414, 418, 429, 444, 476, 478, 479, 515, 558, 587, 589, 606, 666, 668, 669, 689, 690, 691 (18) | printedText, d, kws, hexproofFrom, splitSecondOnStack, printed, card0, from, quoted, granting, out | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the granted-abilities reader itself, or a spell's part |
| rules/engine/keywordAbilities.ts:633, 635, 637, 645 (4) | def, printedFull, extra, byKey | A keyword with a trigger given to a face-down creature does nothing | FAULT-6, fixed: expanded over a blank face | the function returns the record untouched when face down, before these lines |
| rules/engine/keywordAbilities.ts:701 (1) | listed | A face-down permanent given a keyword that has a trigger of its own listens with its hidden card's printed abilities, and the trigger names the hidden | FAULT-5, fixed: a face-down record is blanked (withGrantedAbilities) | printed record pushed for a face-down card |
| rules/engine/keywordActions.ts:36, 88, 92, 432 (4) | tl, who | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | mana value of a card, copy picked |
| rules/engine/keywordActions.ts:101 (1) | who | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/live.ts:54, 109, 375, 376, 379, 430, 439, 666, 667, 790, 930, 989, 992, 1204, 1225, 1249, 1253, 1273, 1281, 1328, 1638, 1703, 1705, 1710, 1711, 1802, 1803, 1814, 1829, 2154, 2244, 2273, 2315, 2337, 2370, 2395, 2398, 2404, 2501, 2505, 2529, 2583, 2584, 2585, 2600, 2612, 2638, 2655, 2664, 2665, 2667, 2673, 2681, 2685, 2700, 2713, 2714, 2723, 2760, 2926, 2936, 2981, 2999, 3088, 3137, 3161, 3166, 3205, 3315, 3316, 3466, 3494, 3634, 3646, 3651, 3653, 3848, 3849, 3924, 3987, 4017, 4034, 4072, 4076, 4254, 4266, 4267, 4282, 4472, 4581, 4584, 5521, 5543, 5544, 5562, 5571, 5981, 6449, 6450 (99) | countsMana, modeWords, lines, spree, b, fromWords, openingHands, miracles, runPendingThen, checkBattles, permissionFor, pushTriggers, ninjutsu, uncastableNow, targetsMatter, spellTargets, striveOf, hasTopRevealed, payMana, grantFits, unavailableModes, remember | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the part being cast, a captured trigger, a card off the battlefield, or withAllGranted |
| rules/engine/live.ts:779, 1658, 4975 (3) | miracles, ninjutsuEnters, ninjutsuWindow | reads the card or its record | open (no card meets it, see "Open") | miracle or ninjutsu given to a card in hand is not seen; no record gives it |
| rules/engine/live.ts:969, 970 (2) | sacrificeFinishedSagas | A Saga that has lost all abilities is still sacrificed for its printed last chapter | FAULT-3, fixed: abilitiesNow | lost abilities not asked |
| rules/engine/live.ts:1048, 1494, 1551, 1811, 1936, 2451, 2792, 2990, 2993, 3140, 3456, 3863, 3959 (13) | infoNow, playerShielded, candidatesOf, spellTargets, fromSnow, manaSpentTriggers, cast, unlock, activate | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/live.ts:1089, 1095, 6028, 6042 (4) | hears, walk | The check "does anyone listen for this event" does not look at abilities a copy effect gave ("except it has ..."), so their triggers are never looked  | FAULT-4, fixed: the set is built from grantedListeners | copy exceptions not walked |
| rules/engine/live.ts:2115 (1) | usesUp | reads the card or its record | fixed on the costs branch | same lookup as FAULT-10; its effect was not seen apart |
| rules/engine/live.ts:2291, 2292 (2) | targetCheck | reads the card or its record | fixed: recordNow | an index beyond the printed abilities finds nothing: a hint at most; not played |
| rules/engine/live.ts:2459, 2460 (2) | manaSpentTriggers | reads the card or its record | fixed: recordNow | the same for "when that mana is spent" on a given mana ability; not played |
| rules/engine/live.ts:3170 (1) | cast | reads the card or its record | open (no card meets it, see "Open") | storm given to a spell is not seen; no record gives it |
| rules/engine/live.ts:3423 (1) | turnFaceUp | The object in the "turned face up" event is read from the printed card, so "whenever a creature is turned face up" misses a permanent that is a creatu | FAULT-19, fixed: charsFor after the flip | printed types |
| rules/engine/live.ts:3487 (1) | costFitting | Paying with a mana ability that another card gave a permanent, one that sacrifices it, still leaves that permanent among the choices for a sacrifice c | FAULT-10, fixed on the costs branch | index looked up in the printed record |
| rules/engine/live.ts:3818 (1) | payCosts | reads the card or its record | fixed: chars | who gets a crew bonus is judged on printed types; not played |
| rules/engine/live.ts:3831 (1) | payCosts | reads the card or its record | fixed: chars | saddled Mount described by its printed values; not played |
| rules/engine/live.ts:3855 (1) | activate | reads the card or its record | fixed: the words cover its own abilities only | "any player may activate" read from the printed text: face down or lost not asked; not played |
| rules/engine/live.ts:5528, 5529 (2) | hasRebound | reads the card or its record | open (no card meets it, see "Open") | rebound given to a spell is not seen, and any face counts; no record found |
| rules/engine/manaBoost.ts:137, 138, 139 (3) | pools | A triggered mana ability is read off the printed record | FAULT-1, fixed: abilitiesNow | printed record |
| rules/engine/manaBoost.ts:182, 183 (2) | chars | What a land could produce is worked out from its printed abilities | FAULT-2, fixed: abilitiesNow | printed record |
| rules/engine/manaBoost.ts:368 (1) | tiedMayPay | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the spell being paid for, with its cast part's type line |
| rules/engine/manaBoost.ts:393 (1) | obj | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/manaSources.ts:89, 90, 112, 206, 208, 209, 222, 224, 225 (9) | chars, b, possible | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | withGrantedAbilities, or a card in hand |
| rules/engine/manaSources.ts:245, 246 (2) | possible | reads the card or its record | fixed: noAbilities asked | fallback on printed text for "could it make mana"; lost abilities not asked; not played |
| rules/engine/objects.ts:489 (1) | attachedTo | Whether a creature is "equipped" or "enchanted" is read from the printed type line of what is attached | FAULT-14, fixed: ObjInfo.attachedLines | printed type line |
| rules/engine/objects.ts:499 (1) | d | reads the card or its record | open (no card meets it, see "Open") | printed name of the face: a Room's open doors or a given name are not used; not played |
| rules/engine/objects.ts:510 (1) | d | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the starting values, copy, face and face-down picked |
| rules/engine/prepared.ts:19, 20, 23 (3) | prepareSpellOf | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | definition data |
| rules/engine/replace.ts:229, 794, 886, 952, 958, 1070, 1143, 1161, 1216, 1217, 1250 (11) | pre, abilities, srcKeeps, lifePaid, told, among | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | a token's definition, a card entering, or a reader that got copy and face just before |
| rules/engine/replace.ts:779, 810, 851 (3) | abilities, hasMadness, own | reads the card or its record | open (no card meets it, see "Open") | reads the face index of the card: a spell cast as its back face not played |
| rules/engine/replace.ts:1134 (1) | lifePaid | What a permanent entering as a copy is, for effects on how it enters, leaves out the copy effect's own exceptions | FAULT-18, fixed: exceptions on the overlay first | `me` read before the exceptions exist |
| rules/engine/replace.ts:1141 (1) | lifePaid | reads the card or its record | fixed: switchedOn asked | abilities of the copied card added without asking level, door or choice; not played |
| rules/engine/replace.ts:1189 (1) | info | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/restrictions.ts:101, 148, 178, 548 (4) | card, tl, me, o | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | a card in another zone, or the layered reader on the battlefield |
| rules/engine/restrictions.ts:224 (1) | own | "Can't be countered" is read from the face that is up on the card, not the half being cast | FAULT-9, fixed: spellAbilities | face up, not half cast |
| rules/engine/rulings.ts:77, 138, 140 (3) | runTriggersCheck, causesOn | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | test tool over records |
| rules/engine/run.ts:50, 96, 333, 334, 345, 427, 621, 634, 717, 786, 788, 1088 (12) | keywordsOf, isSaga, b, k, enchantPlayers, info, ls, reflexiveHolds, settle, batch, previous | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | face up with copy picked, or layered reader first |
| rules/engine/run.ts:309, 325 (2) | b, wantsMarks | reads the card or its record | fixed: recordNow | marks what it made only when the printed record speaks of it; a given ability would be missed; not played |
| rules/engine/run.ts:378 (1) | onField | Umbra armor still saves the creature after the Aura lost all abilities | FAULT-15, fixed: chars(aura).keywords | lost abilities not asked |
| rules/engine/run.ts:803 (1) | batch | reads the card or its record | fixed as ruled by the lead | DISPUTE-1 |
| rules/engine/run.ts:1010 (1) | batch | The object in the "turned face up" event is read from the printed card, so "whenever a creature is turned face up" misses a permanent that is a creatu | FAULT-19, fixed: charsFor after the flip | printed types |
| rules/engine/run.ts:1113 (1) | previous | reads the card or its record | fixed as ruled by the lead | DISPUTE-2 |
| rules/engine/search.ts:35 (1) | searchCandidates | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | cards in a library |
| rules/engine/statics.ts:87, 89, 110, 111, 126, 128, 165, 305, 307, 310, 315, 316, 319, 332 (14) | listStatics, keywordsSoFar, kept, printedLine, base | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | the accessor itself |
| rules/engine/statics.ts:142, 145, 147 (3) | keywordsSoFar | A static ability given to permanents of a kind is handed out by their printed types, so a permanent that became that kind does not get it | FAULT-11, fixed: judgedAgain (after layer 4, and with the finished characteristics) | printed types of the receiver |
| rules/engine/statics.ts:163 (1) | keywordsSoFar | A static ability a resolved effect gave a permanent (grant effect) never applies; only the ones given by "becomes" do | FAULT-12, fixed: grant effects listed, with their timestamp | only "becomes" effects are listed |
| rules/engine/statics.ts:257, 259 (2) | activeReplacements | A replacement or prevention ability given to a permanent never works | FAULT-13, fixed: liveReplacements from abilitiesNow | given replacements never listed |
| rules/engine/timing.ts:46, 55, 57, 60, 125, 226, 230, 231 (8) | kw, b, real, off, part | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | withAllGranted for abilities, cast part for spells |
| rules/engine/timing.ts:154 (1) | src | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/engine/timing.ts:324 (1) | twice | "Twice each turn" for loyalty abilities is a match on the printed text, so it counts while the permanent is face down (the code has no check for lost  | FAULT-16, fixed: not face down, not without abilities | printed text |
| rules/engine/tokens.ts:110 (1) | withTokens | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | definition data |
| rules/engine/turn.ts:240 (1) | skips | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | layered reader for keywords |
| rules/engine/unknown.ts:42, 72, 74, 93, 98, 116, 118 (7) | walk, idleKeywords, text, w, unknownNoteAt | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | whether the engine knows the card, not what it does |
| rules/sba/commander.ts:123, 300 (2) | visible, roles | reads the card or its record | safe | fallback when the engine gives no values |
| rules/stack/resolve.ts:339, 380, 416, 505, 518, 634, 750, 756, 795, 967, 1006, 1066, 1162, 1266, 1308, 1320, 1360, 1575, 1595, 1633, 1642, 1813, 1817, 2184, 2227, 2251, 2261, 2372, 2407, 2408, 2426, 2590, 3206, 3302, 3345, 3372, 3421, 3572, 3678, 3767, 3772, 3774, 3796, 3831, 3957, 3964, 4041, 4060, 4398, 4444, 4450, 4564, 4589, 4591, 4630, 4641, 4649, 4654, 4696, 4716, 4868, 4875, 4958, 5060, 5100, 5102, 5146, 5147, 5161, 5210, 5213, 5326, 5399, 5499, 5502, 5539, 5571, 5598, 5678 (79) | stackItemFrom, chosenModes, triggerItems, id, has, seen, typeLineOf, d, info, front, stackItemFits, targetLegal, choiceOptions, kw, known, shuffleNow, amount, choiceTotal, checkTotal, objects, walkersOf, toBattlefield, sourceAsLast, damageTo, localCondition, o | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | what the item captured, a card in another zone, or the layered reader first |
| rules/stack/resolve.ts:789, 854, 941, 995, 1615, 1622, 1719, 2383, 2612, 2860, 3301, 3554, 4273, 5127 (14) | base, typesOf, o, stackItemFits, amount, amountOrChosen, asNow, localCondition, castPayment, oneEffect | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | falls back to the card only when the layered reader has nothing |
| rules/stack/resolve.ts:2581 (1) | localCondition | reads the card or its record | fixed: the cast part's text | ascend is looked for in the whole card's text, any half (OPEN in the allow file); the scene did not run its made-up half |
| rules/stack/resolve.ts:3525 (1) | oneEffect | The object in the "turned face up" event is read from the printed card, so "whenever a creature is turned face up" misses a permanent that is a creatu | FAULT-19, fixed: charsFor after the flip | printed types |
| rules/stack/resolve.ts:4365, 4371 (2) | oneEffect | reads the card or its record | open (no card meets it, see "Open") | words only: options named from the face that is up when it isn't a spell part |
| rules/stack/triggers.ts:194, 197, 198, 743, 753 (5) | listenersOf, all | reads the card or its record | safe, guarded by printedReads (kind abilities / def / field) | given an already prepared listener; door, level and condition asked |
| rules/stack/triggers.ts:639, 683 (2) | additionalTimes, looked | An "additional time" ability of a Room's locked door doubles triggers; the loop also skips level and choice, and the loop for "doesn't cause abilities | FAULT-8, fixed: `works`, asked by every loop | door, level, choice not asked |
| rules/stack/words.ts:463, 499, 507, 577, 822, 923, 972, 976, 1031, 1032 (10) | has, body, withs, gains, words, optionWords, lines | reads the card or its record | safe | words of an effect, no object read |
| rules/state/overlay.ts:686, 841, 842, 844, 846, 854, 856 (7) | turnMeta, stationCreatureAt, symbols, said, currentPT | reads the card or its record | safe | definition values under the layers |
| game/core.ts:485 (outside the greps, not counted) | transform | turns the physical face | FAULT-17, fixed: only ownFace is turned | the face index of the card is used on the copied definition |

(The function column is the nearest name above the line, sometimes a local constant.)

