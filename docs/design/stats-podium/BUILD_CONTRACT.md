# Stats podium: build contract

Gabo picked **"the pick, with the finish"** on the board (2026-12-29): dark steps capped in metal, cast-metal frames
round the pictures, three tight lights. Nothing else changes on the Stats page.

- The drawing: `docs/design/stats-podium/board-2.html` on `claude/stats-menus-design-7da71f` (commit `82e04b71`),
  third phone in each theme. Also at https://claude.ai/artifact/5eEzNWtS5h9AE9mUZY5bKx. Open the file; the CSS classes
  `.n-pod`, `.n-col`, `.n-art`, `.n-blk` and `.fin` are the source of every number below.
- The code to change: `Podium`, `PodiumColumn`, `Crown` and their styles in `components/stats/LeaderboardParts.tsx`.
  Nothing outside the podium. `testID`s (`stats-podium`, `podium-1..3`), the accessibility label and `onPress` stay.
- I (the design session) sign the frames. Ask me design questions directly.

All sizes are points. "First", "second", "third" are places, drawn in the order second, first, third, as today.

## 1. The parts

### The row
- A row, children aligned to the bottom, no gap between columns.
- **Gone from today:** the surface background, the 1 pt border, the rounded corners and the side padding. The podium
  sits straight on the page.
- Keep `overflow: hidden` and `paddingTop: 12` on the row (the steps rise from under its bottom edge, section 3; the
  bloom needs about 10 pt of room round the first frame and has it).
- Columns: `flex: 1`, `1.3`, `1` (second, first, third). Each a column, centred, content at the bottom.

