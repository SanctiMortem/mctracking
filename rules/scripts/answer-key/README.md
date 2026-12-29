# The engine's answer key

Every interaction judged in the audit rounds, with what the rules require of it written as checks a machine can hold against the
engine, on every change, with no judge. Numbers, open faults and what the key can't see: `docs/ENGINE_ANSWER_KEY.md`.

| File | What it is |
|---|---|
| `trace.ts` | plays one item alone and returns every line with the table as it stood then, the questions, the refusals, the stack |
| `checks.ts` | the vocabulary and the one evaluator |
| `general.ts` | the eight facts every item has with nobody writing them: who is asked, what the log says changed, what the notes say, where a jump ends, whether combat's last moments were given, whether blocks were asked, whether somebody could always go on (after a move by hand too), whether a note says until when. Counted apart |
| `key.ts` | the key on disk (`rules/data/answer-key/round<N>.json`), a play held against it |
| `show.ts` | an item for its author: `--blind` (plays, moments, questions, no results) or in full |
| `draft.ts` | drafts into the key: checks their form, merges them with the auditors' words |
| `score.ts` | the number |

```bash
npx tsx rules/scripts/answer-key/score.ts                    # all rounds, 3 processes
npx tsx rules/scripts/answer-key/score.ts --round 6 --list   # one round, with what fails and what is there instead
npx tsx rules/scripts/answer-key/score.ts --only R6-001,R6-002 --list
npx tsx rules/scripts/answer-key/show.ts R6-001              # expectation and transcript
```

## Adding an audited or staged scene

1. Put its line of play in `rules/scripts/audit/rounds/r<N>-<batch>.ts` (`play({ 'R7-001'() { … } })`) and what the rules require, written before
   anything was run, in `rules/data/audit/round<N>/expected-<batch>.json`. Seam scenes take a round number of their own.
2. `show.ts --round N --out dir`. Somebody who has **not** read the transcript writes the checks from `*.blind.txt` (below), as
   `[{ "id": "R7-001", "facts": [ [check, …], … ] }]`, one list per expected fact, in order.
3. `draft.ts lint file.json --items dir` (form and moments only, says nothing of results), then `draft.ts merge --round N files…`.
4. `score.ts --round N --list`. For each failure: the check is wrong (fix the check, from the rule, never from what the engine did), the scene
   no longer sets up (fix the script), or the engine is wrong (mark it `known_fault` and record it in `docs/ENGINE_ANSWER_KEY.md`; somebody who hasn't
   seen the first opinion confirms it from the rule). Single facts are changed with `draft.ts patch`; `score.ts --patch` tries a patch first.
5. For every item the judges called wrong, make sure that a fact holds **the fault they found**, not only what was expected beforehand (the expected facts
   alone caught 58 of 144). Add one with `draft.ts patch` under the key `"R7-001+"` (`what`, `rule`, `checks`), and prove it: it fails on the engine the
   round measured and holds on the repaired one. (`git archive <commit> rules game | tar -x` into a folder with links to `node_modules` and `rules/data/generated`; copy today's
   `rules/scripts/audit`, `rules/scripts/answer-key`, `rules/data/audit` and `rules/data/answer-key` over it; run `score.ts` there.)
6. The general facts need nothing written. A `GENERAL` line in the score is a fault of the engine or of `general.ts` (a table a script set by hand): find out which; both count as a failure.
7. A repair that makes a known fault hold fails the suite until the mark is taken off: the count may only go down.

## Writing checks

A fact holds when **all** its checks hold. Write what the fact says, all of it that is decisive, and nothing it doesn't say. Never weaken a check to
fit the engine. A play the app lets through with a note for the table is `by_design` and its check demands the note. A fact that can't honestly be checked: `{ "manual": "why" }` instead of the list.

Seats: You 0, Opp 1, Cara 2, Dani 3. Patterns are regular expressions, upper or lower case alike. `Num`: `3`, `">=2"`, `"<=1"`, `"!=0"`.

**Moments** (`at`, `from`, `to`, `since`): the title of a snapshot in the timeline, `"Bolt resolved"`; the second with that title `"Bolt resolved#2"`; `"@pattern"` the
first line that matches (`"@casts Lab Bolt"`; `"@casts Lab Bolt#2"`), with the table as it stood **before** that play; `"after:@pattern"` once that play is over;
`"before:Bolt resolved"`; `"start"`; `"end"` (what you get when it is left out). A snapshot shows the table as it is at that moment.

