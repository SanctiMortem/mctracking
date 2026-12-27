# Design brief: "your turn" and the live show, on the virtual table

You are one of several designers working apart, each from a different starting idea. You design options for a phone
card-game table (Magic: The Gathering Commander, four players, React Native app). Your options go on a design board
that the owner picks from. Nothing is built into the app yet.

## The owner's words (he is not an engineer; he has taste and he was unhappy)

- On the "your turn" signal that was shipped and then taken back (a gold pill that grew out of the middle line and a
  gold line drawn round the player's side): "the yellow box is horrible.. not at all subtle and just clumsy and boxy".
- On the live show (the board acting out what happens with arrows, outlines, number pills): "the animations
  themselves are nice but not clear", and he wants "the arrows and stuff a bit closer looking to the app theme".
- What he asked for: "a highlight or something or a banner or flag that it's your turn.. some nice animation not
  expensive but nice", and for the live show: "they should appear before you pass, to know what it's doing or going
  to do", "it should only show the one it's causing you to hold priority", "if you have pass all then show a recap of
  the whole turn".

So: SUBTLE, refined, quiet, clear. Never boxy. No outlined rectangles round areas, no heavy frames, no big pills, no
loud blocks of colour. Think of what refined card games and the best phone apps do: light, a hairline, a small
elegant mark, restraint. If in doubt, do less.

## The app's look (already in the kit; use the CSS variables, never your own colours)

Dark navy, gold accent, thin 1px borders, serif titles (font-family NS = Noto Serif), body WS = Work Sans.
`--bg --bg2 --sf --el` surfaces dark to light; `--tx` text, `--t2` secondary text, `--mu` muted; `--bd --bd2` borders;
`--g` gold; `--v` violet; `--r` red (harm); green for help is `#4a9e6a` (use `color-mix` with a variable if you need a tint).

Meanings that must hold: **gold = whose turn it is. Violet = the game waits for someone.** Your work must look right
in both themes: the default, and `th2` (charcoal with molten gold), which only swaps the variables.

What the app ALREADY shows (it is in the scenes; do not redo it, work with it):
- your turn: the turn label top right turns gold ("Your turn 7 · Main 1") and the big button becomes gold "Next step";
- someone else's turn: that player's box in the top row has a gold border and says "turn";
- the game waits for you: your life box (the heart, top right) gets a violet border, the line at the bottom gets a
  violet top edge and a violet title, and the Pass button turns violet;
- the middle line between the two boards is a 2px gold line with a small gold handle. It is always there.

Must never be covered or changed: the line at the bottom (the "event line"), the buttons under it, the hand, a
question. Touches go through whatever you draw.

Motion must be cheap on a phone: only `transform` and `opacity` may animate (a gradient or shadow may be drawn, then
moved or faded; never animate `box-shadow`, `filter`, `width`, `background`…). Nothing loops while the phone lies on
the table: every animation plays once and ends in a still state. With reduced motion the still end state is shown.

## Your file

Write ONE file: `docs/design/turn-and-show/src/opt-<yourname>.mjs` (any `opt-*.mjs` there shows the shape). Do not edit
any other file. It exports an array of options:

```js
export default [{
  id: 'short-id',            // letters and dashes; unique
  piece: 'turn' | 'show',
  name: 'Two or three plain words',
  idea: 'One or two plain sentences a non-engineer understands: what you see, and why it is quiet.',
  loop: 7000,                // ms before the board replays it (longer than your animation)
  css: `…`,                  // EVERY selector starts with .o-<id>. Keyframe names start with <id>-.
  cases: { <case>: { …extra phone options… } },
  mount(ph, kase, h) { … },  // optional: runs once per phone in the page, to draw with real positions
}];
```

- The phone element has classes `ph o-<id> c-<case>`, and gets `play` when the animation should start (the board
  removes and re-adds `play` to replay). Write animations as `.o-x.c-begin.play .thing{animation:… both}`: always
  `animation-fill-mode: both`, so the end state holds. The "rest" phone is the `begin` case frozen at its end
  (class `rest`, the kit jumps every animation to its end): what remains after the animation IS your quiet state.
- Cases for `piece: 'turn'`: `begin` (your turn begins; the same case is shown again, frozen, as "what stays") and
  `waiting` (the game waits for you in someone else's turn: must be clearly a different, smaller cue, violet).
- Cases for `piece: 'show'`: `aimed`, `could`, `recap` (see the scenes below).
- A case's object is merged over the scene's phone options. Useful keys: `over` (HTML put over the table, positioned
  absolutely inside `.tb`), `chips: { you|ana|beto|caro: html }` (HTML inside that player's box in the top row; `you`
  is the life box), `label` (the turn label's words), `cls` (extra classes on the phone). Leave `line` and `bar` alone.
- `mount(ph, kase, h)`: `h.box(selectorOrElement)` → `{x, y, w, h, cx, cy}` in points of the table `.tb`;
  `h.card('atarka')` → that card's element; `h.layer()` / `h.layer(true)` → a div / an svg over the table to draw in
  (above the cards, under the bottom line); `h.tb`, `h.ph`. Use it for anything that must meet a card or a box:
  never hard-code a card's position.
- The phone is 375 × 812. Top row `.hd` (76 high): boxes `.ch[data-c="ana|beto|caro"]`, your life box `.me`. Table `.tb`
  from y=76 to 747: name of the large board `.nm`, turn label `.tl` (top right), the large board `.lg` (Ana's cards,
  `.cd[data-k="…"]`), the two small boards `.sd .sm[data-s="beto|caro"]`, the middle line `.sp` (its handle `.sp i`),
  your board `.mn`, your hand `.hr`, zoom buttons `.rb`, the bottom line `.ln` (58 high, when the scene has one),
  then the buttons `.br`. Cards: `.cd[data-k="name"]`; your creatures are `shaman hoarder atarka tyrant lathliss`.
- `import { card } from './kit.mjs'` gives `card('vindicate', 44)` → the HTML of a card picture that wide
  (`vindicate`, `damnation`, `bolt`, and every card on the board by its `data-k`).

## The scenes (kit.mjs `SCENES`; do not change them)

- `begin`: your turn 7 has just begun.
- `waiting`: Ana's turn; Beto cast Vindicate at your Atarka; the game waits for you.
- `aimed` (show): the same stop. Your pass setting is "until something targets me". Draw what is ABOUT to happen,
  before it happens: who (Beto), what (Vindicate), to which card (your Atarka, World Render: `atarka`), what it will do
  (destroy it), and why the game stopped for you (it targets your card). It stays up until the player passes or answers.
- `could` (show): Ana casts Damnation ("Destroy all creatures"), nothing is aimed at you; the game stopped because
  your setting is "Hold when I could answer". Draw what is about to happen to every creature on the table and say
  why it stopped (you could answer this).
- `recap` (show): you passed Ana's whole turn ("Pass this turn"). It is now the start of Beto's turn and the board is
  as Ana's turn left it. One quiet picture of that turn, played once, then gone: Damnation destroyed every creature
  (yours: `shaman hoarder atarka tyrant lathliss`; Ana's `shinobi goldspanA celebrant strix`; Beto's
  `b1 b2 b3 cutthroat`; Caro's `c1 c2 artist`; all are still in the page with class `gone`, hidden by the kit:
  you may show them, e.g. `.o-x.c-recap .cd.gone{visibility:visible;…}`), then life changed:
  you 34→29, Ana 31→27, Beto 40→36, Caro 27→39 (the top row already shows the new totals). A touch would skip it.

## Looking at your work (do this; do not hand in something you have not looked at)

```bash
SHOT_OUT=<a folder under your scratchpad> node docs/design/turn-and-show/src/shot.mjs opt-<yourname>.mjs
SHOT_OUT=… node docs/design/turn-and-show/src/shot.mjs opt-<yourname>.mjs th2          # the other theme
SHOT_OUT=… node docs/design/turn-and-show/src/shot.mjs opt-<yourname>.mjs 100,300,600,900,1400,5000   # your own times
```

It writes one PNG per option: the three phones at each time after `play`. Read the PNGs with the Read tool. Only one
browser may run on this laptop at a time: the script waits for its turn, so a run can take a minute. Never start a
dev server, never run a browser yourself, never run the app's tests or type check. Run from the repository root
(the folder that has `docs/`); never `cd` elsewhere; touch no file but your own.

Check on your pictures, in both themes: nothing overlaps or hides a card's picture more than it must, no text is
clipped, nothing covers the bottom line, the buttons, the hand or the turn label; the still end state is right; a
"PAGE ERRORS" line from the script means your `mount` threw.

## What to hand back (your final message)

For each option: its id, name, the one-or-two-sentence idea, and an honest line on its weakness. Under 200 words in all.
