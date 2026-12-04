# rules/ — rules database and engine groundwork

Plan, research and decisions: [`docs/RULES_ENGINE_PLAN.md`](../docs/RULES_ENGINE_PLAN.md).

Pure TypeScript (no React, no network) except `scripts/`. Nothing here changes a
`TableState`: it reads state and returns proposals.

| Path | What |
|---|---|
| `cr/parse.ts` | Comprehensive Rules TXT → chapters, sections, rules, glossary |
| `cr/lookup.ts`, `scripts/cr.ts` | Node-only lookup of the downloaded rules: `cr('702.19b')`, `crSection`, `crSearch`, `crGlossary`; CLI `npx tsx rules/scripts/cr.ts 117.3a` / `search "untap step"` |
| `keywords/catalogue.ts` | Scryfall keyword catalogs joined with CR rule numbers |
| `oracle/analyze.ts` | Rough oracle-text shape and template analysis |
| `sba/commander.ts` | Commander state-based actions as proposals over `game/` state |
| `behaviour/types.ts` | Card behaviour schema: one versioned record per card |
| `behaviour/read.ts` | Oracle text → behaviour draft (refuses rather than guesses) |
| `behaviour/validate.ts` | Runtime schema check for records that arrive as JSON |
| `behaviour/store.ts` | Council records on disk, and the checks that pin them to rulings |
| `COUNCIL.md` | How a council batch is written, checked and filed |
| `stack/stack.ts` | The stack and priority, event-sourced, with fix events (docs/STACK_DESIGN.md) |
| `stack/resolve.ts` | Target slots, stack items from behaviours, resolution → table/overlay events (608.2b re-check), questions during resolution |
| `stack/triggers.ts` | Trigger detection from what happened (603.2, look-back 603.10a, "triggers an additional time") |
| `state/overlay.ts` | Damage marked and P/T changes, beside the table (no game/ changes) |
| `engine/run.ts` | Apply events → state-based actions until none (704.3) → triggers |
| `engine/rulings.ts`, `scripts/rulings-coverage.ts` | Council ruling checks run through the engine; `data/rulings-coverage.json` |
| `engine/combat.ts`, `engine/characteristics.ts`, `engine/replace.ts`, `engine/conditions.ts`, `engine/objects.ts`, `engine/statics.ts` | Combat, layers, replacement effects, conditions, object filters, active statics |
| `engine/keywordActions.ts`, `engine/tokens.ts`, `engine/designations.ts`, `data/dungeons.json` | Keyword actions (701), predefined tokens (111.10), the monarch / initiative / dungeons (724, 725, 309); `scripts/build-dungeons.ts` rebuilds the dungeon file |
| `engine/turn.ts` | Steps in order, turn-based actions (untap, draw, cleanup), step triggers, next turn |
| `engine/sandbox.ts`, `engine/scenarios.ts` | Scenario table and judge-checked trigger scenarios (also `scripts/trigger-bench.ts`) |
| `match/compile.ts` | Per-match index: listeners, producers, derived interactions, statics, to-confirm |
| `data/keywords.json` | Committed: the keyword catalogue |
| `data/behaviours/*.json` | Committed: council records keyed by oracle id (no card text), `disputed.json` and `DISPUTED.md` |
| `data/oracle-coverage.json` | Committed: aggregate coverage numbers |
| `data/generated/` | Gitignored: the downloaded rules, parsed rules JSON, Scryfall bulk file |

## Regenerating the data

```bash
npx tsx rules/scripts/fetch-comprehensive-rules.ts   # rules → data/generated/
npx tsx rules/scripts/build-card-data.ts             # keywords.json + oracle-coverage.json
npx tsx rules/scripts/build-rules-db.ts              # data/generated/rules.db (SQLite, ~120 MB)
npx tsx rules/scripts/compile-match.ts --sample      # or: deck1.txt deck2.txt … (text exports), or --app
```

## Filling the behaviour database

Records come in layers, each a new version on top of the last: the reader's draft (version 1, every card), then council records from `data/behaviours/`, later players' confirmations.

The council works by demand: cards in decks people added in the app come first (most decks first), then the most-played Commander cards. Cards that are already fully understood are skipped, so the rare cards fill in as people bring them.

```bash
DATABASE_URL=… npx tsx rules/scripts/app-decks.ts    # read-only: which cards are in app decks → data/generated/
npx tsx rules/scripts/council.ts coverage            # what is understood, what is queued
npx tsx rules/scripts/council.ts export <batch> 25   # then follow rules/COUNCIL.md
```

`build-rules-db.ts` also downloads Scryfall's rulings and oracle-tags bulk
files (~6 MB each). It uses Node's built-in `node:sqlite` (Node 22+).

Scryfall: 4 API calls plus one ~25 MB bulk download per run (skipped if that
day's file is already in `data/generated/`). The Comprehensive Rules text is
Wizards' copyright and is not committed; the tests use a short excerpt.

## Tests

```bash
npx jest --selectProjects unit --runTestsByPath __tests__/unit/rules/*.test.ts
```
