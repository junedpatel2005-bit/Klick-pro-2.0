-- Safe, idempotent DDL adding verification metadata columns for AuthBridge / TruthScreen.
-- All column names are strictly lowercase snake_case (AGENTS.md Rule 3.1).
ALTER TABLE "persona_verifications" ADD COLUMN IF NOT EXISTS "document_type" TEXT;
ALTER TABLE "persona_verifications" ADD COLUMN IF NOT EXISTS "masked_document" TEXT;
ALTER TABLE "persona_verifications" ADD COLUMN IF NOT EXISTS "registered_name" TEXT;
ALTER TABLE "persona_verifications" ADD COLUMN IF NOT EXISTS "name_match_score" INTEGER;
ALTER TABLE "persona_verifications" ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT;
ALTER TABLE "persona_verifications" ADD COLUMN IF NOT EXISTS "consent_accepted_at" TIMESTAMP;
