# Rules Engine: A Rules Database First, Then the Engine

> **Date:** 2026-12-02 (rewritten the same day after Gabo's direction)
> **Status:** Direction agreed; foundation built on branch `claude/rules-engine-groundwork-7a3e9f`. Decisions waiting on Gabo are in §10.
> **Builds on:** `docs/VIRTUAL_TABLE_PLAN.md` (the manual table, whose §9 excluded a rules engine; this plan replaces that line) and the `game/` core on `develop`.

---

## 1. Summary

- **Goal: the most reliable rules data for Magic anywhere, and an engine that runs on it.** Manafold has a rules engine, but important interactions break. Reliability is the product. Animations are not.
- **The data is per card, not per pair.** Each card gets one structured *behaviour* record ("when a creature you control dies → each opponent loses 1 life, you gain 1"). Interactions are worked out from those records plus the Comprehensive Rules. Nobody writes down "Blood Artist + Ashnod's Altar". This scales: 32,652 Commander cards, versus about 500 million pairs.
- **Three sources fill the records, every one kept with its history:**
  1. **Reader:** an automatic draft from oracle text. Built here.
  2. **Council:** batch sessions of several agents that write and cross-check records against Wizards' rulings.
  3. **Players:** they confirm or correct during games.
- **Every match compiles its own small index at table start.** It covers the decks' ~400 cards: who listens for what, who can cause what, which statics touch which cards, the rulings, and what still needs confirming. Measured: **≈ 60 ms** for 4 decks from the local database (§5). A 1–2 minute loading screen isn't needed; that time could go to fetching updated records instead.
- **Local first.** A single SQLite file (`rules/data/generated/rules.db`) holds every source: 39,412 cards, 80,941 rulings, 4,608 tags, 3,183 rules and a behaviour record for every card. It builds in ~10 s with no new dependencies. The same tables move to Neon or the table server when the schema settles.
- **Where we are:**
  - The reader fully understands **52% of the 100 most-played Commander cards**, **46% of the top 500**, and **22% of all Commander cards**.
  - Everything it doesn't understand is marked "to confirm", never guessed. In a match, those abilities fall back to manual play.
  - The council's job is to close that gap, starting with the pod's actual decks.
- **Free and clean, as far as it can be:** no paid APIs; Scryfall and Wizards used within their published terms. Card text and the rules stay Wizards' property and can't be made "no rights reserved". Our behaviour records are our own work, and we choose their licence (§8).

---

## 2. Gabo's questions, answered

| Question | Answer |
|---|---|
| Can we build it locally first? | Yes, already done. `npx tsx rules/scripts/build-rules-db.ts` builds the whole database on this Mac. Nothing is deployed |
| Can a separate session with a council build the database? | Yes. That's the recommended next step (§6). The schema, reader, database and tests are here for it to build on |
| Should loading a match take 1–2 minutes so it can prepare the rules? | Not needed for the compile itself: 4 decks load and compile in ~60 ms. A short loading step still makes sense for downloading records that changed since last time |
| Does this have to be on a different server? | Not now. Later the per-match compile runs on the Phase 2 table server, next to the hidden cards, and the shared behaviour database lives in Neon |
| Is the data free to use? | Free to use for a free app, yes, under the Fan Content Policy and Scryfall's terms. It is not rights-free: Wizards keeps the rights to card text and rules. Details and the open legal questions are in §8 |

---

## 3. Architecture

```
 Sources (downloaded, never edited)            Rules database (rules.db → later Neon)
 ┌──────────────────────────────┐             ┌────────────────────────────────────────────┐
 │ Scryfall Oracle bulk (cards) │──┐          │ cards · card_names · rulings · tags ·      │
 │ Scryfall rulings bulk        │──┼─build──▶ │ card_tags · cr_rules · cr_glossary ·       │
 │ Scryfall oracle-tags bulk    │──┤          │ keywords · behaviours (versioned)          │
 │ Comprehensive Rules TXT      │──┘          └───────────────┬────────────────────────────┘
 └──────────────────────────────┘                             │ behaviours written by
                                     reader (auto) ─▶ council (agents + rulings) ─▶ players (in game)
                                                              │
                              table start: decks' cards only  ▼
                                             ┌──────────────────────────────────┐
                                             │ Match index (≈ 400 cards, ~60 ms)│
                                             │ listeners · producers ·          │
                                             │ interactions · statics by layer ·│
                                             │ keywords · rulings · to-confirm  │
                                             └───────────────┬──────────────────┘
                                                             ▼
             Engine core (pure TS): turn steps · stack & priority · triggers · state-based actions ·
             layers (613) · replacement effects · combat      ── proposes TableEvents ──▶ game/core apply()
```

- **The engine never mutates state.** It proposes `TableEvent`s; `game/core`'s `apply` stays the only way state changes. Undo, rewind, replay and hidden information keep working as designed.
- **Unknown means manual.** If any ability of a card is unparsed or unconfirmed, the engine doesn't act on that ability. The players do it by hand, as today. A wrong automatic action is worse than none.
- **Per table, players choose how much the engine does:**
  - **suggest:** a hint; the player taps to apply
  - **auto with undo:** for actions with no choices
  - **off**

  Default: suggest, until the records for the pod's decks are confirmed.

---

## 4. The behaviour database

### 4.1 Record (`rules/behaviour/types.ts`)

One `CardBehaviour` per Scryfall `oracle_id`. It has one `faces[]` entry per face, each holding a list of abilities:

| Ability | Example |
|---|---|
| `keyword` (+ param, CR rule) | Flying (702.9), Ward {2} |
| `triggered`: event + condition + effects | "Whenever a creature you control dies → each opponent loses 1 life; you gain 1 life" |
| `activated`: costs + effects (+ mana-ability flag, sorcery timing) | "Sacrifice a creature: add {C}{C}" |
| `static`, tagged with its rule 613 layer | "Creatures you control get +1/+1" (layer 7c) |
| `replacement` | "This land enters tapped" |
| `spell`: effects (+ modes, additional costs) | "Choose one — destroy target artifact; draw a card" |
| `unparsed`: the original text | anything the vocabulary can't express yet |

- **Effects** are a small vocabulary that grows as needed: draw, damage, gain/lose life, destroy, exile, sacrifice, bounce, counter, tap/untap, pump, grant keywords, counters, tokens, add mana, search library, scry/surveil/mill, discard, return from graveyard, and modes.
- **Objects** are described the way card text does: quantifier, types, any-of types, excluded types, controller, zone. For example, "target nonland permanent an opponent controls".
- **Versioning:** records are never edited in place. Each change adds `(oracle_id, version)` with its `source` (`reader` / `council` / `confirmed`) and `created_by`. The `behaviours_latest` view gives the current one.
- **Schema version:** when the vocabulary grows, older records can be re-read automatically.

### 4.2 The reader (`rules/behaviour/read.ts`)

- It understands the common phrasings: costs, the usual triggers, anthems, mana abilities, enters-tapped lands, land search, modal spells, removal, card draw, life changes, tokens, pumps and counters.
- It refuses rather than guesses. "Whenever Blood Artist or another creature dies" stays unparsed until the vocabulary has "this or another creature".

| Cards | Fully understood by the reader |
|---|---|
| 100 most-played (EDHREC) | 52% |
| 500 most-played | 46% |
| 2,000 most-played | 30% |
| All 32,652 Commander-legal | 22% (7,203 cards) |
| A sample 4-deck match (400 cards, 256 distinct) | 35.5%, with 244 abilities to confirm |

These are the starting numbers. The council's progress is measured against them.

**Progress, 2026-12-03** (run `npx tsx rules/scripts/council.ts coverage` for today's). "Understood" is now strict: a card counts only when nothing in its record is left in words, so these are not directly comparable with the table above, which counted worded conditions as understood.

| Cards | Fully understood |
|---|---|
| Cards in decks people added in the app (1,091) | 91.2% (the first reader: 26.5%) |
| 100 most-played | 99% |
| 500 most-played | 96.4% |
| 2,000 most-played | 89.1% |
| All Commander-legal | 30.7% |

- 1,344 council records in `rules/data/behaviours/`, tied to rulings by 1,928 checks; no dispute open (one decided by Gabo).
- 288 cards are blocked on vocabulary (`rules/data/behaviours/DISPUTED.md` names each gap); nearly all are one-off mechanics.
- The queue (app decks + the 2,000 most-played) is empty. Next in §6's order: cards that appear in played table games, then the rest.
- The queue is demand-first: cards in app decks, most decks first (`rules/scripts/app-decks.ts`, read-only), then the most-played cards. Process: `rules/COUNCIL.md`.

### 4.3 Who writes and checks records

1. **Reader** drafts everything, at version 1.
2. **Council** (batch sessions; §6) writes or corrects records in priority order. Two independent writers, a checker that compares them against Wizards' rulings and the rules, and disagreements go to Gabo.
3. **Players** confirm or correct during games. When the engine meets an unknown ability, it shows the card text and a proposed reading; the player picks, edits or skips.
4. **Trust rules** for player changes. One wrong confirmation would spread to every game, so:
   - a player change is used at that table at once
   - it becomes the shared version only after a second confirmation, or after review by Gabo or a pod owner
   - every change can be reverted to an earlier version

### 4.4 Rulings become tests

- Wizards' 80,941 rulings are short, precise statements of how a card behaves, e.g. "If Blood Artist and another creature die at the same time, its ability triggers for each of them". 19,578 of the 32,652 Commander cards have at least one, and about 5,000 rulings name another card.
- The council turns rulings into **scenario tests**: a small `TableState`, an action, the expected events. A card's record counts as **verified** only when its ruling tests pass.
- This is what makes the database *reliable*, not just large: every claim about a card is backed by a test that names its source.

---


**Through the engine (2026-12-03).** `rules/engine/rulings.ts` runs council checks through the engine itself. `npx tsx rules/scripts/rulings-coverage.ts` writes `rules/data/rulings-coverage.json`, and `__tests__/unit/rules/rulingsCoverage.test.ts` fails if any ruling disagrees or coverage shrinks.

| Check kind | Pass | Disagree | Can't run yet |
|---|---|---|---|
| field (record shape) | 1,550 | 0 | 0 |
| triggers (the real detector, both players' sides) | 137 | 0 | 23 |
| causes (the ability resolves in a two-player sandbox) | 145 | 0 | 73 |

Of 1,928 checks, 1,832 pass and none disagree. That's up from 1,819: library search and copies now resolve in the sandbox.

The trigger checks are the weaker test: the test object is built from the ability's own filter, so they mainly confirm the event kind and the controller side.

What still can't run:
- 82 "causes" checks need effects that are still done by hand: searches, copies, moving cards from hand, choices the sandbox can't make.
- 23 trigger checks need events the engine doesn't report yet: sacrifices, tapping for mana, land played, turned face up, keyword actions.
- 3 "causes" checks have conditions the test board doesn't meet.

The first pass found 30 disagreements. All were gaps in the test harness, which was missing costs, modes, subtypes, counter kinds and "no" answers. None were engine or record bugs.

## 5. Per-match compile (`rules/match/compile.ts`)

When a table starts, the decks' card names are looked up in the database, and their latest behaviours, rulings and tags are loaded. The index is then built:

| Part | What it holds | Use during the game |
|---|---|---|
| `listeners` | event → abilities that trigger on it | "A creature died": check only these, not 32,000 cards |
| `producers` | event → abilities that can cause it | Warnings ("this sacrifice will trigger Zulaport") |
| `interactions` | card pairs + why, **derived** from the records: trigger ↔ cause, with matching card types, and statics ↔ the cards they change | Pre-game "watch out for" list; tests; the council's priority list |
| `statics` | continuous effects grouped by rule 613 layer | Computing current P/T and abilities |
| `keywords` | keywords in the match, with rule numbers | Combat, rules lookups |
| `rulings` | Wizards' rulings per card | "Why did that happen?" with the source |
| `toConfirm` | abilities without a confirmed record | The confirmation queue for this match |

- **Measured** with 4 sample decks drawn from the 3,000 most-played cards: **lookup 40–50 ms, compile ~10 ms**, 520 interactions found, 633 rulings loaded. The type checks avoid false links: Treasure tokens don't trigger "whenever a creature enters", a mana rock dealing 1 damage to you kills nothing, and a land sacrificing itself doesn't trigger death triggers.
- Try it: `npx tsx rules/scripts/compile-match.ts deck1.txt deck2.txt deck3.txt deck4.txt` (Moxfield/Archidekt text exports), or `--sample`.

---

## 6. The council: building the database

A separate session (or several) that only writes, checks and tests records, on top of `rules/`:

- **Order:**
  1. the pod's own decks
  2. EDHREC's top 500
  3. top 2,000
  4. every card that appears in a played table game
  5. the rest

  Each step is measured with the coverage numbers in §4.2.
- **Per batch of ~25 cards:**
  1. Two agents each write a record from the oracle text, rulings, tags and the CR rules it cites, without seeing each other's.
  2. A third compares the two records, runs the ruling scenario tests, and marks the record agreed or disputed.
  3. Disputed cards go to a list for Gabo.
- **Vocabulary growth:** when many cards need the same missing concept ("this or another creature", "for each", "this turn" conditions), the council extends `types.ts` and the reader once, instead of hand-writing each card.
- **Never copy from Forge or Magarena** (GPL). Records come from oracle text, rulings and the Comprehensive Rules only. XMage (MIT) and phase-rs (MIT/Apache-2.0) may be studied.
- **Cost:** agents' tokens on Gabo's Claude plan; no paid API calls. A batch of 25 cards with three agents is a modest run. The whole Commander pool is a long campaign, which is why the order above starts with what the pod actually plays.

---

## 7. Engine core roadmap

The database tells the engine *what cards do*. The core implements *how Magic runs*. Everything is pure TypeScript proposing `TableEvent`s, sizes as in the table plan (**S** ≈ 1–3 days, **M** ≈ 1 week, **L** ≈ 2 weeks):

| Phase | What | Size | Notes |
|---|---|---|---|
| **E0** *(built)* | Data foundation (§4–5) + Commander state-based actions over `TableState` (`rules/sba/commander.ts`): 0 life, 10 poison, 21 commander damage, toughness 0, loyalty 0, legend rule, ±1/±1 counters, commander → command zone | done | 48 tests |
| **E1: Turn structure** *(built 2026-12-03)* | Steps and phases; untap, draw, cleanup; "until end of turn" effects expire; damage wears off | done | `rules/engine/turn.ts`. Additive `game/` changes: `step` field, `begin_turn` / `step` / `player_lost` events, commander flag, counters kept at 0 when the engine is on, failed draws recorded. Combat steps are named placeholders until E4 |
| **E2: Stack, priority, triggers** *(built)* | Spells and abilities as stack objects; priority passing in APNAP order; triggered abilities queued from the match index's `listeners` and put on the stack in APNAP order; resolution proposes the effects' events | done | `rules/stack/`, `rules/engine/run.ts`; 14 judge-checked scenarios. Players can still respond and fix by hand at every priority |
| **E3: Characteristics and layers** *(built 2026-12-03)* | Current types, P/T and abilities computed from statics in layer order 1→7d with timestamps; dependencies (613.8) later | done (2, 4–7c) | `rules/engine/characteristics.ts`: control (2), types (4), colours (5), abilities (6), CDA/set/modify P/T (7a–7c), from statics and one-shot effects, by timestamp. Control changes reach the table through a `control` event. Copy (layer 1) built since: `copyOf` on the table card, "except …" values in the rules overlay, Clone-style "enters as a copy", token copies. Later: text (3), switching (7d), dependencies (613.8); a permanent that loses all abilities simply stops applying its own statics |
| **E4: Combat** *(built 2026-12-03)* | Declare attackers/blockers, legality from keywords (flying, reach, menace…), first/double strike, trample, deathtouch, lifelink; commander damage recorded, so 704.6c and "Killed by" fill themselves | done | `rules/engine/combat.ts`; combat state lives in the rules overlay (no `game/` change besides letting the combat damage step repeat). Goad is enforced (701.15b); other requirements, attack costs, protection and banding still come back as warnings |
| **E5: Replacement effects** *(built 2026-12-03)* | "Instead" effects intercepting events: enters tapped, the commander's zone-change replacement, exile-instead, damage prevention | done | `rules/engine/replace.ts`: enters tapped (unless …, pay life), untapped, with counters; token/counter/life multipliers; graveyard→exile instead; extra draws; commander to command zone (903.9b); damage doubling/plus and prevention (statics and Fog-style shields). With two or more, the affected player orders them (616.1). Later: copies entering, "as enters choose", other "instead" effects (left as notes) |
| **Keyword actions** *(built 2026-12-03)* | The 701 actions Commander uses most, ranked by how many commander-legal cards print them: mill 589, scry 463, Treasure 406, surveil 290, Food 192, fight 164, investigate 148, proliferate 109, goad 96, amass 75, the monarch 72, manifest 71, explore 63, venture 61, connive 49, Blood 43, monstrosity 39, initiative 28, adapt 28, populate 26 | done | `rules/engine/keywordActions.ts`, `tokens.ts`, `designations.ts`. Predefined tokens (Treasure, Food, Clue, Blood, Map, Gold, Powerstone, Junk, Shard) have real abilities. The player makes the choices the rules give them: what to proliferate, what to discard when conniving, whether an explored card is binned, which dungeon and path, which card manifest dread keeps. Goad is checked at declare attackers. The monarch's and the initiative's own triggers, and dungeon rooms (24 of 30 rooms automatic), fire like any trigger; designations pass on when their holder loses (724.4, 725.4). Additive `game/` events: `goad`, `monstrous`, `designation`, `venture`, `dungeon_completed`; `move.faceDown`. Still manual: turning a manifested card face up, cloak, the Ring tempts you, discover, incubate |
| **At the table** *(built 2026-12-04, Labs "Rules engine", off by default)* | The engine drives the virtual table: solo on the phone, table games on the table server | done, not shipped | `rules/engine/live.ts` turns an action (cast, activate, pass, answer, advance, a move by hand, a stack fix) into table events plus a `rules` event holding the engine's state, applied as one undoable step. Solo: `hooks/useRulesEngine.ts` + `components/table/RulesPanel.tsx`. Table games: `game/engine.ts` takes a `RulesPlug` (`rules/engine/server.ts`), the server runs the engine and shows a question's library cards to the asked seat only. Records: `POST /api/table/records` (from `rules/data/records.json`, `scripts/build-records.ts`); other cards read on the device |
| **Ongoing** | Council coverage; rulings-as-tests; player confirmations | – | Coverage is the engine's real limit |

Gaps in `TableState` the engine needs, found while building E0:
- **Missing data:**
  - commander damage by source (needs a `cmd_damage` event)
  - a `player_lost` / `concede` event
  - which cards are commanders
  - power and toughness of real cards
  - damage marked on creatures
  - turn steps
- **Behaviour to change:**
  - the `counter` reducer deletes a counter at 0, so "0 loyalty" can't be told from "no counters yet"
  - drawing from an empty library is a silent no-op, so 704.5b can't be detected

---

## 8. Licences, terms and "free"

Not legal advice. This is what the published terms say, read on 2026-12-02.

| Source | Owner and terms | What we do |
|---|---|---|
| Card names, oracle text, images | Wizards of the Coast, all rights reserved. Used under the [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy): free to access, no paywall, required disclaimer, no logos | Keep the app free; show the disclaimer; reference cards by `oracle_id` and cache text locally rather than publishing it in bulk |
| Comprehensive Rules | Wizards, "All Rights Reserved"; no redistribution licence on the rules page | Download with the script, never commit; quote single rules with a link |
| Scryfall data (cards, rulings, tags) | [Scryfall terms](https://scryfall.com/docs/api): free use, no paywall, add value (don't just republish), credit, no image changes. One line says not to use the data "to create new games" | Bulk files only, polite headers; credit Scryfall in the app. **Open question:** read the "new games" line together with Gabo before any public release (§10) |
| Forge, Magarena | GPL-3.0 | Study only; never copy code or card scripts |
| XMage; phase-rs | MIT; MIT/Apache-2.0 | May study and borrow, with attribution |
| **Our behaviour records, reader, engine** | **Ours.** Game mechanics as ideas aren't owned by anyone; our structured descriptions and code are our own work | Gabo chooses: keep them private, or publish them under an open licence (e.g. CC BY 4.0 for the data) so the community can use and improve them |

- **"No rights reserved" is possible for our records, not for Wizards' text.** If the database is ever published, it should contain our records plus `oracle_id` references, not copies of the oracle text or rules. Users' apps fetch those from Scryfall and Wizards themselves.
- **Nothing in this plan calls a paid API.** Charging for the app or for card data would break both the Fan Content Policy and Scryfall's terms.

---

## 9. Research summary

How existing engines solve the same problem (sources linked; researched 2026-12-02):

- **Forge** (GPL-3.0):
  - ~34,000 card scripts in a `Key$ Value` text format, with abilities (`A:SP$ DealDamage …`), triggers (`T:Mode$ ChangesZone …`), statics (`S:Mode$ Continuous …`) and replacements (`R:Event$ Moved …`).
  - The engine has a stack, priority, a 613 layer enum, ~45 replacement types and ~100 trigger modes.
  - Same idea as our records: cards as data over a small set of generic effects. [repo](https://github.com/Card-Forge/forge), [scripting wiki](https://github.com/Card-Forge/forge/wiki/Card-scripting-API)
- **XMage** (MIT):
  - One Java class per card, 32,000+ unique cards.
  - Continuous effects carry a `Layer`/`SubLayer` and a dependency check; "watchers" record events for "this turn" conditions.
  - Our event log does the watchers' job for free. [repo](https://github.com/magefree/mage)
- **MTG Arena:**
  - The engine is C++ plus CLIPS rules.
  - A Python parser turns card text into rules and makes "80% or so" of new cards work automatically.
  - 3,000+ scripted regression tests.
  - Confirms the approach: a grammar plus tests, with humans for the rest. [Whiteboards article](https://magic.wizards.com/en/news/mtg-arena/on-whiteboards-naps-and-living-breakthrough), [Emrakul article](https://magic.wizards.com/en/news/mtg-arena/why-i-decided-not-to-do-emrakul-and-how-we-shipped-it-anyway)
- **Manafold:**
  - Free, browser-based, with a rules engine, bots and consent-based undo.
  - Coverage and tech stack aren't public. Gabo's experience: important interactions fail. [FAQ](https://playmanafold.com/faq)
- **phase-rs** (MIT/Apache-2.0):
  - Rust/WASM engine with an oracle parser; self-reports 82% coverage.
  - Worth studying for its parser and its test approach. [repo](https://github.com/phase-rs/phase)

Oracle-text measurements (`rules/data/oracle-coverage.json`):
- **Card text is a long tail.** 31,937 distinct line templates across 46,779 non-keyword lines.
- **The top 1,000 templates fully cover only 20% of cards.** So whole-line matching isn't enough; the reader composes phrases (objects, costs, effects) instead.
- **Staples are simpler than average.** Among the top 500 there are few layer or replacement effects: 25 cards grant abilities, 17 change P/T, 17 have "instead" replacements.

---

## 10. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| R-D1 | Start the council session(s)? | Yes: on this branch's `rules/`, beginning with the pod's decks. Export them as text (Moxfield/Archidekt) or let the session read them read-only from the database |
| R-D2 | Licence for our behaviour records | Decide before publishing anything; keep private until then. CC BY 4.0 if you want them open |
| R-D3 | Who can make a player confirmation shared? | A second confirmation, or Gabo or a pod owner |
| R-D4 | Engine default per table | Suggest; auto-with-undo only for choice-free actions on fully confirmed cards |
| R-D5 | Small `game/` changes for E1 (steps, `player_lost`, commander flag, counters at 0, failed draws) | Done on the rules-engine branch, additive only, so the table Phase 2 branch merges first without conflicts (2026-12-03) |
| R-D6 | Legal read before any public release (Fan Content Policy "game components" line; Scryfall "new games" line) | Yes, the same checkpoint the table plan has |

---

## Appendix: files

| Path | What |
|---|---|
| `rules/cr/parse.ts`, `rules/scripts/fetch-comprehensive-rules.ts` | Comprehensive Rules → structured rules and glossary (3,183 rules, 744 terms) |
| `rules/keywords/catalogue.ts`, `rules/data/keywords.json` | 378 keywords with rule numbers and Commander card counts |
| `rules/oracle/analyze.ts`, `rules/data/oracle-coverage.json` | Oracle text shape analysis |
| `rules/behaviour/types.ts`, `rules/behaviour/read.ts` | Behaviour schema and the reader |
| `rules/scripts/build-rules-db.ts` | Builds `rules/data/generated/rules.db` (gitignored, ~120 MB) |
| `rules/match/compile.ts`, `rules/scripts/compile-match.ts` | Per-match index and its timing script |
| `rules/sba/commander.ts` | Commander state-based actions as proposals |
| `__tests__/unit/rules/*.test.ts` | 48 tests: `npx jest --selectProjects unit --runTestsByPath __tests__/unit/rules/*.test.ts` |
