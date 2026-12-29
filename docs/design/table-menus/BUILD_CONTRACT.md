# Table menus: the build contract (2026-12-29)

For the builder session ("menus-build"). The designer (the session that made the board) judges fidelity; the lead gates
and ships. The owner's answer, as the lead relayed it: "yes to the map": all ten changes, no exception named. The board:
https://claude.ai/artifact/9j4NVkUEHNYyNK7hZ9EGR2 (source `docs/design/table-menus/src/build.mjs` on
`claude/stats-menus-design-7da71f`). Where it was read from: `stock-now-A-bars.md`, `stock-now-B-cards.md` (same folder).

## Rules for all ten

1. **Start from develop after `claude/table-words-7da71f` has landed.** That branch renames labels (By hand… → Fix this
   card… / Fix this player… / Change targets or controller…; This was wrong → Report a rules mistake; Stack and history →
   The stack; and more). The words below are the words AFTER it. Do not rename anything this contract does not name.
2. **With the rules engine off, every menu and sheet stays exactly as it is today**, unless a step says otherwise. Each
   step's test has an engine-off case that proves it.
3. **Nothing is removed that repairs a game.** Every row that leaves a place has a named new place in this contract.
4. **No new look.** Every new sheet is the existing `Sheet` with `SheetAction`, `ChipRow`/`Chip` and `SectionLabel`
   (`components/table/Sheet.tsx`). No new colour, size, icon or motion. A heading is `SectionLabel`.
5. **Words** go in `locales/en.json` and `locales/es.json` under `table.*`, both languages in the same commit; the keys
   below are suggestions, the texts are not.
6. **One change, one commit, its own tests**; the lane (`CombatStage`, `CombatPickBar`, `stage*`, `lane*`, `DamageAskBar`),
   the padlock and the gold line belong to the combat builder: touch them only where a step says, and tell that session.
7. **Cost**: after each step run `SHOW=1 npx jest table/tableRenders` (niced, one worker) and report the numbers for "the
   menu opened", "a card opened to read", "a spell cast". None may go up. The sheets kept closed must stay behind
   `bothClosed`.
8. **Frames**: for each step the designer judges the named frame (below) from a rendered test of the real component or the
   picture harness, beside the board's picture. Send the frame, not a description.
9. A question to the designer: one message, with the choice you would make.

## Order

Smallest and safest first; the ones in `GoldfishTable.tsx` (GT) together, then `RulesPanel.tsx` (RP), then the card.

| Step | Change | Files | Size |
|---|---|---|---|
| 1 | 7 · Library sheet | GT (library sheet rows) | small |
| 2 | 1 · Game menu | GT (menu sheet, two new sheet kinds) | medium |
| 3 | 9 · A player's sheet | PlayersRow, GT (life sheet), ByHandSheet (one row out) | small |
| 4 | 6 · Lifted hand card | GT (hand bar), TableSheets (card menu, one row) | small |
| 5 | 8 · "Stack ›" from one item | EventLine | small |
| 6 | 3 · Pass sheet | RP (pass sheet) | medium |
| 7 | 4 · Pass setting during combat | GT (bar), RP (button face) | small |
| 8 | 5 · Pay at once | hooks/useRulesEngine, RP (pay sheet opener) | medium, the riskiest |
| 9 | 2 · Fix this card | FocusPanel, TableSheets, ByHandSheet | large |
| 10 | 10 · Tablets | GT (rail, hand bar), CombatPickBar (ask the combat builder) | medium |

---

## Step 1 · Library sheet (change 7)

**Engine on.** Rows, in this order:
1. *Look at the top card: {{name}}* (when allowed; as today)
2. *Cast / Play land {{name}}* from the top (when a card allows it; as today; **the only gold row**)
3. *Search*
4. *Look at the top…*
5. Heading (`SectionLabel`): **By hand, when the game missed it** / **A mano, cuando el juego no lo hizo**
6. *Draw 1* (**not gold**) · 7. *Draw…* · 8. *Shuffle* · 9. *Mill…* · 10. *Exile the top card…* · 11. *Play with the top card revealed / Stop…*

