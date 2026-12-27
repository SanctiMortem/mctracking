# Seam scenes

Scenes where two or three parts of the engine meet (`docs/ENGINE_SEAMS.md`). Same table, same dice, no randomness: every run plays the same.

    npx tsx rules/scripts/seams/suite.ts [03 S-CZ-04 …]     # all, a file, or some scenes; prints what differs
    npx tsx rules/scripts/seams/suite.ts --show S-CZ-04     # one transcript

A scene (`kit.ts`) is a table, a line of play, and facts: a neutral question (`ask`), its one answer by the rules (`be`), the rule, and how it is read off the
table (`see`). Facts are written before the engine plays the scene, by somebody who hasn't looked at the engine. `--blind` writes the scenes without the answers for a
second judge; `--opinion` compares. The suite runs in jest too (`seamScenes.test.ts`).

`uncovered.ts` lists the scenes a card's record can't be written for yet, each with what is missing. The answer key's score (`rules/scripts/answer-key/score.ts`) counts this suite and the matrix too.
