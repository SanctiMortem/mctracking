# Choices: repairs

Branch claude/seams-choices, from d4b63213. Commits: c824cb86 (the repairs), and the one after it (the list of printed reads, one test). Tests: `__tests__/unit/rules/seamChoices.test.ts`. The mechanisms are in the new file `rules/stack/choices.ts`; resolve.ts, live.ts and run.ts only call them. "Played" means the sweep's own scene was run before and after (scratchpad/cho/base.txt, scenes-a.txt, scenes-b.txt, scenes-d.txt).

## Repaired (all in c824cb86)

| Fault | Now | Where | Shown by |
|---|---|---|---|
| 1, 2 later players not told | An earlier answer is found by the instruction that asked (not by its sentence): types, options, numbers, modes, payments, with how they were paid. Hidden cards and secret numbers never. | choices.ts saidOf, othersSaid | tests; played A1, A2, F2, L1, K15 |
| 3 forced choice not told | It is noted for the next player when the cards are in open zones | resolve.ts tellForced (objects, payments, blight) | test; played A4, F4, J19 |
| 4 legend rule, commander zone | The later player is told | run.ts `before` | test (commanders); legends: played J5 only for the question, not the words |
| 5 several targeted players | Turn order from the active player | resolve.ts players() | played A6, A7 |
| 6 "for each" object | The active player's objects first | choices.ts inTurnOrder | test; played F1 |
| 7 order on a library | One function asks each owner | resolve.ts arranged | tests; played K1, K2, B8, B9, L7 |
| 8 order of tapping | The question says the last one picked ends on the very bottom (or on top) | resolve.ts inPickOrder | test; played B3 |
| 9 order given and ignored | It is kept | resolve.ts dig | played K3, L4 |
| 10 several enter attacking | "All attack there" or one question each, as tokens already had | resolve.ts attackWhomEach | test; played K4 |
| 11, 12 impossible things offered | The number needed is counted (608.2d; mill 701.17b), in "may" and in each option of "choose one" | resolve.ts impossible, cantDo | tests; played D3, K11, K12, L3 |
| 13 "up to two" was exactly two | Kept as said | resolve.ts choose | test; played E1, L2 |
| 14 "the rest" took the chosen ones | All of them are left out | resolve.ts leftOutNow, fitsSpec | test; played E1, L2 |
| 15 "move a counter" moved one of each kind | One, of the kind chosen | choices.ts pickCounters | test; played C1 |
| 16 N counters of any kind | May be mixed, over kinds and, for "from among", over permanents; cost and effect use the same function | choices.ts pickCounters, enoughOf | tests; played K8, K9, K10 |
| 17 populate | Tokens made earlier in the same resolution are offered | keywordActions.ts, madeNow | test; played E3, E4 |
| 20 same words for two effects | Whose each is, one function for both questions | replace.ts sourceLabels | test; played J14, G7 |
| 21 owner casts several of their own | One question, cast in the order picked, owners in turn order | resolve.ts cast_free | played K13 |
| 22 colour of the mana left over | Asked, among the results that still pay | mana.ts leftoverWays, live.ts flushFlex | test; played M1, M2 |
| S-CC-07 cascade | A card that can't be cast is said to be, not offered; discover and "exile until" too | keywordActions.ts, ResolveContext.cantCast | test (cascade); the other two read only |
| search "library and/or graveyard" | Third option: only the library | resolve.ts search_library | test |

S-PL-33: nothing left after 8a9af72c; its test is in seamFaults.test.ts ("who is the monarch is read off the table").
Faults 18 and 19: left to the structure class, as told.

The class: two source checks in the test file fail when a library-bound move skips `arranged`, or when a second place works out what others chose. They do not detect a new silent pick such as `among[0]`: no general check for that was written.

Also changed: a number question may have a least answer (`min`), used by the phone's stepper, the answer check, the computer player and the invariants; 14 new texts in en and es.

## Disputed
None.

