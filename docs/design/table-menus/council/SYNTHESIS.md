# Council on the table's menus: the synthesis (2026-12-28)

Five readers, one lens each (files 1 to 5 beside this one), read the two stock lists taken from the code the same day
(`../stock-now-A-bars.md`, `../stock-now-B-cards.md`). This is what the design session made of them. The board is
`../board.html` (built by `../src/build.mjs`). Nothing was run on a phone by anyone; nothing is built.

## Where the readers agree (two or more)

| Change | Readers |
|---|---|
| The "•••" menu in groups, about 15 rows to 9 or 10, repair tools behind one row | new player, rules-careful; accessibility: keep the list view at the top level |
| One repair sheet per card ("Fix this card…"); "Put a trigger on the stack" only there and never gold | new player, rules-careful, accessibility |
| The pass sheet reordered and grouped, nothing merged; shorter | new player, regular, rules-careful (they differ on the order) |
| The pass setting stays reachable during a combat on narrow phones | regular, rules-careful |
| The bin on a lifted card: words, and out of the way with the engine on | new player, accessibility |
| "Draw 1" not gold with the engine on; the library sheet reordered | new player, rules-careful |
| "Whole table" says what it will do ("Back to the fight") | new player, regular, accessibility |
| "I'll do it by hand" says that it pauses the rules | new player, rules-careful |

## Where they disagree, and what I took

- **"End your turn?"**: the regular wants it asked less (2 taps to 1 on most turns); the new player wants it left alone. Left alone; shown on the board as a doubt.
- **Order of the pass sheet**: default first (new player), one-time holds first (rules-careful), one-time holds nearest the thumb (regular). Taken: one-time holds first, in a sheet short enough not to scroll, so the thumb reaches all of it.
- **Attacking with one possible target** (regular: one tap sends; accessibility: a tap on a player's box sends): not taken here. The lane's gestures were approved by the owner on the combat board and belong to the combat sessions; passed on as notes.
- **Undo's place** (regular, iPad: nearer the thumb): left alone; the owner chose its place.

## The ten changes on the board

1. Game menu: 15 rows to 10 (host), two small sheets behind it.
2. A card: one "Fix this card…" sheet; the panel loses a button; "More" only when it holds something.
3. The pass sheet: three groups, hints only where chosen, every option kept.
4. The pass setting stays during a combat on narrow phones.
5. Casting pays at once when there is nothing to choose (3 taps to 2).
6. A lifted hand card: "More" in words; the bin only with the engine off.
7. The library sheet: looking first, by-hand rows under a heading, nothing gold but casting.
8. "Stack ›" on the event line from one item.
9. A player's sheet: "Fix this player…" first, "Look at their board" out, "Reveal my hand" up to your own sheet.
10. Tablets: the rail's buttons at the bottom; a lifted card hides nothing; one "Attack with n".

## Not design: for the lead (read from code, not tried)

- List view: the lane counts as open but is not drawn; a sighted list user cannot attack a player or divide damage.
- A creature you took control of: no Move and no Tap in any sheet reachable from its panel.
- "Coming up" is not reachable in the list view.
- Hand cards have no spoken name.
- VoiceOver's plain activate on the padlock resets the line; a tap turns the lock.
- Landscape: "Attack with n" is drawn twice (pile bar and right column).
- Dead code still there: `RulesBar`, `BarButton`, the OpponentStrip ⚔ sheet, eight lane words, three unread words.
