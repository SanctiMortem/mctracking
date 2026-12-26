# What changed in the replay library, and why

A game here changes only through `npx tsx rules/scripts/replay-library.ts accept "the rule and why"`, which adds its
reason and the differences below. Read them in review: each one is a game that now goes another way
(docs/ENGINE_STABILITY.md).

## 2026-12-25: first recorded

21 games of the computer against itself and 308 scenes from the rules tests, on the engine as gate 3 left it.

## 2026-12-26: hidden information: 'choose a card name' and the creature types put first are of the cards the player knows, not of every card at the table; the recorded answers are places in that list

- two-5031 (Scion of the Ur-Dragon v Hearthhull): 1 difference; the computer plays on from line 176
  - turn 14, main2, line 145 (answer, seat 1): the table came out different; back on course at line 150
- two-5050 (Yarus v Tyvar the Bellicose): 2 differences; the recorded actions still stand
  - turn 9, main1, line 64 (pass, seat 1): something out of sight came out different: cards.c189.chosen.creature_type; back on course at line 64
  - turn 14, main2, line 147 (pass, seat 0): the table came out different; back on course at line 149
