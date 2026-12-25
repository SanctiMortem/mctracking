# Bot council: a second pass on the computer player

25 December 2026, branch `claude/bot-council-368fd6`. The first pass is `docs/STRATEGY_COUNCIL.md`. Opus agents built and reviewed; Sonnet agents played and scored games. All work is in `rules/ai/` and `rules/scripts/`, but for one optional argument in `rules/engine/combat.ts` (`blockRestriction`), which only saves repeated work.

"Old" below is `develop` at 87a88cb, "new" is this branch at f4ca7ac.

## In short

- **Against the old bot it wins more often: 276 of 480 two-player games (58% ± 4).** All of that comes from the three decks studied this round (157 of 240). On the three decks of the first pass the two are even (119 of 240). Four-player tables were even (12 of 24, on an earlier commit of this branch).
- **It is still well short of an expert: 10 wins in 30 games.** Last round it was 8 of 30, but these players were Sonnet, last time Opus, and three of the ten came from slips the player reported. This is not evidence of progress against experts.
- **On positions nobody tuned on the gain is small:** 68 of 94 against 64 (71 against 67 with the deck's plan). Combos did not move without a plan (4 of 11) and sequencing barely (6 of 13 against 5). On the positions it was tuned on it is 190 of 191 against 148; that number says little.
- **Last round's regressions:** most of the flags were not mistakes. The causes of the real ones were fixed, but the counts on fresh games moved less than hoped. Clear gains with four players: dominating without attacking 15 to 0, attackers lost for nothing 14 to 5, and more games finished (19 of 36 against 11). With two players the differences are small enough to be chance, and **haste creatures staying home did not improve** (9 to 10).
- **It is slower:** 27 ms a move against 22 in those games. 8 of 48,300 decisions took over a second, the slowest 3.29 s. The worst game was then profiled and its slowest decision cut from 3.3 s to 1.1 s. Not measured on a phone, which is slower than this Mac.

## The counts from last round: were they real mistakes?

The audit flags anything that looks silly. A flag is not a mistake, so the logged games behind the flags of the old bot (175 two-player games, seeds 3001–3175) were read one by one.

| Flag | Real | Minor | Fine | What was behind it |
|---|---|---|---|---|
| Ability used before a spell | 14 | 8 | 13 | Real: a draw or dig ability took the mana a better spell needed. Fine: the ability made the spell possible or cheaper. |
| Attacker lost for nothing | 2 | 7 | 16 | Mostly good attacks that met a trick or a flash blocker. |
| Haste creature did not attack | 5 | 2 | 4 | Real: too much fear of the swing back. |
| Dominating and did not attack | 4 | 3 | 4 | The same cause. |
| Haste creature kept in hand | 0 | 1 | 40 | Not a problem. |
| Turn with nothing done | 7 | 2 | 4 | Real: mana spent on small abilities, or a spell held for no reason. |
| No development | 2 | 2 | 2 | |
| Unspent mana (the 40 largest) | 2 | 9 | 29 | Nothing useful to spend it on. |
| Land not played | 0 | 3 | 16 | 16 were the audit's own fault: Aggressive Mining forbids playing lands. The audit now knows. |
| Commander held | 1 | 0 | 1 | |

So of last round's five regressions, two were often real (abilities before spells, haste creatures that did not attack), one was seldom real (lost attackers), and two were mostly noise (unspent mana, lands). The haste and unspent mana regressions of last round were counted with four players; those games were read too, and the haste ones had the same cause.

### Fresh games, old against new

Different seeds from the ones that were read. Two players: 175 games, seeds 3501-3675, all the app's decks. Four players: 36 games, seeds 5501-5536, 30 turns at most.

| Flag | 2 players, old | new | 4 players, old | new |
|---|---|---|---|---|
| Ability before a spell | 20 | 16 | 13 | 17 |
| Attacker lost for nothing | 21 | 16 | 14 | 5 |
| Haste creature did not attack | 9 | 10 | 4 | 3 |
| Haste creature kept in hand | 36 | 23 | 7 | 7 |
| Dominating and did not attack | 2 | 2 | 15 | 0 |
| Unspent mana | 106 | 105 | 44 | 45 |
| Turn with nothing done | 9 | 7 | 8 | 9 |
| No development | 2 | 0 | 0 | 1 |
| Land not played | 1 | 0 | 0 | 1 |
| Activation that did nothing | 7 | 4 | 0 | 0 |
| Action the engine refused | 204 | 0 | 1 | 2 |
| Harm aimed at itself | 4 | 2 | 0 | 1 |
| Help given to an opponent | 0 | 1 | 0 | 0 |
| Games won / at the turn limit / stalled | 174 / 0 / 1 | 174 / 0 / 1 | 11 / 25 / 0 | 19 / 17 / 0 |
| Mana spent, cards cast per own turn | 4.12, 1.16 | 4.01, 1.12 | 3.94, 1.14 | 3.92, 1.16 |

Four-player games are few, and two versions play different games from the same seed, so differences of a few flags there mean nothing.

## Positions

Each has the play an expert would make. "Tuned" ones were visible to the builders. "Held out" ones were not; only their totals were looked at. (The titles of the older decks' held-out failures were seen once, in the first baseline run.)

| Set | Positions | Old | New | Old, plan | New, plan |
|---|---|---|---|---|---|
| Tuned, first half | 191 | 148 | 190 | 153 | 190 |
| **Held out** | 94 | **64** | **68** | **67** | **71** |
| Round 2, 14 decks not studied | 42 | 24 | 42 | | |

Held out by topic, without a plan (old, new): mulligan 11, 11 of 12; land 2, 2 of 3; sequencing 5, 6 of 13; hold 5, 5 of 7; removal 5, 6 of 10; attack 9, 9; block 5, 5; commander 4, 4; combo 4, 4 of 11; response 5, 5 of 6; resources 5, 5 of 6; politics 4, 6 of 8.

Round 2 was made because the held-out gain was so small. Three builders wrote 42 positions from 14 other decks before looking at the bot. It then passed 26, about what the old bot passes (24): the first half's fixes had hardly carried over to other decks. After the general causes were fixed it passes 42, but those are tuned positions by then. Four of the 42 were corrected after the first score because another line was as good. The held-out set gained one position from round 2 (67 to 68 without a plan, 70 to 71 with one).

One tuned position still fails: A-35, making every creature an Egg and then sweeping the board. It needs two cards whose only use is each other.

## Against the old bot

Same decks and shuffles, seats and first player swapped, no plans, seeds 501-520.

| Decks | Games | New wins | Share |
|---|---|---|---|
| Yedora, Atla | 80 | 42 | 52% ± 11 |
| Yedora, Goro-Goro | 80 | 40 | 50% ± 11 |
| Atla, Goro-Goro | 80 | 37 | 46% ± 11 |
| **First three decks** | 240 | **119** | 50% ± 6 |
| Henzie, Errant | 80 | 57 | 71% ± 10 |
| Henzie, Tyvar | 80 | 55 | 69% ± 10 |
| Errant, Tyvar | 80 | 45 | 56% ± 11 |
| **Three new decks** | 240 | **157** | 65% ± 6 |
| **All** | 480 | **276** | 58% ± 4 |

## Against an expert

30 games: every ordered pairing of the six studied decks once, seeds 7101-7605, the computer with its plan. Sonnet played the expert seat.

| Expert plays | Computer wins | Against |
|---|---|---|
| Yedora | 4 of 5 | Goro-Goro, Henzie, Errant, Tyvar |
| Atla | 1 of 5 | Yedora |
| Goro-Goro | 0 of 5 | |
| Henzie | 1 of 5 | Atla |
| Errant | 2 of 5 | Atla, Goro-Goro |
| Tyvar | 2 of 5 | Goro-Goro, Henzie |
| **All** | **10 of 30** | |

The Yedora player named their own errors as the cause of three of those four losses (abilities they did not use in time, an attack with the only flying blocker).

What the experts saw it do wrong, most costly first:

- **Blocks with its best piece for little.** It blocked a small deathtouch creature with Terror of the Peaks at 22 life, and one with The Wondrous Wasp, whose presence was holding a lock.
- **Develops with the answer in hand.** Chaos Warp stayed in hand while Defense of the Heart was about to go off, and again against the engine that killed it.
- **Leaves nothing back for an extra combat or for fliers.**
- **Orders its draws badly.** Mirri's Guile kept the offered order while it missed land drops.
- **Pumps before attacking** when it could pump after blocks.

These were read after the code was frozen and are **not fixed**. One was checked and left: a one-land seven kept because the plan liked its cards. That happens in 12 of 12,000 hands.

## What changed in how it plays

**Attacking.** Fear of the swing back now grows with the share of life at stake, instead of jumping. An attack that costs nothing is made. Haste creatures are weighed as blockers too. Counted now: creatures that grow with each land, "whenever one or more of yours attack", annihilator, double strike, reanimation on a hit, and what comes back if the creature holding it dies. If the table can already win, it does that before casting anything.

**The turn.** All the plays for the mana are planned together, with cost reducers and mana made on the way. Paying keeps the colour the next spell needs. Card draw and tutors come before small creatures, sweepers before its own creatures. Mana held for an answer is kept through the second main phase, and holding counts for less when it would mean an idle turn.

**Removal.** Chosen by what a permanent does, not by its size. Waiting removal is cast by the end step. A sweeper is kept when a single answer will do. Removal with an "if" about its own board is read properly. It sees when removing one blocker makes the attack kill.

**Combos.** Endless mana, death loops and untap engines are found and used. Tutors look for the missing piece, or for what saves it.

**An Equipment that is a creature** is equipped to nobody (301.5c), and each Equipment is moved once a turn for a kill.

**Several opponents.** It picks whom to attack by the threat each one is, counts their swings back one turn at a time, and can split its attackers.

## What got worse, and limits

- **Two bugs that would have looked like a frozen game**, both made by this branch and found by the final audits, both fixed with a test:
  - The combo code went round an endless loop up to 56 times to draw seven cards. 2 of 175 two-player games had a turn of over 100 activations. Now at most about 80 when the loop doesn't win at once (162e44a). That is still a long turn to watch.
  - With several opponents, a free Equipment (Lightning Greaves) went back and forth between two creatures without end. It stalled 2 of 36 four-player games. Now each Equipment moves once a turn for a kill, and the "win now" code has a limit for the turn (621965e).
- **Big boards are still slow.** With about 30 permanents and an Equipment or two, one decision can take a second on this Mac, and longer on a phone (not measured). The old bot took up to 0.6 s in the same game.
- **Which commit the numbers are from.** Two-player games and expert games: f4ca7ac, before those two fixes and the speed-up. Held-out positions: f4ca7ac, and the same totals again on the final code. Four-player audit and tuned positions: 51ec273, the final code. The speed-up was checked by playing 24 games before and after it: identical move for move.
- Removal that waits can miss its moment.
- With a kill on the table it casts nothing first, so a fog finds its mana unspent.
- Shield mana for a big creature can delay a cheap play.
- An instant with overload may be cast in its own main phase.
- Paying life as X for a sweeper may go down to 2 life, which is risky against burn.
- Its burn count ignores counterspells and life gain.

## Engine faults for the interactions session

Reported by players. Only the first two were traced to a cause.

- **Filter lands and automatic payment.** Darkwater Catacombs with Sol Ring gives {U}{B}, but a spell needing them is "can't pay" until both are tapped by hand.
- **Archpriest of Shadows:** its record lacks the "damage to a battle" half.
- **Casting from the graveyard.** The Overlords' impending cost, Deadly Rollick and Vandalblast's overload were listed as castable from the graveyard. Nobody tried it, so the engine may refuse.
- **Serpent's Soul-Jar:** the exile trigger resolves but the Elf stays in the graveyard (seen twice).
- **Sakashima's Student** by ninjutsu copied Goro-Goro without asking which creature to copy.
- **Priority after a mana ability.** After tapping a mana creature in a response window with Tyvar out, the player gets "it isn't your priority" until they pass.
- **Cursed Mirror copying The Lord of the Eagles:** no creature could block it, fliers included.
- **Ilharg:** the question says "on top" of the library, the card says third from the top.

Not engine faults, but faults of `play-server.ts`, the tool the experts play through: it lists any known top card of the library as playable, splits card names at commas in block commands, and by default gives no stop for untargeted instant-speed abilities before combat damage.

## Checks

- Same seed, same game: the same 24 games played on two commits that differ only in speed, and three games played twice on one commit: logs identical.
- Solo-log replay: `soloLog.test.ts` passes.
- Typecheck: 23 errors, the known baseline.
- Jest (`rules game table hooks i18n`) on the final code: 4,181 passed, 1 failed. The failure is `aiWatchdog.test.ts`, which deals a random hand and fails whenever the computer rightly takes a mulligan: repeated 40 times it fails 6 times on `develop` and 2 on this branch. Its deck should be fixed so the hand is always a keep.

## How to measure again

```
npx tsx rules/scripts/strategy/run.ts --set held --plan both
npx tsx rules/scripts/strategy/versus.ts --pair Yedora,Atla --seeds 501-510 --plan off --shards 2
npx tsx rules/scripts/ai-audit.ts --players 2 --seed 3501 --games 175 --turns 40 --logs <dir>
```

`versus.ts` and `run.ts --bot old` need the old bot's `rules/ai` copied to `rules/scripts/scratch/ai-old`.
