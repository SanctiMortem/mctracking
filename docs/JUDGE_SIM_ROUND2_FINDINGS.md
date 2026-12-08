# Judge simulation, round 2: findings

Round 2 uses the same harness as round 1 ([JUDGE_SIM_FINDINGS.md](JUDGE_SIM_FINDINGS.md)), run against 11 app decks that round 1 never played.

- **Engine under test:** develop `41693f5`. No engine code was changed. The only change is to the sim player: it no longer crashes on an empty choice list (`rules/scripts/judge-sim/player.ts`).
- **Status:** judged. Fixes have not started.

## How it was played

There were 14 headless 4-player games, run one at a time. Each was capped at a 1.5 GB heap and peaked at about 1.1 GB RAM, taking about 20 s.

| Pod | Decks (commanders) | Seeds |
|---|---|---|
| A | Kambal, Scion of the Ur-Dragon, Yarus, Averna | 101–105 |
| B | Arcades, Captain Howler, Kitt Kanto, Errant and Giada | 201–205 |
| C | Yedora, Captain Kirk, Tyvar the Bellicose, Kambal | 301–304 |

To rerun one game:

```
NODE_OPTIONS=--max-old-space-size=1536 npx tsx rules/scripts/judge-sim.ts --seed 202 --decks "Arcades,Captain Howler,Kitt,Errant and Giada"
```

**Judging.** Each pod had one head judge and one independent second judge. The judges read the records and the engine code only and ran nothing.

| Pod | Candidates | Confirmed | Partly | Unsure | Refuted |
|---|---|---|---|---|---|
| A | 19 | 16 | 2 | 0 | 0 |
| B | 11 | 11 | 0 | 0 | 0 |
| C | 18 | 13 | 4 | 1 | 0 |

Pod A's remaining candidate (A19) was a sim-player observation, not an engine bug.

The working files are in `rules/data/generated/judge-sim/round2/` (gitignored): the `pod-*-candidates.md` and `pod-*-verdicts.md` files.

**Evidence references** have the form seed `#step`. A step is a `#n` line in `seed-<n>/record.md`.

**No repro tests are written yet.** Each fix batch adds its own tests, the same way as round 1.

## Confirmed findings, by root cause

Findings are ranked by severity, then by how often they bite a real Commander game.

### Game-breaking / rules wrong, high impact

