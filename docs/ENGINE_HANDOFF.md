# Rules engine and virtual table: operator guide

One page for whoever owns the engine next. Code wins over this file; update it when the process changes.

## What it is

Remote Commander games on a virtual table, plus a rules engine that runs them. Both sit behind Labs switches: **Virtual table**, then **Rules engine**. With the engine switch off, the board must behave exactly as before. Gabo (owner) play-tests on phones with friends and sends reports; those reports are the work queue.

## Architecture map

| Area | Where | Notes |
|---|---|---|
| Event-sourced table | `game/` | core reducer, `view.ts` (per-seat redaction), `validate.ts`, `faceDown.ts` |
| Engine core | `rules/` | stack, triggers (APNAP), layers in `rules/state/overlay.ts`, SBAs in `rules/sba/` |
| Combat | `rules/engine/combat.ts` | blocks, damage plan, no blocker ordering (510.1c, post-2024) |
| Mana and costs | `rules/engine/mana.ts`, `costs.ts`, `manaBoost.ts` | pay sheet, discounts, X, floating pool |
| Engine → table | `rules/engine/live.ts` | engine steps become table events; auto-pass in `autopass.ts` |
| Card records | `rules/data/behaviours/*` → `rules/data/records.json` | ~1,346 cards; rebuild with `npx tsx rules/scripts/build-records.ts` after any council merge |
| Text reader | `rules/behaviour/` | fallback when a card has no record |
| Records API | `/api/table/records` | matched by oracle id or name; also bundled into the table server |
| CR lookup | `rules/cr/` | `npx tsx rules/scripts/cr.ts 702.19b`. CR text is gitignored: never commit Wizards' text |
| UI | `components/table/` | GoldfishTable, TableSheets, RulesPanel, ManaPips, cardIcons, manaGlyphs, OpponentStrip |
| Hooks | `hooks/useRulesEngine.ts`, `useGoldfish.ts`, `useSharedTable.ts` | |
| Screens | `app/table/[deckId].tsx` (solo, resume via expo-file-system), `app/table/live/[matchId].tsx` | |
| Table server | `table-server/` | Cloudflare Durable Object, worker `sliver-table`, https://sliver-table.assegabriel.workers.dev (account assegabriel@gmail.com, secrets set). Runs the same engine. Starts after mulligans, only if the HOST has Labs Rules engine on |
| Council | `rules/COUNCIL.md`, `rules/scripts/council.ts` | builds per-card records; not automatic yet |
| AI opponent | `rules/ai/`, `hooks/useAiOpponent.ts`, `game/logText.ts` | solo "play against the computer"; runs on the phone, picks legal engine actions; see the section at the end |

## Test and diagnostic tools

- Jest: `npx jest --watchAll=false rules game table hooks` (~1,600 passing; add `i18n` for the locale parity test). 46 service unit tests already fail at HEAD; ignore them.
- Coverage census: `npx tsx rules/scripts/engine-census.ts --write` (every ability of every deck card; see "Engine coverage" at the end).
- Trigger bench: `npx tsx rules/scripts/trigger-bench.ts` (168/168).
- Judge-sim: `npx tsx rules/scripts/judge-sim.ts --seed N` (add `--decks "A,B,C,D"`, `NODE_OPTIONS=--max-old-space-size=1536`). Probes in `rules/scripts/judge-sim/probes/`. Round 1: `docs/JUDGE_SIM_FINDINGS.md` (all 50 resolved). Round 2: `docs/JUDGE_SIM_ROUND2_FINDINGS.md`.
- Solo sim / profiling: `npx tsx rules/scripts/solo-sim.ts`.
- AI-vs-AI sim on the real app decks: `npx tsx rules/scripts/ai-sim.ts --games 62 --turns 40` (`--seed`, `--decks "A,B"`, `TRACE=1`). Needs `rules/data/generated` (app-decks.json + oracle bulk; gitignored, symlink it from the main checkout).
- A game someone sent ("Game log for debugging"): `npx tsx rules/scripts/replay-solo-log.ts <file> --list` (see "Solo game logs" at the end).
- Table smoke: `table-server/scripts/rules-smoke.cts` (see ship step 2).
- **All gates at once: `bash rules/scripts/gates.sh <folder for the outputs> [types replay jest key phones games seams library smoke]`.** Each ends with one line that says how much it looked at ("GATE jest: ok, 2412 tests passed"), and one that looked at nothing fails. Quote those lines in a hand-over, with their numbers. `GATES_IN=<worktree>` runs them on another worktree.
- Judge-sim and bench data exports are gitignored; borrow from `.claude/worktrees/judge-sim-6e496f/rules/data/generated` and `.claude/worktrees/relaxed-lewin-7e7ba5` if missing.

## Ship checklist (every finished batch)

Node first: `export PATH="/Users/gabrielasse/.local/node-v22.16.0-darwin-x64/bin:$PATH"`.

1. Merge the work branch into `develop` in the main checkout with `--no-ff`. Commits end with the session's `Co-Authored-By` line.
2. Checks, all green before pushing:
   - `npx tsc --noEmit -p .`: baseline 17 errors in the main checkout (23 in worktrees). Never add one.
   - jest rules/game/table/hooks.
   - The every-secret check, after any change to `rules/` or `game/`: the command in docs/ENGINE_STABILITY.md, every line read.
   - The answer key, after any engine or record change: `npx tsx rules/scripts/answer-key/score.ts --list` (every audited interaction, under two minutes).
     Nothing may FAIL, general facts included, and **the count of known faults may only go down**: a repair that makes one hold takes its `known_fault` mark off
     (`rules/data/answer-key/`) and its row out of `docs/ENGINE_ANSWER_KEY.md`. Every audited or seam scene judged from now on goes into the key the same
     way (`rules/scripts/answer-key/README.md`), with a fact for each fault its judges found.
   - `cd table-server && (npx wrangler dev --port 8788 --ip 127.0.0.1 &) ; ../node_modules/.bin/tsx scripts/rules-smoke.cts` prints "139 checks made, 139 expected" and ALL GOOD (another number fails: `EXPECTED` in the script changes with the checks); then kill wrangler and workerd.
3. Push (repo SanctiMortem/mctracking; GaboAs gets 403): `gh auth switch --user SanctiMortem`, `git -c http.postBuffer=524288000 push origin develop`, `gh auth switch --user GaboAs`.
4. `cd table-server && npx wrangler deploy`: every time `game/` or `rules/` changed, or table games run stale logic.
5. Wait for Vercel: `gh api repos/SanctiMortem/mctracking/commits/<sha>/status --jq .state` reads `success`.
6. `npx eas-cli update --channel production --environment production --message "…" --non-interactive`.
7. Tell Gabo: close and reopen the app twice.

Docs-only changes: steps 1–3 only. Ship finished, green Labs batches without asking. Always ask before a prod DB migration or anything outside Labs. If Gabo says "wait for all", hold until the whole batch is done.

## Conventions (Gabo's rules)

- Rules correctness first: check the Comprehensive Rules and the card's Oracle text.
- The engine asks whenever a card gives a choice, only proposes, and always leaves a manual escape hatch.
- Hidden information never leaks (face-down cards, hands, library order).
- Simple UX. Theme colours via `useTheme` / `useThemedStyles`. Yellow = turn, violet = priority. Mana-font pips keep fixed colours.
- Icons over text-only lists. The Mana font (andrewgioia/mana, SIL OFL) is bundled for keyword, counter and mana symbols.
- Every fix gets a phone-path or engine test. No printed card text in tests: use made-up cards or council records by name.
- No paid APIs. Never copy GPL code (Forge, Magarena).
- Gabo writes fast, with voice-to-text: "Fable Passage" = Fabled Passage, "Vodja" = Voja, "LV Shark Druid" = Elvish Archdruid. Confirm cards from his deck export or Oracle text. When he misremembers a rule, state the rule gently with the CR number.

## Gotchas

- App restarts can kill a turn mid-command: run long commands in the background and commit often.
- Neon HTTP has no transactions. Prod DB is `mtg-tracker-prod` (wandering-sky), never `.env.local`; prod reads only.
- `pnpm lint` is a no-op.

## Overnight push, 2026-12-08 (three passes)

State after it: ~1,600 engine tests (`npx jest --watchAll=false rules game table hooks i18n`), tsc baseline 17, 1,452 records, card lab 1,051 of 1,101 deck cards clean across 19 decks (0 crashes; the rest are bare-board refusals), simulated games finish with a winner and no referee flags.

