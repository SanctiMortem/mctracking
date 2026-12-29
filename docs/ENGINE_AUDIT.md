# Engine audit: random interactions until under 2% wrong (gate 2)

How often does the rules engine get an interaction wrong that nobody picked by hand? Each round takes a fresh random sample of at least 200
interactions from the app's 35 decks, writes down what the rules require before anything is run, plays it through the live engine with the real
cards, and judges the transcript. The gate is passed when two rounds in a row come back under 2% wrong.

Method, roles and file formats: `rules/scripts/audit/README.md`. Data: `rules/data/audit/round<N>/`. The lines of play: `rules/scripts/audit/rounds/`.
Rate: wrong ÷ (right + wrong). "Wrong" includes a right board with a question or log line that would mislead the player. By hand and not set up are
counted apart.


## Gate 2, in plain words

**Passed on 27 December 2026, on rounds 7 and 8**: two fresh random samples in a row in which fewer than 2 in 100 interactions came out with a wrong result (a wrong board, or a choice taken from a player).

| Round | Engine | Judged | Wrong results | 95% interval | Misleading text only |
|---|---|---|---|---|---|
| 7 | cf0387f0 | 641 | 5, **0.8%** | 0.3 to 1.8% | 55, 8.6% (6.7 to 11.0%) |
| 8 | 64085d92 | 647 | 5, **0.8%** | 0.3 to 1.8% | 7, 1.1% (0.5 to 2.2%) |
| both | | 1,288 | 10, **0.8%** | 0.4 to 1.4% | 62, 4.8% (3.8 to 6.1%) |

19 interactions of round 7 and 13 of round 8 were left by the engine to the players, with a note, and are in neither count.

