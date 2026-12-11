CREATE TABLE "bank_reconciliation_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"bank_entry_id" uuid NOT NULL,
	"target_type" varchar(16) NOT NULL,
	"invoice_id" uuid,
	"expense_id" uuid,
	"status" varchar(16) DEFAULT 'CONFIRMED' NOT NULL,
	"note" varchar(2000) NOT NULL,
	"matched_by" uuid NOT NULL,
	"matched_at" timestamp with time zone,
	"unlinked_by" uuid,
	"unlinked_at" timestamp with time zone,
	"unlink_reason" varchar(2000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_reconciliation_matches_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "bank_reconciliation_matches_period_check" CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "bank_reconciliation_matches_target_check" CHECK ((target_type = 'INVOICE' AND invoice_id IS NOT NULL AND expense_id IS NULL) OR (target_type = 'EXPENSE' AND invoice_id IS NULL AND expense_id IS NOT NULL)),
	CONSTRAINT "bank_reconciliation_matches_status_check" CHECK ((status = 'CONFIRMED' AND matched_at IS NOT NULL AND unlinked_at IS NULL AND unlinked_by IS NULL AND unlink_reason IS NULL) OR (status = 'UNLINKED' AND matched_at IS NOT NULL AND unlinked_at IS NOT NULL AND unlinked_by IS NOT NULL AND length(btrim(unlink_reason)) >= 4)),
	CONSTRAINT "bank_reconciliation_matches_note_check" CHECK (length(btrim(note)) >= 4)
);
--> statement-breakpoint
ALTER TABLE "bank_reconciliation_matches" ADD CONSTRAINT "bank_reconciliation_matches_matched_by_users_id_fk" FOREIGN KEY ("matched_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliation_matches" ADD CONSTRAINT "bank_reconciliation_matches_unlinked_by_users_id_fk" FOREIGN KEY ("unlinked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliation_matches" ADD CONSTRAINT "bank_reconciliation_matches_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliation_matches" ADD CONSTRAINT "bank_reconciliation_matches_business_bank_entry_fk" FOREIGN KEY ("business_id","bank_entry_id") REFERENCES "public"."bank_statement_entries"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliation_matches" ADD CONSTRAINT "bank_reconciliation_matches_business_invoice_fk" FOREIGN KEY ("business_id","invoice_id") REFERENCES "public"."invoices"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_reconciliation_matches" ADD CONSTRAINT "bank_reconciliation_matches_business_expense_fk" FOREIGN KEY ("business_id","expense_id") REFERENCES "public"."expenses"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_reconciliation_matches_active_bank_unique" ON "bank_reconciliation_matches" USING btree ("business_id","bank_entry_id") WHERE status = 'CONFIRMED';--> statement-breakpoint
CREATE UNIQUE INDEX "bank_reconciliation_matches_active_invoice_unique" ON "bank_reconciliation_matches" USING btree ("business_id","invoice_id") WHERE status = 'CONFIRMED' AND invoice_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_reconciliation_matches_active_expense_unique" ON "bank_reconciliation_matches" USING btree ("business_id","expense_id") WHERE status = 'CONFIRMED' AND expense_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "bank_reconciliation_matches_business_period_idx" ON "bank_reconciliation_matches" USING btree ("business_id","period","status");--> statement-breakpoint
CREATE INDEX "bank_reconciliation_matches_workspace_period_idx" ON "bank_reconciliation_matches" USING btree ("workspace_id","period","status");--> statement-breakpoint
CREATE OR REPLACE FUNCTION ujumu_guard_bank_reconciliation_match_period()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bid uuid;
  period_value text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    bid := OLD.business_id;
    period_value := OLD.period;
  ELSE
    bid := NEW.business_id;
    period_value := NEW.period;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.business_id IS DISTINCT FROM OLD.business_id
    OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
    OR NEW.period IS DISTINCT FROM OLD.period
    OR NEW.bank_entry_id IS DISTINCT FROM OLD.bank_entry_id
    OR NEW.target_type IS DISTINCT FROM OLD.target_type
    OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
    OR NEW.expense_id IS DISTINCT FROM OLD.expense_id
  ) THEN
    RAISE EXCEPTION 'Bank reconciliation match identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  PERFORM ujumu_assert_period_open(bid, to_date(period_value || '-01', 'YYYY-MM-DD'));

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER bank_reconciliation_matches_period_lock_guard
BEFORE INSERT OR UPDATE OR DELETE ON bank_reconciliation_matches
FOR EACH ROW EXECUTE FUNCTION ujumu_guard_bank_reconciliation_match_period();
--> statement-breakpoint
