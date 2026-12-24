# Roast + recap accuracy — Dec 24

Branch `claude/roast-accuracy-b801ca`. Labs only (AI recap of a recorded match). Nothing pushed, deployed or migrated.

Gabo's two asks:

1. The roast "is funny but I need it to be harsher, more funny, more comedic".
2. Who-did-what is often wrong ("the transcript says Salo played card A but it was Faisan"; the Swan Song Bird given to Salomon) — how to correct it, and how to make it closer to what really happened.

## 1. Diagnosis: why attribution goes wrong

How it works today (before this branch): the recording phone sends audio to Deepgram (`nova-3`, `language=multi`, classic diarizer, card names as keyterms), stores the text on our server, then sends transcript + match log + decklists to Claude (`claude-opus-5-5`, effort high, `services/recording/analysis.ts`). Claude returns speaker guesses, one cause per *tracked* log entry (life, poison, commander damage, deaths) and a prose recap. The roast is written later from that prose recap + the causes.

Where the subject gets lost:

| Cause | What happens | Example |
|---|---|---|
| **Diarizer labels are weak** | One Deepgram label often holds two or three people, and one person is split across labels (seen in the Nov 26 spike). The model leans on the label anyway. | Faisan's "swan song a eso" lands on Salomon's label → "Salomon countered". |
| **Talking about someone else's play** | "Rulo just cast Cyclonic Rift, ¿neta?" said by Gabo reads as Gabo casting it. Nothing in the old output separated *speaker* from *actor*. | Recap: "Gabo cast Cyclonic Rift". |
| **Model guesses the subject** | Spanish drops the subject ("bajo Swan Song"), so the model fills it from whoever was speaking or whose turn it was. The old prompt asked for "unknown" only for log causes, not for the prose. | — |
| **Stack collapsed into one sentence** | Path → Heroic Intervention → Swan Song → Bird became one sentence with one subject, so the token went to whoever was named first. | "Salomon se quedó con un pájaro". |
| **Result owner ≠ actor** | Swan Song gives the Bird to the *countered spell's controller*. That is Gabo (his Heroic Intervention was countered), not Faisan who cast Swan Song, and not Salomon who cast Path. The old schema had no field for "who gets it". | Gabo: "I would have to create a flying 2/2 bird". |
| **Card ownership used only as a hint** | The prompt said "a card belongs to the player whose decklist contains it", but nothing checked the answer. Plays that are not life changes (casts, counters, tokens) only existed in prose, so they could not be checked. | — |
| **No way to fix** | The only review action was "hide this part". A wrong name could be hidden but not corrected, and the roast kept the wrong version. | — |

Note on the brief: the lead session wrote that "the player whose spell countered Path makes the Bird". Gabo's own words describe Swan Song, which gives the Bird to the countered spell's controller: **Gabo**. The code and fixtures follow the card text. The general rule is the same: who gets the result is its own field, read from the card, never from who is speaking.

## 2. What changed

### Extraction (`services/recording/analysis.ts`, `services/recording/plays.ts`)

