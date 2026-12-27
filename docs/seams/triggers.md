# Triggers: what was repaired

Branch `claude/seams-triggers`, tip `80d1a149` (local, not pushed), merged with `claude/engine-seams-dd5212` at `49e34265`.
All tests named here are in `__tests__/unit/rules/seamTriggers.test.ts` unless another file is named. Line numbers in the site list are those of the sweep (before the repair).

Commits:
- `0f0f84c5`: a trigger counts its batch, its copies and its "that many" once (rules/stack/triggers.ts, rules/engine/run.ts, live.ts)
- `91121520`: one waiting list for triggers, flushed once before anyone gets priority. **This is the commit that changes `pushTriggers`.**
- `867eb292`: tests, the invariant check, a resolution given up on
- `d6fd9eda`: merge with the hotfix (`waiting` / `keepHeld` of the hotfix kept, its `releaseHeldTriggers` and `takeHeld` folded into `putWaiting`)
- `80d1a149`: merge with "what an object is now"; "when that mana is spent" for face-down and prepare spells

## Faults (19 repaired, 0 disputed, 0 open)
| # | commit | where | test |
|---|---|---|---|
| 1 | 91121520 | live.ts `gather` / `putWaiting` around cast, castPrepared, activate | "casting and becoming a target …" (2), "an activated ability and its target", "ninjutsu …"; castPrepared's own order by reading only |
| 2 | 91121520 | `putWaiting` waits while targets are pending | "the wards that the targets of two triggers set off …" |
| 3 | 91121520 | `checkState` runs inside the same gathering | "a state trigger and the trigger of the same event" |
| 4 | 91121520 | nextStep calls `checkState` | "a state trigger goes on the stack after combat damage, once"; invariant in rules/scripts/invariants/priority.ts |
| 5 | 91121520 | finished Sagas go before the flush | "a finished Saga leaves before …", "the same with the other trigger an opponent's" |
| 6 | 91121520 | resolveTop gathers | "a payment while something resolves …", "a countered card …", "a copied spell …", "a spell cast while another resolves …" |
| 7 | 91121520 | activate / resolveNow gather | "a mana ability used by hand …" |
| 8 | 91121520 | nextStep gathers | "what a cost to attack set off …" |
| 9 | 0f0f84c5 | `additionalTimes` per source, over the whole batch | "one or more: what covers any object of the batch …" |
| 10 | 0f0f84c5 | `timesOnBoard` in paidEntry | "offspring, squad and evoke …" |
| 11 | 0f0f84c5 | `timesOnBoard` in ward | "ward too" |
| 12 | 0f0f84c5 | `counts` per kind of counter | "that many counts the counters of the kind it names" |
| 13 | 0f0f84c5 | `lastWas` in applyTableEvents | "permanents destroyed together …" |
| 14 | 0f0f84c5 | `boardAfter` for the intervening if | "an intervening if …" |
| 15 | 91121520 | identical triggers compare their player | "triggers for two different players …" |
| 16 | 0f0f84c5 | delayed triggers use `batchIn` | "one or more of a delayed trigger" |
| 17 | 0f0f84c5 | the half of an either-or that happened | "one or more within an either-or event" |
| 18 | 0f0f84c5 | `batchIn` keys by player | "an opponent … one or more" |
| 19 | 91121520 | a required player target that isn't there removes it | "a trigger that has to target a player and can't is removed" |

Rulings of the lead: DISPUTE-1 repaired (0f0f84c5, `soFar`; "for the first time each turn …" and its 400.7 counterpart). DISPUTE-2: no repair.

Closing the class: "there is one way for a trigger to the stack" (a source check: only `putWaiting` calls `putOnStack`), and `rules/scripts/invariants/priority.ts` (nothing waits, and no state trigger is missed, while a player has priority).

