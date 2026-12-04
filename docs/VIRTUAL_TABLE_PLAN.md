# Virtual Game Table: Architecture and Phase Plan

> **Source:** `Sliver Counter – Virtual Game Table (Discovery).pdf` (7 pages, not in the repo)
> **Date:** 2026-12-02
> **Status:** Proposal. Nothing is built. Decisions waiting on Gabo are in §7.
> **Repo read at:** `aab87a9` on `develop`, plus the "Killed by" commits on `origin/develop` (`32cfd8c`…`0c75eaa`), which this checkout didn't have yet

---

## 1. Summary

- **A table is a match.** Starting a table game creates an ordinary `matches` row (with participations and deck versions), and the table's id is the match id. Life, poison, commander damage, deaths and turns are written to `match_events` exactly as the tracker writes them today. History, stats v2, "Killed by", narration and the pod pages work without changes.
- **The game itself runs on a small realtime server**, separate from Vercel: one **Cloudflare Durable Object per table**. It holds the live state, including hidden cards, shuffles with a secure random number generator, and settles simultaneous actions in the order they arrive. Vercel functions can't keep a live connection open, and the current 4-second polling sync can't hide information. So this is the one big new piece.
- **One shared game core** (`game/`, plain TypeScript, no React) holds the event types, a reducer that turns events into state, and the rules for what each seat may see. The phone runs it for solo play and instant feedback; the server runs the same code as the authority. Phase 1's code is reused unchanged in every later phase.
- **The phone draws the board with plain React Native views**, using Reanimated and Gesture Handler (both already installed). No Skia, no 3D, small card images. Phases 1–5 can ship as over-the-air updates behind a Labs switch.
- **Positioning:** Manafold (playmanafold.com) already offers free remote Commander with a rules engine. What we add is that remote games land in the same pod history, stats, recaps and roasts as paper games, with exact data.

---

## 2. What the repo already gives us

| Need | Today | Gap |
|---|---|---|
| Decks with full lists | `deck_versions` + `deck_cards` → `cards` (Scryfall cache); `decklists.ts` marks `is_commander` | Lines with no card (`card_id` null) must block a table game. No faces, power/toughness or small image |
| Commander card | `commanders.scryfall_id`, `art_crop` | Need the commander as a playable card when the list leaves it out |
| Match, seats, results | `matches`, `participations` (with `deck_version_id`), `match_results`, `createMatch` / `closeMatch` in `services/matches.ts` | A way to mark a match as a table game |
| Life / poison / commander damage UI | `components/tracker/LifeCounter`, `PoisonCounter`, `CommanderDamagePanel`, `PlayerDashboard` | Fit them into a compact top bar |
| Live sync between phones | `useTracker` polls `getMatchSyncState` every 4 s (`SYNC_POLL_MS`) | No push channel and no hidden state: a new server is needed |
| Gestures and animation | `react-native-gesture-handler` 2.30, `react-native-reanimated` 4.2 | None for Phase 1 |
| Image caching | React Native `Image` only | `expo-image` needs a native build |
| Tablet | `supportsTablet: true` | `orientation: "portrait"` locks the whole app; landscape needs a native build |
| Feature flags | Labs switches in SecureStore (`services/labs/aiKeys.ts`) | Add `labs_virtual_table` |
| Auth | Clerk session tokens verified in API routes | Same tokens verified by the table server |

---

## 3. Architecture

### 3.1 Pieces

```
 Phone (Expo app)                          Cloudflare                              Vercel + Neon (today)
 ┌─────────────────────────┐   WebSocket   ┌──────────────────────────────┐        ┌──────────────────────────┐
 │ Board UI (RN views,     │ ◀───────────▶ │ Table Durable Object         │        │ /api/tables  (create)    │
 │ Reanimated, gestures)   │  my view +    │  one per match id            │  HTTP  │ /api/matches, stats …    │
 │ game/ core (optimistic) │  my events    │  game/ core (authoritative)  │ ─────▶ │ Neon: matches,           │
 └─────────────────────────┘               │  live state in DO storage    │ writes │ participations,          │
              │                            │  secure shuffles             │        │ match_events,            │
              └──── REST (create table, decks, stats) ───────────────────────────▶ │ table_events (new)       │
                                           └──────────────────────────────┘        └──────────────────────────┘
```

The server code lives in this repo, in `table-server/` (deployed with `wrangler`). It imports `game/` and `db/schema.ts`, so there is one schema and one game core.

