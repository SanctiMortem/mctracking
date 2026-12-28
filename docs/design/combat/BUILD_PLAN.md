# Build plan for the owner's pick (A, "The line opens", with attackers sent at a person as in C)

Picked by Gabo on 2026-12-27; drawn as `src/opt-d-blend.mjs` (first section of the board). Phones stay upright: no
sideways phone layout is part of this (his decision the same day). iPad keeps both ways.

Nothing here is built. Each step can ship by itself behind the Labs table, in this order. Steps 1 and 2 are worth
shipping whichever direction is picked. Engine changes are marked: they go through the lead session.

| # | Step | What the player gets | Size | Engine |
|---|---|---|---|---|
| 1 | **The lock and the taps** | In a combat you are in, and while a board question is open, a drag never moves a card; a slipped tap is still a tap; a tap on an attacker (or an attackable planeswalker) on the board picks it. A small padlock on the gold line's handle | small | none (`draggable` exists on every card; GT:1699 sends opponents' taps to "open") |
| 2 | **The count and the one-word refusal** | While choosing blocks: "17 coming · 6 gets through · you'd be at 28", "Shinobi needs 2" before confirm, "Flying" at the gesture. The red paragraph goes | small to medium | none if the UI may call `blockChoices`, `blocksAllowed`, `mustBlockAttacker` and the damage plan on unconfirmed blocks, as `combatPick.ts` already does; a pure "preview these blocks" helper in `rules/` would be cleaner: ask |
| 3 | **The lane, attacking** | The gold line opens; each opponent (and an attackable planeswalker) has a place in it with a name, a running total and "+ All here". Taps lift creatures, a tap on a person sends everything lifted; a drag onto a person does the same; one opponent: a tap sends. A pile lifts one per tap with −, + and All; a tap in the lane sends it home; one slim row for a lone attacker; a place slides sideways when it is full. Replaces the chips bar | medium | none (the same answers as today, built from the lane) |
| 4 | **The lane, blocking** | The attackers at you stand in the lane above your creatures; drag a thread or tap creature then attacker; the blocker steps up under its attacker with the damage in the empty place; double block, piles, take back | medium to large | none |
| 5 | **The lane on every phone** | The attacker while others block, the next defender, a watcher: the same lane from public combat state; 320 points, iPad both ways (phones stay upright) | medium | none (combat is already in every seat's snapshot); a later defender seeing earlier blocks: check `game/view.ts` |
| 6 | **Damage on the lane** | Dividing by tapping who gets one more, pre-filled, once per beat; first strike as its own beat with the spark arrows; one total per player; the sheets and the Combat box give way on phones (the log keeps the words) | medium | **yes**: ask all divisions of one damage step together, and drop the single-button "Deal combat damage" question |
| 7 | **The rest** | Spanish, reduced motion, screen-reader words for groups and blocks, the list view kept as the fallback, the cases not drawn (planeswalker, must attack, attacker removed after blocks, double strike with trample) | small each | none expected |

Tests for each step: the pure part first (`combatPick.ts` style, with its unit tests), then one component test per
gesture, then a look on a phone. Steps 3 to 6 change what the table looks like: each one is shown to the owner on a
phone before it ships.

Not in this plan: both defenders blocking at once (engine and rules), any change under `rules/`, `game/` or
`table-server/` other than the two asks above.
