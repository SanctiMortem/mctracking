# Server for 1.1.0 (branch `server-1-1-0`, cut from `develop` 6d26188)

What the 1.1.0 app needs on Vercel before App Review, without the 1.1.0 version bump or any client
screen (1.0.2 phones keep getting OTAs from `develop`). Taken file by file from
`integration/1-1-0-preview` 8a44289.

## In this branch
- New routes: `app/api/matches/[id]/recordings`, `…/transcripts`, `…/recap-input`, `app/api/cron/purge-transcripts`, `app/api/legal/terms`, `app/api/legal/review-sample`.
- Changed routes: `app/api/matches/[id]/narration` (POST `publish`, `report`; PUT the phone's draft), `app/api/tables` (optional `?group_id=`).
- Services: `recordings.ts`, `recordingResponse.ts`, `narration.ts`, `account.ts`, `tables.ts`, `legal/*`, `recording/{transcriptRules,publishQuotes,formerPlayer,supportDeletion}.ts`.
- `db/schema.ts`: only the four tables of migration 0020 (`match_recordings`, `recording_segments`, `match_transcripts`, `recap_reports`), already applied on `mtg-tracker-prod`. No new migration.
- `vercel.json`: daily cron `17 4 * * *` → `/api/cron/purge-transcripts`.
- `public/terms.html` (new) and `public/privacy.html` (1.1.0 policy), published 2026-12-11 (`node scripts/legal-pages.mjs --published=2026-12-11`), from the final drafts in `docs/legal/`.
- Support tooling: `scripts/support/recording-deletion.ts`, `docs/SUPPORT_DELETION.md`.
- Not in it: app version, native config, `eas.json`, any screen or phone-side service (`services/labs/*`, `services/recording/{recorder,pipeline,analysis,…}`, `services/push.ts`), the table server.

## What a 1.0.2 phone sees
Every route 1.0.2 calls answers the same way, with these differences:
- `GET /api/matches/:id/narration`: two **added** fields, `publish_from` and `can_publish` (ignored by 1.0.2). Behaviour: a **draft** recap is now published on read once its match ended more than 10 days ago (the 10-day cap, R-D5), and at every publish quotes are kept only for account players who approved (R-A6). This also applies to recaps that exist today (the spike narrations, D5): an old draft becomes published with non-approvers' quotes removed the first time someone opens it.
- `POST /api/matches/:id/narration`: two new actions; the old ones are unchanged.
- `GET /api/tables`: unchanged without `group_id`.
- `DELETE /api/auth/account`: same response; it now also removes the person's recording rows, reports, transcripts and their quotes in pod recaps (replaced by "Former player").
- `/privacy` now shows the 1.1.0 policy (it describes the optional AI features; 1.0.2 has none of them turned on, which the policy allows as "optional").

## Vercel environment variables (production)
| Variable | Needed for | State |
|---|---|---|
| `CRON_SECRET` | the daily transcript purge: Vercel Cron sends it as `Authorization: Bearer …`; without it the route answers 401 and only reads purge (transcripts are still deleted on read) | **new — set it** (any long random string) |
| `REVIEW_USER_IDS` | the "Sample AI recap" for App Review: comma-separated Clerk user ids; empty = nobody | **new — set it** to the review account's Clerk user id |
| `CLERK_SECRET_KEY` | Terms acceptance (`/api/legal/terms` reads/writes Clerk public metadata) and existing auth | already set |
| `DATABASE_URL` | everything | already set (`mtg-tracker-prod`) |
| `TABLE_SERVER_URL`, `TABLE_SETUP_SECRET` | table games (unchanged) | already set |

## Checks (2026-12-11, clean `pnpm install --frozen-lockfile`)
- tsc: 23 errors, the same 23 as `develop` 6d26188.
- Server unit tests (account, legal, publishQuotes, supportDeletion, transcriptRules, jsonOnly): 32 passed. Whole suite: the same 10 known DB-mocking suites fail as on `develop`, nothing new.
- `npx expo export -p web` (Vercel's build command): builds; the new API functions and `terms.html` / `privacy.html` are in `dist`.
