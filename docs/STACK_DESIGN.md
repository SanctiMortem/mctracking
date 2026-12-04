# The Stack: Model, Priority and Fixing It by Hand

> **Date:** 2026-12-02
> **Status:** Model built and tested (`rules/stack/`, `rules/engine/`). Triggers, damage, P/T changes, state-based deaths and choices during resolution work end to end (11 judge-checked scenarios, 2026-12-03). No UI yet. Part of `docs/RULES_ENGINE_PLAN.md` phase E2.

## 1. The idea in one paragraph

The stack is a list everyone can see and touch. The engine puts things on it (spells, abilities, triggers), passes priority and resolves the top item, as the rules say. Any player can open the list and fix it: remove an item, move it, change its targets, change what it does, change who controls it, add a forgotten trigger, or give priority back. Every fix is an event in the game log, with who made it and why. Everyone sees it, and any fix can be undone. The engine is never the last word; the table is. That's what makes a wrong rules call cheap instead of game-ruining.

## 2. What a stack item holds (`rules/stack/stack.ts`)

| Field | Example |
|---|---|
| `kind` | spell · activated · triggered · manual |
| `controller` | seat 1 (Ana) |
| `source` | the card instance and its `oracle_id` (Lightning Bolt) |
| `ability` | which ability of the card's behaviour record (face 0, ability 0) |
| `effects` | copied from the behaviour record when it goes on the stack, e.g. `damage 3 → any target`. A fix can replace them for this one item without touching the card's record |
| `targets` | per slot: a card, a player, or another stack item (for counterspells) |
| `text` | the line the list shows: "Lightning Bolt → Ana's Birds of Paradise" |
| `origin` | engine or player |
| `edited` | true after any fix, so the list can mark it |

## 3. Rules implemented

| Rule | Behaviour |
|---|---|
| 117.3c | After casting or activating, the same player gets priority again |
| 117.3d | Passing gives priority to the next player in turn order |
| 117.4 / 405.5 | Everyone passes in a row → the top item resolves; on an empty stack the step ends |
| 117.3b | After something resolves, the active player gets priority |
| 603.3b | Triggers that happen together wait; each player with two or more orders theirs; then they go on in APNAP order, so a non-active player's triggers end up on top and resolve first |
| 608.2b | On resolution, targets are re-checked: still in that zone, still matching ("target creature" can't hit a land, a counterspell can't hit a card). If every target is gone, it fizzles |
| 605.3 | Mana abilities don't use the stack: callers apply them directly |

**Resolving** (`rules/stack/resolve.ts`) turns the item's effects into ordinary `TableEvent`s for `game/core`:
- draw, mill, life gain and loss
- damage to players
- destroy, exile and bounce, as moves
- tap/untap, counters and tokens
- counterspells, as stack events

Damage to creatures and P/T changes go to the **rules overlay** (`rules/state/overlay.ts`), which sits beside the table without touching `game/`. It holds damage marked this turn and P/T changes with their duration, cleared at cleanup (514.2) and dropped when the permanent leaves (400.7).

**Choices during resolution** ("unless that player pays", "you may", scry/surveil, "sacrifice a creature", "choose one") are questions. The resolver takes the answers given so far. When it needs another, it stops with `needs_answer` and the question; the table asks that player and resolves again with one more answer. Same answers, same result, so the answers go in the game log and replays stay exact.

**What's left for players** goes to a `manual` list in plain words: keyword grants until end of turn, anything unparsed, and effects with no exact handling yet.

## 3b. Triggers and the loop (`rules/stack/triggers.ts`, `rules/engine/run.ts`)

- **Detection (603.2):** what happened (a permanent entering, a creature dying, a spell being cast) is matched against every listener's trigger filter.
  - Deaths look back in time (603.10a): a Blood Artist dying in a Wrath sees itself and everything dying with it.
  - "Triggers an additional time" (Panharmonicon, Teysa) applies only to the controller's own permanents.
  - A filter the detector can't check is reported, never guessed.
- **Context:** each trigger remembers its event, for "that player", "that creature" and "that much". Totals like "the life lost this way" are added up as the item resolves.
- **Settle (`settle`):** apply the events, then run state-based actions until none apply (704.3): toughness 0, lethal damage, deathtouch, the commander checks. Collect every trigger along the way and hand them to the stack in APNAP order.
- **Sandbox and scenarios (`rules/engine/sandbox.ts`, `scenarios.ts`):** classic interactions played end to end, with answers checked against the Comprehensive Rules by an independent judge. They run as unit tests from inline card text, and against the full database with `npx tsx rules/scripts/trigger-bench.ts <rules.db>`.

## 4. Fixes

