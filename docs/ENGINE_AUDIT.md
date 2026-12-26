# Engine audit: random interactions until under 2% wrong (gate 2)

How often does the rules engine get an interaction wrong that nobody picked by hand? Each round takes a fresh random sample of at least 200
interactions from the app's 35 decks, writes down what the rules require before anything is run, plays it through the live engine with the real
cards, and judges the transcript. The gate is passed when two rounds in a row come back under 2% wrong.

Method, roles and file formats: `rules/scripts/audit/README.md`. Data: `rules/data/audit/round<N>/`. The lines of play: `rules/scripts/audit/rounds/`.
Rate: wrong ÷ (right + wrong). "Wrong" includes a right board with a question or log line that would mislead the player. By hand and not set up are
counted apart.


Settling rules, fixed in rounds 1 and 2 and applied to every round alike:
- a choice the rules give a player that was never asked is wrong, even when the likely answer was taken;
- a public line (log or note) that states something false is wrong; a clumsy or unclear one is a remark (`words` in the judged files);
- a short or unexplained play let through with a note for the table is the owner's design: by hand. Without a note, or when the player could and did pay, it is wrong.

## Trend

| Round | Seed | Engine | Played | Right | Wrong | By hand | Not set up | Rate |
|---|---|---|---|---|---|---|---|---|
| 1 | 20261226 | before any repair | 220 | 181 | 37 | 2 | 0 | **17.0%** |
| 2 | 20261227 | 40728ee3 (round 1 repairs) | 220 | 199 | 17 | 4 | 0 | **7.9%** |
<!-- trend -->

By kind, wrong ÷ judged: see `npx tsx rules/scripts/audit/score.ts --round N`.

## Round 1

Sample: 220 items, seed 20261226, all 35 decks (8 auditors, 2 to 3 runners, 2 second opinions on 73 ids). First scored 34 wrong. Three verdicts were
moved to wrong later, when round 2 counted the same omission or false line as wrong (R1-020, R1-082, R1-174).

| Id | Rule | Fault | Repair |
|---|---|---|---|
| R1-001 | 603.4, 603.12 | A "when you do, if …" trigger went on the stack without checking its condition | condition judged as it triggers |
| R1-003, 038, 075, 191 | 603.3b | Different simultaneous triggers stacked in a fixed order | their controller orders them; identical ones are not asked about |
| R1-009, 021 | 601.2a | A cast from the library logged as "library to exile" | logged as casting |
| R1-016, 202 | 608.2c, 614.16 | A later instruction missed counters a replacement had added | later instructions read events as replaced |
| R1-020 | 114.5 | Log called an emblem a token | own wording (repaired in round 2) |
| R1-023 | 400.7a | An ability given to a permanent spell was lost as it resolved | carried over |
| R1-034 | 509.1b | "No more than one blocker" announced as "can't block" | says the limit |
| R1-035 | 608.2g | Several free casts in a fixed order | one question, in the order picked |
| R1-036 | 608.2h | A target question gave an amount of 0 that depends on the target | amounts of an unchosen target are left out |
| R1-040 | 702.189a, 500.5 | Trigger label showed one mana for N, and a false end | amount shown; the end left out when something keeps the mana |
| R1-048 | 613.4 | A power that counts counters on several permanents had no value | counted |
| R1-058 | 120.4b | Damage summary ignored replacement effects | planned damage after replacement and prevention |
| R1-063 | 701.23a | "Library and/or graveyard" always searched and shuffled the library | asks where |
| R1-067 | 608.2c | "The fourth time it resolves" came a time early | resolutions counted per ability |
| R1-071 | 603.2d | Extra triggers also for abilities of cards in the graveyard | permanents only |
| R1-076 | 614.12, 603.6a, 120.3e | An entry choice wasn't seen by enters triggers; "other creatures" covered its source | both read as the rules say |
| R1-079, 130, 137, 158 | 608.2c | A choice after a mill or draw came without showing the cards | the question shows what was milled or drawn so far |
| R1-082 | 616.1e | "Enters tapped" against "enters untapped": nobody asked | asked once, remembered (repaired in round 2) |
| R1-087 | 101.4b | A later player wasn't told what an earlier one chose | the question says it |
| R1-094 | 113.7a, 608.2h | Damage by a source that had left lost its colour | last known information |
| R1-099 | — | A trigger label dropped the qualifiers of what X counts | full words |
| R1-104 | 107.3a, 601.2h | "Sacrifice X" took one | X of them |
| R1-123, 127 | 608.2h, 202.3 | "Other" counted from the wrong object, or counted the source | "other" leaves out the right one everywhere |
| R1-174 | 401.7 | "Third from the top" logged as cards put on top | one move, said as it is (repaired in round 2) |
| R1-179 | 603.3d | A target behind "if you do" was never asked | asked as the trigger goes on the stack |
| R1-184, 201 | 608.2d | An optional search counted as done; a tax note left out "noncreature" | the search asks first; the note is whole |
| R1-207 | 701.26a, 608.2d | "Unless they tap it" offered for a tapped permanent | not offered |