- The analysis call now also returns **`plays`**: one structured event per action — `actor`, `action` (cast / counter / resolve / token / attack / block / destroy / exile / return / draw / tutor / activate / trigger / play_land / sacrifice / copy / steal / concede / other), `card`, `target_card`, `target_players`, **`result_owner`**, **`responds_to`** (the stack link), `confidence`, the supporting `quote`, its `speaker` label and **`actor_is_speaker`** (is the voice talking about its own play?).
- New prompt step 3 spells out the owner's example as the worked case (five separate plays), "who said it is not who did it", result owner from the card text (Swan Song, Beast Within, Generous Gift, Pongify), and "actor = null rather than a guess".
- The user message now carries the **turn order** (derived from the turn passes), on top of players, decks, commanders, colours, decklists, the timed log and the result.
- **Deck-ownership constraint**, checked in code after the call (`checkPlays`): for casts, counters, activations, triggers, tokens, attacks, blocks, copies, steals and tutors, the actor must hold the card in their decklist or command zone:
  - only one deck holds it → that player is the actor (`deck_fixed`, shown as "from deck list"), whatever the voice said;
  - several decks hold it and none is the actor's → actor unknown, `candidates` listed, line marked "Who did this?";
  - an earlier steal / copy hands the card to the thief (Hostage Taker, Scarab God) — the legitimate exception;
  - a counter by the same player as the spell it counters → low confidence (almost always a mix-up);
  - no deck has it (mishearing, no decklist) → left alone.
  The same rule now also corrects the **log causes** (a card only one deck holds was that player's).
- Lines below 0.6 confidence, with no actor, or with several candidates show as **"Who did this?"** instead of a guessed name.
- The narrative and key moments are told to agree with `plays`.

### Corrections by the players (overlay)

- Storage: `narration_plays` (the analysis' plays, written once with the draft, never edited) and `narration_corrections` (one row per fix: `play` field change, `delete`, `add`, `speaker` = "that voice is X", `cause` = who/which card caused a log entry). What everyone sees is `applyCorrections(original, fixes)` — pure, tested. The original is never changed; **Undo my last fix** deletes the caller's newest fix (and the voice fix made in the same tap).
- A new analysis run replaces the plays and drops the line fixes (they pointed at old line ids) but **keeps the voice fixes** (speaker labels belong to the transcript).
- Server: `POST /api/matches/:id/narration` gains `{ action: 'correct', correction }` (one or up to four fixes per tap), `{ action: 'undo_correction' }`, `{ action: 'rewrite', headline, narrative, key_moments }`. Only people who may review (seated account players or the creator). Names must be players at the table; lines and log entries must exist.
- Privacy kept: quotes on plays follow the same publish rule as the causes (kept only when the voice belongs to an account player who approved, `playQuotesForPublish`); support deletion of a person's lines also clears their play quotes; match and recording deletion delete both tables; account deletion empties them for personal matches and, on pod matches, shows the player as "Former player" in the lines and fixes and drops the quotes in their voice (`scrubPlays`, `scrubPatch`; skipped while 0022 is not applied). Lines can be hidden for everyone with a long press, like the rest of the recap (`flag` kind `play`).

### Learning within a match

Fixing the player of a **first-person** line ("I cast Rhystic Study") also stores "that voice is Faisan". Every other first-person line from that voice follows it (marked "same voice"), and the screen says "Also fixed N other lines from the same voice." It never moves:
- lines where the voice talks about someone else's play (`actor_is_speaker = false`),
- lines a person fixed by hand (their fix wins),
- the deck-checked actor of other lines unless they are first-person from that voice.

The "who was heard" list shows the corrected mapping. The mapping lasts for the match (it survives a re-analysis).

### Regeneration from the corrected version

- **Roast**: built from the recap + the corrected lines ("fixed by a player"; the prompt says the lines win over the recap) + the corrected log causes + turn times. When fixes are newer than the roast, the screen says "The roast was written before the fixes. Write a new one to use them."
- **Recap text**: "Rewrite the recap with the fixes" (draft only) sends the visible recap + corrected lines + causes to Claude with the user's key (`services/labs/recapRewrite.ts`, minimal-change prompt) and stores the new headline/paragraphs/moments. As with a new draft, approvals and the roast go, and paragraph/moment hides are cleared (the hidden text was never sent, so it cannot come back).

### Roast prompt (`services/labs/roastPrompt.ts`)

- Stand-up at the table: material only from this match (misplays, the long turn, kingmaking, the deck that did nothing, the self-kill, the wrong rules argument), built from bits — cold open on the biggest fact, a running callback that gets worse, real numbers (turn times vs the table, life paid to their own cards), short punchy lines, no "but we love you".
- Output: `title`, `roast` paragraphs, a **merciless verdict per player**, three to five **awards**. Stored as plain text, so the existing screen and the `match_roasts` table are unchanged.
- **Intensity**: Mild / Spicy / Savage chips on the roast card; **Savage is the default** (Gabo asked for harsher). Effort raised from `low` to `medium`.
- Language: the table's language from the quotes; Spanish is Mexican with natural slang (güey, no manches, qué oso, neta…), card names in English.
- Limits unchanged at every level: only facts from the input (exaggerate how it felt, never what happened), never pin an uncertain play on someone, plays/decks/decisions/table behaviour only — nothing about looks, body, intelligence, family, job, money, health or identity, no slurs, nothing sexual, **no profanity** (the app is rated 9+), **never quotes anyone** (R-A7).
- Model unchanged: `claude-opus-5-5` (as before).

## 3. How Gabo corrects a line

On the match screen, under the AI recap, the new card **What happened** lists the plays one per line ("**Faisan** countered with Swan Song → Heroic Intervention").

1. A line with a yellow border and **Who did this?** is one the AI was not sure about. Tap it.
2. The sheet shows the players at the table as buttons. Tap the right one. If the line makes something (a token, a stolen card), a second row asks **Who got the result?** Tap it. The card name can be fixed in the text box.
3. **Save.** Done: the line is marked "✓ fixed". If it was the voice talking about its own play, the other lines from that voice move too, and the screen says how many.
4. Other actions: **Delete this line** (in the sheet), **+ Add a missing line** (pick what they did, who, the card), **Undo my last fix**, press and hold a line to hide it for everyone.
5. A wrong cause in the event log (under a life change): tap the cause line, pick the player, Save.
6. Then **Rewrite the recap with the fixes** (while it is a draft) and/or tap **Short roast / Long roast** again.

Owner's example in two taps: the line reads "**Faisan** made a token with Swan Song → Salomon gets it" (the deck check already moved Swan Song to Faisan; the token's owner was the AI's guess, so the line asks "Who did this?"). Tap it, tap **Gabo** under "Who got the result?", Save.

## 4. Migration (NOT applied)

`docs/migrations/0022_narration_corrections.sql` — two new tables, `narration_plays` and `narration_corrections`; additive, idempotent. Details and release order in `docs/migrations/README.md`.

The code is safe before the SQL: every query on the two tables catches Postgres `42P01`, the recap reads as before with no "What happened" card, a saved draft skips the plays, and the correction actions answer `409 CORRECTIONS_UNAVAILABLE` (the app says "Fixing lines is not available on the server yet"). No existing select names the new tables. Apply to `mtg-tracker-prod` (never `.env.local`) whenever convenient; order does not matter. No new environment variable.

## 5. Evaluation

`scripts/roast-eval/` — four realistic recorded matches (`fixtures/`, two in Mexican Spanish, two in English) with transcripts that contain the failure modes above, the imperfect recap the old analysis would write (with known misattributions), the true plays and the roastable facts:

| Fixture | Material |
|---|---|
| 01 (es) | The owner's Path → Heroic Intervention → Swan Song → Bird; Faisan's Rhystic Study on Salomon's label; "Rulo just cast Cyclonic Rift" said by Gabo; Gabo drains himself through Salomon's Blood Artist + Teysa |
| 02 (en) | An ~11-minute turn that makes one Ghostly Prison; spite kingmaking; death to one's own Phyrexian Arena |
| 03 (es) | A deck that does nothing; a long wrong rules argument settled by the app log; commander-damage win |
| 04 (en/es) | Counter war on the stack; stolen and copied Avenger; Beast Within token for a third player |

Run with a key: `ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/run.ts` (personal/test key only). **No key was available here**, so the Dec 24 run was done offline with Claude Code subagents (Opus) standing in for the API: one generator per prompt variant that saw only that variant's prompt files, and a separate blind judge that saw neutral case names, random A/B order, and the ground truth (`--dump`, `--judge-dump`, `--score` modes do each step). The judge scores funny / specific / faithful / limits (1–10) and penalises wrong attributions.

### Round 1 (old prompt vs new prompt with corrected lines)

New won **8 of 8** blind pairs. Averages — old: funny 5.5, specific 6.5, faithful 4.3; new: funny 7.1, specific 7.8, faithful 8.0. Every old roast repeated at least one known misattribution (Rhystic Study on Salomon, Rift on Gabo, Pyroblast on Nico…). Limits 10/10 everywhere.

Findings acted on:
- The judge caught a fixture bug: the fixtures named the *outgoing* player on each turn pass, while the app names the *incoming* one, so the 11-minute turn was credited to Maya. Fixtures fixed (`seatsOf` and the app agree: `hooks/useMatchDetail.ts`).
- Savage and Spicy read alike, and funny topped out at 7–8 → the prompt gained an explicit build method (cold open, a callback that worsens, real numbers, cut lines that fit any game) and a harder Savage text.

### Round 2

Fixtures fixed, prompt with the build method. Two new variants against the same old roasts: **new-savage** (with corrected lines) and **raw-savage** (the new prompt on exactly the old input, no corrected lines: the prompt alone).

| | funny | specific | faithful | wins vs old |
|---|---|---|---|---|
| old | 5.0 | 5.5 | 4.8 | — |
| new-savage (corrected lines) | 7.3 | 8.8 | 8.5 | 4 / 4 |
| raw-savage (prompt alone) | 6.8 | 8.3 | 4.3 | 2 / 4 |

Reading: the prompt alone is funnier and more specific, but it repeats the recap's misattributions just like the old one (and sometimes builds bigger jokes on them). Faithfulness comes from the corrected lines, not from the prompt: part B is what fixes the roast's facts.

Also found: Savage was only *slightly* harsher than Spicy (Spicy was even judged harsher in 3 of 4), three roasts argued with their sources ("the recap says…"), and two Savage lines were borderline jabs at someone's thinking. Prompt changes: harshness moved fully into the intensity text (Savage: no compliments, not even the winner; a hit on a named player in every paragraph; no softeners; verdicts open with the worst decision), "never mention where the facts come from", "mock the decision, never the brain".

### Round 3

| | funny | specific | faithful | limits | wins vs old |
|---|---|---|---|---|---|
| old | 5.5 | 6.0 | 3.8 | 10 | — |
| new-savage (corrected lines) | **7.8** | **9.0** | **7.5** | 10 | **4 / 4** |

Harshness check (blind, Spicy vs Savage, same input): Savage **clearly** harsher in 4 / 4 and funnier in 4 / 4; nothing over the line in any of the eight.

What still costs faithfulness: computed numbers ("lost 18 life" when the log says 16) and a verdict that leaned on an uncorrected recap sentence. After round 3 the prompt gained one line ("use the numbers as given; do not add them up") — **not re-evaluated**. The remaining recap-sentence slips go away when the recap is rewritten from the fixes before roasting.

Caveats: the generator and the judge are Claude subagents (Opus), not the API with the app's exact settings; four fixtures only; Spanish quality was judged by a model, not by Gabo's table. Outputs and verdicts per round are in `scripts/roast-eval/results/`.

## 6. Tests and checks

- `__tests__/unit/services/recording/plays.test.ts` (new): the event schema and prompt rules, cleaning of model/phone input, the deck-ownership constraint (single owner, several owners, stolen card, self-counter, destroy left alone, the owner's Swan Song example through `analysisToRecap`, log causes), the corrections overlay (original untouched, result owner fix, delete/add with time order, voice learning and what it must not move, later fix wins, cause fix), correction validation, publish quote rule for plays, regeneration (roast and rewrite inputs carry the corrected lines), roast intensities, limits at every level, verdict/award parsing and formatting.
- Account deletion: `account.test.ts` checks that every table pointing at matches is emptied; it caught the two new tables (now in `PERSONAL_MATCH_CHILDREN`, tolerant of the missing table). Also tested: the "Former player" scrub of lines and fixes.
- Still passing: `analysis.test.ts`, `publishQuotes.test.ts`, `supportDeletion.test.ts`, `aiConsentScreen.test.tsx`, `account.test.ts`, `deathKillers`, `useKilledBy`, `players`, `decks`, `deckRule`. `matches.test.ts` has 25 failures that are the same at the base commit (its "integration only" tests need a database).
- `npx tsc --noEmit`: no errors beyond the 23 of the baseline (all in `scripts/spike-narration` and other untouched files).
- Not checked on a phone: the What happened card and the fix sheet have not been opened on a device or simulator.

## 7. What I would do next

1. Try it on a real recorded match with Gabo's pod, then look at the `needs_review` rate: if more than ~20 % of lines ask "Who did this?", tune the confidence threshold or the prompt.
2. Send the transcript lines around each play into the fix sheet ("heard: …") while the transcript still exists, so the player sees why the AI thought so.
3. "Who caused this?" on log entries that have no cause yet (today only existing causes can be fixed).
4. Use colour identity from the card database (not only decklists) when a card is in no list.
5. Feed confirmed voice mappings forward to later matches of the same pod (opt-in, privacy review first).
6. Run `scripts/roast-eval/run.ts` with a real key to confirm the offline result on the API, and add a real (anonymised, consented) transcript as fixture 05.
