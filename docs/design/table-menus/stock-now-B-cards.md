# Stock now, part B: cards, hand, zones, players, by-hand, log (2026-12-28)

Read from the code at HEAD (cec9342f). Nothing was run and nothing was seen on a phone.

**Files.** GT GoldfishTable · FP FocusPanel · TS TableSheets · BH ByHandSheet · RP RulesPanel · PR PlayersRow · PB PlayerBadges · CD CommanderDamage · OS OpponentStrip · OG OpponentGlance · ZR ZoneRail · HF HandFan · BL BoardList · RS ReportSheet · RV reveals · CM CommanderMove · MP MayPlayBar · LC LinkedCards · DL DragLayer · SP SplitPanes, all `components/table/*.tsx`. Also UR `hooks/useRulesEngine.ts`, CA `components/decks/CardArtPicker.tsx`, DS `components/decks/DecklistSection.tsx`.

**Reading the table**
- *Engine* = the rules engine is on. *Yours* = the card is in one of your zones.
- *Taps* are counted from the idle table on a portrait phone, hand closed, other board shown but its zones shut. In landscape your piles are always visible (GT:1225, 2197), so everything behind "Zones" costs one tap less.
- *How often*: every frequency is my guess, marked (guess), unless a source is named. "RECOVERY-ONLY (BH:2)" means the file's own header says it is for what the engine missed.
- *Status* compares with STOCK-2026-12-27.md; C4 means row 4 of section C there. SAME means the same control and effect; line numbers moved.
- "Below the fold" is judged by row count only. The card menu also starts with a large picture (TS:122), so its rows start low on a small phone.

## 1. A card on the battlefield

| Label or gesture | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| Tap a permanent | GT:941 | board | 1 | engine; yours or theirs | opens the card panel | EVERY TURN (guess) | list row | SAME D1 |
| Tap a permanent (picking) | GT:935, 928 | board | 1 | engine; attackers, blockers or a question open | picks it | MOST TURNS (guess) | list row; question sheet | SAME D1 |
| Tap a basic or piled land | GT:972, 2062 | board | 1 | engine; yours; no size plus counters; not a piled token; panel closed | adds its mana; asks if several abilities; otherwise plain tap | EVERY TURN (guess) | Mana sheet; TapPicker | SAME D2 |
| Tap that land again | GT:981 | board | 1 | nothing happened since | undoes the mana; otherwise just untaps | SOME GAMES (guess) | Undo | SAME D2 |
| Tap any other card of yours, panel open | GT:979 | board | 1 | engine; panel open | shows that card in the panel | MOST TURNS (guess) | previous / next | SAME |
| Long press your permanent | GT:955 | board | 1 +hold (350 ms) | engine | with a {T} ability: "Tap {{name}}" picker; without, or already tapped: toggles tap | SOME GAMES (guess) | panel Tap | SAME D3 |
| Long press their permanent | GT:960 | board | 1 +hold | engine | opens the panel, as a tap does | RARE (guess) | tap | SAME D3 |
| Long press a basic or piled land | GT:2082 | board | 1 +hold | engine; yours | opens the panel | RARE; "nobody needs to read it" (GT:964) | none | SAME |
| Tap your permanent | GT:644 | board | 1 | engine off | taps or untaps it | EVERY TURN (guess) | panel Tap; card menu Tap | SAME D4 |
| Long press your permanent | GT:1283 | board | 1 +hold | engine off | opens the panel | MOST TURNS (guess) | none | SAME D4 |
| Tap or long press theirs | GT:2082 | board | 1 | engine off | opens the panel | MOST TURNS (guess) | none | SAME |
| Tap or long press a phased-out card | GT:2082 | board | 1 | in "Phased out" | runs the long-press action: engine on and yours, that taps it or opens the picker, and does not open it | RARE (guess) | none | SAME; not in old list |
| Drag your permanent | GT:606 | board | 1 +drag; **2 +drag in a game with a split table** (tap the padlock first) | yours; not held by a combat or question | moves it along the rows; detaches an attached card | RARE (guess) | none | CHANGED: the board starts locked (padlock.ts:15, boardLock.ts:2); locked, the drag moves the view (DL:295) |
| Drag an Aura, Equipment or Fortification onto a card | GT:587 | board | 1 +drag (2 when locked) | yours | attaches by hand, no cost | RARE with engine; MOST TURNS without (guess) | Attach to a card… | CHANGED: same lock |
| Drag your permanent to a pile, the hand or the commander slot | GT:570 | board, zones | 1 +drag (2 when locked) | yours | moves it there at once | RECOVERY-ONLY with engine (guess) | Move to chips | CHANGED: same lock |
| Double tap | TableCamera.tsx:365 | table | 2 quick taps | always | zooms 2.5× or back to the whole board; there is no double-tap action on a card itself | MOST TURNS (guess) | crosshair button | SAME D8 |
| Tap a card attached to another | GT:2078 | board | 1 | attached | as any card; opens if not yours | SOME GAMES (guess) | none | SAME |
| Tap the card tucked under a permanent | GT:949, 2066 | board | 1 | hideaway | you control it: hidden card large; otherwise the permanent's panel | RARE (guess) | Look at the hidden card | SAME C9 |
| Tap a token group (×N) | GT:2082, UR:1079 | board | 1 | engine; identical tokens | opens the first of them. Tap and Counters act on that one only | MOST TURNS for token decks (guess) | none | SAME |
| Just tap | RP:676 | tap picker | 1 +hold, then 1 | engine; {T} ability; untapped | taps, no ability | RARE (guess) | panel Just tap | SAME |
| each {T} ability | RP:677 | tap picker | 1 +hold, then 1 | same | activates it | MOST TURNS (guess) | panel main button | SAME |

Your board can be dragged freely only where there is no split: alone at the table (padlock.ts:20).

## 2. The big card view (card panel) and the large card

All panel buttons are 2 taps for a battlefield card.

