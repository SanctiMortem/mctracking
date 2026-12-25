# Roast + recap accuracy — Dec 24

Branch `claude/roast-accuracy-b801ca`. Labs only (AI recap of a recorded match). Rules verdicts for debates (part C): section 6. Nothing pushed, deployed or migrated.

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
- New prompt step 3 keeps the stack apart with a neutral worked case (A casts, B protects, C counters: one play each, plus the token), "who said it is not who did it", result owner from the card text (Swan Song, Beast Within, Generous Gift, Pongify), and "actor = null rather than a guess".
- The user message now carries the **turn order** (derived from the turn passes), on top of players, decks, commanders, colours, decklists, the timed log and the result.
- **Deck-ownership constraint**, checked in code after the call (`checkPlays`): for casts, counters, activations, triggers, tokens, attacks, blocks, copies, steals and tutors, the actor must hold the card in their decklist or command zone:
  - only one deck holds it → that player is the actor (`deck_fixed`, shown as "from deck list"), whatever the voice said;
  - several decks hold it and none is the actor's → actor unknown, `candidates` listed, line marked "Who did this?";
  - an earlier steal / copy hands the card to the thief (Hostage Taker, Scarab God) — the legitimate exception;
  - what a card left behind belongs to whoever got it: Gabo can attack with the Bird from Faisan's Swan Song, or search for the land Salomon's Path to Exile gives;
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
- lines whose card that player cannot hold: one speaker label often mixes two people, so when Faisan and Salomon share a label, Salomon's own Path to Exile stays Salomon's (`holders`, from the decklists);
- lines where the voice talks about someone else's play (`actor_is_speaker = false`);
- lines a person fixed by hand (their fix wins).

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

(Since the evening of Dec 24 there is a quicker way that also works on published and older recaps: §9.)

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

Run with a key: `ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/run.ts` (personal or test key only). **No key was available here, so nothing below was run on the API.** Claude Code subagents (Opus) stood in for it: they wrote the roasts from the dumped prompts, and a separate judge scored pairs under neutral case names in random A/B order, with the ground truth, on funny / specific / faithful / limits (1 to 10).

Read the scores with these limits in mind:

- **Old and new did not get the same input.** Old got the imperfect recap (what the live app gives it). New also got the true plays, as if the players had fixed every line. So the faithfulness gap is a best case, and mostly comes from the corrected lines. Only `raw-savage` in round 2 compares the prompts on nearly equal input (it still gets decks and turn times).
- The new roasts have verdicts and awards, so a judge can guess which side is new.
- One agent wrote several variants in the same context (Spicy and Savage in rounds 1 and 3, new and raw Savage in round 2), and in round 3 it was told to mind how the intensities differ. That can inflate the Spicy / Savage gap.
- Four matches, one roast each, one judge per round, and the same four old roasts in every round.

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

### Extraction check (who did what)

`scripts/roast-eval/extract.ts` puts each fixture transcript through the real analysis prompt, then through the app's own parsing and deck check, and compares with the true plays. Run it with `ANTHROPIC_API_KEY=…` for the API. **Not run on the API**: four Claude Code subagents (Opus), one per match, answered the dumped prompt without being given the fixture answers.

| Fixture | True lines with a card that were found | Right player | Token's owner |
|---|---|---|---|
| 01 (the Swan Song Bird) | 21 / 23 | 21 / 21 | 1 / 1 (Gabo) |
| 02 | 21 / 23 | 21 / 21 | — |
| 03 | 16 / 16 | 16 / 16 | — |
| 04 | 18 / 21 | 18 / 18 | 2 / 2 |

The 7 lines not found are mostly token attacks (Goblin, Plant, Bird) that the answer names differently. After a fix (below), no line asks "Who did this?".

Do not read this as "100 % accurate":
- The transcripts are written, not recorded: they are cleaner than real table audio, and the answers and fixtures come from the same family of models.
- There is no run of the old extraction to compare with (it had no per-play output).
- The score covers only lines matched to a true play. The other extracted lines, and lines without a card, were not checked one by one.
- The deck check had nothing to correct in these answers, so it is proven only by the unit tests.

