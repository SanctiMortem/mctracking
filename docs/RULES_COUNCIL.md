# Rules council: the engine against the Comprehensive Rules

Started 2026-12-09 by the rules council (the second of two councils; the other plays simulated matches). This file is the council's map and verdicts: every rule section that matters at a Commander table, where the engine implements it, and what happened when the council ran it.

**Method.** Each block of sections had an author who ran the engine itself (real cards from the pod's 31 decks through `rules/scripts/judge-sim/scene.ts`, made-up cards where no deck card exercises the rule) and compared the result with the rule's words and examples. Every claimed difference was then re-derived from the rule text by a second reviewer before it was accepted and fixed; where the two disagreed, both readings are written down under "Rulings". A status is the council's, not the tests': "conforms" means a run showed it (or, where marked, the code was read), and a section nobody reached is "unchecked".

**Granularity.** Rows are rule sections; keyword actions (701) and keyword abilities (702) have one row each. The counts are subrules (for example 704.5q is one subrule).


## Totals

Subrules on the map: **2921**. Checked: **487**. Unchecked: **2434**.

| Verdict | Meaning | Subrules |
|---|---|---|
| C | conforms (215 shown by a run, 32 by reading the code only) | 247 |
| D | differs from the rule (see findings) | 67 |
| NS | not implemented and silent (see findings) | 14 |
| NH | not implemented, but the engine says so to the player | 40 |
| L | left to the players on purpose | 2 |
| NA | not applicable to this table | 75 |
| DEF | definition: nothing an engine could get wrong | 42 |
| U | unchecked | 2434 |

## Findings

Severity: 1 wrong game state · 2 wrong option offered or refused · 3 a question the rule requires is not asked · 4 an honest by-hand note that could be done exactly · 5 wording.

| Id | Rule | Sev | What | Reviewer | State | Fix and test |
|---|---|---|---|---|---|---|
| B05-01 | 506.4 | 1 | A creature that changes controller during combat stays in combat | not reviewed yet | open |  |
| B05-02 | 506.4c | 1 | A planeswalker being attacked that changes controller stays attacked and takes the damage | not reviewed yet | open |  |
| B05-03 | 510.1d | 1 | An attacker removed from combat by an effect is still dealt damage by the creature that was blocking it | not reviewed yet | open |  |
| B05-06 | 508.3e | 1 | "Whenever you attack a player" and "whenever a player is attacked" fire when only that player's planeswalker is attacked | not reviewed yet | open |  |
| B05-09 | 506.3b | 1 | A creature made "attacking" by a player who is not the attacking player joins combat and can hit the active player | not reviewed yet | open |  |
| B05-10 | 509.3a | 1 | "Whenever a creature blocks" fires once for each attacker it blocks | not reviewed yet | open |  |
| B06-05 | 601.2f | 1 | A spell cast by an effect "without paying its mana cost" skips its mandatory additional costs, and gets kicker free | not reviewed yet | open |  |
| B07-01 | 603.12 / 608.2h | 1 | A "when you do" ability reading "that creature's power" uses the source's power, not the sacrificed creature's | not reviewed yet | open |  |
| B07-02 | 608.2b / 608.3b (with 400.7) | 1 | A target that left the battlefield and came back before resolution is still treated as the same target | not reviewed yet | open |  |
| B07-03 | 608.2d | 1 | "You may [discard / sacrifice]. If you do, …" pays off when the action was impossible | not reviewed yet | open |  |
| B07-05 | 122.6 (met under 603.6d) | 1 | Counters a permanent enters with do not trigger "whenever counters are put on" | not reviewed yet | open |  |
| B07-07 | 603.6e | 1 | An Aura's "when enchanted creature dies, return this card to its owner's hand" does nothing | not reviewed yet | open |  |
| B08-01 | 613.8a | 1 | No dependency in layer 4: Life and Limb / Ambush Commander older than Yavimaya or Ashaya leave lands as non-creature 1/1 green lands | not reviewed yet | open |  |
| B08-02 | 613.8a | 1 | A layer-4 ability that another layer-4 effect removes still applies (Song of the Dryads on Yavimaya / Ashaya; Blood Moon with Urborg) | not reviewed yet | open |  |
| B08-03 | 613.6 | 1 | A static "animate" effect re-tests its filter in every layer instead of keeping the set it began with | not reviewed yet | open |  |
| B08-04 | 613.1f | 1 | The Wondrous Wasp: "loses all abilities" removes only keywords; static, triggered and activated abilities stay | not reviewed yet | open |  |
| B08-05 | 613.7e | 1 | No new timestamp when an Aura/Equipment becomes attached (nor on turning face up or transforming) | not reviewed yet | open |  |
| B08-06 | 613.7c | 1 | A keyword counter put on after "loses all abilities" gives no keyword | not reviewed yet | open |  |
| B08-07 | 613.3 | 1 | A changeling that loses all abilities stops being every creature type | not reviewed yet | open |  |
| B08-08 | 613.4a | 1 | Counts worked out inside the layers use printed types: Ashaya, Ulvenwald Hydra and "for each Forest" are too small | not reviewed yet | open |  |
| B08-09 | 613.4a | 1 | A creature that loses its P/T-defining ability has no power/toughness instead of 0, and stays on the battlefield | not reviewed yet | open |  |
| B08-10 | 613.5 | 1 | A colour changed in layer 5 is not seen by later layers: "white creatures you control get +1/+1" ignores it | not reviewed yet | open |  |
| B08-12 | 611.2b | 1 | "For as long as you control this" does not end when the source changes controller | not reviewed yet | open |  |
| B08-13 | 613.11 | 1 | Maximum hand size effects are applied in a fixed order, not by timestamp | not reviewed yet | open |  |
| B08-14 | 613.7a | 1 | A static ability granted in quotes to another permanent is silently not applied | not reviewed yet | open |  |
| B09-01 | 616.1 | 1 | The "best order" always means the most counters, even for counters the player does not want | not reviewed yet | open |  |
| B09-02 | 614.17b | 1 | "Your life total can't change" does not stop paying life: a shock land takes 2 life and enters untapped; a "pay life" cost is free | not reviewed yet | open |  |
| B09-04 | 614.12 | 1 | A permanent that enters as a copy gets none of the copied card's enter effects (tapped, counters, "as this enters, choose", a Saga's lore counter) | not reviewed yet | open |  |
| B09-05 | 614.1a | 1 | Gisela doubles only damage from her controller's sources: another player's damage to her controller's opponents is not doubled | not reviewed yet | open |  |
| B09-07 | 614.12 | 1 | "Permanents enter tapped" taps itself and whatever enters at the same time as it | not reviewed yet | open |  |
| B09-08 | 615.7 | 1 | A "prevent the next N damage" shield is always applied after doubling and "+N" effects, and is used up by the raised amount | not reviewed yet | open |  |
| B09-10 | 614.11 | 1 | A draw replacement the engine leaves "by hand" still draws from an empty library, and the player loses | not reviewed yet | open |  |
| B09-11 | 614.11 | 1 | "If an opponent would draw a card, instead … you draw a card" makes the opponent draw as usual and its controller draw nothing | not reviewed yet | open |  |
| B09-12 | 616.1f | 1 | Two draw replacements: only the first one found is applied | not reviewed yet | open |  |
| B09-13 | 614.10 | 1 | "Skips their next turn" is silently ignored | not reviewed yet | open |  |
| B09-14 | 122.1h | 1 | A finality counter does nothing: the permanent goes to the graveyard instead of exile | not reviewed yet | open |  |
| B10-01 | 704.8 | 1 | A creature that dies in the same check that cancels its +1/+1 and -1/-1 counters is remembered without them: undying / persist return it wrongly | agree | fixed | rules/engine/run.ts: applyTableEvents takes `oneEvent`; when set, a permanent leaving the battlefield is described from the table as it stood before the first event of the batch (old per-event description if it was not on the battlefield then). settle()'s batch passes it for the state-based-action batch only. Tests (__tests__/unit/rules/councilB10.test.ts): '704.8: …' three tests (undying with a cancelled +1/+1 counter does not return; control returns with one; persist mirror does not return). The two 'does not return' tests fail with the flag off. Author's four scenes rerun: as the rule says. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-02 | 704.5h | 1 | The deathtouch mark stays on a creature that survived the check, and kills it later in the turn | agree | fixed | rules/engine/run.ts settle(): after each check's proposals are made, overlay.deathtouch is emptied (damage stays). It is the only place state-based actions are checked. Tests (__tests__/unit/rules/councilB10.test.ts): '704.5h: …' two tests (indestructible when dealt, stays when that ends; plain deathtouch damage still destroys). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-05 | 704.5k | 1 | World rule: two world permanents that enter at the same time are not both put into the graveyard | agree | fixed | Done the cleaner way: rules/state/overlay.ts 'entered' keeps a per-event number `at` beside the timestamp `seq` (timestamps stay distinct, 613.7; no dividing, so no 100-per-batch limit). rules/sba/commander.ts world check compares `at` (falling back to `seq` for an overlay without it), and treats a permanent with no entry number as older than any that has one; skipped only when none has a number. __tests__/unit/game/sbaFaceDown.test.ts 'the world rule' is green unchanged. Tests (__tests__/unit/rules/councilB10.test.ts): '704.5k: the world rule' three tests (tie, one after the other, one from before the engine). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B05-04 | 510.3 | 2 | Nobody gets priority in the combat damage step or at end of combat, even with a raised hand | not reviewed yet | open |  |
| B05-05 | 508.1d | 2 | A cap on attackers lets the player attack with a free creature instead of the one that must attack | not reviewed yet | open |  |
| B05-07 | 508.3a | 2 | "Attacks you" / "can't attack you" count a creature attacking your planeswalker | not reviewed yet | open |  |
| B05-08 | 508.4 | 2 | A creature card put onto the battlefield attacking can only be pointed at a player; several tokens share one choice | not reviewed yet | open |  |
| B05-11 | 509.1c | 2 | A creature that can block two attackers may block only one of two that must be blocked | not reviewed yet | open |  |
| B05-13 | 506.2 | 2 | A battle can never be attacked, and nothing says so | not reviewed yet | open |  |
| B05-14 | 508.1e | 2 | Banding is ignored without a word | not reviewed yet | open |  |
| B06-01 | 601.2c | 2 | The answer to a target question is not checked for how many targets or for repeats | not reviewed yet | open |  |
| B06-02 | 601.2c | 2 | A spell that needs two targets can be cast with only one legal target | not reviewed yet | open |  |
| B06-03 | 601.2c | 2 | "One or two target …" is asked as exactly two | not reviewed yet | open |  |
| B06-04 | 601.2c | 2 | Targets are chosen after the costs are paid, not before | not reviewed yet | open |  |
| B06-06 | 601.2f | 2 | Aven Interrupter's "{2} more" for spells cast from graveyards or exile is never added | not reviewed yet | open |  |
| B06-07 | 601.3 | 2 | Any card in your own graveyard or exile can be cast for its normal cost with no permission, and the phone offers it | not reviewed yet | open |  |
| B06-08 | 601.4 | 2 | Kicked Inscription of Abundance can still choose only one mode | not reviewed yet | open |  |
| B06-09 | 601.2a | 2 | Electrodominance offers itself, and can cast itself, while it resolves | not reviewed yet | open |  |
| B06-10 | 601.3b | 2 | Flash permissions are judged on the card, not on the spell as it will be cast (bestow) | not reviewed yet | open |  |
| B06-11 | 903.8 | 2 | A commander cast from the command zone with a free alternative cost pays no commander tax | not reviewed yet | open |  |
| B06-12 | 601.2h | 2 | A spell cast with nothing tapped and an empty pool goes on the stack with no note | not reviewed yet | open |  |
| B07-04 | 610.3 / 610.3d | 2 | "Exile until this leaves the battlefield": the return goes on the stack as a trigger | not reviewed yet | open |  |
| B07-06 | 604.3 | 2 | Characteristic-defining abilities are ignored in graveyards and libraries | not reviewed yet | open |  |
| B07-08 | 603.3c | 2 | A modal trigger's mode with no legal target can still be chosen; with no legal mode an item stays on the stack | not reviewed yet | open |  |
| B08-11 | 611.2c | 2 | "Creatures can't block this turn" is locked to the creatures present; one that enters later may block | not reviewed yet | open |  |
| B09-06 | 119.4 | 2 | A shock land offers "pay 2 life" to a player at 1 life, takes it, and the player loses | not reviewed yet | open |  |
| B10-03 | 700.2d | 2 | A list of modes that arrives as the cast action or as a modal trigger's answer is not checked: the same mode twice, none, or too many are carried out | agree | fixed | rules/engine/live.ts: badModes(question, answer) (no such mode, same mode twice, unavailable mode, wrong count); Live.choose refuses the answer just given with that reason (an older replayed answer falls back to the plain choice with the existing note); cast() refuses a `modes` list with a repeat or a mode the card lacks. Wording put in line with the older tests: 'no such mode' cites 700.2a, and an unavailable mode reads '"<mode>" has no legal target, choose another mode (700.2a, 601.2c)' as cast() says it; judgeSim S0-4 / S1-11 and hooks/modalModes are green unchanged. Tests (__tests__/unit/rules/councilB10.test.ts): '700.2: …' three tests. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-04 | 704.5v | 2 | Battles are plain permanents: no defense counters, no protector, nothing happens at 0 defense, and nothing is said | agree | left by hand (said to the player) | Battles are not modelled (defense value on the card definition, counters on entry, protector, attacks and damage on it, 704.5v-y, the Siege trigger): well over the size limit, stays OPEN for the 310 block. Done: rules/engine/run.ts settle() batch: when a face-up battle enters, a note names it and says what to do by hand. The note can't state the number of counters (the table doesn't know the printed defense). Test (__tests__/unit/rules/councilB10.test.ts): '310: a battle entering is said to be by hand'. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-09 | 700.16 | 2 | Mjölnir's "Equip worthy" cannot be activated; the refusal says the card has no such ability | agree | fixed | rules/engine/catalog.ts withKeywordAbilities: a second pattern reads equip with a quality (worthy: legendary, not a Villain, red or white; legendary; one capitalised creature type) into an activated ability with that target. Tests (__tests__/unit/rules/councilB10.test.ts): '700.16 / 702.6c: equip with a quality' two tests. The menu label still shows the cost without the quality (cosmetic, left). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B05-12 | 802.4 | 3 | Defending players declare blocks in the order their attackers were declared, not in turn order | not reviewed yet | open |  |
| B06-15 | 607.5a | 3 | A permanent entering as a copy of one with "as this enters, choose …" is not asked to choose | not reviewed yet | open |  |
| B08-15 | 613.7m | 3 | Permanents entering together get timestamps in list order; no APNAP order, the player is not asked | not reviewed yet | open |  |
| B09-03 | 616.1e | 3 | Two "exile it instead" effects of different players on one card: the first on the table is applied, the owner is not asked and nothing is noted | not reviewed yet | open |  |
| B09-09 | 616.1 | 3 | A prevention effect with a follow-up (Inkshield, Deflecting Palm) is applied after the player's own partial prevention, so it yields less; not asked, no note | not reviewed yet | open |  |
| B09-15 | 616.1 | 3 | A token "instead" effect is always applied before token doublers, even when the other order gives the player more | not reviewed yet | open |  |
| B05-15 | 508.1c | 4 | Deck cards with combat restrictions or requirements the reader leaves unread though the engine has (or nearly has) the vocabulary | not reviewed yet | open |  |
| B05-16 | 509.1d | 4 | A cost to block is only noted, never asked | not reviewed yet | open |  |
| B07-09 | 603.6b (613.1f) | 4 | "Loses all abilities" is never applied for the deck cards that say it | not reviewed yet | open |  |
| B08-16 | 613.4b | 4 | Honest by-hand notes for continuous effects the vocabulary already supports (base P/T, loses all abilities, becomes) | not reviewed yet | open |  |
| B09-16 | 614.1a | 4 | Deck cards whose replacement or prevention text is left by hand although the vocabulary can already say it | not reviewed yet | open |  |
| B06-13 | 605.1a | 5 | An ability whose cost moves a card from the library is still treated as a mana ability | not reviewed yet | open |  |
| B06-14 | 605.3a | 5 | Mana abilities are let through at any time, including one that says "Activate only as a sorcery"; the table isn't told | not reviewed yet | open |  |
| B06-16 | 606.5 | 5 | An added loyalty cost (Carth-style) is not read and nothing says so at the activation | not reviewed yet | open |  |
| B06-17 | 601.3a | 5 | Void Winnower's "can't cast spells with even mana values" is not read and nothing is said | not reviewed yet | open |  |
| B09-17 | 614.10 | 5 | Nothing tells the table that a combat phase or draw step was skipped | not reviewed yet | open |  |
| B10-06 | 704.5p | 5 | A creature (or a Fortification on a creature) attached by hand stays attached | agree | fixed | rules/engine/run.ts settle() attachmentIllegal: a permanent that is a creature now (not an Aura, not bestowed) can't stay attached; a Fortification stays only on a land; both become 'unattach' through the existing 704.5n branch. Tests (__tests__/unit/rules/councilB10.test.ts): two tests under '704.5p, 704.5n, 704.5z'. Not done: the battle half of 704.5p, the 'neither Aura, Equipment nor Fortification' half, and an Aura that is also a creature (303.4d) stays as before. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-07 | 704.5z | 5 | Two Roles of one player on the same creature both stay | agree | fixed | rules/sba/commander.ts: attached Roles grouped by host and controller; in a group of two or more all but the newest (entry number) go to the graveyard. PROVEN with the engine running: test 'two Roles of one player on one creature: the older goes' casts them one after the other and fails when the check is switched off; added 'Roles of two players on one creature both stay'. Limit left: two Roles both put on the table before the engine was switched on have no entry numbers, the newest can't be told, and both stay without a word (the author's scene; a by-hand setup). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-08 | 704.5r | 5 | "Can't have more than N counters" is not enforced | agree | open | Not a few lines in the state-based actions: it needs the text reader (rules/behaviour/read.ts) to read the cap as a static, a new static kind in rules/behaviour/types.ts, and then the check in rules/sba/commander.ts. Left open; no deck card has such a line. Note that the made-up card gets no by-hand note either, so if a card with a cap is ever added to a deck this becomes a silent wrong board. |



## The map

### B01 — Game concepts I (100–110)

**Not finished: rows below are as far as the council got.** Subrules: 213 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 100 | General | — | unchecked | 0/19 (19 U) |  |
| 101 | The Magic Golden Rules | — | unchecked | 0/10 (10 U) |  |
| 102 | Players | — | unchecked | 0/4 (4 U) |  |
| 103 | Starting the Game | — | unchecked | 0/32 (32 U) |  |
| 104 | Ending the Game | — | unchecked | 0/30 (30 U) |  |
| 105 | Colors | — | unchecked | 0/8 (8 U) |  |
| 106 | Mana | — | unchecked | 0/20 (20 U) |  |
| 107 | Numbers and Symbols | — | unchecked | 0/49 (49 U) |  |
| 108 | Cards | — | unchecked | 0/11 (11 U) |  |
| 109 | Objects | — | unchecked | 0/16 (16 U) |  |
| 110 | Permanents | — | unchecked | 0/14 (14 U) |  |

### B02a — Game concepts II (111–117)

**Not finished: rows below are as far as the council got.** Subrules: 149 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 111 | Tokens | — | unchecked | 0/35 (35 U) |  |
| 112 | Spells | — | unchecked | 0/7 (7 U) |  |
| 113 | Abilities | — | unchecked | 0/41 (41 U) |  |
| 114 | Emblems | — | unchecked | 0/5 (5 U) |  |
| 115 | Targets | — | unchecked | 0/26 (26 U) |  |
| 116 | Special Actions | — | unchecked | 0/15 (15 U) |  |
| 117 | Timing and Priority | — | unchecked | 0/20 (20 U) |  |

### B02b — Game concepts III (118–122)

**Not finished: rows below are as far as the council got.** Subrules: 144 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 118 | Costs | — | unchecked | 0/39 (39 U) |  |
| 119 | Life | — | unchecked | 0/17 (17 U) |  |
| 120 | Damage | — | unchecked | 0/25 (25 U) |  |
| 121 | Drawing a Card | — | unchecked | 0/17 (17 U) |  |
| 122 | Counters | — | unchecked | 0/20 (20 U) |  |
| 123 | Stickers | — | unchecked | 0/26 (26 U) |  |

### B03 — Parts of a card and card types (2xx, 3xx)

**Not finished: rows below are as far as the council got.** Subrules: 284 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 200 | General | — | unchecked | 0/3 (3 U) |  |
| 201 | Name | — | unchecked | 0/22 (22 U) |  |
| 202 | Mana Cost and Color | — | unchecked | 0/19 (19 U) |  |
| 203 | Illustration | — | unchecked | 0/1 (1 U) |  |
| 204 | Color Indicator | — | unchecked | 0/2 (2 U) |  |
| 205 | Type Line | — | unchecked | 0/33 (33 U) |  |
| 206 | Expansion Symbol | — | unchecked | 0/8 (8 U) |  |
| 207 | Text Box | — | unchecked | 0/9 (9 U) |  |
| 208 | Power/Toughness | — | unchecked | 0/10 (10 U) |  |
| 209 | Loyalty | — | unchecked | 0/2 (2 U) |  |
| 210 | Defense | — | unchecked | 0/1 (1 U) |  |
| 211 | Hand Modifier | — | unchecked | 0/1 (1 U) |  |
| 212 | Life Modifier | — | unchecked | 0/1 (1 U) |  |
| 213 | Information Below the Text Box | — | unchecked | 0/8 (8 U) |  |
| 300 | General | — | unchecked | 0/4 (4 U) |  |
| 301 | Artifacts | — | unchecked | 0/15 (15 U) |  |
| 302 | Creatures | — | unchecked | 0/10 (10 U) |  |
| 303 | Enchantments | — | unchecked | 0/20 (20 U) |  |
| 304 | Instants | — | unchecked | 0/5 (5 U) |  |
| 305 | Lands | — | unchecked | 0/11 (11 U) |  |
| 306 | Planeswalkers | — | unchecked | 0/13 (13 U) |  |
| 307 | Sorceries | — | unchecked | 0/6 (6 U) |  |
| 308 | Kindreds | — | unchecked | 0/3 (3 U) |  |
| 309 | Dungeons | — | unchecked | 0/16 (16 U) |  |
| 310 | Battles | — | unchecked | 0/24 (24 U) |  |
| 311 | Planes | — | unchecked | 0/7 (7 U) |  |
| 312 | Phenomena | — | unchecked | 0/7 (7 U) |  |
| 313 | Vanguards | — | unchecked | 0/7 (7 U) |  |
| 314 | Schemes | — | unchecked | 0/7 (7 U) |  |
| 315 | Conspiracies | — | unchecked | 0/9 (9 U) |  |

### B04 — Zones, turn structure outside combat, turn-based actions, ending turns, shortcuts

**Not finished: rows below are as far as the council got.** Subrules: 174 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 400 | General | — | unchecked | 0/29 (29 U) |  |
| 401 | Library | — | unchecked | 0/7 (7 U) |  |
| 402 | Hand | — | unchecked | 0/3 (3 U) |  |
| 403 | Battlefield | — | unchecked | 0/5 (5 U) |  |
| 404 | Graveyard | — | unchecked | 0/3 (3 U) |  |
| 405 | Stack | — | unchecked | 0/14 (14 U) |  |
| 406 | Exile | — | unchecked | 0/10 (10 U) |  |
| 407 | Ante | — | unchecked | 0/4 (4 U) |  |
| 408 | Command | — | unchecked | 0/3 (3 U) |  |
| 500 | General | — | unchecked | 0/15 (15 U) |  |
| 501 | Beginning Phase | — | unchecked | 0/1 (1 U) |  |
| 502 | Untap Step | — | unchecked | 0/5 (5 U) |  |
| 503 | Upkeep Step | — | unchecked | 0/3 (3 U) |  |
| 504 | Draw Step | — | unchecked | 0/2 (2 U) |  |
| 505 | Main Phase | — | unchecked | 0/10 (10 U) |  |
| 511 | End of Combat Step | — | unchecked | 0/3 (3 U) |  |
| 512 | Ending Phase | — | unchecked | 0/1 (1 U) |  |
| 513 | End Step | — | unchecked | 0/3 (3 U) |  |
| 514 | Cleanup Step | — | unchecked | 0/4 (4 U) |  |
| 703 | Turn-Based Actions | — | unchecked | 0/20 (20 U) |  |
| 725 | Ending Turns and Phases | — | unchecked | 0/15 (15 U) |  |
| 733 | Taking Shortcuts | — | unchecked | 0/12 (12 U) |  |
| 734 | Handling Illegal Actions | — | unchecked | 0/2 (2 U) |  |

### B05 — Combat (506–510) and attack multiple players (802)

Checked. Subrules: 63 C, 14 D, 3 NS, 6 NH, 23 NA, 4 DEF.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 506 | Combat Phase | rules/engine/combat.ts (attackCheck, attackTargets, damagePlan), rules/state/overlay.ts (leave_combat, pruneOverlay, forgetObjects), rules/stack/resolve.ts (tokensEnterAttacking, toBattlefield), rules/engine/conditions.ts (before_attackers, during_combat) | mixed | 29/29 (11 C, 3 D, 1 NS, 13 NA, 1 DEF) | Removal from combat run nine ways: leaving, phasing, Reconnaissance work; a control change never removes (attacker, blocker, attacked planeswalker), and a removed attacker is still hit by its old blocker. Battles can't be attacked; a non-attacking player's "attacking" token joins combat. |
| 507 | Beginning of Combat Step | rules/engine/turn.ts advance, rules/engine/live.ts skipIdle | conforms | 2/2 (1 C, 1 NA) | Both players got priority at beginning of combat; no defender is chosen under 802. |
| 508 | Declare Attackers Step | rules/engine/combat.ts (attackCheck, attackRequirements, unmetAttackRequirements, declareAttackers, legalAttack), rules/engine/live.ts askAttackers, rules/stack/triggers.ts | mixed | 39/39 (24 C, 5 D, 2 NS, 2 NH, 4 NA, 2 DEF) | Who may attack, goad with a tax, costs, reselecting: right. The rule's own 508.1d example is accepted wrong; "attack you" counts a planeswalker (tax, triggers); "attack a player" fires for a planeswalker-only attack; a card put attacking can't pick a planeswalker; banding and battles silent. |
| 509 | Declare Blockers Step | rules/engine/combat.ts (pairProblem, wholeProblems, blockRequirements, bestBlocks, declareBlockers, legalBlocks), rules/engine/live.ts askBlockers | mixed | 23/23 (12 C, 2 D, 4 NH, 4 NA, 1 DEF) | The 509.1c example, lure, menace, landwalk right. "Whenever … blocks" fires per attacker blocked; a two-blocker is let off one of two "must be blocked"; costs to block only noted. |
| 510 | Combat Damage Step | rules/engine/combat.ts (damagePlan, combatDamage, dealDamage), rules/engine/live.ts (askDamage, nextStep AUTO_PASS/autoPass) | mixed | 10/10 (7 C, 3 D) | Assignment (the 510.1c example, trample across attackers, exact totals) right. Nobody gets priority in the combat damage step, raised hand or not; a blocker still hits an attacker removed from combat. |
| 802 | Attack Multiple Players Option | rules/engine/combat.ts (defendersOf, defendingSeat), rules/engine/live.ts askBlockers | mixed | 10/10 (8 C, 1 D, 1 NA) | The 802.2a example and cross-player restrictions right; defenders declare blocks in attack-declaration order, not turn order. |

### B06 — Casting, activating, mana abilities, loyalty, linked abilities

Checked. Subrules: 35 C, 10 D, 2 NS, 6 NH, 2 L, 2 NA, 9 DEF, 24 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 601 | Casting Spells | rules/engine/live.ts Live.cast, requireTargets, askTargets, answer (targets), payMana, payCosts, permissionFor; rules/engine/costs.ts spellCost; rules/engine/altCosts.ts altCosts; rules/engine/timing.ts timingProblem, hasFlash; rules/engine/restrictions.ts castVerdict; rules/stack/resolve.ts targetSlots; hooks/useRulesEngine.ts cardActions | mixed | 24/27 (8 C, 7 D, 1 NS, 6 NH, 1 L, 1 DEF, 3 U) | Order of choices, timing, prohibitions, reversal of an illegal cast, tax/increase/reduction order and locked-in cost all hold. Faults: target answers unchecked, targets after costs, effect-cast spells skip additional costs, a from-graveyard cost increase ignored, Cast offered from graveyard/exile with no permission. |
| 602 | Activating Activated Abilities | rules/engine/live.ts Live.activate, payCosts; rules/engine/timing.ts timingProblem, activationProblem, activationKey; rules/engine/restrictions.ts activateVerdict | mixed | 14/19 (10 C, 1 D, 3 DEF, 5 U) | Controller only, sorcery timing, once each turn (kept across a control change), summoning sickness on {T}/{Q}, abilities from hand and graveyard, source-independent abilities, reversal of illegal activations: all as the rules say. Only the shared target faults of 601.2c differ. |
| 605 | Mana Abilities | rules/engine/live.ts Live.activate (isManaAbility branch), tapSources, flushFlex; rules/engine/manaBoost.ts manaFromTapping, isManaTrigger, restOfManaAbility; rules/engine/timing.ts timingProblem; rules/behaviour/read.ts (isManaAbility) | mixed | 13/13 (9 C, 1 D, 1 L, 1 NA, 1 DEF) | Mana abilities skip the stack, triggered ones resolve at once inside a payment, targeted or loyalty mana uses the stack. Looser than the rule on purpose: any time, no priority needed; a sorcery-only mana ability and a library-moving cost are not held back (made-up cards only). |
| 606 | Loyalty Abilities | rules/engine/timing.ts timingProblem, loyaltyUsedThisTurn, loyaltyAllowance; rules/engine/live.ts Live.activate, payCosts (loyalty) | conforms | 6/6 (4 C, 1 NS, 1 DEF) | Chandra, Torch of Defiance: once a turn per planeswalker, main phase with empty stack, cost paid on activation, a minus beyond the loyalty refused. An added loyalty cost (Carth-like, no deck card) is not read. |
| 607 | Linked Abilities | rules/state/overlay.ts exiledWith; game/types.ts CardInstance.chosen; rules/engine/replace.ts (as_enters_choose, enters_as_copy); rules/engine/statics.ts | mixed | 9/25 (4 C, 1 D, 1 NA, 3 DEF, 16 U) | Two Cemetery Prowlers and two Heraldic Banners each keep their own exiled cards / chosen colour. A permanent entering as a copy of one with an as-enters choice is not asked. Most other kinds of linked pair were not reached. |

### B07 — Triggered and static abilities, resolving, effects, one-shot effects

Checked. Subrules: 51 C, 11 D, 3 NH, 18 NA, 8 DEF, 13 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 603 | Handling Triggered Abilities | rules/stack/triggers.ts (detectTriggers, matches, LOOKS_BACK), rules/engine/run.ts (settle, detectAndRemember, delayedMatches), rules/stack/stack.ts (trigger, order_triggers, flushTriggers), rules/stack/resolve.ts (reflexive, condition) | mixed | 43/47 (25 C, 4 D, 2 NH, 10 NA, 2 DEF, 4 U) | About 30 scenes with deck and made-up cards. APNAP order, intervening if, may/unless, simultaneous entry, look-back deaths, delayed triggers and timing conform. Wrong: reflexive "that creature's power" (B07-01), counters given on entering (B07-05), Aura returning itself (B07-07), modal trigger mode check (B07-08); no state triggers (by-hand note). |
| 604 | Handling Static Abilities | rules/engine/statics.ts, characteristics.ts, objects.ts (objInfo off the battlefield), restrictions.ts | mixed | 7/8 (4 C, 1 D, 2 DEF, 1 U) | Lord bonus, moved Equipment, "can't be countered" on the stack conform. Characteristic-defining abilities do not work in graveyards and libraries (changeling, */*): B07-06. |
| 608 | Resolving Spells and Abilities | rules/stack/resolve.ts (resolveItem, targetLegal, may/ifDo), rules/engine/live.ts (resolution, cast during resolution, dash) | mixed | 20/24 (13 C, 4 D, 3 NA, 4 U) | Fizzle, partial fizzle, order of instructions, cascade, last-known power, graveyard as the last step, copies of permanent spells conform. Wrong: a flickered target is still hit (B07-02); "you may X. If you do" pays off without X (B07-03). |
| 609 | Effects | rules/stack/resolve.ts, rules/engine/shields.ts, rules/engine/live.ts (anyManaType) | conforms | 9/12 (6 C, 3 DEF, 3 U) | As much as possible (discard, mill, sacrifice), Grenzo's any-colour mana, Deflecting Palm's source choice all conform in scenes. 609.4a, 609.7b–c not reached. |
| 610 | One-Shot Effects | rules/stack/resolve.ts (exile … until source_leaves), rules/engine/run.ts (delayed triggers) | differs | 12/13 (3 C, 2 D, 1 NH, 5 NA, 1 DEF, 1 U) | Banishing Light / Grasp of Fate: nothing exiled when the source left first (right); the return goes on the stack as a trigger instead of happening at once (B07-04). "Phase out until" is unparsed (no deck card). |

### B08 — Continuous effects, text-changing, layers

Checked. Subrules: 24 C, 19 D, 5 NH, 13 NA, 4 DEF.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 611 | Continuous Effects | rules/state/overlay.ts (Pump, Continuous, ends, pruneOverlay), rules/stack/resolve.ts (pump / grant / becomes / gain_control / rule), rules/engine/statics.ts activeStatics | mixed | 13/13 (5 C, 3 D, 2 NH, 3 DEF) | Ran durations (3 seats), lock-in vs statics, Master Thief, Yedora's "it's a Forest land", statics as a permanent enters. Differs: mass "can't block this turn" is locked to the creatures present; "as long as you control this" ignores a control change; a colour-dependent static misses colour changes. |
| 612 | Text-Changing Effects | rules/engine/characteristics.ts (no layer 3; `becomes.name`), rules/behaviour/read.ts | not implemented | 11/11 (1 C, 1 NH, 8 NA, 1 DEF) | No deck card changes text; a made-up one gets an honest by-hand note. Setting a name works for The Irencrag; Witness Protection is a by-hand note. |
| 613 | Interaction of Continuous Effects | rules/engine/characteristics.ts compute, rules/engine/statics.ts (activeStatics, timestampOf, withGrantedAbilities), rules/state/overlay.ts (entered, effects, pumps), rules/engine/conditions.ts evalAmount | mixed | 41/41 (18 C, 16 D, 2 NH, 5 NA) | Layers 1, 2, 4–7c and timestamps between statics and resolved effects conform in 20 scenes. Differs: no dependencies (Life and Limb / Ambush Commander / Song of the Dryads with Yavimaya, Ashaya), no new timestamp on attach / face-up, counts and colour filters inside the layers use printed values, The Wondrous Wasp only strips keywords, lost CDA leaves no P/T, changeling lost with abilities. Switching (7d) and text (3) are honest notes. |

### B09 — Replacement and prevention effects and their interaction

Checked. Subrules: 36 C, 9 D, 1 NS, 2 NH, 4 NA, 6 DEF, 2 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 614 | Replacement Effects | rules/engine/replace.ts replaceEvents / destination / entryEvents; rules/engine/run.ts settle (regenerate, umbraArmor, "can't" filters, face-up counters); rules/engine/turn.ts skips; rules/stack/resolve.ts (skip, regenerate, exile_if_dies); rules/sba/commander.ts (903.9a) and destination (903.9b) | mixed | 34/36 (21 C, 4 D, 1 NS, 2 NH, 2 NA, 4 DEF, 2 U) | Ran 12 scripts with deck cards and made-up cards. Most of 614 conforms (instead, skip step, regeneration, enters with/as, once per event, self-replacement, can't). Wrong: copies miss the copied card's enter effects, "permanents enter tapped" taps itself, life paid when it can't be, skip-a-turn ignored, by-hand draw replacement loses on an empty library, finality counters ignored. |
| 615 | Prevention Effects | rules/engine/replace.ts modifyDamage; rules/engine/shields.ts shieldEvents; rules/stack/resolve.ts prevent_damage; rules/engine/combat.ts (damage plan, used shields); rules/engine/protection.ts | mixed | 15/15 (11 C, 1 D, 1 NA, 2 DEF) | Ran Fog, Inkshield, Deflecting Palm, Gisela, Questing Beast and made-up shields in combat and with spells. Conforms except the order of a numbered shield against doublers (made-up only) and the order of shields with follow-ups against partial prevention. |
| 616 | Interaction of Replacement and/or Prevention Effects | rules/engine/replace.ts ordered() (picks an order, never asks), destination() (first effect found), entryEvents (own then others), modifyDamage (steps, then numbered and follow-up shields last) | differs | 9/9 (4 C, 4 D, 1 NA) | The affected player is never asked. For counters/tokens/damage the engine picks an order and says so; that pick is wrong for unwanted counters. For zone changes it applies the first effect on the table with no note; for draws only one replacement. Self-replacement first, nested events and newly applicable effects conform. |

### B10 — Additional rules general, state-based actions, coins, dice

Checked. Subrules: 38 C, 4 D, 8 NS, 18 NH, 15 NA, 11 DEF, 3 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 700 | General | rules/engine/live.ts cast() + unavailableModes() + trigger modes (modal); rules/engine/objects.ts fitsObject (historic, modified, outlaw); rules/engine/conditions.ts (devotion, party); rules/stack/triggers.ts | mixed | 33/36 (16 C, 1 D, 1 NS, 9 NH, 1 NA, 5 DEF, 3 U) | Modal spells, dies, devotion, historic, party, modified, descended, outlaw run with deck cards: conform. Mode lists are not checked when they come as the action or a trigger answer (B10-03); "Equip worthy" cannot be activated (B10-09); piles and several no-deck-card terms are by hand. |
| 704 | State-Based Actions | rules/engine/run.ts settle() (the check loop); rules/sba/commander.ts checkCommanderStateBasedActions(); rules/state/overlay.ts (damage, deathtouch, entered) | mixed | 40/40 (19 C, 3 D, 7 NS, 2 NH, 4 NA, 5 DEF) | 60+ scenes: players, tokens, copies, toughness, damage, loyalty, legend, Auras, Equipment, Sagas, commander damage and return, cleanup, resolution all conform. Wrong: last known information inside one check (B10-01), the deathtouch mark outliving the check (B10-02), world-rule tie (B10-05); battles, Roles, counter caps and attached creatures are not handled (B10-04, -06, -07, -08). |
| 705 | Flipping a Coin | none (rules/behaviour/read.ts does not read coin flips) | not implemented | 3/3 (2 NH, 1 NA) | No deck card flips a coin. A made-up card is left by hand with a note. |
| 706 | Rolling a Die | rules/stack/resolve.ts roll question; rules/engine/live.ts answer check | mixed | 18/18 (3 C, 5 NH, 9 NA, 1 DEF) | Ancient Copper Dragon: d20 asked, out-of-range answers refused, result used. Modifiers, results tables, rerolls: no deck card, made-up cards left by hand with a note. |

### B11a — Copying, face-down, split, flip, leveler, double-faced

**Not finished: rows below are as far as the council got.** Subrules: 120 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 707 | Copying Objects | — | unchecked | 0/33 (33 U) |  |
| 708 | Face-Down Spells and Permanents | — | unchecked | 0/14 (14 U) |  |
| 709 | Split Cards | — | unchecked | 0/22 (22 U) |  |
| 710 | Flip Cards | — | unchecked | 0/8 (8 U) |  |
| 711 | Leveler Cards | — | unchecked | 0/9 (9 U) |  |
| 712 | Double-Faced Cards | — | unchecked | 0/34 (34 U) |  |

### B11b — Meld to day/night (713–732)

**Not finished: rows below are as far as the council got.** Subrules: 198 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 713 | Meld Cards | — | unchecked | 0/27 (27 U) |  |
| 714 | Substitute Cards | — | unchecked | 0/8 (8 U) |  |
| 715 | Saga Cards | — | unchecked | 0/13 (13 U) |  |
| 716 | Adventurer Cards | — | unchecked | 0/12 (12 U) |  |
| 717 | Class Cards | — | unchecked | 0/8 (8 U) |  |
| 718 | Attraction Cards | — | unchecked | 0/9 (9 U) |  |
| 719 | Prototype Cards | — | unchecked | 0/10 (10 U) |  |
| 720 | Case Cards | — | unchecked | 0/6 (6 U) |  |
| 721 | Omen Cards | — | unchecked | 0/12 (12 U) |  |
| 722 | Station Cards | — | unchecked | 0/7 (7 U) |  |
| 723 | Preparation Cards | — | unchecked | 0/12 (12 U) |  |
| 724 | Controlling Another Player | — | unchecked | 0/13 (13 U) |  |
| 726 | The Monarch | — | unchecked | 0/5 (5 U) |  |
| 727 | The Initiative | — | unchecked | 0/5 (5 U) |  |
| 728 | Restarting the Game | — | unchecked | 0/9 (9 U) |  |
| 729 | Rad Counters | — | unchecked | 0/2 (2 U) |  |
| 730 | Subgames | — | unchecked | 0/16 (16 U) |  |
| 731 | Merging with Permanents | — | unchecked | 0/18 (18 U) |  |
| 732 | Day and Night | — | unchecked | 0/6 (6 U) |  |

### B12a — Keyword actions 701.2–701.37

**Not finished: rows below are as far as the council got.** Subrules: 133 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 701.2 | Activate | — | unchecked | 0/1 (1 U) |  |
| 701.3 | Attach | — | unchecked | 0/4 (4 U) |  |
| 701.4 | Behold | — | unchecked | 0/2 (2 U) |  |
| 701.5 | Cast | — | unchecked | 0/2 (2 U) |  |
| 701.6 | Counter | — | unchecked | 0/2 (2 U) |  |
| 701.7 | Create | — | unchecked | 0/3 (3 U) |  |
| 701.8 | Destroy | — | unchecked | 0/3 (3 U) |  |
| 701.9 | Discard | — | unchecked | 0/3 (3 U) |  |
| 701.10 | Double | — | unchecked | 0/7 (7 U) |  |
| 701.11 | Triple | — | unchecked | 0/3 (3 U) |  |
| 701.12 | Exchange | — | unchecked | 0/8 (8 U) |  |
| 701.13 | Exile | — | unchecked | 0/1 (1 U) |  |
| 701.14 | Fight | — | unchecked | 0/4 (4 U) |  |
| 701.15 | Goad | — | unchecked | 0/4 (4 U) |  |
| 701.16 | Investigate | — | unchecked | 0/1 (1 U) |  |
| 701.17 | Mill | — | unchecked | 0/4 (4 U) |  |
| 701.18 | Play | — | unchecked | 0/5 (5 U) |  |
| 701.19 | Regenerate | — | unchecked | 0/3 (3 U) |  |
| 701.20 | Reveal | — | unchecked | 0/5 (5 U) |  |
| 701.21 | Sacrifice | — | unchecked | 0/1 (1 U) |  |
| 701.22 | Scry | — | unchecked | 0/4 (4 U) |  |
| 701.23 | Search | — | unchecked | 0/10 (10 U) |  |
| 701.24 | Shuffle | — | unchecked | 0/7 (7 U) |  |
| 701.25 | Surveil | — | unchecked | 0/4 (4 U) |  |
| 701.26 | Tap and Untap | — | unchecked | 0/2 (2 U) |  |
| 701.27 | Transform | — | unchecked | 0/10 (10 U) |  |
| 701.28 | Convert | — | unchecked | 0/8 (8 U) |  |
| 701.29 | Fateseal | — | unchecked | 0/1 (1 U) |  |
| 701.30 | Clash | — | unchecked | 0/4 (4 U) |  |
| 701.31 | Planeswalk | — | unchecked | 0/4 (4 U) |  |
| 701.32 | Set in Motion | — | unchecked | 0/3 (3 U) |  |
| 701.33 | Abandon | — | unchecked | 0/2 (2 U) |  |
| 701.34 | Proliferate | — | unchecked | 0/2 (2 U) |  |
| 701.35 | Detain | — | unchecked | 0/1 (1 U) |  |
| 701.36 | Populate | — | unchecked | 0/2 (2 U) |  |
| 701.37 | Monstrosity | — | unchecked | 0/3 (3 U) |  |

### B12b — Keyword actions 701.38–701.73

**Not finished: rows below are as far as the council got.** Subrules: 100 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 701.38 | Vote | — | unchecked | 0/4 (4 U) |  |
| 701.39 | Bolster | — | unchecked | 0/1 (1 U) |  |
| 701.40 | Manifest | — | unchecked | 0/8 (8 U) |  |
| 701.41 | Support | — | unchecked | 0/1 (1 U) |  |
| 701.42 | Meld | — | unchecked | 0/3 (3 U) |  |
| 701.43 | Exert | — | unchecked | 0/4 (4 U) |  |
| 701.44 | Explore | — | unchecked | 0/4 (4 U) |  |
| 701.45 | Assemble | — | unchecked | 0/1 (1 U) |  |
| 701.46 | Adapt | — | unchecked | 0/1 (1 U) |  |
| 701.47 | Amass | — | unchecked | 0/4 (4 U) |  |
| 701.48 | Learn | — | unchecked | 0/1 (1 U) |  |
| 701.49 | Venture into the Dungeon | — | unchecked | 0/4 (4 U) |  |
| 701.50 | Connive | — | unchecked | 0/6 (6 U) |  |
| 701.51 | Open an Attraction | — | unchecked | 0/3 (3 U) |  |
| 701.52 | Roll to Visit Your Attractions | — | unchecked | 0/1 (1 U) |  |
| 701.53 | Incubate | — | unchecked | 0/2 (2 U) |  |
| 701.54 | The Ring Tempts You | — | unchecked | 0/5 (5 U) |  |
| 701.55 | Face a Villainous Choice | — | unchecked | 0/4 (4 U) |  |
| 701.56 | Time Travel | — | unchecked | 0/1 (1 U) |  |
| 701.57 | Discover | — | unchecked | 0/3 (3 U) |  |
| 701.58 | Cloak | — | unchecked | 0/8 (8 U) |  |
| 701.59 | Collect Evidence | — | unchecked | 0/3 (3 U) |  |
| 701.60 | Suspect | — | unchecked | 0/4 (4 U) |  |
| 701.61 | Forage | — | unchecked | 0/1 (1 U) |  |
| 701.62 | Manifest Dread | — | unchecked | 0/2 (2 U) |  |
| 701.63 | Endure | — | unchecked | 0/2 (2 U) |  |
| 701.64 | Harness | — | unchecked | 0/2 (2 U) |  |
| 701.65 | Airbend | — | unchecked | 0/2 (2 U) |  |
| 701.66 | Earthbend | — | unchecked | 0/2 (2 U) |  |
| 701.67 | Waterbend | — | unchecked | 0/3 (3 U) |  |
| 701.68 | Blight | — | unchecked | 0/4 (4 U) |  |
| 701.69 | Heal | — | unchecked | 0/1 (1 U) |  |
| 701.70 | Recruit | — | unchecked | 0/1 (1 U) |  |
| 701.71 | Empower Jace | — | unchecked | 0/1 (1 U) |  |
| 701.72 | Assimilate | — | unchecked | 0/3 (3 U) |  |

### B13a — Keyword abilities 702.2–702.50

**Not finished: rows below are as far as the council got.** Subrules: 197 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.2 | Deathtouch | — | unchecked | 0/6 (6 U) |  |
| 702.3 | Defender | — | unchecked | 0/3 (3 U) |  |
| 702.4 | Double Strike | — | unchecked | 0/5 (5 U) |  |
| 702.5 | Enchant | — | unchecked | 0/4 (4 U) |  |
| 702.6 | Equip | — | unchecked | 0/5 (5 U) |  |
| 702.7 | First Strike | — | unchecked | 0/4 (4 U) |  |
| 702.8 | Flash | — | unchecked | 0/2 (2 U) |  |
| 702.9 | Flying | — | unchecked | 0/3 (3 U) |  |
| 702.10 | Haste | — | unchecked | 0/4 (4 U) |  |
| 702.11 | Hexproof | — | unchecked | 0/8 (8 U) |  |
| 702.12 | Indestructible | — | unchecked | 0/3 (3 U) |  |
| 702.13 | Intimidate | — | unchecked | 0/3 (3 U) |  |
| 702.14 | Landwalk | — | unchecked | 0/5 (5 U) |  |
| 702.15 | Lifelink | — | unchecked | 0/6 (6 U) |  |
| 702.16 | Protection | — | unchecked | 0/14 (14 U) |  |
| 702.17 | Reach | — | unchecked | 0/3 (3 U) |  |
| 702.18 | Shroud | — | unchecked | 0/2 (2 U) |  |
| 702.19 | Trample | — | unchecked | 0/7 (7 U) |  |
| 702.20 | Vigilance | — | unchecked | 0/3 (3 U) |  |
| 702.21 | Ward | — | unchecked | 0/2 (2 U) |  |
| 702.22 | Banding | — | unchecked | 0/12 (12 U) |  |
| 702.23 | Rampage | — | unchecked | 0/3 (3 U) |  |
| 702.24 | Cumulative Upkeep | — | unchecked | 0/2 (2 U) |  |
| 702.25 | Flanking | — | unchecked | 0/2 (2 U) |  |
| 702.26 | Phasing | — | unchecked | 0/14 (14 U) |  |
| 702.27 | Buyback | — | unchecked | 0/1 (1 U) |  |
| 702.28 | Shadow | — | unchecked | 0/3 (3 U) |  |
| 702.29 | Cycling | — | unchecked | 0/6 (6 U) |  |
| 702.30 | Echo | — | unchecked | 0/2 (2 U) |  |
| 702.31 | Horsemanship | — | unchecked | 0/3 (3 U) |  |
| 702.32 | Fading | — | unchecked | 0/1 (1 U) |  |
| 702.33 | Kicker | — | unchecked | 0/8 (8 U) |  |
| 702.34 | Flashback | — | unchecked | 0/1 (1 U) |  |
| 702.35 | Madness | — | unchecked | 0/3 (3 U) |  |
| 702.36 | Fear | — | unchecked | 0/3 (3 U) |  |
| 702.37 | Morph | — | unchecked | 0/7 (7 U) |  |
| 702.38 | Amplify | — | unchecked | 0/2 (2 U) |  |
| 702.39 | Provoke | — | unchecked | 0/2 (2 U) |  |
| 702.40 | Storm | — | unchecked | 0/2 (2 U) |  |
| 702.41 | Affinity | — | unchecked | 0/2 (2 U) |  |
| 702.42 | Entwine | — | unchecked | 0/2 (2 U) |  |
| 702.43 | Modular | — | unchecked | 0/2 (2 U) |  |
| 702.44 | Sunburst | — | unchecked | 0/4 (4 U) |  |
| 702.45 | Bushido | — | unchecked | 0/2 (2 U) |  |
| 702.46 | Soulshift | — | unchecked | 0/2 (2 U) |  |
| 702.47 | Splice | — | unchecked | 0/5 (5 U) |  |
| 702.48 | Offering | — | unchecked | 0/3 (3 U) |  |
| 702.49 | Ninjutsu | — | unchecked | 0/4 (4 U) |  |
| 702.50 | Epic | — | unchecked | 0/2 (2 U) |  |

### B13b — Keyword abilities 702.51–702.100

**Not finished: rows below are as far as the council got.** Subrules: 117 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.51 | Convoke | — | unchecked | 0/4 (4 U) |  |
| 702.52 | Dredge | — | unchecked | 0/2 (2 U) |  |
| 702.53 | Transmute | — | unchecked | 0/2 (2 U) |  |
| 702.54 | Bloodthirst | — | unchecked | 0/3 (3 U) |  |
| 702.55 | Haunt | — | unchecked | 0/3 (3 U) |  |
| 702.56 | Replicate | — | unchecked | 0/2 (2 U) |  |
| 702.57 | Forecast | — | unchecked | 0/2 (2 U) |  |
| 702.58 | Graft | — | unchecked | 0/2 (2 U) |  |
| 702.59 | Recover | — | unchecked | 0/1 (1 U) |  |
| 702.60 | Ripple | — | unchecked | 0/2 (2 U) |  |
| 702.61 | Split Second | — | unchecked | 0/3 (3 U) |  |
| 702.62 | Suspend | — | unchecked | 0/4 (4 U) |  |
| 702.63 | Vanishing | — | unchecked | 0/3 (3 U) |  |
| 702.64 | Absorb | — | unchecked | 0/3 (3 U) |  |
| 702.65 | Aura Swap | — | unchecked | 0/2 (2 U) |  |
| 702.66 | Delve | — | unchecked | 0/3 (3 U) |  |
| 702.67 | Fortify | — | unchecked | 0/3 (3 U) |  |
| 702.68 | Frenzy | — | unchecked | 0/2 (2 U) |  |
| 702.69 | Gravestorm | — | unchecked | 0/2 (2 U) |  |
| 702.70 | Poisonous | — | unchecked | 0/2 (2 U) |  |
| 702.71 | Transfigure | — | unchecked | 0/1 (1 U) |  |
| 702.72 | Champion | — | unchecked | 0/3 (3 U) |  |
| 702.73 | Changeling | — | unchecked | 0/1 (1 U) |  |
| 702.74 | Evoke | — | unchecked | 0/1 (1 U) |  |
| 702.75 | Hideaway | — | unchecked | 0/2 (2 U) |  |
| 702.76 | Prowl | — | unchecked | 0/1 (1 U) |  |
| 702.77 | Reinforce | — | unchecked | 0/2 (2 U) |  |
| 702.78 | Conspire | — | unchecked | 0/2 (2 U) |  |
| 702.79 | Persist | — | unchecked | 0/1 (1 U) |  |
| 702.80 | Wither | — | unchecked | 0/4 (4 U) |  |
| 702.81 | Retrace | — | unchecked | 0/1 (1 U) |  |
| 702.82 | Devour | — | unchecked | 0/3 (3 U) |  |
| 702.83 | Exalted | — | unchecked | 0/2 (2 U) |  |
| 702.84 | Unearth | — | unchecked | 0/1 (1 U) |  |
| 702.85 | Cascade | — | unchecked | 0/3 (3 U) |  |
| 702.86 | Annihilator | — | unchecked | 0/2 (2 U) |  |
| 702.87 | Level Up | — | unchecked | 0/3 (3 U) |  |
| 702.88 | Rebound | — | unchecked | 0/3 (3 U) |  |
| 702.89 | Umbra Armor | — | unchecked | 0/2 (2 U) |  |
| 702.90 | Infect | — | unchecked | 0/6 (6 U) |  |
| 702.91 | Battle Cry | — | unchecked | 0/2 (2 U) |  |
| 702.92 | Living Weapon | — | unchecked | 0/1 (1 U) |  |
| 702.93 | Undying | — | unchecked | 0/1 (1 U) |  |
| 702.94 | Miracle | — | unchecked | 0/2 (2 U) |  |
| 702.95 | Soulbond | — | unchecked | 0/5 (5 U) |  |
| 702.96 | Overload | — | unchecked | 0/3 (3 U) |  |
| 702.97 | Scavenge | — | unchecked | 0/1 (1 U) |  |
| 702.98 | Unleash | — | unchecked | 0/1 (1 U) |  |
| 702.99 | Cipher | — | unchecked | 0/3 (3 U) |  |
| 702.100 | Evolve | — | unchecked | 0/4 (4 U) |  |

### B13c — Keyword abilities 702.101–702.150

**Not finished: rows below are as far as the council got.** Subrules: 138 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.101 | Extort | — | unchecked | 0/2 (2 U) |  |
| 702.102 | Fuse | — | unchecked | 0/4 (4 U) |  |
| 702.103 | Bestow | — | unchecked | 0/7 (7 U) |  |
| 702.104 | Tribute | — | unchecked | 0/2 (2 U) |  |
| 702.105 | Dethrone | — | unchecked | 0/2 (2 U) |  |
| 702.106 | Hidden Agenda | — | unchecked | 0/6 (6 U) |  |
| 702.107 | Outlast | — | unchecked | 0/1 (1 U) |  |
| 702.108 | Prowess | — | unchecked | 0/2 (2 U) |  |
| 702.109 | Dash | — | unchecked | 0/1 (1 U) |  |
| 702.110 | Exploit | — | unchecked | 0/2 (2 U) |  |
| 702.111 | Menace | — | unchecked | 0/3 (3 U) |  |
| 702.112 | Renown | — | unchecked | 0/3 (3 U) |  |
| 702.113 | Awaken | — | unchecked | 0/2 (2 U) |  |
| 702.114 | Devoid | — | unchecked | 0/1 (1 U) |  |
| 702.115 | Ingest | — | unchecked | 0/2 (2 U) |  |
| 702.116 | Myriad | — | unchecked | 0/2 (2 U) |  |
| 702.117 | Surge | — | unchecked | 0/1 (1 U) |  |
| 702.118 | Skulk | — | unchecked | 0/3 (3 U) |  |
| 702.119 | Emerge | — | unchecked | 0/3 (3 U) |  |
| 702.120 | Escalate | — | unchecked | 0/1 (1 U) |  |
| 702.121 | Melee | — | unchecked | 0/2 (2 U) |  |
| 702.122 | Crew | — | unchecked | 0/5 (5 U) |  |
| 702.123 | Fabricate | — | unchecked | 0/2 (2 U) |  |
| 702.124 | Partner | — | unchecked | 0/13 (13 U) |  |
| 702.125 | Undaunted | — | unchecked | 0/3 (3 U) |  |
| 702.126 | Improvise | — | unchecked | 0/3 (3 U) |  |
| 702.127 | Aftermath | — | unchecked | 0/1 (1 U) |  |
| 702.128 | Embalm | — | unchecked | 0/2 (2 U) |  |
| 702.129 | Eternalize | — | unchecked | 0/1 (1 U) |  |
| 702.130 | Afflict | — | unchecked | 0/2 (2 U) |  |
| 702.131 | Ascend | — | unchecked | 0/4 (4 U) |  |
| 702.132 | Assist | — | unchecked | 0/1 (1 U) |  |
| 702.133 | Jump-Start | — | unchecked | 0/1 (1 U) |  |
| 702.134 | Mentor | — | unchecked | 0/3 (3 U) |  |
| 702.135 | Afterlife | — | unchecked | 0/2 (2 U) |  |
| 702.136 | Riot | — | unchecked | 0/2 (2 U) |  |
| 702.137 | Spectacle | — | unchecked | 0/1 (1 U) |  |
| 702.138 | Escape | — | unchecked | 0/4 (4 U) |  |
| 702.139 | Companion | — | unchecked | 0/4 (4 U) |  |
| 702.140 | Mutate | — | unchecked | 0/6 (6 U) |  |
| 702.141 | Encore | — | unchecked | 0/1 (1 U) |  |
| 702.142 | Boast | — | unchecked | 0/2 (2 U) |  |
| 702.143 | Foretell | — | unchecked | 0/6 (6 U) |  |
| 702.144 | Demonstrate | — | unchecked | 0/1 (1 U) |  |
| 702.145 | Daybound and Nightbound | — | unchecked | 0/7 (7 U) |  |
| 702.146 | Disturb | — | unchecked | 0/2 (2 U) |  |
| 702.147 | Decayed | — | unchecked | 0/1 (1 U) |  |
| 702.148 | Cleave | — | unchecked | 0/2 (2 U) |  |
| 702.149 | Training | — | unchecked | 0/3 (3 U) |  |
| 702.150 | Compleated | — | unchecked | 0/1 (1 U) |  |

### B13d — Keyword abilities 702.151–702.197

**Not finished: rows below are as far as the council got.** Subrules: 122 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.151 | Reconfigure | — | unchecked | 0/2 (2 U) |  |
| 702.152 | Blitz | — | unchecked | 0/2 (2 U) |  |
| 702.153 | Casualty | — | unchecked | 0/2 (2 U) |  |
| 702.154 | Enlist | — | unchecked | 0/4 (4 U) |  |
| 702.155 | Read Ahead | — | unchecked | 0/3 (3 U) |  |
| 702.156 | Ravenous | — | unchecked | 0/1 (1 U) |  |
| 702.157 | Squad | — | unchecked | 0/2 (2 U) |  |
| 702.158 | Space Sculptor | — | unchecked | 0/5 (5 U) |  |
| 702.159 | Visit | — | unchecked | 0/2 (2 U) |  |
| 702.160 | Prototype | — | unchecked | 0/1 (1 U) |  |
| 702.161 | Living Metal | — | unchecked | 0/1 (1 U) |  |
| 702.162 | More Than Meets the Eye | — | unchecked | 0/1 (1 U) |  |
| 702.163 | For Mirrodin! | — | unchecked | 0/1 (1 U) |  |
| 702.164 | Toxic | — | unchecked | 0/3 (3 U) |  |
| 702.165 | Backup | — | unchecked | 0/4 (4 U) |  |
| 702.166 | Bargain | — | unchecked | 0/4 (4 U) |  |
| 702.167 | Craft | — | unchecked | 0/3 (3 U) |  |
| 702.168 | Disguise | — | unchecked | 0/6 (6 U) |  |
| 702.169 | Solved | — | unchecked | 0/4 (4 U) |  |
| 702.170 | Plot | — | unchecked | 0/6 (6 U) |  |
| 702.171 | Saddle | — | unchecked | 0/3 (3 U) |  |
| 702.172 | Spree | — | unchecked | 0/2 (2 U) |  |
| 702.173 | Freerunning | — | unchecked | 0/1 (1 U) |  |
| 702.174 | Gift | — | unchecked | 0/12 (12 U) |  |
| 702.175 | Offspring | — | unchecked | 0/2 (2 U) |  |
| 702.176 | Impending | — | unchecked | 0/1 (1 U) |  |
| 702.177 | Exhaust | — | unchecked | 0/2 (2 U) |  |
| 702.178 | Max Speed | — | unchecked | 0/2 (2 U) |  |
| 702.179 | Start Your Engines! | — | unchecked | 0/6 (6 U) |  |
| 702.180 | Harmonize | — | unchecked | 0/2 (2 U) |  |
| 702.181 | Mobilize | — | unchecked | 0/1 (1 U) |  |
| 702.182 | Job Select | — | unchecked | 0/1 (1 U) |  |
| 702.183 | Tiered | — | unchecked | 0/1 (1 U) |  |
| 702.184 | Station | — | unchecked | 0/3 (3 U) |  |
| 702.185 | Warp | — | unchecked | 0/3 (3 U) |  |
| 702.186 | ∞ (Infinity) | — | unchecked | 0/2 (2 U) |  |
| 702.187 | Mayhem | — | unchecked | 0/3 (3 U) |  |
| 702.188 | Web-slinging | — | unchecked | 0/1 (1 U) |  |
| 702.189 | Firebending | — | unchecked | 0/2 (2 U) |  |
| 702.190 | Sneak | — | unchecked | 0/2 (2 U) |  |
| 702.191 | Increment | — | unchecked | 0/2 (2 U) |  |
| 702.192 | Paradigm | — | unchecked | 0/1 (1 U) |  |
| 702.193 | Power-up | — | unchecked | 0/2 (2 U) |  |
| 702.194 | Teamwork | — | unchecked | 0/3 (3 U) |  |
| 702.195 | Storied | — | unchecked | 0/3 (3 U) |  |
| 702.196 | Beam me up | — | unchecked | 0/2 (2 U) |  |

### B14 — Multiplayer (8xx) and Commander (9xx)

**Not finished: rows below are as far as the council got.** Subrules: 303 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 800 | General | — | unchecked | 0/21 (21 U) |  |
| 801 | Limited Range of Influence Option | — | unchecked | 0/28 (28 U) |  |
| 802 | Attack Multiple Players Option | — | unchecked | 0/10 (10 U) |  |
| 803 | Attack Left and Attack Right Options | — | unchecked | 0/3 (3 U) |  |
| 804 | Deploy Creatures Option | — | unchecked | 0/2 (2 U) |  |
| 805 | Shared Team Turns Option | — | unchecked | 0/25 (25 U) |  |
| 806 | Free-for-All Variant | — | unchecked | 0/6 (6 U) |  |
| 807 | Grand Melee Variant | — | unchecked | 0/20 (20 U) |  |
| 808 | Team vs. Team Variant | — | unchecked | 0/7 (7 U) |  |
| 809 | Emperor Variant | — | unchecked | 0/14 (14 U) |  |
| 810 | Two-Headed Giant Variant | — | unchecked | 0/27 (27 U) |  |
| 811 | Alternating Teams Variant | — | unchecked | 0/8 (8 U) |  |
| 900 | General | — | unchecked | 0/2 (2 U) |  |
| 901 | Planechase | — | unchecked | 0/35 (35 U) |  |
| 902 | Vanguard | — | unchecked | 0/9 (9 U) |  |
| 903 | Commander | — | unchecked | 0/50 (50 U) |  |
| 904 | Archenemy | — | unchecked | 0/22 (22 U) |  |
| 905 | Conspiracy Draft | — | unchecked | 0/14 (14 U) |  |
