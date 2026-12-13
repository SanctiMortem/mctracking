-- 0021_push_devices — "X started a table with you" push (Labs table games)
--
-- One new table, nothing changed in existing ones:
--   push_devices  a signed-in phone's Expo push token, its language and the
--                 "Table invites" switch. One row per token (UNIQUE): when a
--                 different account signs in on the phone, the row moves to it.
--
-- Rows are deleted on sign-out and account deletion and pruned after 30 days
-- without a launch (daily cron). No device name, model or location is kept.
--
-- Idempotent: safe to re-run. Additive only. Each statement stands alone
-- (Neon HTTP has no transactions).
CREATE TABLE IF NOT EXISTS "push_devices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL,
  "token" text NOT NULL,
  "locale" text DEFAULT 'en' NOT NULL,
  "table_invites" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "last_seen_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "push_devices_token_unique" ON "push_devices" ("token");
CREATE INDEX IF NOT EXISTS "push_devices_user_id_idx" ON "push_devices" ("user_id");
CREATE INDEX IF NOT EXISTS "push_devices_last_seen_idx" ON "push_devices" ("last_seen_at");