| Label | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| main engine button: Activate / Use {T} ability / Mana | FP:219, GT:1788 | panel, gold | 2 | engine; yours; battlefield; has one | activates, opens the tap picker, or opens the Mana sheet | EVERY TURN (guess) | long press; card menu | SAME C1 |
| main engine button: Cast / Play land | FP:234 | panel, gold | 2 (commander) | engine; your commander | casts it | SOME GAMES (guess) | drag from the slot; card menu | CHANGED: with two or more ways usable now, opens the mana sheet with "How to cast it" (UR:1105) |
| up to 3 more engine actions | FP:221, focusActions.ts:73 | panel | 2 | engine; yours | Equip, Crew, level, Unlock, Turn face up…; grey with the reason | MOST TURNS (guess) | card menu | SAME C2 |
| up to 4 engine actions | FP:243, GT:1809 | panel | needs the card open in the panel | your graveyard or exile card | flashback, escape, a card you may play | SOME GAMES (guess) | zone browser | SAME |
| Tap / Untap / Just tap | FP:222 | panel | 2 | yours; battlefield | taps or untaps; "Just tap" when there is a main button | SOME GAMES (guess) | long press; card menu | SAME C4 |
| Counters | FP:229 | panel | 2 | yours; battlefield | counters sheet | SOME GAMES with engine; MOST TURNS without (guess) | card menu; By hand… | SAME C5 |
| Cast | FP:236 | panel | 2 | engine off; your commander | moves it to the battlefield | SOME GAMES (guess) | card menu; drag | SAME C6 |
| Play | FP:210 | panel | see note | engine off; hand card in the panel | moves it to the battlefield | not determined | hand button | SAME C3 |
| Discard | FP:213 | panel | see note | hand card in the panel | graveyard | not determined | hand button | SAME C3 |
| To hand | FP:244 | panel | needs the card open in the panel | yours; graveyard or exile | moves it | RECOVERY-ONLY with engine (guess) | Move to chips | SAME C7 |
| To battlefield | FP:245 | panel | same | same | moves it without casting | RECOVERY-ONLY (guess) | Move to chips | SAME C8 |
| Look at the hidden card | FP:254 | panel | 2 | engine; hideaway you may look at | shows it large | RARE (guess) | tucked card; card menu | SAME C9 |
| More | FP:277 | panel | 2 | yours; not hidden | card menu | SOME GAMES (guess) | ⋮ and long press in the open hand | SAME C10 |
| By hand… | FP:297 | panel | 2 | engine; any public card, anyone's | by-hand sheet | RECOVERY-ONLY (BH:2) | card menu; zone browser | SAME C11 |
| Tap the picture ("Read {{name}}") | FP:182 | panel | 2 | not a card hidden here but visible to you | opens the large card | MOST TURNS (guess) | Read it in zones | NEW |
| Read the other side / Back to this side | FP:344 | panel | 2 | two faces | shows the other face, nothing changes in the game | SOME GAMES (guess) | same row on the large card | SAME C12 |
| Previous card / Next card | FP:376, 379 | panel | 2 | several cards in that zone | steps | SOME GAMES (guess) | swipe; tap another card | SAME C13 |
| Swipe the picture | FP:137 | panel | 1 +swipe | same | steps | SOME GAMES (guess) | arrows | SAME C13 |
| underlined source name | FP:352, SourcedLines.tsx | panel text | 2 | a cause is a card on the table | opens that card here | RARE (guess) | none | SAME C14 |
| linked card thumbnail | FP:353, LC:29 | panel | 2 | engine; cards hidden under or exiled with it | shows it large | RARE (guess) | exile browser | SAME C14 |
| Hidden under / Exiled with {{name}} | FP:354, LC:73 | panel | needs the card open in the panel | a linked card in exile | opens the holder | RARE (guess) | zone browser link | SAME C14 |
| locked door of a Room | BoardCard.tsx:265 | panel picture | 2 | Room with a locked door | lifts the shade to read it; does not unlock | RARE (guess) | none | SAME; not in old list |
| ✕ Close, or a tap outside | FP:337, 122 | panel | 2 | panel open | closes; a tap on another card shows that one | EVERY TURN (guess) | each other | SAME |

**Hand cards in the panel.** No handler I read opens a hand card in the panel. The branch can still draw if the open card returns to your hand while the panel is open, or if a "Coming up" source is a hand card (GT:1449). Not verified by running.

**Graveyard, exile and library cards in the panel.** With the engine on, "Read it" opens the large card instead (GT:1469). The panel is reached there with the engine off, or through a link or "Coming up".

### The large card (CardPeek)

In: tap the panel picture (2 taps); "Read it" in a zone; a linked or tucked card; an event-line card; a stack item. Out: ✕, a tap beside it, or Android back. From the panel you return to the panel, because closing does not clear it (GT:1578, RP:599).

| Label | file:line | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| ✕ / tap beside | RP:599, 477 | 3 | open | closes | MOST TURNS (guess) | each other | SAME |
| Read the other side / Back to this side | RP:602 | 3 | two faces | turns the picture | SOME GAMES (guess) | panel | SAME; keeps the side you were on (NEW, GT:913) |
| linked card thumbnail | PeekStatus.tsx:33 | 3 | battlefield card with links | shows that one | RARE (guess) | panel | SAME |
| Hidden under / Exiled with {{name}} | PeekStatus.tsx:34 | 3 or more | card in exile | closes, opens the holder's panel | RARE (guess) | panel; zone browser | SAME |

The picture itself is CHANGED: nearly full screen on a phone (commit 9110c22c). With the engine off the large card also works (GT:912).

## 3. The card menu

Title: the card's name. From the battlefield it is tap, More, row: **3 taps**. From the hand: 3, or 2 +hold with the hand open. Rows are in code order.

