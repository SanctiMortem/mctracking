# The virtual table: every menu, button, switch and gesture (stock list)

Taken on 2026-12-27 for the owner's request to "start cutting things we aren't using anymore, cleaning the menus"
(read-only; nothing was changed to make it). The proposal built on it is `board.html` beside this file.

Nothing was changed and no tests, builds or servers were run.

**Paths.** Root is `/Users/gabrielasse/Desktop/AboutAgency/MTG_App/.claude/worktrees/app-improvements-01d170`. Short names below are files in `<root>/components/table/`:
- **GT** GoldfishTable.tsx
- **RP** RulesPanel.tsx
- **TS** TableSheets.tsx
- **FP** FocusPanel.tsx
- **BH** ByHandSheet.tsx
- **PR** PlayersRow.tsx
- **OS** OpponentStrip.tsx

Engine evidence is in `<root>/rules/`: "resolve" is `stack/resolve.ts`, "kw" is `engine/keywordActions.ts`, "live" is `engine/live.ts`, "turn" is `engine/turn.ts`.

**How to read it**
- "Engine" in the Condition column means the Labs "Rules engine" switch is on (default off). With it off, every SUPERSEDED row is the only way to do that thing.
- Dates come from `git log -S` on the handler or the original English text. Labels moved to i18n on 12-24/25, so locale-key dates mislead. "~" means the date is that of the surrounding sheet.
- Tests were found by grep for the label or testID in `<root>/__tests__`. "None found" means no test names the label, not that the code is untested.
- Near-identical controls share a row, so row counts are lower than control counts.

## A. The ••• menu (19 rows)

Sheet at GT:1249, title "More".

| # | Label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | Untap all, GT:1250 | always; grey in mulligan | untaps all yours | 12-02 | yes, turn:252 | no | event only: engineCore, councilB12b | SUPERSEDED |
| 2 | Mana, GT:1251 | engine, screen under 350px | opens mana sheet | 12-24 | no | bar Mana button (RP:363) | tableBottomBar (button) | CORE on tiny phones |
| 3 | Create a token…, GT:1252 | always | token sheet | 12-02 | yes, resolve:4094 | no | sheetsSpanish (sheet) | RECOVERY |
| 4 | Modify creatures…, GT:1253 | engine | P/T, counters, keywords on many | 12-07 | yes, resolve:4028, 4213, 4244 | counters overlap Counters and By hand… | modifySheet | RECOVERY |
| 5 | Stack and history, GT:1254 | engine | stack sheet | 12-09 | n/a | "Stack" on event line (only with more than 1 item) | rulesBoard, waitingPill | CORE |
| 6 | Show the board as a list / Show the table with cards, GT:1255 | always | switches view | 12-24 | n/a | screen-reader pill; "Cards" button in the list | boardList | CORE (accessibility) |
| 7 | Board show: off / what stops you… / everything…, GT:1256 | engine, 2+ players | cycles 3 modes | 12-26 | n/a | no | boardShow | CORE, new |
| 8 | Recap when I come back / No recap…, GT:1257 | table game | turns the recap on or off | 12-26 | n/a | no | useAwayRecap (logic) | CORE, new |
| 9 | Roll a die or flip a coin…, GT:1258 | always | dice sheet | 12-02 | partly, coins at resolve:5098 | no | sheetsSpanish | CORE |
| 10 | Game log, GT:1259 | always | log sheet | 12-02 | n/a | "Log" on event line; recap line | soloLogPhone, revealSheet | CORE |
| 11 | Game log for debugging, GT:1260 | solo vs computer, Labs AI on, log exists | shares a file | 12-24 | n/a | end-of-game banner | soloLogPhone | DUPLICATE; a developer tool |
| 12 | This was wrong, GT:1261 | always (`REPORT_ENABLED`, faultReport.ts:23) | reports a wrong play | 12-27 | n/a | long press on event line or a log line | reportSheet, faultReport | RECOVERY, new |
| 13 | Discard at random, GT:1262 | grey with empty hand | random discard | 12-02 | yes, resolve:3735 | no | core (function) | SUPERSEDED |
| 14 | New game, GT:1263 | solo | restart, asks first | 12-02 | n/a | end banner | soloResume, tableBottomBar, tableStuck | CORE |
| 15 | Switch the rules engine off, GT:1266 | engine; solo or host | turns engine off mid-game | 12-22 | n/a | no | none found by label | RECOVERY |
| 16 | Switch the rules engine on, GT:1267 | engine off mid-game, allowed | turns it back on | 12-25 | n/a | no | none found by label | RECOVERY |
| 17 | Concede…, GT:1268 | engine, 2+ players, still in | you lose | 12-10 | n/a | no | councilB14 | CORE |
| 18 | End the game…, GT:1269 | table game | pick the winner | 12-04 | n/a | end banner | none found | CORE |
| 19 | Leave the table, GT:1270 | always | exit, can return | 12-02 | n/a | no | tableBottomBar, tableStuck | CORE |

