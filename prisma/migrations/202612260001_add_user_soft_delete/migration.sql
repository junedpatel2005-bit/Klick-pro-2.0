-- Soft delete flag for users (0 = active/visible, 1 = soft-deleted and hidden across admin & website)
-- Preserves all related records in PostgreSQL without deleting ServiceCategory or historical data.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "delete_user" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "users_delete_user_idx" ON "users"("delete_user");
