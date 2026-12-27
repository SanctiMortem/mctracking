# The engine's answer key

Every interaction judged in the audit rounds (`docs/ENGINE_AUDIT.md`), with what the rules require of it as checks a machine holds against the engine on
every change. How it works and how to add to it: `rules/scripts/answer-key/README.md`. The number: `npx tsx rules/scripts/answer-key/score.ts`
(one to two minutes). The gate: `__tests__/unit/rules/answerKey*.test.ts`.

**State (2026-12-26): all six rounds are in, and 48 staged scenes of the two newest decks. 1,368 items, 7,298 facts: 7,279 hold, 11 are known faults, 8 are manual. 11 items are wrong today (0.8%):
4 in what happens, 6 in a choice, 1 in a text.**

| Round | Items | Facts | Hold | Known faults | Manual | Items wrong today | The same key on the engine the round measured | Judged wrong then |
|---|---|---|---|---|---|---|---|---|
| 1 | 220 | 1,164 | 1,162 | 1 | 1 | 1 (0.5%) | 45 (20.5%) | 41 |
| 2 | 220 | 1,158 | 1,155 | 1 | 2 | 1 (0.5%) | 28 (12.7%) | 22 |
| 3 | 220 | 1,194 | 1,192 | 1 | 1 | 1 (0.5%) | 33 (15.0%) | 25 |
| 4 | 220 | 1,192 | 1,187 | 3 | 2 | 3 (1.4%) | 28 (12.7%) | 21 |
| 5 | 220 | 1,206 | 1,204 | 1 | 1 | 1 (0.5%) | 22 (10.0%) | 21 |
| 6 | 220 | 1,238 | 1,234 | 3 | 1 | 3 (1.4%) | 16 (7.3%) | 14 |
| **All** | **1,320** | **7,152** | **7,134** | **10** | **8** | **10 (0.8%)** | **172 (13.0%)** | **144** |

Round 11 is not a judged round and isn't in the table: 2 staged scenes, 8 facts, all hold (cards exiled from every player's library at once, and whose each one is said
to be). The checks were written by whoever made the repair, not by somebody who hadn't seen the result.

**Round 10** is not a sample: 48 scenes staged for the decks of Seven of Nine and Daredevil, Fearless Fighter: R10-001 to 018 (their commanders' abilities and main combos) and R10-019 to 048
(where several of their cards meet: damage doubled and redirected in a four-player game, life under 1, triggers while paying, copies, upkeeps). 146 facts, 145 hold, 1 is a known fault, none manual. Its checks were written by
somebody who saw no result, who also found one expectation wrong (R10-043). It never enters a rate. The number leaves 7 to 9 free for the audits.

Of the 1,176 items once judged right, **7 are wrong today**: R2-213, R3-072, R4-092, R4-137, R4-213, R6-092 and R6-202. All seven
were wrong in their round too, and the judges didn't see it: no later change broke them. (One had been broken: R3-007, below.) R1-087, R5-035 and R6-198 were judged wrong for something else, since repaired.

**What the number is not.** It is not the engine's error rate. These interactions were looked at, and what was wrong in them was repaired; only a fresh random round
measures the rate. The key tells whether what was right stays right, and what was repaired stays repaired.

## Open faults

11 facts, seven causes. Each was confirmed by somebody who hadn't seen the first opinion. "Then": what the fact did on the engine its round measured.

| Fact | Kind | Rule | What the rules require | What the engine does | Then |
|---|---|---|---|---|---|
| R1-087.0, R3-072.0, R4-092.0, R6-092.0 | result | 723.3a, 723.3c | A prepared creature's copy is in exile | The permanent is marked as prepared and the copy can be cast, but no card is in exile | wrong |
| R2-213.1, R6-202.0 | choice | 106.1b, 605.4a, 608.2d | The colour of "one mana of any color" from a triggered mana ability is chosen as the ability resolves | It floats as "any" and gets its colour as it is spent; nobody is asked | wrong |
| R4-137.6 | choice | 106.1b, 605.3b, 608.2d | The same for an activated mana ability that makes two mana in any combination of colours | The same: two "any" float | wrong |
| R5-035.4 | choice | 601.2g-h, 118.3a, 106.4 | A player who taps two Forests for a {1}{G} spell while {W} floats may pay with {G}{G} and keep the {W} | Generic mana is taken from the pool in a fixed order, W U B R G (`spendPool`, `rules/engine/mana.ts`); the {W} is spent, a {G} is left, nobody is asked. {W}{W} later in the phase is one short | wrong |
| R6-198.0 | choice | 701.23a, 608.2d | A search of "library and/or graveyard" may be of the library alone | Offers both, or the graveyard alone. The result is the same as choosing both and taking the card from the library, so nothing is lost but the option | wrong |
| R4-213.5 | text | 704.5j | The legend rule's question names both permanents | The one made in the same resolution is offered without a name (on the phone's table it doesn't exist yet) | wrong |
| R10-043.5 | choice | 608.2g, 608.2n, 601.2c | What is resolving is still on the stack, so a spell cast during that resolution may target it (here: the mode that counters an ability, with the trigger that cast it) | The spell is cast once what resolved has left the stack, so the mode has no target and can't be picked. Picking it would do nothing: its target is gone when it resolves | not measured |

**Repaired since the key found it:** R3-007.1 to .4 (702.78a): both creatures were tapped for conspire and its trigger was lost when the spell's target was asked for during the cast, so there was no copy. It held on the engines of
rounds 3 to 6; a later change had broken it, and no test saw it. Repaired in `0ca291b9`.

(The colour is asked where a spell or an ability that isn't a mana ability makes the mana.)

## General facts, that need no judge

Three for every item, 4,104 in all with round 10, held against every play and every line of it (`rules/scripts/answer-key/general.ts`). They are counted apart and never enter the rate.

1. **Every question goes to a player of the game who may answer it**: the seat the engine waits on, still in the game, with enough to choose from, nothing offered twice; and whoever acts had priority.
2. **No log line tells of something that did not change** (an untapped permanent "untapped", a draw of 0, a card leaving a zone it wasn't in), none is unreadable, and nothing changes without a line.
3. **No note says what the table doesn't bear out** (a type or an ability "gained" that isn't there, a counter that didn't come off).

All 4,104 hold today, over 60,482 steps and 4,665 questions. On the engines of rounds 1 to 5 between 97 and 140 failed a round, nearly all for one line since repaired (a spell said to leave the hand though it was already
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

## What the key cannot see

- Anything no fact says. An unnamed fault in an item called right (a misleading line, a question's words) stays unseen but for the general facts: step 5 shows how large that part is.
- How much damage a creature or planeswalker was dealt when it dies of it or a shield takes it: no log line and no board says it (R2-078.1, R2-080.2, R2-166.1, R3-009.4, R3-028.3, R3-060.4, R4-020.4, R5-002.3, R5-080.4, R6-072.1, R6-195.4, R6-204.1). The death is checked, not the number.
- Who may look at a card, or at a hand (R1-172.0, R3-026.3, R3-074.4): half of those facts is unchecked. Nor what abilities a permanent has, only its keywords and whether it lost them all.
- The zone a card is in halfway through a resolution: the engine changes the table once, at the end. The order is read from the log. For the same reason "attacking" isn't seen where a combat runs through in one play, and the exact place in the library only at its ends.
- What the phone draws. It plays the engine, not the app; the log is read as seat 0 reads it.
- The other branch. R1-201 checks that the player is asked before a search, not what a no does.
- The expectations of a round were written by one auditor; where that auditor and the judge shared a mistake, so does the key.
- Shuffles and dice are fixed by the stage.