## B. Bars and pass control (28 rows)

| # | Label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | Zones button, GT:1851 | portrait | pops library, graveyard, exile; drop targets | 12-09 | n/a | zone rail | tableBottomBar, libraryTopPhone | CORE |
| 2 | Zone piles, GT:1791 | landscape | same, always out | 12-09 | n/a | landscape form of B1 | tableBottomBar | CORE |
| 3 | ••• "More", GT:1905, 1822 | always | menu A | 12-03 | n/a | no | tableBottomBar | CORE |
| 4 | Mana, RP:363 | engine | mana sheet (RP:1099) | 12-09 | n/a | A2 | tableBottomBar | CORE |
| 5 | Cast / Play on lifted hand card, GT:1916 | card lifted | main action | 12-09 | is the engine action | ⋮, drag | tableBottomBar | CORE |
| 6 | ⋮ More for this card, GT:1916 | card lifted | card menu | 12-09 | n/a | long press in hand | tableBottomBar | CORE |
| 7 | Discard, GT:1916 | card lifted | to graveyard | 12-09 | yes, resolve:3717 | Graveyard chip in card menu; drag | handFan, tableBottomBar | RECOVERY |
| 8 | Draw, GT:1840 | engine off or stuck | draw 1 | 12-02 | yes, turn:259 | library sheet | soloWayForward, tableBottomBar | RECOVERY |
| 9 | Next turn, GT:1841 | engine off or stuck | next turn | 12-02 | yes | no | soloWayForward, tableStuck | RECOVERY |
| 10 | Pass this turn / Passing, RP:202 | engine, opponent's turn | passes until your turn | 12-24 | n/a | no | passTurn, eventLine | CORE |
| 11 | All {n}, RP:204, 207 | engine, several on the stack | resolve all | 12-05 | n/a | no | resolveOnePhone | CORE |
| 12 | End turn, RP:209 | engine, your turn | ends turn; may ask (223) | 12-04 | n/a | no | turnButtons, passTurn | CORE |
| 13 | Answer, RP:214 | question waiting | reopens it | 12-08 | n/a | tap event line | turnButtons | CORE |
| 14 | Pass / Resolve, RP:216 | stack not empty | one item | 12-22 | n/a | no | resolveOnePhone | CORE |
| 15 | Pass / Next step, RP:218 | engine | passes priority | 12-04 | n/a | no | turnButtons, rulesBoard | CORE |
| 16 | Pass setting button (Ask me, Until targeted, Hold all…), RP:275 | engine, 2+ players, no card lifted | opens "When the game passes for you" | 12-11 | n/a | no | holdPassBar, holdReturn | CORE |
| 17 | Pass until something targets me, RP:~296 | automatic flow | table default | ~12-11 | n/a | no | none found by label | CORE |
| 18 | Pass everything, even aimed at me | same sheet | few stops | ~12-11 | n/a | no | holdPassBar, holdReturn | CORE |
| 19 | Hold next priority (once) | same | one stop | row 12-27 | n/a | no | holdPassBar, passTurn | CORE, new |
| 20 | Hold when I could answer | same | stops if you can respond | 12-26 | n/a | near B22 | holdPassBar, holdReturn | CORE, new |
| 21 | Hold every priority | same | always stops | 12-11 | n/a | no | holdPassBar, passTurn | CORE |
| 22 | Stop when I could respond (default against the computer) | local game, or already set | stops on opponent's spells | ~12-11 | n/a | near-twin of B20 | holdPassBar | CORE; merge candidate |
| 23 | Hold before the turn ends: Once / Always | same sheet | end-step stop | 12-27 | n/a | no | holdPassBar, passTurn | CORE, new |
| 24 | Undo, PR:141 | something to undo | takes back last act | 12-02 | n/a | tapping a just-tapped land | undoPhone, undoName | RECOVERY |
| 25 | Zoom in / out, GT:1549 | **web only** | zoom | 12-03 | n/a | pinch, double tap | rulesBoard, tableBottomBar | CORE on web |
| 26 | Back to your board / Show both boards whole, GT:1553 | not mulligan | recentres | 12-03 | n/a | double tap (partly) | tableBottomBar, turnHighlights | CORE |
| 27 | Middle-line handle, SplitPanes.tsx:96 | split board | drag; double tap for automatic | 12-25 | n/a | no | splitTable | CORE, new |
| 28 | Pills: waiting, coming up, recap | when they apply | open their sheet | 12-22 to 12-26 | n/a | no | waitingPill, comingUp | CORE, new |

## C. Card menus (46 rows)

### Big card view, FocusPanel (14)