| Fix event | When you'd use it |
|---|---|
| `fix_remove` | "That trigger shouldn't exist" / "I never cast that" |
| `fix_move` | Wrong order: "my Counterspell was in response to the second spell" |
| `fix_targets` | Wrong target picked, or the engine guessed a target |
| `fix_effects` | The card does something else (a wrong behaviour record, or a one-off effect) |
| `fix_controller` | "Ana cast that, not me" |
| `fix_add` | A forgotten trigger, at any position |
| `fix_priority` | "Wait, I wanted to respond" after everyone passed |

**How a fix behaves:**
- **It counts as an action.** Every pass is cleared and the fixer gets priority, so nobody is surprised by something resolving right after a change.
- **It's logged** in `fixes[]` and in the game log, with who and why: "Ana changed targets of Lightning Bolt: Bolt was aimed at Gabo".
- **It can be undone.** The stack is event-sourced, so undo means replaying the log without that event. The undo rules from the table plan still apply.
- **It feeds the database.** If a `fix_effects` corrects what a card does, the table offers to save it as a player confirmation for that card. It follows the trust rules in RULES_ENGINE_PLAN §4.3, so a fix during a game is how the database learns.

**Who may fix, as a per-table setting:**
- **Anyone** (default for friends): fixes apply at once, and everyone sees a notice with Undo.
- **Agree first:** a fix to someone else's item waits for that player's OK, like Manafold's consent undo.

## 5. The stack list (UI)

The table plan says no flashy UI, so this is a plain list:

- **The stack** opens from a small badge on the board ("Stack · 3"). The top item is first, because it resolves first. Each row shows:
  - the card thumbnail and the controller's colour
  - the text, with target chips
  - badges: *trigger*, *edited*, *manual steps*
- **Who has priority** shows at the top: "Ana to respond: Pass · Respond". Respond opens the hand or abilities. Pass is one tap.
- **Tapping a row** opens its detail:
  - the effects in plain words
  - the targets, tappable to change
  - the source card and its rulings
  - the actions: Remove, Move up/down, Edit, Change controller
- **Below the list:** "+ Add a forgotten trigger" picks a card on the board and one of its abilities, or "custom" with free text.
- **Pending triggers to order** show as a draggable list for that player only, with "Use this order".
- **Recent history** (resolved, countered, fizzled, removed) collapses under the list, so "what just happened?" is one tap away.

## 6. Not done yet

- **Library search** is built (`rules/engine/search.ts` and the `search_library` table event):
  - candidates are filtered by the card's own words (type, supertype, subtype, name, colour, mana value)
  - the player always picks, and finding nothing is allowed (701.19b)
  - "then shuffle" and "put it on top" are proposed as separate events
  - Phase 2's view must hide found cards going to a hand or library unless `reveal` is set
- **Combat (E4)** is built (`rules/engine/combat.ts`):
  - declaring attackers and blockers, with legality checks: summoning sickness and haste, defender, tapped creatures, flying and reach, menace, shadow, horsemanship, fear, intimidate, skulk, and "can't attack / block / be blocked (by …)" from cards
  - first and double strike as their own damage step
  - damage assignment: attacker's choice, or lethal to each blocker in order by default; trample needs lethal on every blocker before going on
  - deathtouch, lifelink, infect and wither
  - commander damage by source (903.10a) feeding 704.6c
  - who hurt whom, for "Killed by"
  - attack, block and damage triggers (combat and noncombat)

  Not checked yet; these come back as warnings:
  - requirements ("must attack")
  - costs to attack or block
  - protection, banding, goad
  - extra combats
- **Trigger conditions** are handled (`rules/stack/triggers.ts`, `rules/engine/conditions.ts`):
  - intervening "if" (603.4), checked when it would trigger and again on resolution
  - "only once each turn" and "the first time each turn", using the turn's memory
  - "one or more …" once per batch
  - leaves the battlefield (with or without dying), put into a graveyard from anywhere
  - abilities that work from a graveyard, a hand, the command zone or the stack
  - draws, life gained or lost, tokens created, landfall

  What the engine can't evaluate (a condition still in words; a fact it doesn't record, such as kicked, cast from hand or exerted) is passed along as a caveat for the players.
- **Auto-pass.** Four remote players can't be asked "respond?" at every step. The design is in `docs/AUTO_PASS_DESIGN.md`: per-player stops, one shared response window, shortcuts, and no timing leaks. It's not built: it needs the table server and play-testing.
- **The stack on the table server (Phase 2):** stack events go through the Durable Object like table events. Targets in hidden zones need the same redaction as cards.
- **Mana.** Payment is the player's word ("pays {1}": yes or no); mana pools aren't tracked.