## What could drop something that already triggered
| place | verdict |
|---|---|
| `pushTriggers` returned early and kept only `triggered` | fixed (91121520, and the hotfix); heldTriggers.test.ts, and storm / replicate / conspire / mana spent here |
| between steps, while targets are asked | fixed: `snap.waiting` |
| a resolution given up on (`stuckStep`) dropped `pending.held` | fixed (867eb292): "a resolution given up on …"; `resume` puts them on the stack |
| mana with "when that mana is spent": castFaceDown and castPrepared threw away what `payMana` returned | fixed (80d1a149, `spentRiders`): "… and a spell cast face down", "… and the copy of a prepare spell" |
| a player leaves while triggers wait | theirs go (800.4a), the others' stay: 2 tests (another player; the caster) |
| a move by hand during the target question | what it sets off waits with the rest: 2 tests (also when it removes the source of a waiting one, 113.7a) |
| paidAnswer, manaWhileAsked, giftHeld (`splice`) | safe: passed on through `held` |
| `snap.held` (untap step) | safe: kept until upkeep (502.4) |
| holdSba, midResolution, settleHeldSba | safe: the list stays, only the flush waits |
| `releasing` | gone with the hotfix |
| cancel, reask, item gone, by hand | safe: the question's `held` is kept or settled; a spell taken back drops its own (734.1) |
| game over | safe |
| an effect ends the turn while triggers wait (723.1a) | not tested |