| # | Label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | Main action, FP:186, 197, 212 | engine | cast, play or activate | 12-07 | is the engine action | card menu's first row | focusEngineActions, focusTapAbility | CORE |
| 2 | Up to 3 more engine actions, FP:188, 198, 214, 220 | engine | equip, crew, flashback… | 12-22 | same | card menu | focusEngineActions | CORE |
| 3 | Play / Discard for a hand card, FP:187, 190 | focused card in hand | move | 12-03 | yes | hand buttons | none found | Probably unreachable (see H) |
| 4 | Tap / Untap / Just tap, FP:200 | yours, battlefield | tap | 12-03 | attack and costs do | card menu; long press | focusTapAbility | RECOVERY |
| 5 | Counters, FP:206 | same | counters sheet | 12-03 | yes, resolve:4028 | card menu; By hand… | none found | RECOVERY |
| 6 | Cast (commander), FP:213 | engine off | to battlefield | 12-03 | yes | card menu | none found | RECOVERY |
| 7 | To hand, FP:221 | graveyard, exile | move | 12-03 | yes, resolve:3926 | Move to chips | none found | DUPLICATE of chips |
| 8 | To battlefield, FP:222 | graveyard, exile | move | 12-03 | yes | Move to chips | none found | DUPLICATE of chips |
| 9 | Look at the card under it, FP:231 | engine, hideaway | peek | 12-22 | n/a | card menu C23; tap the tucked card | hideawayLook | CORE, best home |
| 10 | More, FP:254 | yours, not hidden | card menu | 12-03 | n/a | ⋮ in hand | rulesBoard | CORE |
| 11 | By hand…, FP:275 | engine | by-hand sheet | 12-22 | n/a | card menu C31 | stateOnCards | RECOVERY |
| 12 | Read the other side, FP:322 | two faces | shows back | 12-25 | n/a | no | stateOnCards | CORE |
| 13 | Previous / next, FP:353, 356; swipe 135 | several in zone | browse | 12-03 | n/a | no | none found | CORE |
| 14 | Linked cards, holder, sources, FP:329–331 | when linked | opens that card | 12-22+ | n/a | no | hideawayLook, layeredLines | CORE |

### Card menu (19)

| # | Label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 15 | Engine rows, TS:130 (also Tap all, Sacrifice some…, Activate ×N, Put a trigger on the stack) | engine | rules actions | 12-04 | is the engine | FocusPanel shows the main ones | menuOrder, pilePrompt, rulesBoard | CORE |
| 16 | Phase in, TS:134 | phased out | returns it | 12-08 | yes, turn:245 | no | newStateUi | SUPERSEDED |
| 17 | Tap / Untap, TS:139 | battlefield | tap | 12-02 | yes | FocusPanel; long press | none found | DUPLICATE |
| 18 | Counters, TS:140 | battlefield | counters sheet | 12-02 | yes | FocusPanel | none found | DUPLICATE |
| 19 | Turn face down / up / up without paying, TS:142 | battlefield | flip | 12-02 | yes, live:351 | no | none found | SUPERSEDED |
| 20 | Transform, TS:144 | two faces | flip side | 12-02 | yes, live:4554 | no | none found by label | SUPERSEDED |
| 21 | Make a copy, TS:146 | battlefield | token copy | 12-02 | yes | not "Becomes a copy of…", which changes the card | none found | SUPERSEDED |
| 22 | Change art…, TS:148 | your token | art picker | 12-08 | n/a | the offer after making a token | tokenArt | CORE |
| 23 | Look at / Hide the card under it, TS:152 | hideaway | peek | 12-08 | n/a | FocusPanel C9 | hideawayLook (C9) | DUPLICATE |
| 24 | Phase out, TS:161 | engine | phase | 12-08 | yes, resolve:5671 | no | none found | SUPERSEDED |
| 25 | Attach to a card… / Unattach, TS:163, 165 | battlefield | attach | 12-02 | yes, resolve:4072 | drag (Aura, Equipment, Fortification) | none found | RECOVERY |
| 26 | Put onto the battlefield, or Play / Cast, TS:175, 176, 202, 203 | hand, command | skips the rules, or the normal play with engine off | 12-02 | yes | drop sheet D6 | menuOrder | RECOVERY |
| 27 | Put face down by hand, TS:178 | hand | morph, manifest | ~12-07 | yes: face-down cast, kw:353 | no | none found | SUPERSEDED |
| 28 | Exile face down by hand, TS:188 | hand | foretell | 12-07 | yes, foretell in live | no | none found | SUPERSEDED |
| 29 | Let me play it…, TS:208 (also 374, 385) | engine; exile or graveyard; not already allowed | grants permission | 12-13 | yes, resolve:5383 | zone browser | mayPlayBar | RECOVERY |
| 30 | Counters…, TS:212 | your card in exile | counters sheet | 12-22 | yes | By hand… counters | none found | DUPLICATE |
| 31 | By hand…, TS:213 (also 322) | engine | by-hand sheet | 12-22 | n/a | FocusPanel C11 | stateOnCards | DUPLICATE route |
| 32 | Turn face up, TS:219 | face down in exile | flip | 12-02 | yes | no | none found | RECOVERY |
| 33 | Move to chips, TS:222 | yours; current zone left out | up to 7 places | 12-02 | yes | drag to piles | mayPlayBar | RECOVERY |

