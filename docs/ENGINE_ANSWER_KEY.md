# The engine's answer key

Every interaction judged in the audit rounds (`docs/ENGINE_AUDIT.md`), with what the rules require of it as checks a machine holds against the engine on
every change. How it works and how to add to it: `rules/scripts/answer-key/README.md`. The number: `npx tsx rules/scripts/answer-key/score.ts`
(one to two minutes). The gate: `__tests__/unit/rules/answerKey*.test.ts`.

**State (2026-12-28): round 12 is in too, its one known fault (R12-020) repaired; what follows was true of the first nine. Rounds 1 to 9 are in, and 62 staged scenes (rounds 10 and 11, below). The judged rounds: 2,860 items, 15,434 facts: 15,409 hold, 25 are manual, none is a known fault: no item of the
nine rounds is wrong today. Ten were when the key of the first six was made (0.8% of them).**

| Round | Items | Facts | Hold | Known faults | Manual | Items wrong today | The same key on the engine the round measured | Judged wrong then |
|---|---|---|---|---|---|---|---|---|
| 1 | 220 | 1,164 | 1,163 | 0 | 1 | 0 | 45 (20.5%) | 41 |
| 2 | 220 | 1,158 | 1,156 | 0 | 2 | 0 | 28 (12.7%) | 22 |
| 3 | 220 | 1,194 | 1,193 | 0 | 1 | 0 | 33 (15.0%) | 25 |
| 4 | 220 | 1,192 | 1,190 | 0 | 2 | 0 | 28 (12.7%) | 21 |
| 5 | 220 | 1,206 | 1,205 | 0 | 1 | 0 | 22 (10.0%) | 21 |
| 6 | 220 | 1,238 | 1,237 | 0 | 1 | 0 | 16 (7.3%) | 14 |
| 7 | 660 | 3,604 | 3,593 | 0 | 11 | 0 | 59 (8.9%) | 59 |
| 8 | 660 | 3,496 | 3,491 | 0 | 5 | 0 | 12 (1.8%) | 11 |
| 9 (only the two newest decks) | 220 | 1,182 | 1,181 | 0 | 1 | 0 | 8 (3.6%) | 4 |
| 12 (the same two decks) | 220 | 1,198 | 1,194 | 3 | 1 | 1 | 1 (0.5%) | 1 |
| **All** | **3,080** | **16,632** | **16,603** | **3** | **26** | **1** | **252 (8.2%)** | **219** |

Round 11 is not a judged round and isn't in the table: 14 staged scenes, 40 facts, all hold (cards exiled from every player's library at once, and whose each one is said
to be; cards revealed until enough are found, shown before the order of their triggers is asked). The checks of the first two were written by whoever
made the repair; those of R11-003 by somebody who hadn't seen the result (two put right afterwards: the stage fills the library up, and `offers` doesn't read a list of triggers).

R11-004 to 009 (28 December, 14 facts) are the owner's report that nothing could be done between combat damage and the second main phase: the damage step and end of combat with an attacker still there, between the
two damage steps, for the player attacked, and for nobody whose things work as well a moment later. One for each way the cards of the 37 decks have of needing combat on the table: "target attacking creature" (R11-004, 005; Maze of Ith, of no deck, 006), "only if this creature is attacking" (008),
two target blocking creatures (009). Scenes and checks by whoever made the repair; 11 of the 14 facts fail on the engine before it.