| Label | file:line | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| every engine action | TS:129 | 3 | engine | casts, plays, activates | SOME GAMES (guess) | panel has the first ones | SAME C15 |
| Tap all / Untap all {{name}} | UR:1083, 1084 | 3 | token group of 2 or more | taps or untaps all of them | SOME GAMES (guess) | none | SAME C15 |
| Sacrifice some… | UR:1085 | 3, then 2 more | token group | asks how many | SOME GAMES (guess) | none | SAME C15 |
| Activate ×N | UR:1096 | 3, then 1–2 more | token group with an ability | activates several at once (Treasures) | SOME GAMES; MOST TURNS for Treasure decks (guess) | Mana sheet, for mana only | SAME C15 |
| Put a trigger on the stack | UR:1101 | 3 | engine; not hand or library | ability picker | RECOVERY-ONLY ("for anything the engine missed", UR:1101) | By hand… has the same row | SAME C15 |
| Phase in | TS:133 | needs the menu on a phased card; route not determined | phased out | brings it back | RECOVERY-ONLY (guess) | none | SAME C16 |
| Tap / Untap | TS:139 | 3 | battlefield | taps | RARE here (guess) | panel; long press | SAME C17 |
| Counters | TS:140 | 3 | battlefield | counters sheet | RARE here (guess) | panel | SAME C18 |
| Turn face down | TS:142 | 3 | face up | flips it | RECOVERY-ONLY with engine (guess) | none | SAME C19 |
| Turn face up without paying / Turn face up | TS:142 | 3 | face down | flips it free; second label with engine off | RECOVERY-ONLY with engine (guess) | engine row, with its cost | SAME C19 |
| Transform | TS:144 | 3 | two faces | turns it over | RECOVERY-ONLY with engine (guess) | none | SAME C20 |
| Make a copy | TS:146 | 3 | battlefield | makes a token copy | RECOVERY-ONLY with engine; SOME GAMES without (guess) | none | SAME C21 |
| Change art… | TS:147 | 3 | your token, face up, not a copy | token art picker | RARE (guess) | the offer line, 1 tap | SAME C22 |
| Look at / Hide the card under it | TS:152 | 3 | hideaway you control | shows it in the menu | RARE (guess) | panel; tucked card | SAME C23 |
| Phase out | TS:161 | 3 | engine | phases it out | RECOVERY-ONLY (guess) | none | SAME C24 |
| Attach to a card… | TS:165 | 3, then 1 | not attached; offered on **every** permanent | then tap the host | RECOVERY-ONLY with engine; SOME GAMES without (guess) | drag | SAME C25 |
| Unattach | TS:163 | 3 | attached | takes it off | RECOVERY-ONLY with engine (guess) | drag | SAME C25 |
| Put onto the battlefield | TS:175, 202 | 3 (commander: 3) | engine; hand or command | puts it there, not cast | RECOVERY-ONLY (guess) | drop sheet; Move to › Battlefield, same event | SAME C26 |
| Play / Cast | TS:176, 203 | 3 | engine off | moves it to the battlefield | EVERY TURN without engine, but better by the hand button (guess) | hand button; drag; panel | SAME C26 |
| Put face down by hand | TS:177 | 3 | hand | battlefield, face down | RECOVERY-ONLY with engine (guess) | none | SAME C27 |
| Exile face down by hand | TS:187 | 3 | hand | exile, face down | RECOVERY-ONLY with engine (guess) | none | SAME C28 |
| Let me play it… | TS:207 | needs the menu on that card | engine; exile or graveyard; not already allowed | duration sheet | RECOVERY-ONLY (guess) | zone browser, the usual way | SAME C29 |
| Counters… | TS:212 | same | your card in exile | counters sheet | RECOVERY-ONLY with engine (guess) | By hand… | SAME C30 |
| By hand… | TS:213 | 3 | engine | by-hand sheet | RECOVERY-ONLY (BH:2) | panel, one tap earlier | SAME C31 |
| Turn face up | TS:218 | needs the menu on that card | face down in exile | flips it | RARE (guess) | none | SAME C32 |
| Move to: Hand, Battlefield, Graveyard, Exile, Library top, Library bottom, Command zone (up to 7 chips) | TS:223 | 3 | yours; not while being cast; its own zone left out except Library; Command only for a commander | moves it at once (a commander is asked about) | RECOVERY-ONLY with engine; MOST TURNS without (guess) | drag to a pile; zone browser chips | SAME C33 |

An emblem opens its words only (TS:112). For another player's card outside the battlefield there are no move chips (TS:216).

**Change art** is only for tokens at the table. A real card's art is chosen in the deck (section 6).

## 4. A card in hand

| Label or gesture | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| Tap a card in the closed hand | GT:1044, 2564 | hand arc | 1 | not choosing cards for the bottom | opens the hand with it lifted | EVERY TURN (guess) | Zoom into your hand, then a card | SAME D9 |
| Long press in the closed hand | GT:2564 | hand arc | 1 +hold | same | same as a tap | RARE (guess) | tap | SAME |
| Hand · {{n}} (up arrow) | GT:2557 | above the arc | 1 | hand closed | opens the hand, nothing lifted | MOST TURNS (guess) | tap a card | SAME |
| Hand · {{n}} (down arrow) | GT:2545 | line under the table | 1 (hand open) | hand open | closes it | EVERY TURN (guess) | tap on the table | SAME |
| Tap on the table | HF:80 | table | 1 (hand open) | not on the opening hand | closes the hand | EVERY TURN (guess) | the line | SAME |
| Tap a card in the open hand | HF:122 | open hand | 2 | hand open | lifts it; again puts it down | EVERY TURN (guess) | none | SAME D9 |
| Long press in the open hand | HF:156 | open hand | 1 +hold after opening | hand open | card menu | RARE (guess) | ⋮ | SAME D10 |
| Cast / Cast {{name}} / Play land / Play as land / Ninjutsu | GT:1126, 2331 | bar | 2 | card lifted | casts or plays | EVERY TURN (guess) | drag; card menu | CHANGED: with two or more ways usable now, opens the mana sheet with "How to cast it" (UR:1105) |
| the same button, grey | GT:2331, 1257 | bar | 2 | can't be done now | says why in a line with OK | MOST TURNS (guess) | none | SAME; not in old list |
| Play | GT:1130 | bar | 2 | engine off | moves it to the battlefield | EVERY TURN (guess) | drag; card menu | SAME |
| ⋮ (More for this card) | GT:2337 | bar, icon only | 2 | card lifted | card menu | SOME GAMES (guess) | long press | SAME C10 |
| trash can (Discard) | GT:2341 | bar, **icon only, no question** | 2 | your hand card, not being cast | puts it in the graveyard | RECOVERY-ONLY or cleanup with engine; SOME GAMES without (guess) | Move to › Graveyard; drag to the pile | SAME; not separate in old list |
| Drag to the battlefield | GT:583 | hand | 1 +drag | not on the opening hand | engine: opens the drop question; off: puts it there | EVERY TURN (guess) | Cast | SAME D6. The padlock does not hold hand cards |
| each Cast or Play way | GT:1519 | "Cast {{name}}?" | 1 +drag, then 1 | engine | casts that way | EVERY TURN for players who drag (guess) | Cast | SAME D6 |
| Put it there without casting | GT:1522 | same | 1 +drag, then 1 | engine | puts it there | RECOVERY-ONLY ("to fix the engine", en.json dropCast) | Put onto the battlefield | SAME D6 |
| Cancel | GT:1523 | same | 1 +drag, then 1 | engine | nothing | RARE (guess) | ✕ | SAME D6 |
| Drag to Graveyard, Exile, Library | GT:570, 2284 | piles open by themselves while dragging | 1 +drag | yours | moves it at once; library means on top | SOME GAMES (guess) | chips | SAME D7 |
| card from elsewhere, beside your hand | HF:87, GT:563 | open hand | 2 | an effect lets you play it | lift, cast or drag like a hand card; no Discard | SOME GAMES (guess) | zone browser; the may-play bar | SAME E20 |
| your commander: tap or long press | GT:2409 | beside the hand | 1 | commander in the zone; hand closed | opens the panel | SOME GAMES (guess) | none | SAME C45 |
| your commander: drag | GT:583 | same | 1 +drag | same | the drop question, as from the hand | SOME GAMES (guess) | panel Cast | SAME C45 |

