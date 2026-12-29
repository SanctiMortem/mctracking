# General checks of the rules engine (invariants)

The rounds of `docs/ENGINE_AUDIT.md` found the same few kinds of fault over and over, each time in another card. These checks look for the
kinds, not the cards: they know the rules, never a card, and run after every step of every game and scene we have.

Code: `rules/scripts/invariants/`. Tests: `invariants.test.ts` (each check is silent on right play and speaks at a planted fault),
`invariantsPlay.test.ts` (a fast part of the library, in the normal suite), `invariantsFaults.test.ts` and `invariantsPrinted.test.ts` (every fault
they found, failing before its repair), `printedReads.test.ts` (no new read of a printed card without a reason).

```bash
npx tsx rules/scripts/invariants/corpus.ts library --deep --shards 2             # the replay library
npx tsx rules/scripts/invariants/corpus.ts stages --deep --every 6 --shards 2    # every staged interaction of the audit
npx tsx rules/scripts/invariants/corpus.ts seams                                     # the staged seam scenes; `matrix`: the matrix
npx tsx rules/scripts/invariants/corpus.ts focus --count 100 --seed 9001 --deep --every 4 --shards 2   # new games of small decks
npx tsx rules/scripts/invariants/step.ts f-9126:64 2                             # look at one step (and the 2 before it)
npx tsx rules/scripts/stability.ts                                               # the gate: runs them in its games too
```

## What went wrong before

All 130 faults of rounds 1 to 5 by root cause (`rules/data/auditFaults.json`): 48 wrong results, 35 choices taken away, 47 misleading texts.
Round 5 was played after the checks were built.

| Root cause | Faults | Wrong result | Choice taken | Text | Rounds 1 / 2 / 3 / 4 / 5 | Checked by |
|---|---|---|---|---|---|---|
| The log says something else than what changed | 22 | 0 | 0 | 22 | 5 / 3 / 1 / 10 / 3 | log truth; no replaced event logged |
| Priority or a step of the turn goes wrong | 14 | 14 | 0 | 0 | 3 / 4 / 7 / 0 / 0 | the right player acts; the steps of combat follow |
| An order that matters isn't asked | 12 | 0 | 12 | 0 | 5 / 5 / 1 / 1 / 0 | an order that matters is asked; the layout doesn't choose |
| A question says it wrong | 12 | 0 | 0 | 12 | 3 / 0 / 3 / 1 / 5 | a question means what it says, readable words: two alike or a hole; **not** a false word |
| A rule isn't applied at all | 10 | 7 | 3 | 0 | 4 / 1 / 1 / 2 / 2 | state-based actions, subtypes go with their type; otherwise **not caught** |
| "It", "that", "other" mean another object | 10 | 6 | 2 | 2 | 4 / 1 / 1 / 1 / 3 | back is another object; nothing dangles, in part |
| A question comes before what it is about is shown | 10 | 0 | 10 | 0 | 5 / 0 / 2 / 0 / 3 | a question means what it says |
| A note says it wrong | 9 | 0 | 0 | 9 | 2 / 3 / 3 / 1 / 0 | readable words (holes and nonsense only) |
| A choice isn't asked, or an impossible one is | 9 | 3 | 6 | 0 | 5 / 0 / 0 / 1 / 3 | mana has a type, a choice that changes nothing, the layout doesn't choose, in part |
| Costs and mana | 6 | 3 | 2 | 1 | 1 / 2 / 1 / 1 / 1 | taken back is as it was; a number nothing can pay; in part |
| A later part of a resolution reads the board before the earlier one | 5 | 5 | 0 | 0 | 2 / 1 / 2 / 0 / 0 | **not caught** |
| Permissions, legality and timing | 5 | 5 | 0 | 0 | 0 / 2 / 2 / 0 / 1 | **not caught** |
| The printed card is read, not what the object is now | 4 | 4 | 0 | 0 | 1 / 0 / 0 / 3 / 0 | the five comparisons with a twin; the guard on reads |
| Last-known information | 2 | 1 | 0 | 1 | 1 / 0 / 1 / 0 / 0 | **not caught** |

