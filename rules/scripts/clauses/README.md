# The clause pass

Every clause of every deck card compared with what the engine does with it. Result and history: `docs/ENGINE_CLAUSE_PASS.md`. Ledger:
`rules/data/clauses/ledger.jsonl` (one card per line: marks of the text and the record it was compared with, and per clause its class, what does it, and a note in
our own words). No card text is ever written to the repository.

| Step | Command |
|---|---|
| Which cards are new or changed | `npx tsx rules/scripts/clauses/ledger.ts check` |
| Dossiers of those cards, outside the repository | `npx tsx rules/scripts/clauses/dossier.ts --out /tmp/clauses --todo` |
| Judge: a file per batch, format below | a reader who wrote neither the record nor the engine |
| File the answers | `npx tsx rules/scripts/clauses/ledger.ts take /tmp/clauses/judged-*.txt` |
| Classes | `npx tsx rules/scripts/clauses/ledger.ts count` |

A card counts as changed when its text, its record or the reader's reading of it changed. `take` refuses a card with a clause missing.

A dossier has, for each card: its CLAUSES with their index and the words that leave something to a player; the RECORD, with the engine's own words for it ("says");
PLAYED, what the census's scenarios showed (`trace.ts`): actions, questions with everything they offered, answers, log lines, notes.

Judged files:

```
## Card Name
0.0 m 0.0
0.1a m 0.1
0.1b c 0.1 | which of the two lands goes to the hand is never asked
```

`index class what-does-it | note`. Classes: `m` matches, `w` wrong result, `c` choice taken away, `t` misleading text, `h` by hand on purpose. What does it: an
ability of the record (`face.index`) or a part of the engine. A note is asked for everything but `m`, in our own words.
