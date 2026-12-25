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

## The rest

- Their name on their board, or their chip in the players row, opens their library, graveyard, exile and commander beside
  the board; again closes it (the chip's second tap: their details). The crosshair puts both boards back whole.
- A phone on its side: the boards stand side by side, yours on the left with the hand. Tablets split top and bottom.
- Each board has its own camera (pinch, drag, double tap). A card dropped anywhere on the table lands on yours.
- The opening hand and a game alone have no split. "Board as list" replaces both boards, as before.
- The line's gesture is a plain pan with a distance. Never `manualActivation` (it leaves iOS without taps).