What was added (read the merge commits on `develop` for detail):
- **Pass 1:** phasing (`zones.phased`, `phase` event, phase in at untap), regeneration shields, reflexive triggers, choices kept on the card (`CardInstance.chosen`, `choose` event), Class levels, emblems, player effects and counters, skips, last-known information, ~40 keywords (`rules/engine/keywordAbilities.ts`), protection (`protection.ts`), "can't" rules (`restrictions.ts`), goad, Sagas, play permissions, unknown-card notes (`unknown.ts`).
- **Pass 2:** restricted and kept mana (`snap.tied`), filter lands, ward, cost order, split / adventure / Room / modal back faces (`halves.ts`; cast with `info: { face: 1 }`), copies of permanent spells, distributed counters and damage, exchanges, prevention with follow-ups and one-shot shields (`shields.ts`), flicker returning the same card, linked exiles, stolen creatures going home, umbra armor, graveyard Auras, cascade misses, gods and devotion, static goad, combat chosen by another player (`combatChoice.ts`), hidden-information hardening, the three newest decks (`night-005.json`).
- **Pass 3:** the remaining by-hand deck cards (bestow, escape, waterbend, power-up, strive, preparation cards in `prepared.ts`, convoke memory, half-damage prevention, attack reselection), two real-card judge audits (`docs/JUDGE_ROUND3_ZONES.md`, `docs/JUDGE_ROUND3_COMBAT.md`: 45 fixes), payment with several sources at once, Auras on players, players leaving the game (800.4), "can't lose" against commander damage, phone UI for all of it (tied mana pips, back-face casting, division, chips), server seat checks.

New tools:
- **Card lab:** `npx tsx rules/scripts/card-lab.ts [--only "A,B"] [--json out.json]` plays every deck card through the engine and ranks what is left by hand.
- **Scenes:** `rules/scripts/judge-sim/scene.ts` (class `Scene`): real cards by name in zones for 2–4 seats, then cast / act / drain / dump. Throwaway scripts go in `rules/scripts/scratch/` (git-ignored).
- **Card dump:** `npx tsx rules/scripts/card-dump.ts --out <dir outside the repo> --only "A,B"` writes each card's text and reading.
- **Deck export:** `APP_DECKS=<file>` picks another export for the sims; `rules/data/generated/app-decks.json` is the 19-deck export of 2026-12-08.

## Open items (2026-12-08, after the overnight push)

