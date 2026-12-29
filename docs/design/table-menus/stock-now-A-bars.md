# The virtual table now, part A: bars, More menu, pass, mana, combat lane, line, camera, event line, switches

Read from the code on 2026-12-28 (branch `claude/stats-menus-design-7da71f`). Reading only: no test, build or phone was used, so nothing here is confirmed on a screen.

**Files.** In `components/table/` unless said: **GT** GoldfishTable.tsx, **RP** RulesPanel.tsx, **CS** CombatStage.tsx, **CPB** CombatPickBar.tsx, **CP** CombatPanel.tsx, **DAB** DamageAskBar.tsx, **SP** SplitPanes.tsx, **EL** EventLine.tsx, **PR** PlayersRow.tsx, **TC** TableCamera.tsx.

**How to read it**
- "Old" ids (A1, B16, E15…) are rows of `STOCK-2026-12-27.md`.
- "Engine" means the Labs "Rules engine" is on and running. "Stuck" means the engine paused itself.
- Taps start from the idle table with nothing open. A control that only exists in a certain moment is counted from that moment.
- "Below the fold" means past about the 8th row of a sheet. It was counted from the row order, not measured on a phone.
- How often: **(guess)** is my judgement as a reader. **(docs)** or **(code)** means a document or comment supports it. No usage data exists in the repo that I found.
- The old list was compared with commit `be458f6e` (12-27 16:25), the last merge before the "When nothing in my hand fits" setting, which the old list does not have.

**Width rules that change the bars** (GT:196–200, 1138–1143, 1396): under 560 pt the bar is compact; under 430 "narrow"; under 350 "tiny". Landscape ("wide") uses a left rail and a right column.

---

## 1. Bottom bar and what replaces it

| Label | file:line | Where | Taps | When it shows | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| Zones (face: card back + library count; "Zones" and the other counts at 430 pt or wider) | GT:2292 | Portrait bar, left | 1 | Portrait; gone while the pile bar is up (GT:1390) | Pops Exile, Graveyard, Library above it; they also pop out while a card is dragged | MOST TURNS (guess) | Landscape piles | SAME (B1) |
| Exile / Graveyard / Library, popped out | GT:2285–2287 | Above the Zones button | 2 | After Zones | Opens that zone's sheet | SOME GAMES (guess) | Landscape piles | SAME (B1) |
| Library / Graveyard / Exile piles | GT:2214, 2221, 2224 | Landscape left rail | 1 | Landscape | Opens that zone's sheet | SOME GAMES (guess) | Zones button | SAME (B2) |
| ••• (read aloud "More") | GT:2316 portrait, 2228 landscape | Bar / left rail | 1 | Always in landscape. In portrait: gone while a hand card is lifted and while the pile bar is up | Opens the More menu | SOME GAMES (guess) | none | SAME (B3) |
| Mana (shows the pips once mana floats) | RP:396; placed GT:1396, 1145 | Bar / left rail | 1 | Engine. Portrait: not under 350 pt unless mana floats; gone while a hand card is lifted | Opens the Mana sheet | MOST TURNS (guess) | ••• → Mana (tiny screens); tap on a basic or piled land taps it directly | SAME (B4) |
| Draw | GT:2246 | Turn area, small | 1 | Engine off or stuck; not with a lifted card in portrait | Draws one card | EVERY TURN with the engine off (code); RECOVERY-ONLY with it on | Library → Draw 1 | SAME (B8) |
| Next turn | GT:2247 | Turn area, big | 1 | Engine off or stuck; grey on another player's turn at a table game | Goes to the next turn (untap, draw) | EVERY TURN with the engine off (code); RECOVERY-ONLY with it on | none | SAME (B9) |
| Cast / Play land / other main action (Play with the engine off) | GT:2331 | In place of ••• and Mana (portrait); right column (landscape) | 2 (lift, then this) | A hand card is lifted and has a main action | Casts or plays it; grey, a tap says why not in a banner | EVERY TURN (guess) | Drag to the table; first row of the card menu | SAME (B5) |
| "on the stack" (words, not a button) | GT:2336 | Same place | – | The lifted card is being cast | Says so | SOME GAMES (guess) | Event line | SAME |
| ⋮ (read aloud "More for this card") | GT:2337 | Same place | 2 | A hand card is lifted | Opens the card menu | SOME GAMES (guess) | Long press in the hand | SAME (B6) |
| Bin icon (read aloud "Discard") | GT:2341 | Same place | 2 | Lifted card is yours to move and not being cast | Moves it to the graveyard, no question | RECOVERY-ONLY with the engine (guess) | Card menu "Graveyard"; drag to the pile | SAME (B7) |
| Undo (with a word under it naming the act) | PR:141 | Top right of the players row (portrait); by your life (landscape) | 1 | Always there; grey with nothing to undo | Takes back the last act; also switches "Pass this turn" off (GT:1081) | SOME GAMES (guess) | Second tap on a land just tapped (GT:981) | SAME (B24) |
| Mulligan | GT:2476 | Mulligan bar, over the bottom bar | 1 | Opening hand, not kept | New hand | RARE: before the game (code) | none | SAME (E13) |
| Keep | GT:2479 | Mulligan bar | 1 | Opening hand, not kept | Keeps the hand | RARE: once a game (code) | none | SAME (E13) |
| Confirm | GT:2466 | Mulligan bar | 1 (after picking cards) | Kept, cards still to put on the bottom | Puts the picked cards on the bottom | RARE (code) | none | SAME (E13) |
| Hand · {n} (read aloud "Zoom into your hand") | GT:2557 | Over the table's foot | 1 | Hand closed | Opens the hand | EVERY TURN (guess) | Tap a card in the closed hand | SAME (not a row in the old list) |
| Hand · {n} ⌄ (read aloud "Close your hand") | GT:2545 | Line above the bar | 1 | Hand open | Closes it | EVERY TURN (guess) | none in this part | SAME (not a row in the old list) |

