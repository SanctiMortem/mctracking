# Judge simulation — findings

A full 4-player Commander game played headless through the **real** table and rules engine
(`TableEngine` + the table server's rules plug + the per-match catalog from `rules/data/records.json`),
with a council of players and judges ruling on every interaction against the Comprehensive Rules.

- Engine under test: develop `dee67db` (no engine code changed on this branch).
- Status: **final**. Two judges ruled on every candidate, independently and in parallel halves. A finding counts only when both confirmed it. The class is the more severe of their two rulings, and so is the impact. The judges' full tables are in the session notes (`judge-sim/judge-{A,B}{1,2}.md`).

## How it was played

| Seat | Player | Deck (from the app, read-only export) | Commander |
|---|---|---|---|
| 0 | Gabo | Angels, Demons and Dragons | Kaalia of the Vast |
| 1 | Ana | Skullbriar | Skullbriar, the Walking Grave |
| 2 | Cara | Goro Goro | Goro-Goro and Satoru |
| 3 | Dani | Beorn | Beorn the Fierce |

- **Engine path:** exactly the table server's (`TableEngine.create` with `hiddenIds`, `rulesPlug(buildCatalog(...))`). Every action goes through `engine.handle(seat, { kind: 'rules', action })`, as a phone's would.
- **Seat players** (`rules/scripts/judge-sim/player.ts`): each reads only `engine.view(seat)`, the redacted phone view. They act with the engine's own actions, through the same pay step as `hooks/useRulesEngine.ts`:
  - play land, cast and activate (mana sources tapped by the engine, then the pool pays)
  - pass, and answers to every question
  - attacks, blocks, damage division
  - responses: counterspells and protection
  - instant-speed removal at end of turn
- **Referee** (`rules/scripts/judge-sim/referee.ts`) checks every step mechanically:
  - hidden information in each seat's view and log lines
  - the phone's own helpers run on that view
  - state-based actions left undone
  - draw and untap steps, land drops, summoning sickness
  - mana not paid
  - replaying the log rebuilds the table
- **Player council:** four agents, one per seat. Each read only its own phone's record of the game (`seat-<n>.md`), then probed its deck's signature interactions on probe tables (`rules/scripts/judge-sim/probes/s<n>-*.ts`).
- **Judge council:** two judges rule independently on every candidate. A finding counts only when both confirm it; disagreements are written down below.

### The game (seed 2)

Dani (Beorn) wins on turn 32, which is round 8. The run took 1,027 engine steps, with 36 spells cast, 64 triggers, and 102 questions answered:
- 41 choose objects
- 47 choose option
- 7 damage divisions
- 4 trigger orderings
- 1 scry
- 1 pay
- 1 may

Gabo (Kaalia) died on turn 24 to a Gigantic Big Bear plus Beorn swing; Beorn's trigger gave the Bear a trample counter. Swan Song was cast at that Bear, which it can't target (F04). Ana (Skullbriar) died on turn 30. Cara (Goro-Goro) died on turn 32 to six tramplers, each dividing damage past a chump blocker; deathtouch came from Saryth. Nine of Dani's and Gabo's Equip attempts were refused (F02).

Seeds 1–8 all finish with a winner within 7–12 rounds. Every one shows F01, F05 and F06.

## Counts

The judges ruled on 69 candidates from:
- the head judge (H-F01..F18)
- the four seat players (S0..S3)

After merging duplicates:

| | rules wrong | player blocked | missing prompt | display | total |
|---|---|---|---|---|---|
| **Confirmed by both judges** | 37 | 5 | 3 | 5 | **50** |

- Disputed (one judge confirmed): 3.
- Rejected by both judges: 2.

Every confirmed finding has a reproduction:
- 18 have a full test in `__tests__/unit/rules/judgeSim.test.ts` (`it.skip`, failing when unskipped).
- The rest have an `it.todo` naming its probe in `rules/scripts/judge-sim/probes/`. The probes are runnable scripts on the real engine path; they need the local Scryfall file.

Severity order: **rules wrong** > **player blocked** > **missing prompt** > **display**, then impact (how often it bites a real Commander game).

## Status after the fixes (branch `claude/engine-judge-fixes-c91705`, 2026-12-04)

- **Fixed (33):** J01, J02, J03, J04, J05, J06, J07, J09, J13, J14, J15, J17, J18, J19, J20, J21, J22, J23, J24, J29, J31, J32, J33, J36, J37, J38, J39, J40, J41, J43, J44, J45, J46. Each one has a passing test in `__tests__/unit/rules/judgeSim.test.ts` or a `live*.test.ts` file.
  - J41 (ninjutsu) is simplified: the swap happens at once, not as an ability on the stack.
  - J46 (log): lands, spells and whose life are now named. Lines are still credited to whoever acted last.
- **Partly fixed (3):**
  - J16: tokens keep their keywords; a token's other abilities (Urabrask's Forge's Horror) are still by hand.
  - J30: Questing Beast's block restriction works; "can't be prevented" and the planeswalker trigger don't.
  - J47: the Satoru and Life's Legacy JSON notes are gone, because those conditions are now evaluated.
- **Not a bug (1):** J27. Revolt works: Fatal Push destroys a mana value 4 creature after a Treasure is sacrificed. The probe's Serra Angel has mana value 5.
- **Open (13):** J08, J10, J11, J12, J25, J26, J28, J34, J35, J42, J48, J49, J50. They are still `it.todo` in the test file.

## Confirmed findings, ranked

Columns:
- **Repro**: a test name in `judgeSim.test.ts`, or a probe in `rules/scripts/judge-sim/probes/`. Run a probe with `npx tsx <probe> 2>&1 | cat`.
- **Source**: the candidate ids it merges (H = head judge, S*n* = seat *n*).

### Rules wrong

| # | Impact | Finding (expected → actual) | CR | Repro | Source |
|---|---|---|---|---|---|
| J01 | high | **A player who lost keeps their permanents.** Everything they own should leave the game. Ana's creatures stayed: they were offered as Cursed Mirror copies and untapped by Karlach. | 800.4a | test F17; seed 2 #905→#930/#943 | S2-13, S0-9 |
| J02 | high | **Hexproof is never enforced.** An opponent's Murder targeted and killed a printed-hexproof Gigantic Big Bear. Hexproof granted by Saryth or Heroic Intervention is ignored too. | 702.11b, 115.4 | test F13; s3-hexproof | S3-2 |
| J03 | high | **"Any target" never offers a player.** Lightning Bolt lists only creatures; with none out it has "no legal target". Burn to the face is impossible from the phone. | 115.4 | test F11; 03-bolt-any-target, s2-bolt | H-F09, S2-2 |
| J04 | high | **Counterspells can't target a spell.** Target candidates come only from zones, never from stack items. Swan Song and Fierce Guardianship do nothing, and the countered spell resolves. | 115.1, 601.2c, 701.6a | test F12; s2-counterspells, 02-token-keywords | H-F10, S2-1 |
| J05 | high | **Keyword counters grant nothing.** Deathtouch, lifelink and other keyword counters (Gift of the Viper, Unexpected Fangs, Vraska Joins Up) do nothing: a deathtouch-counter Skullbriar didn't kill its blocker, and lifelink-counter damage gained no life. | 122.1b | test F15; s1-keyword-counters | S1-2 |
| J06 | high | **The first player skips their first draw.** Switching the engine on jumps to main 1 of turn 1. In multiplayer no one skips the first draw. Every game. | 103.8c | test F06 | H-F06 |
| J07 | high | **Auras don't target.** Rancor is cast with no target and enters attached to nothing. The state-based action that should put it in the graveyard never runs. | 303.4a, 601.2c, 704.5m | tests F03, F03b; 00-equip-aura | H-F03 |
| J08 | high | **Deflecting Swat never targets and never changes targets.** The resolution asks "do it?" and leaves a note, so the Swords it was meant to redirect still exiles Kaalia. `change_targets` isn't implemented. | 115.7, 601.2c | s0-swat-tax | S0-1 |
| J09 | high | **Snakeskin Veil protects the wrong object.** Its counter and hexproof go to the spell itself, not the creature, so the creature still dies. | 608.2c | s1-snakeskin | S1-4 |
| J10 | high | **Double-faced lands always enter front face up.** Khalni Territory enters untapped. Garden of Freyalise gives no pay-3-life choice and is a summoning-sick creature that can't tap for mana. | 712.8, 305.1 | s3-mdfc-land | S3-6 |
| J11 | high | **Extra combats don't happen.** Aurelia, Karlach and Great Train Heist leave a note. Final Fortune's extra turn is likewise a note. Karlach also untaps every creature, opponents' included. | 500.8, 506.1 | s2-karlach; seed 2 #943 | S2-8, H-F14 |
| J12 | high | **Alternative costs can't be chosen, and aren't applied when sent.** The phone never offers overload (Damn, Cyclonic Rift, Vandalblast), dash (Ragavan) or a free cast (Deflecting Swat with a commander, Sephara's tap-four-flyers). With `info.alt` set by hand: an overloaded Rift still takes one target and charges {1}{U}; a dashed Ragavan has no haste and never returns. Judge B could not reproduce the Fierce Guardianship free-cast sub-point. | 118.9, 601.2b/f, 702.96, 702.109 | s0-removal, s0-swat-tax, s0-beacon-sephara, s2-sorceries, s2-ragavan-dash | S0-2, S0-3, S2-6 |
| J13 | high | **Satoru, the Infiltrator draws even when mana was spent** to cast the creature. Cara drew six extra cards in the game. The condition is shown as raw JSON. | 603.4 | s2-satoru-mana | S2-3 |
| J14 | med | **Spells that require a target can be cast with no legal target.** Soul's Majesty with no creature of yours; Swan Song at a creature spell, which then "resolves". | 601.2c, 608.2b | tests F04, F04b | H-F04 |
| J15 | med | **The legend rule is never applied.** Two Giselas (or Goro-Goro and its copy) both stay; a note repeats. | 704.5j | test F08; 01-legend-rule | H-F08 |
| J16 | med | **Created tokens lose their keywords.** The Thopter has no flying or haste, so Grizzly Bears can block it. Dragon Spirit is the same. Urabrask's Forge never creates its Horror. Custom tokens get no behaviour. | 111.4, 702.9 | test F14; s2-combat-start | H-F13, S2-7 |
| J17 | med | **Winding Constrictor double-counts.** Its creature part plus its player-only part both apply, so Skullbriar's counter becomes 3 (4 with Hardened Scales) instead of 2 (3). | 614.16 (replacements), card | test F16; s1-counter-replacements | S1-1 |
| J18 | med | **Kodama of the West Tree's "modified" never matches.** A Skullbriar with counters gets no trample, and the land search never fires. | 700.9 | s1-kodama-modified | S1-3 |
| J19 | med | **Bojuka Bog targets the wrong thing.** It should target a player and exile that player's graveyard. It offers only itself and exiles the Bog. | 115.1 | s1-snarl-bog | S1-5 |
| J20 | med | **Life's Legacy misses its cost.** The additional sacrifice is never asked, it's castable with no creature, and it draws 0. | 601.2b | s1-mana-and-legacy | S1-7 |
| J21 | med | **"Target commander" offers any permanent.** Witch's Clinic offers lands and the Clinic itself. | 115.1, card | test F18; s1-clinic-lifelink | S1-8 |
| J22 | med | **Reveal lands don't work.** Necroblossom Snarl and Foreboding Ruins ask a generic "pay?". "Yes" still enters tapped, it is asked even with no qualifying card, you can't pick the card, and nobody sees a reveal. | 701.20, 614.12 | s1-snarl-bog, s2-lands-strix | S1-6, S2-10 |
| J23 | med | **"Another" includes the source.** Benevolent Hydra's target, Disciple of Freyalise's sacrifice (which then gives 3 life and 3 cards), and Rhonas's pump all offer the card itself. | card text | s1-hydra, s3-disciple-another, s3-rhonas-pump | S1-9, S3-7 |
| J24 | med | **Changeling doesn't count as a Ninja.** Ingenious Infiltrator triggers once too few. | 702.73a, 205.3m | s2-changeling-ninja | S2-4 |
| J25 | med | **Untimely Malfunction's modes are wrong.** Mode 2 offers permanents, not spells or abilities. Mode 3 asks no targets and does nothing. | 700.2, 115.7 | s2-sorceries, s2-malfunction-3 | S2-9 |
| J26 | med | **Treasures don't gain Goldspan Dragon's granted mana ability.** They make 1 mana, not 2. | 613.1f, 605.1a | s2-push-revolt | S2-11 |
| J27 | med | **Revolt (Fatal Push) ignores a Treasure token leaving the battlefield.** | 700.4-ish, 111.7 | s2-goldspan-treasure-push | S2-12 |
| J28 | med | **Dauthi Voidwalker's void counters are only a note,** so its second ability never has a legal choice. | 614.1a, 122.6 | seed 2 #765 | S2-14 |
| J29 | med | **Ohran Frostfang's "attacking creatures you control have deathtouch" never applies.** The engine can't evaluate "attacking", so the trample division asks full lethal. | 702.2c, 702.19b | s3-deathtouch-trample | S3-1 |
| J30 | med | **Questing Beast's lines are unparsed.** A 2/2 can block it. "Damage can't be prevented" and the planeswalker damage trigger do nothing. | 509.1b, 615.12 | s3-questing-beast | S3-3 |
| J31 | med | **Rhonas the Indomitable ignores its restriction.** It attacks and blocks without another creature with power 4 or greater. | 508.1c, 509.1b | s3-rhonas-2 | S3-4 |
| J32 | med | **Natural Order skips its cost.** The sacrifice of a green creature is never asked, and it's castable with no green creature. | 601.2b, 601.2h | s3-tutors | S3-8 |
| J33 | med | **Green Sun's Zenith ignores "green" and "mana value ≤ X".** X=2 fetched a 7-drop. It goes to the graveyard instead of shuffling into the library. | 107.3, 701.23 | s3-tutors | S3-9 |
| J34 | med | **Beorn the Fierce's "it becomes a Bear" isn't applied.** No extra P/T and no draw when that makes three Bears. | 611.2c, 613.1d | s3-beorn-trigger | S3-10 |
| J35 | med | **Split and fuse cards are one spell.** Wear // Tear casts as one spell with both halves' targets; there's no choice of half or fuse, and the second half has "no legal target". | 709.3, 702.102 | seed 3 record (Wear // Tear) | H-F16 |
| J36 | low | **The modes question accepts too few modes.** An answer with fewer valid modes than the minimum (Boros Charm, Casualties of War) is accepted, and the spell resolves doing nothing. | 700.2a | s0-boros-gisela, s1-casualties | S0-4, S1-11 |
| J37 | low | **Duskfang Mentor ignores its filter.** "Each creature with lifelink" also hits creatures without lifelink. | card text | s1-clinic-lifelink | S1-10 |

### Player blocked

| # | Impact | Finding | CR | Repro | Source |
|---|---|---|---|---|---|
| J38 | high | **The rules-engine menu crashes on a live 2-phone table.** `charsFor`, `canAct` and `timingProblem` read every zone, and on a seat's view other players' hands and libraries are placeholder ids. They throw "Cannot read properties of undefined (reading 'copyOf')". `hooks/useRulesEngine.ts` runs them on exactly that view (`app/table/live/[matchId].tsx` → `useSharedTable`), covering: <ul><li>the Cast row's timing check</li><li>the pay sheet's mana sources</li><li>the tap picker</li><li>`RulesPanel`'s auto-advance</li><li>`combatMarks`</li></ul> The referee flagged it in every game. | — | test F01 | H-F01 |
| J39 | high | **Equip can't be activated.** Records file Equip as a keyword. `activate` refuses it ("That card has no such ability"), and the phone lists only `activated` rows. Affects Lightning Greaves, Swiftfoot Boots, Mithril Coat. 9 refused attempts in seed 2. | 702.6a | test F02; 00-equip-aura | H-F02 |
| J40 | high | **No priority after attackers are declared, nor after a no-block declaration.** `AUTO_PASS` passes everyone without checking `canAct`, so a Fog or a ninjutsu window is lost. With real blocks, `skipIdle` does stop for whoever can act. | 508.2, 509.2, 117.3a | s3-qb-fog | S3-5, S2-5 |
| J41 | high | **Ninjutsu can't be activated from hand.** It is refused with "no such ability". | 702.49a | s2-ninjutsu, s2-ninjutsu-2 | S2-5 |
| J42 | med | **Solidarity of Heroes isn't implemented.** No targets, no strive cost, no doubling; only notes. | 702.? strive, card | s1-solidarity | S1-12 |

### Missing prompt

| # | Impact | Finding | CR | Repro | Source |
|---|---|---|---|---|---|
| J43 | high | **The owner is never asked to move their commander to the command zone.** It should be asked when the commander goes to the graveyard or exile. Instead the note "may return it to the command zone" repeats on every step: hundreds of times a game, in every game. | 704.6d, 903.9a | test F05; s0-stp-path-commander, s3-beast-within-commander | H-F05 |
| J44 | med | **Gix, Yawgmoth Praetor's "may pay 1 life; if they do, draw" is never asked.** It's left as a note and nothing is drawn. | 603.5, 118.1 | test F07 | H-F07 |
| J45 | low | **Modal triggers show "Mode 1 \| Mode 2"** instead of the modes' words (Ayula, Queen Among Bears). | 603.3c, 700.2 | s3-ayula | S3-11 |

### Display

| # | Impact | Finding | Repro | Source |
|---|---|---|---|---|
| J46 | med | **The log hides public plays on other phones.** Opponents' land drops read "a card → battlefield" and their spells "Cast a card" (27× in Gabo's log). "Life −N" never says whose life. Lines are credited to whoever passed last ("Cara acted" casting on Dani's turn). | seed 2 seat-0.md #23/#64/#672 | H-F12, S0-5, S1-14, S3-12 |
| J47 | low | **Notes show raw JSON and noise to players:** Life's Legacy and Satoru JSON, repeated "Rhonas … check whether it affects X" lines, "Gingerbrute: rule". | seed 2 record #169/#418 | S0-6, S1-15, S2-15 |
| J48 | low | **Resolutions aren't narrated.** Boros Charm's double strike, Ibex's and Triumph's pumps leave no line. Kaalia's put-in reads "Played Avacyn". The shock land prompt doesn't state 2 life. | s0-boros-gisela, s3-ibex, s3-triumph | S0-7 |
| J49 | low | **Kaalia's prompts are vague:** "Kaalia of the Vast, do it?" then "put onto battlefield 1". It works correctly otherwise. | passing Kaalia test | H-F15 |
| J50 | low | **The menace "that block was dropped" note never reached the blocking player's phone in the full game.** | seed 2 #972 vs seat-3.md | S3-13 |

## Disputed (judges split; not counted)

| Candidate | Judge A | Judge B | Note |
|---|---|---|---|
| H-F11: a question asked before casting (modes, X, pay-to-enter-untapped) is public with the card's name. | confirmed, display, low | rejected | B: once casting begins the card is on the stack and public (601.2a), and a played land is public (305.1). The test is kept as `F10 (disputed)`. |
| H-F17: Benevolent Hydra's X counters are left by hand. | confirmed, missing prompt, low | unsure | B couldn't reproduce a real X cast. |
| S1-13: putting the commander onto the battlefield by hand is logged as a cast and charged tax. | unsure | confirmed, rules wrong, low | Depends on whether the manual move is meant to be "cast by hand" (903.8). |

## Rejected by both judges

- **H-F18, S1-16: mana isn't enforced** ("pay it by hand" notes; casts go through). This is a deliberate escape hatch, like paper play on the honour system. A judge still requires the full cost (601.2h), so the judges suggest an "unpaid" warning as a product decision.
- **S0-8: Command Beacon asks the 903.9b question.** 903.9b applies "from anywhere", so asking is correct, just pointless.

## Works (checked by the council)

- **Kaalia:** the trigger asks "may", offers only Angels, Demons and Dragons from hand, and the creature enters tapped and attacking (passing test).
- **Lands:** shock lands and check lands, subtypes included.
- **Removal and its follow-ups:** Swords to Plowshares' life gain, Path to Exile's search for a basic.
- **Combat:**
  - trample division with correct lethal numbers, with deathtouch from Saryth
  - re-asking when a division or block is illegal
  - menace and shadow
  - attacks split between opponents
  - vigilance
  - double strike plus lifelink
  - infect as poison
- **Commander:** commander tax and commander damage tracking.
- **Skullbriar:** its counters, which stay through graveyard → command zone → recast.
- **Other choices and filters:**
  - Hardened Scales
  - proliferate choices
  - Casualties of War's five modes, each with the right target type
  - Crux of Fate's choice
  - Baleful Strix blocking a flyer
  - Goldspan Dragon's attack Treasure
  - sacrificing a Treasure through the pay path
  - Heroic Intervention against a wipe
  - fight target filters
  - cleanup discard
  - trigger-order prompts
- **Hidden information:** the server's views never showed another player's hand or library card, and private questions stayed with their seat. The referee found no leaks beyond the disputed H-F11.

## Rerun

```bash
# Local, gitignored inputs: the app's decks (read-only export of prod) and the Scryfall bulk file
DATABASE_URL=<mtg-tracker-prod, read-only> npx tsx rules/scripts/app-decks.ts
npx tsx rules/scripts/build-rules-db.ts            # or copy rules/data/generated/oracle-cards-*.jsonl.gz

npx tsx rules/scripts/judge-sim.ts --seed 2        # the game above
npx tsx rules/scripts/judge-sim.ts --seed 7 --rounds 14 --decks "Kaalia,Skullbriar,Goro-Goro,Kambal"
npx tsx rules/scripts/judge-sim/probes/00-equip-aura.ts 2>&1 | cat   # any single probe
npx tsx rules/scripts/judge-sim/card.ts "Lightning Greaves"           # Oracle + the engine's record
npx jest --selectProjects unit --runTestsByPath __tests__/unit/rules/judgeSim.test.ts
```

Each run writes to `rules/data/generated/judge-sim/seed-<n>/` (gitignored):
- `record.md`: the readable game, turn by turn, with every question, note, referee flag and refusal
- `record.jsonl`: every step
- `seat-<n>.md`: what each phone showed
- `flags.json`
- `summary.json`
