# Design brief: a "this was wrong" report at the virtual table

You are one of three designers working apart, each from a different starting idea. You design for a phone card-game
table (Magic: The Gathering Commander, four players, a React Native app). Your option goes on a design board the owner
picks from. Nothing is built yet.

## Why

The app plays the rules of the game by itself. It is right more than 99 times in 100, and the faults that are left are
found by the owner in his own games: this week the computer destroyed his 7-mana commander with a spell that says
"destroy target creature with mana value 3 or less". Today such a fault is lost unless he describes it from memory.
We want him to flag it in one or two taps, at the moment or afterwards, so the engine team can replay exactly what he saw.

## The owner's taste (he is not an engineer; he rejected the last thing that shipped without a design)

"the yellow box is horrible.. not at all subtle and just clumsy and boxy". He picked, last time, the quietest options:
light instead of frames, a small mark on a card's corner, one serif sentence. So: quiet, refined, clear. Nothing boxy
or loud, nothing that covers the game, no new permanent button cluttering the table. If in doubt, do less.

## What the report is (decided; design the experience round it)

- A report is: the thing he pointed at (a log line, a card, a spell on the stack, or a question the game asked), one
  plain reason, an optional short note, the time, and a capture of the game taken by the app without him doing anything.
- It is saved on the phone at once. Nothing is sent anywhere by itself. He sends it when he wants with the phone's
  share sheet (a small file, or a short text with a code): so a report has two states, "On this phone" and "Shared".
  There is no server inbox, so never say "sent to us" or "received".
- Plain reasons to choose from (you may reword, keep them this plain, five at most plus "something else"):
  "This shouldn't have happened", "I wasn't asked", "The wrong player chose", "The text is wrong", "Something else".
- A note is optional and typed. No voice notes.
- Reporting never stops the game: the table goes on for everyone, he keeps his priority and his place. If the game is
  waiting for him while he reports, the waiting stays as it is. It can be done in the moment or afterwards from the log.
- The other players see nothing: no note, no mark. A report is private.
- The app has these gestures already, do not take them: a tap on a card selects it; a long press on a card on the
  table targets / taps it / opens its big view; a tap on the bottom line ("event line") opens what it speaks of; its
  "Log ›" button opens the log; the "•••" button opens the menu. Free today: a long press on a log line, a long press
  on the bottom line, a long press on a spell in the stack list, a row inside a card's big view, a row in the ••• menu.

## Your file

Write ONE file: `docs/design/report-wrong/src/opt-<yourname>.mjs`. Touch no other file. It exports an array with ONE option:

```js
import { action, card, logRows, menuRows, sheet } from './kit.mjs';
export default [{
  id: 'short-id',          // letters and dashes
  name: 'Two or three plain words',
  idea: 'Two plain sentences a non-engineer understands: where it lives and what he does.',
  taps: 'e.g. "2 taps in the moment, 2 from the log"',
  css: `…`,                // EVERY selector starts with .o-<id>
  cases: { where, tell, after, later, es },   // each an object, or a function (lang) => object
  mount(ph, kase, h) { … },                    // optional, runs in the page once per phone
}];
```

Five phones are drawn left to right, all on the same moment (below):
1. `where`: how he reaches it at the moment something went wrong. Show the control in use (a pressed row, a small
   menu under his thumb, …) and, in words drawn on your phone only if the app would draw them, nothing else.
2. `tell`: what he tells us: the thing he is pointing at (shown back to him so he knows what he flagged), the reasons,
   the optional note, one button to save. As little typing as possible. One screen, no steps if you can.
3. `after`: right after saving: a quiet confirmation, and the table visibly going on.
4. `later`: his reports as a small list he can open later: what he flagged, when, "On this phone" or "Shared", and
   how he shares one (or all). Say in your hand-back where this list is opened from.
5. `es`: the `tell` phone in Spanish (your case gets `lang`: write both languages' words yourself, natural Spanish,
   "tú" form, card names stay in English).

A case's object is merged over the scene. Keys you will use:
- `modal`: HTML drawn over the WHOLE phone (a sheet). `sheet(title, subtitle, bodyHtml)` draws the app's real bottom
  sheet with its dark veil; `action(label, hint, cls)` a menu row as the app draws it (`cls: 'pri'` = the gold main
  button); `menuRows(lang)` the ••• menu's rows as they are today; `logRows(lang, extra, cls)` the log's rows
  (`extra(i)` → HTML at the right end of row i, `cls(i)` → a class on row i; row 0 is the newest: the wrong one).
- `over`: HTML drawn over the table only (inside `.tb`, positioned absolutely), under the bottom line and buttons.
- `line`: the bottom line `{ title, detail, card: 'atarka' | null, tone: '' | 'act' }` (change it only if your design does).
- `label`, `cls`. Leave `bar` alone.
- `mount(ph, kase, h)`: `h.box(selectorOrElement)` → `{x,y,w,h,cx,cy}` in points of the table `.tb`
  (`h.box(sel, true)`: of the whole phone); `h.card('tyrant')` → that card's element; `h.layer()` → a div over the
  table, `h.layer(true)` → a div over the whole phone (above a sheet). Use it for anything that must meet a card or a row.
- The phone is 375 × 812. Top row `.hd`: boxes `.ch[data-c="ana|beto|caro"]`, your life `.me`, Undo `.un`. Table `.tb`:
  the large board `.lg` (Ana's), two small boards `.sd .sm[data-s="beto|caro"]`, the middle line `.sp`, your board
  `.mn`, your hand `.hr`, the bottom line `.ln` (`.ln em` is its "Log ›" button), then the buttons `.br`
  (`.br .bt.sq` are the library and "•••"). Cards: `.cd[data-k="name"]`; yours: `shaman hoarder tyrant lathliss`
  (`atarka` is in the page with class `gone`, hidden: it was just destroyed).
- Colours: only the CSS variables. `--bg --bg2 --sf --el` surfaces dark to light; `--tx` text, `--t2`, `--mu` muted;
  `--bd --bd2` borders; `--g` gold (whose turn / the main button); `--v` violet (the game waits for someone);
  `--r` red (harm). Fonts: `NS` (Noto Serif, titles and sentences), `WS` (Work Sans, everything else).
  It must look right in the second theme too (`th2`, which only swaps the variables).
- No animation is needed: these are still pictures of a flow.

## The moment (kit.mjs; do not change it)

Ana's turn 6. Beto's Smother ("Destroy target creature with mana value 3 or less") has just destroyed your Atarka,
World Render (mana value 7). The bottom line says so; the newest log line says so; the game has moved on and waits for
nobody. This is the thing he wants to flag: "this shouldn't have happened".

## Looking at your work (do this before handing in)

```bash
SHOT_OUT=<a folder under your scratchpad> node docs/design/report-wrong/src/shot.mjs opt-<yourname>.mjs
SHOT_OUT=… node docs/design/report-wrong/src/shot.mjs opt-<yourname>.mjs th2
```

One PNG per run with your five phones. Read it with the Read tool. Only one browser may run on this laptop at a time:
the script waits for its turn, so a run can take a minute or two. Never start a dev server, a browser of your own, the
app's tests or type check. Run from the repository root; never `cd` elsewhere.

Check, in both themes: no text clipped or overlapping, every label says what the thing is, the sheet's rows look like
the app's own rows, tap targets at least 44 points high, the Spanish fits, a "PAGE ERRORS" line means `mount` threw.

## Hand back (your final message, under 200 words)

The id, name, idea, tap counts (in the moment / afterwards from the log), where the list of reports opens from, and one
honest line on its weak spot.