1. **Not yet tried on real phones.** Everything above is proven by tests, the card lab, scenes and simulated games only. Gabo's first games are the real check; phasing and cascade were his original complaints.
2. **Champions of the Perfect:** the "behold an Elf and exile it" cost is a by-hand note.
3. **Back faces:** ~~cost reductions aren't applied to a back face~~ (fixed 2026-12-24, J-69: a back face is priced as itself); still open: cascade into a modal double-faced card always casts the front; tables created before this ship lack back-face power/toughness/loyalty (a note says so).
4. ~~Mana paid while an ability resolves is the player's word~~: fixed 2026-12-24 (judges' council, J-89 to J-101). "You may pay …, if you do" and "unless … pays" (ward, taxes, cumulative upkeep) ask a `pay` question with `mana` (`rules/stack/resolve.ts` `payment`), the payer's phone draws it as a pay sheet inside the question (`ResolvePay` in `RulesPanel.tsx`), and `live.ts` `payWhileResolving` taps the chosen sources and takes the whole cost from the pool, or refuses. What was paid is kept in the answers as a `PaidFact`, so the replay of a resolution never charges twice. While that question is open its player may use mana abilities (`manaWhileAsked`); triggers and state-based actions wait for the resolution to finish. Which sources count is one shared finder, `rules/engine/manaSources.ts` (phone, computer, engine): a player who can't pay isn't asked, but a source it can't read is a "maybe" and is asked. "I paid another way" is the way out: last on the sheet, asked twice, said in public. Left: restricted-mana riders are skipped when the player uses it (or "I paid myself" when casting); a question on whether a player has a hidden way to make mana is asked whenever their hand is not empty and their hand or library holds such a card. "You may cast that card" as something resolves (Conduit of Worlds, Chandra) is paid the same way (`castPayment`; the mana is taken as the spell is cast; a half, convoke, improvise or delve: yes or no first, then the engine picks the sources). What a cost needs besides mana is one shared check, `rules/engine/payable.ts`.
5. **Two replacement or prevention effects whose order changes the result** (counters, tokens, damage with shields, life, two "exile it instead", draws): the affected player is asked which applies first (616.1), every time; when every order gives the same result nobody is asked. Not yet in that choice: a finality counter or a one-shot "exile it if it would die" next to another "instead" (the first always wins; still so on 2026-12-24). Since 2026-12-24 protection, umbra armor against regeneration, and a numbered shield hit by several attackers are asked too (J-32 to J-34). For counters the order chosen is remembered: the same effects (the same source permanents) on the same kind of counter are asked about once per game, with a note, and again only when the set of effects changes (`overlay.orderChoice`; there is no way to change the remembered order by hand yet).
6. ~~Ninjutsu at once~~: fixed 2026-12-22 (Goro-Goro council, PN-01): it uses the stack, the returned attacker is a cost, the Ninja enters as the ability resolves if it is still in the hand or command zone. Waterbend and strive have no pay sheet (the engine asks, then takes the rest from floating mana).
7. ~~**Bestowed Aura** whose creature stops being a creature stays attached.~~ Fixed 2026-12-24 (J-67). ~~**Valgavoth** keeps old exiled cards playable if it leaves and returns.~~ Fixed 2026-12-24 (J-58: the link is cleared for every such card; tested with Cemetery Prowler's shape, not run with Valgavoth).
8. **Spanish:** only the new table strings are translated; most of the table UI is hard-coded English.
9. **Unverified coverage:** about 110 ordinary counter cards, foretell and impulse-exile cards and a few others never got a real-card scene (listed at the end of `docs/JUDGE_ROUND3_ZONES.md`). No deck uses banding, skulk, fear, storm, monarch, initiative or day/night, so those are untested.
10. **Waiting list:** `rules/data/behaviours/disputed.json` still has ~220 entries for cards outside the decks; only deck cards were audited.
11. Still open from before: solo combat "one of four attackers dealt damage" (not reproduced), The Chain Veil (no record), council not automatic, performance on very large boards.

## Game start (2026-12-08)

- **Who goes first (103.1):** when the engine starts a table of two or more (the host's `start`, after the mulligans), every seat rolls a d20, ties for the highest roll again, and the winner takes turn 1. One table event, `starting_player` (made by the engine, refused from a phone), carries the rolls; the log line and a banner on every phone say it in words (`components/table/firstRoll.ts`, strings under `table.firstRoll`). It is after the opening hands, not before as 103.1 has it, because the table only learns the engine is on at that point. No roll at a solo table, with the engine off, or when something was already played by hand.
- **Turn 1 is a real turn (103.8):** the start walks untap, upkeep and the draw step through the engine, so draw-step triggers and draw replacements apply. Solo and three or more seats draw (103.8c); exactly two seats keeps 103.8a (the starting player skips that draw), Commander or not, since a two-player game is not multiplayer.
- **Tests and scripts:** `rulesStep(..., rng)` and `rulesPlug(catalog, rng)` take the dice; `fixedRolls(20, 1, 1, 1)` (game/actions.ts) makes seat 0 win. `LiveTable.opening()` marks the hands as kept so `start` is a real game start; without it a test table starts mid-game in main 1, as before. The smoke script sets up another table when seat 1 wins the roll.

## Token art (2026-12-08)

- **What:** tokens made without a picture (by the rules engine, or "make one" by hand) get their printed token's art. The engine step stays pure: `mintTokens` (rules/stack/resolve.ts) only writes `madeBy` (the creating card's name, skipped when the source is face down) on the def.
- **Lookup:** the phone of the player who controls the token calls `GET /api/table/token-art` (`findTokenArt` in services/scryfall.ts; ranking in services/tokenArt.ts). Preference: the creating card's own linked token (`all_parts`, component "token") with the same name, then any print with the same name, power/toughness and colours; keywords break ties. No default when size or colours don't fit. Cached on the phone (retry after a minute when offline) and on the server; one retry on Scryfall 429.
- **Event:** `token_art { seat, defId, imageNormal, imageSmall }` sets the picture on the def, so every token of that kind at the table shows it and piles are untouched. Validated: only Scryfall card image URLs, only by a seat with a face-up, non-copy token of that def. No log line, never an undo step (server `lastGroup` skips it; solo paints the earlier states too). `diffView` now re-sends defs that changed. A replayed `token_art` for a def that no longer exists does nothing.
- **Change art…:** on a token's card menu (controller only): the same-name prints, the ones that fit first, plus "Plain card". A tap chooses and closes.
- **Tests:** `__tests__/unit/game/tokenArt.test.ts`; smoke has two `[token art]` checks.

## New decks push, 2026-12-10 (night 2)

Goal: the 511 cards of the app's 12 new decks (list: `rules/data/generated/new-cards-dec9.txt`) play through the engine.

**State after it.** Card lab over 1,617 deck cards: 1,468 clean (was 1,288), 0 crashed. The 511 new cards: 417 clean (was 236); of the 94 others, 29 are only refused on the lab's bare board (correct refusals: no target, summoning sickness, no counters) and 65 carry a specific by-hand note. ~2,130 engine tests, tsc baseline unchanged (23 in a worktree), 1,707 records (46 of them reviewed drafts, see below). Per deck, clean of total: Toph Hardheaded Teacher 79/86, Raph & Mikey 69/83, Toph Greatest Earthbender 86/89, Aerid Konstrari 73/88, Goldwaker 81/93, Tuvasa 82/90, Ingris Stingerquill 71/84, Tannuk 59/67, Ozai 69/85, Kolodin 69/80, Toph First Metalbender 87/92, Hearthhull 85/91. The lab total peaked at 1,474 and dipped when the councils' new honest notes and stricter refusals merged (shuffle-during-resolution, battles, suspend, snow mana, summoning sickness on the lab's bare board).

**Council.** `rules/data/behaviours/night2-001…015.json`: 211 records, each written by one agent and checked by a second; 134 more reader readings were confirmed as they stood. Cards blocked on vocabulary keep their entry in `disputed.json` AND now play from the council's reviewed draft in `rules/data/partial/night2.json` (see the end of `rules/COUNCIL.md`): only the missing piece is by hand.

**Mechanics added** (tests: `__tests__/unit/rules/liveNight2*.test.ts`, made-up cards, phone path):
- Firebending N (702.189), exhaust (702.177), mana that can't be spent on something, kept mana that changes colour (500.5), crew power, unearth's exile, "can't play lands", any-kind counters, X carried to an enters trigger (107.3m) — `liveNight2.test.ts`.
- Predefined tokens Lander, Mutagen, Vibranium, Heartwood; custom Vehicle tokens can be crewed; token type lines (card types before the dash, the name is not a subtype).
- Rooms: unlock costs changed by a static, "fully unlocked" triggers — `liveNight2Rooms`.
- Excess damage (amount and trigger filter) — `liveNight2Excess`.
- "Those tokens plus an additional token", attack taxes that count something, `cant.planeswalkers` — `liveNight2TokensTax`. Behaviour change: plain "can't attack you" no longer covers planeswalkers; a battle is never covered.
- Alternative-cost-paid conditions, total power and toughness, conditional enters-with-counters, "damage can't be prevented", enters-tapped effects — `liveNight2Small`.
- 22 gaps the reviewers found (record right, table wrong) — `liveNight2Gaps1`, `liveNight2Gaps2`: cost changes on activated abilities, equip with a non-mana cost or a quality, cycling X, "the next spell is free" used up, devour, two hideaways, hidden lands played as land plays, last-known "was attacking", "any other target", suspend and target-dependent cost reductions now say "by hand" instead of being silent.
- Station (702.184, 722): a Spacecraft is a creature with its box's P/T exactly at its number of charge counters; leaves combat when it stops being one (506.4) — `liveNight2Station`.
- Warp granted to cards in hand, and casting a warped card from exile as a tracked permission (702.185) — `liveNight2WarpGrant`.
- From the commander scenes — `liveNight2SceneFixA`, `liveNight2SceneFixC`: "that spell" on a cast trigger, "if you do" only when it happened, mana actually spent (asks when the player paid by hand), earthbend on a nonland, "any target" on what a permanent is now (115.4), later instructions see tokens the same resolution made (608.2c), damage by a creature that left (608.2h), a cancelled target choice takes the cast back.
- `each_other_opponent` resolves; "that much" after cards were moved; lethal damage on an animated artifact or land (704.5g on current types).

**Real-card proof.** Scene scripts for all 12 commanders (throwaway, reports kept outside the repo) and six four-player simulated games (seeds 201-206, two per deck), run before and after the fixes.

**Smoke locally:** `table-server/.dev.vars` must exist (copy `.dev.vars.example`), and use a free port: `npx wrangler dev --port 8791 --ip 127.0.0.1`, then `SMOKE_PORT=8791 ../node_modules/.bin/tsx scripts/rules-smoke.cts`.

**Open after this push**
1. Not tried on real phones.
2. Still by hand on new cards (each has a specific note; full list per deck in the session note `new-decks-not-clean.md`): piles, "end the turn", harness, the Ring tempts you, Cases, boast twice, suspend (runs since 019b8ff), battles, Roxanne's token and mana, "creature that saddled it this turn", a few one-off wordings.
3. Underpaid casts are accepted with a note (deliberate, manual-first), including a commander recast with too few lands. Since 2026-12-25 not with a kicker or another chosen extra cost: the mana offered must cover it or the cast is taken back (601.2h).
4. A card in exile with no permission the engine sees can still be cast, with a note (not refused: the engine can't see every permission).
5. ~~Tokens added by a doubler, "plus an additional token" or "instead" are not seen by later instructions of the same resolution; token copies neither.~~ Fixed 2026-12-24: later instructions act on them (J-68) and count them ("+X/+0, where X is the number of artifacts you control"; an order to choose is asked once, before the count; play council).
6. ~~Hearthhull's 8+ trigger rechecks its counters on resolution (should not); record is in `app-024.json`.~~ Fixed 2026-12-24 (J-26).
7. (Done 2026-12-25, J-75.) A permanent that is not a creature has no P/T for the rules (`noPt`); the board reads its printed numbers from `Chars.box`.
8. The simulated games' `hidden-info` and `mana-unpaid` flags were read and judged referee false positives or bot payments, not proven so.

## Rules council, 2026-12-10

The engine was compared with the Comprehensive Rules section by section: see `docs/RULES_COUNCIL.md` (the map, 257 findings with the reviewer's verdict, the rulings where author and reviewer differed, what is still different or by hand, decisions left for the owner, and the eleven batches shipped). The fixes' phone-path tests are `__tests__/unit/rules/council*.test.ts` (one file per block). Before changing a rule's behaviour, look its number up in that doc: the reason for the current behaviour is usually there. The largest things still open: battles, banding, miracle, mutate, day and night, Case solving, and a draw by agreement (suspend runs since 019b8ff).

## Judges' council, 2026-12-24

A second council, by area. The record is the section of that name in `docs/RULES_COUNCIL.md`: 125 findings (J-01 to J-125), the payment audit, the decisions, and what is still open. Tests: `__tests__/unit/rules/judges*.test.ts` and `__tests__/unit/hooks/judges*Phone.test.tsx`. Not tried on real phones.

## Copies, MDFC lands, table auto-pass (2026-12-11)

- **Copies (707.2, 903.3).** A card with `copyOf` is drawn and named as the copied card everywhere
  (`shownDef` in `game/faceDown.ts`; `viewFor` sends the copied def to every seat) with a "Copy"
  badge; menus, replacements and oracle checks read `copyOf ?? defId`. Nested copies end as the
  original at cleanup (oldest `was` wins). Commander status stays. Tests: `liveScionCopy`,
  `copyOnPhone`.
- **MDFC with a land face (712.8a).** From the hand: "Cast <front>" and "Play as land: <land face>",
  greyed with a reason when not allowed; transforming DFCs never get the land option. Tests:
  `liveMdfcLand`, `pass3Phone`.
- **Table auto-pass.** Table games start with `flow: 'auto'`: the engine passes casts and triggers
  for everyone, stopping on your own turn, when attacked, when asked, and right after you cast
  (117.3c, `justActed`). One Pass control: the big button passes; its chevron sets Auto / Targeted /
  Hold next / Hold all. Hold all stays on until the player changes it: Pass passes one priority, Pass this turn and End turn only rest it for the turn (2026-12-26). Hold when I could answer (`holdCould`, rules/engine/couldAnswer.ts) stops only where the seat could do something, mana counted. Every auto-pass is a real `pass`.
  Details in `docs/AUTO_PASS_DESIGN.md` §9; tests `liveFlowPass`, `holdPassBar`, smoke `[flow]`.
- **After combat damage and at end of combat** (510.3, 511.1; 2026-12-28, `stopsAfterDamage` in `live.ts`): the attacker and the ones attacked stop while a creature is still attacking, only for an ability everybody sees that
  could be used now and **needs this combat**: `needsCombat.ts` reads that from its record (aims at or asks for attacking or blocking creatures, takes one out of combat, trades blocks, "only during combat"; in the damage step also "this combat" and "at end of combat").
  What the reader left unread is judged by its words. Anything that works as well one tap later in the main phase, and any card in a hand, is Hold's. The line above the buttons says what the stop is for (`lastCombatUses`, `passingOn.use`). Tests `afterDamageStops`, `needsCombat`, `passingOn`.

## AI opponent (2026-12-12)

Labs switch **Play against the computer** (shown only with Virtual table + Rules engine on; SecureStore `labs_ai_opponent`, off by default). Opening a deck on the table then shows a match-setup-style screen (`components/table/OpponentPicker.tsx`): your slot, the Computer's slot with a deck trigger that opens the setup `DeckPickerModal` ("Mirror my deck" first via its `leading` rows, then your decks, then pod decks by owner; archived hidden), Play and Play alone. The last pick is remembered per deck (`components/table/opponentChoice.ts`, SecureStore). Practice only: solo table games never reach stats or history.

- **Where it runs.** Entirely on the phone, no server and no network: `useGoldfish` holds a two-seat local game (seat 1 is "Computer"), `useRulesEngine` starts the engine with `flow: 'auto'` for any multi-seat local game, and `useAiOpponent` plays seat 1 one action at a time (900 ms when the action shows in the log, 250 ms for quiet ones such as passes, 3 s after an undo). A resumed save with two seats resumes against the computer (`opponentOf` rebuilds its deck).
- **The seam.** `rules/ai/types.ts` `Opponent { seat, decide(view), noteRefusal(key, turn), why }`. `decide` gets the seat's redacted view only (`viewFor`) and returns a `RulesAction` or null. A different brain (an LLM, a harder search) implements the same interface; `rules/ai/driver.ts` `aiStep` stays the safety net.
- **Driver safety net.** `aiStep` tries the decided action, then (if asked) `defaultAnswer`, then cancel, pass, advance, and validates each by applying its events; a refused action is remembered (`noteRefusal`) and not tried again that turn. A per-window cap (`maxActionsPerWindow`) forces a pass. The AI can never leave the game waiting on it.
- **What it does** (`rules/ai/player.ts`): mulligans (2–5 lands, at most two mulligans, `rules/ai/mulligan.ts`); one land a turn, preferring a new colour; ramp first until 6 lands; spells on curve scored by mana value, commander bonus, body, removal; removal at the opponent's most valuable permanent; burn kept for creatures (never thrown at a 40-life face); board wipes only when behind by `wipeMargin` creatures; equip; noncreature abilities; attacks when lethal through the best blocks, or with creatures nothing can kill or trade badly with, keeping blockers home when the swing back is dangerous; blocks that survive, kill, or trade, chump blocks only when the damage would bring it to 6 or less; a legal answer to every question kind.
- **What it does not do**: nothing at instant speed (no responses, counterspells, combat tricks, flash), no abilities or spells the engine can't read (`unparsed`) or marks manual, no costs that sacrifice or discard other things, no X beyond what it can afford, no politics (one opponent only).
- **Difficulty.** One level, `NORMAL` in `rules/ai/weights.ts`; `EASY` and `HARD` are sketched (randomness, skipDevelop, tradeRatio, chumpLife…) but not offered.
- **Tests.** `__tests__/unit/rules/aiOpponent.test.ts` (one per decision), `aiSimulation.test.ts` (24 games with made-up decks, every game must end with a winner), `__tests__/unit/hooks/aiOpponentPhone.test.ts` (phone path: two seats, the log hides its hand, undo pause), `soloResume.test.tsx` (picker and resume).
- **Sim result 2026-12-12** (62 games, real app decks, 40-turn cap): 62 wins, 0 stalls, 0 engine stuck, 0 exceptions; losses by life 43, commander damage 18, poison 1; 18 turns average; median game 1.8 s; worst single engine step 1.3 s.
- **Open items**: the slowest games are engine time on big boards (one game 36 s); undoing past the engine start leaves the engine off (pre-existing `started` ref in `useRulesEngine`); earlier run hit the engine's own budget once resolving Scute Swarm's trigger (not reproduced after the change); the board state itself is the shared table view (cards in its hand show as backs).

## Fixes from play against the computer (2026-12-12)

- **Reveal N, may cast one free** (Sunbird's Invocation shape: `dig` followed by `cast_free` "one_of_those"): the reveal's own question (`dig`, `to: 'cast'`) offers the castable cards; the pick is cast from the library (`castFromLibrary`), the rest go where `rest` says; the `cast_free` that follows is marked done (`freeCastDone`) so the hand is never offered. Cascade and discover already had their own path. Test `liveRevealCastFree`.
- **A pile in a question** (2026-12-27, `components/table/pilePick.ts`, tests `pilePickOne`, `pileOnBoard`, `pilePrompt`): a tap on a pile of identical tokens is ONE of them, in the sheet and on the board, up to the question's maximum; attackers too ("All" sends the rest; blocks keep their own way, below). A question whose picks are sacrificed carries `gives: 'sacrifice'`: what its player moves to the graveyard by hand meanwhile is the answer (next entry). "Sacrifice some…" opens at 1, not at the whole pile.
- **Combat damage is divided in one question per player** (2026-12-27, `askDamage` in `live.ts`, tests `divideAll`, `liveDamage`): the `divide` question carries `all`, a row for every creature of that player whose damage is theirs to divide in this damage step (parts in the order of `blockedBy`, what lies past them last), and is answered with a row for each (`number[][]`). The top level still describes the first one and `number[]` still answers it alone, the rest being asked then: an older phone works with a new server, and a saved game goes on. A sum that is wrong is refused with the creature's name; a trample row short of lethal is asked again with `problem` and `was` on that row. Active player first; first strike and regular damage are separate. With nothing to divide nobody is asked and damage is dealt: the "Deal combat damage" button is gone, and the phones work the damage to come out themselves (`plannedDamage`). So blocks and damage can come in ONE update when nobody could answer in between: a screen that shows blocks before damage reads them from the step's events or `overlay.lastCombat`; who wants to act by hand before damage holds priority. It was never priority: everybody had passed, and the engine refused every spell and ability while it was up; priority after blocks and between the damage steps is as before (`__tests__/unit/rules/combatWindows.test.ts`). What went with it: a player outside the fight could raise a hand while it was up and be heard right after damage; now they raise it before. The 48 scripts of the answer key that leaned on the button were rewritten on 2026-12-28: their checks read the damage as dealt (`{"line": …, "in": "damage"}`, the transcript's `damage:` line, which stands on the table right before each damage step), with the reason in the fact's `reread`; 18 scripts now hold every priority (`Stage.stays`) or walk to the damage (`Stage.toDamage`), with the reason in a comment above. Every creature on every row carries `need`, what kills it (deathtouch, damage marked, toughness now, what others assign: counted as for trample), whoever divides; it is a rule only on a `trample` row. The top-level `parts` of a row with `free` go without it: an older sheet would refuse "all of it past them".
- **A move by hand while a question is open** (2026-12-27, `rules/engine/handAnswer.ts`, tests `handAnswer`, check "done by hand is the answer"): for every kind of question (discard, sacrifice, exile, put on the bottom, return, put onto the battlefield, tap, untap, a search), as an effect, a cost or in the cleanup step. The engine tries the choice on the table as it is: if it would do to those cards just what was done by hand, the move IS the answer (too many or too few: refused, "You are asked to discard 2, not 1: nothing was moved"). No question has to say so; `gives` ("sacrifice", "discard") only adds the verb and covers a card that is replaced to go elsewhere. Any other move goes by hand, and the question is asked again without the card that left. Not for attackers, blockers or targets.
- **Piles in combat**: identical tokens (`game/tokenGroups.ts`, moved from components so the engine can use it) are split in one `divide` question with `split: true` (how many attack each player/planeswalker, how many block each attacker). The prompt shows a pile as one card; a tap picks one of it (the next tap one more) and opens the "how many" stepper. Tests `livePileCombat`, `pilePrompt`.
- **A pile over several attackers, on the table** (Gabo, 2026-12-25; `combatPick.ts` `spreadPile` / `oneMore`, tests `blockSpreadPhone`): choosing blockers, a tap on a pile chooses it and it stays chosen; each attacker tapped is added (tapped again: let go). The first takes all, each next one takes a free creature or one from the attacker with the most. While a pile is chosen every attacker in the bar has − n + under it. A second tap on the pile ends it and keeps its blocks. How many attackers one creature may block is the engine's (`blocksAllowed`), so one that can block two takes two on the table too. The engine's `divide` / "blocks which attackers?" are answered from the taps; answered in the List, they open with the table's spread (`setDraftAmounts`).
- **Narrow bottom bar** (< 430 pt portrait): `compact` turn buttons, an icon for the pass setting, the zones button without words. Test in `holdPassBar`.
- **Combat summary**: top right during the game, scrolls, above the hand arc; at game over a centred card on top (`CombatPanel over`). Test in `damagePlanUi`.
- **Land-mana triggers**: every one applies (already so in `manaFromTapping`); regression tests in `manaTriggers` (Resurgent + Wake + Heartbeat = 4; a landfall mana trigger + Resurgent = 3).

## Table round 2 from Gabo's phone (2026-12-12)

- **Layers**: `components/table/layers.ts` holds every table overlay's z-order; card details (FocusPanel) are the top layer on the table, CardPeek is the last Modal rendered. `combatLayers.test` fails on a stray zIndex number in components/table.
- **Combat table**: `combatTable.ts` (pure) → CombatPanel: one row per attacker (piles of identical unblocked attackers merged, ×N), against / blocked by, damage out and back, died; a line per player hit (took, commander, life). Rows open the card (CardPeek). Words in `table.combat` (EN/ES).
- **Combat damage display** (Labs, `services/labs/combatDisplay.ts`): calm by default (gold frames, `HitFloat` "−N" over the card or player chip from new dealt lines, `useDamageHits`), classic = the old red. `combatLook.tsx`.
- **Card drag vs pinch**: `dragIntent.ts` (pure) decides; DraggableCard's pan is `manualActivation`; a second finger (on the card, or anywhere: the camera's pinch counts fingers into `useCameraFingers`) fails a pending drag or cuts one under way (the card snaps back, no drop).

## Questions that never appeared (Gabo's iPad, 2026-12-12)

- **Cause**: paying with a creature's mana set off a trigger (a granted "becomes tapped"); the pay sheet closed in the same commit the question's Modal opened, and iOS drops a Modal presented while another is being dismissed. React still counted it as shown, so "Answer" (`showPrompt(true)`) changed nothing; a resume mounted it fresh.
- **Fix**: `useRulesEngine` `promptBlocked`: the question waits while any engine sheet (pay, mana, tap picker, ability picker, count, peek) is open and `SHEET_SETTLE_MS` after the last closed. Answer / the call bar use `reopenPrompt` (closes those sheets, remounts the question). If the Modal's `onShow` doesn't come within `PROMPT_SHOW_MS`, `PlainAnswers` draws the answers on the table without a Modal.
- **What is asking**: `promptContext.ts` — kind, source (tap: details), controller, the card that granted the ability (overlay `grant.source`), what it does (`effectWords`). Test `grantedTriggerPrompt`.
- **Watchdog** for the computer (`useAiOpponent`, `AI_WATCHDOG_MS`, `aiFallback`), and "Copy game state" in the game log (`gameStateText.ts`).

## Smart AI: a game plan from Claude (2026-12-12)

LABS, behind "Play against the computer". A **Smart AI** switch in the opponent step (off by default; shown working only with AI features on, consent given and a Claude key, otherwise a one-line reason). When on, `services/labs/smartAi.ts` sends the **computer's** decklist (commander, card names, types, costs, published card text) to Claude with the player's key, straight from the phone (`ANALYSIS_MODEL`, `json_schema` output with `PLAN_SCHEMA`, effort low, server-side fallback beta, 45 s cap, cancel). Key and answer are never logged; nothing is stored on our server.

- **The plan** (`rules/ai/plan.ts`): strategy (shown as "How the computer will play this deck"), cards with role and priority 1–10, rules (`cast_before`, `only_with`, `hold_for_response`), mulligan land range and wanted cards, removal target order, attack posture, and "ways" (other ways to cast a card, with a card that must be out first). `validatePlan` checks it against the deck: unknown cards are dropped (and listed), a plan with nothing usable is rejected and the game uses the default opponent.
- **Cache**: files in the app's documents folder (`deck-plans/`), keyed by `deckKey(deck)` (commanders + list + counts, hashed): a new deck version is studied again; "Study again" forces it. The running game's plan is kept as `game-<deckId>` so "Resume game" keeps it.
- **What the computer does with it** (`player.ts`): priority shifts casting order; `only_with` and `hold_for_response` keep cards in hand while something else can be cast (with nothing else, permanents and removal are let go: `letsGo`, PC-71); `cast_before` delays the later card; posture moves `tradeRatio`/`safetyLife`/`chumpLife`; target order adds to removal targets' worth; mulligan uses the plan's land range (one land either side with a wanted card). Held counterspells are cast at an opponent's spell on top of the stack.
- **Ways today**: face down (morph, megamorph, disguise) cast for {3} when the plan says so (and its "needs" card is out), and **turned face up** when the cost is mana it can pay (new: the computer never did either before). Overload and dash where the plan says so. Flashback and escape were already used. Kicker: the engine asks and the computer pays when it can (unchanged). **Not yet**: foretell (the engine can, the computer never chooses it); anything filed as "other". These are listed in the plan screen as "It can't follow this part yet".
- Tests: `__tests__/unit/rules/aiPlan.test.ts` (schema, validation, cache key, each behaviour through the engine with made-up cards), `__tests__/unit/services/labs/smartAi.test.ts` (request, failures, timeout, cancel, fallback beta, cache), `__tests__/unit/table/opponentPickerSmart.test.tsx`. Real decks: `npx tsx rules/scripts/smart-ai-sim.ts` with recorded plans in the gitignored `rules/data/generated/smart-ai-plans.json`.

**Next steps (not built):** Claude deciding moves live during the game (the plan is fixed before the game; nothing is asked mid-game); the Mac-side "Claude as judge" tool that reads a game log and rules on disputed plays. The plan could also learn from finished games (which plan cards were cast, which games were lost) on a "Study again".

## Exile and play: Ragavan and its class (2026-12-13)

Gabo: "Ragavan: none of it works, and there is no way to do it by hand." The engine had it right (the trigger on combat damage to a player, the Treasure, the top card of THAT player's library exiled, a `mayPlay` grant for the controller until end of turn, the normal cast with costs and timing, the card to its owner's graveyard, dash with haste and the return). The table never showed it: the card lay in Ana's exile, and only opening her exile and tapping it showed Cast.

- **Table**: `components/table/mayPlay.ts` (`playableElsewhere`, `permissionsFor`, words) and `MayPlayBar.tsx`. The cards sit in their own group after the hand (HandFan `others`, a gold tag "Ana · this turn"), lifted, cast (bottom bar) and dragged like hand cards, scrolling with the hand; no Discard for them; they leave the group when the permission ends. A gold bar in the layout's flow (under the top bar on a phone, by the buttons on an iPad / landscape) says "You may cast Rock · Ana's exile · this turn"; a tap opens the hand with it lifted. Cards in any zone browser carry "Gabo may cast it · this turn" under them; the card menu shows the same line. Another player's card outside the battlefield has no Move chips (the table refused them anyway).
- **Engine fixes**: a grant now records the zone it was given in (`MayPlay.zone`; a card that leaves it is a new object, 400.7) and its source for "for as long as you control this" (`MayPlay.source`, Gwen Stacy); `pruneOverlay` drops them. Face-down cards exiled with a grant (Gonti, Edward Kenway) are shown to the player who may play them and not to their owner (`game/view.ts`, 406.3); before, nobody (Gonti's "look at it" was lost).
- **By hand** (rules engine on; actions `exile_top` and `let_play`, allowed on the table server): the player sheet ("Exile the top card of Ana's library", any player) and your Library sheet ("Exile the top card…") with face up / face down and whether and how long you may play it; and "Let me play it…" on any card in exile or a graveyard (card menu, zone browser). Then the normal cast flow. A phone only ever gives itself a permission.
- **What the by-hand line in the log says** (2026-12-29, `rules/engine/byHand.ts`, tests `byHand`): the line is written from what became of the events once replacements had their say (614), not from what was asked for: "no charge counter put on Ana's Ogre (+1 asked for, an effect changed it)". For one's own cards (the sheet, or a card's own + button, `manual`) it is said only when an effect changed the number. **Known and left so, by the lead's decision:** (1) poison and other counters given to a player by hand aren't doubled or halved by effects that look at who gives them: the event doesn't say who does; (2) "Destroy" on the By hand sheet does exactly what the player says: neither a shield counter nor indestructible stops it, since by hand is the override.
- **Computer**: casts cards it may play from elsewhere (grants and "exiled with this"), and prefers one whose permission ends this turn.
- Tests: `exilePlay`, `aiExilePlay`, `serverExilePlay` (two seats through the TableEngine), `table/mayPlayBar`.

**Owner vs controller audit (same day).** Already right and tested: casting another player's card (`exilePlay`), control until end of turn with untap and haste, from an Aura, a player leaving (800.4a) (`liveZonesControl`), layer-2 timestamps (`liveLayers`), change targets (`councilB02a`), a stolen commander (`liveZonesCommander`), tokens to their controller's choice (`councilB05`), untap in the controller's step (`councilB12b`), phased-out stolen permanents (`councilB14`). Added tests (`controlOwnership`): control for good, "for as long as you control this", a permanent cast from another's exile dying to its owner's graveyard. **Not supported**: controlling another player's turn (Mindslaver): the record is unparsed, the engine resolves the cost and shows it in "Do by hand"; the players play that turn by hand.

## Fynn's deck, "Infect it" (2026-12-15)

Gabo's Fynn, the Fangbearer list (81 non-basic names, commander included): 27 had council records, 54 did not. Export refreshed (`app-decks.json`; the Dec 9 copy kept as `app-decks.dec9.json`).

- **Council** (`rules/data/behaviours/fynn-001…004.json`): one writer and one independent checker per batch of 18 (52 agreed, the checker changed one record: Hunter's Talent's level field). Blocked on vocabulary: Planewide Celebration ("same mode chosen more than once", as Mystic Confluence), reviewed draft in `rules/data/partial/fynn.json`. Pendelhaven was blocked on "power 1 and toughness 1" and is complete now through the new `stats` filter (fynn-004). The 27 older records were audited in this deck's context: all right as they stand (Sylvan Library stays blocked from night2).
- **Engine fix**: a modal *activated* ability now asks its modes as it is activated (602.2b with 601.2b, 700.2a: a mode with no legal target can't be chosen). Before, Cankerbloom and Bow of Nylea went on the stack with no mode and did nothing, silently.
- **Mechanics checked** (`__tests__/unit/rules/fynnDeck.test.ts`, the deck's own records): Fynn on a printed deathtouch creature and on itself; deathtouch from a counter (Gift of the Viper), a static on attackers (Ohran Frostfang), an enters trigger (Blooming Stinger), an Aura with trample (Rancor) and an Equipment (Shadowspear: trample, lifelink): all seen at damage time; double strike = two triggers; trample with deathtouch: 1 to the blocker, the rest through; first strike + deathtouch blocked kills first and gives no poison; a deathtouch pinger and a deathtouch bite (Hunter's Talent) kill without poison (not combat damage); toxic (Bloated Contaminator, then its proliferate), infect (Inkmoth Nexus animated, with Ohran: 1 + 2 poison, no life lost), Venerated Rotpriest, proliferate on a poisoned player (Cankerbloom's third mode), ten poison loses.
- **Computer** (`rules/ai/player.ts`, `aiPoison.test.ts`): attack maths count poison (infect damage is poison, toxic, and the controller's "deathtouch combat damage → poison" triggers), go all in at ten poison through the best blocks, and target the most poisoned opponent; trample over a blocker counts 1 lethal for deathtouch; blocks chump an attacker that would bring it to ten poison. A Smart AI plan for this deck needs no new plan fields (priorities on Fynn and the deathtouch enablers, aggressive posture); the missing piece was these combat maths.
- **Sims** (`ai-sim.ts --vs`, new: the first deck against each of the others): Fynn against Skullbriar, Beorn, Tuvasa, Dragons, Elves, Goad them, 36 games, all finished (0 stalls / stuck / exceptions); Fynn won 25 (24 by poison). The old AI on the same seeds: 27 — no measurable change AI-vs-AI (both seats changed: Fynn sees poison lethal, its opponents now chump against it).
- Card lab on the deck: 81 cards, 76 clean, 0 crashed; correct bare-board refusals for Glistening Sphere (corrupted) and Wasteland Viper (bloodrush needs an attacker); by hand: Planewide Celebration's repeated modes, Sylvan Library's choice among cards drawn this turn.
- **Not checked on a phone.**

## Two councils, 2026-12-22: audit of the table + three new decks

Full record: `docs/TABLE_AUDIT_DEC22.md` (the 51 audit findings with evidence, what is still open, and where each new thing lives on the phone). Read it before touching the tap panel, the by-hand tools, the stack sheet or `game/view.ts`.

- **Why.** Gabo: "Hideaway works, but the user can't see the card exiled with it." From now on a mechanic is done only when the player can SEE its state on the phone and ACT on it, and there is a by-hand tool for when the engine is wrong. Audit new mechanics on three axes: engine state → what `viewFor` sends each seat → what `components/table/` shows and offers.
- **Decks.** Henzie "Toolbox" Torre, Galadriel Light of Valinor, Atla Palani ("Bedats"): 143 cards through the council (`dec22-001…010.json`; vocabulary in `rules/COUNCIL.md` 18i and 18j). Card lab: see the ship note in memory for the final counts. Only Archpriest of Shadows is still blocked (battles).
- **Mechanics added.** Blitz as a cast option (and Henzie's grant and discount: `cost_change.onlyAlt`), kicker / multikicker / replicate / offspring / squad on the pay sheet incl. non-mana kickers, spectacle, surge, outlast, conspire, rebound, backup, suspend (real: cost, time counters, upkeep, free cast with haste), multi-pick library search with a total (Protean Hulk), "up to N of those" from milled cards, a random pick among chosen objects, `notPutThereThisWay`, parity of mana value, "no triggers" statics (Elesh Norn, Mother of Machines), opening-hand permanents with conditions (Gemstone Caverns), must-attack the opponent with the most life, once-per-turn modes ("choose one that hasn't been chosen this turn"), spell bounce, one target opponent shared by several effects, last-known information per object for a batch that died together, shuffle before a reveal that depends on it, triggers set off by a resolving spell's gift wait for the spell (603.3).
- **Server.** New actions `by_hand` (any seat, each event checked by `validateByHand`: public cards only, logged) and `act_for` (host only, seat must be away `ACT_FOR_WAIT_MS`). Presence messages carry `away`. Snapshot field `lookTop`. Sim seeds now replay exactly (shuffles during a resolution use the step's seeded source).
- **Computer.** Never left waiting on a capped search (`pickWithinTotal`; a test walks every question kind with its default answer), blitzes when the plain cost is out of reach or it gives lethal, sacrifices a 0-power token to a useful outlet, never aims harm at itself, skips spells that need a spell to target while the stack is empty.
- **Tools.** Playtest pattern that worked: one cheap agent per deck writing `Scene` scripts for the 20 cards that matter, comparing the result with the rulings AND recording what the player is asked and told; it found the Galadriel mode limit (record right, engine never read the field) and a real stall.
- **Smoke.** The `[flow]` checks now expect a spell aimed at a player to stop her (targeted by default).
- **Fixes after it (same day).** Looking at a hand (A-17): `PlayerState.handShownTo` (event `hand_shown`, owner only, in `by_hand`), snapshot `handsShown` from the static `hand_revealed`; `game/view.ts` `handViewers` is the one place that decides who sees a hand. Presence per connection and `presence { awaySince, now, waitMs }` from the server (`table-server/src/presence.ts`); `AwaySeatBar` only displays it. `become_copy` refuses unknown and unseen cards with one message (`COPY_UNSEEN`). The computer uses Birthing Pod-style abilities. Smoke: `[hand]`, `[presence]`, `[away clock]`.
- **Open.** See the table at the top of `docs/TABLE_AUDIT_DEC22.md`. Not tried on real phones: the tap panel on a small phone with a busy card, hideaway for controller and opponent, `act_for` with two phones, the by-hand sheet, the number stepper in both languages.

## Scion of the Ur-Dragon: priority and copies (2026-12-22)

Gabo: Scion should "stack two activated abilities and then resolve them while holding priority on each". Playtest of the Dragons deck through scenes with its real cards, the card lab, the computer and the phone path.

- **Resolve one** (`docs/AUTO_PASS_DESIGN.md` §9.1). With the table's auto-pass a Pass resolved the whole stack: the active player's priority after each resolution (117.3b) was passed for him. Now the bottom bar's big button, with two or more items on the stack, sends `pass` with `one` (`snap.stopAfter`: a stop at that seat's next priority while the stack isn't empty), and a small "All N" button is the plain pass. On the phone: Scion → Activate, pay ({2}) on the pay sheet; again; both show on the stack card ("Top of 2", and under it "2. Scion of the Ur-Dragon · ability · you"); Resolve → the search, pick a Dragon; the bar is yours again with the second activation waiting: use the Dragon's ability or cast something, then Resolve again.
- **Phones other than the host's** read the host's raised hand, pass setting and "just acted" as their own: `swapSnapshotSeats` now swaps `holds`, `holdAll`, `stopAfter`, `justActed`, `passLevel`, `keptMana`.
- **Stack card after the first copy**: the second activation read as the copied Dragon's ability with the same number; it is Scion's (113.7a). `itemDefId` picks the def the item's ability belongs to; `abilitiesOf(iid, asDef)`.
- **Card details**: "Really Scion of the Ur-Dragon: a copy until end of turn" when the copy effect lasts until end of turn.
- **Checked, engine right** (`scionCombat.test.ts` with the deck's records): an infect copy after blocks gives poison and commander damage (903.10a, 702.90b); counters and damage stay (707.2); Atarka's double strike stays through the copy (613.1f) and the table stops between the damage steps (510.4) so Scion can become Balefire Dragon there; Old Gnawbone's own trigger; the second activation resolves first and the first overwrites it; at cleanup it is Scion again (`liveScionCopy`).
- **Rule to tell Gabo** (707.2): once Scion is a copy it has only the copied Dragon's abilities, so "become Old Gnawbone, then with its trigger on the stack become another Dragon" can't be done with one Scion. What works: stack both activations before the first resolves; or stay Scion for the first-strike damage (Atarka) and become a Dragon between the damage steps.
- **Computer** (`aiScion.test.ts`): keeps copy-search abilities for combat, activates after blocks, and the search picks lethal (life, poison, 21 commander damage) first, else the biggest hit. Sim: 24 games Dragons against 12 decks (`ai-sim.ts --vs`), all finished, 0 stalls / stuck / exceptions.
- **Card lab** (Dragons, 88 distinct cards): 81 clean, 0 crashed; the rest are bare-board refusals (Counterspell and Dovin's Veto with no spell to target, Crucible of the Spirit Dragon asked to remove counters it hasn't) and information notes (restricted mana of Cavern of Souls, Haven of the Spirit Dragon, Path of Ancestry; Lathliss's pump). The deck has no split second.
- **Open.** Your own triggers still resolve without a stop (raise a hand to answer one). In the trigger-order question a trigger is described in words only when two share a name. The active player's stop after blocks reads only public things (`canAct` publicOnly), so a ninjutsu card in hand gives no stop there (fixed the same day, 464d3c5). Not tried on real phones.

## Solo game logs (2026-12-24)

Gabo: "save a log of the solo matches to test out the bot". Every game against the computer keeps a debug log on the phone; he shares it when the computer does something odd, and we replay it.

- **On the phone.** More, "Game log for debugging" (also under "You won / You lost"), then the system share sheet. Shown only in a game against the computer with its Labs switch on (`components/table/SoloLogEntry.tsx`). iOS shares the `.txt` file; Android can share only text, up to 400,000 characters.
- **Where it stays.** `documents/solo-logs/`, the last 10 games, 2,000,000 characters each. No server, no database, nothing sent by itself. Real decks measured 145 to 600 KB (10 to 27 turns, computer in both seats); 77 to 95 KB of it is the two deck lists. Over the limit the older half goes and a `cut` line says so.
- **What is in it** (`components/table/soloLogFormat.ts`, one JSON object per line): the decks as they sat down, the deal, then each step: who, the action, the seed of its shuffles and dice, milliseconds, the computer's `why`, `considered` and refused tries, the player's refused actions, what the engine said, engine stuck, watchdog notes. After each step a short fingerprint of the table, and at each turn (or 80 lines) the exact table as a difference from the one before. Undo, resume and new game are handled; a saved game from before the logs starts one from its table.
- **Never at a table game.** The recorder is created only in `useGoldfish` with a computer opponent and travels as `BoardGame.soloLog`. It holds both hands: don't attach it to anything that leaves the phone.
- **Cost.** During a move it only keeps references; the text is written 1.5 s later in one append. Any failure turns the log off for that game and the game goes on.
- **Dice.** In these games each engine step gets its own seed (`SoloRecorder.dice`) instead of the phone's random source, so a replay rolls the same. If you add a call to `rulesStep` on the solo path, pass `dice.rng` and call `intent` before the dispatch, or the step is logged as plain events (which include the whole engine snapshot: big).
- **Replay.** `npx tsx rules/scripts/replay-solo-log.ts game.txt` checks every step and says where it first differs. `--list` prints the game; `--turn 7 --step 3` (or `--line N`) stops before that line; with `TRACE=1` it prints the table, the computer's view, what it did then and what it decides there now; `--fixture out.json` writes the table for a test. Cards whose record changed since are named. After a difference the next exact table in the log puts the replay back on course, so a later turn can still be looked at.
- **Limits of a replay.** The log names the app's update id, not a commit. A step a slow phone cut short by the clock (`rules/engine/budget.ts`, `clockCuts`) is logged with its events, and the replay uses those instead of doing the action again; in logs made before that (25 December 2026) it shows as a difference. The computer's choices are in the log as actions: a replay never decides them again. A crash loses at most the last 1.5 s.
- **Tests.** `__tests__/unit/table/soloLog.test.ts`, `__tests__/unit/hooks/soloLogPhone.test.tsx`; a headless logged game: `rules/scripts/solo-log/play.ts`. Not tried on a real phone.

## Play council (2026-12-24)

Gabo: the computer tapped Oran-Rief for counters with no creature to put them on, "and does stuff like that". Findings
PC-nn, numbers, and each deck's signature interactions: `docs/PLAY_COUNCIL_DEC24.md`.

- **Measuring the computer**: `NODE_OPTIONS=--max-old-space-size=1536 npx tsx rules/scripts/ai-audit.ts --seed 1 --skip 0 --games 88 --turns 40 --out A.json`
  counts silly plays by kind (`--players 4` for a pod; `--merge A.json,B.json` joins parts run at the same time). Run it before and
  after any change to `rules/ai/`. It raises the engine's time and work limits.
- **Would this do anything?** `rules/ai/useful.ts` asks the engine's own matcher, counts, conditions and target check. Skip only
  what certainly does nothing. `worth.ts` weighs, `pay.ts` pays. Never a card name in any of them.
- **"engine_stuck" in a script on a busy Mac is usually false**: the limit is 8 s of clock time (`rules/engine/budget.ts`). Replay the
  seed alone with a higher `BUDGET.ms` before looking for a bug.
- **Pauses**: automatic passing stops between two resolutions at a share of the time limit or of `BUDGET.work` (permanents read per
  resolution, for a server whose clock stands still during a step) and says "N more on the stack: pass to go on resolving".
- **`rules/engine/viewCache.ts`**: layers and statics are kept per table and per permanent. Anything new that `computeChars` or
  `activeStatics` reads must be part of what invalidates it (`playCouncilCacheReview.test.ts`).
- **When the engine is stuck**: the computer passes over the play that jammed it; Try again a second time takes the item off the
  stack to be done by hand, or starts the next turn.

## Interactions council (2026-12-25)

Twelve decks the earlier councils covered least, 213 interactions against the Comprehensive Rules, and the open questions of the
earlier councils (J-22, J-66, J-75, Goreclaw, Inscription of Abundance). Verdicts, faults, what the table must show, what is left
open: `docs/INTERACTIONS_COUNCIL.md`.

- **"One or more" triggers**: each new verb in a resolution is a new event (`newEvent` in a record marks two with the same verb).
- **"It / that creature"** is the last object the ability itself named, else nothing: `rules/COUNCIL.md` 18q.
- **Power and toughness** of a permanent that isn't a creature: none for the rules (`noPt`), printed numbers for the board (`Chars.box`).
- **A permission to cast** ends when the card changes zone (400.7).
- **Scute Swarm** boards past about 100 tokens are still slow (seconds per landfall on a Mac).

## Bot council (2026-12-25)

A second pass on the computer player: regressions of the strategy council read game by game, three more decks, several opponents, combos, planned turns. Numbers, what got worse, open weaknesses and engine faults found: `docs/BOT_COUNCIL.md`.

## Engine coverage (2026-12-25)

How much of the app's decks the engine runs, per card and per deck, and the short list left by hand on purpose: `docs/ENGINE_COVERAGE.md`
(written by the census; don't edit it).

- **The census** (`rules/scripts/engine-census.ts`) puts each card on a made-up board (`census/kit.ts`), tries every way to use it
  (`census/lab.ts`) and listens to the engine through `rules/stack/watch.ts`. An ability is "full" only when it was seen resolving
  with nothing left to the players. It doesn't judge whether the result is right: the councils' tests and audits do.
- **A card that needs one exact situation** gets a scene in `census/special.ts`: it sets the board and makes legal moves, nothing else.
- **The guard** (`__tests__/unit/rules/engineCensus*.test.ts`) runs the committed cards (`rules/data/census/deck-cards.json`, no card text)
  by the scenarios that proved them, and fails when a clean card stops being clean or a new deck card has no result.
- **New decks**: `rules/scripts/app-decks.ts` (read only), then `engine-census.ts --write`. A card that comes out not full: write its
  record or the missing mechanic. By hand on purpose: `rules/data/census/by-hand.json`, plus its path in `coverageByHand.test.ts`.
- **Faster**: `ORACLE_CARDS=<file>` with a file made by `rules/scripts/slim-cards.ts` cuts the start from ~11 s to under 1 s. Keep that file
  out of the repository (card text).
- **New in the engine with this work** (records: `rules/COUNCIL.md` 18r and 18t): battles (`rules/engine/battles.ts`), the Ring (`ring.ts`),
  Cases and harness, miracle, behold, piles, secret numbers, state triggers (603.8), {S} paid with tracked snow mana, a replacement chosen
  for each draw, "attack each other", extra combats for some creatures only, face-down cards with set characteristics.
- **Attacked through one field**: a battle is attacked through `planeswalker` in `CombatState`, its protector is the defending player.
  `lost: true` there means the planeswalker or battle left combat (506.4): it is no longer attacked, even if it is back.
- **Anything new that holds a seat** must be swapped for the phones that aren't seat 0: `chosen.*` in `swapSeats` (`game/view.ts`), the rules
  memory in `swapOverlaySeats` (`rules/engine/live.ts`). The audit found two that weren't; tests in seat 0 never see it.
- **Audits of this work**: two, 22 faults found and fixed, each with its scene: `coverageAudit.test.ts`, `coverageAudit2.test.ts`.
- **A question's `drawn` and `untapped`** tell the player asked what the table doesn't show yet: the cards drawn so far in this resolution, and
  that their turn began and their permanents untapped. A resolution keeps the random numbers it used (`Pending.rolls`), so an answer meets the
  same cards. A card name is chosen from the player's own cards and the face-up ones, or typed: never from what an opponent hides.
- **Open after this work**: (1) nothing tried on a phone; (2) 175 abilities count as full with an instruction no scenario reached (`notReached`
  in `coverage.json`); (3) a miracle drawn by a spell is asked after the whole spell, so the other cards it drew are already known; (4) a second
  draw replacement beside one that asks per draw is ordered once for the whole draw; (5) mana another card's trigger adds for a snow permanent
  isn't snow; (6) a permanent copying a face-down card with set characteristics is a plain 2/2, with a note (707.2, 708.2a); (7) the computer's
  answers for piles, secret numbers, searching a player's zones, behold and repeated modes have no tests of their own.
- **The guard**: the normal suite looks at one card in ten; `stability.ts` at all of them (about 12 minutes of one processor), or `CENSUS=all npx jest engineCensus --maxWorkers=2`.

## Stuck states (2026-12-25)

Gabo: "sometimes the table stops taking taps". Every state where the table waits on something that can't come was tried
through the hooks or the server's functions.

- **`rules/engine/wayForward.ts`** says who can move the game on now, and with what; null is a dead end. Two walks use it
  (`wayForward.test.ts`: 3 and 4 seats, conceding, undo, the engine giving up; `stuckStates.test.ts`: the solo hooks).
  `WALKS=200 npx jest wayForward` for a longer one. New waiting states belong in it.
- **Table games**: what a phone sends has to be answered in 12 s or the line is dropped and opened again (`useSharedTable`);
  a request sent three times without an answer is given up, in words. Nothing but `hello` goes out before `welcome`.
- **Away players**: `act_for` also keeps a hand before turn 1 and passes a turn with the engine off. When the host (seat 0)
  is away too, the next live seat at the table stands in after the same wait (`hostFrom` in `rules/engine/actFor.ts`).
- **The engine off** can be switched on again from More (`BoardGame.engineOn`). A computer with no move the engine takes
  stops the engine after the second try (30 s) (`stopHere`), so the player has "Turn on" and the moves by hand.
- **Open.** One engine step may hold the phone's JS for up to `BUDGET.ms` (8 s): cards still drag, no button answers.

## Stability, replay and speed (2026-12-25)

`docs/ENGINE_STABILITY.md` is the record; `docs/TWO_PHONE_CHECKLIST.md` is the script for real phones.

- **After an engine change**: `npx tsx rules/scripts/replay-library.ts` (a minute). A game that went another way is a
  bug, or a rule fix to accept with a reason (`accept "…"`); the suite plays a part of the library.
- **Before a release**: `npx tsx rules/scripts/stability.ts` (300 games, each twice, then every deck card; about half an hour). `--game 2-7097` for one, step by step.
- **An answer runs the action again from its start.** What chance gave before the question is kept in
  `Pending.rolls` and used again; no seat is ever sent it (`game/view.ts`). Use the step's `rng` for
  anything random, never `Math.random`.
- **An error after a pass** is a stop of the engine (`goingOn` in `live.ts`), not a refusal.
- **Speed tests** count in `paces` (`__tests__/helpers/pace.ts`), not in milliseconds.

- **The guard is slow** (about 12 minutes of one processor, over four files): alone, `npx jest engineCensus --maxWorkers=2`.

## A commander moved by hand is asked first (2026-12-25)

A commander ended up on top of its owner's library by a move by hand and nobody could find it. Now a move by hand that puts a
commander into a graveyard or a library asks first: command zone instead (903.9), move it anyway, or cancel.

- **Which moves**: `game/commanderMove.ts` `commandersToAsk` (one zone more: add it to `ASK_BEFORE` and give it words under `table.cmdrMove`).
- **Where**: `useCommanderMove` (`components/table/CommanderMove.tsx`) wraps the board's `dispatch` and the engine's `by_hand`. A new
  by-hand control must use the board's wrapped `dispatch` (or `commander.rules`), never `game.dispatch`.
- **Not asked**: what the engine does itself, Undo, and an unseen commander in a mill (the question would say where it is).
- With the engine on, "Move it anyway" is followed by the engine's own 903.9 question to the commander's owner.
- Tests: `__tests__/unit/game/commanderMove.test.ts`, `__tests__/unit/table/commanderMovePhone.test.tsx`.

## Engine audit by random sample (2026-12-25)

`docs/ENGINE_AUDIT.md`: four rounds of 220 random interactions each, expected results written first, played by the live engine, judged and rechecked.
Wrong: 18.8, 10.2, 11.9 and 9.7%. **The gate (two rounds in a row under 2%) is not passed**; every confirmed fault is repaired with a test
(`auditR1.test.ts` to `auditR4.test.ts`). The report says why the rate stays there and which general checks would lower it faster than more rounds.

- To run a round: `rules/scripts/audit/README.md` (`sample.ts`, `stage.ts`, `score.ts`). `AUDIT_TAPS=1` marks false "tapped/untapped" lines in a transcript.
- `spellAsCast` (`rules/stack/resolve.ts`) is what a spell on the stack is: controller, face or half, mana value with X. Read it, not the card.
- Ward is made in `targeted` (`rules/engine/live.ts`), together with every other trigger of that targeting.

## General checks (2026-12-26)

`docs/ENGINE_INVARIANTS.md`: 25 checks that know the rules and no card (`rules/scripts/invariants/`), run after every step of the replay library, the audit's scenes,
the stability gate's games and new small-deck games. A fast part is in the suite.
Round 5 of the audit was played after them: **wrong results 6.0%, misleading text 3.7%. Gate 2 is not passed.** Its 21 faults are repaired (`auditR5.test.ts`).

- Ask what an object is now, never its printed card: `charsFor`, `publicName`, `castPart`, `spellAsCast`. `printedReads.test.ts` fails on a new read; add it to
  `printedReads.allow.json` with the reason when the printed card is right there. Reasons that begin with OPEN are known gaps.
- A number question with `max` refuses more than that. A question carries `revealed`, `drawn`, `milled` and `others`: what its player must know first (`rules/stack/ask.ts`).
- `search_library` takes `orTo`: where a card of another kind goes ("onto the battlefield tapped if it's a land card").
- Look at one step of any recorded or simulated game: `npx tsx rules/scripts/invariants/step.ts f-9126:64 2`.
- The three items left open here (the computer beginning a cost it can't pay, conspire taking one creature, a land with an Adventure cast during a resolution) are repaired in the clause pass, next section. Nothing was tried on a phone.

## Clause pass (2026-12-26)

`docs/ENGINE_CLAUSE_PASS.md`: every distinct card of the 35 decks read clause by clause against its record and what the engine does with it. The ledger
(`rules/data/clauses/ledger.jsonl`) knows which text and which record each card was compared with.

- **After changing a record or adding a deck:** `npx tsx rules/scripts/clauses/ledger.ts check` lists the cards to compare. `dossier.ts --todo` writes what a reader needs; `ledger.ts seal "Card"` only after its own test or scene passes.
- **A new field in the vocabulary** (`rules/behaviour/types.ts`) needs its words in `rules/stack/words.ts`, or `clauseUnsaid.test.ts` fails on the first deck card that uses it.
- **What an ability refers to:** `paid: "sacrificed" | "chosen"` on an amount means the object the cost took; `that` is the object of the trigger or of the instruction before. The sentence names it either way.
- **Which face or half may be cast by an effect:** `rules/engine/halves.ts`, for cascade, free casts, permissions and lands on the back. Don't take the front face.
- **Words to the player asked:** pass `actor` and `you` (`WordsState`); "your" is always the reader.
- **A question that is one with what follows:** `ask` key `thenIfDo` (a choice whose "if you do" matters) and `chooseForX` (a choice made for its number).

Round 6 of the audit was played after it: **wrong results 7 of 213, 3.3% (1.6 to 6.6%); misleading text 3.3%. Gate 2 is not passed.** Its 14 faults are repaired (`auditR6.test.ts`); the rate after that is not
measured. What the repairs added:

- **Triggers of a cost** wait (`heldTriggers`) until the state-based actions after it are done, and go on the stack in one batch with what those set off (603.3b, 704.3): `settleHeldSba` in `live.ts`.
- **`reflexive.each`** in a record: one "when you do" trigger for each token made that it describes (603.12a).
- **Questions that go on:** a target question tells all that happens to the target (`targetsFor`); a choice made in a resolution, when what follows depends on it, gets "Then: …" (`ask` key `thenAlso`, `dependsOnChoice` in `resolve.ts`).
- **`faceNo` and `faceDownCount`** on the table: a face-down card's number is its own while it stays face down. They travel in the view patch, so the table server must run the same code.

## Two new decks (2026-12-26)

Seven of Nine and Daredevil, Fearless Fighter brought to the standard of the 35: `docs/ENGINE_CLAUSE_PASS.md`, last section.

- **Playing one deck only in the stability gate:** `--has "A,B"` keeps the games with one of these decks in them; `--decks "A,B"` plays them against each other.
- **`flip_coins`** is a die roll of two sides kept on the table's seed; the census lab limits endless flips.
- **The dilemma event** (700.17) is written when modes are chosen for such a card, so "whenever you face a dilemma" can trigger on it.
- **`ownersOrder`** in `resolve.ts` is the one place that asks an owner for an order on or under a library.
- **`srcLki.host`**: what an attached source was attached to when it left.
- **By hand:** nothing any more (Sorrow's Path's trade of two blockers is done by the engine since round 9).