**What leaves the bar, by moment (portrait)**
- **Hand card lifted:** •••, Mana, the small button (End turn / Pass this turn / All) and the pass setting all go (GT:1392, 1143; RP:209, 235). Zones and the big button stay, the big one no longer gold.
- **Choosing attackers or blocks:** the turn area becomes "Don't attack / Attack with {n}" (GT:1143).
- **A pile's count is open:** the whole bar becomes the pile bar (GT:1390).
- **Dividing damage:** the turn area becomes "Start over / Deal damage".

## 2. The "•••" More menu, in its order

Sheet at GT:1535, titled "More". Every row costs 2 taps to press; the taps below are to the finished result.

| # | Label | file:line | Taps | Condition | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | Untap all | GT:1536 | 2 | Always; grey in the mulligan | Untaps all of yours | EVERY TURN possible with the engine off (guess); RECOVERY-ONLY with it on | none | SAME (A1) |
| 2 | Mana | GT:1537 | 2, then the sheet | Engine and under 350 pt in portrait; grey in the mulligan | Opens the Mana sheet | MOST TURNS on that screen (guess) | Bar's Mana button, which also shows there once mana floats | SAME (A2) |
| 3 | Create a token… | GT:1538 | 2, then the sheet | Always; grey in the mulligan | Opens the token sheet | SOME GAMES engine off, RECOVERY-ONLY on (guess) | none | SAME (A3) |
| 4 | Modify creatures… | GT:1539 | 2, then the sheet | Engine; grey in the mulligan | Opens the many-creatures sheet | RECOVERY-ONLY (guess) | Card menu Counters and By hand…, one card at a time | SAME (A4) |
| 5 | Stack and history | GT:1540 | 2 | Engine | Opens the stack sheet | SOME GAMES (guess) | "Stack {n} ›" on the event line, only with 2 or more items | SAME (A5) |
| 6 | Show the board as a list / Show the table with cards | GT:1541 | 2 | Always | Switches the view, remembered on this phone | RARE; a daily tool for a screen reader (code) | "Cards" button in the list; the screen-reader pill | SAME (A6) |
| 7 | Board show: off / what stops you, and a recap / everything, one by one | GT:1542 | 2 (+1 per step) | Engine and 2+ players | Goes to the next of three modes; **the sheet stays open** | RARE: set once (guess) | none | SAME (A7) |
| 8 | Recap when I come back / No recap when I come back | GT:1543 | 2 | Table game | Turns that recap on or off and closes | RARE: set once (guess) | none | SAME (A8) |
| 9 | Roll a die or flip a coin… | GT:1544 | 2, then the sheet | Always | Opens the dice sheet | RARE with the engine (guess) | Rolls the engine asks for have their own button | SAME (A9) |
| 10 | Game log | GT:1545 | 2; below the fold in a table game (9th) | Always | Opens the log | SOME GAMES (guess) | "Log ›" on the event line | SAME (A10) |
| 11 | Game log for debugging | GT:1546, SoloLogEntry.tsx | 2; 9th against the computer | Against the computer, Labs AI on, a log exists | Opens the phone's share sheet with the log | RECOVERY-ONLY (code: named for debugging) | Same row on the board when the game is over (GT:1246) | SAME (A11) |
| 12 | This was wrong | GT:1547 | 2; below the fold | Always (`REPORT_ENABLED` is a constant `true`) | Opens the report sheet | RECOVERY-ONLY (code) | Long press on the event line, the lane's strip, a log line | SAME (A12); its twins grew |
| 13 | Discard at random | GT:1548 | 2; below the fold | Always; grey with no hand or in the mulligan | Discards a random card, no question | RARE (guess) | none | SAME (A13) |
| 14 | New game | GT:1550 | 3; below the fold with the engine | Games on this phone (`game.restart`) | Asks, then restarts; no question once the game is over | RARE (code) | "New game" on the end banner | SAME (A14) |
| 15 | Switch the rules engine off | GT:1552 | 3; below the fold | Engine; on this phone, or the host | Asks, then stops the engine for everyone | RECOVERY-ONLY (code) | none | SAME (A15) |
| 16 | Switch the rules engine on | GT:1553 | 2; below the fold | The engine is off and may start (`game.engineOn`) | Starts it from the table as it is, no question | RECOVERY-ONLY (code) | none | SAME (A16) |
| 17 | Concede… | GT:1554 | 3; below the fold | Engine, 2+ players, game begun, still in | Asks, then you lose | RARE: once at most (code) | none | SAME (A17) |
| 18 | End the game… | GT:1555 | 2, then the close screen; below the fold | Table game | Opens the match close screen to pick the winner | RARE: once (code) | "End the game…" on the end banner | SAME (A18) |
| 19 | Leave the table | GT:1556 | 2; last row | Always | Leaves at once, no question | RARE: once (code) | "Leave" on the end banner in some games | SAME (A19) |

**Confirm sheets:** engine off GT:1562–1563 ("Switch it off", "Cancel"), new game GT:1569–1570 ("Start a new game", "Keep playing"), concede GT:1574–1575 ("Concede", "Keep playing"). All SAME.

## 3. Pass control, its sheet and End turn

### On the bar

