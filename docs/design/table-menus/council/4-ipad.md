# Lens 4: an iPad player (mostly landscape, sometimes upright)

Read from code only, nothing seen on a tablet. "GT" = GoldfishTable.tsx.

A tablet (shorter side 600 pt or more, GT:429) keeps the two boards one above the other in both orientations (GT:440). So it **does** get the combat lane, padlock and pass setting. The sideways-phone losses don't apply.

## 1. Through my lens, a game looks like this
- Every turn: play from the hand (bottom left), tap lands and permanents, then Next step / End turn / Pass (bottom right).
- Both thumbs rest on the lower corners; the tablet lies flat or is held by its sides.
- In a hurry: Answer, Pass, Pass this turn, Undo, Mana, their graveyard, reading a card.
- Upright: everything along the bottom edge is easy; the top edge is a stretch.
- Never: the list view, Zoom buttons (browser only).

## 2. Where today's menus fail this person
1. **Library / Graveyard / Exile, •••, Mana** (A §1, landscape rail): all stacked from the **top** of the left rail (`leftRail` has no bottom alignment). Mana, used most turns, is in the far top corner while the bottom of that rail is empty.
2. **Undo** and **your life** (A §1, B §7): landscape, directly under the opponents at the top of the right column, far from the turn buttons below. Upright, top right corner of the screen. 1 tap, but a whole arm.
3. **End turn, pass setting, •••, Mana vanish when a hand card is lifted, upright** (A §1). That rule tests orientation, not width (`small={!lifted || wide}`, GT:1143), so an 810 pt bar drops them as a 375 pt phone would. 1 tap becomes 2.
4. **Zones** (A §1, upright): 2 taps to any pile, on a bar with plenty of spare width.
5. **Their Graveyard / Exile rail** (B §7): 2 taps (name at the top, then rail). There is room to leave it out.
6. **Every sheet** (More, zones, Mana, pay, question, stack, pass): 640 pt wide, bottom **centre** (Sheet.tsx:102, RulesPanel.tsx:2194), board dimmed. The button that opened it is in a side column, and the middle of the board is what gets covered.
7. **Big card view** (B §2): spans the whole table width, up to 72% of its height (GT:1305; FocusPanel styles). Reading one card hides most of the fight.
8. **Attack with {n}** (A §5): in landscape the pile bar sits in the strip with its own "Attack with", while the right column still shows it (GT:1143, 1362; CombatPickBar.tsx:198). Two identical buttons.

## 3. My proposals
1. **MOVE (landscape): rail contents to the bottom of the left rail.** Order upwards from the thumb: Mana, •••, Library, Graveyard, Exile. Taps unchanged, reach fixed. Others lose nothing on a touch screen (phones don't rotate). Almost free.
2. **NEW DEFAULT (tablet upright): a lifted card hides nothing.** Cast, discard and ⋮ join the bar beside •••, Mana, End turn and the pass setting. End turn with a card up: 2 taps to 1. Test width in Spanish.
3. **MOVE (tablet): Undo and your life next to the turn buttons.** Landscape: pinned just above them in the right column; opponents stay on top. Upright: in the bottom bar. Gabo chose top right for portrait, so this needs a yes, for tablets only. Loses: habit.
4. **CUT the second "Attack / Block with {n}" (landscape):** the pile bar keeps − count + All; the right column keeps the one send button. Nothing lost.
5. **MOVE (tablet): sheets dock to a side, not the centre,** in landscape, at about 420 pt. Rail sheets (More, zones, library, Mana) open at the left; question, pay, stack, pass and End turn sheets at the right. The board's middle stays visible, so "Table ⌄" is needed less. Upright: unchanged. Loses: nothing on phones.
6. **FASTER PATH (tablet upright): the three piles sit in the bar** in place of the Zones button (a horizontal `Piles` already exists, GT:2197, and only the vertical one is drawn). Any pile: 2 taps to 1. Loses a little bar height.
7. **NEW DEFAULT (tablet): their zone rail is always shown,** on the left of their board, above my rail. Their graveyard: 2 taps to 1. It must not count as "watching", or the gold line would stay at 58% theirs. Costs 62 pt of their width and one more thing redrawn per game event (rule 7): make it memoised.
8. **MOVE (tablet): cap the big card view** (about 640 pt) and dock it right, by the thumb. Same buttons, same taps; half the board stays in sight.

## 4. Leave alone
- **The Mana button and Mana sheet:** tapping lands covers most cases; a permanent mana panel would clutter.
- **The pass setting on the bar**, with all its options.
- **Lane "Whole table" and + All:** large targets mid-screen, fine on a flat tablet.
- **Lifted card's Cast in the right column:** lift with the left, cast with the right is a good two-handed split.
- **Stack behind "Stack {n} ›":** an always-open stack column would cost speed and board.

## 5. Words
- Nothing is wrong only on tablets. The one trap is the duplicate "Attack with {n}" (proposal 4).
- ••• opens a sheet titled "More", the same word as a card's ⋮; "Game menu" for the sheet would be clearer.

## 6. Not sure
- **Does the store build rotate on iPad?** `app.config.ts` says `portrait`, and docs/BUILD_1_1_0.md says old iPad orientation keys never applied. A local prebuild Info.plist lists landscape for iPad, and the 12-12 notes mention iPad landscape, so I assumed it does. Check before building landscape work.
- Real heights: whether More (15 rows) and the pass sheet scroll on an iPad.
- Whether the padlock handle, mid-screen, is reachable when the tablet is held.
- Split View / Stage Manager: under 600 pt the app switches to the phone layout; not traced further.
