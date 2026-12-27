# Design brief: choosing the art of a card, and of a token

You are one of two designers working apart, each from a different starting idea. You design for a phone app that tracks
and plays Magic: The Gathering Commander games (React Native). Your option goes on a design board the owner picks from.
Nothing is built yet.

## The owner's words

"let me choose the art of the card, even when they are tokens". He is not an engineer and has refined taste: he
rejected a feature as "clumsy and boxy" and picks the quietest options: light instead of frames, small marks, serif
sentences, nothing loud. If in doubt, do less.

## What is decided (design the experience round it)

- A card has many printings (the same card with other art or frames, from other sets). Today the app shows one,
  chosen by nobody. He wants to choose which one his deck shows: in the deck's list and at the virtual table, where the
  other players see the art he chose too.
- The list of printings is fetched only when the picker is opened (a moment of loading is real: show it quietly).
  Each printing has: its picture, a set code (C21), the set's name, a year, and sometimes a kind: Borderless, Showcase,
  Retro frame. All kinds are shown together, not in tabs. The one in use is marked. There can be 3 or 60.
- A choice is for one card in one deck (all its copies in that deck: all 9 Mountains change together). The picker
  may offer "use in all my decks" as a second, quieter step. It can always be put back: "Default art".
- Tokens: when a token is made at the table (say a 5/5 Dragon) the app finds a picture by itself. He can change it from
  the token's big view ("Change art…" exists today, plain). New: the app remembers his choice for that deck, so the
  next Dragon token, and the next game, come with it. A token may also be "Plain" (no picture: name and size).
- Where a card's art can be changed: (a) in the deck's page, on a card of the list; (b) at the table, from a card's big
  view (a long press on a card opens it), only for his own cards. Both lead to the SAME picker.
- Both languages: English and Spanish ("tú" form; card and set names stay in English).

## Your file

Write ONE file: `docs/design/card-art/src/opt-<yourname>.mjs`. Touch no other file. It exports an array with ONE option:

```js
import { action, card, DECK, deckRow, PRINTS, screen, sheet, TOKENS } from './kit.mjs';
export default [{
  id: 'short-id', name: 'Two or three plain words',
  idea: 'Two plain sentences a non-engineer understands.',
  taps: 'e.g. "3 taps from the deck page, 3 at the table"',
  css: `…`,                 // EVERY selector starts with .o-<id>
  cases: { where, pick, scope, token, es },   // each an object or a function (lang) => object
  mount(ph, kase, h) { … }, // optional
}];
```

Five phones, left to right, each 375 × 812:
1. `where`: how he reaches it from the deck's page, for the card Sol Ring (the pressed row, or the card's big view with
   its quiet "Art" row). Use `modal: screen('Dragons of Tarkir', '100 cards', rowsHtml)` for the deck's page
   (`deckRow(n, name, cost, 'on')`, list in `DECK`).
2. `pick`: the picker open on Sol Ring with the printings in `PRINTS` (draw each with `card(p.pic, width)`; the kit has
   no real alternate art, so they are stand-in pictures: that is fine). Set and year legible, the one in use marked,
   the kind (Borderless…) as a small quiet word, not a badge. Show how it looks when there are more than fit.
3. `scope`: right after he taps another printing: it is in use; what he sees (the card with its new art, a quiet
   sentence), the second step "Use in all my decks", and "Default art" to go back.
4. `token`: at the table (leave `modal` out, or use `sheet(title, sub, body)` over the table): a 5/5 Dragon token of
   his has just been made; how the choice of its art is offered the first time without stopping the game (he may
   ignore it), with `TOKENS` and "Plain".
5. `es`: the `pick` phone in Spanish (your case function gets `lang`).

Helpers: `sheet(title, subtitle, bodyHtml)` the app's bottom sheet with its veil; `action(label, hint, cls)` a menu row
(`cls: 'pri'` = the gold main button); `screen(title, sub, body)` a whole page; `card(key, width)` a card picture.
A case's object: `modal` (HTML over the whole phone), `over` (HTML over the table only), `line` (the table's bottom
line `{title, detail, card}`), `cls`. `mount(ph, kase, h)`: `h.box(sel)`, `h.card(key)`, `h.layer()` / `h.layer(true)`.
Colours: only the CSS variables: `--bg --bg2 --sf --el` surfaces dark to light; `--tx` text, `--t2`, `--mu` muted;
`--bd --bd2` borders; `--g` gold (the accent and the main button); `--v` violet; `--r` red. Fonts: `NS` (Noto Serif:
titles, sentences), `WS` (Work Sans: everything else). It must look right in the second theme (`th2`) too. No
animation needed: still pictures of a flow. Tap targets at least 44 points.

## Looking at your work (do this before handing in; at most 5 picture runs)

```bash
SHOT_OUT=<a folder under your scratchpad> node docs/design/card-art/src/shot.mjs opt-<yourname>.mjs
SHOT_OUT=… node docs/design/card-art/src/shot.mjs opt-<yourname>.mjs th2
```

One PNG per run with your five phones; read it with the Read tool. This laptop is heavily loaded: before EVERY picture
run, run `uptime` and if the first load average is above 40, `sleep 60` and check again (repeat as needed). Only one
browser may run at a time: the script waits for its turn. Never start a dev server, a browser of your own, the app's
tests or type check. Run from the repository root; never `cd` elsewhere; do not run git.

Check in both themes: no clipped or overlapping text, set and year readable, the marked printing obvious, Spanish fits.

## Hand back (final message, under 150 words)

The id, name, idea, tap counts, and one honest line on its weak spot.