| Label | file:line | Taps | When it shows | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Next step, with "to combat", "attack", "to main 2"… under it | RP:232 | 1 | Engine, your turn, empty stack | Passes priority to the next step | EVERY TURN (code) | End turn skips the rest | SAME (B15) |
| Pass | RP:232, 227 | 1 | Another player's turn, or their item on top of the stack | Passes once | EVERY TURN (code) | Pass this turn | CHANGED (B14, B15): in the attackers and blockers steps it now says where it leads (RP:222) |
| Resolve | RP:227 | 1 | Your own item on top | Lets the top item resolve | EVERY TURN (docs: "one spell, one tap") | none | SAME (B14) |
| Waiting for {name} | RP:230 | not pressable | In a combat, empty stack, somebody else's move | Says who the table waits for | MOST TURNS in combat (guess) | Lane's track and strip | NEW (12-28) |
| Answer | RP:225 | 1 | A question waits for you and its sheet is not up | Brings the question back | SOME GAMES (guess) | Tap the event line | SAME (B13) |
| End turn | RP:217 | 1, or 2 when it asks | Small button on your turn; grey with a stack or question | Goes to the next turn. It asks "End your turn?" ("End turn" / "Not yet", RP:238–239) unless you are in the end step or cleanup, or have nothing left you could do (RP:203–208) | EVERY TURN (code) | Next step, many times | SAME (B12) |
| Pass this turn / Passing | RP:210 | 1; again to stop | Another player's turn, engine, 2+ players, you are still in | Passes for the rest of that turn. Waits if you are attacked, targeted, just acted, or asked to hold at the end; never answers a question (usePassTurn.ts) | MOST TURNS (guess) | Pass, many times | SAME (B10) |
| All {n} | RP:212 table, 215 alone | 1 | Your priority with 2+ items. Table: automatic passing on, not holding everything, and not while Pass this turn is offered | Table: one full pass; the rest goes until something stops you. Alone: resolves all until a question | SOME GAMES (guess) | Resolve, n times | SAME (B11) |
| Pass setting, face: Until targeted / Pass all / Hold 1 / If I can answer / Hold all / Ask me (or "Hold all (paused)", "If I can (paused)") | RP:357 | 1 | 2+ players. **Not** with a lifted card in portrait, **not** under 430 pt while the lane is open, **not** under 350 pt while mana floats | Opens the sheet below | SOME GAMES (guess) | none | CHANGED (B16): now hidden during a combat on phones under 430 pt |

### In the sheet "When the game passes for you" (RP:321–356)

| Label | file:line | Taps | When it shows | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Pass until something targets me | RP:310, 332 | 2 | Automatic passing | Standing choice; the table's default | RARE: the default (code) | none | SAME (B17) |
| Pass everything, even aimed at me | RP:310, 332 | 2 | Always | Standing choice; few stops, warns when on | RARE (guess) | Pass this turn does it for one turn, but with stops | SAME (B18) |
| Hold next priority (once) | RP:331 | 2 | Always | Box on top of the choice: one stop | SOME GAMES (guess) | none | SAME (B19) |
| Hold when I could answer | RP:310, 332 | 2 | Automatic passing | Standing choice; stops where you have a usable answer | SOME GAMES (guess) | "Stop when I could respond" | SAME (B20) |
| Hold every priority | RP:310, 332 | 2 | Always | Standing choice; always stops | RARE (guess) | none | SAME (B21) |
| Stop when I could respond (default against the computer) | RP:310, 332 | 2 | Game on this phone, or already set | Standing choice; stops on opponents' spells and abilities | RARE: the default there (code) | "Hold when I could answer" | SAME (B22) |
| Hold before the turn ends → Once | RP:340–342 | 2 | Always | One stop in the next end step; the sheet stays open | SOME GAMES (guess) | none | SAME (B23) |
| Hold before the turn ends → Always | RP:340–342 | 2 | Always | A stop in every end step; stays open | RARE (guess) | none | SAME (B23) |
| When nothing in my hand fits → Always ask me | RP:350–352 | 2 | Always | Asks even when no card fits, so nobody can tell; stays open | RARE: set once (guess) | none | NEW (12-27 17:18, `896ca246`) |
| When nothing in my hand fits → Skip what I can't do | RP:350–352 | 2 | Always | Skips such questions; stays open | RARE: set once (guess) | none | NEW (same commit) |
| ✕ / tap outside | RP:326, 322 | 2 | Sheet open | Closes it | – | each other | SAME |

## 4. Mana, paying, spending

### Mana sheet (RP:1154)

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| {source} · {what it makes} | RP:1206 | 2 | Engine | Floats that mana; may ask a colour | SOME GAMES (guess): casting picks sources by itself | Tap a basic or piled land; long press on a permanent | SAME (B4) |
| Colour pips under "Which colour?" | RP:1222 | 3 | A source with a choice | Picks the colour | SOME GAMES (guess) | same step on the pay sheet | SAME |
| Sacrifice {name} for mana | RP:1230 | 3 | A Treasure or similar was tapped | Confirms the sacrifice | SOME GAMES (guess) | none | SAME |
| All mana sources | RP:1239 | – | Sheet opened for one card | Shows all sources | RARE (guess) | Bar's Mana | SAME |
| Done | RP:1240 | 2 | Always | Closes | – | ✕, tap outside | SAME |

### Pay sheet (RP:990)

