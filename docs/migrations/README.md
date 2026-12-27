# Migrations kept for review

The real migrations live in `drizzle/`, which is gitignored, so a migration written on a branch cannot be reviewed from the branch. This folder holds a tracked copy of each one written that way.

Production migrations in this project are applied **by hand**, as idempotent SQL, after checking that the target is the production database (`mtg-tracker-prod`). They are not applied with `pnpm db:migrate`.

## 0016_killed_by.sql

Adds three nullable columns to `match_events` for the "Killed by" panel (`docs/STATS_REDESIGN_SPEC.md`, section 1a). Nothing is backfilled, dropped or rewritten, and the file is safe to run twice.

**Order to release in**

1. Apply this SQL to the production database. The code that is live today does not know the columns and is not affected by them.
2. Deploy the server (merge to `develop`).
3. Publish the app update (OTA).

**If the order is wrong**

- *Server deployed before the SQL:* nothing breaks. Writing events, Undo, opening a match and the sync poll do not name the new columns (`db/matchEventsCore.ts`). Only "Killed by" itself is off: the endpoint answers `503 KILLED_BY_UNAVAILABLE`, the app hides the panel, and each match that is opened makes one extra query that fails and is caught.
- *App update before the server:* nothing breaks. The panel stays hidden, because the old server never says it can store a killer.

**When copying it to `drizzle/`** name it `0016_killed_by.sql`. It only needs an entry in `drizzle/meta/_journal.json` if `pnpm db:migrate` is ever used against a database; applying by hand does not need one.

## 0019_matches_tracks_turns.sql

Adds `matches.tracks_turns boolean NOT NULL DEFAULT true` for the per-match "Turn timers" On/Off option. Every existing match gets `true`, so nothing is backfilled, dropped or rewritten, and the file is safe to run twice. Numbered 0019 because 0017 (virtual table) and 0018 (undo fix) are claimed by other branches.

**Order to release in**

1. Apply this SQL to the production database. The code that is live today does not know the column; the default fills it on every insert.
2. Deploy the server (merge to `develop`).
3. Publish the app update (OTA).

**If the order is wrong**

- *Server deployed before the SQL:* **breaks.** Unlike 0016, the column is in the Drizzle `matches` table, so every `select()` / `returning()` on `matches` names it: creating, opening, listing and closing matches all answer 500 until the SQL is applied. Apply the SQL first.
- *App update before the server:* nothing breaks. The old server ignores `tracks_turns`, the match is created with turn timers on, and the app treats a match without the field as on.

**When copying it to `drizzle/`** name it `0019_matches_tracks_turns.sql`. It only needs an entry in `drizzle/meta/_journal.json` if `pnpm db:migrate` is ever used against a database; applying by hand does not need one.

## 0020_match_recordings.sql

M2 recorder (branch `claude/recorder-m2-cf8573`, rides build 1.1.0). Four new tables: `match_recordings`, `recording_segments`, `match_transcripts`, `recap_reports` (R-A4). Nothing existing is changed; safe to run twice. **Not applied anywhere yet.**

**Order to release in**

1. Apply this SQL to the production database (`mtg-tracker-prod`, never `.env.local`).
2. Deploy the server (merge to `develop`, only once the 1.1.0 binary is live).
3. Publish the 1.1.0 OTA.

**If the order is wrong**

- *Server deployed before the SQL:* only recording breaks. The new routes under `/api/matches/:id/recordings` and `/transcripts` answer 500, and the narration read (which also purges expired transcripts) catches the failure and carries on. No existing table names the new ones.
- *App before the server:* the recorder cannot create its recording row and says so before recording starts; nothing is recorded.

**When copying it to `drizzle/`** name it `0020_match_recordings.sql`.

## 0021_push_devices.sql

"X started a table with you" push for Labs table games. One new table, `push_devices` (Expo push token, the phone's language, the "Table invites" switch, per signed-in user). Nothing existing is changed; safe to run twice. **Not applied to production yet** (tested on the dev database only).

**Order to release in:** any. The code is live before the SQL on purpose.

**If the SQL is not applied yet:** nothing breaks and nothing 500s. `POST /api/push-devices` answers `200 { stored: false }`, `DELETE` answers `200`, table creation sends no invites, account deletion and the daily cron skip the table. Every query on `push_devices` catches Postgres `42P01` (undefined_table) and treats it as "feature off" (`services/pushDevices.ts`). No other table names `push_devices`, so no existing select is affected.

**When copying it to `drizzle/`** name it `0021_push_devices.sql`.

## 0022_narration_corrections.sql

"What happened" (structured plays) and the players' fixes for the Labs AI recap (branch `claude/roast-accuracy-b801ca`, `docs/ROAST_ACCURACY_DEC24.md`). Two new tables, `narration_plays` and `narration_corrections`. Nothing existing is changed; safe to run twice. **Not applied anywhere.**

**Order to release in:** any. The code is live before the SQL on purpose.

**If the SQL is not applied yet:** nothing breaks and nothing 500s. Every query on the two tables catches Postgres `42P01` (undefined_table) and treats it as "feature off" (`services/recording/playsStore.ts`): the recap reads with no "What happened" list, saving a draft skips the plays, and the correction actions answer `409 CORRECTIONS_UNAVAILABLE`. No existing select names the new tables.

**When copying it to `drizzle/`** name it `0022_narration_corrections.sql`.

## 0023_deck_card_art.sql

Adds `deck_cards.art_scryfall_id` and `deck_cards.art_image_url` (both nullable text): the printing a deck's owner chose to show for a card. Nothing is backfilled, dropped or rewritten, and the file is safe to run twice. Approved by the owner on 2026-12-27.

**Order to release in**

1. Apply this SQL to the production database. The code that is live today does not know the columns and is not affected by them.
2. Deploy the server (merge to `develop`).
3. Publish the app update (OTA).

**If the order is wrong**

- *Server deployed before the SQL:* **breaks.** The columns are in the Drizzle `deck_cards` table, so reading a deck's list, importing one and reports (`services/reports.ts` selects every column) answer 500 until the SQL is applied. Apply the SQL first.
- *App update before the server:* nothing breaks. The "Art" row asks the server for printings and shows "couldn't load" until the server knows the route.