## Open
- "Sacrifice two Blood tokens. If you do …" (sweep scene D4) is still offered with no Blood: the reader leaves that sentence to the players, so the engine doesn't know what it asks. No test.
- The four sites the sweep marked "unsure" in its first table (minimum of a reveal from hand, "each player exiles one they control", its_controller with several objects, paid casts of split cards) and its other "unsure" lines were not looked into.
- Real cards for fault 7 (sweep scenes B1, B2, B5) could not be played there: those scenes did nothing before or after. The same effects were played with made-up cards.
- Merge: the costs class (3750bc35, manaLeft.ts) also asks which mana stays. Its question is about the pool, fault 22's about the colour a source makes; played together they were not tested.

## Test runs
- tsc: the same 23 errors as before.
- Matrix (all 3324 cells): 108 fail, 107 of "the object of an event" and one of counters_remain, as before.
- `jest rules` in full, on c824cb86: 30 failed, 4118 passed. Three of the 30 were mine (two of the printed reads list, one of my own tests); 865949d4 repairs them, and those two files pass (32 tests). The full run was not repeated after it. The other 27: 12 parts of matrix.test.ts (the 108 cells) and 15 tests of replayLibrary, seamScenes, clauseWords and playCouncilWords, which also fail in another fixer's run of an older base (lk/basefull.txt).
- `jest __tests__/unit/table locale i18n components`: 387 passed, none failed.
- Replay library: 150 recorded games and scenes differ, the same ones at the same lines as in that older base. None changed because of this branch.
- Seam scenes: 72 still differ, 80 in that base; no new one.

# Site list (line numbers are those of the sweep)

## Sites that carry a fault or were judged one by one

