-- 0020_match_recordings — M2 match recorder (REC-002, TRN-002)
--
-- Three new tables, nothing changed in existing ones:
--   match_recordings    one phone recording one match (metadata, consent time)
--   recording_segments  start/end time of each local audio file (no audio)
--   match_transcripts   TEMPORARY text per segment, deleted when the recap is
--                       published, hard cap delete_after = match end + 10 days
--
-- There is no audio column anywhere: audio never reaches our server.
--
-- Idempotent: safe to re-run. Additive only. No transactions needed (Neon
-- HTTP has none): each statement stands alone and the order below is the
-- only order that works (foreign keys).
CREATE TABLE IF NOT EXISTS "match_recordings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "user_id" text NOT NULL,
  "consented_at" timestamp NOT NULL,
  "status" text DEFAULT 'recording' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "match_recordings_match_id_idx" ON "match_recordings" ("match_id");

CREATE TABLE IF NOT EXISTS "recording_segments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "recording_id" uuid NOT NULL REFERENCES "match_recordings"("id"),
  "segment_index" integer NOT NULL,
  "started_at" timestamp NOT NULL,
  "ended_at" timestamp
);
CREATE UNIQUE INDEX IF NOT EXISTS "recording_segments_unique" ON "recording_segments" ("recording_id", "segment_index");

CREATE TABLE IF NOT EXISTS "match_transcripts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "recording_id" uuid NOT NULL REFERENCES "match_recordings"("id"),
  "segment_index" integer NOT NULL,
  "utterances" jsonb NOT NULL,
  "delete_after" timestamp NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "match_transcripts_segment_unique" ON "match_transcripts" ("recording_id", "segment_index");
CREATE INDEX IF NOT EXISTS "match_transcripts_match_id_idx" ON "match_transcripts" ("match_id");
CREATE INDEX IF NOT EXISTS "match_transcripts_delete_after_idx" ON "match_transcripts" ("delete_after");

-- recap_reports (R-A4): which part of an AI recap a player reported. No text.
CREATE TABLE IF NOT EXISTS "recap_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "match_id" uuid NOT NULL REFERENCES "matches"("id"),
  "kind" text NOT NULL,
  "key" text NOT NULL,
  "user_id" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "recap_reports_match_id_idx" ON "recap_reports" ("match_id");
