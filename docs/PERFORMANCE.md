# Performance: the budgets

**The rule: a change that breaks a budget does not ship without saying so. Every hand-over states what it costs per card
and per event** (what is drawn again, what is worked out again, what is asked of the server, what moves and for how long).

Numbers of 28 December 2026. All of them are from a laptop, none from a phone (the last section says what that leaves out).

## The table

Board: `__tests__/helpers/busyTable.ts`, real cards, piles of tokens, counters, attachments: 66 permanents at a table of
three, 88 at a table of four.

| | Before the pass | Now | Budget | Checked by |
|---|---|---|---|---|
| Components drawn for a tap (3 / 4 players) | 319 / 337 | 245 / 263 | 255 / 273 | `tableRenders.test.tsx` (13 events) |
| … for a land played | 638 / 674 | 242 / 260 | 252 / 270 | same |
| … for a card opened to read | 321 / 339 | 204 / 213 | 214 / 223 | same |
| … for the game menu opened (307 / 316 until its long tail moved to two sheets, 2026-12-29) | | 273 / 273 (a player nothing changed for is not drawn again, 2026-12-30) | 283 / 283 | same |
| The gold line's handle and its padlock drawn for a card selected or tapped | the handle, each time | not at all; turning the padlock draws the handle only | not at all | `splitTable.test.tsx`, `combatRedraws.test.tsx` |
| Cards on the battlefield drawn again | the changed ones | the changed ones | the changed ones | same |
| Cards drawn as combat damage lands (3 players, 48 cards) | 42 | 0 while the lane holds for the blow, 1 as it closes | 0, then 8 | `combatRedraws.test.tsx`, `hitsReach.test.tsx` |
| … when four are hurt and live (their numbers go red): small cards in the lane as it lands, then cards of the table as it closes | | 4 and 0, then 4 | the hurt ones, each once | `combatRedraws.test.tsx` |
| One blocker picked, by a line or by taps: cards drawn (same table) | 15 to 17 | 0 | 1 | `combatRedraws.test.tsx`, `combatLaneScreen.test.tsx` |
| A combat starting: cards drawn | 18 | 2 | 4 | `combatRedraws.test.tsx` |
| Attackers sent (a drag, a tap, "+ All here" with 14 creatures), moved, taken home: cards drawn | 26 | 0 | 0 | `combatLaneAttackScreen.test.tsx` |
| Blocks arriving on two attackers: cards drawn | | 2 | 2 | same |
| "Whole table": the lane folded away, back by the link, back for a lifted card: cards drawn | | 0, 0, 0 | 0, 0, 0 | same |
| … the lane's own light cards drawn as it folds / comes back (2 fight, 80 small pictures) | about 80 each way | 4, 2 | 4 each way | same |
| One opponent's side wide, across to another, back to all (17 of yours, 15 of theirs): cards drawn; light cards drawn; everything drawn | | 0; 0; 291, 249, 296 | 0; 0; 300, 255, 320 | `combatLaneWide.test.tsx` |
| … a creature dropped while it is wide: cards drawn; light cards drawn; everything drawn | | 0; 1; 379 | 0; 1; 410 | same |
| … components drawn in all, folding / coming back | 1,646 / 1,532 | 372 / 431 | 410 / 475 | same |
| The board locked or opened with the padlock: cards drawn | | 0 | 19 | `combatRedraws.test.tsx` |
| The table itself drawn while the lane holds for the blow | | not at all; once as it closes | the same | same |
| The rows close up as the lane does: clocks started; cards drawn; anything at the end | | 1 (none when nobody died); the 1 above; nothing | the same | `combatGlide.test.tsx`, `combatLaneAttackScreen.test.tsx`, `combatLaneScreen.test.tsx` |
| The table itself drawn for a damage number coming or going | twice a beat | not at all | not at all | `combatRedraws.test.tsx` |
| … and the engine's own block and damage plan, 2 to 14 attackers | | 3 to 4 ms | 10 ms | by hand: `blocker-pick.ts` |
| Words looked up again for one event | about 240 | 0 to 2 | each word once | `wordsKept.test.ts` |
| Processor time of a tap, 3 / 4 players | 33 / 39 ms | 17 / 19 ms | 25 ms | by hand: `table-bench.tsx` |
| … of a card opened to read | 25 / 27 ms | 8 / 8 ms | 12 ms | same |
| React work for one frame of a pan, the arrow or the turn light | none | none | none | by reading the code |
| … of a zoom | only as it crosses a step (larger pictures, badge size) | the same | the same | same |

"Cards" are the full ones on the battlefield (`BoardCard`). The combat lane draws its own light ones (a picture, a name, a
size): each change draws only the ones it moves. The lane's motion is transform and opacity on the UI thread: at most one
view per creature standing in it while it opens or closes (past 24 opposing creatures theirs fade instead), and the blow's
arrows on one clock: three views each (shaft, head, its drawing), eight of each made ready as the lane opens, two more for a
number, made as the arrows go out. Nothing in it runs per frame in JS or loops.

