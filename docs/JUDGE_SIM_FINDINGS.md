# Judge simulation — findings

A full 4-player Commander game played headless through the **real** table and rules engine
(`TableEngine` + the table server's rules plug + the per-match catalog from `rules/data/records.json`),
with a council of players and judges ruling on every interaction against the Comprehensive Rules.

- Engine under test: develop `dee67db` (no engine code changed on this branch).
- Status: **v1** — findings verified by the head judge (probe + failing test) are marked ✅; seat findings
  waiting for the two-judge council are marked ⏳. Updated as the council rules.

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

## Severity order

**rules wrong** > **player blocked** > **missing prompt** > **display**. Each entry has:
- the CR rule
- the card(s)
- expected vs actual
- a reproduction: a probe (`npx tsx <file> 2>&1 | cat`) and/or a skipped test in `__tests__/unit/rules/judgeSim.test.ts`, which fails when unskipped

## ✅ Verified by the head judge (failing test in `judgeSim.test.ts`)

### Rules wrong

**F03 — Aura spells don't target, and an unattached Aura stays on the battlefield.** CR 303.4a, 601.2c, 704.5m. Card: Rancor.
- Expected: casting asks which creature it enchants, and it enters attached to that creature. An Aura attached to nothing is put into the graveyard.
- Actual: cast with no target. It resolves onto the battlefield attached to nothing and stays there.
- Repro: probe `00-equip-aura.ts`; tests F03, F03b.

**F04 — Spells that require a target can be cast with no legal target.** CR 601.2c (and 608.2b on resolution).
- Expected: the cast is refused.
- Actual: Soul's Majesty was cast with no creature of the caster's (seed 1 #341), so it drew nothing and left a JSON note. Swan Song was cast at a creature spell (seed 2 #649); it "resolved" and its Bird was left as a note.
- Repro: tests F04 and F04b.

**F06 — The first player skips their first draw.** CR 103.8c: in multiplayer, nobody skips the draw on their first turn.
- Actual: the engine's `start` jumps to main 1 of turn 1, skipping the untap, upkeep and draw steps. This happened in every game.
- Repro: test F06.

**F08 — The legend rule is never applied.** CR 704.5j.
- Expected: the controller chooses one, and the rest go to the graveyard.
- Actual: both stay. The note "they keep one" repeated 65 times in 8 games, all from a Goro-Goro copy.
- Repro: probe `01-legend-rule.ts`; test F08.

### Player blocked

**F01 — The phone's own helpers crash on a live table.**
- Cause: `charsFor`, `canAct` and `timingProblem` read every zone of every player, and on a seat's view other players' hands and libraries are placeholder ids. They throw "Cannot read properties of undefined (reading 'copyOf')".
- Scope: `hooks/useRulesEngine.ts` runs them on exactly that view (`app/table/live/[matchId].tsx` → `useSharedTable` state). That covers the Cast row's timing check, the pay sheet's mana sources, the tap picker, `RulesPanel`'s auto-advance and `combatMarks`. On a 2-phone table, the rules-engine card menu and pay sheet throw as soon as another player holds a card.
- Not a CR item, but it blocks everything else. The referee flags it in every game.
- Repro: test F01.

**F02 — Equip can't be activated.** CR 702.6a: Equip is an activated ability, sorcery speed. Cards: Lightning Greaves, Swiftfoot Boots, Mithril Coat.
- Actual: records file Equip as `{kind:'keyword', name:'equip'}`. `activate` with its index is refused with "That card has no such ability", and the phone lists only `activated` rows. There is no way to equip.
- Repro: probe `00-equip-aura.ts`; test F02.

**F11 — "Any target" never offers a player.** CR 115.4. Card: Lightning Bolt.
- Actual: with no creature on the battlefield it is "no legal target". With one, only the creature is offered. There is no way to Bolt a player from the phone.
- Repro: probe `03-bolt-any-target.ts`; test F11.

**F12 — Counterspells can't target a spell.** CR 115.1, 701.6a.
- Cause: the target candidates come only from zones, never from stack items.
- Actual: "counter target spell" has no legal target, so counterspells do nothing.
- Repro: probe `02-token-keywords.ts` (Swan Song vs. Bolt); test F12.

### Missing prompt

**F05 — The command-zone choice is never offered.** CR 704.6d, 903.9a.
- Expected: when a commander goes to the graveyard or exile, its owner may move it to the command zone.
- Actual: never asked. A note repeats on every step instead, hundreds of times per game. Players must find the manual move.
- Repro: test F05.

**F07 — Gix, Yawgmoth Praetor never asks whether to pay.** CR 603.5, 118.1.
- Expected: "its controller may pay 1 life; if they do, draw" is asked.
- Actual: left as the note "its controller may …"; nothing is drawn.
- Repro: test F07.

### Display / hidden information

**F10 — Opponents see a card's name before it is cast or played.** CR 601.2a, 402.3.
- Cause: a question asked before the action happens (modes, X, "pay to enter untapped?", "target which player?") is public in `rules.pending.text`, with the card's name. The player can still cancel, and the card goes back into a hidden hand.
- Seen in play: Collective Resistance, Abrade, Foreboding Ruins, Necroblossom Snarl.
- Repro: test F10.

### Works (guarded by passing tests or probes)

- **Kaalia of the Vast:** asked "may", then offered only the Angels, Demons and Dragons in hand. The creature enters tapped and attacking the same player and deals its damage (passing test).
- **Lands:** shock lands and check lands (including subtypes), Path to Exile's search for a basic, Swords to Plowshares' life gain.
- **Combat:** trample division with correct lethal numbers (deathtouch counted), menace re-ask, attacks split between opponents, cleanup discard choice.
- **Commander:** commander tax, and commander damage tracking.

## ⏳ Seat findings waiting for the judge council

The full write-ups are in the session notes (`judge-sim/player-<n>.md`); each names its probe in `rules/scripts/judge-sim/probes/`. The verdicts will be recorded here.

**Seat 0, Kaalia**
- S0-1: Deflecting Swat never targets or changes targets.
- S0-2: Alternative costs are never offered (Swat free with a commander, Sephara).
- S0-3: Damn's overload is not implemented.
- S0-4: The modes question accepts zero modes.
- S0-5: The log hides public plays ("Cast a card", "a card → battlefield"), and "Life −N" doesn't say whose.
- S0-6: Raw JSON in notes.
- S0-7: Effects are not narrated.
- S0-8: Command Beacon asks a pointless 903.9b question.

**Seat 1, Skullbriar**
- S1-1: Winding Constrictor adds two extra counters, not one, and its player-only part applies to creatures.
- S1-2: Keyword counters grant nothing (122.1b).
- S1-3: Kodama's "modified" never matches.
- S1-4: Snakeskin Veil gives hexproof to the spell.
- S1-5: Bojuka Bog targets itself.
- S1-6: Necroblossom Snarl's reveal doesn't work.
- S1-7: Life's Legacy's sacrifice is never asked.
- S1-8: Witch's Clinic's "target commander" offers lands.
- S1-9: Benevolent Hydra's "another" includes itself.
- S1-10: Duskfang Mentor ignores its lifelink filter.
- S1-11: Casualties of War accepts no modes.
- S1-12: Solidarity of Heroes is not implemented.
- S1-13: Moving the commander by hand counts as a cast, so it adds tax.
- S1-16: Mana is not enforced.

**Seat 2, Goro-Goro**
- S2-1 (= F12): counterspells.
- S2-2 (= F11): Bolt.
- S2-3: Satoru draws even when mana was spent.
- S2-4: Changeling isn't a Ninja.
- S2-5: Ninjutsu is refused, and there's no priority after a no-block declaration.
- S2-6: Alternative costs (overload, dash, free) are not read.
- S2-7: Token keywords are not applied.
- S2-8: Karlach untaps opponents' creatures, and the extra combat is a note.
- S2-9: Untimely Malfunction's modes target the wrong things.
- S2-10: Reveal lands enter tapped regardless.
- S2-11: Goldspan's Treasure bonus is missing.
- S2-12: Fatal Push's revolt ignores tokens.
- S2-13: A player who lost keeps their permanents (800.4a).
- S2-14: Dauthi Voidwalker's void counters are a note.

**Seat 3, Beorn**
- S3-1: Ohran Frostfang's "attacking" deathtouch never applies.
- S3-2: Hexproof is never enforced.
- S3-3: Questing Beast's evasion and its other lines are unparsed.
- S3-4: Rhonas has no attack/block restriction and can target itself.
- S3-5: No priority after attackers or blockers are declared.
- S3-6: MDFC lands enter front face up.
- S3-7: Disciple of Freyalise offers itself.
- S3-8: Natural Order's sacrifice is never asked.
- S3-9: Green Sun's Zenith ignores mana value and colour, and doesn't shuffle itself back.
- S3-10: Beorn's "becomes a Bear" is not applied.
- S3-11: Ayula's modes read "Mode 1 / Mode 2".
- S3-12: Missing log lines.

**Head judge**
- H-F12 (= S0-5): the log hides public plays.
- H-F13 (= S2-7): token keywords.
- H-F14: extra combats and turns are notes (Aurelia, Karlach, Great Train Heist, Final Fortune).
- H-F16: split cards and fuse.
- H-F17: Benevolent Hydra's X counters are left by hand.
- H-F18 (= S1-16): mana is not enforced.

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