## 5. By-hand sheets

### For a card: "By hand: {{name}}" (open: 2 taps; a control: 3)

| Group and controls (count) | file:line | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Move it: Destroy, Graveyard, Exile, Owner's hand, Library top, Library bottom, Onto my battlefield (6) | BH:168 | 3 | not a card you own or control, public. Battlefield: the first six; elsewhere no Destroy, and Onto my battlefield | moves it | RECOVERY-ONLY (BH:2) | none for others' cards | SAME C35 |
| Tap / Untap (1) | BH:185 | 3 | same, battlefield | taps it | RECOVERY-ONLY (BH:2) | none | SAME C36 |
| Counters: +1/+1, -1/-1, shield, stun, and any it has: − and + (8) | BH:193 | 3 | battlefield | adds or removes | RECOVERY-ONLY (BH:2) | counters sheet | SAME C37 |
| time, and any it has: − and + (2) | BH:125, 193 | 5 through Zones › Exile › card › By hand… | in exile | suspend's counters | RECOVERY-ONLY; SOME GAMES for suspend decks (guess) | Counters… in the card menu | SAME C37 |
| Other kind (time, oil, ticket…) + Add (2) | BH:198 | 3, type, 1 | battlefield or exile | adds one of any kind | RECOVERY-ONLY (BH:2) | counters sheet | SAME C37 |
| Control: Mine until end of turn, Mine for good (2) | BH:208 | 3 | you don't control it; battlefield; not their face-down card | takes control | RECOVERY-ONLY (BH:2) | none | SAME C38 |
| Control: To {{name}} (one per other player) | BH:214 | 3 | battlefield | gives control | RECOVERY-ONLY (BH:2) | none | SAME C38 |
| Marks already set, each with × | BH:220 | 3 | has some | clears it | RECOVERY-ONLY (BH:2) | none | SAME C39 |
| Marks: Colour, Creature type, Card name, Player, Number, Card type, Land type (7) | BH:224 | 3, then 1 (colour, player) or type + Set | battlefield | records what was chosen | RECOVERY-ONLY (BH:2) | none | SAME C39 |
| Class level − and + (2) | BH:242 | 3 | a Class | sets the level | RECOVERY-ONLY (BH:2) | none | SAME C39 |
| Goaded by me, Suspected, Monstrous, Exerted, Saddled, Renowned (6) | BH:244 | 3 | battlefield | on or off | RECOVERY-ONLY (BH:2) | none | SAME C40 |
| Ring-bearer, Solved, Harnessed (up to 3) | BH:250 | 3 | a player has the Ring; a Case; an Infinity Stone | on or off | RECOVERY-ONLY (BH:2) | none | SAME C40 |
| Stop being a copy (1) | BH:256 | 3 | is a copy | ends it | RECOVERY-ONLY (BH:2) | none | SAME C41 |
| Becomes a copy of… (1, then up to 30 names) | BH:257 | 3, then 1; below the fold | battlefield | turns it into that card | RECOVERY-ONLY (BH:2) | none | SAME C41 |
| Effects to end, each with × | BH:269, 272 | 3; below the fold | has effects or delayed triggers | ends one | RECOVERY-ONLY (BH:2) | none | SAME C42 |
| Put a trigger on the stack (1) | BH:282 | 3; below the fold | not hand or library | ability picker | RECOVERY-ONLY (BH:2) | card menu | SAME C43 |
| Reveal it (1) | BH:285 | 4 from the hand (tap, ⋮, By hand…, row) | your hand or library card | shows everyone | SOME GAMES (guess) | Reveal my hand shows all | SAME C44 |

Ability picker (RP:1350): one row per triggered ability, one per activated ability, then a text box with "Put it on the stack". 4 taps in all. SAME.

**A card you own or control gets no "Move it" and no "Tap" here** (BH:140, 168, 183), on the idea that its own menu has them. Changing control does not move a card to the other side (game/core.ts:703). So for a creature you **stole**, the panel shows only By hand… (its `mine` is the side it lies on, FP:161) and By hand… treats it as yours. From this reading, nothing on the panel or its sheets can move it, and its non-{T} abilities have no button there. A long press still taps it. Found by reading only; not tested.

### For a player: "By hand: {{name}}"

Open: yourself 2 taps, an opponent 3. A control is one more: **3 for you, 4 for an opponent**. Nothing here has a condition unless stated.

| Group and controls (count) | file:line | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|
| Life −5, −, +, +5 (4) | BH:322 | always | changes life | RECOVERY-ONLY (BH:2) | your life sheet; none for an opponent | SAME D20 |
| Poison − and + (2) | BH:323 | always | changes it | RECOVERY-ONLY (BH:2) | your life sheet | SAME D20 |
| energy, experience, rad, ticket, and any they have: − and + (8) | BH:326 | always | changes them | RECOVERY-ONLY (BH:2) | badge sheet, yours only | SAME D21 |
| Other kind… + Add (2) | BH:330 | always | any counter | RECOVERY-ONLY (BH:2) | none | SAME D21 |
| Make the monarch, Give the initiative, City's blessing (3) | BH:336 | always | sets it; only the blessing can be switched off here | RECOVERY-ONLY (BH:2) | none | SAME D21 |
| Times the Ring tempted them − and + (2) | BH:340 | always | changes it, adds the emblem | RECOVERY-ONLY (BH:2) | none | SAME D21 |
| × Complete the dungeon (1) | BH:341 | in a dungeon | completes it | RECOVERY-ONLY (BH:2) | none | SAME D21 |
| Lost Mine of Phandelver, Dungeon of the Mad Mage, Tomb of Annihilation, Undercity (4, then Room + Venture) | BH:343 | always | puts them in a room | RECOVERY-ONLY (BH:2) | none | SAME D21 |
| Extra turn after this one, Add a combat this turn (2; One combat fewer when added) | BH:354 | always; below the fold | changes the turn order | RECOVERY-ONLY (BH:2) | none | SAME D22 |
| Skips their next…: Untap step, Upkeep, Draw step, Combat, Main phase, Turn (6) | BH:361 | always; below the fold | adds a skip | RECOVERY-ONLY (BH:2) | none | SAME D22 |
| × on an extra turn or a skip | BH:358, 363 | has some | removes it | RECOVERY-ONLY (BH:2) | none | SAME D22 |
| Effects to end ×; Ask again | BH:366, 370 | has some | ends it; forgets a remembered order | RECOVERY-ONLY (BH:2) | none | SAME D23 |
| Commander tax (times cast) − and + (2 per commander) | BH:376 | has a commander | changes the tax | RECOVERY-ONLY (BH:2) | none | SAME D24 |
| Reveal my hand (1) | BH:383 | you, with cards; **last in the sheet** | shows everyone | SOME GAMES (guess) | none | SAME D25 |
| Show my hand to: a name each (1 per opponent) | BH:387 | you | shows it to that player until stopped | RARE (guess) | none | SAME D25 |
| Stop showing my hand (1) | BH:393 | shown to someone | stops | RARE (guess) | tap the name again | SAME D25 |