| file:line | function | what it does | verdict | why |
|---|---|---|---|---|
| stack/resolve.ts:1307 known | see left | A player choosing after others is not told what they chose when the answer is a named option, a payment or a number. | fixed: tell / othersSaid | rule 101.4b; played: The 2nd and 3rd player are asked with no `others` (creature types, one of three options, how a punishment was paid). |
| stack/resolve.ts:1300 bare, 1307 known | see left | The earlier choice is lost whenever the two questions differ by a number that belongs to each player. | fixed: othersSaid (same instruction, not same words) | rule 101.4b; played: Opp chose among creatures with power 2; Cara (power 5) is told nothing. |
| stack/resolve.ts:2165 objects (among <= n) | see left | A choice with only one possible answer is not asked and not told either, so the next player does not know it. | fixed: tellForced | rule 101.4b; played: Opp has one creature: it is taken, and Cara chooses with `others` empty. |
| engine/run.ts:1126 (legend rule, commander zone) | see left | When state-based actions ask several players at once, the later one is not told the earlier answer. | fixed: run.ts, `before` | rule 101.4b, 704.3, 903.9a; played: Two commanders die together: the second owner is asked with no `others`. |
| stack/resolve.ts:1748 players('target_player') | see left | Several targeted players choose in the order they were picked as targets, not in turn order from the active player. | fixed: players() | rule 101.4; played: Targets given Dani, Cara: Dani is asked first. Targets given Cara, Opp: Cara is asked first. |
| stack/resolve.ts:4304 for_each over objects | see left | "For each of those objects, its controller searches" asks the controllers in seat order, not from the active player. | fixed: inTurnOrder in for_each | rule 101.4, 608.2f; played: On Cara's turn the searches are asked of You, Opp, Dani. |
| stack/resolve.ts:3510 bounce, 4055 move | see left | Several cards put on the top or bottom of a library by an instruction about "each", or by a return of several, go there in table order and the owner is not asked. | fixed: arranged | rule 401.4; played: No order question; the cards lie in the order the engine listed them. |
| stack/resolve.ts:4055 move (any_number from hand to library_bottom) | see left | With "any number of cards from your hand on the bottom", the order in which they were tapped decides the order in the library, and the question does not say so. | fixed: inPickOrder | rule 401.4, 101.4; played: Tapped Bear, Dragon: Dragon at the very bottom; tapped Dragon, Bear: Bear at the very bottom. The question says nothing of it. |
| stack/resolve.ts:4418 dig + castOne | see left | When a look at the top cards also offers to cast one, the order the player gives for the rest is asked and then ignored. | fixed: dig, `away` | rule 608.2c, 401.4; played: Answer Ox, Dragon, Bear, Bolt; the library bottom reads Bolt, Bear, Dragon, Ox. |
| stack/resolve.ts:2238 attackWhom, used by toBattlefield (2294) and join_attack (5068) | see left | Several permanents that enter attacking share one question about whom they attack. | fixed: attackWhomEach | rule 508.4; played: One question; both attack the same player. |
| stack/resolve.ts:2961 impossible, 3001 nothingFor | see left | "You may discard / sacrifice two … If you do" is offered, and paid out, when the player has only one; "you may mill N" is offered with a smaller library. | fixed: impossible, cantDo | rule 608.2d, 701.17b; played: One card in hand: asked, discards it and draws three. One creature: sacrificed, two cards drawn. |
| stack/resolve.ts choose_one (options not passed through impossible) | see left | Among the options offered inside "you may", one that cannot be done is still offered. | fixed: cantDo in choose_one | rule 608.2d; played: With one card in hand "discard 2 cards" is offered. |
| stack/resolve.ts:5494 choose (quantifier replaced by 'chosen') | see left | "Chooses up to two …" must be exactly two (and with fewer creatures is not asked), so a player cannot choose fewer. | fixed: choose keeps the quantifier | rule 608.2c, 608.2d; played: The question is 2..2. |
| stack/resolve.ts fits (notThat) with engine/objects.ts:261 thatIid | see left | The creatures just chosen are sacrificed or destroyed with "the rest". | fixed: leftOutNow, fitsSpec | rule 608.2c; played: Two chosen, all sacrificed; two chosen, all destroyed. |
| stack/resolve.ts:5208 move_counters (counter 'any' with a number) | see left | "Move a counter" from a permanent with several kinds moves one of each kind, without asking. | fixed: pickCounters | rule 122.5, 608.2d; played: +1/+1 and shield both moved. |
| engine/live.ts:3671-3678 payCosts remove_counters; stack/resolve.ts:5161 remove_counters | see left | Removing N counters of any kind takes them all from one kind and one permanent: a cost that could be paid by mixing is refused, and an effect removes fewer. | fixed: pickCounters, enoughOf | rule 122.1, 118.3, 601.2h; played: Costs refused ("nothing has 3 counters", "not 2 of one kind"); the effect removed 1 of 2. |
| engine/keywordActions.ts:200 populate | see left | Populate does not offer a token made earlier by the same spell: with no other token it does nothing, with one it copies that one unasked. | fixed: populate, madeNow | rule 701.36a, 608.2c; played: One Centaur; with a Bear token on the table, a second Bear. |
| engine/replace.ts:827-850 destination (early returns) | see left | An "exile it instead" from a finality counter or from a spell is applied without asking when another effect also replaces the move with a different result. | left to the structure class | rule 616.1, 616.1e; played: Plain exile, no question, with an effect in play that exiles with a counter and lets its controller play the card. |
| engine/run.ts:393 umbraArmor (and 278 armors[0]) | see left | With two Auras that would each be destroyed instead, the engine takes the first. | left to the structure class | rule 616.1, 702.89a; played: The first attached is destroyed, no question. |
| engine/replace.ts:706 draw options | see left | Two draw replacements from cards with the same name are offered with the same words. | fixed: sourceLabels | rule 616.1; played: Options "Notion Thief" and "Notion Thief". |
| stack/resolve.ts:4634 cast_free its_owner | see left | When a player may cast several of their own exiled cards, the order is fixed by the engine. | fixed: cast_free per owner | rule 608.2g, 101.4; played: Asked yes or no for the Bear, then for the Ox. |
| engine/mana.ts:497 bestYield, engine/live.ts:2070 flushFlex | see left | Mana of any one colour that is left over after paying gets a colour chosen by the engine, with no question and no note. | fixed: leftoverWays in flushFlex | rule 106.1b, 605.3; played: A {2} spell paid with a source of three of one colour leaves {W} floating. |
| stack/resolve.ts players() | see left | returns living players and opponents from the active player on | safe | played: edicts, tempting offers, types |
| stack/resolve.ts objects() | see left | choice of the player for "a", "chosen", "up to" | safe | asks above the number needed; a single card is forced (told: fixed: tellForced) |
| stack/resolve.ts sacrifice_rest, piles, search_library, reveal_until, copy_spell targets, amass, blight, connive, explore, venture, cascade, proliferate | see left | ask or hold one possibility | safe | read |
| stack/resolve.ts move of several targets to a library | see left | asks the order | safe | played: Bow of Nylea, Reinforcements (B4, B10); Brainstorm says how the order is taken (B7) |
| stack/resolve.ts move_counters any number, remove_counters any number | see left | asks a number for each kind | safe | played: Slippery Bogbonder, Forgotten Ancient, Rhys (C2, I1, J2) |
| stack/resolve.ts cast_free for the controller | see left | order of several free casts is asked | safe | played: Etali (H2) |
| stack/resolve.ts tokens that enter attacking | see left | each may attack another player | safe | played: Anim Pakal (E5) |
| stack/resolve.ts unless_pays over several cards | see left | says how the order on the library is taken | safe | played: Sylvan Library (J1) |
| stack/resolve.ts "may tap two" with one creature | see left | not offered | safe | played: Kitt Kanto (D1) |
| engine/live.ts pushTriggers | see left | order of simultaneous triggers | safe | asked unless they do the same with the same objects and numbers |
| engine/live.ts askTargets, playerTargets, choosePlayer | see left | one legal required target of a trigger, or one player, is taken unasked | safe | no other legal choice exists (601.2c, 603.3d) |
| engine/live.ts askAttackers, askBlockers, askDamage | see left | questions of combat; engine sets a legal declaration after three illegal answers, and says so | safe | read; defenders in turn order (802.4) |
| engine/live.ts payCosts | see left | costs asked when more than needed | safe | read, except counters: fixed: pickCounters, enoughOf |
| engine/live.ts resolveTop, casts and bottomRandom | see left | casts in the order picked; random bottom recorded | safe | read 4600-4748; the part before was not read: unsure |
| engine/run.ts 958 timestamps | see left | order asked when it can be felt | safe | read with entryOrder.ts; effects taking control are left in the order they came, by its own comment: unsure |
| engine/replace.ts ordered, plusTokens, destination (two standing effects) | see left | affected player orders replacements | safe | played G2, G5, M4; options with the same label for two sources of one player do the same thing |
| engine/replace.ts mill | see left | replacements on a mill applied in table order | safe | the engine only knows "that many plus N", and sums commute (G1); a doubling one is not known to it at all |
| engine/replace.ts 634 madness | see left | exile for madness wins over another exile without a question | dispute | 616.1 gives the discarding player the choice; but a card not cast then goes to the graveyard and the other effect applies there (played G3), so choosing the other effect first never gives that player more. Reading A: still must be asked. Reading B: an indifferent choice |
| engine/turn.ts cleanup | see left | discard to hand size | safe | asked, exact number |
| engine/restrictions.ts untapStep | see left | untaps everything that can | safe | "may choose not to untap" and "no more than one" exist on no deck card and no record was found; not played: unsure for others |
| stack/resolve.ts reveal a card from hand, no quality named | see left | minimum seems to be 0 | unsure | the card made for it was not understood by the reader, so not seen |
| stack/resolve.ts choose by `me` for "each player exiles / returns one they control" | see left | who chooses | unsure | the reader leaves that sentence by hand, so not seen (K14) |
| stack/resolve.ts its_controller with several objects | see left | uses the first object | unsure | not played |
| engine/live.ts paid casts of split cards and adventures inside a resolution | see left | face chosen | unsure | cast (2485-3226) was read only at the matching lines |