### Counters and by-hand sheets for a card (11)

| # | Label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 34 | Counters sheet, TS:523 | from C5, C18, C30 | +1/+1, -1/-1, loyalty, charge, custom | 12-02 | yes | C37, A4 | none found by label | RECOVERY |
| 35 | Move it, BH:170–178 | not your card | destroy, exile, hand… | 12-22 | yes, resolve:3834, 3926 | no | byHandSheet | RECOVERY |
| 36 | Tap / Untap, BH:185 | not your card | tap | 12-22 | yes | no | byHandSheet, stateOnCards | RECOVERY |
| 37 | Counters, BH:189–201 | engine | +1/+1, -1/-1, shield, stun, time, custom | 12-22 | yes | C34 | byHandCoverage | DUPLICATE on your own cards |
| 38 | Control, BH:210, 211, 215 | battlefield | mine until end of turn, for good, to {name} | 12-22 | yes, resolve:4340 | no | byHandSheet | RECOVERY |
| 39 | Marks, BH:219–242 | engine | colour, type, name, player, number, class level | 12-22 | asked on entry; level at resolve:5928 | no | byHandCoverage | RECOVERY |
| 40 | Goaded, Suspected, Monstrous, Exerted, Saddled, Renowned, Ring-bearer, Solved, Harnessed, BH:244–252 | engine | on/off | 12-22; Ring and Solved 12-25 | mostly, kw:240–597 | no | byHandSheet | RECOVERY |
| 41 | Stop being a copy / Becomes a copy of…, BH:256, 257 | battlefield | copy | 12-22 | yes | no | none found by label | RECOVERY |
| 42 | Effects to end, BH:270, 273 | effects on it | ends one | 12-22 | yes, at cleanup | no | byHandSheet | RECOVERY |
| 43 | Put a trigger on the stack, BH:282 | engine | ability picker (RP:1295) | 12-04 | yes | C15 | byHandSheet, rulesBoard | RECOVERY; two routes |
| 44 | Reveal it, BH:285 | yours, hand or library | shows it | 12-22 | yes | no | byHandCoverage | RECOVERY |

### Commander and list view (2)

| # | Label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 45 | Commander slot, GT:1990 | commander in zone | tap or long press opens it; drag plays | 12-02 | n/a | zone rail | commanderMovePhone | CORE |
| 46 | List rows, BoardList.tsx:152; zones 130; back 120 | list on | tap acts, long press reads | 12-24 | n/a | same as the board | boardList | CORE |

## D. Gestures, player, zones, log (47 rows)