### For a stack item

The stack list opens in 1 tap from the event line's "Stack {{n}} ›" when it shows, else 2 through ••• › Stack and history.

| Label (count) | file:line | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| tap an item | RP:625 | 2–3 | engine | reads its card | SOME GAMES (guess) | event line | SAME D11 |
| Move up, Move down (2) | RP:640 | 2–3 | two or more items | reorders | RECOVERY-ONLY (guess) | none | SAME D12 |
| Remove (1) | RP:644 | 2–3 | item | takes it off, **no question** | RECOVERY-ONLY ("it shouldn't be there") | none | SAME D13 |
| By hand… (1) | RP:645 | 2–3 | item | opens the sheet below | RECOVERY-ONLY (BH:2) | none | SAME D14 |
| Put something on the stack… (1) | RP:649 | 2–3 | engine | text box + Put it on the stack | RECOVERY-ONLY (BH:2) | Put a trigger… › Say what it does | SAME D15 |
| Targets: every player, every permanent, every other item (many) | BH:434 | 3–4 | item | picks targets | RECOVERY-ONLY (BH:2) | none | SAME D14 |
| Change the targets (1) | BH:438 | 4–5; below the fold on a full table | targets changed | saves | RECOVERY-ONLY (BH:2) | none | SAME D14 |
| Controller: To {{name}} (one per other player) | BH:441 | 3–4 | item | gives it to them | RECOVERY-ONLY (BH:2) | none | SAME D14 |

## 6. Counters, modify, tokens, art, dice and small questions

| Label (count) | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| +1/+1, -1/-1, loyalty, charge, and any it has: − and + (8) | TS:535 | counters sheet | 3 | your permanent, or your card in exile | changes them | SOME GAMES with engine; MOST TURNS without (guess) | By hand… (other four kinds) | SAME C34 |
| Other counter (e.g. time, oil) + Add (2) | TS:547 | same | 3, type, 1 | same | any kind | RARE (guess) | By hand… | SAME C34 |
| My creatures, All creatures, Choose… (3) | RP:1290 | Modify creatures | 3 through ••• | engine | whom | RECOVERY-ONLY (guess) | none | SAME E9 |
| one row per creature | RP:1294 | same | 4 | Choose… | picks | RECOVERY-ONLY (guess) | none | SAME E9 |
| Counters, +X/+Y, Keyword (3) | RP:1298 | same | 3 | engine | what | RECOVERY-ONLY (guess) | none | SAME E9 |
| 14 counter kinds; How many − + | RP:1304 | same | 3 | Counters | kind, number | RECOVERY-ONLY (guess) | counters sheet, one at a time | SAME E9 |
| Power − +, Toughness − + (4) | RP:1310 | same | 4 | +X/+Y | size | RECOVERY-ONLY (guess) | none | SAME E9 |
| 12 keywords | RP:1314 | same | 4 | Keyword | grants | RECOVERY-ONLY (guess) | none | SAME E9 |
| Until end of turn, Stays (like an Aura) (2) | RP:1317 | same | 4 | not Counters | how long | RECOVERY-ONLY (guess) | none | SAME E9 |
| Put … · {{n}} creatures (1) | RP:1321 | same | 3 at the least; below the fold | someone picked | does it | RECOVERY-ONLY (guess) | none | SAME E9 |
| ×1, ×2, ×3, ×4, ×5, ×10 (6) | TS:661 | Create token | 3 through ••• | always | how many | SOME GAMES with engine; MOST TURNS without (guess) | none | SAME E1 |
| Find a token, then a picture | TS:667, 679 | same | 3, type, 1 | always | makes it and closes | same | none | SAME E1 |
| Or make one: Name, Power, Toughness, W U B R G, Create (9) | TS:690 | same | 4 or more, below the fold once there are results | always | makes a plain token | RARE (guess) | none | SAME E1 |
| "{{name}} token · choose its art" | GT:1326 | line over your board, gone after about 6 s (RS:214) | 1 | a new token has art to choose | opens the art picker | RARE (guess) | Change art… | SAME |
| tap a printed token | TS:770 | token art | 2 from the offer; 4 from the card | own token | chooses it **and closes**; every such token shows it, this deck remembers | RARE (guess) | none | CHANGED: was light it, then "Use this art" |
| Plain card | TS:782 | same | 2 or 4 | same | no picture | RARE (guess) | none | CHANGED: same |
| Default art | TS:791 | same | 2 or 4 | differs from the app's own find | back to it | RARE (guess) | none | SAME |
| Art | DS:258 | card detail in the **deck screen**, not at the table | outside the table | deck's owner; not a two-faced card | opens the printings | RARE (guess) | none | not in old list |
| tap a printing | CA:125 | deck art picker | outside | same | saves it **and closes** | RARE (guess) | none | CHANGED: was light it, then a button |
| Also in my other decks | CA:137 | same, **under** the pictures | outside | printings found | must be ticked before the tap | RARE (guess) | none | not in old list |
| Default art | CA:142 | same | outside | one is chosen | back to the card's own | RARE (guess) | none | not in old list |
| Coin, d4, d6, d8, d10, d12, d20 (7) | TS:807 | Dice and coins | 3 through ••• | always | rolls, stays open | SOME GAMES (guess) | none | SAME E3 |
| − and +, 1 2 3 4 5 7 10, OK (up to 10) | TS:503, 512, 516 | number question | after Draw…, Look…, Mill… | those rows | how many | with its row | none | SAME E4 |
| − and +, All, Sacrifice / Activate {{n}} (4) | RP:1338 | token count | 4–5 | Sacrifice some…, Activate ×N | how many | SOME GAMES (guess) | none | SAME E14 |
| Shuffle / Not now (2) | GT:1531 | "Shuffle your library?" | by itself | a search by hand moved a card | shuffles, or not | with a search | library Shuffle | SAME E5 |
| Put it in the command zone instead / Leave it in the command zone | CM:103 | "Move {{names}}?" | by itself | a commander would go to a graveyard or library by hand | changes where it goes | SOME GAMES (guess) | none | SAME E18 |
| Move it anyway | CM:104 | same | same | same | goes on | RARE (guess) | none | SAME E18 |
| Cancel | CM:105 | same | same | same | nothing moves | RARE (guess) | ✕ | SAME E18 |
| reveal notice: tap | RV:185, 177 | by the feed | 1 | something was revealed | shows the cards | SOME GAMES (guess) | log line | SAME E19 |
| reveal notice: × | RV:189 | same | 1 | not folded | dismisses it | SOME GAMES (guess) | Done | SAME E19 |
| tap a revealed card | RV:263 | reveal sheet | 2 | open | shows it large in place | SOME GAMES (guess) | none | SAME E19 |
| Done | RV:268 | same | 2 | open | closes **and** dismisses the notice; ✕ only closes | SOME GAMES (guess) | notice × | SAME E19 |

