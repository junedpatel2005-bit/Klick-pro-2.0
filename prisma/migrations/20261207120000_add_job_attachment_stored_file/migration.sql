-- AlterTable: link ClientJobAttachment rows safely to StoredFile records
ALTER TABLE "client_job_attachments" ADD COLUMN IF NOT EXISTS "stored_file_id" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "client_job_attachments_stored_file_id_idx" ON "client_job_attachments"("stored_file_id");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "client_job_attachments"
        ADD CONSTRAINT "client_job_attachments_stored_file_id_fkey"
        FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