### Crown (first only)
- 34 × 20, the same path and `viewBox 0 0 30 18` as today.
- Filled top to bottom: light at 0, metal at 0.45, dark at 1 (gold's values, below).
- Second and third: an empty spacer 20 high.

### Frame round the picture
| | first | second | third |
|---|---|---|---|
| Outer width | 108 | 76 | 68 |
| Outer height (`round(width × 0.84)`) | 91 | 64 | 57 |

- Outer radius 9; the metal is 2.5 wide all round; the picture inside has radius 7. `marginTop: 3`.
- The metal is a gradient running from the top, leaning 20° to the right (CSS `160deg`; as a picture: x1 0.33, y1 0,
  x2 0.67, y2 1): light 0, metal 0.38, dark 0.78, shade 1.
- **The bloom (first only):** a shadow of the frame's own shape, no offset, blur 7, no spread, the metal's colour at
  0.32. This is the CSS meaning of blur (`boxShadow: '0 0 7 rgba(…, 0.32)'`). `shadowRadius: 7` is about twice as wide
  and is wrong.
- Picture missing: the frame as usual; inside it `background.elevated` and the player's initial, as today
  (`PlayerAvatar`, size `round(width × 0.56)`).

### Coin with the place's number
- A circle of 24, its centre on the frame's top right corner (`top: -9, right: -9`), ringed by 1.5 pt of the page's
  background colour.
- Gradient as the frame's direction: light 0, metal 0.45, dark 1.
- The number: the medium sans, 12, `accent.onPrimary`.

### Name and line under it
- Name: the serif as today, 13 / 16 (first: 15 / 18), `text.primary`, centred, at most 2 lines, `marginTop: 8`,
  3 of side padding. No `minHeight` (changed on signing the frames, 2026-12-29): a one-line name keeps its line under
  it close, and the frame simply sits a line lower.
- Line under it: 11 / 14, `text.muted`, one line cut with "…", 3 of side padding, `marginBottom: 8`. With no line
  under it, the name gets the `marginBottom: 8`.

### Step
| | first | second | third |
|---|---|---|---|
| Height | 116 | 84 | 60 |

Layers, from the back:
1. **The step:** top to bottom `background.elevated` 0, `background.surface` 0.7, `background.primary` 1. Square
   corners. A 1 pt line down its left, white at 0.06; down its right, black at 0.35.
2. **Light from the cap:** starts right under the cap (5 from the top), full width. First: the metal's colour at 0.15
   fading to nothing over 40. Second and third: 0.07 fading to nothing over 30.
3. **The cap:** 5 high along the top, 1 pt wider than the step on each side (it covers the side lines). Left to
   right: dark 0, light 0.28, metal 0.55, dark 1. Along its top, inside, a 1 pt line of white at 0.55 (the lit edge).
   Right under it a 1 pt line of `accent.onPrimary`.
4. **The figures,** centred in the step: the percentage in the serif, bold, 26 / 30 (first: 38 / 42), in the metal's
   colour ("—" when there is none); under it the record, 11 / 14, `text.muted`, one line, 3 of side padding.

## 2. The colours

| | light | metal | shade | dark |
|---|---|---|---|---|
| Gold | `effects.shine.light` | `accent.primary` | `accent.primaryAlt` | `effects.shine.dark` |
| Justice of the Light | #fff6b0 | #e9c400 | #c4a600 | #9a8200 |
| Dragonfire Hoard | #ffe6a8 | #ffb224 | #f07f1c | #c2600f |
| Silver (both themes) | #ffffff | #c3ccdb (`SILVER`) | #9aa5b6 | #6c7686 |
| Bronze (both themes) | #f6d3ae | #c98a52 (`BRONZE`) | #a66a38 | #7a4720 |

- Gold comes from the theme, never as a hex in the component. Silver and bronze are constants beside the two that
  exist.
- Steps, names and records use the theme's `background.*` and `text.*` only.
- One knowing departure from the drawing: its darkest shade per metal (the coin's number, the line under the cap) is
  `accent.onPrimary` here for all three, so no new colours are invented. It cannot be seen at this size.
- The finish is always on, in both themes. It does **not** follow the Labs "Gold shine" setting: he picked a drawing,
  not a setting. (My decision; the lead can overrule.)

## 3. Motion

- **As today, nothing added:** each step rises once as the page opens: `translateY` from its own height to 0, 650 ms,
  ease-out cubic, native driver; second starts at once, third after 60 ms, first after 120 ms. With reduced motion:
  none. The cap and its light are inside the step and move with it.
- The bloom, frames, coins and crown do not move or fade. Nothing loops. No new request.

## 4. Sizes and missing things

- **320 wide** (content 288): columns come to about 87, 114, 87. Nothing scales: the 108 frame fits the 114 column,
  the 76 frame with its coin fits 87. The record gets `adjustsFontSizeToFit` with `minimumFontScale: 0.8` (changed on signing the frames; a record of three-digit numbers in Spanish may still end in "…", accepted) (Spanish
  is longer). Prove it on a 320 frame in Spanish.
- **iPad:** the podium is at most 480 wide, centred in the page's column. Sizes do not grow.
- **Two ranked:** first in the middle, second on the left, the right column empty (no step, no frame). **One
  ranked:** the middle column alone. As today: an empty column keeps its `flex`.
- **Long names:** two lines, then "…".
- **No picture:** see the frame.
- **No percentage:** "—" in the metal's colour; the record still shows.

## 5. Cost, and how it is built

*Changed 2026-12-29, after the builder reported the lead's decision: nobody looks at a phone before the update goes
out, so the metal is drawn the proven way.*

The page's line is 169 components drawn when the list is switched; it stands at 165. The counter
(`__tests__/helpers/renders.ts`) counts every component that runs, each part of a picture included.

**What is built: `react-native-svg`, as `components/ui/GoldFinish.tsx` does.**
- One picture per frame, with its coin and the coin's ring.
- One picture per step: the dark gradient, the side lines, the cap, the lit edge, the dark line and the light.
- The crown, graded.
- The light under the cap may be mixed into the step's own gradient (the builder's arithmetic: less than one colour
  level of difference). I check it on the frames, point 8.
- **The metal is memoised by place and theme, so switching the list redraws none of it.** The pictures' parts are a
  one-time cost when the page opens. **The 169 line is not raised.**
- **Measured by the builder** (its numbers, not rerun by me): switching the list 152 (develop 165), no metal among
  them. Opening the page 565 (develop 402): +163, once. 56 of those are the test's stand-ins for the phone's own
  picture parts; the builder reads the real addition as about 107, of which 48 are gradient stops.

**The bloom is the one thing still drawn as a `boxShadow`** (first frame only). Where a phone does not draw it, that
frame is the "no glow" drawing. Accepted.

**Gradients as the views' own backgrounds** (`experimental_backgroundImage`, fewer parts) are not used now. They may
be tried at the next native build, when somebody can look at a phone; that version is kept in commit `d319b7d7`.

**What may not be simplified:** the cap as a plain `borderTop` (it loses the bright band, which is the metal); a flat
crown or flat coins; the bloom as `shadowRadius`.

**Android:** `boxShadow` draws from Android 9; below that there is no bloom. Coloured shadows may come out tighter.
Both are accepted.

## 6. What I compare when I sign

Side by side with `board-2.html`, at 375 wide, both themes, English and Spanish:
1. No box round the podium; it sits on the page colour.
2. Column widths 1 : 1.3 : 1; steps 116 / 84 / 60; frames 108×91, 76×64, 68×57.
3. Each frame is metal with a light top-left and a dark lower right, not a flat line. Radius 9 outside, 7 inside.
4. The coin sits on the corner with its ring; numbers 1, 2, 3 readable.
5. The crown is graded, light at the top.
6. Steps are dark and graded to the page colour at the foot; the side lines are there.
7. Each cap is 5 high with the bright band left of centre, the lit edge on top, the dark line under.
8. The light under the gold cap is visible and gone by 40; under silver and bronze barely there. Nothing spreads
   outside the step.
9. The bloom hugs the first frame: about 10 pt, no disc, nothing on second and third.
10. Percentages in the metal's colour, 38 for first; records muted; names in two lines at most.
11. 320 wide in Spanish: nothing cut, nothing overlapping. iPad: 480 wide, centred.
12. Two ranked, one ranked, a long name, no picture, no percentage: as section 4.
13. The measured count on switching the list: the line stays at 169. And the count on opening the page, said plainly.

**A browser frame cannot prove** (the harness draws through the web, where these always work):
- that the first frame's bloom (`boxShadow`) draws on iPhone and Android. If it does not, that frame is the "no glow"
  drawing. The gradients no longer depend on anything unproven: they are pictures, as the app's gold buttons are;
- how the bloom looks on Android, and on Android 8 and older;
- the bright bands' width (phones blend a little differently) and whether the 0.07 light shows on a dim screen;
- the rise as the page opens, and that nothing drops frames while the steps move with their shadows;
- real commander art inside the frames, and the serif's real metrics.
