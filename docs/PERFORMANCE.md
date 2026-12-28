# Performance: the budgets

**The rule: a change that breaks a budget does not ship without saying so. Every hand-over states what it costs per card
and per event** (what is drawn again, what is worked out again, what is asked of the server, what moves and for how long).

Numbers of 28 December 2026. All of them are from a laptop, none from a phone (the last section says what that leaves out).

## The table

Board: `__tests__/helpers/busyTable.ts`, real cards, piles of tokens, counters, attachments: 66 permanents at a table of
three, 88 at a table of four.

| | Before the pass | Now | Budget | Checked by |
|---|---|---|---|---|
| Components drawn for a tap (3 / 4 players) | 319 / 337 | 269 / 287 | 279 / 297 | `tableRenders.test.tsx` (13 events) |
| … for a land played | 638 / 674 | 265 / 283 | 275 / 293 | same |
| … for a card opened to read | 321 / 339 | 255 / 264 | 265 / 274 | same |
| Cards on the battlefield drawn again | the changed ones | the changed ones | the changed ones | same |
| Words looked up again for one event | about 240 | 0 to 2 | each word once | `wordsKept.test.ts` |
| Processor time of a tap, 3 / 4 players | 33 / 39 ms | 17 / 19 ms | 25 ms | by hand: `table-bench.tsx` |
| … of a card opened to read | 25 / 27 ms | 8 / 8 ms | 12 ms | same |
| React work for one frame of a pan, the arrow or the turn light | none | none | none | by reading the code |
| … of a zoom | only as it crosses a step (larger pictures, badge size) | the same | the same | same |

The processor times are React and the app's own code with node's compiler off (nearer to the phone's engine).

## The rules engine

A tap on the busy board, worked out and sent to every seat: 11 ms at 36 permanents, 20 at 66, 42 at 124, 91 at 260. The
budget for one step is 500 ms here (2 s on a phone); `speedBudgets.test.ts` holds six big boards to a limit, counted
against a fixed piece of work timed in the same moment. Boards past 250 permanents with a pile of triggers are over it (2.4 s
on a busy laptop): see "Over budget".

## Opening the app, and the server

| | Now | Budget | Checked by |
|---|---|---|---|
| Our own code and words read as the app opens, all tabs | 1,076 KB | 1,250 KB | `startSize.test.ts` |
| The table and the rules engine at the start | not loaded | not loaded | same |
| `rules/data/records.json` (on the server; a table asks for its own cards) | 1,137 KB | 1,500 KB, never in the app | same |
| `en.json` / `es.json` (both travel with the app) | 220 / 233 KB | 270 / 285 KB | same |
| Font files read before the first picture | 10, 4.2 MB (was 16, 4.8 MB) | no more than 10 | by hand: `app/_layout.tsx` |
| Everything else in the iOS export (fonts, icon fonts, small pictures) | 52 files, 8.3 MB (was more than 89 files, 22.5 MB) | 10 MB | `startSize.test.ts` for the font imports; the export by hand |
| The code in the iOS export (Hermes bytecode; read from disk as it is needed) | 13.7 MB | 15 MB | by hand: the export |
| The same question asked twice at once | asked once | asked once | `apiShared.test.ts` |

Asked on opening: Home 5 (pods, account, tables, recent games, running games; 7 with a game running), Decks 1, Players 1,
History 3, Stats 5 (9 for somebody with one pod), table games 4. Asked again on coming back: Home (what is under a minute
old is not), History, table games. A running match asks every 4 s, then 10 s, 30 s and 10 minutes the longer nothing
happens. A table game doesn't ask: the line stays open, with a small sign of life every 25 s.

## Measuring

```
npx tsx scripts/perf/table-bench.tsx --jitless                 # ms per event; --profile tap says where they go
npx tsx scripts/perf/event-path.ts --jitless                   # the engine, the messages, the layout, by board size
npx tsx rules/scripts/speed-bench.ts                           # the engine's biggest boards
npx expo export --platform ios --output-dir <a scratch folder>    # the sizes
SHOW=1 npx jest table/tableRenders --forceExit                 # today's counts, instead of checking them
```

Compare two versions on the same computer, one right after the other, and read the "least" column: a busy computer only
ever adds.

## What usually makes the table heavy

- A new function or object made on every draw and handed to something that would otherwise be skipped.
- Work in a sheet that is closed. `Sheet` skips it (`bothClosed`); what is worked out before it, for it, isn't skipped.
- Anything asked of the engine while drawing. Ask in a memo that depends on the table, or when the sheet opens.
- Movement that isn't `transform` or `opacity`, and anything that loops while nothing happens. On the table nothing loops.
  Two things there still move by layout, on the screen's own thread, for a fifth to a quarter of a second or while a finger
  holds them: the line between the boards (`SplitPanes.tsx`) and what rides up over the event line (`foot.tsx`). The show's
  spark arrow runs on the app's thread for about a second (a line's dash can't be handed over), without React drawing.

## Over budget, known

- **Piles of triggers past 250 permanents.** One step resolves about 120 triggers, and after each one the engine works out
  the whole board again: about two thirds of the time goes there and into the lists of what listens. Plan: carry over
  what a resolution didn't touch (a new token on a board where nothing counts tokens changes only itself). It touches the
  heart of the rules, so it is an engine batch of its own, with the answer key.
- **A table game's messages.** Each one carries everything the engine remembers of the turn: 18 KB at 36 permanents, 33 at
  66, 71 at 124, 188 at 260 on the test board, where the whole board came down in one turn (nearly all of it is that
  memory). Early in a turn it is a few KB. Plan: send only what was added; an older phone must still get the whole.

## Not measured

Frames per second, the delay of a finger, pictures being decoded, memory, battery, and React Native's own work for each
view. Only a phone shows those.