| # | Gesture or label, line | Condition | Does | Added | Engine does it? | Also at | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | Tap a permanent, GT:667 | engine | picks for combat or a question, else opens it | 12-07 | n/a | list view | rulesBoard, combatPick | CORE |
| 2 | Tap a basic or piled land, GT:693 | engine | taps for mana; again undoes | 12-24 | is the engine | long press opens it | pileOnBoard | CORE, new |
| 3 | Long press a permanent, GT:679 | engine | yours: {T} picker or tap; theirs: opens | 12-04 | n/a | Tap button | focusTapAbility | CORE; hidden |
| 4 | Tap = tap/untap, long press = open | engine off | reverse of D1 and D3 | 12-02 | n/a | no | tableBottomBar | CORE |
| 5 | Drag on the battlefield | yours | rearrange; attach | 12-02 | n/a | Attach row | none found | CORE |
| 6 | Drop from hand: Cast…, Put it there without casting, Cancel, GT:1232–1237 | engine | asks | 12-09 | first option is | Cast button | tableBottomBar | CORE |
| 7 | Drag to a pile | yours | moves it | 12-02 | yes | Move to chips | tableBottomBar | RECOVERY |
| 8 | Pan, pinch, double tap, TableCamera.tsx:215+ | always | camera | 12-02 | n/a | zoom buttons on web | none found | CORE |
| 9 | Tap in hand, HandFan.tsx:122 | not mulligan | lifts card | 12-09 | n/a | no | handFan | CORE |
| 10 | Long press in hand, HandFan.tsx:156 | same | card menu | 12-09 | n/a | ⋮ | handFan | DUPLICATE shortcut; harmless |
| 11 | Tap a stack item, RP:590 | engine | shows card | 12-04 | n/a | event line | rulesBoard | CORE |
| 12 | Move up / down, RP:605, 606 | 2+ items | reorder | 12-04 | trigger order is asked | no | none found | RECOVERY |
| 13 | Remove, RP:609 | stack item | takes it off | 12-04 | counterspells do | no | sheetsSpanish | RECOVERY |
| 14 | By hand… (item), RP:610, BH:403 | stack item | targets, controller | 12-22 | normally | no | byHandSheet | RECOVERY |
| 15 | Put something on the stack…, RP:614 | engine | free-text item | 12-22 | no | C43 is for a card's ability | byHandSheet | RECOVERY |
| 16 | Tap a player's box, PR:101 | 2+ players | watch; again for details | 12-08 | n/a | their name on the line | splitTable, turnHighlights | CORE |
| 17 | Your life: life ±1/±5, poison ±1, GT:1302 | always | changes them | 12-02 | yes | life and poison again in D20 | none found | RECOVERY |
| 18 | Counters and effects…, GT:1221 | in life sheet | badge sheet | 12-08 | n/a | D19, same component | none found | DUPLICATE |
| 19 | Tap your badges, PlayerBadges.tsx:49 | you have badges | badge sheet, counter ± | 12-08 | yes | D18; counters in D21 | newStateUi | CORE |
| 20 | By hand… (player): life, poison, GT:1222, PR:213, BH:322 | engine | any player | 12-22 | yes | D17 for you | byHandSheet | RECOVERY; for others, the only place |
| 21 | Energy, experience, rad, ticket, custom; Monarch, Initiative, City's blessing, Ring, dungeon, BH:326–348 | engine | sets them | 12-22 | yes, kw:334, 335, 725 | counters in D19 | byHandSheet | RECOVERY |
| 22 | Extra turn, add or remove a combat, skips next…, BH:354–361 | engine | turn structure | 12-22 | yes, resolve:5515, 5522 | no | byHandSheet | RECOVERY |
| 23 | Player effects ×, Ask again, BH:366, 370 | when present | end effect; forget order | 12-22 | normally | no | byHandCoverage | RECOVERY |
| 24 | Commander tax, BH:376 | commander | ± | 12-22 | yes, counted on cast | no | none found | RECOVERY |
| 25 | Reveal my hand; Show my hand to; Stop showing, BH:383–393 | yours | reveal | 12-22 | yes, by effects | no | byHandSheet, handShownPhone | CORE |
| 26 | Look at their board, PR:211 | opponent | camera | 12-08 | n/a | first tap on their box | tableBottomBar, turnHighlights | DUPLICATE |
| 27 | Exile the top card of X's library, PR:212 | engine | sheet | 12-13 | yes, resolve:5320 | own version D37 | zoneActions | RECOVERY |
| 28 | Commander damage ±, GT:1225, PR:215 | commanders exist | set it | 12-04 | yes, combat | no | commanderDamageUi | RECOVERY |
| 29 | ⚔ button and tap to watch in OpponentStrip, OS:97, 90 | needs `dispatch` / `onWatch` | damage; watch | 12-04 | n/a | D28, D26 | commanderDamageUi, turnHighlights, sheetsSpanish | DEAD in the app |
| 30 | Away player: Keep, Pass X's turn, Pass for X, Let the engine answer, Take back cast, AwaySeatBar.tsx:57 | table game, host or stand-in | acts for them | 12-22 | n/a | no | awaySeatBar | RECOVERY |
| 31 | Zone rail, ZoneRail.tsx:28; name toggles it, GT:1531 | their board | opens graveyard, exile, commander, revealed top | 12-25 | n/a | details sheet | splitTable, turnHighlights | CORE |
| 32 | Library: Look at the top card: X, GT:1192 | allowed | reads it | 12-22 | n/a | no | libraryTopPhone | CORE |
| 33 | Library: Cast / Play from top, GT:1196 | a card allows it | engine action | 12-08 | is the engine | may-play bar | libraryTopPhone | CORE |
| 34 | Draw 1, Draw…, GT:1198, 1199 | cards left | draw | 12-02 | yes, resolve:3669 | B8 | tableBottomBar | RECOVERY |
| 35 | Look at the top…, GT:1200; sorting at TS:470 | same | top N to top, bottom, hand, graveyard, exile | 12-02 | yes, resolve:4579 | no | commanderMovePhone | RECOVERY |
| 36 | Search; Shuffle; Mill…, GT:1201–1203 | same | by hand | 12-02 | yes, resolve:4913, 1644, 3670 | shuffle also in E5 | none found by label | RECOVERY |
| 37 | Exile the top card…, GT:1204 | engine | sheet | 12-13 | yes, resolve:5320 | D27 for others | zoneActions | RECOVERY |
| 38 | Play with the top card revealed / Stop, GT:1206 | always | toggle | 12-02 | yes, live:2524 | no | councilB04 | SUPERSEDED |
| 39 | Zone browser: filter, Read it, TS:263, 320 | graveyard, exile, library | browse | 12-02; Read it 12-25 | n/a | no | handShownPhone, libraryTopPhone | CORE |
| 40 | Zone browser: engine actions, By hand…, Let me play it…, move chips, TS:315–385 | yours | acts | 12-02 to 12-22 | yes | C15, C29, C31, C33 | mayPlayBar | RECOVERY; a third copy of the card menu |
| 41 | Zone browser: linked card, TS:357 | linked | opens holder | 12-22+ | n/a | C14 | hideawayLook | CORE |
| 42 | Tap the event line, EventLine.tsx:125 | engine | answer, recap, combat or card | 12-25 | n/a | Answer button | eventLine | CORE, new |
| 43 | Event line buttons Stack / Combat / Log, EventLine.tsx:271, 274 | when they apply | open sheets | 12-25 | n/a | A5, A10 | eventLine, combatSeen | CORE |
| 44 | Long press on event line or log line, TS:849 | always | This was wrong | 12-27 | n/a | A12 | reportSheet | RECOVERY, new |
| 45 | Log: Combat / whole log, TS:836, 837 | after combat | filter | 12-25 | n/a | event line Combat | none found | CORE |
| 46 | Log: tap a reveal, TS:844 | a reveal | reopens it | 12-22 | n/a | no | revealSheet | CORE |
| 47 | Copy game state, TS:838 | solo, engine | clipboard | 12-12 | n/a | same purpose as A11, A12 | aiWatchdog | DUPLICATE; developer tool |