Reached by lifting a hand card and tapping Cast (2 taps), so the main button is the 3rd tap.

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Tap {n} and cast (also "…and activate", "…and turn it up", "…and unlock") | RP:1133 | 3 | Something is picked | Pays with what is picked and goes on. If short, asks "Paid {n} of {total}. Continue anyway?" | EVERY TURN (guess) | none | SAME (E15) |
| Use the floating mana and cast | RP:1133 | 3 | Nothing picked, mana floats | Same, from floating mana | SOME GAMES (guess) | same button | SAME |
| Cast anyway | RP:1133 | 3 | Nothing picked, nothing floats | Same; asks first when short | RECOVERY-ONLY when short (guess) | "I paid it myself" | SAME |
| Continue | RP:1130 | 4 | After the short warning | Casts though short | RECOVERY-ONLY (code) | "I paid it myself" | SAME |
| How to cast it: ● / ○ one row per way | RP:1028–1033 | 3 | The card has 2+ ways to cast | Switches the way; a way that can't be used says why | SOME GAMES (guess) | The same ways in the card menu and big card | NEW (12-27 23:39, `07d6eeb8`) |
| X − / + | RP:1041, 1043 | 3 | The cost has X | Sets X | SOME GAMES (guess) | "How much is X" question in other cases | SAME |
| {extra cost}, tap to pay, or − / + | RP:1051–1057 | 3 | Kicker and similar | Adds the extra cost | SOME GAMES (guess) | none | SAME |
| ☐ {mode} | RP:1071 | 3 | Modes that change the cost | Chooses modes | SOME GAMES (guess) | Modes that do not change the cost are asked elsewhere | SAME |
| Additional cost: choose one → {cost} | RP:1080 | 3 | A choice of additional cost | Picks which | RARE (guess) | none | SAME |
| If it targets {name} | RP:1087 | 3 | A target would raise the cost | Counts that cost in | RARE (guess) | none | SAME |
| Sacrifice for emerge → {creature} | RP:1095 | 3 | Emerge | Picks the sacrifice | RARE (guess) | none | SAME |
| Source group (tap) | RP:815 | 3 | Always | Uses one more of that group; may ask a colour (RP:843) | SOME GAMES (guess) | Mana sheet | SAME |
| Use {n} | RP:827 | 3 | More than one is still needed | Uses that many at once | SOME GAMES (guess) | n taps on the group | SAME |
| {n} used − | RP:832 | 3 | One is used | Takes one back | SOME GAMES (guess) | none | SAME |
| Pay for me | RP:1139 | 3 | **Only after you changed** the suggested picks | Puts the engine's picks back; does not pay | RARE (guess) | none | SAME (E15 "Auto") |
| I paid it myself | RP:1141 | 3 | Always | Goes on, taps nothing | RECOVERY-ONLY (guess) | Continue | SAME |
| ✕ / tap outside | RP:490, 479 | 3 | Always | Drops the cast | SOME GAMES (guess) | none | SAME |

### Which mana to spend (RP:1748)

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Pips under "Tap the mana you spend: {n} of {of}" | RP:1758 | 1 per pip | More mana floats than the cost takes, and it matters which | Marks it as spent or not; "You will have:" shows the rest | RARE (guess) | none | NEW (12-28, `fd95f839`); it replaced a list of ways |
| Confirm | RP:1769 | 1 | Enough marked | Sends it | RARE (guess) | none | NEW |

### Paying while something resolves (RP:900, inside the question)

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Pay {cost}: tap {names} / Pay {cost} | RP:963 | 1 | The question is up | Pays | SOME GAMES (guess) | none | SAME (E16) |
| Don't pay | RP:924 | 1 | Always | Refuses | SOME GAMES (guess) | none | SAME |
| X − / + | RP:930, 932 | 1 | X in the cost | Sets X | RARE (guess) | none | SAME |
| Source groups | RP:815–843 | 1 | Always | As on the pay sheet | SOME GAMES (guess) | pay sheet | SAME |
| Make mana first | RP:968 | 1 | Other sources could help | Opens the Mana sheet; the question comes back | RARE (guess) | Bar's Mana | SAME |
| I'll do it by hand | RP:969 | 1 | Always | Cancels the engine's step (see "Labels that mislead") | RECOVERY-ONLY (guess) | Switch the engine off | SAME |
| I paid another way → Yes, I paid it / Back | RP:976, 973–974 | 2 | Always | Says it is paid; everyone sees it | RECOVERY-ONLY (code) | "I paid it myself" | SAME |

## 5. The combat lane

**When it opens and closes.** It opens by itself while this phone is asked for attackers and for as long as a combat has attackers (stageModel.ts:58). It needs the engine, another player's board on screen, and boards one above the other (GT:459). It does **not** open on a phone held sideways or with nobody to split with: there the old pick bar does the job (table below). No button closes it; "Whole table" only folds it.

Opening the choice also closes the hand and any card, and puts both boards back whole (GT:1036–1043).