Disagreements between auditors: 3 of 73. R1-079 and R1-087 (right → wrong: the player decides without what the rules let them know, 608.2c, 101.4b) and
R1-201 (by hand → wrong: the optional search was taken without asking, 608.2d); all three settled for the second auditor.
By hand: R1-010 (a short payment, noted) and R1-172 (controlling another player's turn, left to the table with a note).

## Round 2

Sample: 220 items, seed 20261227, nothing reused, all 35 decks (8 auditors, 4 runners, 2 second opinions on 61 ids).

| Id | Rule | Fault | Repair |
|---|---|---|---|
| R2-006 | 118.9d, 608.2g | Kicker on a free cast during a resolution: counted as paid, nothing collected | paid from the player's lands, and said |
| R2-013 | 601.3 | A permission's note named one owner for cards of two | every owner named |
| R2-029 | 110.4a | An instant or sorcery offered as a "permanent card" | left out |
| R2-040 | 500.5 | Note said kept mana lasts only until the end of the step | knows what keeps it |
| R2-057, 063, 089 | 616.1, 616.1e | "Enters tapped" against "enters untapped": nobody asked | asked once, remembered |
| R2-083 | 608.2c, 700.9 | A group effect didn't see counters put earlier in the same resolution | reads the board as the earlier parts left it |
| R2-136 | 401.7 | "Third from the top" logged as cards put on top | one move, said as it is |
| R2-140, 193 | 603.3b | One ability triggered for two different cards: order not asked | asked when they do something with or by each card, or with different numbers |
| R2-145 | 601.3, 601.2e | A cast from the graveyard whose own condition was unmet went through in silence | refused, saying the condition |
| R2-150 | 114.5 | Log called an emblem a token | own wording |
| R2-171 | 734.1, 601.2c | A cast paid with sacrificed Treasures couldn't be taken back | everything paid from open zones is put back as it was |
| R2-190 | 400.7 | "Attacked this turn" kept covering a card that left and came back | a new object hasn't attacked |
| R2-200 | 106.1b | Note said mana "of any type" for any colour | "any colour" |
| R2-212 | 608.2c, 608.2g | "You may cast the discarded card" left to the table | offered during the resolution |

Disagreements: 5 of 61, all settled for the second auditor. R2-006 (by hand → wrong: a legal payment not collected, not a short one), R2-013 and R2-150
(right → wrong: a false public line), R2-057 and R2-063 (right → wrong: the same unasked choice as R2-089).
By hand: R2-016, R2-021, R2-028, R2-103, each a short or unexplained play let through with a note.
Also repaired from the auditors' remarks: log lines that showed the engine's own marks ("Chose 3 for …"), "Life −0", the refusals for a spent permission and
for a third land, attackers that read the same in the block question, a card that alone breaks a total limit no longer offered, a wrong rule number (734).
