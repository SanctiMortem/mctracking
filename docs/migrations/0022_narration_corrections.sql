-- 0022_narration_corrections — "What happened" and the players' fixes (Labs AI recap)
--
-- Two new tables, nothing changed in existing ones:
--   narration_plays        the structured plays the analysis found for a match
--                          (who cast / countered / got the token), one row per
--                          match, never edited after it is written.
--   narration_corrections  each fix a player made (change the player or card of
--                          a line, delete a line, add a missing line, "that voice
--                          is Faisan", who caused a log entry). An overlay: the
--                          original is never changed; undo deletes the fix.
--
-- Idempotent: safe to re-run. Additive only. Each statement stands alone
-- (Neon HTTP has no transactions).
CREATE TABLE IF NOT EXISTS "narration_plays" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "plays" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "narration_plays_match_id_unique" ON "narration_plays" ("match_id");
CREATE TABLE IF NOT EXISTS "narration_corrections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "kind" text NOT NULL,
  "target" text NOT NULL,
  "patch" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "narration_corrections_match_id_idx" ON "narration_corrections" ("match_id");
