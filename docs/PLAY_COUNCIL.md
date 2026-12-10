# Play council: real matches, two judges each

Night of 2026-12-09. Simulated Commander games on the real table and rules engine (the same driver the phones use), each read in full by two independent judges, reconciled against the Comprehensive Rules. This file is the ledger: the games, every finding with its rule and status, and the rulings.

## How it works

1. **Play.** `NODE_OPTIONS=--max-old-space-size=1536 npx tsx rules/scripts/judge-sim.ts --seed N --decks "A,B,C,D"` (two to four decks; a deck whose name has a comma is named by part of its commander's name). Games run one at a time. The starting seat is `seed mod seats`.
2. **Judge.** Two judges per game, who do not see each other's report. Judge A: the stack, costs, targets, triggers. Judge B: combat, zone changes, state-based actions, turn structure, what each phone was shown. Both report anything they see. Each finding: game and step, what the engine did, what the rules say (rule number, looked up), severity, how sure. Reports are beside the game record (`rules/data/generated/judge-sim/seed-N/judge-A.md`, `judge-B.md`; git-ignored, like the records).
3. **Reconcile.** A finding both judges made is accepted. A finding one judge made is reproduced (a real-card `Scene`, or the record plus the engine code when the record already proves it) before it is accepted or dismissed. Where the judges disagree, the Comprehensive Rules decide and the ruling is written here.
4. **Fix.** A general fix in the engine and a phone-path test with made-up cards (`__tests__/unit/rules/livePlayCouncil*.test.ts`), then the game is replayed. The automatic referee (`rules/scripts/judge-sim/referee.ts`) learns each class of mistake it could have caught.

Severity: **state** (wrong game state) · **option** (wrong option offered or refused) · **question** (missing question) · **hand** (left by hand) · **hidden** (hidden information shown) · **wording**.

Status: **fixed** (test name) · **dismissed** (reason) · **open** (why).

## The simulated players and the record (what changed tonight)

Before: about one cast a turn, no abilities with a sacrifice in their cost (fetch lands never used), no combat tricks, first mode and first option always, one target only, and a record that hid combat damage behind folded passes.

Now (`rules/scripts/judge-sim/player.ts`):
- Mana first: fetch lands and other "sacrifice this" abilities, mana rocks and ramp before the big spell.
- Abilities of lands, artifacts, enchantments and planeswalkers in the first main phase; creatures' abilities in the second; abilities and flash at an opponent's end step; abilities used from the hand (cycling, channel).
- Costs that give something up (sacrifice, discard, exile, life) are used now and then, and the engine's question is answered.
- Alternative costs (flashback, escape, retrace, disturb from the graveyard; overload, dash and the like from the hand) and cards an effect lets the player play from exile.
- Combat: tricks on a creature in the fight after blocks, removal on a creature attacking the player, gang blocks (so the attacker divides damage), two blockers for menace, attacks split between opponents, small utility creatures kept home.
- Choices: modes picked among the possible ones (sometimes one more than the minimum), "up to N targets" used, colours and creature types chosen from the player's own cards, other options varied, "you may" sometimes declined, searches pick a land when short of lands.

The record (`rules/scripts/judge-sim.ts`): two to four seats; the whole table (every zone of every player, power and toughness, counters, keywords, damage) at the start of each turn and at each attack; every step line (combat damage, life changes) shown; whose tokens, draws and counters; a `cards.md` with the Oracle text of every card named (local, git-ignored).

## Games

| Seed | Decks (seat order) | Seats | Turns | Winner | Judged |
|---|---|---|---|---|---|

## Findings

| ID | Sev. | Finding | Rule | Found by | Status |
|---|---|---|---|---|---|

## Rulings (where the judges disagreed, or one judge was overruled)

## Referee improvements

## Left by hand (cards the engine says to do by hand, seen in these games)

## Not done