A place in the rows (`Place`) is drawn only when it, or the card in it, changes (`samePlace.ts`); it used to be drawn at every
change of the game. In your own rows each has one small animated style: it costs its making when the card comes to the board,
and runs only for the 840 ms of a closing in which a gap is closed. Not measured on a phone.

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
| Everything else in the iOS export (fonts, icon fonts, small pictures) | 41 files, 4.7 MB (was more than 89 files, 22.5 MB) | 6 MB | `startSize.test.ts`, `iconFamilies.test.ts` for what is imported; the export by hand |
| Icon glyph tables read as the app opens | 41 KB, 2 families (was 531 KB, 15) | the families used | `iconFamilies.test.ts` |
| The code file of a published iOS update (Hermes bytecode; read from disk as it is needed) | 8.5 MB | 10 MB | by hand: `npx expo export --platform ios --dump-sourcemap` (without `--dump-sourcemap` it carries 4.4 MB of debugging data no phone gets) |
| Stats: components drawn when the list is switched | 152 (was 327), no fact, chart or podium metal among them | 169; no fact, chart or podium metal | `statsRedraws.test.tsx` |
| The same question asked twice at once | asked once | asked once | `apiShared.test.ts` |

Asked on opening: Home 5 (pods, account, tables, recent games, running games; 7 with a game running), Decks 1, Players 1,
History 3, Stats 5 (9 for somebody with one pod), table games 4. Asked again on coming back: Home (what is under a minute
old is not), History, table games. A running match asks every 4 s, then 10 s, 30 s and 10 minutes the longer nothing
happens. A table game doesn't ask: the line stays open, with a small sign of life every 25 s.

## An update (28 December 2026)

- **What a phone downloads.** Only the newest update, and of it only the files it doesn't have. In 24 updates in a row the pictures
  and fonts never changed, so it is one file each time: the code, 8.5 MB, about 4.3 MB as it travels (gzip here; Expo says it
  compresses with Brotli or gzip, its server was not measured). That is 35 s at 1 Mbit/s, 7 s at 5, under 1 s at 50.
- **Every update is the whole file again**, however small the change. The difference between two updates in a row is 0.9 MB, over a
  day and 22 updates 1.6 MB. Expo can send that difference, but the app must be built for it: `updates.enableBsdiffPatchSupport`
  in `app.config.ts` and `app.json`, off by default in SDK 55, a native build.
- **No card data is in it** (`rules/data/records.json` stays on the server). Of the code that can be attributed: 43% packages, 29%
  the rules, 28% the rest of the app.
- **The launch never waits for an update.** The app opens on what it has, downloads behind it, and changes over by itself only if the
  download ends within 3 s of an untouched launch; otherwise with Restart, or at the next launch. That is the "open it twice".
- **A download that is cut short starts from zero**: the file is kept in memory until it is whole. Closing the app loses it.
- **`downloadProgress` can't be shown.** It is an average over files: with 35 of 36 already there it says 97% at once. The one file
  that is left can't be read out of it either: for a compressed file iOS adds about 1% per packet and stops at 99% (tried with
  Apple's own code against a local server), Android reports nothing. So the line moves and doesn't fill.
- **Cost at launch.** Without an update: one request (17 KB), made by expo-updates; the bar used to make a second one. With an
  update: one check and one download; it used to be three requests and "Downloading" shown twice.

## Card pictures that don't come (29 December 2026)

A white card on the table is our own stand-in: the card's words on a light tile, shown while its picture is not here. Code:
`pictureRoads.ts` (when it is asked for again, and by which way), `CardPicture.tsx`. Tests: `pictureOutage.test.tsx`.
Simulated, 40 cards without a picture (12 for the dead connection):