Open:
- run.ts:688, a one-shot delayed trigger with several simultaneous events: its controller should choose which (603.7b). No record has it.
- castFaceDown and castPrepared still ignore the other things mana can give a spell (can't be countered, keywords, enters with counters: `gives` of `payMana`). Seen while repairing, not a trigger, left.

## Checks
The lead branch moved on after 49e34265 (15b81e7b and before, the structure merge among it): that is not merged here nor tested together.

- The 41 tests on the code before the repair (94177175): 37 fail; storm, replicate, "when that mana is spent to cast a spell" and the 400.7 case passed already. The face-down and prepare tests also fail on this branch just before `spentRiders`.
- Scenes: before any repair 244 of 342, then 246. After the merge 275 of 343 against 273 on the lead tip 49e34265: S-ST-14 and S-TR-05 repaired, none worse. Suite 09: only S-ST-18 fails, as before.
- tsc: no error more than the lead tip.
- jest rules: 4168 passed, 28 failed. 27 of them fail on the lead tip too (seamScenes, matrix, clauseWords, playCouncilWords, replayLibrary); the one more is four-6018 below.

## Recorded games that changed against the lead tip (not re-recorded; all get back on course)
| game | why |
|---|---|
| four-6016 (lines 148, 248) | a cast trigger goes on the stack once the spell has its target, not before (601.2i, 603.3b) |
| four-6018 (line 256) | only the order of a library just shuffled |
| two-5031 (line 171) | only the order of a library just shuffled |
| scenes judgesTriggers-1, -2 | a ward goes on the stack once all the spell's targets are chosen, not after the first; two of them are ordered by their controller |
| scenes judgesTriggers-22, -23, -26, judgesKeywordsConform-1, liveTriggers-3 | already different on the lead tip in something out of sight; now also the cast trigger that waits for the target |

## Sites
| live.ts:675, 676, 684 | openingHands | cards starting in play | 3 | safe, not played | settles through settleWith; nothing has priority before the game starts |
| live.ts:750 | settleCosts | costs, holds checks | 1 | safe | triggers held until the next flush (T31, T41) |
| live.ts:756 | settleHeldSba | releases what was held | 1 | safe | one flush with the held ones (T31) |
| live.ts:805-830 | paidEntry | evoke, offspring, squad | 3 | fixed (FAULT-10) | bypasses detection |
| live.ts:810 | paidEntry | gift of a permanent | 1 | fixed | same function as evoke, offspring and squad (timesOnBoard) |
| live.ts:888 | settleWith | main push | 1 | safe | one batch, APNAP (T45, T25) |
| live.ts:889, 977 | sacrificeFinishedSagas | Saga leaves | 2 | fixed (FAULT-5) | after the push |
| live.ts:889, 1009 | checkBattles | battle leaves | 2 | guarded by `gather` | what a battle leaving triggers waits with the rest; `triggerOf` sees waiting triggers |
| live.ts:893-894 | settleWith | state triggers | 1 | fixed (FAULT-3) | second push |
| live.ts:896, 935, 4875 | runPendingThen | what prevention does afterwards | 3 | guarded by `gather` | joins the same batch |
| live.ts:1107, 1129 | fire | detect and push | 2 | safe | itself one batch; callers judged on their own lines |
| live.ts:1120-1130 | targeted | ward + becomes the target | 1 | fixed (FAULT-1) | a batch of its own (FAULT-2 for triggers) |
| live.ts:1222-1290 | pushTriggers | order and push | 1 | safe | asks when they differ (T38, T41, T44, T45) |
| live.ts:1287 | pushTriggers | player slots | 1 | fixed (FAULT-19) | empty choice accepted |
| live.ts:1312-1316 | pushTriggers | are they identical | 1 | fixed (FAULT-15) | that player not compared |
| live.ts:1329 | pushTriggers | triggers on an ability triggering | 1 | safe | second part of 603.3b, by reading |
| live.ts:1483 | choose modes | targets after modes | 1 | guarded by `gather` | `targeted` only adds to the list |
| live.ts:1583-1590 | ward | ward trigger | 1 | fixed (FAULT-11) | never doubled |
| live.ts:1641-1642 | ninjutsu | returned + activated | 2 | fixed (FAULT-1) | two pushes (T43) |
| live.ts:1905 | askNextTargets | Saga after a trigger was removed | 1 | safe | by reading: skipped only while checks are held, then done by settleHeldSba |
| live.ts:1918, 4141 | askNextTargets / answer | ward of a trigger's target | 2 | fixed (FAULT-2) | one by one |
| live.ts:2105 | payMana | mana heard | 1 | safe | under paying: held |
| live.ts:2149, 2157-2162 | tapSources / releaseHeldTriggers | payment costs; release | 2 | safe | held, joined with the next push (T41) |
| live.ts:2203 | payMana | life paid | 1 | safe | settleCosts |
| live.ts:2475-2480 | mana spent riders | when that mana is spent | 2 | safe | under paying, by reading |
| live.ts:2923, 3121, 3130, 3286, 3287 | cast / castFaceDown | flip, library to exile, marker | 5 | safe | bookkeeping before the cast; nothing in the records listens |
| live.ts:3125, 3156, 3169 | cast | life, reflexive, other costs | 3 | safe | held, joined at 3218 (T31) |
| live.ts:3172, 3175, 3177 | cast | storm, replicate, conspire | 3 | safe | kept in alsoTriggered, joined at 3218; a spell is no permanent, so permanent doublers do not cover it |
| live.ts:3218-3221 | cast | cast triggers, then targets | 2 | fixed (FAULT-1) | two pushes (T1, T2) |
| live.ts:3302 | castFaceDown | cast triggers | 1 | safe | no targets: one push |
| live.ts:3326, 3332 | castPrepared | costs, marker | 2 | safe | held / nothing listens |
| live.ts:3339-3343 | castPrepared | cast triggers, then targets | 2 | fixed | same as FAULT-1; by reading |
| live.ts:3357, 3375, 3391 | by hand | pump, exile top, allow | 3 | safe | one settle each |
| live.ts:3417, 3423 | turnFaceUp | cost, turned up | 2 | safe | cost held, joined, by reading |
| live.ts:3459 | unlock | door opened | 1 | safe | one settle after held mana |
| live.ts:3831 | payCosts | saddled | 1 | safe | fired while paying, by reading |
| live.ts:3872, 3885, 3897, 3898 | foretell, suspend, plot | special actions | 4 | safe | one settle after held mana; 3898 is a permission only |
| live.ts:3997, 4010, 4318 | activate / resolveNow | mana ability by hand | 3 | fixed (FAULT-7) | separate pushes |
| live.ts:4018-4020 | activate | costs, activated, targets | 3 | fixed (FAULT-1) | two pushes when no checks are held (T32b); also with a Treasure payment (T32) |
| live.ts:4050 | play land | land enters | 1 | safe | one settle (T45) |
| live.ts:4165-4169, 4225-4230, 4344 | answer / payWhileResolving | payment inside a resolution | 3 | safe | only collects, pushed at 4697 |
| live.ts:4330 | dealBack | damage dealt back | 1 | guarded by `gather` | joins the resolution's batch |
| live.ts:4372-4375 | resolveTop | gift | 1 | safe | only collects, pushed at 4697 |
| live.ts:4412 | resolveTop | targets of copies | 1 | guarded by `gather` | joins the resolution's batch |
| live.ts:4501 | resolveTop | when you do | 1 | safe | reflexive, joined in 4504; doublers do not apply to it |
| live.ts:4504 | resolveTop | main settle | 1 | safe | one push; the others around it are FAULT-6 |
| live.ts:4552, 4656, 4697, 4715, 4726 | resolveTop | copied, countered card, gift/payment, cast or land meanwhile | 5 | fixed (FAULT-6) | own pushes (land 4715/4726 by reading, the others played) |
| live.ts:4633 | resolveTop | blitz draw | 1 | safe | a granted ability: detected as usual |
| live.ts:4627, 4637 | resolveTop | dash, blitz end step | 2 | safe | delayed triggers, detected with the step |
| live.ts:4643 | resolveTop | retargeted | 1 | guarded by `gather` | joins the resolution's batch |
| live.ts:4658, 4694, 4742 | resolveTop | shuffle, bottom of library | 3 | safe | nothing in the records listens |
| live.ts:4685, 4739 | resolveTop | otherwise to hand | 2 | guarded by `gather` | joins the resolution's batch |
| live.ts:4865-4873 | nextStep | triggers of the step | 1 | safe | one push with untap-step ones and miracles (T38, T44) |
| live.ts:4858-4873 | nextStep | attack costs | 1 | fixed (FAULT-8) | held ones not joined |
| live.ts:4873 | nextStep | state triggers | 1 | fixed (FAULT-4) | never looked for |
| live.ts:5070, 5867-5868 | skipIdle / runStep | release | 3 | safe | one flush |
| live.ts:5565 | giveGift | gift | 1 | safe | pushed through 4697, see FAULT-6 |
| live.ts:5855 | activate many | one after another | 1 | safe | each is an ability of its own, put on the stack by itself; mana abilities follow FAULT-7 |
| live.ts:6259, 6265 | settleManual / settleByHand | moves by hand | 2 | safe | one settle each |
| triggers.ts:589 | contextOf | that many counters | 1 | fixed (FAULT-12) | all kinds counted |
| triggers.ts:618, 701 | detectTriggers | which events look back | 1 | safe | leaves, dies, sacrifice covered; the missing kinds of 603.10 (phases out, unattached, loses control, countered, player loses) have no event in the records |
| triggers.ts:632, 839 | additionalTimes | doublers | 1 | fixed (FAULT-9) | first object only |
| triggers.ts:796 | detectTriggers | one or more | 1 | fixed (FAULT-17) | not seen inside any_of |
| triggers.ts:794 | detectTriggers | one batch per | 1 | fixed (FAULT-18) | players merged |
| triggers.ts:803-808 | detectTriggers | first time each turn | 1 | fixed | ruled by the lead: counts the whole turn |
| triggers.ts:810-816 | detectTriggers | only once each turn; may once | 2 | safe | by reading |
| triggers.ts:818 | detectTriggers | intervening if | 1 | fixed (FAULT-14) | table at the end of the resolution |
| triggers.ts:823-836 | detectTriggers | damage added up; them | 2 | safe | T21b, T8 give one trigger per batch |
| triggers.ts:dealt_damage / loses_life | detectTriggers | simultaneous combat damage | 1 | safe | ruled by the lead: one loss per source |
| run.ts:619 | stateTriggers | detection | 1 | safe | T16c; where it is called is FAULT-3 and 4 |
| run.ts:641-714 | detectAndRemember / settle | last known information | 1 | fixed (FAULT-13) | per move, not per event |
| run.ts:684-691 | detectAndRemember | delayed | 1 | fixed (FAULT-16) | not batched |
| run.ts:688 | detectAndRemember | delayed, once, several at once | 1 | open | 603.7b lets the controller choose which of several simultaneous events a one-shot delayed trigger is about; no record has it |
| run.ts:706, designations.ts:57 | inherentTriggers | monarch, initiative and the like | 2 | safe | returned with detection, by reading |
| ring.ts:20-23, battles.ts:45 | records | Ring, Siege | 4 | safe | ordinary records through detection |
| keywordAbilities.ts:69, 602; catalog.ts:101, 104 | records | keyword triggers, cascade, hideaway | 4 | safe | ordinary records through detection |
| resolve.ts:408, 5744 | triggerItems / stormTrigger | build items | 2 | safe | builders only, pushed by the callers above |
| rulings.ts:303 | rulings | explains a delayed trigger | 1 | safe | text only |
