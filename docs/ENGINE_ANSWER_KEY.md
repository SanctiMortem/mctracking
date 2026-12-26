# The engine's answer key

Every interaction judged in the audit rounds (`docs/ENGINE_AUDIT.md`), with what the rules require of it as checks a machine holds against the engine on
every change. How it works and how to add to it: `rules/scripts/answer-key/README.md`. The number: `npx tsx rules/scripts/answer-key/score.ts`
(under a minute). The gate: `__tests__/unit/rules/answerKey*.test.ts`.

**State: rounds 5 and 6 are in (2026-12-26). Rounds 4 to 1 are to come.**

| Round | Items | Facts | Hold | Known faults | Manual | Items wrong today | The same key on the engine the round measured |
|---|---|---|---|---|---|---|---|
| 5 | 220 | 1,206 | 1,204 | 1 | 1 | 1 (0.5%) | 22 (10.0%; the judges had 21) |
| 6 | 220 | 1,238 | 1,234 | 3 | 1 | 3 (1.4%) | 16 (7.3%; the judges had 14) |

**What the number is not.** It is not the engine's error rate. These interactions were looked at, and what was wrong in them was repaired; only a fresh random round
measures the rate. The key tells whether what was right stays right, and what was repaired stays repaired.

## Open faults

The judges let all four facts pass (R6-198 was called wrong, for something else), and all four fail on their round's engine too: no later repair broke them, the judges didn't see them.
Each was confirmed by somebody who hadn't seen the first opinion.

| Fact | Kind | Rule | What the rules require | What the engine does |
|---|---|---|---|---|
| R5-035.4 | choice | 601.2g-h, 118.3a, 106.4 | A player who taps two Forests for a {1}{G} spell while {W} floats may pay with {G}{G} and keep the {W} | Generic mana is taken from the pool in a fixed order, W U B R G (`spendPool`, `rules/engine/mana.ts`); the {W} is spent, a {G} is left, nobody is asked. {W}{W} later in the phase is one short |
| R6-202.0 | choice | 106.1b, 605.4a, 608.2d | The colour of "one mana of any color" from a triggered mana ability is chosen as the ability resolves | It floats as "any" and gets its colour as it is spent; nobody is asked. (Other mana of any colour is asked about.) |
| R6-198.0 | choice | 701.23a, 608.2d | A search of "library and/or graveyard" may be of the library alone | Offers both, or the graveyard alone. The result is the same as choosing both and taking the card from the library, so nothing is lost but the option |
| R6-092.0 | result | 723.3c | A prepared creature's copy is in exile | The permanent is marked as prepared and the copy can be cast, but no card is in exile |

## How it was made

1. Every item can be played alone; each line of its transcript keeps the table as it stood then.
2. For each expected fact somebody who saw the scene, the plays and the questions but **no result** wrote the checks. Of 2,418 facts, 143 didn't hold at first.
3. Each of the 143 was looked at against the rules: 115 checks were badly written (wrong moment, leaning on words), 17 facts belonged to four scenes that stopped short or stacked
   triggers by an old label (scripts put right), 7 expectations were wrong by the rules (as the rounds had settled; the corrected fact is in the key with why), the last 4 are the open faults.
4. A reviewer who knew none of this got every fault and one in eight of the rewritten checks. They rejected three that had been rewritten to what the
   engine does; those are open faults now.
5. The key was then held against the engines the rounds had measured (`d32f6674`, `9e9cea20`). **The expected facts alone caught 12 of the 35 items the judges had called wrong**: the other 23 faults were in what
   a question or a log line said, or in a choice nobody had written down. 26 facts were added for them, each shown to fail on the engine of its round and to hold today. Now all 35 are caught.

## By hand

13 facts expect a refusal where the app lets a play through with a note ("doesn't cover {4}; pay it by hand"), as the audit's rules settle it. The
checks demand the note. They are marked `by_design` and counted apart.

## Manual

| Fact | Why no check |
|---|---|
| R5-084.5 | the token never dies in this play, so nothing shows whether it would copy itself |
| R6-086.5 | no Forest is tapped after the permanent in question is gone, so nothing shows what the Forests make |

## What the key cannot see

- Anything no fact says. An unnamed fault in an item called right (a misleading line, a question's words) stays unseen: step 5 shows how large that part is. The four open faults were such ones.
- How much damage a creature or planeswalker was dealt when it dies of it: no log line and no board says it (R5-002.3, R5-080.4, R6-072.1, R6-195.4, R6-204.1). The death is checked, not the number.
- The zone a card is in halfway through a resolution: the engine changes the table once, at the end. The order is read from the log.
- What the phone draws. It plays the engine, not the app; the log is read as seat 0 reads it.
- The expectations of a round were written by one auditor; where that auditor and the judge shared a mistake, so does the key.
- Shuffles and dice are fixed by the stage.
