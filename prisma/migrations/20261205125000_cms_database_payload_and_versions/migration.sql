-- Safe & idempotent migration for database-driven CMS pages and revision snapshots
ALTER TABLE "cms_pages"
  ADD COLUMN IF NOT EXISTS "payload" JSONB,
  ADD COLUMN IF NOT EXISTS "is_custom" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "updated_by" INTEGER;

ALTER TABLE "cms_pages"
  ALTER COLUMN "status" SET DEFAULT 'PUBLISHED',
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "cms_pages_is_custom_idx" ON "cms_pages"("is_custom");

ALTER TABLE "cms_page_versions"
  ADD COLUMN IF NOT EXISTS "payload" JSONB;

ALTER TABLE "cms_page_versions"
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

DO $$ BEGIN
  ALTER TABLE "cms_page_versions"
    ADD CONSTRAINT "cms_page_versions_page_id_fkey"
    FOREIGN KEY ("page_id") REFERENCES "cms_pages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
