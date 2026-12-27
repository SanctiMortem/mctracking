# Design brief: arrows for combat and damage, on the virtual table

You are one of three designers working apart, each from a different starting idea. You design ONE arrow treatment for a
phone card-game table (Magic: The Gathering Commander, four players, a React Native app). It goes on a small design
board the owner picks from. Nothing is built yet.

## The owner's words (he is not an engineer; he has taste)

He picked the app's current "live show" himself: nothing is drawn across the board, the cards that matter stay in the
light with a small mark on their corner and one serif sentence. Now, for combat and for damage only, he wants the
arrows back: "I would like the arrows back.. for creatures and players.. but make it a nice awesome arrow.. fine and
slim. very pretty and subtle". The first arrows that shipped (straight 2px lines with triangle heads and number pills)
he found "not close enough to the app theme", and an earlier gold box he called "clumsy and boxy".

So: a line from what deals the damage to what takes it, creature to creature, creature to player, spell to creature or
player. Fine, slim, elegant, subtle, in the app's theme. Not a diagram arrow. If in doubt, finer and quieter.

## What to solve (each of these must be visible in your pictures)

- How the line draws itself: a quick stroke that settles, never a blinking overlay. Cheap on a phone: only `transform`,
  `opacity` and, for an svg path, `stroke-dashoffset` may animate. Nothing loops: it plays once and ends still (then the
  whole thing may fade out at the end: the arrows are a moment, not furniture; they are gone about 2.5 s after they land).
- The head: a small refined shape, not a triangle from a diagram.
- Several at once (case `three`): they must stay readable. Stagger them, curve them slightly so they do not cross into
  a tangle, let an earlier one soften as the next draws.
- The damage number: riding the line or landing on the target. Serif (font-family NS), small, no pill, no box.
- Lethal against non-lethal: a creature that dies of the hit must read differently from one that survives it, quietly.
- Where the arrow ends on a player: their box in the top row (`h.end('beto')`), or your own life box (`h.end('you')`).
  These are small; the arrow must land on them precisely without covering the life total.
- How it sits with the rest of the show: for combat and damage the table is NOT dimmed (no veil): the arrow replaces
  the dimming. You may put a very soft glow under the two ends if it helps.
- Both ways at once (case `trade`): two creatures hit each other; two lines must not lie on top of each other.
- Reduced motion: the end state alone must tell the whole story (the kit freezes animations at their end for it), so
  your end state, before the final fade, is the picture. Put the final fade-out on ONE wrapper element whose class
  name ends in `-out` (e.g. `class="th-out"`) and put no other animation on that element: the kit lets that fade run
  normally under reduced motion while everything inside it is shown at its end.

## The app's look (use the CSS variables, never your own colours)

Dark navy, gold accent, thin 1px borders, serif titles (NS = Noto Serif), body WS = Work Sans.
`--bg --bg2 --sf --el` surfaces dark to light; `--tx` text, `--t2`, `--mu` muted; `--bd --bd2` borders; `--g` gold
(whose turn it is); `--v` violet (the game waits for someone); `--r` red (harm). Must look right in the second theme
(`th2`, which only swaps the variables). Harm is red, but a table full of red lines is loud: think about how much red.

Never cover or change: the line at the bottom, the buttons, the hand. Touches go through what you draw.

## Your file

Write ONE file: `docs/design/arrows/src/opt-<yourname>.mjs`. Touch no other file. It exports an array with ONE option:

```js
export default [{
  id: 'a-yourid',           // letters and dashes
  piece: 'arrow',
  name: 'Two or three plain words',
  idea: 'Two plain sentences a non-engineer understands: what the arrow looks like and how it moves.',
  loop: 7000,               // ms before the board replays it
  css: `…`,                 // EVERY selector starts with .o-<id>. Keyframe names start with <id>-.
  cases: { one: {}, three: {}, trade: {}, spell: {} },   // usually empty objects: you draw in mount()
  mount(ph, kase, h) { … }, // runs once per phone in the page: draw every hit of h.hits
}];
```