### On the lane

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Attackers › Blockers › Damage | CS:325, 423 | not pressable | Lane open | Shows the step and who is choosing | MOST TURNS (guess) | Turn label (without its step meanwhile), strip | NEW |
| Whole table | CS:327 | 1; again to bring it back | Lane open | Folds the lane to its track; both boards show. Also drops what is lifted and closes the pile count. While folded, the pick and damage buttons are grey | SOME GAMES (guess) | "+{n}" folds only | NEW (12-28) |
| Ways back from the fold: "Whole table" again; start a drag; tap a creature to lift it; damage arriving or to divide; the combat ending | GT:759–763, 839, 810 | 1 | Folded | Opens the lane again | SOME GAMES (guess) | each other | NEW |
| +{n} | CS:252–255 | 1 | More of their creatures than fit; plain text while you choose attackers | Folds the lane **and** makes that player's board the large one | RARE (guess) | Whole table; tap a small board | NEW |
| Tap a player's part of the lane | CS:358 | 2 (lift, then tap) | Choosing attackers | Sends the lifted creatures at that player | MOST TURNS (guess) | Drag; + All | NEW (replaces the name chips there) |
| + All (read aloud "Send all at {name}") | CS:266, 270 | 1 | Choosing attackers, one of yours could still go there | Sends everything that can | SOME GAMES (guess) | Tapping each | NEW |
| Drag a creature to a player or planeswalker | GT:774; CS:180 | 1 +drag | Choosing attackers | Sends it (one of a pile) | MOST TURNS (guess; the strip teaches this one) | Tap, tap | NEW |
| Tap your creature on your board | GT:935; useCombatPick.ts:203 | 1 | Choosing attackers | Lifts it, or puts it down; one already sent comes home | MOST TURNS (guess) | Drag | CHANGED (D1, E12): before, one tap made it attack |
| Tap their planeswalker | GT:746; useCombatPick.ts:200 | 2 | Choosing attackers | Sends the lifted there | SOME GAMES (guess) | Drag | CHANGED |
| Drag your creature to an attacker (a gold line) | GT:774; DragLayer.tsx:195 | 1 +drag | Choosing blocks | Blocks it | MOST TURNS (guess) | Tap, tap | NEW |
| Tap your creature, then the attacker | GT:748; useCombatPick.ts:221, 249 | 2 | Choosing blocks | Blocks it | MOST TURNS (guess) | Drag | CHANGED: attackers stand in the lane, no longer as small cards in a bar |
| Tap one of yours in the lane | GT:744, 750 | 1 | Choosing | A single one comes home; a pile opens its count | SOME GAMES (guess) | Drag it back to your side | NEW |
| Tap any other card in the lane | GT:752 | 1 | Lane open | Opens the card | SOME GAMES (guess) | Hold it | NEW |
| Hold a card in the lane | CS:392–393 | 1 +hold | Lane open | Opens the card | SOME GAMES (guess) | Tap when nothing is being chosen | NEW |
| Damage number under a blocker; "past / to {name}" tile | CS:293 | 1 per point | Dividing damage | One more there, taken from elsewhere | RARE (guess) | Tap the blocker's picture (GT:740); the list | NEW (12-28) |
| Drag at the wrong moment | GT:807–812 | +drag | Lane open, not your choice | Says why not ("Not yet.", "Attackers are declared."…) and unfolds the lane | RARE (guess) | none | NEW |

### In the bar

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Don't attack / Don't block | CPB:210 | 1 | Choosing; grey while folded or sent | Declares none at once, even with creatures picked | EVERY TURN with a creature (guess) | none | CHANGED (E12 "None"): grey while folded |
| Attack with {n} / Block with {n} | CPB:211 | 1 | Something is sent | Sends the declaration | MOST TURNS (guess) | The pile bar's own copy | CHANGED: grey while folded |
| Drag your attackers / Draw your blocks / Tap whom they attack | CPB:211 | not pressable | Nothing is sent yet | The same button, grey, as a hint | – | Strip | NEW wording |
| − | CPB:191 | 1 | A pile was sent or tapped | One fewer there | SOME GAMES (guess) | none | NEW (pile bar, 12-28) |
| {n} of {of} (hint "Back to the buttons") | CPB:192 | 1 | Same | Closes the pile bar | SOME GAMES (guess) | Tap another card | NEW |
| + | CPB:196 | 1 | Same | One more there | SOME GAMES (guess) | Drag another | NEW |
| All | CPB:197 | 1 | Same | As many as can | SOME GAMES (guess) | + All sends every creature, not just this pile | NEW |
| Attack with {n} / Block with {n} (pile bar) | CPB:198 | 1 | Same | Sends the declaration | SOME GAMES (guess) | Main button | NEW |
| Start over | DAB:46 | 1 | Dividing | Puts the engine's own division back | RARE (guess) | none | NEW |
| Deal damage | DAB:47 | 1 | Dividing, all given | Sends the division | RARE (guess) | The question sheet's button | NEW |

In landscape on a tablet the pile bar lies over the table's foot and the two buttons stay in the right column (GT:1362).

### In the strip over the table's foot

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Words such as "Attackers declared" (tap) | CPB:149; GT:1362 | 1 | Lane open, combat has attackers, nothing to pick, empty stack | Opens the combat's rows | SOME GAMES (guess) | Event line tap outside the lane; Log → The last combat | NEW |
| The same words (hold) | CPB:152 | 1 +hold | Same | Opens "This was wrong" | RECOVERY-ONLY (code) | ••• row 12 | NEW |
| List (picking) | CPB:143 | 1 | Lane open **and a screen reader is on** | Picks from the question's list | RARE (code) | none | CHANGED: was there for everybody |
| List (dividing) | DAB:32 | 1 | Same | Divides in the list | RARE (code) | none | NEW |

### Still reachable from before

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Old pick bar: List | CPB:48 | 1 | **Only without the lane**: a phone held sideways, or no other board to split with | Opens the list | RARE (guess) | none | CHANGED (E12): where it shows |
| Old pick bar: name chips | CPB:69 | 1 | Same, several to attack | Next creatures go there | MOST TURNS sideways (guess) | none | CHANGED: where |
| Old pick bar: small attackers; − / + on each | CPB:90, 96–98 | 1 | Same, choosing blocks | Blocks that one; sets how many | MOST TURNS sideways (guess) | Lane | CHANGED: where |
| Old pick bar: pile − / + / All | CPB:108–111 | 1 | Same, a pile | Sets how many of the pile | SOME GAMES (guess) | Pile bar | CHANGED: where |
| Combat rows: tap a row | CP:98 | 2 | Panel open | Reads that card | SOME GAMES (guess) | Tap it in the lane | SAME (E11) |
| Combat rows: "–" (Fold the combat display); tapping outside also closes | CP:78, 69 | 2 | Panel open | Closes the panel | SOME GAMES (guess) | each other | CHANGED: it no longer opens by itself where the lane works; only on a tablet without the lane (GT:879) |
| Combat rows: ✕ (Close the combat and see the board) | CP:78 | 1 | You are out, or the game is over | Closes the final combat | RARE (code) | none | SAME |