**Concede** is only in the ••• menu, not on the player sheet.

## E. Other sheets (21 rows)

Every `SheetState` kind (GT:177–209) is set at least once, so **none is dead**.

| # | Sheet, line | Condition | Does | Added | Engine does it? | Opened from | Tests | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | Tokens, TS:607 | always | presets, search, make one | 12-02 | yes, resolve:4094 | A3 | sheetsSpanish | RECOVERY |
| 2 | Token art, TS:713 | own token | choose art | 12-08; memory 12-27 | n/a | C22, offer | tokenArt, tokenArtMemory | CORE |
| 3 | Dice, TS:798 | always | roll, coin | 12-02 | partly | A9 | sheetsSpanish | CORE |
| 4 | Number, TS:490 | after Draw…, Look…, Mill… | asks how many | 12-02 | n/a | D34–36 | none found | CORE |
| 5 | Shuffle prompt, GT:1244 | a search moved a card | Shuffle / Not now | ~12-02 | yes, for engine searches | library search | none found | RECOVERY |
| 6 | New game confirm, GT:1283 | solo | confirm | 12-24 | n/a | A14 | tableBottomBar | CORE |
| 7 | Concede confirm, GT:1288 | A17 | confirm | 12-10 | n/a | A17 | councilB14 | CORE |
| 8 | Engine off confirm, GT:1276 | A15 | confirm | 12-22 | n/a | A15 | none found by label | RECOVERY |
| 9 | Modify creatures, RP:1200 | engine | many at once | 12-07 | yes | A4 | modifySheet | RECOVERY |
| 10 | Coming up, ComingUp.tsx:20 | delayed effects | list | 12-22 | n/a | pill | comingUp, dec22Galadriel | CORE |
| 11 | Combat panel, CombatPanel.tsx:50 | combat | rows; fold; close | 12-04; close 12-26 | n/a | event line | combatClose, soloCombat | CORE |
| 12 | Combat pick bar, CombatPickBar.tsx:26 | attack or block | pick, None | 12-24 | is the engine | list view | combatPick | CORE |
| 13 | Mulligan bar, GT:2018 | mulligan | Mulligan / Keep / Confirm | 12-02 | n/a | no | rulesBoard, tableBottomBar | CORE |
| 14 | Count prompt, RP:1273 | Activate ×N, Sacrifice some | how many | 12-04 | n/a | C15 | pilePrompt | CORE |
| 15 | Pay sheet, RP:955 | casting | Auto, or choose | 12-04 | is the engine | cast | xCosts | CORE |
| 16 | Question prompt, RP:1439 | engine asks | answer, choose for me, by hand, see on table | 12-04 | is the engine | Answer | questionPictures | CORE |
| 17 | Report, ReportSheet.tsx:36 | A12 | reason, note, save, share list | 12-27 | n/a | A12, D44 | reportSheet | RECOVERY, new |
| 18 | Commander move, CommanderMove.tsx:83 | commander would leave | command zone instead? | 12-25 | n/a | automatic | commanderMovePhone | CORE |
| 19 | Reveal, reveals.tsx:243 | something revealed | shows cards | 12-22 | n/a | notice, log | revealSheet | CORE |
| 20 | May-play bar, ninjutsu bar (MayPlayBar.tsx:27, NinjutsuBar.tsx:26) | castable now | opens the card | 12-13, 12-22 | n/a | zones, hand | mayPlayBar, ninjutsuPhone | CORE |
| 21 | Note, error and stuck banners, GT:1359 | engine note or failure | See card, OK, Try again | 12-04; 12-25 | n/a | automatic | tableStuck, soloWayForward | RECOVERY |

## F. Switches (12 rows)

