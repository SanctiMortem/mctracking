# Bot council: a second pass on the computer player

25 December 2026, branch `claude/bot-council-368fd6`. The first pass is `docs/STRATEGY_COUNCIL.md`. Opus agents built and reviewed; Sonnet agents played and scored games. All work is in `rules/ai/` and `rules/scripts/`; no shared engine code was changed.

"Old" below is `develop` at 87a88cb, "new" is this branch.

## The counts from last round: were they real mistakes?

The audit flags anything that looks silly. A flag is not a mistake, so the logged games behind the flags of the old bot (175 two-player games, seeds 3001–3175) were read one by one.

| Flag | Real | Minor | Fine | What was behind it |
|---|---|---|---|---|
| Ability used before a spell | 14 | 8 | 13 | Real: a draw or dig ability took the mana a better spell needed. Fine: the ability made the spell possible or cheaper. |
| Attacker lost for nothing | 2 | 7 | 16 | Mostly good attacks that met a trick or a flash blocker. |
| Haste creature did not attack | 5 | 2 | 4 | Real: too much fear of the swing back. |
| Dominating and did not attack | 4 | 3 | 4 | The same cause. |
| Haste creature kept in hand | 0 | 1 | 40 | Not a problem. |
| Turn with nothing done | 7 | 2 | 4 | Real: mana spent on small abilities, or a spell held for no reason. |
| No development | 2 | 2 | 2 | |
| Unspent mana (the 40 largest) | 2 | 9 | 29 | Nothing useful to spend it on. |
| Land not played | 0 | 3 | 16 | 16 were the audit's own fault: Aggressive Mining forbids playing lands. The audit now knows. |
| Commander held | 1 | 0 | 1 | |

So of last round's five regressions, two were real (abilities before spells, haste creatures at home) and share two causes, one was partly real (lost attackers), and two were mostly noise (unspent mana, lands).