**Round 10** is not a sample: 48 scenes staged for the decks of Seven of Nine and Daredevil, Fearless Fighter: R10-001 to 018 (their commanders' abilities and main combos) and R10-019 to 048
(where several of their cards meet: damage doubled and redirected in a four-player game, life under 1, triggers while paying, copies, upkeeps). 146 facts, all hold, none manual. Its checks were written by
somebody who saw no result, who also found one expectation wrong (R10-043). It never enters a rate. The number leaves 7 to 9 free for the audits.

Of the 1,176 items once judged right, **7 were wrong when the key was made, none is now**: R2-213, R3-072, R4-092, R4-137, R4-213, R6-092 and R6-202. All seven
were wrong in their round too, and the judges didn't see it: no later change broke them. (One had been broken: R3-007, below.) R1-087, R5-035 and R6-198 were judged wrong for something else, since repaired.

**Round 7** (660 interactions, 3,604 facts) came in on 27 December, made the same way: the checks by people who saw no result, 119 of the 3,545 first facts then put right by somebody who had repaired nothing (115 were checks that
said it badly, 3 expectations that the official rulings contradict, 1 a fault nobody had seen: R7b-175, the missing target of an ability left to the players). A fact was added for each of the 59 faults the judges found; all 59 fail on the
engine the round measured (cf0387f0) and hold now.

**Round 8** (660 interactions, 3,496 facts) was written on the measured engine (64085d92) before the round's count was called final. 82 checks that said a fact badly were put right by somebody who had repaired nothing, and 9 facts were added
for faults the judges found. Twelve items fail there, eleven of them the judges' and R8a-220, which the key found. One check was put right **after** the repair, by the one who repaired: R8a-212.0 looked for the refusal at the cast, and the engine refuses at the choice
of the mode (700.2a); it now looks there, and still fails on the measured engine.
A check of round 3 was narrowed the same way: R3-214.0 says that you are never asked whether to draw, and looked for "draw" in any question; it looks at yes-or-no questions now, since the question which opponent a trigger hits says what it does to them.

**Round 9** (220 interactions, all with a card of the two newest decks, 1,182 facts) was written blind by two people; 11 checks that said a fact badly or couldn't read it were put right by a third, who had repaired nothing, and three more are marked as the app's own way
of paying by hand. A fact was added for each of the six repaired faults (four of the judges', two of what had been left by hand). Eight items fail on the engine the round measured (5cf68429): the judges' four, two left to the players then (R9-028, 072), and **two the judges had called
right: R9-186 and R9-217**, a countered spell put into the graveyard too late (608.2c), counted as misleading text since (D-30). All hold now.

**Round 12** (220 interactions with the same two decks' cards, 1,198 facts) was written blind and locked before the round was scored or judged. 27 facts were put right by somebody who had repaired nothing: 22 checks that said a fact badly, 2 expectations that were wrong, 3 marked as the app's own way
with its note. **The one known fault, R12-020** (facts 3 to 5: a new target asked for only one of two, 115.7d), the judges' only wrong result too, is repaired and its mark is off (below).

**What the number is not.** It is not the engine's error rate. These interactions were looked at, and what was wrong in them was repaired; only a fresh random round
measures the rate. The key tells whether what was right stays right, and what was repaired stays repaired.

## The staged scenes and the matrix

`score.ts` also plays the two suites of `docs/ENGINE_SEAMS.md`, whose expected results were written from the rules before the engine played them, and counts them apart: **537 seam scenes, 514 hold, 23 not covered;
3,061 cells of the matrix, all hold.** "Not covered": the record of a card in the scene has no words for part of what the card says, and the engine tells the players so (`rules/scripts/seams/uncovered.ts`, each with what is missing; a scene
that starts to come out right has to leave that list). `--key-only` leaves both out.

**Changed by the session that repaired the engine, not by a fresh reader (27 December).** The first two hung on the luck of a shuffle, and the shuffle now comes at the moment the rules give (608.2c, 608.2n), so other cards lay on top. No expected result of a rule was changed; whoever reviews the key should read these three first.

| Item | What was changed |
|---|---|
| R5-035 | The scene: its library is laid out by hand before Nissa's second resolution, Lab Dragon above Llanowar Elves, so that there is something to reveal first. The facts are as they were. |
| R7c-143, fact 3 | The check on the line about the bottom of the library names the cards that must be in it and allows others. |
| R8a-158 | Nothing in the key: the engine again says the line "Put … on the top of the library". |

## Open faults

**R12-020, repaired 2026-12-28.** `newTargetsFor` in `rules/stack/resolve.ts` looked for things on the stack only when the target's own noun names one, and this target is a list of several sorts. Now each target of the spell is asked for, whatever its words name; with several targets the question says what this one is for; a copy may aim at the spell it was copied from (it never was offered); "change a target of … to this creature" asks which. One staged scene for each wording the 37 decks have: R11-010 ("you may choose new targets for target spell or ability"), 011 ("for each other spell and ability"), 012 ("change the target of … with a single target"), 013 ("… to this creature"), 014 (a copy's new targets): 7 of their 13 facts fail on the engine before. One check of R12-020.3 matched the question asked while Deflecting Swat is cast ("you may choose new targets for target spell"); it now looks for "new target for".

None from the judged rounds up to 9. The ten facts (six causes) that stood here when the key was made are repaired: the copy of a prepared spell in exile, the colour of any-colour mana (from a spell or trigger, from a mana ability, from an Aura on a land that makes its own), floating mana, a search with the library alone, and the legend rule's question about a permanent the table doesn't show yet. R2-213.1 looked for the word "colour" in the question; it now also takes "which mana", the words the engine asks it with.

None is open from the staged scenes either: R10-043.5 (what is resolving may be the target of a spell cast meanwhile, 608.2n) was repaired with round 7's faults.

**Repaired since the key found it:** R3-007.1 to .4 (702.78a): both creatures were tapped for conspire and its trigger was lost when the spell's target was asked for during the cast, so there was no copy. It held on the engines of
rounds 3 to 6; a later change had broken it, and no test saw it. Repaired in `0ca291b9`.

## General facts, that need no judge

Six for every item (three until 28 December 2026), held against every play and every line of it (`rules/scripts/answer-key/general.ts`). They are counted apart and never enter the rate.

1. **Every question goes to a player of the game who may answer it**: the seat the engine waits on, still in the game, about a choice and never a fact (from round 7 on), with enough to choose from, nothing offered twice; and whoever acts had priority.
2. **No log line tells of something that did not change** (an untapped permanent "untapped", a draw of 0, a card leaving a zone it wasn't in), none is unreadable, and nothing changes without a line.
3. **No note says what the table doesn't bear out** (a type or an ability "gained" that isn't there, a counter that didn't come off).
4. **A jump to a step never runs into a later turn than asked for**, passes the step only when it has happened (or nobody attacks), never the main phase after it, and ends where somebody is needed. Added on 28 December 2026: "go to combat damage" ran on into the next turn once damage was dealt without a question, and only four items' own facts showed it. The table does move on from a step where nobody has a stop, so "never passes the step" as such is not the fact.
5. **After combat damage, and at end of combat, a player of that combat gets priority while a creature is still attacking** (510.3, 511.1), if something of theirs that works on attacking creatures only is ready to use. Added on 28 December 2026: the auto-pass went from the damage to the second main phase for everybody who hadn't raised a hand. `general.ts` judges by itself which abilities are ready (mana or tapping, a target that need only be attacking), so what it can't read it doesn't count. And the other way round: a player with nothing on the table that speaks of combat isn't stopped there unless they asked to hold.
6. **A note about what a card leaves behind for a while says until when**, if it has an end (611.2a, 603.7b): a delayed trigger, a change of size, something given to a permanent or a player, a prevention. Added on 28 December 2026 after D-31: a delayed trigger that happens once lost its "this turn" on the way to its note, so the player who had to choose between casting now and keeping the spell wasn't told what that turns on.

All 4,104 of the first three held with round 10, over 60,482 steps and 4,665 questions. On the engines of rounds 1 to 5 between 97 and 140 failed a round, nearly all for one line since repaired (a spell said to leave the hand though it was already
on the stack). Without that line they caught 41 items, 28 of them among the 144 judged wrong. The other 13 had been judged right: twelve wrong or garbled lines ("noncreature noncreature", -5 defense where 3 were left, an untapped
creature "untapped", a draw of 0) that no judge wrote down, and one play by a player who hadn't got priority. On round 6's engine none fails.

What they can't see: whether the *right* question was asked or the right thing happened; a true line that misleads; a question that should have been asked and wasn't. And of the 1,239 notes, only 281 (23%)
are of a kind that can be read against the table; the others are counted as not read, never as right.

## How it was made

1. Every item can be played alone; each line of its transcript keeps the table as it stood then.
2. For each expected fact somebody who saw the scene, the plays and the questions but **no result** wrote the checks. Of 7,056 facts, 340 didn't hold at first.
3. Each of the 340 was looked at against the rules: 288 checks were badly written (wrong moment, leaning on words), 31 facts belonged to scenes that stopped short, answered a question by an
   old label or stacked triggers the wrong way (scripts put right), 9 expectations were wrong by the rules (the corrected fact is in the key with why), and 12 were the engine's.
4. Reviewers who knew none of this got every fault and a random part of the rewritten checks (one in eight for rounds 5 and 6, one in six for 4 to 1). In rounds 5 and 6 they rejected three that had been rewritten to what the
   engine does; those are open faults now. In rounds 4 to 1 they confirmed every fault, rejected no rewritten check as wrong by the rules, and found eight facts whose checks held less than the fact says; those were tightened.
5. The key was then held against the engines the rounds had measured. **The expected facts alone caught 58 of the 144 items the judges had called wrong** (23 of 41, 10 of 22, 7 of 25, 6 of 21, and 12 of 35 in the last two): the other faults
   were in what a question or a log line said, in who got priority, or in a choice nobody had written down. 96 facts were added, 94 of them for what the judges found, each shown to fail on the engine of its round and to hold today; the other two are R4-137.6 and
   R4-213.5 above. Now all 144 are caught.
6. On their old engines the key also flags 22 items that had been judged right. Most tell of something real (mana of no colour, evidence whose amount wasn't asked, a target over the total allowed was offered, a search that
   couldn't be declined). Some only show that a question has been put in another form or other words since (R2-119, R2-194, R5-080): the checks were fitted to today's form. So that column is a little too high as a rate of faults.

## By hand

34 facts expect a refusal or a choice where the app lets a play through with a note ("doesn't cover {4}; pay it by hand"), as the audit's rules settle it. The
checks demand the note. They are marked `by_design` and counted apart.

## Manual

| Fact | Why no check |
|---|---|
| R1-172.5 | the third player has no creatures, so no block is asked of anybody, and Opp chooses nothing after the turn ends |
| R2-047.4 | the script never tries the ability at a wrong time |
| R2-213.4 | the Forest isn't tapped again after the Aura is gone |
| R3-179.1 | no play tries the cards without retrace, and a check can't read a graveyard card's abilities |
| R4-017.4 | hypothetical: the other cost is never tried |
| R4-127.2 | no play tries the ability it lost, and a check can't read a permanent's abilities |
| R5-084.5 | the token never dies in this play, so nothing shows whether it would copy itself |
| R6-086.5 | no Forest is tapped after the permanent in question is gone, so nothing shows what the Forests make |

## Known limit: the mark for lethal damage

When a player divides combat damage, a creature that has been given enough gets a mark (†). The number behind it is `need`: toughness now, less the damage marked and what others assign, or 1 with deathtouch. That is lethal damage as the
rules count it for the division (702.19b, 510.1c), and it doesn't look at **indestructible** (702.12b) or at **damage that will be prevented** (615). So a creature can carry the mark and live. It is the same for tramplers and all others. What the engine then does with
the damage is right, and no answer is allowed or refused because of the mark outside trample. If a round meets it: a known limit of a text, not a wrong result and not a new find.

## What the key cannot see

- Anything no fact says. An unnamed fault in an item called right (a misleading line, a question's words) stays unseen but for the general facts: step 5 shows how large that part is.
- How much damage a creature or planeswalker was dealt when it dies of it or a shield takes it: no log line and no board says it (R2-078.1, R2-080.2, R2-166.1, R3-009.4, R3-028.3, R3-060.4, R4-020.4, R5-002.3, R5-080.4, R6-072.1, R6-195.4, R6-204.1). The death is checked, not the number.
- Who may look at a card, or at a hand (R1-172.0, R3-026.3, R3-074.4): half of those facts is unchecked. Nor what abilities a permanent has, only its keywords and whether it lost them all.
- The zone a card is in halfway through a resolution: the engine changes the table once, at the end. The order is read from the log. For the same reason "attacking" isn't seen where a combat runs through in one play, and the exact place in the library only at its ends.
- What the phone draws. It plays the engine, not the app; the log is read as seat 0 reads it.
- The other branch. R1-201 checks that the player is asked before a search, not what a no does.
- The expectations of a round were written by one auditor; where that auditor and the judge shared a mistake, so does the key.
- Shuffles and dice are fixed by the stage.
