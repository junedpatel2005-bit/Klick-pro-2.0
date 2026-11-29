-- Phase 5 Security Hardening & Database Integrity
-- P1-01: Ensure partial unique index on client_saved_locations uses snake_case "is_primary"
-- P1-02: Add missing financial foreign keys & replace unsafe CASCADE deletes with RESTRICT

-- Ensure partial unique index exists cleanly with snake_case predicate
CREATE UNIQUE INDEX IF NOT EXISTS "ClientSavedLocation_one_primary_idx"
  ON "client_saved_locations"("client_profile_id")
  WHERE ("is_primary" = true);

-- Create supporting indexes for newly constrained FK columns
CREATE INDEX IF NOT EXISTS "wallet_transactions_payment_id_idx"
  ON "wallet_transactions"("payment_id");

CREATE INDEX IF NOT EXISTS "project_disputes_reporter_id_idx"
  ON "project_disputes"("reporter_id");

CREATE INDEX IF NOT EXISTS "project_disputes_milestone_id_idx"
  ON "project_disputes"("milestone_id");

CREATE INDEX IF NOT EXISTS "project_disputes_decided_by_idx"
  ON "project_disputes"("decided_by");

-- Remove dangerous CASCADE foreign keys on service_categories hierarchy (Rule 7) and wallet ledger history
ALTER TABLE "service_categories" DROP CONSTRAINT IF EXISTS "ServiceCategory_parentId_fkey";
ALTER TABLE "wallet_transactions" DROP CONSTRAINT IF EXISTS "WalletTransaction_walletId_fkey";

-- Stage 1: Add all financial and catalog integrity foreign keys as NOT VALID (idempotent, minimal lock)
DO $$ BEGIN
  ALTER TABLE "service_categories"
    ADD CONSTRAINT "service_categories_parent_id_fkey"
    FOREIGN KEY ("parent_id") REFERENCES "service_categories"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "wallets"
    ADD CONSTRAINT "wallets_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "wallet_transactions"
    ADD CONSTRAINT "wallet_transactions_wallet_id_fkey"
    FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "wallet_transactions"
    ADD CONSTRAINT "wallet_transactions_payment_id_fkey"
    FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_withdrawals"
    ADD CONSTRAINT "project_withdrawals_professional_id_fkey"
    FOREIGN KEY ("professional_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_withdrawals"
    ADD CONSTRAINT "project_withdrawals_payment_id_fkey"
    FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "invoices"
    ADD CONSTRAINT "invoices_payment_id_fkey"
    FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "invoices"
    ADD CONSTRAINT "invoices_client_id_fkey"
    FOREIGN KEY ("client_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "invoices"
    ADD CONSTRAINT "invoices_professional_id_fkey"
    FOREIGN KEY ("professional_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_disputes"
    ADD CONSTRAINT "project_disputes_tracking_id_fkey"
    FOREIGN KEY ("tracking_id") REFERENCES "project_trackings"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_disputes"
    ADD CONSTRAINT "project_disputes_reporter_id_fkey"
    FOREIGN KEY ("reporter_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_disputes"
    ADD CONSTRAINT "project_disputes_client_id_fkey"
    FOREIGN KEY ("client_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_disputes"
    ADD CONSTRAINT "project_disputes_professional_id_fkey"
    FOREIGN KEY ("professional_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_disputes"
    ADD CONSTRAINT "project_disputes_milestone_id_fkey"
    FOREIGN KEY ("milestone_id") REFERENCES "project_milestones"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "project_disputes"
    ADD CONSTRAINT "project_disputes_decided_by_fkey"
    FOREIGN KEY ("decided_by") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Stage 2: Validate existing rows without blocking concurrent reads/writes
ALTER TABLE "service_categories" VALIDATE CONSTRAINT "service_categories_parent_id_fkey";
ALTER TABLE "wallets" VALIDATE CONSTRAINT "wallets_user_id_fkey";
ALTER TABLE "wallet_transactions" VALIDATE CONSTRAINT "wallet_transactions_wallet_id_fkey";
ALTER TABLE "wallet_transactions" VALIDATE CONSTRAINT "wallet_transactions_payment_id_fkey";
ALTER TABLE "project_withdrawals" VALIDATE CONSTRAINT "project_withdrawals_professional_id_fkey";
ALTER TABLE "project_withdrawals" VALIDATE CONSTRAINT "project_withdrawals_payment_id_fkey";
ALTER TABLE "invoices" VALIDATE CONSTRAINT "invoices_payment_id_fkey";
ALTER TABLE "invoices" VALIDATE CONSTRAINT "invoices_client_id_fkey";
ALTER TABLE "invoices" VALIDATE CONSTRAINT "invoices_professional_id_fkey";
ALTER TABLE "project_disputes" VALIDATE CONSTRAINT "project_disputes_tracking_id_fkey";
ALTER TABLE "project_disputes" VALIDATE CONSTRAINT "project_disputes_reporter_id_fkey";
ALTER TABLE "project_disputes" VALIDATE CONSTRAINT "project_disputes_client_id_fkey";
ALTER TABLE "project_disputes" VALIDATE CONSTRAINT "project_disputes_professional_id_fkey";
ALTER TABLE "project_disputes" VALIDATE CONSTRAINT "project_disputes_milestone_id_fkey";
ALTER TABLE "project_disputes" VALIDATE CONSTRAINT "project_disputes_decided_by_fkey";