## 7. Players

| Label or gesture | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| tap an opponent's box | PR:101 | top row | 1 | 2 or more players | their board large, their zones beside it | MOST TURNS (guess) | small board; their name | SAME D16 |
| tap it again | PR:101 | same | 2 | their zones are open | their details | SOME GAMES (guess); one-tap details is still an idea in SEE_AND_USE_COUNCIL.md:77 | none | SAME D16 |
| their name on the line | GT:1871 | split line | 1 | their board shown | opens or shuts their zones | SOME GAMES (guess) | their box | SAME D31 |
| rail: Graveyard, Exile (2) | ZR:64, 67 | rail | 2 | zones open | zone browser | SOME GAMES (guess) | details numbers; list | SAME D31 |
| rail: Commander | ZR:71 | rail | 2 | has one, at most 2 shown | reads it inside their details | SOME GAMES (guess) | details | SAME D31 |
| rail: Library | ZR:56 | rail | 2 | top card revealed; otherwise only a count | reads the top card | RARE (guess) | details | SAME D31 |
| small board of a third or fourth player | OG:122 | beside the shown board | 1 | 3 or 4 players | makes it the large board; while attacking, aims at them | MOST TURNS with 3 or more (guess) | their box, which also opens the zones | SAME |
| details: grave, exile numbers (2) | OS:119, 120 | their sheet | 3 | always | zone browser | RARE (guess) | rail, one tap less | SAME |
| details: commander, revealed top card, shown hand card | OS:126, 112, 141 | their sheet | 3 | when there | reads it in place, with Back (PR:205) | SOME GAMES (guess) | rail for the first two; **none for the hand** | SAME |
| details: their badges | OS:148, PB:49 | their sheet | 3 | has some | explains each, read only | RARE (guess) | none | SAME |
| Look at their board | PR:211 | their sheet | 3 | always | shuts the sheet, shows the board | RARE: usually already shown (guess) | their box, 1 tap | SAME D26 |
| Exile the top card of {{name}}'s library | PR:212 | their sheet | 3, then 1 of 6 choices (MP:60) | engine; still playing; library not empty | exiles it, maybe lets you play it | RECOVERY-ONLY ("cards the engine doesn't know") | none | SAME D27 |
| By hand… | PR:213 | their sheet | 3 | engine | section 5 | RECOVERY-ONLY (BH:2) | none | SAME D20 |
| Commander damage dealt to {{name}}: − and + (2 per commander) | PR:215, CD:66 | their sheet | 3; low in the sheet | enemy commanders exist | changes it | RECOVERY-ONLY with engine; MOST TURNS without (guess) | none | SAME D28 |
| your life | PR:126 | top row | 1 | always | "Life and poison" | RECOVERY-ONLY with engine; EVERY TURN without (guess) | none | SAME D17 |
| Life −5 −1 +1 +5; Poison −1 +1 (6) | GT:1625 | your sheet | 2 | always | changes them | same | By hand… (yours) | SAME D17 |
| Counters and effects… | GT:1507 | your sheet | 2 | always | badge sheet | RARE (guess) | your badges, 1 tap | SAME D18 |
| By hand… | GT:1508 | your sheet | 2 | engine | section 5 | RECOVERY-ONLY (BH:2) | none | SAME D20 |
| Commander damage you took: − and + (2 per commander) | GT:1512 | your sheet | 2 | enemy commanders exist | changes it | RECOVERY-ONLY with engine; MOST TURNS without (guess) | none | SAME D28 |
| your badges | PB:49 | under the players | 1 | you have some | badge sheet | SOME GAMES (guess) | Counters and effects… | SAME D19 |
| badge sheet: − and + per counter; +1 energy, experience, rad | PB:73, 86 | sheet | 2–3 | yours | changes them | RECOVERY-ONLY with engine (guess) | By hand… | SAME D19 |
| badge sheet: › | PB:78 | sheet | 2–3 | an emblem or a card | opens it | RARE (guess) | none | SAME; not in old list |

Undo, in the same row, belongs to part A.

## 8. Your zones

