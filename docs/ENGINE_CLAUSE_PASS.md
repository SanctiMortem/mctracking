# Clause pass: every deck card against its record, clause by clause

2026-12-26. Every distinct card of the 35 app decks was read clause by clause, the record and what the engine did with it were compared with the card, and what differed
was repaired. Then the error rate of gate 2 was measured once (round 6 of `docs/ENGINE_AUDIT.md`).

Tools and ledger: `rules/scripts/clauses/README.md`, `rules/data/clauses/ledger.jsonl` (one line per card: each clause by its index, its class as found and as it
stands, what does it in the record, a note in our own words, the root cause). No card text is in either: the card's words are read from the local card data and only a
mark of them is kept, so the check knows when a card changes.

    npx tsx rules/scripts/clauses/ledger.ts check     # which cards must be compared (again): new, or their text or record changed
    npx tsx rules/scripts/clauses/ledger.ts count

## How it was done

1. `split.ts` cuts each card's words into clauses: keyword, static, trigger, condition, cost, target, mode, effect, duration.
2. `dossier.ts` puts the card, its rulings, its record, and what the engine says about it side by side. `trace.ts` plays every ability of it once in the live engine.
3. Reading agents judged every clause in 36 batches and staged what reading could not settle (146 transcripts of staged scenes; optional parts, "up to", modes, colours, orders and splits
   were staged whenever a doubt was left). The staging is `rules/scripts/audit/stage.ts`, the same as the audit's.
4. The mismatches were grouped by cause and repaired, in the engine or the record's shape when one cause held several cards.
5. The scenes and sentences of every mismatch were made again on the repaired engine and read against the first ones. That recheck found 45 sentences or questions not repaired well enough,
   and one more wrong result; they are repaired too.

## What was found (before any repair)

1,763 cards, 6,398 clauses.

| Class | Clauses | Share |
|---|---|---|
| Matches | 6,039 | 94.4% |
| Wrong result | 31 | 0.5% |
| A choice taken away | 28 | 0.4% |
| Misleading text only | 298 | 4.7% |
| By hand on purpose | 2 | 0.03% |