### 3.2 Why Cloudflare Durable Objects

| Option | Live connection | Hidden info on server | Simultaneous actions | Idle cost | Ops |
|---|---|---|---|---|---|
| **Durable Object per table** *(recommended)* | WebSockets, sleeps between messages (hibernation) | Yes, state lives in the object | One object handles one message at a time, so actions apply in order with no locking | ~0 while no one plays | `wrangler deploy`, no server to keep alive |
| Colyseus / Socket.IO on Fly.io or Render | Yes | Yes | One process per room, also fine | An always-on machine, ~$5–10/month | A server to patch and restart |
| Supabase Realtime / Ably + Vercel functions | Push only | Every action becomes a Vercel call plus a Neon read and write | Needs locking we don't have (Neon HTTP has no transactions) | Low | Two services, slow drags |

Durable Objects fit the "server resolves conflicts in event order" line in the discovery doc with no extra code, and cost nothing while tables are idle. Check Cloudflare's current pricing when the account is created: SQLite-backed Durable Objects were on the free plan when this was written, and the paid plan is $5/month.

### 3.3 Shared game core (`game/`)

Pure TypeScript with no React or network code. Unit tests run under the existing `jest` unit project.

```ts
type SeatId = 0 | 1 | 2 | 3 | 4 | 5;
type ZoneId = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'command';

interface CardInstance {
  iid: string;            // this physical card in this game; see §3.4 for when it changes
  cardId: string | null;  // cards.id; null for a custom token
  owner: SeatId;
  controller: SeatId;
  tapped: boolean;
  faceDown: boolean;
  faceIndex: number;      // 0 = front, 1 = back (transform / MDFC)
  counters: Record<string, number>;   // '+1/+1', 'loyalty', 'charge', custom labels
  attachedTo: string | null;
  pos?: { x: number; y: number };     // battlefield only, snapped to rows
  isToken: boolean;
  token?: { name: string; pt?: string; colors: string[] };
}

interface TableEvent {
  seq: number;            // 1, 2, 3 … per table, assigned by the server
  at: string;             // server time
  actor: SeatId | 'server';
  turn: number;
  type: TableEventType;   // draw, move, tap, untap_all, shuffle, flip, transform,
                          // counter, attach, arrange, token_create, copy, look_top,
                          // reveal, search, mill, top_revealed, mulligan, bottom,
                          // arrow, attack, hold_on, dice, life, poison, cmd_damage,
                          // give_control, pass_turn, concede, undo, rewind …
  public: unknown;        // what every seat may see
  private?: unknown;      // card identities and shuffle orders, server and actor only
}
```

- `apply(state, event) → state`: the only way state changes, used on the phone and the server.
- `viewFor(state, seat | null) → TableView`: what one seat (or a spectator, `null`) may see.
- `redact(event, seat) → TableEvent`: the version of an event sent to one seat.
- `validate(state, action, seat)`: only "is this possible": the card is in that zone, it's your card, the hand isn't empty. Never "is this legal in Magic" (the doc rules out a rules engine).

### 3.4 Hidden information

| Zone | Owner sees | Others see |
|---|---|---|
| Library | Count only (top card if "play with top revealed" is on) | Same |
| Hand | Every card | Count, plus cards revealed to them |
| Battlefield, face up | Everything | Everything |
| Battlefield or exile, face down | The card | "Face-down card" |
| Graveyard, exile, command zone | Everything | Everything |
| Look at top N / search | The cards, in a private prompt | "Gabo is looking at the top 3" |

- **A card gets a new `iid` each time it enters a hidden zone**, so nobody can follow a card through a shuffle into a hand by its id.
- The phone never receives another seat's hand or library order, not even inside a message it ignores. A property test in Phase 2 plays thousands of random actions and checks that no seat's messages ever hold another seat's hidden card.
- **Shuffles happen on the server**, using `crypto.getRandomValues` with a Fisher–Yates shuffle. The resulting order is stored in the event's `private` part, so undo and rewind replay exactly.

### 3.5 Event log and storage

- **During the game**, the Durable Object's own storage is the source of truth: the event list plus a recent snapshot so it can restart fast.
- **Copy to Neon:**
  - Life, poison, commander damage, `player_died` and `turn_passed` (with `turn_duration_seconds`) go into the existing `match_events` table, batched about every 2 s like the tracker's debounce. Pod members looking at the match screen see it live, as today.
  - On `player_died` the table fills in the "Killed by" columns itself: `killer_participation_id`, `killer_commander_id`, `death_cause`. Ordinary writes go through `db/matchEventsCore.ts`, as the tracker's do.
  - Every table event goes into a new `table_events` table, batched about every 10 s and at the end. Each write is safe to repeat because of a unique `(match_id, seq)` index, since Neon HTTP has no transactions.