| Label or gesture | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| Zones | GT:2292 | bar, portrait | 1 | always | pops out Library, Graveyard, Exile | MOST TURNS (guess) | opens by itself during a drag | SAME |
| Library / Graveyard / Exile (3) | GT:2285–2287 | pop-out | 2 | open | opens that zone | MOST TURNS (guess) | none | SAME |
| Look at the top card: {{name}} | GT:1597 | library sheet | 3 | engine; you may see it | reads it | SOME GAMES (guess) | the picture on Zones | SAME D32 |
| Cast / Play land + name | GT:1599 | library sheet | 3 | engine; a card allows it | plays the top card | SOME GAMES (guess) | the hand group (when listed) | SAME D33 |
| Draw 1 | GT:1484 | library sheet, **gold** | 3 | cards left; not mulligan | draws | RECOVERY-ONLY with engine; EVERY TURN without (guess) | bar Draw (engine off, 1 tap) | SAME D34 |
| Draw… | GT:1485 | library sheet | 3, then 1–2 | same | draws N | RECOVERY-ONLY with engine; SOME GAMES without (guess) | none | SAME D34 |
| Look at the top… | GT:1486 | library sheet | 3, then 1–2 | same | shows the top N to sort | RECOVERY-ONLY with engine; SOME GAMES without (guess) | none | SAME D35 |
| — each card: ↑, Top, Bottom, Hand, Grave, Exile; Done | TS:466, 472, 480 | "Top {{n}} of your library" | 5 or more | open | sorts; nothing moves until Done | same | none | SAME D35 |
| Search | GT:1487 | library sheet | 3 | same | library as a zone browser, by name | RECOVERY-ONLY with engine; SOME GAMES without (guess) | none | SAME D36 |
| Shuffle | GT:1488 | library sheet | 3 | not mulligan | shuffles at once | RECOVERY-ONLY with engine (guess) | shuffle question | SAME D36 |
| Mill… | GT:1489 | library sheet | 3, then 1–2 | cards left | mills N | RECOVERY-ONLY with engine (guess) | none | SAME D36 |
| Exile the top card… | GT:1490 | library sheet | 3, then 1 of 6 | engine; cards left | exiles it, maybe lets you play it | RECOVERY-ONLY ("cards the engine doesn't know") | by hand for others in their details | SAME D37 |
| Play with the top card revealed / Stop playing with the top revealed | GT:1491 | library sheet | 3 | not mulligan | toggles | RECOVERY-ONLY with engine (guess) | none | SAME D38 |
| Filter by name | TS:326 | zone browser | 3 | library, or more than 12 cards | filters | SOME GAMES (guess) | none | SAME D39 |
| tap a card | TS:355 | zone browser | 3 | always | picks it, shows its rows below | MOST TURNS (guess) | none | SAME D39 |
| Read it | TS:320 | zone browser | 4 | you may see it | large card; engine off, the card panel | MOST TURNS (guess) | none | SAME D39 |
| engine actions | TS:315, 320 | zone browser | 4 | engine; not library | flashback, escape, a card you may play | SOME GAMES (guess) | may-play bar and hand group, for those they list | SAME D40 |
| Put a trigger on the stack | UR:1101 | zone browser | 4 | engine; your graveyard or exile | ability picker | RECOVERY-ONLY | By hand…, next row | SAME D40 |
| By hand… | TS:322 | zone browser | 4 | engine; not library; anyone's card | by-hand sheet | RECOVERY-ONLY (BH:2) | none for others' cards here | SAME D40 |
| Let me play it… | TS:375, 386 | zone browser | 4, then 1 of 4 (MP:83) | engine; exile or graveyard; not already allowed | permission for this turn, my next turn, or as long as it stays | RECOVERY-ONLY ("the engine doesn't know it") | card menu | SAME D40 |
| Hand, Battlefield, Graveyard, Exile, Library top, Library bottom, Command zone (up to 6) | TS:390 | zone browser | 4 | your zone; Command only for a commander | moves it, sheet stays open | RECOVERY-ONLY with engine; MOST TURNS without (guess) | card menu; panel; drag | SAME D40 |
| Hidden under / Exiled with {{name}} › | TS:359 | zone browser | 3 | linked | opens the holder | RARE (guess) | panel | SAME D41 |

Your command zone has no browser of its own: the slot beside the hand opens the card (GT:2409). The browser shows another player's command zone only from the list view (BL:129). In another player's zone the move chips are gone; Read it, engine rows, By hand… and Let me play it… stay (TS:367).

**Engine off, from Search:** "Read it" opens the card panel on the library card (GT:1469). The panel's arrows then follow the library's real order and it says "n of total" (FP:92–97, 330), though the browser sorts by name "so the order stays secret" (TS:281). Read from code, not run.

## 9. Log and "This was wrong"