| # | Finding (expected → actual) | Cause (from the code) | CR | Evidence | Source |
|---|---|---|---|---|---|
| R01 | **Goad freezes the game.** Goaded creatures should attack, with the declaration obeying as many requirements as possible. Instead, with two or more able goaded creatures nothing can attack, and the error is thrown on the last passer's pass (often a non-active player). The table is stuck. It can also stall with one goaded creature when the first opponent is the goader. | `possibleAttackers` (`rules/engine/live.ts`) tests each creature alone. `goadRequirements` (`combat.ts`) checks *every* goaded creature against that one-creature declaration. **Fix:** per-creature checks test restrictions only, against every opponent. Requirements are judged over the whole declaration and re-asked with the problems listed (as `askBlockers` does). Never throw on a non-active player's pass. | 701.15b, 508.1d | 202 #549→#553, 203 #472→#477, 204 #861→#865, 205 #716→#720 | B01, B11 |
| R02 | **Kambal copies the whole battlefield.** Expected: one tapped copy of each opponent token that entered. Actual: copies of every permanent of every player, Kambal included. This decided nearly every game in pods A and C: Cara ended at −257, one Clue gave 20 copies, and there were 20+ legend-rule prompts. | `case 'for_each'` in `rules/stack/resolve.ts` turns `quantifier: 'that'` into `'each'` with no filter. It should loop over the trigger's entered objects (`context.iids`). | 707.2 | 101 #621→#625, 304 #241→#247, 301 #1030→#1039 | A01, C01 (A15 and A16 follow from it) |
| R03 | **Face-down permanents keep their abilities.** Manifested lands tap for mana, manifested artifacts activate, and a face-down Blood Artist triggered about 14 times. | `listenersOf` / `detectTriggers` (`rules/stack/triggers.ts`) and `live.activate` never check `faceDown`. Face-down is blanked only in `characteristics.ts`, `objInfo` and `statics.ts`. | 708.2 | 101 #591, 105 #391, 301 #362–364 | A05, C03 |
| R04 | **Face-down creatures never die to SBAs.** A face-down Signet with 4 damage on toughness 2 stays and keeps attacking, and a face-down Blood Artist with 3 damage stays too. | In `rules/sba/commander.ts`, `visible()` returns null for face-down cards, then `if (!face) continue` skips 704.5f/g/h, deathtouch, loyalty and legend checks. | 704.5g | 103 #557→#595, 301 #534–539 | A06, C04 |
| R05 | **Yarus never draws, and its "dies" return never fires.** | `fitsObject` (`rules/engine/objects.ts`) returns null for `is: 'face_down'`. | 603.2 | 101 #488, 105 #841 | A04 |
| R06 | **"Return / enter face down" isn't applied.** Yedora's return comes back face up with its abilities (Arbor Elf untaps lands, Scute Swarm triggers itself). Ashcloud Phoenix comes back face up. | Entering face down is only a by-hand note (`resolve.ts` ~l.695). | 708.2, 701.40 | 302 #338, #1147, #1178; 105 #751 | C06, A18 |
| R07 | **Face-down identities leak to other phones.** Real names show in block prompts, combat summaries, resolution notes and "Created a … token" lines. | The display paths name the real card. The referee only checks log lines, so it under-reports this. | 708.2 | 102 #771–775, 105 #395, 301 #270 | A09, C05 |
| R08 | **Cascade doesn't exist.** There's no trigger, note or flag, so Averna's deck plan and Rain of Riches are dead. | There's no cascade code. | 702.85a | 103 #468→#472 | A03 |
| R09 | **Reflexive triggers ("when you do") do nothing.** Kitt Kanto's +2/+2, trample and goad never happen. The "reflexive" note appears 38 times in pod B. | No engine file handles `'reflexive'`, so it falls to the default note. | 603.12 | 202 #549, 205 #671 | B02 |
| R10 | **Delayed triggers aren't tied to their object and never expire.** Captain Howler's draw fires when *any* creature hits a player, and the triggers pile up (3 draws for one hit). | `delayedMatches` (`run.ts`) ignores `dl.objects`, and repeating delayed triggers are never removed at cleanup. | 603.7b, 603.7c | 202 #495→#507, 204 #487, #543 | B04 |
| R11 | **Unknown card filters are dropped silently.** Lightshield Array counters every creature (should be only those that attacked). Reconnaissance targets non-attackers in main 2. Crippling Fear hits every type, the caster's own Elves included. Mockingbird is offered nothing (mana-spent X). | `fitsSpec` drops keys not in `FITS_KEYS` (`attackedThisTurn`). `is:attacking` is checked only during combat. The chosen type becomes a note while the pump still applies. A stat reference that isn't a number makes `fitsObject` return null, which drops every candidate. | card text, 707.2 | 204 #249, 303 #643–647, 302 #1173, 205 #702 | B05, C09, C10, B08 |
| R12 | **Disputed cards silently do nothing.** Tyvar the Bellicose gives no deathtouch to attacking Elves and no counters from mana abilities. Sephiroth is the same. Nothing tells the players. | Records only in `disputed.json`, which `store.ts` skips. | — | 301 #491–501, 303 #690 | C07, A11 |
| R13 | **By-hand fallbacks don't say "by hand" and aren't flagged.** Scourge of Valkas, Dragon Tempest and Chandra's Ignition deal no damage. Chandra's Ignition is even cast with no target (601.2c). Savage Ventmaw mana, Silence, Ugin's Mastery and Cavern of Souls are the same. | `resolve.ts` ~l.854 sends damage from "another source" to a plain note. Other fallbacks likewise. | 608.2, 601.2c | 103 #409–419, 102 #625–630, 103 #590 | A10, A11 |
| R14 | **Can't cast from the library, not even by hand.** Errant and Giada's commander ability can't be used while the engine is on. | `cast()` (`live.ts` ~l.574) refuses any cast from the library. | 601.3 | 5 games, 0 casts from the library | B06 |

### Rules wrong, medium

