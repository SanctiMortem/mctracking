# Rules Engine: Options, Research and Phase Plan

> **Date:** 2026-12-02
> **Status:** Research and groundwork. Nothing here is a commitment to build an engine. Decisions waiting on Gabo are in §9.
> **Builds on:** `docs/VIRTUAL_TABLE_PLAN.md` (the manual table; its §9 excludes a rules engine) and the `game/` core on `develop`.
> **Code on this branch:** `rules/` (data scripts, parser, keyword catalogue, oracle analysis, Commander state-based checks) and `__tests__/unit/rules/` (30 tests).

---

## 1. Summary

- **Recommendation: build an assistant, not an engine.** Option (b), in small phases. The table stays manual, like paper. A pure function looks at the state and *proposes*: "Ana is at 0 life", "you control two Isamarus", "Ezuri is in exile, return it to the command zone?". Players accept or ignore. Nothing is blocked.
- **A full engine (c) is a multi-year project.** Forge and XMage each took over a decade of volunteer work to reach about 32,000 cards. Arena has a team and a generator that turns card text into code. Manafold already gives this away for free. We would be entering late, with one developer, and competing on Manafold's strength instead of ours (pod history and stats).
- **The data says card text can't be "templated".** Of 32,652 Commander-legal cards, only 5% are vanilla or keywords only. The 1,000 most common line shapes cover 45% of ability lines but only 20% of cards completely. Among the 500 most-played Commander cards it's 36% (§5.4). Automating cards means either a real grammar-based parser (Arena's approach) or code per card (XMage's). Neither is a side project.
- **What the assistant can do well needs little card knowledge.** Losing at 0 life, 10 poison or 21 commander damage. The legend rule. Commander zone returns and tax. Turn and step structure. Counters cancelling out. Most of these are already proven in `rules/sba/commander.ts` against the real `TableState`.
- **It fits the event-sourced core without changing manual play.** The engine only reads state and returns proposals with ready-made `TableEvent`s. Accepting one is an ordinary event, so undo, rewind, replay and hidden information work unchanged. In Phase 2 it runs on the table server, which sees every card.
- **Licences:** Forge (GPL-3.0) and Magarena (GPL-3.0) can be studied but never copied into this app. XMage (MIT) and phase-rs (MIT/Apache-2.0) are permissive. The Comprehensive Rules text has no redistribution licence, so we don't commit it: the script downloads it (§5.1).

---

## 2. Where we start

`game/` is a deterministic, event-sourced reducer. `apply(state, event)` is the only way state changes, and random results (shuffles, dice) are recorded inside events. It knows what is *possible*: the card is in that zone, the library isn't empty. It knows nothing about what is *legal*.

What `TableState` can't tell an engine today. Each gap was found while writing `rules/sba/commander.ts`:

| Missing | Why it matters | Smallest fix |
|---|---|---|
| Commander damage by source | 704.6c (21 combat damage) | A `cmd_damage` event and a ledger `{victim → {owner:defId → n}}`. The Phase 2 plan already lists `cmd_damage` |
| Who has lost or conceded | Proposals keep firing for a dead player | A `concede` / `player_lost` event and an `eliminated` flag |
| Which cards are commanders | Commander zone returns, tax, commander damage | Mark it on `CardInstance` at `createTable`. Today it is guessed from the command zone plus `commanderCasts` |
| Power and toughness of real cards | 704.5f, combat damage | `CardDef.power/toughness` is only set for tokens. Phase 2's `cards` columns fix it |
| Counters at zero | `game/core` deletes a counter that hits 0, so "0 loyalty" looks like "no counters yet" | Keep the key at 0 for loyalty, or compare with the previous state (what the slice does now) |
| Damage marked on creatures | 704.5g, 704.5h (deathtouch) | Cleared at end of turn, so it needs steps (below) |
| Turn steps | Untap/upkeep/draw/main/combat/end, "until end of turn", cleanup | A `step` field and `next_step` events. `next_turn` already untaps and draws |
| "Tried to draw from an empty library" | 704.5b | `draw` with an empty library is a silent no-op today. Record it |
| The stack | Spells and abilities waiting to resolve | Not needed for an assistant. Players resolve by hand, as in paper |

None of these changes is needed to *start*. They are listed so the Phase 2 and Phase 4 work on the table can add them in passing.