| Label or gesture | file:line | Where | Taps | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|---|
| The last combat | TS:839, GT:906 | log | 2 (event line's "Log ›"), else 3 | engine; a combat to show | opens its rows | SOME GAMES (guess) | event line Combat | SAME D45 |
| Show the whole game | TS:840 | log | 2 | opened from one turn on | all lines | SOME GAMES (guess) | ••• Game log | SAME D45 |
| Copy game state | TS:841 | log | 3 | engine and a game on this phone | copies the position | RARE; "to send if the game misbehaves" | report; debug log | SAME D47 |
| tap an underlined line | TS:847 | log | 2–3 | the current reveal | shows its cards | RARE (guess) | reveal notice | SAME D46 |
| hold a line | TS:852 | log | 1–2 +hold | always | "This was wrong" about it | RECOVERY-ONLY (guess) | ••• This was wrong | SAME D44 |
| hold the event line | GT:1360, 1362 | event line | 1 +hold | it shows | the same, for the newest line | RECOVERY-ONLY (guess) | same | SAME D44 |
| Game log for debugging | GT:1546, 1246 | ••• menu, and a line over the table once a solo game is over | 2; 1 when over | solo recorder and the Labs computer opponent on | shares the file | RARE (guess) | Copy game state | SAME; it is not in the log sheet |
| a log line (3) | RS:111 | "This was wrong" | 3 | open | what was wrong; newest ticked | RECOVERY-ONLY (guess) | none | SAME E17 |
| Something earlier | RS:122 | same | 3 | more than 3 lines | shows 12 | RECOVERY-ONLY (guess) | hold that line in the log | SAME E17 |
| This shouldn't have happened, I wasn't asked, The wrong player chose, The text is wrong, Something else (5) | RS:129 | same | 3 | open | why; the first is set | RECOVERY-ONLY (guess) | none | SAME E17 |
| Add a note (optional) | RS:138 | same | 3 | open | text | RECOVERY-ONLY (guess) | none | SAME E17 |
| Save report | RS:140 | same | 3 | open | keeps it on this phone | RECOVERY-ONLY (guess) | none | SAME E17 |
| Your reports · {{n}} | RS:142 | same | 3 | has some; last row | the list | RARE (guess) | line after saving, 1 tap for about 5 s (RS:177) | SAME E17 |
| Share / Share again | RS:98 | list | 4 | per report | shares it | RARE (guess) | none | SAME E17 |
| Share the {{n}} new ones | RS:103 | list | 4 | 2 or more unshared | one file | RARE (guess) | none | SAME E17 |

There are no other log filters: no search, player or type filter.

## 10. The board as a list

Reached by ••• › Show the board as a list (2 taps), or in 1 tap by the button shown when a screen reader is on (GT:1293).

| Label or gesture | file:line | Taps in the list | When | Does | How often | Twin | Status |
|---|---|---|---|---|---|---|---|
| Cards | BL:120 | 1 | always | back to the table; remembered | RARE (guess) | ••• Show the table with cards | SAME C46 |
| Command zone / Graveyard / Exile · {{n}} (up to 3 per opponent) | BL:129 | 1 | an opponent's, not empty | zone browser | SOME GAMES (guess) | rail | SAME C46 |
| tap a row | BL:152 | 1 | engine | opens it, or picks it | EVERY TURN for list users (guess) | board tap | CHANGED: a pile also says how many are picked (BL:148) |
| tap one of your land rows | BL:152 | 1 | engine; **any** land row, not only basics and piles | mana, or the tap picker | EVERY TURN for list users (guess) | board tap | SAME |
| tap a row | BL:152 | 1 | engine off | toggles tap. The list has no owner check, so an opponent's row sends a tap too | EVERY TURN for list users (guess) | board tap | SAME; the outcome for theirs is not determined |
| hold a row | BL:152 | 1 +hold | always | opens the panel; **never taps**, unlike on the board | SOME GAMES (guess) | board tap | SAME C46 |

Your own zones have no buttons in the list.

## GONE since 12-27

| Old row | Now |
|---|---|
| "Use this art" at the table (part of E2) | Gone: a tap chooses. `tokenArt.use`, `useHint` and `title` left en.json; 9eb5ddf6 |
| "Use this art" in the deck picker | Gone the same way (CA:86) |
| 16 table words nothing read (H) | Gone in 3a94bcd1 and later: hold.button, buttonOn, label, labelOn; players.backToMine; hand.play; mayPlay.sheetTitle, sheetSub, exileFaceTitle, exileLetTitle; attach.theirOwn, onPlayer; pending.whenOther; show.hits, hitsYou; tokenArt.title |
| Unused styles `hand` and `costMath`, `BADGE_STEPS`, the `noStep` option (H) | Gone: no match in the code (3a94bcd1) |

No row of the old C and D is gone from the code.

**Still there, though dead or nearly dead**

| Item | Evidence |
|---|---|
| **RulesBar: still there** | RP:96. Drawn by no app file, only by 5 test files (holdPassBar, turnButtons, oldSave, pass3Phone, waitingIndicators) |
| `BarButton` | RP:421, used only inside RulesBar (RP:150, 151) |
| **OpponentStrip ⚔ sheet: still there** | OS:96–100 and 164–168. PR:210 is the only app caller and passes neither `dispatch` nor `onWatch` |
| **FocusPanel's hand branch: still there** | FP:205–215; no direct opener found (section 2) |
| Test-only exports | combatPanelLines, sickCreatures, ruleHasWords, chosenKeyShown, removeReport |
| Unread words | `stackSheet.show`, `resolvePay.life`, `sc.one` are still in en.json |

## Labels that mislead

**Fixed since 12-27:** none of the old section I labels in this part changed.

**Still there**

| Label | Why |
|---|---|
| More (••• and on a card) | One word, two menus. The ••• sheet even takes its title from the card's word (GT:1535) |
| By hand… (card, player, stack item) | Three different sheets, one name |
| Counters / Counters… / Counters and effects… | The first two open one sheet, the third is about you |
| Just tap | Doesn't say it skips the ability |
| Put onto the battlefield / Put it there without casting / To battlefield / Move to › Battlefield | One act, four names |
| Make a copy / Becomes a copy of… | A new token, against changing this card |
| Put face down by hand / Exile face down by hand | Hints "morph, manifest" and "foretell" are fixed English in code (TS:179, 189) |
| hints "scry, surveil", "tutor" | Fixed English in code (GT:1486, 1487); "Ragavan, Grenzo" and "Gonti" too (MP:61, 65) |
| This was wrong | Does not say it writes a report |
| Copy game state / Game log for debugging | Technical, and two ways to do nearly one thing |

**New, or not in the old list**

| Label | Why |
|---|---|
| Put a trigger on the stack, in **gold** | The first engine row is gold (TS:130, 321). For a card with no ability that row is the first, so a repair tool looks like the main action, above a second gold row (Tap, TS:139) |
| Draw 1, in gold | The library's main button (GT:1484) although the engine draws for you |
| trash can and ⋮ on a lifted card | No words on screen; the trash can discards at once |
| Play (engine off) | Moves the card, nothing is paid or cast |
| Look at the hidden card / Look at the card under it | One act, two names (panel, menu) |
| Grave / Graveyard | Two names for one zone (TS:411) |
| Attach to a card… | Offered on every permanent, creatures included |
| Default art | Table: what the app found. Deck: the card's own picture |
| Done (reveal) | Also dismisses the notice; ✕ does not |
| Drag cards here to play them | On an empty board; true for the hand, but the board itself starts locked |

## Totals

| Where | Count | How counted |
|---|---|---|
| Big card view, your creature, engine on | **4** with no ability: Tap, Counters, More, By hand… Up to **8** with a main ability and three others; 9 with a hideaway card | FP:216–278 |
| the same, controls that are not buttons in the button area | the picture, ✕, Previous and Next when there are several cards, Read the other side when two-faced | FP:312–384 |
| Card menu, the same creature | **8 rows + 5 move chips = 13**: Put a trigger on the stack, Tap, Counters, Turn face down, Make a copy, Phase out, Attach to a card…, By hand… A commander has 6 chips. Each ability adds a row; a token adds Change art… | TS:129–227 |
| A card's by-hand sheet, your creature, 2 players | **26**: counters 10, control 1, marks 7, toggles 6, copy 1, trigger 1. One more per extra player | BH:189–283 |
| the same, an opponent's creature, 2 players | **34**: move 6, tap 1, counters 10, control 2, marks 7, toggles 6, copy 1, trigger 1 | BH:168–283 |
| A player's by-hand sheet, opponent with one commander | **35**: life 4, poison 2, counters 10, designations 3, Ring 2, dungeons 4, turns 2, skips 6, tax 2 | BH:321–378 |
| the same, yourself, 2 players | **37**: plus Reveal my hand and one name. One more per extra player | BH:380 |
| Library sheet | **8** engine on, 7 engine off; plus Look at the top card and Cast / Play when a card allows it | GT:1482–1496 |

By-hand totals count every −, +, chip, box and button on opening, with no effects, marks or extra counters on the card or player.

## Not determined

- Whether a hand card is ever shown in the card panel in a real game.
- How a phased-out card's menu is reached with the engine on, so whether "Phase in" is reachable there.
- What happens when an opponent's row is tapped in the list with the engine off.
- The stolen-creature gap and the library order in the panel come from reading, not from playing.
- What fits on a real screen before scrolling.
