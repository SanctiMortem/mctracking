# Engine stability

Gate 3 of the rules engine: the same game always ends the same way, no game gets stuck, and a phone can keep up.
25 December 2026. **Nothing here ran on a real phone**: that is gate 4, `docs/TWO_PHONE_CHECKLIST.md`.

| Question | Command | In the normal tests |
|---|---|---|
| Did an engine change alter a game? | `npx tsx rules/scripts/replay-library.ts` | `replayLibrary.test.ts` |
| Do whole games run clean? | `npx tsx rules/scripts/stability.ts` | no (about half an hour) |
| Does every step obey the general rules? | `npx tsx rules/scripts/invariants/corpus.ts games` (`docs/ENGINE_INVARIANTS.md`) | `invariantsPlay.test.ts`, a part |
| Is it fast enough? | `npx tsx rules/scripts/speed-bench.ts` | `speedBudgets.test.ts` |
| Can the player always go on? | `WALKS=200 npx jest wayForward` | `wayForward`, `stuckStates`, `stuckLeave` |

## Replay library

`__tests__/fixtures/replay`: games of the computer against itself with the app's own decks, two and four seats, and
short scenes taken from the rules tests (layers, triggers, replacement effects, state-based actions, zones, copies).
Every step is played again and the table has to be identical, step by step.

| | |
|---|---|
| Whole games | 21 (15 with two seats, 6 with four), chosen from 75 recorded for what each adds |
| Scenes | 308 |
| Steps played again | 6,286 |
| Mechanics seen working, of those on the cards in these decks | 267 of 332: 97 of 110 effects, 59 of 89 keywords, 33 of 40 triggers, 26 of 33 static abilities, 11 of 13 replacements, 14 of 17 costs, 27 of 30 conditions |
| Cards played | 478 of 1,585 |
| Size | under 1 MB |
| Time | about 60 s of processor for all; the test suite plays the scenes and every third game |

`replay-library.ts coverage` prints this with what is missing. The count is careful: a few keywords it calls missing
(foretell, cleave) do have a scene. The tests of the rules themselves cover more; this is about games staying the same.

**What it keeps.** The solo log's format, compressed. Each card's behaviour record is kept with the games, so a change to
a card's record doesn't break them: only the engine's own changes do. No printed card text, no deck names or owners;
the deck lists themselves (card names) are in it.

The library was recorded before gate 1's cards and records came in: 25 cards are played as they were read then, and
battles, the Ring, Cases, miracle, piles, secret numbers and snow mana have no scene yet.

**When a game changes.** The test says which game parts, at which turn and step, and what came out different.

1. If the engine is wrong, fix it.
2. If a rule was fixed and the game is right to change, run `replay-library.ts accept "704.5k: what and why"`. A reason is
   required. It shows each difference, keeps the recorded actions for as long as the engine takes them, lets the
   computer play on from the first it refuses, and adds the reason and the differences to
   `__tests__/fixtures/replay/CHANGES.md`. That file is read in review with the change that caused it.
3. Nothing is ever written again by the check itself.

`accept … --records` also takes in today's card records. A larger set can be recorded outside the repository
(`candidates --dir D`) and checked the same way (`check --dir D`).

## Stability gate

300 games, 200 with two seats and 100 with four, every app deck, each from its own seed, played **twice**. It fails on: an
engine that stops, an exception, a table that waits on nobody, an action of the computer the engine refuses, a hidden card
in what another seat is sent, or two runs that differ. `--quick` for a small one, `--game 4-8012` for one game step by step.

**The 300 games on the engine of audit round 7 (cf0387f0), 27 December 2026: 69,212 steps, 0 of every fault, all deck cards still resolve.**

**Passed again on 26 December 2026, with the general checks (`docs/ENGINE_INVARIANTS.md`) in it: 300 games, 69,427 steps, 0 of every fault, all deck cards.**

One deck can be played alone: `--has "A,B"` keeps the run's games with one of these decks in them, `--decks "A,B"` plays them against each other. `APP_DECKS=<file>` reads another export.
The two decks added on 26 December 2026 (Seven of Nine; Daredevil, Fearless Fighter), each game played twice:

