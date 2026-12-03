# rules/ — groundwork for a rules assistant

Plan, research and decisions: [`docs/RULES_ENGINE_PLAN.md`](../docs/RULES_ENGINE_PLAN.md).

Pure TypeScript (no React, no network) except `scripts/`. Nothing here changes a
`TableState`: it reads state and returns proposals.

| Path | What |
|---|---|
| `cr/parse.ts` | Comprehensive Rules TXT → chapters, sections, rules, glossary |
| `keywords/catalogue.ts` | Scryfall keyword catalogs joined with CR rule numbers |
| `oracle/analyze.ts` | Rough oracle-text shape and template analysis |
| `sba/commander.ts` | Commander state-based actions as proposals over `game/` state |
| `data/keywords.json` | Committed: the keyword catalogue |
| `data/oracle-coverage.json` | Committed: aggregate coverage numbers |
| `data/generated/` | Gitignored: the downloaded rules, parsed rules JSON, Scryfall bulk file |

## Regenerating the data

```bash
npx tsx rules/scripts/fetch-comprehensive-rules.ts   # rules → data/generated/
npx tsx rules/scripts/build-card-data.ts             # keywords.json + oracle-coverage.json
```

Scryfall: 4 API calls plus one ~25 MB bulk download per run (skipped if that
day's file is already in `data/generated/`). The Comprehensive Rules text is
Wizards' copyright and is not committed; the tests use a short excerpt.

## Tests

```bash
npx jest --selectProjects unit --runTestsByPath __tests__/unit/rules/*.test.ts
```