- **Nothing is deleted.** Undo and rewind mark events `undone`; any `match_events` they produced get `is_undone = true`, matching the soft-undo rule.

### 3.6 Auth and seats

- The phone opens `wss://<table host>/t/<matchId>` and sends its Clerk session token as the **first message**, not in the URL, so it can't end up in logs.
- The server checks the token with `@clerk/backend` (works on Cloudflare), then finds the seat: the participation whose player has `account_user_id` = this user.
- **Taking over a seat:** if the same account connects from a second device, the newest connection gets the seat and the old one sees "Moved to another device", matching today's match handoff.
- **Every seat needs an account and its own device**: there is nobody across the table to hold the phone for a guest.
- **Writing to Neon from the table server:** it uses its own `DATABASE_URL` secret. Before deploying, check that it matches Vercel's production database (`mtg-tracker-prod`), not `.env.local`.

### 3.7 Phone and tablet

- **Board:** plain `View`s. Each card is a memoized component; only the card being dragged animates, on the UI thread with Reanimated. Cards on the battlefield snap into rows. Phase 1 measures 60 cards on the oldest test phone before anything else is built on top.
- **Images:** Scryfall `small` (146×204, about 10 KB) on boards and `normal` for inspecting a card. Images load straight from Scryfall's image servers, which are not rate-limited like the API. Phase 1 uses React Native `Image`; `expo-image` (disk cache, prefetching a deck at game start) joins the next native build.
- **Orientation:** the app is locked to portrait. The doc's layout (my board at the bottom, opponents on top) works in portrait on both tablet and phone, so Phases 1–5 stay portrait. Landscape on tablets needs `expo-screen-orientation` plus an `app.json` change, both native; bundle them into the 1.1.0 build already planned for M2 recording.
- **Lesson from Manafold:** blurs, glows and constant animations made its lobby freeze on a 2017 laptop. Keep the board flat: no `blur`, no running animations, shadows only on the dragged card.

### 3.8 Card data changes

`cards` today stores the front face's `normal` image and joined oracle text. The table needs:

- `layout` (normal, transform, modal_dfc, split, adventure, flip, meld …)
- `faces` jsonb: one entry per face with name, mana cost, type line, oracle text, power, toughness, loyalty, small image and normal image
- `image_small`, `mana_cost`, `power`, `toughness`, `loyalty` for the front face

A one-off backfill script refetches every card used in a deck through Scryfall's `/cards/collection` (75 cards per request, using the existing `fetchCardsByNames` path). Tokens found through Scryfall's search are cached in `cards` too; custom tokens live only in the game.

**Starting deck = current `deck_version`:**
- Every line must have a `card_id`; otherwise "Start table game" shows "Fix 2 cards first" with a link to the deck.
- Lines marked `is_commander` go to the command zone, everything else to the library.
- If the list leaves the commander out, its card comes from `commanders.scryfall_id`.

### 3.9 Undo, rewind, reconnect, resume

- **Undo my last action:** allowed only when the newest event is mine. The server rebuilds state from the events before it. Undoing a draw puts the card back on top; it's logged as undone and everyone sees it.
- **Rewind N (host):** the same mechanism over the last N events, with a notice to every seat.
- **Reconnect:** the phone sends the last `seq` it has; the server replies with the missing redacted events, or with a fresh `viewFor` if too many are missing.
- **Resume another day:** comes free with Durable Object storage. An alarm abandons a table after 14 idle days, setting the existing `abandoned` match status.

---

## 4. Data model changes (Neon)

| Table | Change | Phase |
|---|---|---|
| `cards` | `+ layout`, `+ faces` jsonb, `+ image_small`, `+ mana_cost`, `+ power`, `+ toughness`, `+ loyalty` | 1 |
| `matches` | `+ mode` text, default `'paper'`; `'table'` for table games | 2 |
| `table_events` (new) | `match_id`, `seq`, `at`, `actor_seat`, `turn`, `type`, `public` jsonb, `private` jsonb, `undone_at`; unique `(match_id, seq)` | 2 |
| `table_seats` (new) | `match_id`, `seat`, `participation_id`, `connected_at`, `device_id` | 2 |

