# Structure: what was repaired

Branch `claude/seams-structure`. Commits: cb0e3757 (attachments), 3bab13c4 (phases and extra turns), 5321e42b (checks, replacements, leaving, X, mill), e3c82759 (tests), and the one after it (list of printed reads, one line in `cast`). Tests are in `__tests__/unit/rules/seamStructure.test.ts`; the names below are its describe blocks. `*` = no deck card meets it.

| fault | verdict | commit | where | test |
|---|---|---|---|---|
| 1 Aura on an attached Equipment goes to the creature | repaired | cb0e3757 | game/core.ts `attach`: exactly event.to while the engine runs; `rootHost` only for drawing | what is attached to an attachment |
| 2 attachments move along with a moving Equipment | repaired | cb0e3757 | game/core.ts | same |
| 3 an Aura that is no Aura any more (on a player or a permanent) | repaired | 5321e42b | sba/commander.ts on the present type line; engine/onPlayer.ts; new check in scripts/invariants/sba.ts | what a permanent is now decides the checks |
| 4 Aura on a player who gained protection | repaired | 5321e42b | engine/onPlayer.ts `offPlayer` | same |
| 5 a Saga without chapter abilities is sacrificed | repaired | 5321e42b | engine/sagas.ts | Sagas by the chapter abilities they have now |
| 6 loss to commander damage before the check | repaired | 5321e42b | run.ts sends every commander_damage with noLoss | a player leaving the game |
| 7 no leaves triggers when an owner leaves | repaired | 5321e42b | run.ts `leftWith` | same |
| 8 "that turn's end step" | repaired | 3bab13c4 | overlay `extraTurnIds`, `extraTurnNow`, `Delayed.extraTurn` | the order of turns and phases |
| 9 extra phases counted, not listed | repaired | 3bab13c4 | state/phases.ts, turn.ts `phasesAfter` | same |
| 10 a skipped combat phase with extra ones waiting | repaired | 3bab13c4 | same | same |
| 11 (choices 18) "exile it instead" wins without asking | repaired | 5321e42b | replace.ts `destination`: all are candidates of one question | what replaces a move or a destruction |
| 12* (choices 19) several umbra armors | repaired | 5321e42b | engine/destruction.ts, the only place; question `destroyedInstead` | same |
| 13* 0 loyalty by the printed type line | repaired | 5321e42b | sba/commander.ts | what a permanent is now decides the checks |
| S-DM-10, S-DM-11, S-RZ-12* shield counters | repaired | 5321e42b | engine/shieldCounters.ts (damage), destruction.ts | a shield counter |
| S-TR-27 a Saga's turn-based counter doubled | repaired | 5321e42b | counter event `turnBased` | Sagas |
| S-RZ-05 a spell's own card judged by the earlier board | repaired | 5321e42b | replace.ts `nextInstruction` | what replaces a move |
| S-CC-30, first entry: X in the mana value | repaired | 5321e42b | restrictions.ts `spellFits`; asked again in `cast` once X is known | "can't cast" by mana value |
| S-RZ-37, S-RZ-38, second faults: a larger mill | repaired | 5321e42b | replace.ts `millCount`, asked by resolve.ts as it mills | a larger mill; the player milling orders |
| S-PL-16 no line for a loss to commander damage | repaired | 5321e42b | falls out of 6: the check says who and why | a player leaving the game |
| found on the way: "damage can't be prevented this turn. … deals 5 damage" in one spell did not see its own rule | repaired | 5321e42b | resolve.ts `rulesBefore` | a shield counter (615.12) |

Scenes S-RZ-37 and S-RZ-38 still show red, and so does one fact of S-CC-30: the engine cannot read Bruvac the Grandiloquent's or Burst Lightning's words (reader, not structure). With a record written by hand for the doubling, both mill tests pass.

Disputed: none.

Open, none met by a deck card: "this effect doesn't remove this Aura" (702.16n, 702.16p); dungeons were read, not played. Not judged: the questions of combat, the 132 keyword and keyword-action names, the double-faced scenes S-CP-13, 15, 16, 17, 19 (red before and after). Left as told: the stored order of counter replacements, the madness-first shortcut.

Checks that close the class: three tests that read the code (no printed type line in the state-based checks, no early `return 'exile'` among the candidates, destruction replaced in one file), and the 704.5p invariant.

