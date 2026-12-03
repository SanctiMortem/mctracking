# rules/ — rules database and engine groundwork

Plan, research and decisions: [`docs/RULES_ENGINE_PLAN.md`](../docs/RULES_ENGINE_PLAN.md).

Pure TypeScript (no React, no network) except `scripts/`. Nothing here changes a
`TableState`: it reads state and returns proposals.

| Path | What |
|---|---|
| `cr/parse.ts` | Comprehensive Rules TXT → chapters, sections, rules, glossary |
| `keywords/catalogue.ts` | Scryfall keyword catalogs joined with CR rule numbers |
| `oracle/analyze.ts` | Rough oracle-text shape and template analysis |
| `sba/commander.ts` | Commander state-based actions as proposals over `game/` state |
| `behaviour/types.ts` | Card behaviour schema: one versioned record per card |
| `behaviour/read.ts` | Oracle text → behaviour draft (refuses rather than guesses) |
| `stack/stack.ts` | The stack and priority, event-sourced, with fix events (docs/STACK_DESIGN.md) |
| `stack/resolve.ts` | Target slots, stack items from behaviours, resolution → TableEvents (608.2b re-check) |
| `match/compile.ts` | Per-match index: listeners, producers, derived interactions, statics, to-confirm |
| `data/keywords.json` | Committed: the keyword catalogue |
| `data/oracle-coverage.json` | Committed: aggregate coverage numbers |
| `data/generated/` | Gitignored: the downloaded rules, parsed rules JSON, Scryfall bulk file |

## Regenerating the data

```bash
npx tsx rules/scripts/fetch-comprehensive-rules.ts   # rules → data/generated/
npx tsx rules/scripts/build-card-data.ts             # keywords.json + oracle-coverage.json
npx tsx rules/scripts/build-rules-db.ts              # data/generated/rules.db (SQLite, ~120 MB)
npx tsx rules/scripts/compile-match.ts --sample      # or: deck1.txt deck2.txt … (text exports)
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