## The checks

"Cheap" ones read the step that was made. "Comparing" ones change something that must not matter, play the same step again and ask for the same result.

For rounds 1 to 4 the last column is by reasoning. For round 5 it is measured: the checks were run over its scenes on the engine the round played.

| Check | What must hold | Rules | Audit faults it would have caught |
|---|---|---|---|
| **there is always a way on** (`wayOn.ts`, deep) | Some answer to what is asked, or the pass of the player with priority, is accepted: as the table is, and beside the game with a creature moved by hand while a question is open, which sets something off. One more creature is put onto the battlefield by hand too: it makes a real choice of what was none ("sacrifice a creature" with a single one), so what was answered since answers another question. The 300 games' stall count can't see such a dead end: the computer never moves a card by hand, so it was never reached. Each kept answer knows the question it was given to (`questionId`, rules/stack/resolve.ts), so one of the same shape isn't taken for it either | 117.3, 117.5, 603.3 | attackers, blocks, combat damage, the cleanup discard, and choices of something resolving (28 December 2026) |
| **the engine goes on** | No step ends with the engine stuck | 608.2, 117.5 | none (a fault of this work's own, found by the test suite) |
| **log truth** | Each line about an object or player matches what the event changed, with the real number | 701.26, 121.4, 122.1, 701.3b, 701.21a | R4-067, 102, 107, 148, 150, 160, 185, and their like; R5-023, 150; and a spell said to leave a hand, in about 150 staged scenes of round 5 |
| **no replaced event logged** | A replaced event isn't logged beside what happened instead | 614.6 | R3-073 |
| **nothing happens unsaid** | What left the stack is in its history; nothing disappears from a public zone; nothing indestructible is destroyed | 405.1, 608.2n, 702.12b | none (my own) |
| **one zone each** | One zone per object, its owner's, a permanent with its controller; tokens only on the battlefield; what leaves loses tapped, counters, copy, control | 110.2, 400.1, 400.3, 400.7, 111.7, 304.4, 704.5d | R2-190 in part |
| **a commander may go home** | A commander in a graveyard or exile is there only after its owner was asked | 903.9a, 704.6d | none (my own) |
| **state-based actions done** | Nobody has priority while a state-based action is due | 704.3, 704.5, 704.6c | none (my own) |
| **what lasts ends** | Effects and damage are gone when their time is over | 514.2, 511.3, 611.2b, 120.6 | none (my own) |
| **nothing dangles** | What is remembered of an object goes with it; attackers and blockers are creatures on the battlefield | 400.7, 506.4, 611.2c | R2-190 |
| **the right player acts** | Active player after a resolution or a new step; who acted, after acting; then round the table; no trigger still waits to go on the stack, no state trigger was missed | 117.3a-d, 117.5, 603.3b, 603.3d, 603.8, 800.4j | R1-132, 141, 187, R2-060, 061, 158, 160, R3-012, 039, 103, 127, 170 |
| **the steps of combat follow** | Attackers declared: the blockers and damage steps come | 506.1, 508.8 | R3-123, 195 |
| **readable words** | No hole, id, code word, "minus nothing" or doubled word in anything a player reads | the owner's rule | none exactly |
| **subtypes go with their type** | No land, artifact, enchantment, creature or planeswalker type without that card type | 205.1a, 205.3b, 205.3d | R5-112 |
| **back is another object** | An ability about a permanent that left while it waited does nothing to what came back | 400.7, 603.7c | R5-174 |
| **mana has a type** | What a resolution adds is of a type already chosen | 106.1b, 608.2d | R5-035 |
| **a copy is what it copies** | The card under a copy may be any card | 707.2 | of the class of R4-166, 195 |
| **only the face that is up counts** | The face that is down may be any face | 712.8a-e, 202.3b | the same |
| **only the half that is there counts** | An adventurer's spell half and a Room's locked door may be anything | 715.4, 709.5 | R4-195 |
| **a face-down card tells nothing** | The card under it may be any card, for whoever may not look | 708.2, 708.5 | the same |
| **who controls it counts** | A borrowed permanent may be anybody's card | 109.5, 108.4 | R4-192 in part |
| **hidden stays hidden** | No seat is sent what it may not know | 400.2, 701.20a, 708.5 | none (the stability gate's, now everywhere) |
| **the order of a library stays secret** | Cards arranged for the top or the bottom of a library the other way round: every other seat, and a spectator, is sent the same log, events and table, to the letter | 401.4, 400.2 | R9-167 (built for it; the check above looks at names, and here only their order was secret). Tests with the fault planted: `libraryOrder.test.ts` |
| **a private choice stays private** | Another card chosen among those a player can't see, or another secret number: that player is sent the same, unless the card itself is shown | 400.2, 701.20a, 701.23e | see `docs/ENGINE_SECRETS.md` |
| **what lies hidden changes nothing for the others** | A library in another order or of other cards, another hand, another card face down: the step comes out the same for everybody else | 400.2, 401.2, 402.3 | see `docs/ENGINE_SECRETS.md` |
| **chance nobody sees is told to nobody** | Other random numbers for a shuffle or a random bottom: everybody who sees nothing of it is sent the same | 701.24a | see `docs/ENGINE_SECRETS.md` |
| **nothing is said beside a hidden card** | No name, cost, colour, value or kind stands beside the id of a card the viewer can't see | 708.2, 406.3 | see `docs/ENGINE_SECRETS.md` |
| **an order that matters is asked** | Triggers stacked without asking come out the same either way round. (Not one set off as the other went on the stack, its mode being chosen, 603.3c: that one is of the next batch, 603.3b. Looked at in every step of the 300 games on 29 December 2026: 3,653 pairs, no missed question) | 603.3b | R1-003, 038, 075, 191, R2-140, 193, R3-176, R4-194 |
| **the layout doesn't choose** | The battlefield laid out the other way round gives the same result | 608.2d, 616.1, 101.4 | R1-035, R4-204 in part |
| **a question means what it says** | Every answer offered is accepted, limits can be met, no two choices read alike, a yes changes something, what was drawn, milled or revealed is shown with it | 608.2c-d, 601.2c, 121.2 | R1-079, 130, 137, 158, R3-165, 198; R5-057, 059, 079, 081, 212 |
| **done by hand is the answer** | While a question is open, moving or tapping by hand what choosing it would move leaves the table the answer leaves; a card moved elsewhere is offered no longer | 701.9a, 701.21a, 118.3 | 241 cases on the seam scenes before `rules/engine/handAnswer.ts`, none since |
| **taken back is as it was** | Dropping a cast or activation half way puts everything back | 601.2, 602.2, 734.1 | R2-171 |
| **the question says what follows** | A question whose answer later instructions speak of ("it", "that many", "if you do") says what they do | 608.2c-d | none (the sweep of words) |
| **what lasts is said** | What a resolution leaves behind has a line, with its object, player or source, and "your next turn" is said as somebody's | 611.2a, 603.7a | none (the sweep of words) |
| **a face-down object is named by what it is** | "Face-down creature 2" in the parts of a question; the card under it in no shared line | 708.2, 708.5 | none (the sweep of words) |
| **a line only for a change** | An event with a line in the log changed the table, unless it only shows something | the log is read as what happened | none (the sweep of words) |

Beside them, a guard on the source: `printedReads.ts` finds, with the types of the compiler, every place that reads a printed card (1,363 when it was
written). Each has its reason in `printedReads.allow.json`; a new one fails the suite. Reasons that begin with "OPEN" are known to be wrong or rough.

## What they found

Violations at the first run and at the last. The first runs had the checks as first written, the last ones the extended and tightened set, so the two columns
aren't the same measure:

| Corpus | Steps | First run | Last run |
|---|---|---|---|
| Staged interactions of rounds 1 to 4 | 24,696 | 229 | 7, all explained below |
| Staged interactions of round 5 | 9,172 | see "Round 5" | 1, explained below; and 6,310 (in 17 scenes) because the script trimmed the libraries or set the turn by hand |
| Replay library, 329 games and scenes | 6,269 | 62 | 10, all in 5 scenes that start from a table no game reaches |
| The stability gate's 300 games (cheap checks at every step, the comparing ones at one in 40) | 69,427 | 234 | 0 |
| Small decks, 200 games (cards meeting over and over) | 36,677 | 24 with the checks extended after round 5 | 4: one repaired since, three explained below |
| Small decks, 200 new games | 36,939 | 77 in the first 300 of such games | 1, explained below |

By check, as each kind was first seen, over all of them:

| Check | Seen | What became of it |
|---|---|---|
| log truth | about 270 | Lines about nothing: 0 counters (66), "-0 loyalty" and the like (73), counters of a player (7) or a permanent (8) in another number, attached or moved where it was (12), a draw or a mill of none (7). Repaired where they are logged. 86 "goaded" and 11 "chosen" lines were true: too strict |
| hidden stays hidden | 56 | 7 real: a name or a choice in a line all seats read. 49 were made-up scenes whose cards are called like words |
| state-based actions done, the right player acts | 5 | Priority given to a player who hadn't acted. Repaired |
| a face-down card tells nothing | 19 | What was under a face-down card changed a trigger, a count or a line. Repaired |
| the layout doesn't choose | 8 | The first permanent found was taken without asking. Asked now; one is left (two lands that pay the same) |
| an order that matters is asked | 1 | Asked |
| a question means what it says | about 12, then 15 with the later assertions | Offered answers refused, two choices alike, an impossible return or turning face up offered, "you may" missing in the order of triggers. Repaired |
| readable words | 6 | A word said twice. Repaired |
| the other checks | 0 to 2 each | Kept: they are cheap and say what a later change must not break |

Tests of the faults found: `invariantsFaults.test.ts`, `invariantsPrinted.test.ts`; of round 5's: `auditR5.test.ts`. Each fails on the engine before its repair.

The gate's last full run found one more: with a Treasure among what pays, a spell asked for its targets after paying, so the Treasure couldn't be
aimed at and a mode with nothing else to aim at was offered and then refused (601.2c comes before 601.2h). Targets come first now. It also showed a slip of
a check: two cards with a hidden half changed at once were put back under one name.

**Tightened because they were too strict**: a permanent goaded or a color chosen again (it lasts longer, so it is said); combat steps after a second
declaration; a refusal in the question's own words ("choose at most …"); a face-down card an effect shows to everyone; a copy of the same card; the actor
remembered through a chain of answers; what is written down only for cards that listen; who owns a permanent when a card asks just that; a copy that
leaves the battlefield in the step; cards of a library put back in order and then shuffled; a "may" about a hand (asking nothing would tell the
others there is nothing) or about "each".

**After round 6** (`docs/ENGINE_AUDIT.md`): the staged scenes of round 6 are in the corpus (59,112 steps). What they add is set up by hand: libraries cut short, a 0/0 and a planeswalker without counters put
on the table. One check was too strict: an owner asked about the command zone early, with another question in between, counts as asked. The small-deck games found three faults, now repaired: mana spent that had
kept a damaged creature indestructible, an attachment offered with nothing to attach, drawn cards not named after a forced discard.

**After the seams work** (`docs/ENGINE_SEAMS.md`): the checks also run over the staged seam scenes (`corpus.ts seams`, 9,462 steps) and the matrix (`corpus.ts matrix`, 38,722 steps), and
four checks of words were added. What they found, repaired: two triggers about different players that read the same, a control effect left on a card exiled with its player, a computer
that tapped for mana what the same cost taps. Too strict, mended: the copy of a prepared creature's spell in exile (723.3a), the record a waiting trigger carries, priority after a spell cast as something
else resolves (117.3b), a permanent that enters and dies in one step. Still said and standing: scenes put on the table by hand (an Aura on nothing, a 0/0, a planeswalker without counters, two legends)
until the first thing happens; "stays in exile" said by an event that moves nothing (S-RZ-23); a list of names in alphabetical order, where the check's decoy sorts elsewhere (f-24068); the card a
player had just cast in the open as they left the game (f-24011).

**What is still reported, and why it stands**: five library scenes and R1-201 start from a table no game reaches, or differ in bookkeeping only. A few
things can be begun and then not done (conspire with one creature, a mode whose cost can't be paid, "does an effect let you cast it?" answered no): the engine
refuses and says why (R2-167, R3-007, R4-219, R5-202, f-17141:111). f-15011:195 is a copy about to leave and come back as itself, f-15023:234 a card turning
to its other face in that step: both rightly depend on the card. f-15077:81 pays with the first of two lands that give the same. R3-031 asks the order of two cards with one name. One old script, a probe of R3-028, no longer
fits the questions asked and gets stuck: the script, not the engine.

## Round 5: did it work?

One fresh round, 220 interactions, seed 20261230, on the engine with everything the checks had found repaired. Judged as the four before it.

| | Round 5 | 95% interval | Round 4 | Round 3 | Round 2 | Round 1 |
|---|---|---|---|---|---|---|
| **Wrong results** (wrong board or outcome, or a choice taken away) | **13 of 217 = 6.0%** | 3.5 to 10.0% | 8 = 3.7% | 16 = 7.6% | 15 = 6.9% | 31 = 14.2% |
| of them a wrong board or outcome | 4 = 1.8% | 0.7 to 4.6% | 4 | 13 | 9 | 18 |
| of them a choice taken away | 9 = 4.1% | 2.2 to 7.7% | 4 | 3 | 6 | 13 |
| **Misleading text only** | **8 of 217 = 3.7%** | 1.9 to 7.1% | 13 = 6.0% | 9 = 4.3% | 7 = 3.2% | 10 = 4.6% |

**Wrong results are not under 2%. The engine can't be called done on correctness, and gate 2 is not passed.**

- A wrong board or outcome alone is 1.8%, but on four cases: the interval reaches well over 2%.
- It is higher than round 4 (8 wrong results, 3.7%), a difference chance can make in a sample this size. The total, 21 wrong, is the same. So the checks
  brought no improvement that shows in the rate.
- Some kinds didn't appear: no priority fault, no order unasked, no read of a printed card (round 4 had 0, 1 and 3 of them, so that proves little either).
  Three false log lines did, and eight faults in questions, though both have a check. **As they stood before the round they catch 2 of the 21 faults** (R5-079, 150). With what was added after it they catch 10
  (R5-023, 035, 057, 059, 079, 081, 112, 150, 174, 212); that is hindsight, not a forecast.
- The other 11 need someone who has read the card: a target that no longer fits its words (R5-017), a word that says something else (034, 037, 042, 169), "other"
  that leaves out the source (069, 198), madness (058), an earlier answer not told (205), a kind asked too early (206), a win told as a loss (216).
- All 21 are repaired. The rate after these repairs is unknown: no fresh sample was played on them.
- Counted apart: the line "hand → graveyard" of a spell that had resolved stood in 81 of the 220 transcripts. It was there in every round and no auditor counted
  it. Counting it, misleading text would be over a third. It says "stack → graveyard" now.

## What is deliberately not checked

- **Whether a card's record says what the card says.** The checks believe the record. That was compared card by card in the clause pass (`docs/ENGINE_CLAUSE_PASS.md`); new or changed cards show in its ledger's `check`.
- **Whether a rule was applied at all**, unless its absence leaves an impossible table. No check knows that a card should have done something more.
- **Whether every legal choice was offered.** They try what is offered; what is missing they can't see, unless the layout decided it.
- **Whether a sentence is true.** Only holes, code words, two alike, and lines that name a zone, a number or a change.
- **Order inside one resolution** (a later part that reads the board too early) and last-known information.
- **The AI's choices.** (The costs it began and couldn't pay came from mana of mixed colors spent on "X mana of any one color"; repaired in the clause pass.)
- **The phone.** Nothing here ran on one: what a sheet looks like, or whether a tap reaches it, isn't covered.

## What would bring it down

More rounds of the same kind find about 20 new faults each time, spread over the records and the rarely used rules. The checks keep repaired kinds from
coming back. The kind left over is "the engine never asked, or never knew", and only a comparison with the card itself finds that: reading every record of the 35
decks against its card, clause by clause, for the choices it gives and the words of its questions, would reach most of the 11 above.
