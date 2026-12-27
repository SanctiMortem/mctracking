# Build plan: A, the drop card (not chosen, kept for its rules)

Not built. This is what one session would do if the owner picks A on the board (`board.html`). What exists today is in `FINDINGS.md`. The board online (private): https://claude.ai/artifact/9nqRUyFaDaQzxcYYUD9E6F. Rebuild it with `node docs/design/table-recap/src/board.mjs`.

## Recommendation

Build A: one small card that drops in at the top of the board, says what a trigger did and to whom, and goes by itself. The same card, taller, is the recap when you come back. Take one thing from C: the card that triggered glows, if it is already on the screen.

**Would not build:** a second log or a panel that stays, a replay of everything missed, arrows across the table, sounds, speed settings.

The bottom line (`EventLine.tsx`, `eventWords.ts`) keeps its look, words and order.

## What the owner gets

- Two switches in the ••• menu: **Show what happens** (off at first) and **Recap when I come back** (on at first).
- **Live card:** triggers, deaths, life and combat results only. Casts and arrivals stay with the bottom line.
- **Recap:** a row per player (life then and now, what was lost, what is new) and what waits for you. Short absences get up to three lines instead.
- **A question or an attack is waiting for you:** the recap doesn't open. A small "Recap" button stands beside the turn label.

## Files

| File | Work |
|---|---|
| `components/table/happenings.ts` (new, pure) | Two views and their rules data in, groups out: source card, controller, ×N, result per player |
| `components/table/awayRecap.ts` (new, pure) | Bookmark and view now in, recap rows out; also decides between nothing, short, long and button only |
| `components/table/tableBookmark.ts` (new) | Saves and reads the bookmark, one per table and seat, on the phone |
| `components/table/DropCard.tsx` (new) | The card, its queue, and the recap form |
| `components/table/GoldfishTable.tsx` | Mounts it, holds the switches, clears it on undo |
| `hooks/useSharedTable.ts` | Says "you are back" on `welcome`, and "undone" when an update says so or the number goes down |
| `components/table/PlayFeed.tsx` | On return, empty the queue (see "One thing about the bottom line") |
| `BoardCard.tsx`, `OpponentGlance.tsx` | The glow on a card already drawn |
| `layers.ts` | A layer for the card, under sheets and questions |
| `locales/en.json`, `locales/es.json` | Words, both languages |

## Data

**Live card: nothing to add to events.** Triggers come from `rules.stack.history` (new ids since the last view). Deaths and life come from comparing the two views and from `rules.overlay.memory.events`.

**Bookmark:** log number, turn, time, last stack id, each player's life, poison and commander damage, battlefield (id, shown name, controller), and your own hand (ids and names, on your phone only). Save it when the app goes to the background, when the screen closes and at each turn change.

**Optional, later, its own piece:** the server answers the `lastSeq` the phone already sends with the public events since then. Touches `game/engine.ts` and `table-server/src/table.ts`, and needs a worker deploy. Only then can a long recap say *why* ("Damnation killed 9"). Until then it gives the net change alone.

## Rules the card must keep

1. **Hidden cards.** Names only from what the seat was sent (`viewerName`, `shownDef`). A face-down card is "a face-down card".
2. **Never guess a cause.** `life` events carry none. Name one only when the fixed amounts add up to the real change; otherwise show the change alone. "Damnation killed 9" only when it was the one spell resolving in that update.
3. **Group** by controller, source card and ability. Keep a group open until the stack is empty or the turn changes. Sixteen triggers are one card with ×16.
4. **Undo** clears the card and its queue at once.
5. **Give way** to questions, attacks on you, reveal notices and open sheets.
6. If the bottom line is showing "Since your last turn", offer the button and don't open the recap.
7. Don't say "your turn was passed for you": the phone can't know. Say "N turns passed".
8. If your own hand changed while away, say "Left your hand: X" with no reason. Only you see it.
9. The glow never moves the camera.

## Timing and size

- In: 220 ms (slide 16 pt and fade). Out: 160 ms. Stays 2.6 s, or 1.6 s when another waits. At most three wait; older ones are dropped.
- Reduced motion: fade only, 120 ms.
- Away under 8 s: nothing. Under 90 s and at most one turn change: the short form. Longer: the full recap, until a tap or 12 s.
- Width 249 at 375, 212 at 320 (recap 304). With two players: centred, at most 320. Text never under 12.

## One thing about the bottom line

On return after an absence, `playsBetween` compares the old view with the new one and can queue up to six old plays, which the bottom line then shows as if they were new. Emptying that queue on return changes what feeds the line, not the line. Read in the code; not seen on a phone.

## Tests

- **Grouping** on the recorded games `four-6011`, `6016`, `6018`: no crash, no land, tap or step, and results that add up to the real life change.
- Sixteen Scute Swarm triggers in one step make one group.
- Hidden cards: each seat's cards and recap never contain a name that seat wasn't sent.
- Undo empties the queue; question, attack on you and reveal hold the card back.
- Absence: 5 s, 30 s, 20 min, same turn, bookmark missing, bookmark from a table that was undone past it.
- Every word in both languages; longest Spanish card at 320.

## Order

1. `happenings.ts` and its tests.
2. `DropCard.tsx` with the switch, undo and giving way.
3. Bookmark, `awayRecap.ts` and its tests.
4. Glow, Spanish, small phone, reduced motion.
5. Two phones for real, before the switch is offered to anybody.

If the session runs short, stop after 3: the glow is the piece that can wait. JS only, so it ships as an OTA. No migration and no worker deploy.