A tap on any row does what it does today. Conditions (mulligan, empty library) as today.
**Engine off:** today's order, *Draw 1* gold, no heading.
**Frame:** the library sheet, engine on, 70 cards, no top-card permission: 9 rows and the heading, nothing gold.
**Test:** row order by label, engine on and off; no row with the primary style when the engine is on and no top-card play exists.

## Step 2 · Game menu (change 1)

Sheet title: **Game menu** / **Menú de la partida** (a new key; the card's "More" keeps its own).

**Engine on**, rows in this order (conditions as today for each row):
1. *Game log*
2. *The stack* (hint as today)
3. *Roll a die or flip a coin…*
4. *Show the board as a list* / *Show the table with cards* (as today)
5. **Animations and recap ›** / **Animaciones y resumen ›**, hint "what the board acts out, and the recap" / "lo que el tablero representa, y el resumen". Shown when either of its two rows would show. Opens sheet A.
6. **Fix the game by hand ›** / **Corregir la partida a mano ›**, hint "tokens, untap, discard, rules off" / "fichas, enderezar, descartar, reglas apagadas". Opens sheet B.
7. *Report a rules mistake*
8. *Switch the rules engine on* (only when today's condition `game.engineOn` holds: it stays at the top level)
9. *New game* (games on this phone; as today, with its question)
10. *Concede…* · 11. *End the game…* · 12. *Leave the table* (conditions and hints as today)

*Mana* (screens under 350 pt): first row, as today. *Game log for debugging* (`SoloLogEntry`): last row of sheet B.

**Sheet A, "Animations and recap"**: the two existing rows, moved as they are, same words, same behaviour (the board-show
row still goes round its three values and stays open; the recap row toggles and now stays open too): *Board show: …*, then
*Recap when I come back: on / off*.

**Sheet B, "Fix the game by hand"**, subtitle "When the game got something wrong, or cannot read a card" / "Cuando el juego
se equivocó o no entiende una carta": *Create a token…*, **Change many creatures at once…** / **Cambiar muchas criaturas a
la vez…** (today's *Modify creatures…*, renamed; same sheet behind it), *Untap all*, *Discard at random*, *Switch the rules
engine off* (with its question, as today), *Game log for debugging* (when it shows today).

Closing sheet A or B (✕ or outside) closes everything, as every sheet does today; no back row.

**Engine off:** the menu keeps today's rows and order, except the title. (*Untap all*, *Create a token…*, *Discard at
random* stay at the top level there.)
**Frames:** the menu for a table-game host, engine on, 3 players: 10 rows, no scrolling at 390 × 844; sheet B; sheet A.
**Tests:** row order for: solo engine on, vs the computer, host, guest, engine off; each moved row still does its thing
through its new place; "the menu opened" count (expect about 20 to 30 fewer than 307 / 316).

## Step 3 · A player's sheet (change 9)

**An opponent's sheet** (`PlayersRow`, engine on), action rows in this order: *Fix this player…* first; then *Commander
damage dealt to {{name}}* (when it shows today); then *Exile the top card of {{name}}'s library*. **"Look at their board"
is removed** (one tap on their box does it). Everything above the rows (zones, commander, badges, shown hand) as today.

**Your own sheet** ("Life and poison", GT): life and poison steppers; *Counters and effects…*; **Reveal my hand** (new
here: the existing row and behaviour from the player's by-hand sheet, shown when you have cards in hand; closes the sheet
after revealing); *Fix this player…*; commander damage as today. In your by-hand sheet, **"Reveal my hand" is removed**
("Show my hand to: …" and "Stop showing my hand" stay there).

**Engine off:** unchanged (there is no by-hand row; "Look at their board" stays).
**Frames:** Ana's sheet, engine on, one commander; your own sheet with 5 cards in hand.
**Tests:** order; "Look at their board" absent with the engine on, present off; Reveal my hand from the life sheet reveals (same event as before) and is absent from the by-hand sheet.

## Step 4 · A lifted hand card (change 6)

Portrait bar while a hand card is lifted:
- **Engine on:** `Zones` · the main button (*Cast* / *Play land* …, as today) · **More** / **Más** in words (the existing
  "⋮" button, same action, same place; accessibility label unchanged). **No bin.** *Discard* / *Descartar* becomes the
  **first row of that card's menu** when opened from a hand card (plain row, not gold; same event as the bin; no question,
  as the bin today).
- **Engine off:** `Zones` · *Play* · **More** · **Discard** in words (the bin's action, the word instead of the icon).
Landscape: the same buttons in the right column, in words.
If "More" and the main button do not fit at 320 pt, "More" keeps the icon there only; say so in the hand-over.
**Frames:** a lifted Lightning Bolt at 390 pt, engine on; the same, engine off; the card menu from the hand, first row.
**Tests:** no element labelled Discard on the bar with the engine on; the menu's first row discards; engine off: bar Discard still discards.

## Step 5 · "Stack ›" from one item (change 8)

`EventLine`: the button reads *Stack {{n}} ›* whenever the stack has **one or more** items (today: two or more), in the
place where *Log ›* is; with an empty stack *Log ›* shows as today. A tap opens the stack sheet, as today. Width rule for
questions under 340 pt: as today.
**Frame:** the line with one spell on the stack aimed at your creature.
**Test:** 0 items: Log ›; 1 item: Stack 1 ›, a press opens the stack sheet; 2 items: Stack 2 ›.

## Step 6 · Pass sheet (change 3)

**Every option stays, none merged, each does exactly what it does today.** Only order, three headings and where hints show.

Order (conditions for each row as today: automatic passing, game on this phone):
- Heading **Just once** / **Solo una vez**
  1. *Hold next priority (once)* (the box; as today)
  2. *Hold before the turn ends*: *Once* · *Always* (the row with its two choices, as today)
- Heading **Every time** / **Siempre**
  3. *Pass until something targets me*
  4. *Hold in any step if I could answer*
  5. *Stop for their spells if I could respond (default against the computer)* (where it shows today)
  6. *Hold every priority*
  7. *Pass everything, even aimed at me*
- Heading **Questions** / **Preguntas**
  8. *When nothing in my hand fits*: *Always ask me* · *Skip what I can't do*

**Hints:** a standing choice (rows 3 to 7) shows its hint only while it is the chosen one; the warning of "Pass
everything" shows while it is chosen, as today. Rows 1, 2 and 8 keep their hint. Every row keeps its full hint as its
`accessibilityHint`, chosen or not.
**Frame:** the sheet at a table game, "Pass until something targets me" chosen, at 390 × 844: no scrolling.
**Tests:** the row order by label in the three cases the old test has (table, vs the computer, without automatic passing);
each row sets what it set; hints visible only on the chosen standing row; every row has an accessibility hint.

## Step 7 · The pass setting stays during a combat (change 4)

Today the pass setting leaves the portrait bar under 430 pt while the lane is open (GT, near the bar's `small` / narrow
rule). After: under 430 pt with the lane open it **stays, icon only** (the bolt, no words; accessibility label = today's
full face text), **except while this phone is choosing attackers or blocks or dividing damage** (then the bar is the pick
buttons, as today). 430 pt and wider: as today. Under 350 pt with floating mana: as today (hidden).
**Frame:** 375 pt, an opponent attacking you, blocks not yet asked: Zones · ••• · Mana · "Waiting for Ana" · the bolt.
**Tests:** at 375 pt in a combat that is not your choice the setting is found by its label and opens the sheet; while
choosing attackers it is absent; "a combat starting" card count unchanged (`combatRedraws`).
**Tell the combat builder** before touching the bar's combat branch.

## Step 8 · Casting pays at once when there is nothing to choose (change 5)

Today `castOrActivate` (hooks/useRulesEngine.ts) opens the pay sheet for a spell. After: **Cast from the hand button, the
card panel or the drop question casts at once, paying with the engine's own suggested sources, when ALL of these hold:**
1. the suggestion pays the whole cost (nothing short);
2. the cost has no X;
3. there is no optional extra cost to offer (kicker and the like), no mode that changes the cost, no choice of
   additional cost, no cost that depends on a target, no emerge or other sacrifice to pick;
4. the card has exactly one way to cast it that can be used now ("How to cast it" would not show);
5. no mana is floating;
6. no suggested source sacrifices itself, costs life, or needs a colour chosen by the player;
7. **the suggestion is the only sensible one**: either it uses every untapped source of yours that could pay any part of
   this cost, or all those sources are the same card name (five Mountains, pay with three).
If any fails: the pay sheet opens exactly as today. Activated abilities: unchanged (always as today). Engine off: unchanged.

After an at-once cast, **Undo must take back the spell and untap the sources in one press**. Prove it in a test first; if
it takes more than one press, stop and ask before building further.
**Frames:** (a) four Mountains, Lightning Bolt: lift, Cast, no sheet, one Mountain tapped, the spell on the stack;
(b) Mountains and Forests with a red-green spell where not every source is used: the sheet opens as today.
**Tests:** one per condition above (each makes the sheet open), the plain case (no sheet, right sources tapped), Undo once,
a table game (the other seats see the same cast as today), and "a spell cast" in `tableRenders` (must not go up).

## Step 9 · One place to fix a card (change 2)

**Engine on.** Three surfaces change together.

**The card's panel** (`FocusPanel`), your permanent: the engine buttons as today (main one gold, up to three more), then
*Tap* / *Untap* / *Tap only*, *Counters*, **Fix this card…**. **More** shows only when the card's menu would have a row:
more engine actions than the panel shows, a token group's rows (*Tap all*, *Untap all*, *Sacrifice some…*, *Activate ×N*),
or *Change art…*. For a card that is not yours: *Fix this card…* only, as today.

**The card's menu** ("More"), battlefield card, keeps only: every engine action, the token-group rows, *Change art…*,
*Look at the hidden card* / *Hide…* (as today). It **loses** (they move to the fix sheet): *Put a trigger on the stack*,
*Tap/Untap*, *Counters*, *Turn face down / up without paying*, *Transform*, *Make a token copy*, *Phase out* / *Phase in*,
*Attach to a card…* / *Unattach*, *Fix this card…*, and the *Move to* chips. From the **hand**, the menu keeps: engine
actions, *Discard* (step 4), *Put onto the battlefield without casting*, *Put face down by hand*, *Exile face down by hand*,
the *Move to* chips, *Fix this card…* (hand cards have no panel). From a **zone browser**: unchanged.

**The fix sheet** (`ByHandSheet` for a card), title *Fix: {{name}}*, groups in this order, each under a `SectionLabel`:
1. **Move to** (for every permanent: yours, theirs, and one you control but do not own): yours: the menu's chips (*Hand*,
   *Graveyard*, *Exile*, *Library top*, *Library bottom*, *Command zone* for a commander); not yours: today's *Move it*
   row (*Destroy*, *Graveyard*, *Exile*, *Owner's hand*, *Library top*, *Library bottom*).
2. **Its state** / **Su estado**: *Tap* / *Untap*; *Turn face down* / *Turn face up without paying*; *Transform* (two
   faces); *Phase out* / *Phase in*; *Attach to a card…* / *Unattach*. Each as its menu row does today.
3. **Counters** (as today's by-hand counters; unchanged).
4. **Whose it is** / **De quién es**: the *Control* rows, as today.
5. **What it is** / **Qué es**: *Create a token copy*; *Turn this into a copy of…* / *Stop being a copy*; the *Marks*;
   the on/off states (*Goaded by me*, *Suspected*, …); *Class level*; *Effects to end*. As today.
6. *Put a trigger on the stack* (plain row, **never gold**), then *Reveal it* where it shows today.

This also closes the gap for **a creature you took control of**: it gets group 1 and *Tap* like any permanent. (The lead
has a failing test for that gap on `claude/table-suspects-7da71f`; make it pass.)

**Engine off:** the panel, the menu and everything else exactly as today (there is no fix sheet).
**Frames:** panel of your Hoarding Dragon with one ability (Activate · Tap · Counters · Fix this card…, no More); panel of
a Treasure pile (More present); the fix sheet for your creature (top of the sheet: Move to, Its state); the fix sheet for
Ana's creature; the menu of a hand card.
**Tests:** for each moved row: absent from the menu, present in the fix sheet, same event dispatched; More hidden / shown
by case; engine-off snapshot of the menu's labels equals today's; "a card opened to read" (must not go up; expect a few
fewer).

## Step 10 · Tablets (change 10)

Applies only where the code says tablet (shorter side 600 pt or more).
1. **Landscape rail:** the left rail's buttons are laid from the **bottom**: from the bottom up *Mana*, *•••*, *Library*,
   *Graveyard*, *Exile*. Same buttons, same sizes.
2. **Upright, a hand card lifted:** the bar hides nothing: *Zones* · *•••* · *Mana* · the lifted card's buttons (step 4) ·
   the small button (*End turn* / *Pass this turn* / *All*) · the big button · the pass setting. Phones: unchanged.
3. **Landscape, counting a pile of attackers:** one *Attack with {{n}}* / *Block with {{n}}*: the right column's. The pile
   bar keeps − · *n of m* · + · *All*. This file is the combat builder's (`CombatPickBar`): ask that session to make the
   change or to allow it.
**Frames:** 1180 × 820 landscape, idle; 820 × 1180 upright with a card lifted; landscape with a pile of three sent.
**Tests:** rail order by label in landscape on a tablet size; at 820 wide with a lifted card End turn is found; exactly one
element labelled "Attack with 3".
**Not verified by anyone:** that the store build turns sideways on an iPad. Check `app.config.ts` and a device before
spending time on items 1 and 3; item 2 does not depend on it.

---

## Left alone (do not touch)

The pass options' behaviour; the lane's gestures and words; "End your turn?" (the board's doubt D1: the designer's
recommendation, not the owner's answer, is to leave it); Undo's place; the padlock; the Move to chips' own behaviour;
"Stack ›" / "Log ›" doubling the menu rows; holding the event line to report.

---

## Answers to the builder (2026-12-29): they refine the steps above

- **Order stands**: 7, 1, 9, 6, 8 | 3, 4, 5 | 2 | 10. Start with change 7. Start from develop after the words branch.
- **Engine off = today** everywhere, except: change 1 (title only), change 6 (words instead of the two icons), change 10 item 2.
- **1 · Game menu.** "Stops scrolling" holds at 390 × 844; a 667-high phone scrolls as today, no special layout. Engine off: today's rows and order, no › rows. Animations/recap: neither applies → no row; one applies → that row itself in the menu; both → the › row and the sheet. The recap row keeps the sheet open.
- **2 · Fix this card.** No second level: "Marks ›" and "Goaded… ›" on the picture stand for today's by-hand controls, kept as drawn today inside "What it is" (Create a token copy first, then marks set, the seven marks, Class level, the on/off states, copy rows, Effects to end). Counters: today's stepper rows. The sheet stays open after state changes, counters, control and marks; it closes after a Move to chip and after Attach to a card…. An opponent's permanent: same sheet with their Move list. A creature you control but do not own gets Move and Tap. Only the battlefield changes; hand, graveyard, exile, command zone and the zone browser as today. "More" shows from a fifth engine action, for a token group of 2+, and for Change art…; "Look at the hidden card" leaves More (the panel has it).
- **3 · Pass sheet.** Each row keeps the control it is today; rows 1, 2 and 8 keep their visible hint; statuses stay where they show today; "Pass everything"'s warning is its hint while chosen; a heading with no row is not drawn.
- **4.** Icon alone only while the lane is open under 430 pt and you are not choosing; name back afterwards; hold colour and end-of-turn mark stay. Under 350 pt with floating mana: as today.
- **5 · Pay at once.** Casting only. A needed creature or artifact that only taps: at once. Anything that costs life, sacrifices itself or needs a colour chosen: the sheet. Any floating mana: the sheet. A drag keeps its question; "Cast" there pays at once under the same rule.
- **6.** Discard is the first row after the engine's own rows, plain, `danger` text colour, no question. A card from elsewhere has none, as today.
- **7.** Top-card rows stay above Search, Cast / Play gold.
- **8.** "Stack 1 ›", with the number; also while a question is up, under today's width rule.
- **9.** Your sheet: Counters and effects…, Reveal my hand (one tap, no question), Fix this player…, commander damage. "Show my hand to" and "Stop showing" stay in Fix this player…. Engine off: unchanged ("Look at their board" stays there).
- **10.** The right column's "Attack with n" stays, the pile bar's goes (the combat builder's file). Tablet = the app's own test (shorter side 600+). Cast is the only gold button while a card is lifted. A phone held sideways is unchanged.