**One gap in the list view, read from the code and not tried.** With "board as a list" on, the lane still counts as open (`laneOn`, GT:459, does not look at `board.list`) but is not drawn (GT:1279).
- A tap on your creature only *lifts* it, and the strip says "Tap a player to send them". No player part, "+ All" or drag exists there.
- Only a tap on a planeswalker's row, "Don't attack", or the "List" button (screen reader only) gets through. A sighted player would have to go back to the cards.
- Damage to divide has the same gap: the numbers are in the lane, so only "Deal damage" as proposed is left.
- Blocks do work there (tap yours, then the attacker's row).
- No test I found covers attacking in the list view.

## 6. The gold line

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Drag the handle | SP:153 | 1 +drag | Split board, lane closed | Moves the line; kept for that kind of moment and orientation | SOME GAMES (guess) | none | SAME (B27) |
| Tap the handle (padlock) | SP:167, 150 | 1 | Split board | Locks or unlocks your cards. While a combat or question holds them it only says "Held during combat" or "Held while you choose" | SOME GAMES (guess) | none | NEW (12-28) |
| Double tap the handle | SP:165 | 1 (double) | Split board, lane closed | Line back to automatic (the lock turns twice, so stays as it was) | RARE (guess) | none | SAME (B27) |

**The lock.** Every new game starts locked (padlock.ts), and a locked card cannot be dragged on the battlefield. Hand cards still can. Alone, or with no split, there is no padlock and cards move freely.

## 7. Camera

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Crosshair (read aloud "Show both boards whole", or "Back to your board" with one board) | GT:1895 | 1 | Not in the mulligan, not in the list view | Both cameras back to whole; also closes their zones | MOST TURNS (guess) | Double tap while zoomed in, for one board | SAME (B26) |
| Zoom in / Zoom out | GT:1891–1892 | 1 | **Browser only** | Zooms your board | RARE (code) | Wheel, pinch | SAME (B25) |
| Drag on an empty spot | TC:306 | +drag | Card view | Moves that board's view | MOST TURNS (guess) | none | SAME (D8) |
| Pinch | TC:327 | +pinch | Card view | Zooms | MOST TURNS (guess) | Double tap | SAME (D8) |
| Double tap | TC:365 | 1 (double) | Card view | Zooms in 2.5 times there; zoomed in, goes back to whole | SOME GAMES (guess) | Crosshair | SAME (D8) |
| Tap a small board (hint "Shows this board large") | OpponentGlance.tsx:122 | 1 | 3+ players | Makes it the large one | MOST TURNS with 3+ (guess) | Tap the player's box | SAME (not a row in the old list) |

## 8. Event line, pills, banners, questions, stack

### Event line (not in the mulligan, while picking, or while the lane's strip speaks; GT:1359)

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Tap the line | EL:216–225 | 1 | It has something to open | Question: brings it back. Recap: log from that turn. Stack: the top item. Known blocks or damage: combat rows. Else: the card | MOST TURNS (guess) | Answer; Log; Stack | SAME (D42) |
| Each attacker's name | EL:245 | 1 | Several attack you, blocks not known, **lane not speaking** | Reads that card | RARE now (guess) | Tap it in the lane | CHANGED: the lane's strip takes this place while the stack is empty |
| Stack {n} › | EL:272 | 1 | 2+ items | Opens the stack sheet | SOME GAMES (guess) | ••• → Stack and history | SAME (D43) |
| Combat › | EL:276 | 1 | Recap up and you were attacked | Opens that combat's rows | SOME GAMES (guess) | Log → The last combat | SAME (D43) |
| Log › | EL:280 | 1 | Otherwise (not on a question under 340 pt) | Opens the log, from that turn when it is the recap | SOME GAMES (guess) | ••• → Game log | SAME (D43) |
| Hold the line | EL:255 | 1 +hold | Always, except over the attackers' names | Opens "This was wrong" | RECOVERY-ONLY (code) | ••• row 12 | SAME (D44) |

### Pills, bars and banners

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Something is waiting · Show it | GT:1272 | 1 | You touched the board while a sheet should be over it | Brings that sheet or question back | RECOVERY-ONLY (code: "safety net") | Answer | SAME (B28) |
| ⏳ {n} coming up | ComingUp.tsx:51 | 1 | Delayed effects wait; **hidden while the lane is open and in the list view** | Opens the coming-up sheet | SOME GAMES (guess) | none | CHANGED (B28): hidden with the lane |
| Row in "Coming up" | ComingUp.tsx:32 | 2 | It has a card | Opens that card | RARE (guess) | none | SAME (E10) |
| ↺ Recap | GT:1329 | 1 | You came back to a table game, recap on | Plays what happened meanwhile | SOME GAMES (guess) | Log | SAME (B28) |
| You may cast {name} / You may play {name} / You may play {n} cards from elsewhere | MayPlayBar.tsx:35 | 1 | A card outside your hand may be played | Opens the hand with it lifted (several: only the hand) | SOME GAMES (guess) | Zone sheet; the group beside the hand | SAME (E20) |
| Ninjutsu: {name} can swap in / {n} cards can swap in | NinjutsuBar.tsx:34 | 1 | A ninja can swap in now | Opens the hand with it lifted (a commander: its menu) | RARE: certain decks (code) | Lift it yourself | SAME (E20) |
| Away bar: Keep the hand for / Pass {name}'s turn / Pass for / Let the engine answer for / Take back {name}'s unfinished cast | AwaySeatBar.tsx:96 | 1 | Table game, the awaited player is away, the wait is over, you are host or stand-in | Does that one thing (one button at a time) | RECOVERY-ONLY (code) | none | SAME (D30) |
| Banner: "The rules are paused…" → Turn on | GT:1252 | 1 | Stuck, or stopped by "I'll do it by hand" | Tries the engine again | RECOVERY-ONLY (code) | none | SAME (E21) |
| Banner: an engine refusal → OK | GT:1253 | 1 | A refusal | Closes it | RARE (guess) | none | SAME (E21) |
| Banner: "To do by hand: …" → See card / Next / OK | GT:1254, 1657–1675 | 1 | The engine left or changed something | See card opens that card's **menu**; Next shows the next note | SOME GAMES (guess) | Stack sheet, "Left to you" | SAME (E21) |
| Banner: why the grey button is grey → OK | GT:1257 | 1 | You tapped a grey Cast | Closes it | SOME GAMES (guess) | none | SAME |
| Banner: who goes first → OK | GT:1249 | 1 | Turn 1 | Closes it | RARE: once (code) | none | SAME |
| Banner: a player is out → OK | GT:1244 | 1 | Somebody lost | Closes it | RARE (code) | none | SAME |
| Banner: end of game → New game / End the game… / Leave | GT:1234–1242 | 1 | Game over | That, no question | RARE: once (code) | ••• rows 14, 18, 19 | SAME |
| Banner: Tap the card to attach {name} to → Cancel | GT:1260 | 1 | Attaching by hand | Stops attaching | RARE (guess) | none | SAME |

### Question sheet (the frame around every question; RP:1494)

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Table ⌄ (read aloud "Look at the table. Answer brings the question back"); tap outside | RP:487, 479 | 1 | Always | Sets the question aside | SOME GAMES (guess) | none | SAME (E16) |
| Tap to see {name} | RP:1529, 1534 | 1 | The asking card is known | Reads it | SOME GAMES (guess) | none | SAME |
| Show them on the table | RP:1590 | 1 | Choices are on the battlefield | Hides the sheet and frames them; a tap picks | SOME GAMES (guess) | Table ⌄, without the framing | SAME (E16) |
| The answer rows, Confirm, Yes / No… | RP:1774–2057 | 1+ | By question | Answers | EVERY TURN (guess) | none | SAME; damage to divide is now asked on the lane where it is open |
| Choose for me | RP:1594, 1597 | 1 | Where a plain answer is fair | The engine's default answer | RARE (guess) | none | SAME (E16) |
| Cancel | RP:1594 | 1 | Something you chose to do | Drops it | SOME GAMES (guess) | none | SAME |
| Take it back | RP:1602 | 1 | A spell still being cast | Undoes the cast, mana returns | SOME GAMES (guess) | Undo | SAME |
| Start this choice over | RP:1601 | 1 | Your last declaration was refused | Asks again | RARE (code) | none | SAME |
| I'll do it by hand | RP:1552, 1602 | 1 | Other questions | Stops the rules until "Turn on" | RECOVERY-ONLY (code) | ••• → Switch the rules engine off | SAME (E16) |

If the sheet never appears, two more presses of Answer bring the same choices as a plain list (RP:1546, 1670).

### Stack sheet (RP:616, titled "The stack")

2 taps through •••, or 1 from the event line with 2+ items.

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Tap an item | RP:623 | 3 (2 from the line) | Item on the stack | Reads it | SOME GAMES (guess) | Tap the event line (top item) | SAME (D11) |
| Move up / Move down | RP:640–641 | 3 (2) | 2+ items | Reorders by hand | RECOVERY-ONLY (guess) | none | SAME (D12) |
| Remove | RP:644 | 3 (2) | Item | Takes it off, **no question** | RECOVERY-ONLY (code: "it shouldn't be there") | Undo | SAME (D13) |
| By hand… | RP:645 | 3 (2), then the sheet | Item | Targets and controller | RECOVERY-ONLY (guess) | none | SAME (D14) |
| Put something on the stack… | RP:649 | 3 | Always | Free-text item | RECOVERY-ONLY (guess) | Card → Put a trigger on the stack | SAME (D15) |

### Board as a list

| Label | file:line | Taps | When | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Show the board as a list (pill) | GT:1294 | 1 | A screen reader is on, list off | Opens the list | RARE (code) | ••• row 6 | SAME (A6) |
| Cards | BoardList.tsx:120 | 1 | List on | Back to the cards | RARE (code) | ••• row 6 | SAME (C46) |

## 9. Labs switches that change the table (app/labs.tsx)

All are off the table: leave it, go to Labs, switch, and open a table again. Taps from the table: not determined (it depends on the way into Labs).

| Label | file:line | When it shows | What it does | How often | Twin | Status |
|---|---|---|---|---|---|---|
| Virtual table | labs.tsx:205 | Always | Shows the table's entrances and the switches below | RARE: once | none | SAME (F1) |
| Rules engine | labs.tsx:223 | Virtual table on | Engine on; solo and table games read it (`[deckId].tsx:124`, `live/[matchId].tsx:99`) | RARE: once | ••• engine on/off, for one game | SAME (F2) |
| Play against the computer | labs.tsx:242 | Both above on | Offers the computer; also shows ••• row 11 | RARE: once | none | SAME (F3) |
| Combat damage display: classic | labs.tsx:261 | Both above on | Old red frames and badges | RARE (guess) | none | SAME (F4) |
| Game notifications | labs.tsx:279 | Virtual table on, the app has notifications | Notifies on your turn while away | RARE: once | none | SAME (F9) |
| Table invites | labs.tsx:297 | Game notifications on | Notifies of new table games | RARE: once | none | SAME (F10) |

The other Labs cards (New match setup, Claim your seat, Gold shine) are not table switches. Gold shine is a theme effect; I did not check whether any table view draws it. Board show, recap and board-as-list are set in the ••• menu (rows 6 to 8).

---

## GONE since 12-27

**No row of A, B, E or F, nor D42 to D45, has disappeared from the code.** All 19 menu rows, the pass choices, the event line's buttons and the log's filters (TableSheets.tsx, `LogSheet`) are still there. What went is narrower:

| Was | Evidence |
|---|---|
| Pick bar's "List" button for everybody, on upright screens | The lane's strip shows it only for a screen reader (CPB:143) |
| Name chips and small attackers in a bar, on upright screens | The old bar is drawn only when the lane is not (GT:1364) |
| One tap = that creature attacks, on upright screens | It now lifts (useCombatPick.ts:203–211) |
| Combat rows opening by themselves on an upright tablet | GT:879 asks for `!laneCan` |
| Damage division sheet as the first thing seen, on upright screens | DAB and CS:293 answer it on the lane |
| The list of ways to pay, for "spend which mana" | SpendMana, RP:1748. The list survives only in the plain fallback (RP:1633) |

**Left behind, not reachable by a player**
- `RulesBar` (RP:96) and `BarButton` (RP:421): still only used by five test files, as on 12-27.
- `combatPanelLines` (CP:29): only tests.
- Locale words of the lane's first version that no component names literally: `pick.atYou`, `atName`, `allHere` ("+ All here"), `laneThrough`, `laneBlocked`, `hintLift`, `hintLifted`, `homeA11y`. The button players see is `stage.all`, "+ All".

## Labels that mislead

| Label | Where | What the words say | What the code does |
|---|---|---|---|
| Whole table | CS:327 | A way to *go* somewhere | A switch. Folded, the same words bring the fight **back**; only colour tells which. The strip has to explain it |
| Pay for me | RP:1139 | It pays | It only puts the suggested sources back; you still press the main button. It appears only after you changed them |
| Ask me (pass button) / Always ask me (same sheet) | RP:364, 351 | The same thing | Two settings: the first is "Stop when I could respond", the second is about questions no card in hand fits |
| Hold when I could answer / Stop when I could respond | RP:332 | The same thing | Different stops: the first at any priority in any step, the second for opponents' spells and abilities |
| I'll do it by hand | RP:1602, 969 | You do this one thing by hand | The whole engine pauses until "Turn on". The small hint says so, the label does not |
| See card (note banner) | GT:1254 | Reads the card | Opens the card's action menu |
| Start over (dividing) | DAB:46 | From zero | Goes back to the engine's own division |
| Recap when I come back / No recap when I come back | GT:1543 | What is on now | What a tap will do. The row above it, Board show, says what is on now, so neighbours read in opposite ways |
| Stack and history | GT:1540 | – | Opens a sheet titled "The stack" |
| Next step | RP:232 | Moves the step | Passes priority: an opponent may act first and the step then stays |
| More | GT:1535, 2316, 2337 | – | The game menu, the card's button and the sheet title share the word |
| +{n} in the lane | CS:254 | Shows the {n} more | Folds the lane and swaps the large board |
| Padlock closed | SP:212 | Something is wrong or blocked | The normal state: every game starts locked. Nothing on screen says a tap opens it; only the screen-reader hint does |
| Virtual table (Labs text) | labs.tsx:206 | "with no rules engine. Nothing is saved or shared yet" | There is an engine, saved solo games and shared table games |
| Rules engine (Labs text) | labs.tsx:224 | "Solo games on this device" | Table games use the same switch |

## Totals

**••• menu**

| Case | Rows |
|---|---|
| In code | 19 |
| Solo alone, engine off | 9 |
| Solo alone, engine on | 12 |
| Against the computer, engine on, Labs AI log present | 15 |
| Table game, host, engine on | 15 |
| Table game, not host, engine on | 14 |
| Under 350 pt in portrait, engine on | +1 (Mana) |

The number is the same as on 12-27. With 15 rows, about 7 are below the fold. Those are always the last ones: against the computer, from "Game log for debugging" down; for a host, from "Game log" down. Conceding, ending and leaving are among them.

**Pass sheet**

| Case | Options shown | Separate settings |
|---|---|---|
| Table game, automatic passing | 9 (4 standing choices, Hold next, 2 end-of-turn, 2 questions) | 4 |
| Against the computer | 10 (adds "Stop when I could respond") | 4 |
| Without automatic passing | 7 | 4 |

In code there are 10 options, two more than on 12-27.

**The combat lane**

| What | Count |
|---|---|
| Buttons on the lane (Whole table, +{n}, a player's part, + All, damage number, past tile) | 6 |
| Buttons in the bar (2 pick, 5 pile, 2 divide) | 9 |
| Strip (tap; List while picking and List while dividing, both screen reader only) | 3 |
| **Button kinds in all** | **18** |
| Gestures (tap to lift or choose; drag from your board; drag within or out of the lane; tap a lane card; hold a lane card; hold the strip) | 6 |

At most one of the three bar sets shows at a time. Two of the nine bar buttons, Don't attack/block and Attack/Block with {n}, existed before the lane; the rest are new.

## Not determined

- How often anything is really used: no usage data was found, so nearly every frequency is a guess.
- What is truly below the fold on each phone, and in Spanish.
- Taps from the table to Labs.
- Whether the list-view attack gap happens on a phone as the code reads.
- Whether an experienced player notices the padlock.