**The judging was corrected three times after a round had been scored:** R7b-073 was counted as a wrong result and is right (the card's own ruling); R7b-175 was counted as misleading text and is a wrong result too (its answer key found it); R8a-220 was counted as by hand and is
misleading text (its answer key found it). Without these corrections both rounds would be under 2% wrong results as well.

**Hidden information was not measured by this gate.** For rounds 7 and 8 "no leak" meant that no judge saw one in a transcript, and nothing else. It is not a finding that there was none, and it was reported more strongly than that:
- **The staged check for secrets had played none of it.** It was run three times on 27 December and said "0 violations" each time. It listed round 7's scripts and played nothing of them, and rounds 8 and 9 weren't in its list at all. Its 60,703 steps were all of other rounds.
- **The check of every secret didn't exist yet.** It was written on 27 December (495df0cb), after both rounds had been scored.
- **A real leak was in the engine during both rounds:** the order in which cards from the battlefield are put into a library (401.4, found as R9-167 in round 9). The log's words are public, only their order is secret, so a judge reading a transcript has nothing to stop at. Two readers of round 9 did notice it; in rounds 7 and 8 nobody could be counted on to.
- **The 300 games' own leak check did run on both engines and found 0** (6,001 turns, 69,212 steps, 35 decks, twice). The output for round 8 names 64085d92; the one for round 7 names no commit, and by its time the branch held the code of cf0387f0. That check compares names and ids, not order: it could not find this leak and didn't.

- **The first check for the order of a library missed the very case it was written for.** It looked only at the step in which the order was chosen. In R9-167 something else is asked before the cards move, so the order is told one answer later, and the check said "0 violations" there too. A "0" it gave before 28 December is worth nothing for such a case.

Both checks are mended (28 December), and the other checks for secrets were asked the same question ("What the checks missed until 28 December" in docs/ENGINE_SECRETS.md). The two measured engines were then played again with the mended check for the order of a library:

| Round | Engine | Scenes | Steps | Seats' tables compared | Order told |
|---|---|---|---|---|---|
| 7 | cf0387f0 | 660 | 77,170 | 225,360 | 0 |
| 8 | 64085d92 | 660 | 82,227 | 242,606 | 1 line, R8b-181 |

In R8b-181 the line gave the order of one card and a token. The token ceases to exist (111.7) and which card went on top is public, so nobody learned anything: its verdict stays "right", as ruled by the lead, and round 8 stays 5 of 647. The check now knows the reason, not the item: an order among fewer than two cards that stay cards in a library tells nothing. That the leak was in both engines is certain all the same: six of the 15 tests of `libraryOrder.test.ts` fail on each. The rounds happened not to have two real cards arranged that way.

**All six checks for secrets, at every step of rounds 7, 8, 9 and 12, with today's engine** (4045130e, 28 December):

| Round | Scenes | Steps | Seats' tables compared | Violations | Real leaks |
|---|---|---|---|---|---|
| 7 | 660 | 77,061 | 225,099 | 2 | 0 |
| 8 | 660 | 82,158 | 242,441 | 1 | 0 (miracle, below) |
| 9 | 220 | 32,462 | 100,462 | 2 | 0 |
| 12 | 220 | 29,399 | 87,513 | 6 | 0 |

The 11, each looked at:
- **9 were numbers chosen in secret** (Wheel of Misfortune; R7c-192, R9-191, R12-079, R12-196, R12-200). The check looked on past the last choice, where the card itself has all the numbers revealed together. It now stops there. A number told while the others still choose is found (planted in `secrets.test.ts`).
- **1 was a card seen by right after a shuffle** (R9-045, chance): turned over for all, or drawn by its own player. Other random numbers put other cards there.
- **1 is a miracle** (R8c-006). That its player is asked "a choice" does tell the others that a miracle was drawn. The owner chose to keep this (docs/ENGINE_SECRETS.md), so it is listed and doesn't fail the gate.

The 300 games with the same checks (fd95f839) had 26 such lines in 17 games, every one traced: 16 the numbers of Wheel of Misfortune, 8 the order in which blockers were tapped (public, 509.1), 2 what lay on top after a shuffle and was seen by right. No leak.

After the check was mended, only the scenes that had been flagged were played again, not the four rounds: the change only leaves things out. What is left is R8c-006. This is today's engine: on the engines that were measured only the order of a library was checked (the table above).

**The 0.8% stands as the rate of wrong results the judges found.** It says nothing about leaks.

**What the gate doesn't cover:**
- **Hidden information**, as said above.
- **Phones.** Everything ran on the engine itself. Nobody looked at a screen, and no two phones played.
- **The two newest decks** (Seven of Nine; Daredevil, Fearless Fighter). They have a rate of their own, from round 9 and only with their cards: **3 wrong results of 216, 1.4%** (0.5 to 4.0%), one of them a leak of hidden information (R9-167). One round of 220 can't show that it is under 2%: the interval goes past it. It isn't folded into the gate. The other reading of D-30 would make it 5 of 216, 2.3%.
- **Very large boards.** With 250 or more permanents a step takes longer than the speed budget (`docs/ENGINE_STABILITY.md`), and no interaction of the samples had such a board.
- **Long games and more than three cards at once.** Only the general checks look at those, in the 300 played games.

Settling rules, fixed in rounds 1 and 2 and applied to every round alike:
- a choice the rules give a player that was never asked is wrong, even when the likely answer was taken;
- a public line (log or note) that states something false is wrong; a clumsy or unclear one is a remark (`words` in the judged files);
- (from round 7) leaving out what the choice turns on is misleading text; leaving out an incidental rider is a remark;
- a short or unexplained play let through with a note for the table is the owner's design: by hand. Without a note, or when the player could and did pay, it is wrong.

## Trend

| Round | Seed | Engine | Played | Right | Wrong | By hand | Not set up | Rate |
|---|---|---|---|---|---|---|---|---|
| 1 | 20261226 | before any repair | 220 | 177 | 41 | 2 | 0 | **18.8%** (17.0% before the late finds) |
| 2 | 20261227 | 40728ee3 (round 1 repairs) | 220 | 194 | 22 | 4 | 0 | **10.2%** (7.9% before the late finds) |
| 3 | 20261228 | 4d3ae7dd (round 2 repairs) | 220 | 185 | 25 | 10 | 0 | **11.9%** |
| 4 | 20261229 | c3e976a4 (round 3 repairs) | 220 | 196 | 21 | 3 | 0 | **9.7%** (8.3% before the late finds) |
| 5 | 20261230 | d32f6674 (general checks, and what they found repaired) | 220 | 196 | 21 | 3 | 0 | **9.7%** |
| 6 | 20261231 | 9e9cea20 (every deck card read clause by clause, and what differed repaired) | 220 | 199 | 14 | 7 | 0 | **6.6%** |
| 7 | 20270107, 108, 109 | cf0387f0 (the seams swept by cause, docs/ENGINE_SEAMS.md) | 660 | 582 | 59 | 19 | 0 | **9.2%** |
| 8 | 20270110, 111, 112 | 64085d92 (round 7's faults repaired) | 660 | 635 | 12 | 13 | 0 | **1.9%** |

**Two rounds in a row are under 2% wrong results** (from round 5 on the rate is read in two parts, below): round 7 with 5 of 641, 0.8% (0.3 to 1.8%), round 8 with 5 of 647, 0.8% (0.3 to 1.8%); together 10 of 1,288, 0.8% (0.4 to 1.4%).
What that doesn't cover stands under Round 8, first of all the cards of the two newest decks. Up to round 6 no round came under 3%, and both parts together never under 6%. After round 1 the rate stood at about one interaction in
ten: 10.2, 11.9, 9.7 and 9.7% are the same number as far as 220 samples can tell (the margin is about 4 points either way). Round 6 came out at 6.6%: lower, but still within that margin
of rounds 4 and 5. See "Where it is stuck".

From round 5 on the rate is read in two parts, and the 2% is asked of the first: **wrong results** (a wrong board or outcome, or a choice taken away) and
**misleading text only**. The earlier rounds by the same split:

| Round | Wrong results | Misleading text only |
|---|---|---|
| 1 | 31 of 218, 14.2% | 10, 4.6% |
| 2 | 15 of 216, 6.9% | 7, 3.2% |
| 3 | 16 of 210, 7.6% | 9, 4.3% |
| 4 | 8 of 217, 3.7% | 13, 6.0% |
| 5 | **13 of 217, 6.0%** (3.5 to 10.0%) | **8, 3.7%** (1.9 to 7.1%) |
| 6 | **7 of 213, 3.3%** (1.6 to 6.6%): 5 a wrong board or outcome, 2 a choice taken away | **7, 3.3%** (1.6 to 6.6%) |
| 7 | **5 of 641, 0.8%** (0.3 to 1.8%) | **55 of 641, 8.6%** (6.7 to 11.0%); one single line of it counted once: 19 of 641, 3.0% |
| 8 | **5 of 647, 0.8%** (0.3 to 1.8%): 4 a wrong board or outcome, 1 a choice taken away | **7 of 647, 1.1%** (0.5 to 2.2%) |


The late finds. A second auditor in round 3 noticed that after a trigger's target was chosen, priority went to the player who chose it instead of the
active player (117.3b). The transcripts of all three rounds were searched for it: five more items in round 3 and seven in rounds 1 and 2
(R1-132, 141, 187, R2-060, 061, 158, 160) had been judged right with it. They count as wrong above. It means the earlier rates were slightly flattering, and
that a judge reading board and questions can miss a fault in who may act.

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

## Round 3

Sample: 220 items, seed 20261228, nothing reused, all 35 decks (8 auditors, 4 runners, 2 second opinions on 69 ids).

| Id | Rule | Fault | Repair |
|---|---|---|---|
| R3-006 | 118.9a, 702.170d | A plotted card also listed its overload cost | a permission to cast free allows no second alternative cost |
| R3-009 | 601.2f, 601.2g | The cost was worked out again after a creature was sacrificed for mana, and a full payment was called short | the total is settled before mana is made |
| R3-012, 039, 103, 127, 170 (and R3-006) | 117.3b, 603.3d | After a trigger's target was chosen, whoever chose it had priority | choosing targets as the game asks changes nobody's priority |
| R3-025 | 702.102a | Fused from exile | only from the hand |
| R3-043, 047 | 608.2d | A yes/no question said what is lost, not what is gained | both, in English and Spanish |
| R3-073 | 614.6 | Log said a land was tapped and untapped that entered untapped | the replaced tap isn't logged |
| R3-075 | 508.1d | A token told to attack as it was made could stay home | the rule reaches objects made in the same resolution |
| R3-089 | 122.6a, 614.12 | Counters a permanent enters with missed an opponent's replacement effect | the entering permanent is judged as it will be on the battlefield |
| R3-090 | 603.10a, 608.2h | The question to order triggers counted 0 counters on the dead creature | last known information |
| R3-123, 195 | 508.8 | Blockers and damage steps skipped when the declared attackers had left | skipped only when nothing attacked |
| R3-136 | 608.2c, 614.1a | A counter put before "it becomes a creature" was replaced as if on a creature | each part is judged on the board as it was then |
| R3-141, 164 | 509.1b | A refused block named the creature itself as the reason | names the spell or ability that made it so |
| R3-165 | 608.2c, 508.4 | "Whom does it attack?" came before any card was found | the question names the card that is entering |
| R3-167 | 608.2h | "That permanent's mana value" read from the creature that gets the counters | read from the exiled permanent |
| R3-172 | 615.12 | "You can't have damage prevented" for a rule about all damage | "damage can't be prevented" |
| R3-176 | 603.3b, 702.74a | Evoke's sacrifice always on top of the other enters triggers | gift, evoke, offspring and squad triggers are ordered with them |
| R3-182 | 400.3 | "To your hand" for a card of any graveyard | "to its owner's hand" |
| R3-198 | 603.3d | A trigger's target asked before the player knew the card just drawn | the question says what was drawn and milled |

Disagreements: 5 of 69. R3-040 (wrong → right: colour chosen when the mana is spent, the owner's design), R3-195, 198, 039 (right → wrong), R3-204 (not
set up → right once the script printed the type line). The lead settled three more against both auditors, to hold the standard of round 2: R3-073 (a false
log line) and R3-141, 164 (a false reason).
By hand: R3-001, 004, 005, 010, 014, 026, 074, 108, 119, 191, each a probe with a short payment or without a permission, let through with a note.

A second one, in round 4: two false log lines had been marked wrong in some games and overlooked in others, so all the transcripts were searched by a script
for "created" said of a spell copy that became a token (R1-189, R2-115 and R4-215 moved to wrong), and round 4 also for "tapped" or "untapped" said of a
permanent that already was (R4-102, R4-185). That last search was not made for rounds 1 to 3: their rates may be a little low.

## Round 4

Sample: 220 items, seed 20261229, nothing reused, all 35 decks (8 auditors, 5 runners, 2 second opinions on 68 ids).

| Id | Rule | Fault | Repair |
|---|---|---|---|
| R4-001 | 106.4, 601.2h | Mana that lasts all turn was spent before mana about to be lost | the mana that is lost first is spent first |
| R4-021 | 608.2c, 608.2h | A target question told a number that an earlier part of the same spell was going to change | told in words, not as a number |
| R4-029 | 607.2a, 122.1h | "Exiled with" a permanent, for a creature its finality counter exiled | only what the ability itself exiled is linked, and said so |
| R4-058, 165, 215 | 608.3f, 111.13 | The log said a token was created when a spell copy became one | "the copy became a token" |
| R4-067, 102, 107, 148, 150, 160, 185 | 701.26 | The log named permanents as tapped or untapped that already were | only what really changed is an event and a line |
| R4-082 | 115.7a, 608.2c | "Change the target to this creature" offered every legal target | the one it names, without a question |
| R4-082 | 712.14a | A card cast with its back face up was said to transform | says which face is up |
| R4-133 | 502.3 | "Can't untap until its next untap" for a step it stays tapped in | how long an effect lasts is said in full words |
| R4-162 | 702.16b, e, f | Protection from a mana value did nothing | a quality like the others: targets, blocks, damage, attachments |
| R4-166 | 202.3, 712.8b | "That spell's mana value" read later gave the front face's | kept as the spell was on the stack (face, half, X) |
| R4-192 | 109.5, 112.2 | A spell cast from another player's library dealt damage as its owner's | a spell's source is controlled by who cast it |
| R4-194 | 603.3b, 702.21a | Ward went on the stack by itself, its controller not asked for the order | one batch with whatever else the targeting triggers |
| R4-195 | 700.5, 709.5 | Devotion counted a locked door (and a front face that isn't up) | the mana cost the permanent has now |
| R4-204 | 608.2d | "Keep an artifact, a creature …": an artifact creature could be only one of them | either or both |

Repaired as well, though not counted wrong: R4-130 (by hand: a face-down cast from the top of the library was refused; now the engine does it and the card
sheet offers it), R4-213 (the player was asked whether the creature just sacrificed was a Hamster; the engine remembers it), and ward for a trigger whose only
legal target was taken without a question (found while repairing R4-194).

Disagreements: 1 of 68 that wasn't a replay: R4-058 (right → wrong, the same line as R4-165). R4-006, 046, 120 and 181 were script faults, played again and
right. R4-092: the first auditor's expectation was wrong and the engine right. The lead moved R4-102, 185 and 215 to wrong (the search above).
By hand: R4-012, 018 (probes with a short payment or without a permission, let through with a note), R4-130.

## Round 5

Sample: 220 items, seed 20261230 (8 first auditors, 73 second opinions: every wrong and a random fifth of the right). Played on the engine with the general checks of
`docs/ENGINE_INVARIANTS.md` and everything they had found repaired. 196 right, 21 wrong, 3 by hand (R5-008, 020, 025).

| Id | Kind | Rule | Fault | Repair |
|---|---|---|---|---|
| R5-017 | result | 608.2b, 115.7 | A spell whose target no longer fitted its words resolved all the same | judged by its words again as the spell resolves |
| R5-023 | text | 701.24a | The log put a card on top of the library that was shuffled into it | "Shuffled … into the library" |
| R5-034 | text | 608.2c | "One creature card and one land card" told as "up to two" | says one of each |
| R5-035 | choice | 106.1b, 608.2d | The color of mana added by a trigger was never asked | asked as it is added; any split among three colors or more in one question |
| R5-037 | text | 115.7a | "Change the target" told as "choose new targets" | says what it does |
| R5-042 | text | 608.2h | "Cards you discarded this turn" told as the number of times | "the number of cards you discarded this turn" |
| R5-057 | choice | 701.57a, 608.2c | The question of discover didn't name the cards exiled on the way | names them, as cascade does |
| R5-058 | result | 702.35a | A discarded card with madness went to the graveyard, and its cost was not taken | exiled, cast from there for its cost, else to the graveyard |
| R5-059 | choice | 608.2d | A return was offered of a card that was no longer there | not asked; a note says why |
| R5-069 | choice | 115.3 | "Other targets" left out the source of the ability | the source is among them |
| R5-079 | text | 603.3b | Two triggers with different targets read the same in the ordering question | each says its target |
| R5-081 | choice | 608.2c, 121.2 | The second draw was asked about before the cards revealed for the first were shown | the question says what was revealed so far |
| R5-112 | result | 205.1a | A permanent that stopped being a planeswalker kept its planeswalker type | subtypes go with their card type |
| R5-150 | text | 400.7 | One card that came back was logged twice | a return with nothing to return is not set up |
| R5-169 | text | 115.7a | "Change the target" told as "choose new targets" | as R5-037 |
| R5-174 | result | 400.7, 603.7c | A delayed trigger took a creature that had left and come back | the ability knows what left while it waited |
| R5-198 | choice | 115.3 | "Other targets" left out the source of the ability | as R5-069 |
| R5-205 | choice | 101.4b | A player chose without seeing what the ones before kept with no choice | everybody is told what the ones before keep, forced or not |
| R5-206 | choice | 701.23a | The kind of card was asked before the library was seen | one search for either kind, placed by what is found |
| R5-212 | choice | 701.59b | A number was accepted that the graveyard could not pay | no more than the graveyard adds up to |
| R5-216 | text | 104.2b | A win was told as a loss, under another rule | "another player won it", 104.2b |

Tests: `auditR5.test.ts` plays each fault's own scene. On the measured engine's transcripts all of them fail.

Second opinions overturned 12 first verdicts. Settled by the lead: R5-043 right (a delayed trigger with nothing left to do is left out on purpose; counted wrong, it
and R5-099 would add 2), R5-057 wrong, R5-164 right, R5-169 wrong as R5-037.
Two things to know: the second auditor of batch h could see the first one's expectations, so those 9 weren't blind. And batches a and b, with part of c to e, were
played with a slip of this work's own in the engine (one question could stop a resolution); it changed none of their verdicts, was found by the suite, and is
repaired.
Counted apart: a spell that had resolved was logged as leaving the hand ("hand → graveyard") in 81 of the 220 transcripts. No auditor of any round counted it. It says
"stack → graveyard" now.

## Round 6

Sample: 220 items, seed 20261231, played on 9e9cea20, after the clause pass (`docs/ENGINE_CLAUSE_PASS.md`). 8 first auditors, 68 second opinions (every item not judged right and a random fifth of the
right). 199 right, 14 wrong, 7 by hand (R6-008, 010, 013, 021, 025, 058, 170).

| Id | Kind | Rule | Fault | Repair |
|---|---|---|---|---|
| R6-009 | choice | 101.4b | Later players weren't told the active player's answer | the same question is known as the same whatever it costs each player |
| R6-011 | text | 608.2c | What to return was asked without what depends on it (another Desert: surveil) | the question goes on with "Then: …" |
| R6-032 | result | 708.2a | A creature spell cast face down wasn't seen as colorless | cast with no color and mana value 0 |
| R6-075 | result | 704.5s | A Saga stayed when its last chapter was removed for want of a target | state-based actions are checked again after it |
| R6-098 | text | 708.2a | A face-down land called a face-down creature | named by what it is now |
| R6-112 | text | 708.6 | "Face-down creature 3" passed on to another card | each has a number of its own for as long as it is face down |
| R6-113 | result | 122.2, 113.10 | Counters stayed on a card that had lost the ability keeping them | read from the abilities it still had |
| R6-129 | text | 707.2 | The target question didn't say that the enchanted creature becomes a copy of the target | it tells everything about the target |
| R6-137 | result | 119.8 | Life that couldn't be lost was counted as lost | nothing lost, nothing counted |
| R6-189 | text | 702.165a | Backup's question promised the abilities to the source itself | "if it's another creature" |
| R6-190 | result | 603.12a | One "when you do" trigger for two tokens created | one for each token made |
| R6-192 | choice | 603.3b, 704.3 | A trigger of the cost and one of the state-based actions after it were not put in order by their controller | they wait for each other and go on the stack together |
| R6-198 | text | 603.7b | "Whenever one of them dies" without "this turn" | says so |
| R6-205 | text | 608.2c | "Exile up to one creature" without its return right after | the question goes on with "Then: …" |

Tests: `auditR6.test.ts` plays each fault's own scene. On the measured engine's transcripts all of them fail.

**Second opinions: all 68 blind.** Each judge got the cards, the line of play and the transcript, with no expectation, first verdict or word about repairs. 11 items were settled by the lead
(`settled.json`), each with its reason:
- R6-010, 027 (first: a log line leaks the names of cards put on the bottom): the stage writes the log as the player who looked at them. Others read no names. By hand and right.
- R6-058, 170 (first: an underpaid spell taken without a note, a wrong result): the stage printed a repeated note only once in a scene. Played again on the measured engine with every note printed, the note is
  there both times. By hand. The stage is repaired. **Had they counted, wrong results would be 9 of 215, 4.2%.**
- R6-066: a line of the runner's own, not of the engine. Right, as in the second opinion.
- R6-115, 118, 152, 174: a true question or note that leaves out a rider. A remark, as in rounds 4 and 5 (R4-193, R5-131), and right in the second opinion. **Had they counted, text would be 11 of 213, 5.2%.** Repaired
  all the same.
- R6-189, 198: not left out but false. Wrong, as first judged.

## Round 7

660 interactions, three times the size of the rounds before, on three seeds, so the interval is narrow enough to say something about 2%. Everybody who wrote an expectation, a script or a verdict was
somebody who hadn't repaired anything. Expectations were written and fingerprinted before anything was played (`before.txt`); nothing was played twice for a better number. Eight scripts stopped before their last step and were
mended by somebody who touched only the script; the seven longer transcripts were judged anew.

| | Played | Judged | By hand | Wrong results | Misleading text |
|---|---|---|---|---|---|
| **All** | 660 | 641 | 19 | **4, 0.6%** (0.2 to 1.6%) | **55, 8.6%** (6.7 to 11.0%) |
| a (20270107) | 220 | 214 | 6 | 1, 0.5% (0.1 to 2.6%) | 14, 6.5% (3.9 to 10.7%) |
| b (20270108) | 220 | 213 | 7 | 1, 0.5% (0.1 to 2.6%) | 22, 10.3% (6.9 to 15.1%) |
| c (20270109) | 220 | 214 | 6 | 2, 0.9% (0.3 to 3.3%) | 19, 8.9% (5.8 to 13.4%) |

**The misleading text is one line, mostly.** After an earthbend the note says the land comes back "when this leaves the battlefield"; the rule says when it dies or is exiled (701.66a). 39 scenes show it, and in 37 it is all that is
wrong. The same line counts the same everywhere, so they all count. With that line counted once the rate is 19 of 641, 3.0%.

205 items were read a second time without the first verdict: every wrong one and a random share of the right ones. 196 agreed; what was left went to the lead (`docs/seams-disputes.md`, D-15 to D-22; `settled.json`).

The wrong results:

| Id | Kind | Rule | Fault |
|---|---|---|---|
| R7a-050 | result | 707.2, 712.8 | A double-faced permanent on its back face that copies a one-faced creature has no power or toughness |
| R7b-048 | result | 111.1 | "For each nontoken creature destroyed this way" counts a destroyed token |
| R7c-056 | choice | 122.6a | "Whenever you put counters on a creature" doesn't see a creature entering with them: the draw is never offered |
| R7c-103 | result | 603.6a | "Whenever a creature enters" sees lands that became creatures only after they had entered |

**One more, found afterwards by the answer key.** R7b-175 was judged wrong for the earthbend line; its key also shows that the target of an ability left to the players to carry out ("you control target player …") was never asked for
(115.1c, 602.2b), a choice taken away that both judges passed over. Counted, the wrong results are **5 of 641, 0.8%** (0.3 to 1.8%). The table above stays as it was judged.

The misleading text besides the earthbend line: "an additional land" where it is several (R7a-058, 197, R7b-031, 101); "an additional combat phase" where it is two (R7b-218, R7c-055); what a question leaves out though the choice
turns on it (R7a-203, R7c-077, 192); a false reason or owner (R7a-181, R7b-006, 016, 174); a note asking for work by hand where there is none, or naming what doesn't come back (R7c-049, 062); a number shown before it is set (R7c-146);
and the two questions of the next paragraph (R7c-162, 206).

**The engine asks a player for a fact it could not work out** (R7c-162, 206): "is it true that …?", about mana spent or about an amount that is 0. In this round it is misleading text: whoever is asked can answer. In a live game the
same night the one asked was the computer, which said yes, and that gave a wrong result. That half is repaired since, outside the engine measured here: the computer never says yes to such a question, and a note names what the engine
could not tell. The real repair is that the engine works the fact out and asks nobody; it is a cause class of its own in `docs/ENGINE_SEAMS.md`.

**Checked against the official rulings.** Whoever wrote or judged this round had the card text and the Comprehensive Rules, but not the official rulings of the cards. It showed in R7b-073: a doubled token and "when you do", first
ruled a wrong result, is right by the card's own ruling and 603.12a (two tokens, two triggers), and the ruling was reversed (D-21). The same gap could have hidden faults in what was judged right, so it was measured: 80 random items out of
the 550 judged right whose cards have rulings (seed 20270127) were read again, blind, against those rulings. **None changed** (`rulings-check.json`). 0 of 80 still leaves room for up to 4.6% of such items (95%); it shows no sign
of a hidden group of faults, it doesn't prove there is none. From round 8 on everybody gets the rulings.

300 games on the measured engine, each played twice: no fault (`docs/ENGINE_STABILITY.md`).

Not covered: the two decks added since, the repairs of mana value and of conditions the engine can't tell, and anything on a phone.

## Round 8

660 interactions on three new seeds, by the method of round 7, with one thing added: whoever wrote an expectation, a verdict or a second reading had the official rulings of every card. Expectations were written and fingerprinted before
anything was played, the engine stood still from then on (64085d92), and nothing was played twice for a better number. 75 scenes in which the script gave an answer by default were looked through by somebody who touched only scripts;
nothing had to be changed.

| | Played | Judged | By hand | Wrong results | Misleading text |
|---|---|---|---|---|---|
| **All** | 660 | 647 | 13 | **5, 0.8%** (0.3 to 1.8%) | **7, 1.1%** (0.5 to 2.2%) |
| a (20270110) | 220 | 215 | 5 | 3, 1.4% (0.5 to 4.0%) | 3, 1.4% (0.5 to 4.0%) |
| b (20270111) | 220 | 216 | 4 | 1, 0.5% (0.1 to 2.6%) | 3, 1.4% (0.5 to 4.0%) |
| c (20270112) | 220 | 216 | 4 | 1, 0.5% (0.1 to 2.6%) | 1, 0.5% (0.1 to 2.6%) |

208 items were read a second time without the first verdict: all that weren't right, all somebody was unsure of, those with a remark near a fault, and a random fifth of the right ones. 202 agreed, among them all 128 of the random fifth.
The other six went to the lead (`docs/seams-disputes.md`, D-23 to D-27; `settled.json`). All twelve faults are repaired since (`docs/ENGINE_SEAMS.md`, "Round 8, by cause").

| Id | Kind | Rule | Fault |
|---|---|---|---|
| R8a-011 | choice | 603.3d | "Deals that much damage to target opponent": who is hit is asked before anybody is told how much |
| R8a-127 | result | 708.3, 708.8 | A creature that came back face down and is turned up triggers its own "when this enters" |
| R8a-212 | result | 601.2c | A target "with mana value up to the number of cards in its controller's graveyard" is taken though it is above that |
| R8b-109 | result | 614.1, 616.1 | "Then put X counters on it" on a land that has only now become a creature misses the effect that adds one more |
| R8c-024 | result | 305.6 | A land token that has basic land types by its own words has no mana ability |
| R8a-200, R8b-041 | text | 608.2d | The question how many cards to discard doesn't say that as many plus one are drawn |
| R8b-009 | text | 608.2d | The question whether to pay doesn't say what comes of not paying |
| R8b-101 | text | 106.4 | A note that mana was added is written again while the next spell is paid for |
| R8c-182 | text | 608.2d | Cards that can't be cast are offered; the reason comes afterwards |
| R8a-202 | text | 509.1c | After a refused declaration, backing out writes that the engine is stuck |
| R8a-220 | text | 603.4 | A player is asked if no mana was spent on a spell cascade had just cast for nothing |

**The answer key was written before the count was called final** (3,496 facts, by people who saw no result). On the measured engine 12 items fail and no others: the eleven already counted and R8a-220. Both readers had put that one down as
"by hand"; by the ruling on R7c-206 (D-20) such a question is misleading text, so it is counted. No wrong result was added.

**Three corrections after scoring**, two of them of round 7: R7b-073 was first ruled a wrong result and is right by the card's own ruling (D-21), and R7b-175 got a wrong result more from its answer key. The third is R8a-220, above.

**What the two rounds don't cover.**
- **The two newest decks.** Round 7 drew from 35 decks; round 8 from 37 (the export of 26 December). 42 of its 660 items use a card that only the two new decks have (54 of 125 such cards). Of those 42, **2 gave a wrong result, 4.8%** (1.3 to 15.8%),
  against 3 of 605, 0.5% (0.2 to 1.4%), for the rest. 42 are too few to say how much worse the new cards are, but nobody may read 0.8% as their rate. A deck added after the sweeps starts out less checked than the others.
- **Abilities no game had reached before**: only 24 of the 660. The list the sampler draws them from is used up for the 37 decks; the places went to other kinds.
- **A phone.** Everything ran on the engine itself; what the table shows was read as the engine's words, not on a screen.
- Interactions of more than three cards, and long games: the 300 played games look at those with the general checks only.

### What the used-up list means, and the new one

16 places of a sample went to an ability with an instruction that no scenario of the census had reached (an "otherwise" nobody took, a mode never picked). That list had 206 abilities; the rounds drew 192 of them, and round 8 was the first that couldn't
fill its places (24 of 48). So a later round of the old kind would find less of one sort of fault, the part of a card that has never run at all, and its rate would come out a little better for that alone.

The old list asked too little: an instruction counted as reached when the census played its card **alone**, and nobody judged what came out. It is rebuilt from the 37 decks as they are now with a stricter question: which instructions
have run in a play that somebody **judged** (`rules/scripts/audit/reach.ts`: all items of the answer key and all seam scenes, watched by the engine's own hook)?

| | Cards | Instructions | Have run in a judged play | Never |
|---|---|---|---|---|
| All 37 decks | 1,888 | 3,025 | 2,396, 79.2% | 629, on 414 cards |
| Cards of the 35 older decks | 1,763 | 2,779 | 2,266, 81.5% | 513, on 357 cards |
| The 125 cards only the two newest decks have | 125 | 246 | 130, **52.8%** | 116, on 57 cards |
| After the sweep of the new decks: all 37 decks | 1,888 | 3,025 | 2,509, 82.9% | 516, on 361 cards |
| Counted again on 27 December, with the counter mended: all 37 decks | 1,888 | 3,025 | 2,601, 86.0% | 424, on 299 cards |
| After the sweep: the 125 new cards | 125 | 246 | 241, **98.0%** | 5, on 5 cards |

**The counter was too low until then.** What a delayed or a "when you do" trigger does runs under another name ("Card (when you do)"), and "you may … unless they pay" in another shape, so 84 instructions somebody had judged were listed as never played. Earlier rows are too low in the same way; no rate depends on them.
Of the 246 instructions only the two newest decks have, the five listed as unplayed had all been played: four were this fault, and the fifth (the {E} paid on T-45 Power Armor) is paid inside its "you may", which the counter doesn't see. The sampler's list, `unplayed.json`, has 352 abilities on 299 cards.

The last line is most likely why the new decks came out worse. From round 9 on the sampler draws from this list (`rules/data/audit/unplayed.json`), which lasts for some 30 rounds of 16. It counts instructions of spells, triggers and activated abilities; static
abilities, replacement effects and mana abilities aren't in it, nor conditions seen only one way.

## Round 9: the two newest decks alone

220 interactions, each with at least one of the 125 cards only the decks of Seven of Nine and Daredevil, Fearless Fighter have (106 of the 125 came up), seed 20270115, one run on the engine of `5cf68429`, after their sweep.
Same method as rounds 7 and 8: expectations written before play with the official rulings, two judges per batch, five blind second readers on 110 of the items (everything not plainly right, everything its author doubted, and a
random rest). They agreed on every item but one (R9-138). This rate stands alone and is not part of gate 2.

| Played | Judged | By hand | Wrong results | Misleading text |
|---|---|---|---|---|
| 220 | 216 | 4 | **3, 1.4%** (0.5 to 4.0%) | **3, 1.4%** (0.5 to 4.0%) |

**Hidden information, the worst kind of fault: 1 (R9-167). It is one of the 3 wrong results.** Both readers had called it text, unsure; the lead ruled it a wrong result.

**What this number is.** The first measurement of the two new decks alone. On 216 items its upper bound is 4.0%, so it does not show them under 2%. It is not part of gate 2, which stands on rounds 7 and 8.

**Two of the three misleading texts were found by the answer key, not by the judges: R9-186 and R9-217.** The log put a countered spell into the graveyard after the rest of the counterspell's instructions, an order that didn't happen (608.2c); every board and every choice in both scenes came out right.
Ruled by the lead (D-30): misleading text, as in D-10b. The same cause would have given a wrong result in a scene that counts that graveyard. It is repaired, with such a scene as its test. With the other reading the rate of wrong results would be 5 of 216, 2.3% (1.0 to 5.3%).

R9-138 is counted the stricter way (`docs/seams-disputes.md`, D-29).

| Id | Kind | Rule | Fault | Repair, by class |
|---|---|---|---|---|
| **R9-167** | **hidden information** | 401.4 | Cards put on top or on the bottom of a library together were logged one by one, by name, in the order chosen: everyone could read which card lies uppermost | One move per owner, and every other seat gets the names in alphabetical order; see below |
| R9-113 | result | 101.2, 701.6a | An ability was countered under "spells and abilities can't be countered": the check knew spells only | The one question "can this be countered" answers for abilities too, whoever's they are; ward and the computer ask the same question |
| R9-138 | choice | 602.2b, 702.21a | The trade of two blockers was left to the players without its targets being asked for, so ward never triggered | The engine asks for the two targets and trades the blockers (509.1b, 506.4); R9-072 too |
| R9-116 | text | 607.2d, 707.6 | A copy that never chose a number: "can't tell whether it triggered, put it on the stack by hand", though it can't trigger | A choice a copy never made makes its trigger silent, for numbers as for types |
| R9-186, R9-217 | text | 608.2c, 701.6a | A countered spell went to the graveyard after the rest of the counterspell's instructions | The counter instruction moves the card itself, so what follows sees it there |
| R9-028 | by hand | 607.2a, 702.37c | A card exiled with a permanent and cast face down: "can't tell whether it was played" | A face-down cast knows what exiled its card, as any cast does |

Left by hand by the owner's design: R9-010 and R9-020 (a spell cast without its whole cost, with a note).

**The order of a library (R9-167) was a real leak, live since before this branch** (confirmed by a failing test on `develop` at 6e419883; repaired by itself on `claude/library-order-leak`, then merged here). Two leaks, in fact:
1. Every instruction that puts several cards everyone knows into a library "in any order" wrote one line and one event per card, in the order chosen.
2. While the next player was asked, that player's phone was sent the answers already given, the order of the player before included. No screen showed it, but it was in what the server sent. A phone now gets only how many answers there were.

Also closed: the cards of a cascade that couldn't be cast went to the bottom "in a random order" that their owner was sent.
It is not the shape of the six reports below, and no general check could see it: every name in the line was public, only the **order** of the names was secret. The new check `orderSecret` (`rules/scripts/invariants/twin.ts`) plays each such answer a second time with the
order turned round; the log, the events and the table sent to every other seat and to a spectator must not differ. It had a hole until 28 December: when something else is asked before the cards move (a commander's question, another player's), the order is told one answer later, and the check looked only at the step itself. On the old engine it missed R9-167, the very scene it was written for. It now also plays both to the end of what is asked, and so does the check of private choices. It is part of the general checks (`rules/scripts/invariants/corpus.ts`: replay library, scenes, matrix, rounds, games) and, from this branch on, of the 300 games of the stability gate, which at first left it out. `libraryOrder.test.ts` goes through eleven ways cards enter a library together (looks, reveals, scry, from the hand, from the battlefield, in a random
order); with the per-seat view as it was, six of its first 15 tests fail.

## Round 12: the same two decks again, after their sweep and repairs

220 interactions, each with at least one of the same 125 cards (108 of them came up in the draw), seed 20270412, one run on the engine of `ca434463`. Expectations written before play with the official rulings; the answer key written blind
and locked before anything was scored or judged; one judge per item, blind to the key's score; blind second readers on 110 items (every doubtful one, all 23 the key failed, 46 drawn at random). They agreed on all 46 drawn at random.
Three items whose cards had all been staged in round 10 were replaced by spares before the run (R12-073, 077, 090). Nothing was run twice for a better number. Like round 9, this rate stands alone: it is not part of gate 2.

| | Played | Judged | By hand | Wrong results | Misleading text |
|---|---|---|---|---|---|
| Round 9 (engine `5cf68429`) | 220 | 216 | 4 | 3, 1.4% (0.5 to 4.0%) | 3, 1.4% (0.5 to 4.0%) |
| **Round 12** (engine `ca434463`) | 220 | 218 | 2 | **1, 0.5% (0.1 to 2.6%)** | **4, 1.8% (0.7 to 4.6%)** |

**Hidden information: none.** Every seat's view of all 29,411 steps was held against the general checks for secrets. (The first try had played nothing: the scripts took the checker's own words for item ids. Mended in `corpus.ts`.)

**What this number is not.** The upper end, 2.6%, is still over 2%, so on its own it does not show these decks under 2%. One fault against three is no proof that the engine got better: the two intervals overlap widely.
46 of the items share two or more cards with an item of round 9, whose faults had been repaired, so this round is a little easier than a wholly new draw.

| Id | Kind | Rule | Fault | Repair |
|---|---|---|---|---|
| **R12-020** | choice | 115.7d | A spell with two targets is given new ones (Deflecting Swat on Return the Favor), and only one of the two is asked for: the target written as "a spell or an ability" of several sorts isn't seen as one on the stack | Repaired 2026-12-28 after the count was locked (docs/ENGINE_ANSWER_KEY.md, R12-020); found by the judges and by the key alike |
| R12-039, R12-050, R12-082, R12-112 | text | 603.7b | The note about the next spell's copy leaves out "this turn" | Ruled misleading text by the lead (D-31): the same note is the same fault wherever it appears. Of eight verdicts only R12-039's second named it; R12-050 and R12-112 were found by the general fact written with the repair |

By hand, with a note as the owner wants it: R12-018 and R12-160.

Of the key's 1,198 facts 30 failed at first: 3 for the fault above, 2 expectations wrong by the rules (R12-188, lifelink from the Orb itself), 3 the app's own way with its note, 22 checks that said a fact badly.

## The nine reports of the 300 games on 37 decks, one by one

Six reports of hidden information (`leak`) and three of a general check (`invariant`), from four games on `bbd22236`. Each game was played again on that commit with the
checker as it was, and what each seat was sent was written down with where the card lay. **None of the six is a leak.**

| # | Game, step | Seat, and what it was sent | Where the card was | Why the seat may read it | What was wrong in the checker |
|---|---|---|---|---|---|
| 1 | 2-7072, read at 87, reported at 98 | Seat 1, in its own question about the order of its triggers: Overlord of the Hauntwoods makes a land token "that is a Plains, **Island**, Swamp, Mountain and Forest" | Two Islands in seat 1's own library | The word is a land type in the card's own effect (205.3i). It says nothing of a library | It knew "a Forest land" as rules words, not a list of types |
| 2 | 2-7126, read at 223, reported at 234 | Seat 0, the same question about the same card | Two Islands in seat 0's own library | As 1 | As 1 |
| 3 | 2-7090, read at 107, reported at 118 | Seat 1 (and seat 0): "Hauntwoods Shrieker: the engine shows everyone the face-down permanent: it is **Chandra's Ignition**" | Face down on seat 0's battlefield | Seat 0 activated Hauntwoods Shrieker at step 105 with that permanent as the target; its instruction is to reveal it, and a revealed card is shown to all players (701.20a). It stays face down | It counted only what the table shows, not a reveal that leaves the card face down |
| 4 | 2-7090, read at 131, reported at 142 | The same line, second activation (step 129) | The same card | As 3, and seat 1 had been shown it 24 steps earlier | As 3 |
| 5 | 4-8063, read at 292, reported at 303 | Seat 1, in its own question "choose a creature type" for Three Tree City: **Vulcan** is one of the options | One Vulcan in seat 0's library | The options are every creature type there is (205.3m), whatever is in the decks. Vulcan is also the name of a card | It took each option for a card name |
| 6 | 4-8063, read at 664, reported at 675 | Seat 1, the same question for Realmwalker | The same card | As 5 | As 5 |
| 7, 8 | 2-7090, steps 107 and 131 (general check "a face-down object is named by what it is") | The line of 3 and 4 | | As 3 | The same reveal, seen by the second checker |
| 9 | 4-8063, step 574 (the same general check) | Everyone: "**Cankerbloom** (ability): fizzled, no legal targets" | Face down on seat 2's battlefield | Everybody saw it: cast and on the battlefield face up from step 510, sacrificed for this ability at 551, in the graveyard, and put back face down by Yedora at 555. The ability keeps its source's name (113.7a) | It allowed "Name:" and "Name — …" for a source, not "Name (ability)" |

**Why 35 decks passed and 37 did not.** Not a new card or mechanic: every card above is in the 35 older decks. With two more decks the gate pairs the decks differently, so these are 300 other games, and three situations came up
that the old games didn't have. The checker had these gaps all along. In the 35-deck games no seat happened to read such a line while the card of that name was still unseen.

**The first correction was too loose, and is replaced.** In `5cf68429` I had let these lines through by their wording. Each of the three would have hidden a real leak of the same shape, and so would two exceptions that were there before:
`secrets` skipped every line saying "the engine shows everyone the face-down permanent", and `faceDownNamed` skipped a name in front of a colon. Now:
- land types are rules words only behind "a land token that is …" ("a Swamp and Island" by itself is reported);
- creature types only when the options are the **whole** list, nothing missing and nothing added;
- a face-down permanent counts as shown only if a spell or ability with a reveal instruction was on the stack with **that** permanent as its target, and the line names what it really is;
- a face-down card may be named as the source of an ability only if everybody saw its face since it last left a hand or library.

`__tests__/unit/rules/leakShapes.test.ts` plants a true leak of each shape next to the public line: 10 tests, all pass; the version of `5cf68429` fails 7 of them. Still trusted by its wording alone: the line of a manifested instant or sorcery card that is
revealed as it would turn face up (701.40g).

## Where it is stuck, and why

- **Every round finds new causes.** The 21 faults of round 4 have 14 causes, the 25 of round 3 have 18, and none is a repair of an earlier round that failed.
  They sit in the long tail: a face, a half, a locked door, a copy or a borrowed card where one place in the engine still read the printed card. Each is repaired as a mechanic, and
  the next sample meets others. At about 15 causes a round, more rounds of the same kind will lower the rate slowly.
- **Half of what is left is words.** 13 of the 21 have a right board and right choices with a false line or number (10 of them just two log lines, "untapped"
  and "created"). 8 of 217 (3.7%) gave a wrong board or took a choice away from a player.
- **By rate the weakest kinds** in round 4 were multiplayer (4 of 14) and the stack (5 of 24); zone changes (0 of 18) and abilities no game had reached before (0 of 16)
  came out clean. The groups are small.
- **What would move it faster than a fifth round** (written after round 4; done since, `docs/ENGINE_INVARIANTS.md`): checks that hold for every game and need no auditor, run over the replay library and the simulated games: a
  log line only for something that changed, a source's controller equal to its spell's, every reader of mana cost, colours and types going through the
  characteristics as they are now and never the printed card, every pair of simultaneous triggers of one player asked for or identical.

**After round 5.** Those checks were built and what they found was repaired. The rate didn't move: 21 wrong
again, and by the split above more of them wrong results than in round 4 (13 against 8, within chance). What is left is mostly the engine not asking, or not knowing, something the card says. The checks can't see that, and twenty random interactions in two hundred
keep finding new ones. Reading the records of the 35 decks against their cards, clause by clause, is the next thing worth trying.

**After round 6.** The clause pass found 59 clauses with a wrong result or a lost choice and 298 with misleading words, and the next sample still gave 14. Two kinds are left. Eight are where parts of the
engine meet (a trigger held back while a cost is paid, a Saga whose chapter left by another road, what a card was when it left): no reading of single cards shows them. Six (R6-011, 129, 189, 190, 198, 205) are on
one card, and the pass had called those clauses a match: its readers let a question pass that was true but said too little, and one ruling was missed.

## What this audit can't tell

- The last repairs have their own tests and the whole suite, but no fresh sample has been played against them: **the rate after round 6's repairs is not measured.**
- It is played through the live engine and the questions it sends, not on phones: how the sheets look and feel was not checked.
- The auditors are models reading the same rules file; an error they share stays invisible. The two late finds show that some faults were overlooked at first.