## Every matching line, grouped

| file | lines | count | verdict | why |
|---|---|---|---|---|
| stack/resolve.ts | 2242, 2246, 2248 | 3 | fixed: attackWhomEach | in the block of that fault |
| stack/resolve.ts | 2962, 2972, 2973, 2987, 2994 | 5 | fixed: impossible, cantDo | in the block of that fault |
| stack/resolve.ts | 5496 | 1 | fixed: choose keeps the quantifier, fixed: leftOutNow, fitsSpec | in the block of that fault |
| stack/resolve.ts | 5219 | 1 | fixed: pickCounters | in the block of that fault |
| stack/resolve.ts | 5167, 5169 | 2 | fixed: pickCounters, enoughOf | in the block of that fault |
| stack/resolve.ts | 4631, 4638, 4648 | 3 | fixed: cast_free per owner | in the block of that fault |
| stack/resolve.ts | 1762 | 1 | fixed: players() | in the block of that fault |
| stack/resolve.ts | 4407, 4409 | 2 | fixed: dig, `away` | in the block of that fault |
| stack/resolve.ts | 214, 223, 349, 350, 360, 1595, 1716, 1905, 2133, 2273, 2859, 3152, 3593, 3847, 3869, 4144, 4145, 4172, 4178, 4190, 4203, 4213, 4236, 4288, 4289, 4290, 4781, 4801, 4895, 5358, 5389, 5565 | 32 | safe | the list was just checked to hold one |
| stack/resolve.ts | 518, 967, 1006, 1012, 2203, 3529, 4660, 5108 | 8 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| stack/resolve.ts | 810, 1451, 1627, 1882, 2373, 3075, 3306, 3470, 3712, 3716, 3777, 3866, 4140, 4197, 4824, 4835, 4845, 4999, 5677 | 19 | safe | lookup by id, by name or by the only ability of its kind |
| stack/resolve.ts | 1234, 1514, 1684, 1686, 1720, 1744, 1747, 1766, 1797, 1802, 1869, 1896, 1900, 1946, 1947, 1953, 1954, 1955, 1956, 1957, 1973, 2006, 2023, 2126, 2150, 2185, 2322, 2324, 2325, 2730, 2739, 2747, 2758, 2789, 2893, 2932, 3055, 3089, 3108, 3114, 3160, 3168, 3206, 3234, 3235, 3274, 3434, 3496, 3559, 3602, 3632, 3792, 3795, 3857, 3865, 3925, 3959, 3988, 4032, 4080, 4097, 4098, 4183, 4185, 4188, 4193, 4194, 4209, 4214, 4217, 4218, 4219, 4220, 4222, 4226, 4242, 4248, 4321, 4350, 4352, 4357, 4370, 4373, 4377, 4390, 4391, 4447, 4517, 4555, 4565, 4567, 4588, 4613, 4619, 4682, 4729, 4741, 4747, 4749, 4750, 4756, 4757, 4764, 4768, 4769, 4771, 4784, 4798, 4804, 4805, 4822, 4829, 4865, 4869, 4942, 5041, 5133, 5135, 5191, 5200, 5231, 5307, 5348, 5367, 5371, 5377, 5383, 5390, 5401, 5408, 5423, 5448, 5455, 5487, 5517, 5521, 5533, 5590, 5591, 5593, 5594, 5595, 5596, 5603, 5608, 5610, 5612, 5618, 5631, 5633, 5686, 5703, 5704, 5706 | 154 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| stack/resolve.ts | 1361, 1410, 1423, 1498, 1669, 2123, 2149, 2183, 2321, 2326, 2359, 2729, 2746, 2756, 2799, 2860, 3106, 3221, 3262, 3272, 3365, 3432, 3767, 3822, 3863, 3932, 3951, 3981, 4049, 4066, 4101, 4238, 4295, 4347, 4351, 4375, 4441, 4456, 4525, 4540, 4553, 4598, 4611, 4629, 4666, 4670, 4708, 4727, 4762, 5025, 5033, 5043, 5152, 5251, 5369, 5381, 5420, 5443, 5451, 5466, 5478, 5509, 5519, 5531, 5684, 5713 | 66 | safe | asks the player; what comes back is checked by fits/answerProblem before it gets here |
| stack/resolve.ts | 85, 213, 252, 270, 318, 365, 519, 526, 829, 1078, 1169, 1173, 1180, 1181, 2596, 2604, 2644, 2645, 2649, 2651 | 20 | unsure | only the matching line was seen, the function around it was not read |
| stack/resolve.ts | 2541 | 1 | unsure | a question whose surrounding function was seen only at the matching line |
| engine/live.ts | 3671, 3678 | 2 | fixed: pickCounters, enoughOf | in the block of that fault |
| engine/live.ts | 2080 | 1 | fixed: leftoverWays in flushFlex | in the block of that fault |
| engine/live.ts | 563, 2617, 3360, 3445, 3634, 4570, 5182, 5197, 6076 | 9 | safe | the list was just checked to hold one |
| engine/live.ts | 667, 779, 1117, 1148, 1194, 1200, 1204, 1226, 1250, 1306, 1355, 1359, 1478, 1486, 1519, 1618, 1622, 1710, 1731, 1812, 1829, 1890, 2295, 2316, 2338, 2353, 2383, 2516, 2669, 2681, 2714, 2723, 2760, 2819, 2831, 2898, 2917, 2936, 2999, 3227, 3880, 3893, 3921, 3986, 3987, 4031, 4124, 4128, 4341, 4400, 4649, 4686, 4741, 5004, 5196, 5235, 5248, 5276, 5544, 5704, 5716, 5929, 6175, 6220 | 64 | safe | lookup by id, by name or by the only ability of its kind |
| engine/live.ts | 1240, 1279, 1299, 1409, 1444, 1461, 1464, 1505, 1509, 1510, 1917, 1918, 3571, 3575, 3651, 3687, 3726, 3737, 3800, 3826, 4681, 4723, 5180, 5223, 5317, 5346, 5365, 5376, 5425, 5428 | 30 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/live.ts | 1263, 1317, 1393, 1449, 1463, 1504, 1508, 2006, 2014, 3562, 3574, 3611, 3653, 3735, 3767, 3777, 3799, 3825, 4186, 4722, 4778, 4789, 4796, 5194, 5202, 5211, 5218, 5254, 5341, 5349, 5375, 5379, 5433, 5451 | 34 | safe | asks the player; what comes back is checked by fits/answerProblem before it gets here |
| engine/live.ts | 1658, 1937, 2179, 2503, 2505, 2508, 2638, 2644, 2664, 2729, 2793, 2981, 3335, 3796, 4035, 4489, 4529, 5571, 6228 | 19 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/live.ts | 422, 537, 683, 780, 919, 1004, 1005, 1041, 1059, 1170, 1188, 1189, 1357, 1615, 1699, 1844, 2193, 2226, 2448, 2498, 2507, 2593, 2597, 2598, 2610, 2612, 2623, 2696, 2732, 2740, 2840, 2851, 2876, 2988, 3038, 3128, 3210, 3220, 3341, 3371, 3881, 3957, 3960, 3963, 4057, 4059, 4283, 4434, 4453, 4466, 4467, 4527, 4538, 4576, 4814, 5522, 5534, 5535, 5617, 5641, 5819, 5820, 5997, 6003, 6006, 6165, 6166, 6224 | 68 | unsure | only the matching line was seen, the function around it was not read |
| engine/live.ts | 674, 682, 705, 783, 1003, 1216, 1617, 1788, 2198, 2215, 2497, 2619, 2682, 2693, 2710, 2718, 2719, 2731, 2739, 2748, 2782, 2797, 2810, 2839, 2863, 2897, 2916, 3037, 3150, 3413, 3446, 3906, 3914, 3929, 4387 | 35 | unsure | a question whose surrounding function was seen only at the matching line |
| engine/run.ts | 278, 279, 280, 393 | 4 | left to the structure class | in the block of that fault |
| engine/run.ts | 1126, 1131, 1132, 1139 | 4 | fixed: run.ts, `before` | in the block of that fault |
| engine/run.ts | 89, 178, 943, 1076, 1080, 1105, 1107, 1109 | 8 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/run.ts | 334, 910, 1046 | 3 | safe | lookup by id, by name or by the only ability of its kind |
| engine/run.ts | 350, 354, 958, 963, 975 | 5 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/run.ts | 353, 964 | 2 | safe | asks the player; what comes back is checked by fits/answerProblem before it gets here |
| engine/run.ts | 635, 768, 1178 | 3 | safe | the list was just checked to hold one |
| engine/run.ts | 136, 163, 462, 489, 692, 696 | 6 | unsure | only the matching line was seen, the function around it was not read |
| engine/replace.ts | 703, 707, 709 | 3 | fixed: sourceLabels | in the block of that fault |
| engine/replace.ts | 50, 650, 698, 785, 786, 787 | 6 | safe | the list was just checked to hold one |
| engine/replace.ts | 145, 164, 180, 181, 193, 195, 197, 318, 330, 335, 336, 367, 393, 428, 621, 657, 667, 799, 870, 890, 965, 966 | 22 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/replace.ts | 196, 340, 742, 753, 797, 820, 896, 964 | 8 | safe | asks the player; what comes back is checked by fits/answerProblem before it gets here |
| engine/replace.ts | 841 | 1 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/replace.ts | 987, 1024, 1032 | 3 | safe | lookup by id, by name or by the only ability of its kind |
| engine/replace.ts | 991, 1093, 1125, 1171, 1256 | 5 | unsure | only the matching line was seen, the function around it was not read |
| engine/replace.ts | 993, 1038, 1078, 1086, 1092, 1099, 1123, 1169, 1254 | 9 | unsure | a question whose surrounding function was seen only at the matching line |
| engine/combat.ts | 54, 215, 600, 654 | 4 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/combat.ts | 152, 153, 231, 465 | 4 | safe | lookup by id, by name or by the only ability of its kind |
| engine/combat.ts | 196 | 1 | safe | the list was just checked to hold one |
| engine/combat.ts | 107, 288, 340, 356, 363, 395, 468, 711, 745, 931, 1109, 1149, 1262, 1278 | 14 | unsure | only the matching line was seen, the function around it was not read |
| engine/combat.ts | 1296 | 1 | unsure | a question whose surrounding function was seen only at the matching line |
| engine/restrictions.ts | 148, 151, 467, 469 | 4 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/restrictions.ts | 291 | 1 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/restrictions.ts | 604, 678 | 2 | safe | lookup by id, by name or by the only ability of its kind |
| engine/restrictions.ts | 241, 256, 261, 462, 465, 627 | 6 | unsure | only the matching line was seen, the function around it was not read |
| engine/conditions.ts | 67, 72, 345, 525 | 4 | safe | lookup by id, by name or by the only ability of its kind |
| engine/conditions.ts | 262 | 1 | safe | the list was just checked to hold one |
| engine/conditions.ts | 411, 413 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/conditions.ts | 111, 256, 488, 491 | 4 | unsure | only the matching line was seen, the function around it was not read |
| engine/costs.ts | 106, 107, 109, 158, 209, 407 | 6 | safe | lookup by id, by name or by the only ability of its kind |
| engine/costs.ts | 160 | 1 | safe | the list was just checked to hold one |
| engine/costs.ts | 230 | 1 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/costs.ts | 73, 228, 386, 389 | 4 | unsure | only the matching line was seen, the function around it was not read |
| engine/altCosts.ts | 88, 96, 105, 166, 264, 341 | 6 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/altCosts.ts | 133, 343, 348 | 3 | safe | lookup by id, by name or by the only ability of its kind |
| engine/characteristics.ts | 421 | 1 | safe | lookup by id, by name or by the only ability of its kind |
| engine/characteristics.ts | 805, 896 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/characteristics.ts | 220, 221, 380, 390, 518, 606, 663, 739, 763 | 9 | unsure | only the matching line was seen, the function around it was not read |
| engine/statics.ts | 177, 321 | 2 | unsure | only the matching line was seen, the function around it was not read |
| engine/objects.ts | 515, 516 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/keywordActions.ts | 205, 207, 209 | 3 | fixed: populate, madeNow | in the block of that fault |
| engine/keywordActions.ts | 31, 92 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/keywordActions.ts | 51, 114, 129, 155, 157, 161, 267, 272, 328, 355, 412, 416, 436, 461, 467, 471, 490, 494, 529, 533, 670, 684, 694, 725, 736, 742, 746, 748, 752 | 29 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/keywordActions.ts | 55, 127, 138, 159, 270, 353, 414, 445, 469, 492, 531, 655, 678, 704, 727, 738, 750 | 17 | safe | asks the player; what comes back is checked by fits/answerProblem before it gets here |
| engine/keywordActions.ts | 98, 614, 723 | 3 | safe | lookup by id, by name or by the only ability of its kind |
| engine/keywordActions.ts | 268 | 1 | safe | the list was just checked to hold one |
| engine/keywordAbilities.ts | 447, 478 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/keywordAbilities.ts | 728, 771 | 2 | safe | the list was just checked to hold one |
| engine/keywordAbilities.ts | 740, 762, 838, 867 | 4 | safe | asks the player; what comes back is checked by fits/answerProblem before it gets here |
| engine/keywordAbilities.ts | 742 | 1 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/keywordAbilities.ts | 49, 380, 398, 400, 404, 458, 640 | 7 | unsure | only the matching line was seen, the function around it was not read |
| engine/keywordAbilities.ts | 533, 567 | 2 | unsure | a question whose surrounding function was seen only at the matching line |
| engine/faceDown.ts | 22, 24 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/halves.ts | 64, 72, 76, 107, 124, 176, 197, 198 | 8 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/halves.ts | 33, 58, 191, 208, 210 | 5 | unsure | only the matching line was seen, the function around it was not read |
| engine/turn.ts | 278 | 1 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/entryOrder.ts | 78 | 1 | safe | function read: a list of one, a value checked by the question before it, an order with no effect on the result, or a words-only use |
| engine/drawInstead.ts | 19, 21 | 2 | safe | the list was just checked to hold one |
| engine/drawInstead.ts | 46, 47 | 2 | unsure | only the matching line was seen, the function around it was not read |
| engine/mana.ts | 504, 512 | 2 | fixed: leftoverWays in flushFlex | in the block of that fault |
| engine/mana.ts | 470, 475, 476, 477, 520, 531 | 6 | safe | the list was just checked to hold one |
| engine/mana.ts | 256, 259, 287, 300, 336, 357, 376, 411, 454, 519, 540, 551, 555, 613, 648 | 15 | unsure | only the matching line was seen, the function around it was not read |
| engine/manaSources.ts | 44, 111 | 2 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/manaSources.ts | 70, 110 | 2 | safe | the list was just checked to hold one |
| engine/manaSources.ts | 150, 155, 181 | 3 | unsure | only the matching line was seen, the function around it was not read |
| engine/manaBoost.ts | 54, 225, 237, 339 | 4 | safe | the list was just checked to hold one |
| engine/manaBoost.ts | 183 | 1 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| engine/manaBoost.ts | 238, 240, 242, 354, 371 | 5 | unsure | only the matching line was seen, the function around it was not read |
| stack/triggers.ts | 287, 293, 461 | 3 | safe | reads the front face, the printed type line or a word of a text: nobody chooses it |
| stack/triggers.ts | 816 | 1 | safe | the list was just checked to hold one |
| stack/triggers.ts | 868 | 1 | safe | lookup by id, by name or by the only ability of its kind |
| stack/triggers.ts | 585 | 1 | unsure | only the matching line was seen, the function around it was not read |
| stack/stack.ts | 356, 468 | 2 | safe | lookup by id, by name or by the only ability of its kind |
| stack/stack.ts | 251, 259 | 2 | unsure | only the matching line was seen, the function around it was not read |
| stack/words.ts | 747 | 1 | safe | the list was just checked to hold one |
| stack/words.ts | 11, 178, 503, 533, 656, 856, 1011, 1016, 1017 | 9 | unsure | only the matching line was seen, the function around it was not read |
| state/overlay.ts | 847 | 1 | safe | the list was just checked to hold one |
| state/overlay.ts | 571, 582, 843, 886 | 4 | unsure | only the matching line was seen, the function around it was not read |
| sba/commander.ts | 353 | 1 | safe | the list was just checked to hold one |
| sba/commander.ts | 133, 411 | 2 | unsure | only the matching line was seen, the function around it was not read |

Totals by line: fault 37, safe 641, unsure 241.

