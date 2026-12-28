# Combat on the table today, from the player's side

Read from the code on 2026-12-27 (branch `claude/combat-design-df6687`, at `f4e76e66`). Nothing was run: the laptop was
under heavy load and another session's web server was up, so the "before" pictures are the real captures of 2026-12-25
(`before/`, same attack and block flow; yesterday's "All" button for a pile is not in them) and the redrawn storyboard
`shots/today.png`. Files are under `components/table/` unless a path is given. GT = `GoldfishTable.tsx`,
RP = `RulesPanel.tsx`, live = `rules/engine/live.ts`.

## How it works

| | What the player does and sees | Where |
|---|---|---|
| Going to combat | No "Attack" button: the gold "Next step" (small words "to combat"). The question comes as beginning of combat ends | RP:213, live:5250 |
| Choosing attackers | A bar above the buttons: "Which creatures attack?", one chip per player or planeswalker, the first chosen for you. Tap a chip, then creatures. A picked creature steps forward a fifth of a card and gets a badge "→ Ana". Tap again: it stays home | `CombatPickBar.tsx:52`, `combatPick.ts:153`, GT:1681 |
| A pile of tokens | One more per tap; after the last, the next tap takes them all back. The bar grows a row: − "7 of 10" + All. "All" is all of that pile; there is no "attack with everything" | `CombatPickBar.tsx:95` |
| Confirm | "Don't attack" / "Attack with 12" in the bottom bar. The engine's follow-ups (who attacks whom, how many of a pile at each) are answered from the taps; taxes (Propaganda) and exert still open a sheet each | `useCombatPick.ts:85`, live:5748 |
| Choosing blockers | The bar shows the attackers as 54 point copies. Tap your creature, then the copy. One legal attacker: one tap. A double block is two creatures on the same copy. Tap an assigned blocker again to free it | `CombatPickBar.tsx:66`, `useCombatPick.ts:152` |
| Piles in blocks | Tap the pile: it stays chosen. The first attacker tapped takes all that can block it, later ones take one each; − and + under each copy | `combatPick.ts:222` |
| An illegal block | A pair that is not legal cannot be made (a line says why). Rules over the whole declaration (menace, "must block") are checked only on confirm: the question comes back with "Not allowed: …" in red. After the third refusal the engine fixes the declaration itself and says so | `combatPick.ts:114`, live:5938 |
| Several defenders | Asked one after the other in turn order (rule 802.4), never at once. Picks are local until confirmed; the others read "Ana is choosing…" | live:5869, `useCombatPick.ts:67`, `TurnLabel.tsx:59` |
| Dividing damage | A sheet over the board, one row per blocker (and the player, for trample) with − and + and "lethal" hints, pre-filled. Blocker order is never asked. When there is nothing to divide but something was blocked, a sheet with one button: "Deal combat damage" | RP:1439, `rules/engine/combat.ts:1162`, live:6000 |
| First strike | Its own damage step, with a stop for the players in the combat; the damage question can come twice | live:5472 |
| Deathtouch, lifelink | Icons on the card. "Lethal" counts deathtouch. No line for the life gained | `cardIcons.ts:80`, `combat.ts:1097` |
| On the cards | Attacker: gold frame and badge at 38% of the card ("→ Ana", "Blocked by Bear"); blocker: grey badge ("Blocking X"); "dies" before damage | `BoardCard.tsx:268`, `combatMarks.ts:45` |
| Arrows | None while declaring. The spark arrows are drawn after damage only, and the whole show is a setting that is off unless switched on | `BoardShow.tsx:479`, `services/labs/boardShow.ts` |
| The "Combat" box | Rows of words per attacker once blocks are known, then the damage. Top right, up to 360 points wide and 55% of the table, over the opponent's board. Opens by itself on tablets; on a phone from the event line | `CombatPanel.tsx:74`, `combatTable.ts:101`, GT:611 |
| Small boards | Attackers first with a red outline; a red border on the board of whoever is attacked; the seat that attacks you becomes the large board | `OpponentGlance.tsx:45`, `splitLayout.ts:101` |
| The event line | Red "Ana attacks you", the amount, "lethal". Hidden while you choose blockers | `eventWords.ts:199`, GT:1068 |
| Instants | Priority after attackers and after blocks (both sides stop while they hold a card). While the attack or block question is open nothing can be cast | live:6351 |
| A knocked-out seat | The same board with a banner and the turn button off; no spectator view | GT:619, RP:194 |

## Gestures today

| Gesture | What it does |
|---|---|
| Tap a card | Opens it. A basic or piled land taps for mana. During a pick: picks one of yours; anything else opens |
| Long press (350 ms) | Yours: tap it / use its {T} ability. During a pick: read it |
| Drag a card | Starts after 13 points, no hold: moves it on your battlefield. The move is an event (`arrange`) every player sees |
| One finger on empty table | Pans that board's camera (12 points). Pinch zooms; double tap zooms or goes home |
| The gold line | Drags (4 points) on its handle; double tap gives it back to the rule |

Nothing is ever locked: `draggable` is only "it is yours and not phased" (GT:1699).

## What is wrong, from the player's side

1. **A tap on an attacker on the board does nothing while you choose blockers.** Opponents' cards send every tap to
   "open the card" (GT:1699, GT:679), though the legal attackers are ringed. The pick only works on the small copies in
   the bar. The same for a planeswalker you could attack. The tests call the hook directly, so they do not see it.
2. **A slipped tap moves the card.** Drag is live during a pick; 13 points of slip rearranges your board for everybody.
3. **Nothing joins a blocker to its attacker** but badge words of 7 to 11 points. No line, no arrow, until damage.
4. **Too many taps.** Twelve attackers into two players: fifteen taps, seven of them on one pile. No "attack with all".
5. **The first opponent is chosen for you**, so quick taps attack them. A small board sets the target; a player's box
   in the top row does not: you can be looking at Beto while creatures go at Ana.
6. **Menace and "must block" are refused only after confirm**, in a red paragraph; the third time the engine takes over.
7. **While you choose blockers you do not see the numbers**: the red line with the total is hidden, and nothing says
   what would still get through, or what would die.
8. **Sheets over the board at the best moment**: dividing damage, and a one-button "Deal combat damage".
9. **First strike looks like nothing**; the result is a box of words over the other board.
10. **The bar grows** (chips, copies, warnings, steppers) and squeezes the table exactly when you need it.
11. **One tap, four meanings**: pick, open, tap for mana, "why not".

## Facts a new design has to respect

- Defenders block one after the other (802.4). Both at once would be an engine change and a small step away from the
  rules (the later defender may see the earlier blocks).
- The engine already knows every legal pair and the short reason why not; the board can refuse at the gesture.
- Menace and "must block" are known before confirm (`mustBlockAttacker`, `blocksAllowed`), only not shown.
- Rearranging is shared state; a lock is a rule of the table UI (a `draggable` flag already exists on every card).
