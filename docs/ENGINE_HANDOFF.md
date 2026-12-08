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

## Test and diagnostic tools

- Jest: `npx jest --watchAll=false rules game table hooks` (~670 passing). 46 service unit tests already fail at HEAD; ignore them.
- Trigger bench: `npx tsx rules/scripts/trigger-bench.ts` (168/168).
- Judge-sim: `npx tsx rules/scripts/judge-sim.ts --seed N` (add `--decks "A,B,C,D"`, `NODE_OPTIONS=--max-old-space-size=1536`). Probes in `rules/scripts/judge-sim/probes/`. Round 1: `docs/JUDGE_SIM_FINDINGS.md` (all 50 resolved). Round 2: `docs/JUDGE_SIM_ROUND2_FINDINGS.md`.
- Solo sim / profiling: `npx tsx rules/scripts/solo-sim.ts`.
- Table smoke: `table-server/scripts/rules-smoke.cts` (see ship step 2).
- Judge-sim and bench data exports are gitignored; borrow from `.claude/worktrees/judge-sim-6e496f/rules/data/generated` and `.claude/worktrees/relaxed-lewin-7e7ba5` if missing.

## Ship checklist (every finished batch)

Node first: `export PATH="/Users/gabrielasse/.local/node-v22.16.0-darwin-x64/bin:$PATH"`.

1. Merge the work branch into `develop` in the main checkout with `--no-ff`. Commits end with the session's `Co-Authored-By` line.
2. Checks, all green before pushing:
   - `npx tsc --noEmit -p .`: baseline 17 errors in the main checkout (23 in worktrees). Never add one.
   - jest rules/game/table/hooks.
   - `cd table-server && (npx wrangler dev --port 8788 --ip 127.0.0.1 &) ; ../node_modules/.bin/tsx scripts/rules-smoke.cts` prints ALL GOOD; then kill wrangler and workerd.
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

## Open items (2026-12-08)

1. **Solo combat:** "only one of four attackers dealt damage." Not reproduced (regression tests in 05c5db0). Waiting on Gabo for creature names, solo or table, how attackers were declared, and the combat panel.
2. **Granted cascade** (Imoti, Maelstrom Nexus) isn't wired; printed cascade works (43500ec).
3. **The Chain Veil** has no record; its extra loyalty activation is by hand.
4. **Judge-sim round 2** (`docs/JUDGE_SIM_ROUND2_FINDINGS.md`): 24 findings, judged on develop `41693f5`, fixes not started. Some (cascade, Yarus) were fixed since; rerun the 14 seeds on current develop first, then work the suggested batches (goad freeze R01 and Kambal R02 first).
5. **Sim player quality:** seeds 10 and 28 run 49 turns with no winner; seed 10 has 11 refusals for spells with no legal target. Sim-player issues, not engine bugs.
6. **Council isn't automatic:** new deck cards use the text reader until a council run. Proposed a weekly scheduled run (app-decks → council → build-records → ship); waiting on Gabo.
7. **Performance:** keep engine steps under ~100 ms on big boards. Known: ~2 s step when Lord of the Void exiles ~350 cards (sims 19/21/22).
