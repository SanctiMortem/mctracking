-- 0017_virtual_table — Virtual table, Phase 2 (docs/VIRTUAL_TABLE_PLAN.md §3.5, §3.8, §4)
--
-- NOT APPLIED ANYWHERE YET. Copy into drizzle/ (gitignored) and add the
-- journal entry below before running it; check DATABASE_URL is Vercel prod
-- (mtg-tracker-prod / wandering-sky), not .env.local.
--
-- Must be applied BEFORE deploying code that has these columns in
-- db/schema.ts: Drizzle selects every column by name, so `matches.mode` and
-- the new `cards` columns missing in the database would 500 every match and
-- deck read.
--
--   matches.mode          'paper' (default, every existing row) or 'table'
--   cards.*               faces, small image, mana cost, P/T, loyalty (§3.8);
--                         NULL until a backfill refetches the cards
--   table_events          every table event, copied from the table server;
--                         unique (match_id, seq) makes each copy safe to repeat
--   table_seats           seat → participation, last connection
--
-- Idempotent: safe to re-run. Additive only: nothing is dropped or rewritten.
ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "mode" text DEFAULT 'paper' NOT NULL;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "layout" text;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "faces" jsonb;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "image_small" text;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "mana_cost" text;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "power" text;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "toughness" text;
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN IF NOT EXISTS "loyalty" text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "table_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "seq" integer NOT NULL,
  "group_seq" integer NOT NULL,
  "at" timestamp with time zone NOT NULL,
  "actor_seat" integer,
  "turn" integer NOT NULL,
  "type" text NOT NULL,
  "public" jsonb NOT NULL,
  "private" jsonb,
  "undone_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "table_events_match_seq_unique" ON "table_events" ("match_id", "seq");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "table_seats" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "seat" integer NOT NULL,
  "participation_id" uuid NOT NULL REFERENCES "participations"("id"),
  "connected_at" timestamp with time zone,
  "device_id" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "table_seats_match_seat_unique" ON "table_seats" ("match_id", "seat");

-- Journal entry for drizzle/meta/_journal.json (after 0016_killed_by):
--   { "idx": 17, "version": "7", "when": <Date.now()>, "tag": "0017_virtual_table", "breakpoints": true }
