# Build plan: D, the board acts it out

**Sessions 1 (the live show) and 2 (the recap on return) are built, 2026-12-26; session 3 is not.** What came out different is under "as built" in each. The owner liked C and asked for a recreation on the board, with arrows and highlights (2026-12-26). D is that, drawn on `board.html` (online, private: https://claude.ai/artifact/9nqRUyFaDaQzxcYYUD9E6F). What exists today is in `FINDINGS.md`. The plan for A is in `BUILD_PLAN_A.md`; its nine rules on hidden cards, causes, grouping, undo and giving way hold here too, except the last: here the source card may grow.

## What the owner gets

- **Watching:** the table dims, the card that did it lifts with a gold ring, arrows go to who or what it hit, the number lands at the tip. Red hurts, green gains. A card that already died shows dashed, with ×N.
- **Back after a short time:** the last few moments, played once.
- **Back after a long time:** the board as you left it in a gold frame, up to six moments, then now, with each player's total change.
- **A question or an attack is waiting:** nothing plays. A "Recap" button starts it.
- One tap anywhere jumps to now. Two switches in •••: **Show what happens** (off at first), **Recap when I come back** (on at first).
- The bottom line keeps its look, words and order.

## One idea underneath: the moment

A pure function turns one step of the game into moments:

`{ turn, source: { card, controller, gone }, times, hits: [{ player or card, change }], arrives, dies, attack }`

Live, recap and replay all draw the same moment. Same source, controller and ability while the stack is busy is one moment with ×N.

## Session 1: moments and the live show

| File | Work |
|---|---|
| `components/table/moments.ts` (new, pure) | Two views and their rules data in, moments out |
| `components/table/momentPlay.ts` (new, pure) | Queue, order, timing, dropping when it falls behind |
| `components/table/BoardShow.tsx` (new) | Dimming, arrows (`react-native-svg`, already in the app), numbers, the strip in the middle |
| `components/table/cardSpots.ts` (new) | Where a card or player box is on the screen now, after pan and zoom |
| `BoardCard.tsx`, `OpponentGlance.tsx`, `OpponentStrip.tsx` | Report their spot; lifted, hit and dashed looks |
| `GoldfishTable.tsx`, `layers.ts`, `locales/*.json` | Mount, switch, layer, words in both languages |

**Hardest part:** `cardSpots.ts`. The board pans and zooms and small boards draw small. If a card isn't on the screen, the arrow uses its owner's box. The camera never moves by itself.

### Session 1 as built

- `components/table/moments.ts` (what happened, and the queue), `showSpots.ts` (player boxes, panned cards, arrow shapes), `BoardShow.tsx` (the hook and the drawing), `services/labs/boardShow.ts` (the switch, off at first, in the ••• menu, only with the rules engine on). `OpponentGlance.tsx` exports `glanceSpots`, where it draws each card.
- The real cards don't change: the show draws larger copies over them, in one layer that lets every touch through. A touch ends it.
- Having priority alone does not end it (in a four-player game that is nearly always). A question, an open sheet, the hand or a card in focus does. What it missed is not played later.
- Behind by more than three: bare triggers go first, then the oldest. Nothing is added up; the life totals are always right anyway.
- Life that no card explains (mostly life paid as a cost) shows nothing, instead of blaming a card.
- Your own bare triggers on your own turn are left out.
- The words sit on the line between the boards, or at the nearest height where they cover none of the cards.
- Looked at in a browser with a recorded four-player game (390x800, 360x640, 800x390 sideways, Spanish). Not yet on a phone: smoothness with a full board is not known.

## Session 2: coming back after a short time

- `tableBookmark.ts`: saves this seat's last view on the phone (already cut to what the seat may see), with log number, turn and time. Saved when the app goes to the background, the screen closes, and at each turn change.
- `awayRecap.ts`: decides between nothing (under 8 s), play, and button only.
- With no moments from the server, a longer absence shows only "now" with each box's total change. That is honest and already useful.
- Empty the bottom line's queue on return (`playsBetween` can show up to six old plays as new).

### Session 2 as built

- `awayRecap.ts` (what to tell, pure), `tableBookmark.ts` (the table as it was left: one file per table game on the phone, the last six, only for that seat), `useAwayRecap.ts` (leaving, coming back, the button). `useSharedTable` says `here` / `leftAt`: false from the moment the app goes to the background or the line drops, until the server has answered again.
- Only at table games. Under 8 s away: nothing. It waits until the table has stood still for 0.7 s (2.5 s at most), then plays up to four moments, the ones that matter most to this player, in order, and then one picture of everything that changed: each life total, what you lost, new cards ringed in gold, who is out. That last picture is left out when the moments already add up to it.
- `momentsBetween(…, { long: true })`: over minutes much is not written down, so "nothing else could have done it" is not used. A number or a death gets a cause only when an event says so or it adds up exactly. More than a turn away: only the last picture.
- The bookmark is not saved at every turn change: leaving the app, the line dropping and closing the screen cover it.
- With something to answer or open, or when a touch cuts it short, a "Recap" button stays for 90 s.
- New live moments during a recap are not queued; it ends with the table as it is.
- The line under the board drops its old plays after a real absence. Its look and words are the same.
- Out of the game, the summary of the last combat steps aside while the board shows something.

## Session 3: the long replay (server change)

The server's stored events can't do this alone: the rules engine's own event is sent and stored without its content, so causes are missing. The server has to write moments down as they happen.

- `moments.ts` also runs in `table-server/`, on the spectator's view, so no hidden card can be in it. Keep the last 200 per table.
- `hello` already carries `lastSeq`; `welcome` answers with the moments since then. Undone ones are left out.
- The phone plays them on the bookmarked board.
- **Which six:** board wipes, your own losses, players knocked out, attacks on you, then the biggest life changes; played in the order they happened.
- Needs a worker deploy. No database migration. Old phones ignore the extra field. Works only for what happens after the deploy.

## Rules of its own

1. Never hold the game back. Pass, Answer and the bottom line work all the time; the show never delays a message.
2. If you get priority, a question or an attack, the show ends at once.
3. If more than three moments wait, skip to the newest and add up the rest in the boxes.
4. During a replay the board is the past: gold frame on, taps only skip, nothing can be played from it.
5. If something new happens during a replay, finish the moment and jump to now.
6. Red and green always come with − and +, for people who can't tell them apart.
7. Reduced motion: arrows appear drawn, cards don't move.

**Timing:** source lifts 280 ms, arrow 380 ms, number 300 ms, each moment 2.0 to 2.6 s; a replay at most 15 s.

## Tests

- Moments from the recorded games `four-6011`, `6016`, `6018`: life changes add up to the real totals, sixteen Scute Swarm triggers are one moment, a wipe is one moment with its deaths.
- No moment names a card the seat (or the spectator) wasn't sent.
- Undo, priority, question and attack stop the show.
- Choosing six out of many; order kept; undone moments left out.
- Arrow ends: card on screen, off screen, small phone where the last box is cut off, two players.
- Old phone with new server and the other way round.
- On a real phone with a full four-player board: is it smooth? Not known yet.

## Order

1 is worth shipping alone. 2 needs 1. 3 needs both.