## Test runs

- `npx jest rules` (before the last commit): 4,121 of 4,143 pass. Of the 22 red, 5 were repaired afterwards (3 mistakes in my new tests, 2 of the printed-reads list) and pass now; the other 17 are the replay library (6, below), the seam scenes (9 files that hold faults of other classes, red before too) and two word tests that were red before.
- After the last commit: seamStructure, printedReads and the hooks, game and table suites: 1,162 pass, none fail. The whole `rules` run was not repeated.
- `tsc`: nothing beyond the baseline except `rules/scripts/matrix/sources.ts` TS2531, a file this branch does not touch.
- Seam scenes: 249 of 342 as expected, 244 before; no scene got worse. File 01: 16 red, 18 before. 05: 8, 8. 08: 6, 8.

## Replay library: 21 recordings changed for the better, none re-recorded

- A player leaves and their permanents now make "leaves the battlefield" events (603.6c); nothing visible changed: four-6011, four-6016, four-6018, four-6022, four-6023, judgesSba-19.
- The phases or turns to come are kept as a list (inner fields only; the steps came in the same order): four-6015, two-5012, two-5026, judgesZones-2, 3, 5, 6, judgesOpen-23, liveRound3CardsA-11, liveRound3CardsA2-17, liveEvents4-2, liveRound3Combat-8.
- The question's words and key ("several effects replace that"): judgesReplace-7, 8.
- The loss to commander damage comes from the state-based check, as an event of its own: judgesSba-8.

Red already before this branch's work (checked on an export of 94177175), only in `rules.notes`: two-5002, two-5031, two-5038, and the notes part of four-6023. Also red there: playCouncilWords PC-43 #3 and clauseWords "Reyhan" (words of a counter count).

## Sites, verdicts updated

Line numbers are those of the sweep, before the repairs. 104 rows: 75 safe, 25 fixed, 4 open.

