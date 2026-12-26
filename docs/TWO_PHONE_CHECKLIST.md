# Two phones, half an hour

The rules engine has been tested with thousands of simulated steps, and never on real phones. This script tries what
only phones can show: two people acting, bad signal, the app put away, and speed. About 25 minutes with two phones and
5 alone.

**If a step fails**, don't start over. Take a screenshot of **both** phones, note the step number and the time, and go
on with the next step. What else to send is under each part.

## Before you start (3 minutes)

- Both phones: the latest version (close and open the app twice). In Settings → Labs: **Virtual table** and **Rules
  engine** on. For part F also **Play against the computer**.
- Two accounts in the same pod, each with a deck. Phone A hosts. Best decks: one that makes many tokens for A, and one
  with instants for B.
- For the big board in part E, A's deck should be the token one.

## A. Sit down (3 minutes)

| # | Do | Pass |
|---|---|---|
| 1 | A: Table games → Start a table → pick both players and their decks | The table opens on A |
| 2 | B: Table games → Your open tables → tap it | Both see both names. Neither sees the other's hand |
| 3 | Both: Keep. One of you takes a mulligan first | The one who kept reads "waiting for …"; then both see the roll for who goes first, with the same winner |

## B. Both act (5 minutes)

| # | Do | Pass |
|---|---|---|
| 4 | Play two turns each: land, spell, attack | Each play shows on the other phone within about 2 seconds |
| 5 | A casts a creature. B, with an instant in hand, answers it | B is asked before it resolves; the instant resolves first |
| 6 | A attacks. B chooses blockers | B's event line says it's attacked and what to do. Life totals match on both phones |
| 7 | While B is choosing, A taps around the table | A reads that the table waits for B. Nothing on A looks frozen: cards open, boards move |
| 8 | A casts something with a target and takes it back before choosing | The card is back in the hand, the lands are untapped |

## C. Undo (2 minutes)

| # | Do | Pass |
|---|---|---|
| 9 | A plays a land, then Undo | It is back in the hand on both phones |
| 10 | A casts a spell that asks something, answers, then Undo | Both phones go back to before it. Buttons still work after: play on for one turn |

## D. Phone away, signal lost (6 minutes)

| # | Do | Pass |
|---|---|---|
| 11 | B, on its own turn: go to the home screen for a minute, then come back | The same table, still B's turn, buttons work |
| 12 | B is being asked something: close the app completely, open it, go back in from Your open tables | The same question is there and can be answered |
| 13 | A: airplane mode, then play a land and a spell | "Reconnecting…" shows. The table doesn't freeze |
| 14 | A: airplane mode off | Within about 10 seconds A is back and both phones show the same cards, each play once |
| 15 | B, while the table waits for it: airplane mode and leave it there | A reads that B is away; after the countdown the host can **pass** or **let the engine answer** for B, and the game goes on |
| 16 | B: airplane mode off | B is back in the game as it is now |

**Send if one fails:** both screenshots, which phone was off and for how long.

## E. The split table and a long turn (6 minutes)

| # | Do | Pass |
|---|---|---|
| 17 | Drag the line between the boards up and down; double tap it | It follows the finger, stays where you leave it, and the double tap puts it back |
| 18 | Watch the event line for a whole turn of the other player | It says what they do, and goes away by itself. It never covers the button you need |
| 19 | When your turn comes | The line tells what the other did since your last turn |
| 20 | A plays a long turn: as many spells, triggers and tokens as possible (tokens can be made from the menu, **Create a token…**: make 40 creatures) | Each tap answers within about 2 seconds. Longer than 3 is a fail: note what was tapped |
| 21 | With that board, set off many triggers at once | They resolve, or stop with "… more on the stack: pass to go on resolving" and go on when you pass |
| 22 | A attacks with everything; B blocks | Both can choose, and the numbers of damage make sense |
| 23 | Scroll and zoom that board on both phones | It moves without jumping |

**Send if one fails:** the screenshot, how many creatures there were, and what model the phone is.

## F. Alone, against the computer (5 minutes)

| # | Do | Pass |
|---|---|---|
| 24 | Open a deck → Play this deck solo → against the computer. Keep | The computer keeps or takes a mulligan, and the game starts |
| 25 | Play four turns each | The computer never thinks longer than about 3 seconds for one play, and never stops |
| 26 | In the computer's turn: home screen for a minute, come back | It goes on with its turn |
| 27 | In your turn: close the app, open it, open the deck again | The game is there as you left it, and buttons work |
| 28 | Undo your last play, then play on | The computer still answers |
| 29 | In the computer's turn: More → New game | A new game, and the computer plays in it |

**Send if one fails:** right away, before a new game, **More → Game log for debugging → share**. That file lets us play
the very same game again. It holds both hands and decks of that solo game. (It doesn't exist for games between two
phones: there, screenshots are what we have.)

## If taps stop working

Don't close the app yet. In this order, and note which one helped:

1. Read the event line and the bottom bar: is a question, or another player, being waited for? Screenshot.
2. Open and close a card. Does anything answer?
3. Undo once.
4. Go back to the menu and into the table again.
5. Close the app and open it.

Send: the screenshot of step 1, what you tapped last, which step helped, and (solo) the game log.

## What to send back

- "All pass", or the numbers that failed with their screenshots.
- The slowest moment you noticed, even if it passed: what was tapped, about how long.
- The two phone models.
