# General checks of the rules engine (invariants)

The four rounds of `docs/ENGINE_AUDIT.md` found the same few kinds of fault over and over, each time in another card. These checks look for the
kinds, not the cards: they know the rules, never a card, and run after every step of every game and scene we have.

Code: `rules/scripts/invariants/`. Tests: `invariants.test.ts` (each check is silent on right play and speaks at a planted fault),
`invariantsPlay.test.ts` (a fast part of the library, in the normal suite), `invariantsFaults.test.ts` and `invariantsPrinted.test.ts` (every fault
they found, failing before its repair), `printedReads.test.ts` (no new read of a printed card without a reason).

```bash
npx tsx rules/scripts/invariants/corpus.ts library --deep --shards 2             # the replay library
npx tsx rules/scripts/invariants/corpus.ts stages --deep --every 6 --shards 2    # every staged interaction of the audit
npx tsx rules/scripts/invariants/corpus.ts focus --count 100 --seed 9001 --deep --every 4 --shards 2   # new games of small decks
npx tsx rules/scripts/invariants/step.ts f-9126:64 2                             # look at one step (and the 2 before it)
npx tsx rules/scripts/stability.ts                                               # the gate: runs them in its games too
```

## What went wrong before

All 109 faults of rounds 1 to 4 by root cause (`rules/data/auditFaults.json`): 44 wrong results, 26 choices taken away, 39 misleading texts.

| Root cause | Faults | Wrong result | Choice taken | Text | Rounds 1 / 2 / 3 / 4 | Checked by |
|---|---|---|---|---|---|---|
| The log says something else than what changed | 19 | 0 | 0 | 19 | 5 / 3 / 1 / 10 | log truth; no replaced event logged |
| Priority or a step of the turn goes wrong | 14 | 14 | 0 | 0 | 3 / 4 / 7 / 0 | the right player acts; the steps of combat follow |
| An order that matters isn't asked | 12 | 0 | 12 | 0 | 5 / 5 / 1 / 1 | an order that matters is asked; the layout doesn't choose |
| A note says it wrong | 9 | 0 | 0 | 9 | 2 / 3 / 3 / 1 | readable words (holes and nonsense only) |
| A rule isn't applied at all | 8 | 5 | 3 | 0 | 4 / 1 / 1 / 2 | state-based actions; otherwise **not caught** |
| "It", "that", "other" mean another object | 7 | 5 | 0 | 2 | 4 / 1 / 1 / 1 | nothing dangles, in part |
| A question says it wrong | 7 | 0 | 0 | 7 | 3 / 0 / 3 / 1 | a question means what it says, readable words, in part |
| A question comes before what it is about is shown | 7 | 0 | 7 | 0 | 5 / 0 / 2 / 0 | a question means what it says |
| A choice isn't asked | 6 | 3 | 3 | 0 | 5 / 0 / 0 / 1 | the layout doesn't choose, in part |
| A later part of a resolution reads the board before the earlier one | 5 | 5 | 0 | 0 | 2 / 1 / 2 / 0 | **not caught** |
| Costs and mana | 5 | 3 | 1 | 1 | 1 / 2 / 1 / 1 | taken back is as it was, in part |
| The printed card is read, not what the object is now | 4 | 4 | 0 | 0 | 1 / 0 / 0 / 3 | the five comparisons with a twin; the guard on reads |
| Permissions and timing | 4 | 4 | 0 | 0 | 0 / 2 / 2 / 0 | **not caught** |
| Last-known information | 2 | 1 | 0 | 1 | 1 / 0 / 1 / 0 | **not caught** |

## The checks

"Cheap" ones read the step that was made. "Comparing" ones change something that must not matter, play the same step again and ask for the same result.

| Check | What must hold | Rules | Audit faults it would have caught |
|---|---|---|---|
| **log truth** | Each line about an object or player matches what the event changed, with the real number | 701.26, 121.4, 122.1, 701.3b, 701.21a | R4-067, 102, 107, 148, 150, 160, 185, and their like |
| **no replaced event logged** | A replaced event isn't logged beside what happened instead | 614.6 | R3-073 |
| **nothing happens unsaid** | What left the stack is in its history; nothing disappears from a public zone; nothing indestructible is destroyed | 405.1, 608.2n, 702.12b | none (my own) |
| **one zone each** | One zone per object, its owner's; tokens only on the battlefield; what leaves loses tapped, counters, copy, control | 400.1, 400.3, 400.7, 111.7, 304.4, 704.5d | R2-190 in part |
| **a commander may go home** | A commander in a graveyard or exile is there only after its owner was asked | 903.9a, 704.6d | none (my own) |
| **state-based actions done** | Nobody has priority while a state-based action is due | 704.3, 704.5, 704.6c | none (my own) |
| **what lasts ends** | Effects and damage are gone when their time is over | 514.2, 511.3, 611.2b, 120.6 | none (my own) |
| **nothing dangles** | What is remembered of an object goes with it; attackers and blockers are creatures on the battlefield | 400.7, 506.4, 611.2c | R2-190 |
| **the right player acts** | Active player after a resolution or a new step; who acted, after acting; then round the table | 117.3a-d, 603.3d, 800.4j | R1-132, 141, 187, R2-060, 061, 158, 160, R3-012, 039, 103, 127, 170 |
| **the steps of combat follow** | Attackers declared: the blockers and damage steps come | 506.1, 508.8 | R3-123, 195 |
| **readable words** | No hole, id, code word, "minus nothing" or doubled word in anything a player reads | the owner's rule | none exactly |
| **a copy is what it copies** | The card under a copy may be any card | 707.2 | of the class of R4-166, 195 |
| **only the face that is up counts** | The face that is down may be any face | 712.8a-e, 202.3b | the same |
| **only the half that is there counts** | An adventurer's spell half and a Room's locked door may be anything | 715.4, 709.5 | R4-195 |
| **a face-down card tells nothing** | The card under it may be any card, for whoever may not look | 708.2, 708.5 | the same |
| **who controls it counts** | A borrowed permanent may be anybody's card | 109.5, 108.4 | R4-192 in part |
| **hidden stays hidden** | No seat is sent what it may not know | 400.2, 701.20a, 708.5 | none (the stability gate's, now everywhere) |
| **an order that matters is asked** | Triggers stacked without asking come out the same either way round | 603.3b | R1-003, 038, 075, 191, R2-140, 193, R3-176, R4-194 |
| **the layout doesn't choose** | The battlefield laid out the other way round gives the same result | 608.2d, 616.1, 101.4 | R1-035, R4-204 in part |
| **a question means what it says** | Every answer offered is accepted, limits can be met, no two choices read alike, what was drawn or milled is shown with it | 608.2c-d, 601.2c, 121.2 | R1-079, 130, 137, 158, R3-165, 198 |
| **taken back is as it was** | Dropping a cast or activation half way puts everything back | 601.2, 602.2, 734.1 | R2-171 |

Beside them, a guard on the source: `printedReads.ts` finds, with the types of the compiler, every place that reads a printed card (1,363 when it was
written). Each has its reason in `printedReads.allow.json`; a new one fails the suite. Reasons that begin with "OPEN" are known to be wrong or rough.