---

## 3. The three options

| | (a) No engine | (b) Assistant on the manual core *(recommended)* | (c) Full engine |
|---|---|---|---|
| **What players get** | Paper on a screen | Paper on a screen, plus a referee that notices things: losses, legend rule, commander returns, tax, turn steps, "is this legal?" warnings | Arena-style: the game casts, targets, resolves, attacks and blocks for you. Bots become possible |
| **Card knowledge needed** | None | Types, P/T, keywords. Card *text* only for optional per-card hints | Every card's text as executable logic |
| **Cost** | 0 | Phases R1–R3: ≈ 1 M + 2 S. Each phase is useful alone | Years. Forge and XMage: 10+ years each, many contributors, ~32k cards. Arena: a full-time team |
| **Risk** | Players do everything by hand, and stats rely on what they enter | Wrong hints if card data is missing. Mitigated: proposals never act alone, and unknown data means no proposal | Every wrong card is a game-breaking bug. Bugs surface as rules arguments, not crashes. Constant upkeep: ~1,000 new cards a year |
| **Value for this app** | The table's own value: stats, history, roasts | Fewer missed losses and commander returns, so cleaner match data. Feels "smart" without taking control from players | Competes with Manafold head-on, where they're already ahead and free |
| **Breaks manual play?** | – | No. Proposals are optional events | Yes, unless every card works. A "manual override" mode means building (b) anyway |

**Why not (a):** the cheapest wins in (b) are almost free (a pure function over state we already have), and they feed exact match data (who died, of what, when), which is the point of the table.

**Why not (c) now:** see §4.4 on how much code-per-card or a parser costs. The table's edge is pod stats, not rules enforcement. (c) stays possible later: everything in (b) (step structure, characteristic calculation, SBAs, the keyword catalogue) is what a full engine is built on.

---

## 4. How existing engines are built

Researched 2026-12-02. Sources are linked. Unverified claims are marked.

### 4.1 Forge — scripted cards (GPL-3.0)