| What | Before | Now | Budget |
|---|---|---|---|
| No network for 10 s: all pictures there, after its return | 13 s | 3 s | 32 s |
| … for 1 or 3 minutes | 8 s | 15 s (by luck of the moment, up to 32) | 32 s |
| … for 10 minutes | 68 s (up to 120) | 15 s | 32 s; at once when the app is opened again |
| Requests in those 10 minutes | 360 | 63 | every card once, then one in 30 s for the whole table |
| The system's connection dead without a word, never mended | never | 16 s; the next cards at once | 16 s |
| A network on which only small pictures get through, 12 cards wanted sharp | 41 s | 16 s (small first, the sharp one over it when it comes) | 18 s |
| Requests when all goes well | one a card | the same | one a card, nothing by the other way |
| Downloads the other way | – | 4 at once, 2 of them for small ones | 4 (16 at most left hanging: they can't be called off) |
| Files kept the other way | – | 200, about 20 MB, in the cache folder | 200 |
| Decoded pictures in memory | the system's 20 MB, and those on the screen | the same | the same |

One timer for the whole table, only while a picture is missing. "This was wrong" sends how the pictures went, in numbers.

## Measuring

```
npx tsx scripts/perf/table-bench.tsx --jitless                 # ms per event; --profile tap says where they go
npx tsx scripts/perf/event-path.ts --jitless                   # the engine, the messages, the layout, by board size
npx tsx scripts/perf/blocker-pick.ts --jitless                 # one blocker picked, by number of attackers
npx tsx rules/scripts/speed-bench.ts                           # the engine's biggest boards
npx expo export --platform ios --output-dir <a scratch folder>    # the sizes
SHOW=1 npx jest table/tableRenders --forceExit                 # today's counts, instead of checking them
```

Compare two versions on the same computer, one right after the other, and read the "least" column: a busy computer only
ever adds.

## What usually makes the table heavy

- A new function or object made on every draw and handed to something that would otherwise be skipped.
- Something that moves from card to card (a ring, a number) handed to every card as a prop. `told.tsx` tells only the card it
  is about.
- Work in a sheet that is closed. `Sheet` skips it (`bothClosed`); what is worked out before it, for it, isn't skipped.
- Anything asked of the engine while drawing. Ask in a memo that depends on the table, or when the sheet opens.
- A gesture's callbacks added to a variable (`const pan = Gesture.Pan(); pan.onStart(…)`). They run on the UI thread only in one
  chain from `Gesture.Pan()`; otherwise in JS, where a phone also ignores `fail` and `end`. `gestureThread.test.ts` looks.
- Movement that isn't `transform` or `opacity`, and anything that loops while nothing happens. On the table nothing loops.
  Two things there still move by layout, on the screen's own thread, for a fifth to a quarter of a second or while a finger
  holds them: the line between the boards (`SplitPanes.tsx`) and what rides up over the event line (`foot.tsx`). The show's
  green spark (life a card gave) is moved by the app's own thread: see below.

- State of the live show in the table screen. What is on is kept beside it (`ShowQueue` in `BoardShow.tsx`): entering at a stop,
  entering with a result and leaving draw nothing of the table. It used to be 183 components each time it left. A budget of
  zero, with a combat and without, `showInLane.test.tsx` "BUDGET"; with the lane open the lane itself then closes a dead card's gap.
  One exception, allowed 2026-12-29: when a card left the table its board closes up only once the show has told it (`rowHold.ts`),
  so that player's board, and no other, is drawn once then. No card on it is. It used to be part of the drawing the news makes.
  Since 2026-12-30 the card that left is drawn where it lay until the show's own copy covers it (about 0.6 s): its views are kept,
  not made, and go when the show ends and the board closes up (28 for a creature, on a table of 519); no other card is drawn, and letting go of it redraws that one place (`laneHold.ts` `usePictureGone`). No limit was
  raised for it; `heldPicture.test.tsx` "BUDGET". Only for a result nobody was stopped for, and only the one told first.
- **The show as a story** (`ShowStage.tsx`): one more full-table layer (the dim) while it is up, and at most four things moving,
  each by transform and opacity on the native driver: the spell, the lit cards (one clock), the words' plate, the lines (one
  clock). It draws itself at most 5 times to the stop and 8 from the result to its end (measured: 2 and 3); `showInLane.test.tsx`
  "BUDGET, the show itself". A card bounced to
  your own hand is drawn there only as it arrives: one more drawing of the closed hand, none of a board (`useOnTheWay`, `laneHold.ts`). Should the dim stutter on an old phone: switch it without a fade; then the spell without its growth.

## Over budget, known

- **Many triggers in one step.** Two steps of the 300 games are over the budget of 500 ms, for two reasons. A land entering
  with 769 landfall tokens watching (819 permanents): half of it is each trigger looking through every permanent for
  "triggers an additional time". And 62 copy triggers resolved in one step (103 permanents), about 22 ms each: the board is
  worked out twice for each one, and the replacement effects are looked for on every card. Tried outside the repo: 61% and
  31% less without handling tokens in another way, 72% and 42% with identical tokens worked out once, the same games to the
  last step. It touches the heart of the rules, so it is an engine batch of its own, with the answer key.
- **A table game's messages.** Each one carries everything the engine remembers of the turn: 18 KB at 36 permanents, 33 at
  66, 71 at 124, 188 at 260 on the test board, where the whole board came down in one turn (nearly all of it is that
  memory). Early in a turn it is a few KB. Plan: send only what was added; an older phone must still get the whole.

- **The live show's green spark** (only with "Show what happens" on, only for life a card gave) is moved by the app's own
  thread for 1.0 to 1.4 s, so a busy moment can make it stutter. Each part is told only while it changes;
  `sparkQuiet.test.tsx`. Damage no longer uses it: its bowed arrows (`bowArrows.tsx`) are 7 views each, 42 for six, moved by
  transform and opacity on the UI thread, nothing drawn again while they grow. Each creature that dies of one has one view
  more, so that its skull waits for the landing. Their ways are worked out once a moment (`bowPaths.ts`), about 2.5 ms for
  six with 88 cards in sight, on the laptop as an interpreter.
- **A spell's arrows** (ShowStage) bow the same way since 2026-12-30: five views each, seven with a number (straight they
  were three and five), made as the result opens and not before. Six ways among twenty other lit cards, once a result, on
  the laptop as an interpreter: 1.1 to 2.1 ms on a phone's table, 2.2 to 4.9 on an iPad's (the most it may take: 5).

## Not measured

Frames per second, the delay of a finger, pictures being decoded, memory, battery, and React Native's own work for each
view. Only a phone shows those.