| # | Finding | Cause | CR | Evidence | Source |
|---|---|---|---|---|---|
| R15 | **Token copies ignore "tapped".** Kambal's copies attack the same turn, and copied lands tap for mana at once. | The `copyOf` branch of `create_token` (`resolve.ts` ~l.956) never reads `token.tapped`. | card | 101 #625→#702, 304 #495 | A02, C02 |
| R16 | **"Activate only if…" is never checked.** Idol of Oblivion draws on turns with no token made. | `restriction` is written by `read.ts` and read nowhere. | 602.5 | 304 #134, #219 | C08 |
| R17 | **Intervening-if conditions aren't checked, but the effect is applied.** Linvala's full-party lock applied with only a Warrior and a Wizard. | The condition is unevaluated and the effect runs anyway. | 603.4 | 205 #596, #635 | B07 |
| R18 | **Eliminated players are still "each opponent".** They keep losing life (Ana went from −2 to −29), and Slaughter Specialist makes tokens for them. | `live` is passed to the engine only at a solo table (`live.ts` ~l.925). | 800.4a | 103 n=729, 101 #621 | A14, C14 |
| R19 | **Protection doesn't restrict blocks.** A white creature blocks Akroma (protection from white) and is dealt damage. | "Not modelled" per `combat.ts`, with no warning. | 702.16e/f | 105 #1023–1028 | A13 |
| R20 | **Scroll of Fate manifests from the library top, not from hand.** | `keywordActions.ts manifest()` ignores `what`. | card | 103 #539, 105 #269 | A07 |
| R21 | **Back-face triggers fire on the front face.** Sephiroth's back-face trigger fires before it transforms. | `detectTriggers` iterates every face's abilities. | 712.8d | 102 #729–734 | A12 |
| R22 | **A "may" with a partial cost counts as done.** Kitt's "tap two untapped creatures" is accepted with 0–1 tapped, and the "when you do" part goes ahead. It's harmless until R09 is fixed. | The `may` handler marks it done on "yes". | 608.2d | 202 #267, #292 | B03 |

### Rules wrong, low

| # | Finding | Source |
|---|---|---|
| R23 | A copy of a face-down permanent copies the hidden card face up: an instant becomes a token, and a Hydra copy dies as a 0/0 (707.2b). | A08 |
| R24 | The world rule (704.5k) isn't applied. The pile-up of copies comes from R02. | A15 |

### Missing prompts / engine gaps that hurt these decks

- **Captain Howler:** its +2/+0 per discarded card is only a note. It attacked as 5/4 when it should have been 9/4 (B06).
- **Collective Defiance:** discards but draws 0 (B06).
- **Left by hand:** earthbend, Earthbender Ascension's counter (39×), High Perfect Morcant's blight (15×), Captain Kirk's land/Enterprise search, Call the Coppercoats, Stinging Study (C11).
- **Known flagged gaps:** Hooded Hydra's X counters, Inkshield prevention, ward by hand (A18, B06).

### Display

- Modal labels show the effect kind only, e.g. "create token | create token". This is a partial regression of J45 (C12).
- One mode with one "target player" makes two target slots, e.g. Collective Defiance `p0→Ana p1→Ana` (B10).
- The legend-rule prompt names the copy by a raw id ("c423"), because it is asked before the token's "Created" line (A16, C13).
- Playing an MDFC land face is logged as "Transformed" (A17).
- A departed player's cards are logged as going to the library bottom instead of leaving the game (C17).
- Yedora's prompt never says "face down" or "Forest" (C15).
- **Unsure:** a draw line credited to the player who passed (C16). This may be how the sim groups lines.

### Referee and sim player (not engine)

- **Referee false positive:** the "pay 2 life?" prompt for shock lands put onto the battlefield names the card. That's public by then, the same ruling as round-1 F10 (B09).
- **Referee misses:** face-down leaks in prompts, notes and token lines (R07).
- **Sim-player weaknesses:**
  - Toxic Deluge with X=0.
  - Crux of Fate's "Dragons" mode against non-Dragons.
  - Spells cast with no target.
  - A cancel loop after a refused pass.
  - Pointless plays such as Inkshield in its own main 1.
  - It pays with lands, so Elf mana is barely tested (A19, B11, C18).

## Suggested fix batches

Batches are ordered by severity times how often each bites.

1. **Unfreeze and stop the runaway:** R01 goad, R02 Kambal, R15 tapped copies.
2. **Face-down, end to end:** R03, R04, R05, R06, R07, R20, R23. Most code sites are separate, but they share one test fixture.
3. **Triggers:** R09 reflexive, R10 delayed, R17 intervening-if, R21 faces, R22 may-cost.
4. **Silent failures become visible:**
   - R11: filters fail loudly, with the specific fixes listed above.
   - R12: disputed cards show a "do it by hand" note.
   - R13: every fallback says "by hand", and the referee flags it.
   - R16: activation restrictions are checked.
5. **Missing mechanics:** R08 cascade, R14 cast from library, R18 eliminated players, R19 protection.
6. **Display items, and the referee fixes:** add checks for leaks in prompts and notes, and drop the shock-land false positive.

After each batch, rerun the 14 seeds one at a time. They should all finish with a winner and no stall.