Now: 6,396 match and 2 are by hand (Gisela's meld and Mindslaver, both on the list in `docs/ENGINE_COVERAGE.md`). "Now" means: its scene or sentence was made again and read, not that
the clause was judged afresh by somebody who had not seen the repair.

## Wrong results and choices: causes and repairs

| Cause | Clauses | What repaired it | Rule |
|---|---|---|---|
| A card cast by an effect (cascade, "cast it without paying", a back face from the hand) always used its front face | 9 | One place says which faces may be cast (`rules/engine/halves.ts`); the player is asked when two fit | 712.8b, 702.85a |
| A choice the engine made is the player's: the order put on the bottom, none of "any number" of modes, each mode's own player, which targets to change, a spell as a damage source, which exiled card to cast, what counts as which of two types | 8 | A question for each | 107.1c, 115.3, 115.7, 401.4, 609.7a, 700.2c |
| Asked or offered something that couldn't be done, or a permission asked as a question | 6 | An option is offered only when it can be done; a permission is simply given | 608.2d |
| When a trigger looks, and at whom: first event of the turn, dethrone at a planeswalker, dying together, "leaves" as well as "dies" | 5 | Judged on the event and the table as it was | 603.2, 603.10a, 702.105a |
| "That" was the wrong object, or nothing | 4 | The record says which object it means; the engine keeps the exiled and the milled cards of a resolution apart | 607.2a, 608.2c |
| What had left was not judged as it last was | 3 | Last known information | 608.2h |
| One event made several triggers (damage dealt at once) | 3 | One trigger for everything dealt at the same time | 603.2c |
| X, or a number it depends on, not known when the targets were checked | 3 | X is fixed before targets and mana; a cost with no commander can't be paid | 601.2b-c |
| Done one after another where the card says together (two cards entering, hands revealed, one blocker in the whole combat) | 3 | Done as one event; the limit counts the whole combat | 509.1b, 603.6a |
| Attacks counted, not the creatures that attacked | 2 | Different creatures are counted | the cards' rulings |
| Permanent types counted a type that isn't one; a player who had lost wasn't counted | 2 | Both read as the rules say | 110.4 |
| "As it enters", and a bonus carried by mana, were put on the stack | 2 | Neither uses the stack | 106.6, 603.6d |
| How a permanent enters: a counter in place of its loyalty; a second token not tapped | 2 | Added beside its loyalty; the extra token enters like the others | 306.5b, 614.1 |
| A land on the back of a card couldn't be played from the graveyard | 2 | The same place as the first row | 712.9 |
| Declined cards went to the bottom; a library wasn't shuffled when nothing was found | 2 | They stay in exile; it is shuffled | 701.24d |
| Each creature's toughness compared with the power of the source | 1 | "Its own power" in the record's shape | – |
| Cards exiled by an earlier trigger offered again | 1 | Only the ones of this resolution | 607.2a |
| Tokens just made could not be spoken of ("for each of them, you may attach …") | 1 | The later parts of a resolution see them | 608.2c |

Found by the recheck: a milled card that a replacement effect sent to exile lost the permission to be cast (614.6). Repaired.

## Misleading text: causes

154 were in a question, 128 in an ability's own sentence, 16 in a note. The engine's sentences are made from the record in one file, so nearly all are one missing word there:

- the duration left out ("this turn", "for as long as you control it", until its source leaves);
- whose: "you control", "you don't control", "your own", "under its owner's control", "to its owner's hand";
- "other" and "another" dropped, also inside conditions;
- a target question that told only the first thing done to the target (the pass repaired some shapes of it, round 6 found others: all of them are told now);
- X without its value where it was known, or without saying of which object ("the sacrificed creature's power");
- a yes/no question that didn't say what a yes or a no costs;
- a token without its abilities, or without "tapped and attacking"; a copy without its exceptions;
- where the rest of the looked-at cards goes;
- one object spoken of where several are meant, and the other way round;
- words that spoke of "that player" to that very player;
- a limit left out (total mana value, "that share a type").

`unsaid.ts` keeps this from coming back: it reads every deck record and lists each field the sentence never used. The suite fails when a new one appears
(`clauseUnsaid.test.ts`, allowed ones in `rules/data/clauses/unsaid.allow.json`).

## The three small open items of round 5

- **Conspire** took one creature and then refused it: it takes none or two now, and says so.
- **A land with an Adventure** found by a resolution is cast as its Adventure when no land can be played, and the player is asked when both can be done.
- **The computer began costs it couldn't pay**: it no longer spends mana of mixed colours on "X mana of any one color", which was what was left of it (`aiPaysRight.test.ts`).

## Tests

- `clausePass.test.ts`: the scenes of the mismatches, parts a to h, seen failing on the engine as it was found.
- `clauseWords.test.ts`: the words that name, count or limit something, on the real records.
- `clauseUnsaid.test.ts`, `aiPaysRight.test.ts`: above.

## The measurement: round 6

220 fresh interactions, seed 20261231, on the engine with everything above repaired (9e9cea20). Details and the decisions on disputed items: `docs/ENGINE_AUDIT.md`, "Round 6".

| | Round 6 | 95% interval | Round 5 | Round 4 |
|---|---|---|---|---|
| Wrong results | **7 of 213, 3.3%** | 1.6 to 6.6% | 13 of 217, 6.0% | 8 of 217, 3.7% |
| – wrong board or outcome | 5 | | 4 | |
| – a choice taken away | 2 | | 9 | |
| Misleading text only | **7 of 213, 3.3%** | 1.6 to 6.6% | 8 of 217, 3.7% | 13 of 217, 6.0% |
| Both | 14 of 213, 6.6% | | 21, 9.7% | 21, 9.7% |

- **Wrong results are not under 2%. Gate 2 is not passed.** Fewer than in round 5, but 220 plays can't tell the difference from chance.
- Choices taken away fell from 9 to 2. Boards didn't get better: 5 against 4.
- The pass was not complete. Six of the 14 faults are on single cards whose clause it had called a match (R6-011, 129, 189, 190, 198, 205). The ledger's "matches" means one careful reading, not proof.
- The 14 faults are repaired, each with a test. **The rate after those repairs is not measured**, and no further round was played.

## Found after the round

The last run of the general checks over 100 small-deck games found three more faults, not part of the round's count. All are repaired, each with a test (`invariantsFaults.test.ts`):
- a wrong result: a creature that had been indestructible only because of unspent mana stayed, with lethal damage, after that mana was spent on a spell, until somebody passed (704.3);
- "you may attach an Equipment you control" was asked with no Equipment there (608.2d);
- with a discard that leaves no choice, the next question didn't say what had been drawn (608.2c).

## Left open

| What | Why | What the player does |
|---|---|---|
| Gisela's meld; Mindslaver's controlled turn | By hand on purpose (`docs/ENGINE_COVERAGE.md`) | Do it on the table with the by-hand sheet |
| A spell cast free while something resolves, with a cost for each further target: that cost is taken only from mana already floating (R6-008) | The payment sheet isn't open during a resolution; a note says what is owed | Tap the lands first, or pay by hand |
| A yes/no question for a fight doesn't name the two creatures; a few log lines are missing when a trigger resolves without changing anything | Remarks of the auditors, nothing false | Read the targets on the stack |

## Not verified

- **Nothing here ran on a real phone.** It was played through the live engine, the questions it sends, the table server and the component tests.
- The ledger was judged by models reading the same cards; only the mismatches were read a second time.
- Older app versions show a new question in English until they take the update, and number face-down cards the old way.

Worth trying in the two-phone run, because these sheets are new or changed:
1. A card with two faces cast free by an effect: which face?
2. Targets whose question now goes on ("…, then …"): long sentences on a small screen, in Spanish too.
3. "… Then: …" when choosing what to return or exile (Arid Archway, Fortune, Loyal Steed).
4. Counters moved or shared among several creatures; mana of any combination of colors.
5. The order cards go to the bottom, and the order of triggers that a sacrifice sets off.
6. Modes that each choose their own player.
7. Two face-down creatures on both phones: the same number on each, and it stays when the other is turned up.
8. "Already answered" when each player is asked the same thing.

## Checks at the end

On the code as committed, with develop (counters that can't be put) merged in:

| Check | Result |
|---|---|
| Type errors | 23, the baseline in a worktree |
| `jest rules game table hooks i18n` | 5,171 passed, none failed (9 skipped, 8 to do, as before) |
| Table server smoke test | ALL GOOD, 141 checks |
| Stability gate, 300 games, each twice | passed, no faults |
| Replay library | 329 of 329; the reason for every changed game is in `CHANGES.md` |
| Census | 1,763 cards: 1,761 full, 2 by hand |
| 25 general checks, 100 small-deck games | 18,848 steps, 0 reports |
| 25 general checks, replay library and the audit's scenes | only reports explained in `docs/ENGINE_INVARIANTS.md` (tables set up by hand) |
| Ledger | 1,763 of 1,763 cards, none to compare again |

## The two decks added on 26 December 2026

Seven of Nine (102 cards) and Daredevil, Fearless Fighter (105 cards): 125 cards the 35 decks didn't have, 479 clauses. All are in the local card file. The export with the two decks is
`rules/data/generated/app-decks.dec26.json`; point the scripts at it with `APP_DECKS=<that file>`. The older decks have no new card: the 24 "new" ones counted there are commanders, which the
export's list of cards leaves out. Records: `rules/data/behaviours/dec26-001.json`. (Sorrow's Path had a part by hand until round 9; the engine does it now.)

As two independent readers found them, after a first set of records and repairs by the author of those records:

| Class | Clauses | Cards |
|---|---|---|
| Matches | 464 | |
| Wrong result | 5 | Dissection Tools (attached itself to the wrong creature), Insatiable Avarice (drew before the card was on top), Ojer Pakpatiq (a modal double-faced card copying it came back as its other face), Phantasmal Image (the copy's own sacrifice trigger), Umezawa's Jitte with its bonus on the stack when it left |
| A choice taken away | 1 | Aetherspouts (the owner orders what goes on or under the library) |
| Misleading text only | 6 | Consuming Tide, Cursed Recording, Dreamshackle Geist, Stock Up, T-45 Power Armor (twice) |
| By hand on purpose | 3 | Sorrow's Path (done by the engine since round 9) |

All 12 are repaired. Ledger today: 1,888 cards, 6,877 clauses, 6,872 match, 5 by hand (Gisela's meld, Mindslaver, and the three of Sorrow's Path).

Repairs that are general, not for one card:
- what a manifesting or cloaking trigger calls "that creature" is the face-down one (701.40a);
- a modal double-faced card can't enter transformed (712.11a);
- several cards put on or under a library together: their owner picks the order (401.4), also for a "return to the library" of targets;
- an ability of an Equipment that has left the battlefield still knows what it was attached to (608.2h);
- a copy with an added triggered ability hears its own events (707.9a).

Small mechanics added: coin flips, the "face a dilemma" event, the graveyard cast that returns a creature as a cost, echo, incubate, rebound given to a spell, life that damage can't take below 1, damage that can't be prevented,
modes chosen only once, and a few triggers and amounts. Tests: `clausePass2.test.ts` (scenes in `rules/scripts/clauses/scenes/part-i.ts`) and round 10 of the answer key.

Judged by reading only, never staged: Midnight Clock given several counters at once; a copy effect whose original was countered first; Ian the Reckless leaving before his trigger resolves; that no opponent can win
while Platinum Angel is out. Professor Onyx's seven rounds of discards are logged together at the end.

### Their combinations, staged

30 scenes where several of the new cards meet (`rules/scripts/audit/rounds/r10-b.ts`, R10-019 to 048 of the answer key), every expectation written before the first play. 98 facts as first written: 95 held, two failed for one real fault (the first row below) and one
was my own mistake about the rules (the last row). Found:

| Kind | What | State |
|---|---|---|
| Wrong result | A permanent that enters as a copy of a face-down creature lost what its own text adds to the copy (Phantasmal Image was no Illusion and wasn't sacrificed when targeted). The same change covers an "until end of turn" on such a copy (not staged) (`rules/engine/replace.ts`, 707.2, 708.2) | repaired |
| Misleading text | The coin-flip question showed `{{src}}` on the phone, in both languages | repaired |
| Misleading text | A player asked to pay read "If not: Ana: you may draw a card" (Mystic Remora); now "Ana may draw a card" | repaired |
| Text, Spanish only | Two targets were still described in English: damage that can't be prevented, and a card cast from a graveyard and then exiled | repaired |
| A choice taken away | What is resolving can't be targeted by a spell cast during that resolution (R10-043.5) | repaired 27 December 2026 (what a spell was cast within, `StackItem.within`) |

Tests: `__tests__/unit/hooks/askRound10.test.ts` and the answer key. Sorrow's Path traded the blockers by hand until round 9.