| file:line | function | what it does | verdict | why / guarded by |
|---|---|---|---|---|
| rules/sba/commander.ts:184 | check… | 0 life 704.5a | safe | proposed in the check; loss once per player; "can't lose" filtered in run.ts; played (CD-life) |
| rules/sba/commander.ts:210 | check… | failed draw 704.5b | fixed | a failed draw while checks wait is remembered (`draw:<seat>` in `unchecked`); test "a card drawn from an empty library by a mana ability" |
| rules/sba/commander.ts:194 | check… | ten poison 704.5c | safe | same path as life |
| rules/stack/stack.ts:116 | … | copies and tokens off the battlefield 704.5d-e | safe | spell copies end with the item; tokens are dropped in game/core after triggers saw them |
| rules/sba/commander.ts:305-313 | check… | toughness, lethal, deathtouch 704.5f-h | safe | present type, toughness and keywords; deathtouch mark cleared after one check |
| rules/sba/commander.ts:324 | check… | 0 loyalty 704.5i | fixed | fault 13: present type line; lint test |
| rules/sba/commander.ts:337 | check… | legend rule 704.5j | safe | present name and type; the player chooses, active player first |
| rules/sba/commander.ts:343 | check… | world rule 704.5k | safe | present type; ties by entry number |
| rules/sba/commander.ts:247 | check… | bestowed no longer attached 702.103f | safe | becomes a creature again before the Aura rule looks |
| rules/sba/commander.ts:257 | check… | Aura on a player | fixed | fault 4: onPlayer.ts offPlayer |
| rules/sba/commander.ts:258 | check… | Aura on nothing 704.5m | fixed | fault 3: present type line; lint test; invariant 704.5p |
| rules/sba/commander.ts:270 | check… | protection against what is attached | safe | present colours, value and type of the attachment; played with an artifact type on Equipment (EmissaryBoots) |
| rules/sba/commander.ts:278, 292 (2 sites) | check… | Aura → graveyard, others unattached | fixed | fault 3: present type line; lint test; invariant 704.5p |
| rules/engine/run.ts:1099-1109 | attachmentIllegal | creature, Equipment, Fortification attached 704.5n, p | safe | present type of both |
| rules/engine/run.ts:1110 | attachmentIllegal | neither Aura, Equipment nor Fortification | fixed | fault 3: present type line; lint test; invariant 704.5p |
| rules/engine/run.ts:1111-1117 | attachmentIllegal | "enchant …" still describes the host | safe | read by its own controller; bestow handled |
| rules/sba/commander.ts:232 | check… | +1/+1 with -1/-1 704.5q | safe | also face down |
| rules/engine, rules/sba (grep 704.5r, u, aa) | none | counter maximum, space sculptor, speed | safe | missing, but no deck card has such a rule |
| rules/engine/live.ts:963 | sacrificeFinishedSagas | finished Saga 704.5s | fixed | fault 5: sagas.ts finalChapter |
| rules/engine/live.ts:975 | sacrificeFinishedSagas | waits while any triggered ability of the Saga is on the stack | fixed | waits for chapter abilities only, held ones too (sagas.ts isChapterOf) |
| rules/engine/designations.ts:48 | … | dungeon finished 704.5t | open | no deck card has a dungeon; read: the last room completes it as its ability resolves; not played |
| rules/engine/live.ts:985 | checkBattles | battle without defense, protector 704.5v-y | safe | read; the defeated Siege waits for its trigger |
| rules/sba/commander.ts:363 | check… | several Roles 704.5z | safe | newest stays; no deck card |
| rules/sba/commander.ts:205 with game/core.ts:799 | check… / apply | 21 commander damage 704.6c | fixed | fault 6: commander_damage sent with noLoss |
| rules/sba/commander.ts:386 and rules/engine/run.ts:1131 | check… / settle | commander from graveyard or exile 704.6d | safe | asked in turn order, a "no" remembered; played with a finality counter |
| rules/engine/live.ts:889, 1905 (2 sites) | settleWith | Saga and battle checks skip only `midResolution`, not `holdSba`, and come after the other state-based actions | fixed | Saga and battle checks wait for the cost like the others |
| rules/engine/run.ts:1150 | settle | all proposals of a round in one event 704.3 | safe | one batch; a card going twice goes once |
| rules/engine/live.ts nextStep | startNextStep | state triggers 603.8 looked at only in settleWith | fixed | pushStateTriggers also after a step begins; test "a state that comes about in the cleanup step" |
| game/core.ts:697-701 | apply attach | attaching to something attached | fixed | fault 1: attach to exactly event.to; tests "what is attached" |
| game/core.ts:702-705 | apply attach | attachments of a moving card | fixed | fault 2: nothing moves along; same tests |
| game/core.ts:687 | apply attach | unattach | safe | stays on the battlefield |
| rules/engine/live.ts:4455, 4462; rules/engine/replace.ts:1163, 1172; rules/stack/resolve.ts:3600; keywordAbilities.ts:848 (6 sites) | … | make an attach event | fixed | fault 1: attach to exactly event.to; tests "what is attached" |
| rules/engine/replace.ts:1157-1200 | entryEvents | Aura put onto the battlefield chooses its host 303.4f-g | safe | played: Curse asks for a player; Aura with no legal host stays in the graveyard |
| rules/engine/run.ts:345 | … | Aura list by printed type line | safe | only a quick look before the record; an Aura that came off a player is skipped (CAME_OFF) |
| rules/engine/turn.ts:146-162 | advance | extra turns, newest first; a leaver's dropped 500.7 | safe | played: Kang-Fortune order, Quit-extra |
| rules/engine/turn.ts:163-171 | advance | skipped turn 614.10 | fixed | skipped extra turns are used up one by one; test "an extra turn that is skipped" |
| rules/engine/turn.ts:172-185 | advance | "until your next turn" of a leaver ends 800.4k-m | safe | read; seam scene S-PL-09 |
| rules/engine/run.ts:606 and rules/stack/triggers.ts:314 | step matching | "that turn's end step" | fixed | fault 8: extra turns have ids |
| rules/engine/turn.ts:144, 186-193 (2 sites) | advance | turn ended, combat ended | safe | combat ended with an extra combat waiting played (MandateExtra) |
| rules/engine/turn.ts:194 | advance | no attackers: straight to end of combat 508.8 | safe | looks at attackers declared or joined, not at survivors |
| rules/engine/turn.ts:195 | advance | second damage step 510.4 | safe | remembers who dealt first-strike damage |
| rules/engine/turn.ts:87-92 | afterPhase | what follows a combat or second main phase | fixed | fault 9: state/phases.ts list |
| rules/engine/turn.ts:215-221 | advance | skipped combat phase | fixed | fault 10: state/phases.ts list |
| rules/engine/turn.ts:213-214 (2 sites) | advance | skipped upkeep and draw steps | safe | static and one-time skips; draw skipped by a deck enchantment |
| rules/engine/turn.ts:206 | skips | skipped main phase | safe | never used; no deck card |
| rules/engine/turn.ts:230-250 | advance untap | phasing, untap, stun 502.1-3 | safe | phases in first; attached cards come back attached (PhaseIndirect) |
| rules/engine/turn.ts:269 | advance end | end step 513.1 | safe | read |
| rules/engine/turn.ts:272-300 | advance cleanup | discard, damage and "until end of turn" 514.1-2 | safe | "one or more cards discarded" triggers once (IntiCleanup) |
| rules/engine/turn.ts:123 | advance cleanup | another cleanup step 514.3a | safe | read; seam scene S-TR-33 |
| rules/engine/turn.ts:324 | advance upkeep | untap triggers wait 503.1a | safe | read |
| rules/engine/combat.ts:159-187, 254-275 | combat | attack restrictions, requirements 508.1c-d | safe | read |
| rules/engine/combat.ts:212-245 | combat | who can be attacked 506.2, 508.1b | safe | read |
| rules/engine/combat.ts:39, 129, 546, 876 | combat | costs to attack or block (said, by hand) 508.1g-h | safe | read |
| rules/engine/combat.ts:600-637 | combat | evasion one by one 509.1b, d | safe | read |
| rules/engine/combat.ts:367-422, 727, 826 | combat | block restrictions and requirements 509.1b-c | safe | read |
| rules/engine/combat.ts:924 | combat | blocked stays blocked 509.1h | safe | read |
| rules/engine/combat.ts:1010-1120 | combat | lethal damage, unblocked, blockers gone 510.1a, c | safe | read; seam scenes S-DM-* |
| rules/engine/combat.ts:1172 | combat | one blocker of several attackers 510.1d | safe | read; seam scenes S-DM-* |
| rules/engine/combat.ts:1210 | combat | all damage at once 510.2 | safe | read; seam scenes S-DM-* |
| rules/engine/combat.ts:984-1031, 1246 | combat | first and second damage step 510.4 | safe | read; seam scenes S-DM-* |
| rules/engine/combat.ts:1122 | combat | defender who left: no damage 800.4e | safe | read; played (Quit-combat) |
| rules/engine/combat.ts:264 | combat | goad by a player who left 800.4m | safe | read |
| rules/engine/combat.ts:1324 | combat | commander damage kept by owner and card 903.10a | safe | read |
| rules/engine/combat.ts:648-654 | combat | attacked planeswalker gone 506.4c, 508.5 | safe | read |
| rules/engine/combat.ts:1235 | combat | order of several damage replacements 616.1 | safe | read; seam scenes S-DM-01, 02 |
| rules/engine/run.ts:1074-1084 | settle | creature or attacked permanent that changed type leaves combat 506.4 | safe | present type |
| rules/engine/run.ts:937 | settle | changed controller leaves combat 506.4 | safe | read |
| rules/engine/live.ts 4593-5432 (askAttackers, askBlockers, askDamage) | … | the questions of combat | open | not judged in this pass; scenes of file 08 unchanged or better |
| rules/engine/combatChoice.ts | … | choices kept for a declaration | safe | read |
| rules/engine/battles.ts:22, 30 | protectorsFor, attackedSeat | who protects, who defends | safe | a caller without the present type line reads the printed one; no deck card changes a battle in combat |
| rules/engine/shields.ts | … | prevention shields | safe | read; order asked |
| rules/engine/run.ts:115-150 | leaveGame | owned objects leave, control ends, rest exiled 800.4a | fixed | fault 7: leftWith |
| rules/engine/run.ts:152-164 | leaveGame | cards exiled until a leaver's permanent left come back 610.3 | safe | read; seam scene S-PL-04 |
| rules/engine/run.ts:1169 | settle | triggers of a leaver don't go on the stack | safe | read |
| rules/engine/run.ts:1171-1180 | settle | last player wins, draw 104.2a, 104.4a | safe | read |
| rules/engine/run.ts:1160 | settle | monarch, initiative handed on | safe | read; seam scene S-PL-17 |
| rules/stack/stack.ts:223, 296, 494 (3 sites) | … | items of a leaver leave the stack 800.4a | safe | read; seam scene S-PL-05 |
| rules/stack/stack.ts:249-255 | push | priority after a push during a resolution when the active player left 800.4j | fixed | activePriority (800.4j) |
| rules/engine/live.ts:5613-5639, 6181-6199 | rulesStep | pending question of a leaver withdrawn, priority passes 800.4f-j | safe | played: leaving in upkeep, main, combat, end step, at the cleanup discard question |
| rules/engine/turn.ts (active player gone) | advance | turn goes on without its player | safe | played Quit-* (7 scenes), no crash, right next player |
| rules/engine/replace.ts:826 | destination | would leave the battlefield → exile | fixed | fault 11: candidate in `exiles`; lint test |
| rules/engine/replace.ts:836 | destination | would die this turn → exile | fixed | fault 11: candidate in `exiles`; lint test |
| rules/engine/replace.ts:841 | destination | the same, put by an ability | fixed | fault 11: candidate in `exiles`; lint test |
| rules/engine/replace.ts:843 | destination | finality counter → exile | fixed | fault 11: candidate in `exiles`; lint test |
| rules/engine/replace.ts:857-899 | destination | standing "instead" effects, own text, library | safe | asks the controller when outcomes differ (DauthiBlight); one applied |
| rules/engine/replace.ts:813-823 | destination | commander to hand or library 903.9b | safe | owner asked first |
| rules/engine/replace.ts:908 | destination | shuffled commander asked again 616.1f | safe | read |
| rules/engine/run.ts:267 | regenerate | regeneration, or umbra armor by choice | safe | asks |
| rules/engine/run.ts:382 | umbraArmor | umbra armor and shield counter | fixed | fault 12: destruction.ts; lint test |
| rules/engine/replace.ts:1106-1138 | entryEvents | enters as a copy, then the rest 616.1b-e | safe | read; seam scenes S-RZ-18, 21 |
| rules/engine/replace.ts:935-1046 | entryEvents | enters tapped, untapped, with counters 616.1 | safe | asked since the repair of R1-082 |
| rules/engine/replace.ts:189-370 | replaceEvents | token and counter doublers, each once 614.5 | safe | read; seam scenes S-RZ-14, 15 |
| rules/engine/replace.ts:449-456, 560-562 | replaceEvents | stun, shield counters | safe | read; no deck card has shield counters |
| rules/engine/replace.ts:717-751 and drawInstead.ts | replaceEvents | a draw replaced 614.11 | safe | each draw on its own; seam scene S-RZ-28 |
| rules/engine/replace.ts:586-593, 461 | replaceEvents | counters that can't be put | safe | read |
| rules/engine/live.ts:3017, 3098, 3282 (3 sites) | cast | commander tax 903.8 | safe | scenes S-CZ-08 and S-CC-31 pass |
| rules/engine/live.ts:2350-2357, 3856 | activate | Class levels in order 717.2 | safe | played: jumping and repeating refused (ClassJump) |
| rules/engine/live.ts:3428-3457, 4469 | unlock | Room doors 709.5 | safe | played: put onto the battlefield, both locked (RoomReanim) |
| rules/engine/halves.ts, live.ts:4033-4045, 4718 | … | double-faced cards 712 | open | S-CP-14 and 18 pass; 13, 15, 16, 17, 19 fail before and after: other classes (copies, reader), not this one |
| rules/engine/run.ts:850 and 1048 (2 sites) | settle, nextStep | lore counters on entering and before combat | safe | the second looks at lost abilities (ScreamSagaCast: stays at 3); the first does not, no deck card met |
| rules/engine/protection.ts | … | qualities and what they stop 702.16 | safe | read; open: 702.16n and p ("this effect doesn't remove this Aura"), no deck card |
| rules/engine/timing.ts | … | when a card can be played | safe | read; X in a mana value restriction was the gap, fixed (S-CC-30) |
| rules/engine/keywordAbilities.ts, keywordActions.ts (97 keyword and 35 keyword-action names of the deck cards) | … | each has code or a record | open | a census of 132 names, not judged one by one |
| catalog | … | controlling another player's turn 720 | safe | the only deck text left unread by the engine is this one; said as by hand |