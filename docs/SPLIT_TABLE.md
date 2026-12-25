# The split table

Gabo, 2026-12-25: another player's board and yours share the screen, with a line between them that you can drag.
Code: `components/table/splitLayout.ts` (the rules, pure), `useSplitLine.ts`, `SplitPanes.tsx` (the panes and the
drag), `OpponentGlance.tsx` (the small boards), wired in `GoldfishTable.tsx`.

## Where the line goes

The board that matters now gets the room.

| Moment | Their part |
|---|---|
| Your turn | 40% |
| A combat you are in (you attack, you are attacked, you are picking) | 50% |
| Somebody else's turn, or their zones are open | 58% |

- A board that is already full size with less gives the rest to the other one.
- By itself the line leaves yours at least 165 points, so on a short table your cards can still be tapped. A finger can
  go further: 112 points for theirs, 150 for yours.
- Within a moment the line moves by itself only for a real difference (7% of the table), not at every card.

**Dragged**, it stays where you left it for as long as that moment lasts, whatever is played. The next moment moves it.
Each moment remembers its own place, so on your next turn it goes back to where you put it on your turn. A double tap
on the handle gives the moment back to the rule. The places last as long as the table is open; they are not saved.

## Three and four players

One opponent is drawn large; the others are small boards beside it: their creatures as little pictures with
power/toughness (attackers first, then untapped, then the largest), how many are untapped (the shield) and their lands.
Short of room a small board drops the counts, then the pictures, and keeps the name and the shield.

Large is, in this order: whom you are sending creatures at; who has the cards a question asks about (when none is on
screen); who attacks you; whom you attacked; whose turn it is. On your own turn it stays whoever it was. One you tap
(small board) stays large until the next of those changes; while you choose whom to attack, the tap also makes them the target. A player who lost gets no small board.

Tried and left out: one opponent at a time (you lose sight of the others) and columns side by side (unreadable cards at
320 points).

## The event line

Gabo, 2026-12-25 (option B): one line says what is happening, who did it and what you can do. It took the place of the
violet call bar, the red attack box, the stack card and the "Ana played…" notices.
Code: `components/table/eventWords.ts` (what it says, pure), `EventLine.tsx`.

**Where it lives.** It slides up over the foot of the table, above the buttons, and takes no room of its own. It belongs
to the screen and not to a board, so it is the same width with one opponent or three. The boards, the cameras and the
draggable line don't move when it comes or goes (200 ms); your hand, the round buttons and a card's details ride up with
it (`foot.tsx`). The cost: while it is up, your hand can stand over your bottom row of cards, most on a 320 point phone.

**When it shows** (Gabo, 2026-12-25: "it shouldn't stay there forever even when you are already playing; you just lose
more space of your screen"). Only with something to say:

| | How long |
|---|---|
| A question for you, your priority in somebody's turn, an attack on you, the stack, a combat going on, "Ana is choosing" | As long as it is so |
| A spell of yours alone on the stack | Only if it is still there after half a second (most resolve at once) |
| Another player's play | 3.5 s each, 1.4 s when more wait |
| What just resolved, stopped | 1.3 s, 3.5 s. Your own spell resolving as it should isn't said |
| A combat's result | 5 s |
| What the others did since your last turn | 9 s, 11 s when long; the clock stops while something covers it. It ends when a card leaves your hand or you go to combat |

Then a breath of 0.7 s in grey, so it doesn't blink between two things, and it goes. In your own turn that leaves the
screen to you: whose turn and step it is are on the turn label.

**The recap** (`turnRecap.ts`). The last "Ana played Forest" used to stand for the rest of her turn. It read like a summary
and was one item, usually a land, because spells never came through that list. Now, as your turn begins: "What Ana did ·
Attacked you · your life 40 → 37 · cast Bear · land: Forest", what changed for you first; with several opponents "Since
your last turn", each by name. A tap opens the log from that turn on; if you were attacked the button is that combat.
It is written from the states this phone sees, so it can't name a hidden card. A turn this phone didn't see from its start
has no recap at all, rather than half of one.

**What it says**, the first of these: a question for you; the top of the stack; a spell that was stopped, and by whom;
an attack on you; what just resolved; the recap; what another player just played; a combat; your priority;
who is choosing.
Violet: the table waits for you. Red: you are attacked. Grey: nothing is asked of you.

- A tap shows the card. During a combat with blocks known it opens the combat's rows.
- The button is the log, or the whole stack when more than one thing is on it.
- A trigger says what it does, without the "Whenever…" (it has happened). When all it does is move your life by a set
  number, it says what set it off and your life before and after.
- Hidden cards: names come from what this phone may see. A face-down card is never named, and what set a trigger off is
  left out when that card has gone to a hand or a library.

### With the see-and-use council's notices

Its additions met the line in several places. Which surface carries each one:

| What is said | Where |
|---|---|
| "Ana attacks you": damage and poison as the engine would deal them, "lethal" | The event line, red. Several attackers: the amount first, then each name as a button to its card. One attacker: the whole line opens it. |
| What gets through once blocks are known, "lethal" | The event line; a tap opens the combat panel. |
| The combat's rows: first strike, "dies", poison, "lethal" | The combat panel, opened from the line. "Dies" is also on the cards themselves. |
| The last combat against you, readable until your own combat | The recap's button as your turn begins, and "The last combat" in the log. It opens the panel only when tapped. |
| "Ana is choosing: …" | The event line. The pill on the turn label says it only where the small boards don't stand in its place. |
| "Extra turn", whose turn it is while something is on the stack | The turn label (always its full words: nothing stands beside it now). |
| What is on the stack | The event line for the top item, the stack sheet for all of it; "On the stack" stays on the card in the hand. |
| Cards another player revealed | A notice over the table, until its step is over. Its cards need a sheet and a dismiss, so it is not the line's. |
| Notes for you to do, what the engine changed or skipped, "Ana is out", the end of the game, why a button is grey | Banners at the top: they wait for an OK, and the line never does. |

## The rest

- Their name on their board, or their chip in the players row, opens their library, graveyard, exile and commander beside
  the board; again closes it (the chip's second tap: their details). The crosshair puts both boards back whole.
- A phone on its side: the boards stand side by side, yours on the left with the hand. Tablets split top and bottom.
- Each board has its own camera (pinch, drag, double tap). A card dropped anywhere on the table lands on yours.
- The opening hand and a game alone have no split. "Board as list" replaces both boards, as before.
- The line's gesture is a plain pan with a distance. Never `manualActivation` (it leaves iOS without taps).