- **Licence:** GPL-3.0 ([LICENSE](https://raw.githubusercontent.com/Card-Forge/forge/master/LICENSE)). Copyleft: shipping Forge code or a port of it would force this app to become GPL. **Learn from the design, copy nothing**, including the card script files.
- **Cards are data**, about 34,000 text files in `forge-gui/res/cardsfolder/`. Each ability is one line of `Key$ Value` pairs:
  - spells: `A:SP$ DealDamage | ValidTgts$ Any | NumDmg$ 3` (Lightning Bolt)
  - triggers: `T:Mode$ ChangesZone | Destination$ Battlefield | ValidCard$ Creature.Other | Execute$ TrigGainLife` (Soul Warden)
  - static abilities: `S:Mode$ Continuous | Affected$ Creature.YouCtrl | AddPower$ 1 | AddToughness$ 1` (Glorious Anthem)
  - replacements: `R:Event$ Moved | Destination$ Graveyard | ReplaceWith$ Exile` (Rest in Peace)
  - `SVar:` lines are named sub-abilities that get chained together.
  - [Scripting wiki](https://github.com/Card-Forge/forge/wiki/Card-scripting-API)
- **Engine** (Java, `forge-game`):
  - `MagicStack` holds the stack.
  - `PhaseHandler` passes priority (its comments cite rules 117.3 and 117.3c) and runs `checkStateEffects()` before each priority pass.
  - A `StaticAbilityLayer` enum mirrors rule 613's layers 1–7c, with a dependency list.
  - About 45 `Replace*` classes, ordered by a `ReplacementLayer` (614.17, 616.1).
  - About 100 `Trigger*` modes.
  - The AI is a separate module.
- **Lesson:** a small set of generic *effects* ("deal damage", "change zone", "pump") with parameters covers most cards. New cards then mostly mean new data, not new code. That is also the shape an assistant's optional per-card hints could take later.

### 4.2 XMage — code per card (MIT)

- **Licence:** MIT ([LICENSE.txt](https://raw.githubusercontent.com/magefree/mage/master/LICENSE.txt)). Permissive, but it's Java, so there's little to reuse directly.
- **One Java class per card**, e.g. `LightningBolt extends CardImpl` with `addEffect(new DamageTargetEffect(3))`. More than 32,000 unique cards, per the [README](https://github.com/magefree/mage/blob/master/readme.md).
- **Clear class model:**
  - `ContinuousEffect.apply(Layer, SubLayer, …)`, with `Layer` (1–7, plus player and rules effects) and `SubLayer` (1a, 1b, 7a–7d), plus `isDependentTo` for rule 613.8 dependencies.
  - `ReplacementEffect`.
  - `TriggeredAbility`, with delayed and state-triggered variants.
  - **Watchers**, which record events for "this turn" conditions ("if a creature died this turn").
- **Lesson:** watchers are exactly what an event-sourced log gives us for free. "Did X happen this turn" is a query over `TableEvent`s since the last `next_turn`.

### 4.3 MTG Arena — a parser that writes the rules (proprietary)

- The Game Rules Engine (GRE) is **C++ plus CLIPS**, a LISP-like rules language. The GRE knows only the core rules: priority, phases, state-based actions. Each card is a set of CLIPS rules that write onto shared "whiteboards". ([On Whiteboards, Naps, and Living Breakthrough](https://magic.wizards.com/en/news/mtg-arena/on-whiteboards-naps-and-living-breakthrough), 2023)
- **A Python "Game Rules Parser" turns English card text into CLIPS.** Per the same article, it makes "80% or so" of new cards work automatically; the rest need new parser logic. A card must "fully parse" before it can be tested. There are 3,000+ automated rules regression tests, written as scripted games ([Emrakul article](https://magic.wizards.com/en/news/mtg-arena/why-i-decided-not-to-do-emrakul-and-how-we-shipped-it-anyway), 2023).
- *Unverified (second-hand forum report):* the parser is deterministic grammar-based NLP, not machine learning, and it regenerates all card code every release.
- **Lesson:** Wizards' own team, with the authors of the card text, gets ~80% automatic. And that is with a full grammar, not templates. Our oracle data (§5.4) agrees: templates alone stall at around 20–36% of cards.

### 4.4 Manafold, phase-rs and others

- **Manafold** ([FAQ](https://playmanafold.com/faq), [supporters](https://playmanafold.com/supporters)):
  - Free, 3D, in the browser, 4-player Commander, open beta.
  - "A rules engine runs the game". It splits attacks and triggers among opponents in one tap and flags combos.
  - Undo needs the other players' consent.
  - Bots can fill any seat.
  - Funded by cosmetic supporter perks; "nothing you can buy changes how a game plays".
  - Card coverage, tech stack and who runs it are not public.
- **phase-rs/phase** ([GitHub](https://github.com/phase-rs/phase)):
  - Rust compiled to WASM, a React/TypeScript client and an oracle-text parser. **MIT/Apache-2.0**.
  - Self-reports 82% card coverage (86% Commander). Alpha, mostly one developer.
  - The closest thing to our stack. If (c) is ever on the table, evaluate embedding it (on the Phase 2 server, as WASM) before writing our own.
- **Others:**
  - Magarena: Java, GPL-3.0, inactive since 2023.
  - argentum-engine: Kotlin, licence unclear.
  - Wagic: C++, licence unclear.
  - MTGJSON: card data, MIT.

### 4.5 The four hard parts, and what an assistant needs of each

| Concept | Rule | Full engine needs | Assistant needs |
|---|---|---|---|
| **Stack and priority** | 117, 405, 608 | Every spell and ability as an object; priority passing in APNAP order; resolution | Nothing. Players resolve by hand. At most a visual "on the stack" zone later |
| **Layers** | 613 | Every continuous effect applied in layer order 1→7d with timestamps and dependencies, to compute each permanent's real characteristics | Printed characteristics plus counters (done). Optional manual P/T modifiers, which players set themselves |
| **Replacement and prevention** | 614–616 | Intercept events before they happen; affected player or controller chooses the order | Two built-in ones only: the commander's zone-change replacement (903.9b) and "tokens cease to exist", which `game/core` already does |
| **Triggers** | 603 | Detect trigger events, queue, APNAP order, targets, intervening-if | Reminders at most ("upkeep: you control Phyrexian Arena"), from the keyword catalogue and simple oracle patterns, as hints |

---

## 5. Data sources

### 5.1 Comprehensive Rules

- Published at [magic.wizards.com/en/rules](https://magic.wizards.com/en/rules) as TXT, PDF and DOCX. The current edition is "MagicCompRules 20261106", effective 2026-11-06. 985 KB, UTF-8 with BOM and CRLF.
- **Terms:**
  - The page and the file say "© Wizards… All Rights Reserved", and neither grants a redistribution licence.
  - The [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy) (last updated 2017-11-15) covers free fan content but says nothing about software. It also contains the line "Don't use Wizards' IP in other games… or game components".
  - **Decision taken here:** commit the parser and scripts, not the text. `rules/scripts/fetch-comprehensive-rules.ts` downloads the newest TXT and writes JSON to `rules/data/generated/` (gitignored). Tests use a short excerpt of a few rules.
  - Quoting a single rule with its number and a link, in a hint, is the same use every rules website makes.
- **Parsed result** of the 2026-11-06 edition: 9 chapters, 148 sections, **3,183 numbered rules** (every numbered line in the file), and 744 glossary terms. Each rule also gets its examples and its cross-references ("See rule 903" → `refs: ['903']`).
- The file has small typos ("606.5" without its dot, "119.1d." with an extra one). The parser tolerates both and fails loudly on anything else it can't place, so a format change shows up as an error, not as silently missing rules.

### 5.2 Scryfall

- **Terms** ([API docs](https://scryfall.com/docs/api), [rate limits](https://scryfall.com/docs/api/rate-limits)):
  - Requests need a `User-Agent` and an `Accept` header. The scripts use the app's own User-Agent from `services/scryfall.ts`.
  - The API allows 10 requests/s (2/s for search, named and collection). Bulk files on `data.scryfall.io` have no limit.
  - Data must stay free: no paywall.
  - Don't imply Scryfall endorses us.
  - Don't crop or alter images.
  - Their guidelines also say not to use the data **"to create new games"**. A virtual table plays Magic itself, not a new game, but this is worth one read by Gabo before any public release, together with the Fan Content Policy line above.
  - The API docs page currently contains an "Instructions for AI Agents" block asking agents to email Scryfall. It was ignored.
- **What we use:**
  - Catalogs `/catalog/keyword-abilities` (224), `/catalog/keyword-actions` (80) and `/catalog/ability-words` (74).
  - The **Oracle Cards bulk file**: one object per card, now **gzipped JSONL** (`jsonl_download_uri`, ~25 MB). The older `download_uri` JSON array field is gone from `/bulk-data`; the script handles both.
  - Each card has `oracle_text`, `keywords`, `type_line`, `power`/`toughness`, `card_faces`, `legalities.commander` and `edhrec_rank`.
  - The download happens once per run, never per card.

### 5.3 Keyword catalogue (`rules/data/keywords.json`, committed, 37 KB)

- 378 entries: keyword abilities, keyword actions and ability words. Each has its **Comprehensive Rules number** and **how many Commander-legal cards use it**.
- Families and aliases are mapped by hand: Forestwalk → 702.14 Landwalk, Friends forever → 702.124 Partner, Daybound → 702.145.
- **14 have no rule number:**
  - Digital-only Alchemy keywords: Seek, Conjure, Specialize, Intensity, Heist, Incorporate, Draft from a spellbook.
  - Token names Scryfall lists as keywords: Treasure, Food, Role token.
  - Augment, Double team, Prepared, Face a dilemma.
- Top keyword abilities by Commander card count: Flying 3,184 · Enchant 1,244 · Trample 1,011 · Vigilance 748 · Haste 648 · Flash 619 · Equip 609 · Reach 429 · Cycling 399 · Menace 397.
- **Use:** it is the checklist for any automation. The ~20 evergreen combat keywords cover most keyword lines and are each a few lines of rules. Long-tail keywords (Banding, Phasing…) can stay manual forever.

### 5.4 How far oracle-text parsing can go (`rules/data/oracle-coverage.json`)

`rules/oracle/analyze.ts` sorts every ability line into a rough shape and reduces it to a **template**: the card's name becomes `~`, numbers become `N`, and mana symbols become `{M}`. Distinct templates approximate "distinct things a parser must understand". This is heuristic and measures the problem; it isn't a parser.

| | All Commander-legal | 500 most played (EDHREC) |
|---|---|---|
| Cards | 32,652 | 500 |
| Vanilla or keywords only | 1,712 (5%) | 10 (2%) |
| Ability lines | 61,568 | 879 |
| keyword / triggered / activated / replacement / static / spell | 24% / 25% / 17% / 3% / 15% / 16% | 8% / 13% / 34% / 13% / 10% / 22% |
| Distinct non-keyword templates | 31,937 | 482 |
| Lines covered by the top 1,000 templates (incl. keywords) | 45% | 56% |
| Cards *fully* covered by the top 1,000 / 5,000 templates | 20% / 34% | 36% / 55% |

**Reading it:**

- Card text is a long tail. Nearly every non-keyword line is unique once the name and numbers are removed (31,937 distinct templates out of 46,779 such lines).
- Matching whole lines gets you about a third of the staples. Past that you need what Arena built: a grammar that composes "target creature" + "gets +N/+N" + "until end of turn".
- The most common templates are mana abilities (`{M}: Add {M}.`, 837 lines), "This land enters tapped." (455), modal "Choose one —" (343), "Draw a card." (264), and Equipment/Aura pumps. These are also the most useful ones for an assistant, for mana and land hints.
- Markers for the hard rules among all Commander cards:
  - P/T changes (layer 7): 5,290 cards
  - ability-granting (layer 6): 3,051
  - "instead" replacements: 1,009
  - type changes (layers 4–5): 599
  - copy effects (layer 1): 451
  - control changes (layer 2): 288

  Among the top 500 there are few: 17, 25, 17, 3, 6 and 0 respectively. **Staples are simpler than the average card**: mostly ramp, removal and draw.

---

## 6. How an engine plugs into the event-sourced core

```
            state (TableState, full on the server)        previous state
                         │                                     │
                         ▼                                     ▼
              ┌──────────────────────────────────────────────────────┐
              │ rules/  (pure: no React, no network, no mutation)    │
              │  propose(state, ctx)  → Proposal[]   (SBAs, reminders)│
              │  check(state, event)  → Warning[]    (legality)       │
              │  characteristics(state, iid) → P/T, types, keywords   │
              └──────────────────────────────────────────────────────┘
                         │ proposals carry ready-made TableEvents
                         ▼
        UI / table server decides by table setting:  hint · ask · auto-apply
                         │
                         ▼
               apply(state, event)  ← unchanged game/core
```

- **Read-only, always.** The rules layer never writes state. Every change still goes through `apply`, so undo, rewind, replay and reconnect keep working. An accepted proposal is an ordinary event with `actor: 'server'` (or the player who tapped "OK"), and the log records it like any other.
- **Proposals, not blocks.** `check(state, event)` returns warnings ("Isamaru: you already control a legendary permanent with this name"), never errors. A table can set how strict to be:
  - **hint** (default): a quiet badge
  - **ask**: a prompt before the event is sent
  - **auto**: only for unambiguous, choice-free actions such as 704.5a or 704.5q, and always with undo available
- **Where it runs:**
  - Solo (Phase 1): on the phone.
  - Multiplayer (Phase 2): on the table's Durable Object, the only place that sees every hidden card. That matters for checks like "library empty when you drew". It also keeps hints honest: a phone can't propose things based on cards it shouldn't see.
  - Same code in both places, because `rules/` is plain TypeScript like `game/`.
- **Derived, not stored.** Characteristics (current P/T, keywords, "is this a creature right now") are computed from state plus card data every time, the way layers work. Only facts go into events: damage dealt, counters, steps.
- **The log replaces watchers.** "Did a creature die this turn?" becomes a scan of events since the last `next_turn`, instead of XMage-style watcher objects.
- **Commander damage and "Killed by" come together.** When a `cmd_damage` event exists (Phase 4 of the table plan), the 704.6c proposal carries the killer's seat and commander. That is exactly what `match_events` needs for the "Killed by" columns.

---

## 7. Recommended path

Sizes as in the table plan: **S** ≈ 1–3 days, **M** ≈ 1 week, **L** ≈ 2 weeks.

| Phase | What | Size | Needs |
|---|---|---|---|
| **R0** *(this branch)* | Data foundation: CR parser + script, keyword catalogue, oracle coverage report, Commander SBA proposals (life, poison, 21 commander damage, toughness 0, loyalty 0, legend rule, ±1 counters, commander → command zone). 30 tests | done | – |
| **R1: Referee hints** | Show R0's proposals on the board as hints with an "Apply" button; table setting hint/ask/auto. Add a `player_lost` / `concede` event and mark commanders on `CardInstance` | S | Table Phase 1 board; small `game/` changes, coordinated with that branch |
| **R2: Turn structure** | `step` in state; `next_step` events (untap → upkeep → draw → main → combat steps → main → end → cleanup); automatic untap and draw (already in `next_turn`); "until end of turn" P/T modifiers cleared at cleanup; damage marked → 704.5g | M | R1. Pairs with table Phase 3 (declare attackers) |
| **R3: Combat and commander damage** | Declare attackers/blockers as events; "apply combat damage" computes damage from known P/T plus evergreen combat keywords (flying/reach for block legality, first and double strike, trample, deathtouch, lifelink, vigilance, menace, indestructible); writes `cmd_damage`, so 704.6c and "Killed by" fill themselves | M | R2 and table Phase 4. Power/toughness in `cards` (table Phase 2 migration) |
| **R4: Card reminders** | Per-card hints from oracle patterns, starting with the top templates: mana abilities, "enters tapped", upkeep and ETB triggers as reminders, not actions | M, ongoing | R2. Uses `rules/oracle/` |
| **(c) only if** | A full engine only after R1–R3 are played and pods ask for automation. First evaluate embedding phase-rs (MIT/Apache) on the table server, rather than writing our own | – | A separate plan |

Each phase ships on its own, behind the existing Labs switch, as an OTA.

---

## 8. What's in `rules/` now

| Path | What | Committed data? |
|---|---|---|
| `rules/cr/parse.ts` | Pure parser: TXT → chapters, sections, rules (id, parent, text, examples, refs), glossary. `indexRules` for lookups | – |
| `rules/scripts/fetch-comprehensive-rules.ts` | Finds the newest TXT on the rules page, downloads and parses it | No: `rules/data/generated/` is gitignored (copyright, ~1.2 MB JSON) |
| `rules/keywords/catalogue.ts` | Joins Scryfall keyword catalogs with CR rule numbers and Commander card counts | – |
| `rules/oracle/analyze.ts` | Line shapes, templates, coverage and hard-rule markers | – |
| `rules/scripts/build-card-data.ts` | Fetches 3 catalogs + the Oracle bulk file (once), writes the two JSON files | `rules/data/keywords.json` (37 KB), `rules/data/oracle-coverage.json` (20 KB): names and aggregate counts only |
| `rules/sba/commander.ts` | `checkCommanderStateBasedActions(state, opts)` → proposals with rule numbers and ready `TableEvent`s; `deriveCommanderDefIds`, `knownToughness`, `commanderKey` | – |
| `__tests__/unit/rules/*.test.ts` | Parser (excerpt fixture), keywords, oracle analysis, SBAs over real `game/` states (proposed events are applied with `game/core` to prove they're valid) | – |

Run with: `npx jest --selectProjects unit --runTestsByPath __tests__/unit/rules/*.test.ts`. The full `pnpm test` is red at HEAD for unrelated reasons.

---

## 9. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| R-D1 | Which option? | (b), the assistant, phases R1–R3. Revisit (c) only after pods have played with R3 |
| R-D2 | How strict by default? | "Hint" for everything; "auto" offered per table only for choice-free actions (0 life, 10 poison, 21 commander damage, ±1 counters) |
| R-D3 | Small `game/` changes for R1 (`player_lost`/`concede` event, commander flag on cards, keep loyalty at 0)? | Yes, folded into the table branch that is next to touch `game/`, so two sessions don't edit the core at once |
| R-D4 | Ship the Comprehensive Rules text in the app (for "tap a rule number to read it")? | Not yet. Link to Wizards' page and quote single rules. Revisit with the legal check below |
| R-D5 | Legal read before any public release: Fan Content Policy ("game components" line) and Scryfall's "don't create new games" guideline, for the table and any engine | Yes. Same checkpoint the table plan already has for its public release |
| R-D6 | If a full engine is ever wanted: embed an MIT/Apache engine (phase-rs) or write our own? | Embed first. Never take code from Forge or Magarena (GPL) |