| # | Key | Default | Toggled in | Branches on it | Added | Verdict |
|---|---|---|---|---|---|---|
| 1 | `labs_virtual_table` | off | app/labs.tsx:108 | PlaySoloButton, PodTableGames, useHome, pushDevice | 12-02 | CORE |
| 2 | `labs_rules_engine` | off | labs.tsx:150 | app/table/[deckId].tsx:124, live/[matchId].tsx:98 | 12-04 | CORE; big fork |
| 3 | `labs_ai_opponent` | off | labs.tsx:159 (needs 2) | [deckId].tsx:127, SoloLogEntry.tsx:45 | 12-12 | CORE |
| 4 | `labs_combat_damage_display` | calm | labs.tsx:186 | combatLook.tsx:22, BoardCard.tsx:94, 270, CombatPanel.tsx:65, PR:77 | 12-12 | Cut candidate: "classic" is the pre-12-12 look |
| 5 | `labs_board_show` | off | A7 | GT:538 | 12-26 | CORE, new |
| 6 | `labs_away_recap` | on | A8 | GT:542 | 12-26 | CORE, new |
| 7 | `labs_enabled` ("AI features") | off | Settings | services/labs/smartAi.ts, opponent picker | file 12-12 | CORE, app-wide |
| 8 | `table_board_as_list` | off | A6 | BoardList via boardView.ts | 12-24 | CORE |
| 9 | Game notifications | on | app/labs.tsx:118 | hooks/usePushToken.ts:47, pushDevice.ts:89 | 12-11 | CORE |
| 10 | Table invites | not checked | app/labs.tsx:130 | services/pushDevice.ts:39 | not dated | CORE |
| 11 | `REPORT_ENABLED` | constant `true` | nowhere | GT:1261 | 12-27 | Not a real switch; branch always taken |
| 12 | Split line position | automatic | the handle | useSplitLine | 12-25 | CORE |

- **Table switches:** all the Labs ones are read by code.
- **Not about the table:** frame_experiment, new_stats, killed_by, new_setup, seat_claims. The remaining services/labs files (recapFixes, roast, statsReport, rulesCheck, debateFix, evidence) are other features.
- **Outdated Labs text:** "Virtual table" says "no rules engine. Nothing is saved or shared yet", and "Rules engine" says "Solo games on this device".

## G. Added in the last 7 days (6 rows; about 166 commits)

| Date | New, do not mistake for old |
|---|---|
| 12-27 | This was wrong; the five pass choices as a list; Hold before the turn ends; token art memory and offer; "what you are passing on" line; damage spark; reveals grouped by player |
| 12-26 | Board show modes; away recap; Hold when I could answer; combat close; hand sorted by mana value |
| 12-25 | Split table, small boards and handle; event line; commander move question; Ring-bearer, Solved, Harnessed; engine back on; Read the other side |
| 12-24 | Board as list; Pass this turn; picking attackers and blockers on the table; one-tap lands; debug log; New game confirm; waiting pill |
| 12-22 | All By hand sheets; engine off; away-player bar; Coming up; ninjutsu bar; reveal sheet; resolve one by one |
| Side effect | The 12-22 to 12-25 work left older controls beside their replacements (C23, C30, D18, D29, RulesBar) |

## H. Dead code

**How checked:** import scan of every file in components/table, use scan of every export, and a literal plus template-prefix scan of all 2,676 `table` locale keys.

| Item | Evidence |
|---|---|
| Files nothing imports | **None** |
| `RulesBar`, RP:88–162 | Not rendered by the app since 4bd58a06 (12-24). Only tests: holdPassBar, turnButtons, waitingIndicators, pass3Phone, oldSave |
| `BarButton`, RP:397 | No use left once RulesBar goes |
| 8 styles used only by RulesBar | undo, barText, barTextStacked, step, bar, barRow, barStacked, barPool |
| 14 locale keys used only by RulesBar | `hold.you`, `youAll`, `youCould`, `youEnd`, `youEndOnce`, `others`; `rulesBar.empty`, `cmdr`, `waitAnswer`, `stack`, `onStack`, `yourPriority`, `asking`, `waitPass` |
| OpponentStrip ⚔ sheet and watch tap, OS:90, 97 and the last `<Sheet>` | Its only app caller, PR:210, passes neither `dispatch` nor `onWatch` |
| FocusPanel's hand branch, FP:184–191 | **Probable.** Hand taps lift and long presses open the card menu; I found no direct opener. It could still show if a focused card moves to hand. Verify first |
| `TurnLabel` `noStep` prop, TurnLabel.tsx:87 | No caller passes it |
| Exports used only by tests | `combatPanelLines` CombatPanel.tsx:29; `sickCreatures` combatMarks.ts:83; `ruleHasWords` playerStatus.ts:82; `chosenKeyShown` playerStatus.ts:251; `removeReport` faultReport.ts:190 |
| Export nobody uses | `BADGE_STEPS` badgeScale.ts:6 |
| Unused styles | `hand` GT:2346; `costMath` RP:2131 |
| 19 unreferenced locale keys | `tokenArt.title`; `hold.button`, `buttonOn`, `label`, `labelOn`; `players.backToMine`; `hand.play`; `mayPlay.sheetTitle`, `sheetSub`, `exileFaceTitle`, `exileLetTitle`; `attach.theirOwn`, `onPlayer`; `pending.whenOther`; `show.hits`, `hitsYou`; `resolvePay.life`; `stackSheet.show`; `sc.one` |
| `SheetState` kinds never set | **None** |
| Table Labs switches never read | **None** |

