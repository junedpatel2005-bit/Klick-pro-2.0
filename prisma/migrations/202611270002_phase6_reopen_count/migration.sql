-- Phase 6: Persisted atomic reopen counter on client_jobs (P1-05)
ALTER TABLE "client_jobs"
  ADD COLUMN IF NOT EXISTS "reopen_count" INTEGER NOT NULL DEFAULT 0;

-- Synchronize historical [REOPENED:] marker counts safely (clamped to max 3)
UPDATE "client_jobs"
SET "reopen_count" = LEAST(
  3,
  GREATEST(
    "reopen_count",
    COALESCE(array_length(regexp_split_to_array(COALESCE("description", ''), '\[REOPENED:'), 1) - 1, 0)
  )
)
WHERE COALESCE("description", '') LIKE '%[REOPENED:%';