Paper matches never touch the new tables. `private` holds hidden card identities: only the server and stats code read it, and it's never sent to a phone of another seat.

---

## 5. Phase plan

Sizes are rough, for one developer working with Claude: **S** ≈ 1–3 days, **M** ≈ 1 week, **L** ≈ 2 weeks.

### Phase 1: Solo goldfish *(L · OTA · Labs)*

**Goal:** prove the board on a real phone and tablet before any networking.

- `game/` core: zones, every card, library and hand action from the discovery doc, tokens, copies, mulligans (free first, then London), dice, life counter.
- Board screen `app/table/goldfish.tsx`, opened from the deck page ("Play this deck solo"), behind `labs_virtual_table`.
- `GET /api/decks/:id/table-cards`: the current version's cards with faces and small images.
- ~~Migration for the `cards` columns in §3.8~~ Not needed for Phase 1 (decided while building): small images come from the `normal` URL, and back faces are fetched from Scryfall when a deck is opened. The migration moves to Phase 2, where the server needs power/toughness and faces stored.
- Unit tests for the reducer.

**Built (2026-12-02, branch `feature/virtual-table`, not committed):** `game/` (core, actions, layout, log text) with 24 unit tests; `GET /api/decks/:id/table-deck` and `GET /api/table/tokens`; `app/table/[deckId].tsx`, `components/table/*`, `hooks/useGoldfish.ts`; the Labs switch "Virtual table" and the deck-screen button. Checked in the web preview with a stand-in deck. Not yet checked: the two endpoints against a real database, and touch drag performance on a real phone.

**Done when:**
- A pod deck plays a whole solo game on iPad and on a phone, using every action in the doc's tables.
- With 60 cards on the battlefield, dragging stays smooth (about 50+ fps) on the oldest test phone.

### Phase 2: Table server and hidden information *(L · Cloudflare + OTA)*

**Goal:** two devices share one table, and neither can see the other's hand.

- `table-server/`: the `Table` Durable Object, Clerk check, seats, secure shuffle, `viewFor` / `redact`, reconnect, seat takeover, idle alarm, batched copy to Neon.
- `POST /api/tables` on Vercel creates the match (`mode = 'table'`) and participations, then sets up the Durable Object with the seats and decks.
- Migration: `matches.mode`, `table_events`, `table_seats`.
- Phone: the Phase 1 board for your own seat, plus opponents' counts.
- Property test for hidden information (§3.4).

**Built (2026-12-02, branch `claude/virtual-table-phase2-745fdd`, not deployed):**
- `game/view.ts` (`viewFor`, `redact`, view patches, seat swap), `game/validate.ts`, `game/engine.ts` (the authoritative table: secure shuffles/dice, peeks for look-at-top/search, undo of your own last step, the log). `game/core.ts` gained opt-in new ids for cards entering a hand or library (`hiddenIds`) and two log-only events, `look_top` and `search`.
- `table-server/`: the `Table` Durable Object (SQLite storage, hibernating sockets, Clerk token as the first message, newest connection takes the seat, request ids done once across reconnects and restarts, Neon copy every ~10 s and when the last phone leaves, 14-day idle abandon), `fake-seats` and `restart-check` scripts.
- `POST /api/tables` + `GET /api/tables` (`services/tables.ts`): match with `mode = 'table'`, participations, `table_seats`, then the Durable Object; a failed setup abandons the match.
- Migration `db/pending-migrations/0017_virtual_table.sql` (hand-written and idempotent like 0005–0016; not applied anywhere). Table events row 0 stores the starting table so stats can replay the log.
- Phone: `hooks/useSharedTable.ts` (prediction for public actions, server-only draw/shuffle/search/look, reconnect + resend), `app/table/games.tsx` (open tables, start one with your pod), `app/table/live/[matchId].tsx`, `components/table/OpponentStrip.tsx`. The Phase 1 board is now `TableBoard` with a `BoardGame` source; `GoldfishTable` wraps it unchanged for solo.
- Decided while building: reconnect always answers with a fresh `viewFor` (small enough, always right) rather than replaying missed events; `life`/`poison` may target any seat, everything else only your own cards; "Next turn" passes to the next seat. `match_events` writes stay in Phase 4.

**Done when:**
- Two phones play a game: draw, shuffle, search, look at top N.
- One phone goes into airplane mode and comes back to the right state.
- A second device takes over a seat.
- Recorded WebSocket traffic shows no opponent hand or library cards.