**The five groups you asked for:**

| Group | Keys | Unreferenced |
|---|---|---|
| menu | 14 | 0 |
| card | 53 | 0 |
| byHand | 140 | 0 (13 built by template) |
| bar | 35 | 0 |
| show | 103 | 2 (`show.hits`, `show.hitsYou`) |

**Limits of the check:** template matching is generous, so a few more keys may be dead. Test-only hooks (`setReportStore`, `setLogStore` and similar) are in use by tests and not listed.

## I. Words that do not say what happens

| Label today | Problem | Plainer label |
|---|---|---|
| More (•••) | Same word as the card's More | Game menu |
| More (on a card) | Same | All actions for this card |
| By hand… (card) | Three sheets share the name | Fix this card… |
| By hand… (player) | Same | Fix this player… |
| By hand… (stack item) | Same | Change targets or controller… |
| Modify creatures… | Vague | Change many creatures at once… |
| Counters / Counters… / Counters and effects… | Three names, two sheets | "Counters" for a card; "My counters and effects" for a player |
| Board show: … | "Show" is unclear | Animations: off / only what stops me / everything |
| Recap when I come back / No recap… | Says what a tap will do, while Board show says what is on | Recap when I come back: on / off |
| This was wrong | Unclear what follows | Report a rules mistake |
| Game log for debugging | Sits beside Game log | Share a technical log |
| Copy game state | Technical | Copy the game for a bug report |
| Leave the table / End the game… / Concede… | Easy to confuse | Leave (come back later) / End for everyone… / Give up… |
| Just tap | Why "just"? | Tap without using its ability |
| Put onto the battlefield / Put it there without casting / To battlefield | One idea, three names | Put onto the battlefield without casting |
| Make a copy / Becomes a copy of… | Opposite effects | Create a token copy / Turn into a copy of… |
| Put face down by hand; Exile face down by hand | Reason hidden in the hint | Put face down (morph, manifest) / Exile face down (foretell) |
| Ask me (button) | Its option is "Stop when I could respond" | Use one wording for both |
| Hints "scry, surveil", "tutor", GT:1200, 1201 | Hard-coded English, player jargon | Move to locale files; "find a card" |

## Totals

| Where | Count |
|---|---|
| ••• menu, in code | 19 |
| ••• menu, solo, engine off | 9 |
| ••• menu, solo alone, engine on | 12 |
| ••• menu, solo vs computer, engine on | 15 |
| ••• menu, table game host, engine on | 15 |
| ••• menu, screens under 350px | +1 |
| Card, big view (your creature, engine on) | about 4–8 buttons |
| Card, card menu (same) | about 8 rows plus 5–6 move chips |
| Card, its By hand sheet | roughly 25–30 controls (estimate) |
| **Table rows, A–F** | **19 + 28 + 46 + 47 + 21 + 12 = 173** |

The menu counts assume every condition holds (Labs AI on and a debug log exists, still in the game). They were counted from the code, not on a device.

## Top 10 to cut or merge

| # | Candidate | Evidence |
|---|---|---|
| 1 | Delete `RulesBar`, `BarButton`, 8 styles and 14 keys | Not rendered since 12-24; five test files need moving to the live components first |
| 2 | Delete the OpponentStrip ⚔ sheet and watch tap | PR:210 never passes the props; both exist elsewhere on the same sheet |
| 3 | Remove "Combat damage display: classic" | Keeps the pre-12-12 look alive in 4 components; only combatLayers names it |
| 4 | Drop "Look at the card under it" from the card menu | Same peek is one tap earlier at FP:231 |
| 5 | Drop "Counters…" for exiled cards | By hand… already offers counters in exile (BH:189–201) |
| 6 | Merge the counter tools | One card's counters can be changed from Counters, By hand… and Modify creatures… |
| 7 | One route to By hand… | FP:275 and TS:213 open the same sheet, one step apart |
| 8 | Move face down, transform, phase out, make a copy and both "by hand" hand rows into By hand… | The engine does all of them; most have no test naming the label. Keep them reachable with the engine off, where By hand… is not shown |
| 9 | Hide "Untap all" and "Discard at random" while the engine is on | turn:252 and resolve:3735 do both; both are still needed with it off |
| 10 | Put "This was wrong", "Game log for debugging" and "Copy game state" in one place | Three ways to send a problem, in two menus |

**Do not cut, even if rarely used:** Undo, engine off/on, Move to chips, Remove from the stack, player By hand…, and the away-player bar. They are the ways out when a game is stuck or wrong.