- The phone element has classes `ph o-<id> c-<case>` and gets class `play` when the animation should start (the board
  removes and re-adds it to replay). Write every animation as `.o-x.play .thing{animation:… both}` so that without
  `play` nothing shows and the end state holds. Give each hit its delay with an inline `style="animation-delay:…"`
  or a CSS variable.
- `mount(ph, kase, h)`: `h.hits` is the list of hits of this scene: `{ from, to, n, lethal?, by?, card? }`.
  `from`/`to` are a card key, or a player (`'you'`, `'ana'`, `'beto'`, `'caro'`), or `from: 'spell'` (a spell cast by
  `by`; draw its small card yourself: `card(hit.card, 30)` from `./kit.mjs`, hung just under the caster's box, and
  start the lines from it). `h.end(key)` → `{x, y, w, h, cx, cy}` of that card or player box, in points of the table;
  a player's box is in the top row, so its y is negative: that is fine, your layer shows it.
  `h.layer(true)` → an svg (overflow visible) with the table's place and size, over the whole phone; `h.layer()` → a
  div the same way. `h.box(selector)` → any element's box. Draw paths with real positions; never hard-code a position.
  Start and end a line at the EDGE of a card or box (a few points off it), not at its centre: do not draw across the
  card's picture.
- For a path that draws itself: `pathLength="1"` on the path, `stroke-dasharray:1; stroke-dashoffset:1` and animate
  `stroke-dashoffset` to 0.
- The phone is 375 × 812. Top row: boxes `.ch[data-c="ana|beto|caro"]`, your life box `.me`. The large board is Ana's
  (`shinobi goldspanA celebrant strix` are her creatures), the two small boards are Beto's (`b1 b2 b3 cutthroat`) and
  Caro's (`c1 c2 artist`), yours is below the middle line (`shaman hoarder atarka tyrant lathliss`).

## The four cases (kit.mjs `SCENES`; do not change them)

- `one`: Ana's Goldspan Dragon hits you for 4 (creature → your life box).
- `three`: your turn: Atarka → Beto for 6, Balefire Dragon (`tyrant`) → Caro for 6, Hoarding Dragon (`hoarder`) was
  blocked by Beto's `b2`: 4 to it (lethal), 2 back (the Hoarder lives).
- `trade`: your Lathliss and Ana's Celebrant hit each other: 6 to the Celebrant (lethal), 3 to Lathliss (lives).
- `spell`: Beto's spell deals 3 to your Fanatic of Xenagos (`shaman`, lethal) and 3 to you.

## Looking at your work (do this; do not hand in something you have not looked at)

```bash
SHOT_OUT=<a folder under your scratchpad> node docs/design/arrows/src/shot.mjs opt-<yourname>.mjs
SHOT_OUT=… node docs/design/arrows/src/shot.mjs opt-<yourname>.mjs th2
SHOT_OUT=… node docs/design/arrows/src/shot.mjs opt-<yourname>.mjs 150,400,800     # your own times in ms
```

One PNG per run: the four phones at each time after `play` (default 200, 500, 900, 1500, 2600, 5000 ms). Read it with
the Read tool. Only one browser may run on this laptop at a time: the script waits for its turn, so a run can take a
minute or two. Never start a dev server, a browser of your own, the app's tests or type check. Run from the repository
root; never `cd` elsewhere. At most 6 picture runs in total.

Check, in both themes: every line starts and ends where it should, nothing crosses a card's picture more than it must,
numbers are readable and not on top of each other or of a life total, `three` is not a tangle, lethal reads
differently, the last frame (5000 ms) is clean (nothing left behind), a "PAGE ERRORS" line means `mount` threw.

## Hand back (final message, under 150 words)

The id, name, idea, and one honest line on its weak spot.