### Phase 3: Multiplayer board *(L · OTA)*

**Goal:** a full 4-player remote game is playable, with voice on Discord.

- Opponent panels; tap to zoom and pinch to zoom further; inspect a card.
- Targeting arrows, declare attackers, "Hold on" ping, shared dice and coins.
- Pass turn, with a confirm if you still have untapped cards or haven't drawn.
- Give control; reveal to one player or to all; browse public zones.
- Phone: one board at a time, switched with tabs or a swipe, with the hand always reachable.

**Done when:** the pod plays a real 4-player game start to finish, on a mix of phones and tablets.

### Phase 4: Counters, end of game, match save *(M · OTA)*

**Goal:** a table game counts exactly like a paper game.

- Top bar built from the existing counter components.
- "Apply combat damage" after attacks, logged with the attacking cards.
- Commander tax from the command-zone cast counter.
- Eliminations grey out a board; concede.
- The last player standing goes through the existing close flow (`closeMatch`, `match_results`, win condition).
- `match_events` written as in §3.5, with the killer filled in automatically for "Killed by".

**Done when:** a finished table game appears in History, stats v2 and the pod pages, with nobody entering anything by hand.

### Phase 5: Exact stats, recap and roast *(M · OTA)*

**Goal:** the payoff the doc calls "the big win".

- New calculations in `services/stats2/` from `table_events`:
  - cards cast per turn, lands played, cards drawn, commander casts and tax
  - damage by source card, removal and board wipes, tutors, mulligans
  - time to first threat, kill turn and the killing card
- The Labs AI recap and roast take the exact log instead of a transcript, skipping Deepgram and speaker mapping.

**Done when:** a table game gets a recap and a roast with no audio, and a deck page shows card-level stats from its table games.

### Phase 6: Built-in voice and rewind tools *(L · native build)*

- A voice room per table (LiveKit, with Agora as the fallback). It goes in the same native build as M2's audio recording, and can also feed the existing transcription pipeline.
- Host rewind UI on top of §3.9.
- `expo-image` and landscape on tablets, if they didn't ship earlier.

**Native build count:** none for Phases 1–5. One for Phase 6, shared with M2's 1.1.0.

---

## 6. Testing

- **Game core:** unit tests for every action, plus the hidden-information property test. Run only the new test files: `pnpm test` is already red at HEAD for unrelated reasons.
- **Table server:** `wrangler dev` locally, plus a script that connects 4 fake seats and plays random actions to look for state drift between seats.
- **Devices:** the oldest phone the pod owns plus one iPad, every phase.

---

## 7. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| D1 | Realtime host | Cloudflare Durable Objects (§3.2). Needs a Cloudflare account you own |
| D2 | Commander only at first? | Yes, 2–6 seats. A 1v1 game is just 2 seats; no 60-card formats |
| D3 | Can pod members watch a table? | Yes, read-only, after Phase 3; `viewFor(state, null)` makes it cheap |
| D4 | Save and resume another day? | Yes, with a 14-day idle limit |
| D5 | Every seat needs an account and its own device | Yes |
| D6 | Landscape on tablets | Portrait first; landscape in the 1.1.0 native build |
| D7 | Commit to all phases now? | No: build Phase 1, play it, then decide on Phase 2 (the first real ongoing cost) |

---

## 8. Risks

| Risk | Mitigation |
|---|---|
| Board too slow on older phones | Phase 1 measures it first; flat UI; small images; only the dragged card animates |
| A second backend to run (deploys, secrets, logs) | Server code in this repo; `wrangler deploy` next to `git push`; idle tables cost nothing |
| Hidden cards leaking | `redact` is the only path to a phone, plus the Phase 2 property test |
| Two players moving the same card | The Durable Object applies actions one at a time; a rejected action makes that phone resync |
| Wrong database for the table server | Check its `DATABASE_URL` against Vercel prod before the first deploy |
| Legal (Wizards' fan content policy) | Free, no paid features, private to pods, credit Scryfall, full uncropped card images. Re-check before any public release |
| Scryfall limits | API calls only through our `cards` cache; images come from their image servers |

---

## 9. Not in this plan

- A rules engine, stack resolution or automatic triggers (excluded by the discovery doc).
- Public matchmaking or tables with strangers.
- Bots.
- Animations beyond drag, tap rotation and flip.
- Changes to the paper tracker or its 4-second sync.