| Check | Says |
|---|---|
| `{"card":"Lab Bear","of":0,"in":"battlefield","at":M,"n":2,"is":{…}}` | that many cards of that name are there with those properties. `of`: controller on the battlefield, else whose zone. `in` left out: battlefield; also graveyard, exile, hand, command, library, stack, phased. `n` left out: at least one; `0`: none. `"all":true`: every one there. Name: exact, `"/pattern/"`, or `"*"`; a double-faced card answers to either face, a copy to both names. `"where":"top"`/`"bottom"` of the library |
| `is` | `pt:"3/3"`, `power`, `toughness`, `counters:{"+1/+1":2,"loyalty":4}`, `tapped`, `token`, `faceDown`, `commander`, `attacking:true` or the seat attacked, `blocking`, `blocks:["Lab Bear"]` (all the attackers it blocks, by name; `[]`: none) or `blocks:{"as":"Lab Ox","at":M}` (the very attackers a card of that name was blocking at that moment: for two of one name), `types:["Creature","Elf"]`, `notTypes`, `kw:["flying"]`, `notKw`, `colors:"WG"` (exactly; `""` colorless), `mv` (on the stack with the X chosen, 202.3e), `damage`, `controller`, `owner`, `name` (as it is now), `on:"Lab Bear"` (attached to; `null`: nothing), `copyOf`, `noAbilities`, `enteredThisTurn`, `chosen` |
| `{"player":1,"life":37}` | also `poison`, `hand`, `library`, `graveyard`, `exile`, `lands`, `untappedLands`, `tappedLands`, `creatures`, `permanents`, `cmdDamage`, `counters:{"energy":2}`, `lost`, `monarch`, `initiative`, `blessed`; `at`. With `"since":M` the numbers are the **change** from then (`"life":-3`) |
| `{"asked":1,"text":"counter","kind":"pay","n":1}` | that seat (`null`: any) was asked. `kind`: may, pay, choose_objects, order_library, choose_option, search, number, dig, roll, choose_modes, order_items, divide. `offers`/`not`: names offered or not (players: You, Opp…; twice for two of them). `options`: patterns among the options. `min`, `max` (of a divide: the total). `answer`. `n:0`: never asked. `from`, `to` |
| `{"refused":"casts Lab Bolt"}`, `{"allowed":"casts Lab Bolt"}` | a play in the timeline (a line with `>`) was refused / was accepted at least once |
| `{"stacked":"^Lab Bear .*trigger","n":2,"from":M,"to":M}` | that many items matching were put on the stack in that stretch. An item reads `Name [Controller]: spell, triggered or activated: text → targets`: match on the name, the seat's name, the kind, the target; the text after it is the engine's own |
| `{"stack":["^Lab Bolt","^Rancor"],"size":2,"at":M,"not":["…"]}` | what is on the stack then, bottom first |
| `{"mana":0,"total":3,"is":{"G":3},"at":M}` | mana floating |
| `{"turn":8,"step":"main1","active":0,"priority":1,"at":M}` | steps: untap, upkeep, draw, main1, beginning_of_combat, declare_attackers, declare_blockers, combat_damage, end_of_combat, main2, end, cleanup |
| `{"line":"pattern","n":0,"in":"log"}` | lines the players read (log, note, question, action; left out: any). For words and order only; prefer the table |
| `{"line":"first strike.*Bear deals 3 to Ox","in":"damage"}` | the combat damage of one damage step as it was dealt (after prevention), in one line of the transcript: `damage: Combat damage (first strike): Bear deals 3 to Ox · Unblocked: Elf deals 1 to Opp · Wurm: 2 tramples over to Opp`. As a moment (`"@^  damage: "`, `"@^  damage: #2"`) it is the table right before that damage. Life, zones and counters are always known there; everything the engine keeps itself (damage marked, attackers, blockers, keywords, types, sizes, the stack, mana, priority) only where the script stopped (`Stage.stays`, `Stage.toDamage`): else the check fails and says so. `order` does not read this line. Where the engine keeps no record of a step (two more combats, or the end of the turn, in the same action) the line says `not known`, and a check with `n` over it fails |
| `{"order":["a","b"]}` | lines in this order |
| `{"any":[[…],[…]]}` | one of these lists holds, where the rules leave it open |

Things to know: the engine works out a whole resolution (or a whole step's damage and what it leads to) and changes the table once, so while a question
is open the table is still as it was **before** that resolution began. What happened in between is told by the log lines, in order: "exiled first, then moved to
the command zone" is `{"order":["Skullbriar.*exile","Skullbriar.*command zone"]}`, not a zone at the question. `attacking` and `blocking` are true
only while that combat lasts: where the script runs on to the end of combat, use the play allowed and the damage dealt. A play taken back
for want of a target was on the stack for a moment, and `stacked` counts it: use `stack` afterwards. Tokens stay out of the game once gone (a dead token is in no zone). A spell being cast isn't in `hand`. A question a player must be given and isn't in the
timeline is a fact to write all the same: it should fail. "Costs {3}" is `tappedLands` changed by 3 over the cast, `{"player":0,"since":"@casts X","at":"after:@casts X","tappedLands":3}`,
plus the play allowed. "Draws a card" is `hand` over the stretch, minding the card that left it. "Isn't destroyed" is the card still there.
