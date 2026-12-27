# Auditing random interactions (gate 2)

Record of the rounds: `docs/ENGINE_AUDIT.md`. Data of each round: `rules/data/audit/round<N>/`.

| Step | Who | Reads | Writes |
|---|---|---|---|
| 1 Sample | the lead: `sample.ts --round N --seed S` | decks, records, earlier samples | `sample.json` |
| 2 Expected | an auditor per batch | sample, card text and rulings, the Comprehensive Rules. **Never** the engine, its records, tests, docs, or an earlier audit | `expected-<batch>.json` |
| 3 Run | a runner per batch (never the auditor of that batch) | expected, `stage.ts` | `rules/scripts/audit/rounds/r<N>-<batch>.ts`, the transcript (outside the repo) |
| 4 Judge | the auditor of the batch | transcript against its own expectation, card text **and the official rulings of every card in the item** | `judged-<batch>.json` |
| 5 Second opinion | another auditor | every "wrong" and a random fifth of the "right", from the rules, card text **and the same rulings** | `second-<batch>.json` |
| 6 Settle, fix | the lead, fixers (never auditors) | all | `score.ts --round N`, fixes, tests |

**The rulings go to everybody.** The local rulings table (`rules.db`, `rulings`) holds the official rulings of each card. Whoever writes an expectation, judges, or gives a second opinion gets, with each item, the rulings of
every card named in it. In round 7 the briefs left them out, and an expectation, a judge and a second opinion all called a right play wrong (R7b-073). Where a ruling and the current rules disagree, the rules win.

No card or rules text (Wizards') goes into any of these files: own words and rule numbers.

## Expected: one entry per sampled item, in the sample's order

```json
{ "id": "R1-001", "status": "ok", "setup": "who has what where, whose turn, life totals that matter",
  "play": ["step by step what the players do, with targets, modes, X, payments, answers"],
  "expect": [{ "what": "one checkable fact (numbers, zones, who controls, what is asked of whom, what is refused)", "rule": "616.1, 614.12" }] }
```

- Use every card of the item, together, in one line of play a real game could have. Aim at where the cards touch: the order of
  triggers, what sees what, what is replaced first, what a copy copies, last-known information, who chooses, what happens in response.
- `play` must be exact enough that somebody else can play it without deciding anything. Only cards from the app's decks and basic
  lands. Real mana: give the lands. Kind `casting`: the cost paid is part of what is expected.
- 3 to 6 facts, each decisive. At least one a careless engine would get wrong. Every number worked out by hand.
- Kind `not_reached`: the line of play must reach the instruction named in `reach` (coarse words for one thing the ability can do).
- `"status": "no_interaction"`, with why, only when the cards of a pair or triple truly don't touch even in one game turn; the lead
  gives a spare instead.

## Judged

`right`: everything expected happened and no question, refusal or log line would mislead a player. `wrong`: a rule was broken, a legal
play was refused, a needed choice wasn't given, or a question or line would mislead. `by_hand`: the engine said, in a note, that the
players must do that part. `not_set_up`: the scene never tested it (a script fault, a missing tool). `expected_wrong`: the engine is
right and the expectation was not; say by which rule (the item counts as right, and the settlement is recorded).