The check did find a bug in the deck check: it removed Gabo's name from "attacks with the Bird" (Swan Song is not in Gabo's deck) and from the land search after Path to Exile, and Nico's from an attack with a Beast Within token. Fixed and tested. So the final result was measured on the same four matches that exposed the bug.

Spanish quality was judged by a model, not by Gabo's table. Outputs and verdicts per round are in `scripts/roast-eval/results/`.

## 6. Rules debates: what the rules actually say (part C)

Before: a debate held only the question and "how it was settled", so it repeated what the table agreed on, right or wrong. Now each debate has:

1. **what was argued** (`argued`, new in the analysis; the analysis is told to report the table's agreement as it was and never to hint whether it was correct);
2. **what the table agreed on** (`outcome`, kept);
3. **what the rules say should have happened**, with rule numbers;
4. **a verdict**: the table was right / the table was wrong / the rules do settle it (the table never agreed) / could not confirm with the rules.

### How it works

Nothing is answered from memory (`services/labs/rulesCheck.ts`, on the phone with the player's Claude key):

1. **Plan**: a small Claude call names the cards, the search phrases in the rules' own English, and possible rule numbers per debate. The numbers are only search hints; one that does not exist finds nothing.
2. **Look up**: `POST /api/rules/lookup` returns excerpts per debate, 16,000 characters at most: the hinted rules with their sub-rules, the glossary and the rules it points at, a word search (BM25) over all 3,183 rules, the keywords on the cards, and each card's Oracle text and rulings.
3. **Decide**: a second Claude call reads only those excerpts. Then code drops every rule number that was not in the excerpts. (Changed later: up to four calls, see §11.) The verdict becomes "could not confirm with the rules" when nothing valid is left to cite, when confidence is under 0.7, or when a number from outside the excerpts appears in the text.

It runs right after the analysis of a new recording. If it fails, the recap is saved without it. **Check with the rules** under the debates (players of the match) runs it for older recaps, failed checks and unconfirmed debates. On a draft that starts the approvals again; it always deletes the roast, which was written without the verdict. The server takes a ruling only for the same debate and question.

### How the rules reach the server

**Chosen: the route downloads Wizards' published rules file the first time a debate is checked** and keeps the search index in memory (`services/rulesCheck/source.ts`); it looks for a newer edition once a day.

- Why not bundle an index: this repo's rule is never to commit Wizards' text (`docs/ENGINE_HANDOFF.md`, `fetch-comprehensive-rules.ts`), and an index that can support a verdict has to hold that text. Downloading also keeps the edition current; each ruling stores and shows its edition.
- Size: nothing added to the app or repo. The built route is 174 KB and contains no rules text. The download is 1 MB (2026-11-06 edition).
- Time, measured from this computer: 5.7 s for the first lookup with three cards (rules page, file, index, Scryfall), 4 ms when repeated.
- If the rules page changes its layout, it uses the 2026-11-06 file by its address. If the download fails, the route answers 503, nothing is stored and the app says so.
- Not tested from Vercel: Wizards' site could refuse Vercel's servers. Try one debate after deploying.

Card names go to Scryfall, which the app already uses. No player name, transcript or match goes to the lookup route. No migration: `argued` and `ruling` live inside the existing `rules_debates` jsonb. No new environment variable.

### On screen and in the roast

Under each debate: what the table agreed, then the verdict and the first rule number ("✗ The table was wrong · rule 608.2b"). Tap for what was argued, what should have happened, why, all rule numbers, cards and edition. English and Spanish. Press and hold still hides a debate.

The roast gets the argument and the verdict: being confidently wrong is material; an unconfirmed ruling never becomes a joke about who was right. **The roast prompt with these two additions was not re-evaluated.**

### Evaluation

`scripts/roast-eval/rules.ts` runs the app's own plan, lookup and verdict code on ten debates with known answers (`rules-cases.json`, four Spanish, six English). `ANTHROPIC_API_KEY=… RULES_DATA=<rules/data/generated> npx tsx scripts/roast-eval/rules.ts`. **Not run on the API**: Opus subagents stood in for both Claude calls and saw only the dumped prompt.

| Case | Table agreed | Verdict | Rules cited |
|---|---|---|---|
| Hexproof in response to Path to Exile (es) | Path still exiles | wrong | 608.2b, 702.11b, 117.7 |
| Same, but Swan Song countered the hexproof spell (es) | Path exiles | right | 701.6a, 608.2b |
| Who gets Swan Song's Bird (es) | the player who cast it | wrong | 112.2, 111.2, 608.2h |
| Commander returned to hand (es) | cannot go to the command zone | wrong | 903.9b, 903.9a, 614.1a |
| Does a commander "die" on its way to the command zone | no trigger | wrong | 903.9a, 700.4, 701.8a, 704.6d |
| Trample + deathtouch | only 1 tramples over | wrong | 702.19b, 702.2c, 510.1a |
| Trample, blocker gone before damage | all damage to the player | right | 702.19d, 509.1h, 506.4, 510.1c |
| 12 + 10 damage from two partner commanders | out of the game | wrong | 702.124d, 903.10a, 704.6c |
| Responding to a sacrifice paid as a cost | never agreed | the rules settle it | 602.2, 602.2b, 601.2h, 117.3c |
| "Does the enchantment stop the trigger?", no card named | trigger allowed | could not confirm | none |

**10 of 10 verdicts matched the known answers.** A separate judge subagent looked up every cited rule in the local rules: all verdicts and explanations correct, all citations real. Its notes:

- The one wrong rule number was in my own answer key (702.19e; the current rule is 702.19d, which the check cited correctly from the excerpts). Key fixed.
- The sacrifice answer says you can respond to the ability afterwards; that is not true of a mana ability, and the question does not say which kind it is.
- Two Spanish answers used an awkward tense. The prompt now asks for "debió…" / simple past; **not re-run after that change**.

The longest run of words copied from an excerpt was 6.

Limits: ten cases written for this test, all common situations with the needed facts in the question. Real debates come from noisy audio: if the analysis misheard what was argued, the verdict is about the wrong question. Layers, replacement-effect order and unusual cards were not tested.

## 7. Tests and checks

- `__tests__/unit/services/rulesCheck.test.ts` (new): the lookup, invented rule numbers, every way to "could not confirm", one ruling per debate, storage, publishing and account deletion keep and clean the ruling, a ruling for an older draft is refused, the roast input. `__tests__/unit/labs/rulesDebates.test.tsx` (new): collapsed, expanded, unconfirmed, who sees the button.
- `npx expo export -p web` (the Vercel build command) passes, and the built lookup route loads and refuses a request with no sign-in.

- `__tests__/unit/services/recording/plays.test.ts` (new): the event schema and prompt rules, cleaning of model/phone input, the deck-ownership constraint (single owner, several owners, stolen card, tokens and searches given by someone else's card, self-counter, destroy left alone, the owner's Swan Song example through `analysisToRecap`, log causes), the corrections overlay (original untouched, result owner fix, delete/add with time order, voice learning and what it must not move, later fix wins, cause fix), correction validation, publish quote rule for plays, regeneration (roast and rewrite inputs carry the corrected lines), roast intensities, limits at every level, verdict/award parsing and formatting.
- `__tests__/unit/labs/whatHappened.test.tsx` (new): the card and the fix sheet rendered in a test, and what each tap sends.
- Account deletion: `account.test.ts` checks that every table pointing at matches is emptied; it caught the two new tables (now in `PERSONAL_MATCH_CHILDREN`, tolerant of the missing table). Also tested: the "Former player" scrub of lines and fixes.
- Still passing: `analysis.test.ts`, `publishQuotes.test.ts`, `supportDeletion.test.ts`, `aiConsentScreen.test.tsx`, `account.test.ts`, `deathKillers`, `useKilledBy`, `players`, `decks`, `deckRule`. `matches.test.ts` has 25 failures that are the same at the base commit (its "integration only" tests need a database).
- `npx tsc --noEmit`: no errors beyond the 23 of the baseline (all in `scripts/spike-narration` and other untouched files).
- Not checked on a phone: the What happened card and the fix sheet have not been opened on a device or simulator.

## 8. What I would do next

1. Try it on a real recorded match with Gabo's pod, then look at the `needs_review` rate: if more than ~20 % of lines ask "Who did this?", tune the confidence threshold or the prompt.
2. Send the transcript lines around each play into the fix sheet ("heard: …") while the transcript still exists, so the player sees why the AI thought so.
3. "Who caused this?" on log entries that have no cause yet (today only existing causes can be fixed).
4. Use colour identity from the card database (not only decklists) when a card is in no list.
5. Feed confirmed voice mappings forward to later matches of the same pod (opt-in, privacy review first).
6. Run `scripts/roast-eval/run.ts` with a real key to confirm the offline result on the API, and add a real (anonymised, consented) transcript as fixture 05.

## 9. Fixing a recap from memory: tell it, break it up, see why (second pass)

Owner's case: the recap said Salomon got the 2/2 Bird. Really Salomon cast Path to Exile on Gabo's Beorn, Gabo answered with a hexproof spell, Faisan countered it with Swan Song, Gabo got the Bird, Path resolved and Gabo searched for a basic. The recap was published, had no lines and its transcript was gone, so nothing in §3 could fix it.

**No migration and no environment variable.** Everything below is stored in the two tables of 0022. Deploy the server before the OTA.

### On the phone

1. Open the match, then the recap. Tap **Tell it what really happened**.
2. Write it in your own words, English or Spanish. Tap **Continue**.
3. **This is what I understood** shows the lines, indented by what answered what. Tap a line to change it, or **Change my text** to write it again.
4. Tap **That's right**. The lines are saved, the parts of the recap that contradict them are rewritten, wrong causes in the log are fixed, and a new roast is offered.
5. **Undo my last fix** takes all of it back in one tap.

Also: tap any paragraph, key moment or line for **Why does it say this?**; **Break the recap into lines** in What happened; **Fix these N plays together** under a stack.

### How it works

- `services/labs/recapFixes.ts` (prompts, schemas, parsing; pure), `recapFixesRun.ts` (calls, with the user's own key), `recapRewrite.ts` (returns only the parts that must change), `services/recording/why.ts` (reasons and stacks), `components/labs/FixSheet.tsx` (one sheet for every tap).
- Fixes are rows in `narration_corrections`; new kind `text` holds a rewritten part (`headline`, `paragraph:N`, `moment:N`). The model's original is never changed and is shown under Why.
- One tap is one INSERT, so all its rows share `created_at` and are undone together. Row ids are random, so new lines carry `after` and are put back in order by `inOrder`.
- Lines read from the recap are stored in `narration_plays` with `source: 'recap'`, and never above 0.8 confidence. Where the decklists caught the text naming the wrong player, who got the result is marked for review too.

### Decisions

| Question | Decision |
|---|---|
| Player's words against the decklists | Decks fill blanks. Since §12 a contradiction needs "Apply anyway". |
| A card the player did not name | Stays as described ("a hexproof spell") unless exactly one card fits. |
| Break into lines automatically? | No, a button. It would spend the Claude key of whoever opens the match. |
| Published recap | Stays published and shows "Edited by <player>" with the date. The old approvals stay as a record. |
| Draft recap | New or undone recap text restarts the approvals. |
| Someone disagrees with an edit | They hide the part or tell their own version; the latest wins. Since §12 the player it is about can undo it too. |
| Existing roast | Kept and marked older than the fixes; a new one is offered. |
| Rewrite fails | The lines are saved anyway; the rewrite can be asked for again. |
| Decklists | Any player seated in the match can fetch the match's decklists for this. |

### Evaluation

No API key here, so Opus subagents stood in for the API with the exact prompts. `scripts/roast-eval/fixes.ts` runs the same with `ANTHROPIC_API_KEY` set. Answers are in `scripts/roast-eval/results/fixes/`.

- Owner's story in English and Spanish: six lines, every actor right, the Bird with Gabo, the log cause fixed, and only the wrong paragraph and moment rewritten. "It was not Salomon, Gabo got the Bird" gives one line and the same rewrite. Text that is not about the match gives nothing.
- Limits: one context answered all the tell prompts, so they are not independent, and the prompts were clarified afterwards (what goes in a search line, descriptions, translation). Only the Spanish and short rewrites were rerun after that.

### Is the roast input too thin on old recaps?

Partly. Fixtures 01 and 02, same roast prompt, one roast each, one judge that did not know which was which:

| Roast input | 01: funny / specific / faithful | 02: funny / specific / faithful |
|---|---|---|
| Old recap: prose, log, turn times | 6 / 7 / 6 | 7 / 7 / 9 |
| Plus lines read from the recap | 7 / 8 / 9 | 6 / 6 / 7 |
| Plus lines told by the players | 8 / 9 / 10 | 8 / 9 / 10 |

- Told lines were best in both. They bring the facts the prose lost (who cast Chaos Warp, what killed Jordan), and those were the best jokes. The told lines were written from the fixtures' ground truth, so this is the best case.
- Breaking the recap into lines helped once and hurt once: it adds structure, no new facts. Use it to fix a recap, not to get a better roast.
- What no version had is the table itself. All six roasts run on cards, life totals and turn times; none could use what people said (the grudge, the salsa, "who puts Draco in a deck"). The recap prose does not carry it, and "tell it" keeps only plays, so a funny remark typed there is dropped. This probably explains "it doesn't feel like making fun of the match" better than the prompt does.
- Two matches and one roast per cell: a direction, not a measurement. The roast prompt was not changed in that pass; §10 does.

### Checked

- Tests: `recapFixes.test.ts` (owner's case as fixture `beornMatch.ts`, batch fixes, published recaps, approvals, undo, derived lines), `fixSheet.test.tsx`.
- Web build passes. The flow (tell, confirm, accept, why, stack, Spanish) was opened in a phone-sized browser with sample data and canned answers. Not tried on a phone, with the real API, or against a database.

### Open

1. Let "tell it" and the recap keep table moments (remarks, grudges, bets) and pass them to the roast. The transcript is deleted after review, so for new matches they must be captured when the recap is written.
2. ~~Rules debates are not rewritten by "tell it"~~: done, §12.
3. Older app versions still use the old whole-recap rewrite, on drafts only.
4. Each "tell it" makes two Claude calls on the user's key.

## 10. The roast is made of comparisons (third pass)

Gabo: it was "just saying what happened in a mocking manner". Taking two life at a time "like a polite houseguest knocking on your door" is funny; "a masterful board wipe beaten by the cheapest spell there" is not.

### What changed in `services/labs/roastPrompt.ts`

- **The unit is the comparison:** one exact fact landed on one everyday picture that fits only that fact. His two lines are in the prompt as the good and the bad example, without a player's name and with an order never to reuse them.
- **Test for every sentence:** without the adjectives, is anything funny left? Is there a picture? Does it break if the number, card or player changes? If not, find the picture or cut.
- **Method:** list the facts, name what is odd about each, find three pictures with the same oddity, keep the least obvious one that is understood at once. The best one is the running bit and gets worse as the match goes on.
- **Variety:** "like a…" at most once per paragraph; scenes, complaints, receipts, headlines. One simple picture per fact, no switching halfway, none of the usual props (loyalty cards, employee of the month, forgotten subscriptions…).
- **Verdicts and awards** follow the same rule. A verdict names the play in plain words, then the picture.
- **Spanish:** pictures thought in Spanish, from everyday Mexico.
- **Thin input:** fewer facts, better pictures, fewer paragraphs.
- **Limits:** how someone played (timid, greedy, slow, oblivious) is fair game. Still nothing about the person, no quotes, no profanity, and no pictures of illness, injury, pregnancy, homelessness, tragedy or abuse.

### Evaluation

The judge has a new score, **images**: it counts sentences that land a fact on a fitting picture, generic pictures, and sarcastic retelling. `previousRoastPrompt.ts` freezes the prompt that was live before. New fixture 05 is a pre-update recap: prose, log and turn times, no lines (`thin`). Both prompts got the same input. Savage, long.

    npx tsx scripts/roast-eval/run.ts --variants prev-savage,new-savage --baseline prev-savage

Final round, before → after:

| Match | Funny | Images | Specific | Faithful |
|---|---|---|---|---|
| 01 (es) | 8 → 8 | 5 → 8 | 9 → 9 | 9 → 9 |
| 02 (en) | 8 → 8 | 4 → 8 | 9 → 9 | 9 → 8 |
| 03 (es) | 7 → 8 | 4 → 8 | 9 → 9 | 6 → 8 |
| 04 (en) | 8 → 8 | 5 → 8 | 9 → 9 | 10 → 10 |
| 05 (es, thin) | 7 → 8 | 4 → 8 | 8 → 9 | 10 → 10 |
| **Average** | **7.6 → 8.0** | **4.4 → 8.0** | **8.8 → 9.0** | **8.8 → 9.0** |

Sentences with a fitting picture: 39 % → 70 %. Sarcastic retelling: 50 % → 26 %. The new prompt won 5 of 5, also in the first round (images 4.2 → 7.8). Between the rounds: verdicts nobody could trace to a play, pictures with too many parts, and stock props. Outputs and scores: `scripts/roast-eval/results/round4*` and `round5*`.

Read it with these limits:
- No API key: Opus subagents wrote and judged. One roast per match and prompt, one judge per round.
- The blinding is weak: the old roasts share a formula ("Here lies…"). The judge knew it was scoring images, which is what the new prompt asks for.
- The judge's "funny" barely moved. The gain is in the kind of joke; whether it is funnier is for the table to say.
- After the last round three small lines changed without another run: lines also beat Key moments, thin input beats the asked length, and injury, pregnancy and homelessness pictures are out (the judge had flagged one roast for them).
- Fact error left in 03: Toño's Atla Palani "in play". The recap says so and no line denies it; only a player can fix it (§9).
- The point lost in 02 is a table debate that is in the input but missing from the judge's sheet.
- Mild and Spicy share the new rules. Spicy was written for two matches with the prompt one step before the final one and read, not judged.

## 11. Rules check, second pass: debates that name no card

The owner's report: too many debates came back "could not confirm with the rules". His example: a player paid life for a card, something gave a discount, and the table argued whether the discount lowers the life. The answer is general: mana value is the printed cost (202.3), a discount changes only what is paid in mana (118.7, 118.9c, 601.2f), and X is 0 off the stack (202.3e, 107.3).

**Why it failed.** When the debate names the cards the first version already got it right (21 of 21 test debates). It failed when the answer depends on a card nobody named: the planner saw only the debate and the play lines, so it guessed from memory or looked up no card, and the judge rightly refused to decide without the text. It also had one try, never saw a printed mana cost, and said only "could not confirm".

### What changed

1. **Cards.** The planner now sees the decklists and the log's life changes with a known cause, and lists every card that fits the description. The server also searches the text of the decks' cards (our own `cards` table) for what the debate is about ("cost less", "pay life equal to…") and returns up to ten candidates, played ones first. Every card carries its mana cost, its printed mana value and whose deck it is in. If Scryfall does not answer, the text from our table is used.
2. **Ideas → rules** (`services/rulesCheck/concepts.ts`). 64 ideas in the words players use, EN and ES, each with the rules and glossary entries that define it. They are fetched first, from the debate's own words and from the planner's list. Numbers only; the text still comes from the downloaded file. `npx tsx scripts/roast-eval/concepts-check.ts` checks every number after a new edition.
3. **Look again.** An unconfirmed or unsure debate can ask for rules, ideas or cards; they are fetched and only that debate is decided again, twice at most. A rule cited without its text is fetched instead of throwing the verdict away. If an extra look fails, what was settled stays.
4. **When it may confirm.** General rules, card text and rulings together are enough. "Could not confirm" is left for an unknown fact that changes the answer, or sources that do not settle it.
5. **Says what is missing.** One line ("we don't know which permanent gave the discount…"), then "Which card was it?" with up to four cards from the decks to tap, or a field to type it (or "What happened?"). That debate alone is checked again with the answer. Players of the match only.

`missing`, `ask`, `options` and `told` live in the existing `rules_debates` jsonb: **no migration**. Names in them are scrubbed like the rest. The lookup route now also receives the card names of the decks; still no player, match or debate text. The route is backwards compatible in both directions; ship the server first, then the OTA.

### Results

38 debates (`rules-cases.json`): the ten old ones, nine of the owner's kind with the cards in the play lines, and 19 that do not name the card, cannot know it, or get it from a player afterwards. Old and new code ran through the same harness, with subagents standing in for Claude. 35 can be settled by the rules; for the other three "could not confirm" is the right answer.

| Confirmed, with the right verdict | Before | After |
|---|---|---|
| Opus, all that can be settled | 29 of 34 (85%) | 35 of 35 |
| of those, card not named | 10 of 15 | 15 of 15 |
| Sonnet, the 24 harder ones | 19 of 24 (79%) | 24 of 24 |
| First look-up emptied on purpose (Opus, 12) | – | 12 of 12, after one more look |

The 35th is the re-check after a player names the card, which the old code does not have. No version confirmed anything wrong. With two cards that give different answers (Training Grounds, Sapphire Medallion) the new one asked and offered them.

A separate judge subagent checked the 38 new Opus rulings against the local rules and card texts: verdicts 38 right, "what should have happened" 38, citations 38 (62 rule numbers, all real), explanations 36. One said a double-faced card's text was not available (it had been asked for by its front name; now either face works, in the citations too), the other generalised Training Grounds' "never below one mana" to every discount.

Limits: **not run on the real API**; the debates and decks are made up, most were written after seeing where the old code failed, and most have the table in the wrong. The old code's result depends on luck: the owner-shaped debate failed on two of three Opus runs and passed on one. The evaluation reads cards from a local file, so Scryfall and the `cards` table query were not exercised. More text per debate (about 28,000 characters instead of 16,000) and up to two more calls make a check slower and dearer on the player's key.

Run it: `ANTHROPIC_API_KEY=… RULES_DATA=<rules/data/generated> npx tsx scripts/roast-eval/rules.ts`. Outputs: `scripts/roast-eval/results/rules-dec24b/`.

## 12. Debates can be fixed, and every fix is held against the recording

The owner's report: the recap said the table argued about who gets the Bird when Swan Song counters Fatal Push. They argued about whether Fatal Push had already resolved. He also asked that a typed fix be matched with the transcript, so nobody can rewrite the match at will.

**No migration and no environment variable.** Three new kinds of row (`debate`, `debate_add`, `debate_delete`) go in `narration_corrections`, whose `kind` is free text and `patch` is jsonb. Deploy the server before the OTA.

### On the phone: fixing that debate

1. Open the match and its recap, and find the debate under **Rules debates**.
2. Tap **This isn't what we argued**.
3. Write it in your own words, English or Spanish: "the debate was whether Fatal Push had already resolved; if not, Swan Song counters it". Tap **Continue**.
4. **This is what I understood, and where I heard it** shows the question, what each player said, what the table decided, and the words and minute it was found at. Wrong? **Change my text**.
5. Tap **That was it**. The debate is replaced, the old ruling goes, and the new debate is checked with the rules by itself. It shows "changed by <you>".

**Undo this change** brings back the old debate with its old ruling. **This debate never happened** (step 3) takes it out. **+ Add a debate that is missing** is the same flow for one the recap missed.

### Debates follow the plays

A ruling answers a debate about certain plays. When a line that names one of its cards is fixed, the ruling is dropped, the debate is written again from the fixed lines and checked again. "Tell it" does this in the same save; after a tap fix it happens right after, on the phone of whoever made the fix and only if they already accepted AI use. If it fails, the debate says that a play was fixed and offers **Check with the rules**. One undo takes back the fix and the debate that followed it.

Timing words ("had it resolved", "still on the stack", "ya se había resuelto", "seguía en la pila") now lead to rules 117, 405, 601.2a and 608 (`already_resolved` in `concepts.ts`).

### Every fix is matched with what was recorded

Two readers. Claude, on the phone, reads the player's words against the transcript and the timed log, fills in what they left out, and answers per line. Then the server checks what code can check, for every fix (`services/recording/grounding.ts`): the quote must really be in the transcript, and the log, the result and the decklists must not say otherwise.

| Found | What happens | Shown afterwards |
|---|---|---|
| Heard | Saved. The words and the minute are shown on the confirm step | changed by X |
| Nothing against it (not heard, a pause) | Saved | changed by X |
| Contradicted by the recording, a decklist, or a player already out | Not saved, with the evidence, until **Apply anyway** | changed by X, not what was heard |
| No trace of it, or against the log or the result (whose commander did the damage, who won) | Not saved, with the reason | – |
| Recording's text gone | Checked against the plays, log, result and decks only | from memory, not checked against the recording |
| Claude not available | A typed card or line can be saved with **Save it without checking** | the line's "why" says it was not checked |

Picking another player for a line is one tap and does not call Claude; the log and decks are still checked. App versions that cannot ask have contradicted fixes saved and marked, never the refused ones.

### Decisions

| Question | Decision |
|---|---|
| Who sends the transcript to Claude | Only the recorder's phone. The privacy policy says the words go to the recorder's Claude account. For the other players the server looks for the cards and shows the minute, without the full reading. Changing this needs one sentence in the policy. |
| Keep an index of evidence after the review? | **Not built.** The original plays, which are never changed, already keep who did what, with what, to whom and when; the log, decks and result stay too. Anything more would be a second copy of the talk, guests included, after we promised to delete it. |
| Are the words heard stored with a fix? | No. Only what it rests on and the time. |
| A fix to someone else's play | Everyone sees "changed by X". That player can undo it. Deleted lines and debates are listed with who removed them. |
| Disputed fix | The player it is about can take it back, or anyone in the match can hide the part. There is no vote: the latest version stands. |
| Approvals on a draft | A debate or text fix restarts them all. A line fix takes back only those of the other players it is about. |

### Checked

- `grounding.test.ts` (fixture `swanSongMatch.ts`): supported, contradicted by the transcript, by the log and by a deck, no anchor, transcript gone, the owner's debate told in words then checked and undone, a debate dropped and followed after a play fix, undo by the affected player. Screens in `fixSheet`, `whatHappened`, `rulesDebates` tests.
- `scripts/roast-eval/grounding.ts`, 15 made-up cases, English and Spanish, with a subagent standing in for Claude: 14 as expected. The owner's debate came out right in both languages. The other one: a fix took the Bird out of the match, and the debate about who gets it was dropped instead of rewritten. That is a fair reading; it is listed as "no longer fits after a fix by X" and can be put back.
- Rules check on two timing debates (`rules-cases.json`, group `timing`): still on the stack → table right (117.4, 701.6a); already resolved → table wrong (117.4, 608.2n).
- The debate flow in Spanish and a contradicted fix in English were opened in a phone-sized browser with canned answers.
- Limits: **not run on the real API, on a phone or against a database.** The cases are few and written by the author of the prompts, and one context answered 14 of them.

### Limits

1. The server cannot repeat Claude's reading. A tampered app could report a contradicted fix as "nothing against it", unless the log, the result or a deck shows it.
2. The transcript is speech-to-text: a card it spelled beyond recognition counts as not mentioned, and then needs "Apply anyway".
3. A fix now makes up to four or five Claude calls on the user's key (understand, rewrite, rules check).

Run it: `ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/grounding.ts`. Outputs: `scripts/roast-eval/results/grounding/`.