| | Games | Steps | Result |
|---|---|---|---|
| Against each other | 20 | 4,132 | 19 won, 1 at the limit of 40 turns; 0 of every fault, passed. (The first run gave one alarm of the check "the layout doesn't choose", the check's own: two modal triggers waited at once and its answers went to the other one. The check is corrected.) |
| Against each other, after their combinations were staged and repaired (seeds from 9101) | 20 | 2,768 | 20 won; 0 of every fault, passed |
| In the pod: Daredevil in 33, Seven of Nine in 25, against 34 of the other decks | 57 (43 with two seats, 14 with four) | 13,082 | 47 won, 10 at the turn limit; 0 of every fault, passed |
The figures below are the first pass's. **Passed on 25 December 2026, with gate 1's engine coverage merged in.** 19 minutes for the games, 5 more for the cards.

| | |
|---|---|
| Games | 300, each played twice; 35 decks; 6,016 turns; 68,877 steps of the computer |
| Two seats | 200 of 200 won |
| Four seats | 48 won, 52 stopped at the turn limit (30 turns) |
| Stalls, stuck engine, exceptions, refused actions, leaks, chance not from the seed, games that differ | 0 of each |
| Largest board | 268 permanents |
| A decision of the computer | 99% under 25 ms, longest 678 ms; 6 over the budget of 500, all in one game with 235 permanents or more |
| An engine step | 99% under 25 ms, longest 130 ms; none over the budget |
| Deck cards that resolved fully | all still do |

At its end the command runs gate 1's coverage guard over every deck card (`--no-census` leaves it out). It takes about
10 minutes of processor, too long for a suite that is run many times a day: there it looks at one card in ten.

What it found, all fixed:

| Found | Fixed |
|---|---|
| **The answer to a question shuffled again.** "Pay 2 life to have this land enter untapped?" was asked about one card, and after the answer another card entered. A step that asks in the middle runs again from its start, with new luck | What chance gave before the question is kept, on the server only, and used again (`replayChance.test.ts`) |
| **Nobody could pass any more.** A spell with replicate was countered by ward first, its copies had "nothing to copy", and the error came back as a refusal of every pass | The copies are made from the spell as it last was (608.2h). And any error of the engine after a pass now stops the engine, so the player gets the controls instead of a dead table (`passGoesOn.test.ts`) |
| **A hidden-information leak.** "Choose a card name" listed every card at the table, the other decks' included | It lists your own cards and what lies open; any other name can be typed (`nameChoices.test.ts`) |
| The engine's own plain answer to a die roll was not from the game's seed: the same game went two ways | Seeded |
| The computer paid with a land that deals 2 damage, at 1 life | It never taps for more damage than it can take (`aiPaysRight.test.ts`) |
| It said yes to offspring, squad and escalate without the mana, and the spell failed | It counts the mana for both first |
| It cast a spell for two targets with one there | It checks how many the spell needs |
| It paid for an ability or a spell with the only thing left to sacrifice for it | It pays another way, or doesn't do it |
| It used a once-a-turn permission ("cast a creature from the top of your library") a second time | It is used once; auto-pass knows it too |
| It chose three modes of an escalate spell after tapping lands that only covered one | The lands are chosen for the modes from the start, and it chooses no more than they cover |
| It cast a plotted instant outside its main phase | It waits for its own main phase |
| `aiWatchdog` failed now and then | The test's fault: dealt at random, about one hand in six was a mulligan, which is another right answer. Now dealt from seeds, with both cases tested |
| `allWillBeOne` and `soloResume` failed on a busy computer | They measured the clock. Now they count the engine's work and processor time; what they prove is the same |

## Hidden information: the every-secret check

Every step is played twice with only one secret changed, and what the other seats are sent must be the same ([ENGINE_SECRETS.md](ENGINE_SECRETS.md)). It is a gate for good, in three places:

| Where | What runs |
|---|---|
| The 300 games | the checks marked `always`: an answer about hidden cards, what is said beside a hidden card, the order of a library |
| The normal tests | `secrets.test.ts`: a leak planted for each check must be found |
| By hand, after a change to `rules/` or `game/`, before it ships | all five checks, with other hidden cards and other random numbers too, on the scenes and the replay library |

```
npx tsx rules/scripts/invariants/corpus.ts seams --deep --every 1 --show 60 --only "a private choice stays private,what lies hidden,chance nobody sees,nothing is said beside,the order of a library"
```

The same with `library` in place of `seams`. And `stages` for the audit's rounds (`stages r7 r8`, or one item: `stages R7a-213`). It says how many scenes, steps and seats' tables it played of each script, and **fails when it checked nothing**: no step at all, a scene that makes no step, a script that breaks, a round, item or check that doesn't exist (`roundsChecked.test.ts` plants a leak in rounds 7, 8, 9 and 12 and finds it by way of their own scripts). Until 28 December 2026 the scripts of rounds 7 to 9 played nothing under it, and it said "0 violations". Read every line it prints; a violation doesn't make it fail by itself. Two kinds of line are known: "asked or not: openingExile" (a card that may begin the game on the battlefield, ENGINE_SECRETS.md), and "chance" where what the random numbers changed is a card everybody sees (four-6022: cards revealed until a land after a shuffle, which then enters). Anything else is a leak until shown otherwise.

**What the 300 games count and don't fail on:** a card that may begin the game on the battlefield, asked about only when it is held ("asked or not: openingExile"). Any other question skipped fails, unless its player chose "Skip what I can't do" (`docs/ENGINE_SECRETS.md`).

**Going in circles:** a game fails after 1,500 moves in one step, plus three for each thing on the stack at its highest, counted from the moment the stack was last smaller than ever in that step. A pile that runs down is not a circle: five lands with a creature that doubles for each make over a thousand triggers, and all of them resolve. A game with more than 1,000 permanents counts as played to its limit, like one at the turn limit.

## Speed

**The phone.** Its engine (Hermes) has no just-in-time compiler. With node's switched off (`--jitless`) these boards take
between 1 and 4 times as long here. A recent phone's processor is taken to be about as fast as this laptop's. So: **four times
slower**, taking the worst. This is an estimate. The checklist asks for the slowest moments to correct it.

| | On a phone | Here |
|---|---|---|
| One step of the engine | 2 s | 500 ms |
| One decision of the computer | 2 s | 500 ms |

A step that would take longer (a long pile of triggers) stops by itself after about two seconds and says "N more on the
stack: pass to go on resolving". It was four seconds, which looked like a table that takes no taps.

Milliseconds here, best of several runs on a busy laptop, less busy for "after" than for "before", so part of the gain is that (`speed-bench.ts`). "Without JIT" is how the phone's engine works.

| Board | Before | After | After, without JIT |
|---|---|---|---|
| The computer declares attackers: 27 creatures against three boards like it | 1,694 | **334** | 1,366 |
| The computer in its main phase, 160 permanents | 76 | **15** | 39 |
| The turn passed, 160 permanents, four seats | 34 | **17** | 22 |
| A sweep of 100 creatures with 3 death triggers each | 591 | **180** | 278 |
| 120 counters at once, a trigger for each | 334 | **164** | 544 |
| A land with 32 landfall creatures that copy themselves (81 permanents) | 356 | **191** | 186 |
| The same with 128 (267 permanents) | 2,028 | **1,307** | 1,940 |
| The same with 512 (575 permanents) | 1,652 | **1,047** | 2,183 |

The last two are over the budget: they are one step that resolves 122 and 46 triggers. On a phone such a step ends by
the clock after about two seconds and the player passes to go on; with 500 triggers that is some 25 passes. The game
stays right and never locks, but it is slow. Without JIT the attack
(1.4 s) and the 120 counters (0.54 s) are over 500 ms too.

What made the difference: the layers are worked out once for a board and not for every attacker and blocker pair; they are
skipped where nothing on the table can take abilities away; the search for cards that count as every creature type no
longer reads every library.

`speedBudgets.test.ts` holds six of these boards to a limit, counted against a fixed piece of work timed in the same
moment, so a busy computer doesn't fail it.

## Stuck states

"Sometimes the table stops taking taps." Every state where the table waits on something that can't come was tried through
the hooks and the server's functions. `rules/engine/wayForward.ts` says who can move the game on and with what; tests walk
seeded games through conceding, undo, New game, reopening and switching the engine off and on, and ask at every step.

**None of these is proven to be the one the owner saw.** The best matches are three: a pass refused for ever (the
replicate case above, in any game), an engine step of many seconds (now stopped at about two), and, at a table game, a
line that died without closing. The checklist ends with what to send if it happens again.

| Stuck on | Now |
|---|---|
| A line that died without closing (wifi to mobile data): cards still dragged, and nothing the server decides came back | What is sent has to be answered in 12 seconds, or the line is opened again |
| A request that is never answered held the table | Sent three times, then given up, in words |
| The host is away, so nobody could move the game on for a missing player | The next player at the table stands in after the same minute |
| Somebody left before keeping a hand, or the engine was off in an absent player's turn | Not waited for; the host can keep the hand or pass the turn |
| A player left while the engine was stopped: priority went back to them | They leave as the engine starts again |
| The game ended with a question open | The question goes |
| A sheet about a card that is gone, or left open as the engine went off, held the next question back | Let go |
| The phone's clock was set back: questions waited for it to catch up | They don't |
| The computer has no move the engine takes | After two tries (30 s) the engine stops and the player has the controls |
| The engine went off in the middle of a game with no way back | More → Switch the rules engine on |

The table server has to be deployed with this for the away-player changes to work at table games.

To decide: when the host is away, the next player may now act for a missing one. That widens the earlier rule that only
the host could; the notes say who did it.

## Still open

- Record scenes for gate 1's new mechanics (`replay-library.ts scenes`) and take in the 25 newer card records.
- Nothing was tried on real phones, with a real bad line, or with two people.
- While one engine step runs, no button answers: up to two seconds for a pile of triggers, and eight at the very worst.
  Taking the engine off the screen's thread would end that; it is a project of its own.
- Piles of hundreds of triggers (Scute Swarm past 250 permanents) need many passes: each trigger takes 15 to 25 ms here.
  Going on by itself after each pause would spare the taps.
- The phone factor is an estimate.
- When the host keeps a hand for an away player, the log line probably reads as if the host had kept their own.
- `soloWayForward.test.ts` is slow on a busy computer (minutes): its frozen clock keeps the engine's time limit from
  working. It was so before.
