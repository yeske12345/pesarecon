CREATE TABLE "close_period_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"source_key" varchar(180) NOT NULL,
	"template_id" uuid,
	"template_task_id" uuid,
	"title" varchar(180) NOT NULL,
	"instructions" text,
	"category" varchar(30) DEFAULT 'GENERAL' NOT NULL,
	"priority" varchar(16) DEFAULT 'NORMAL' NOT NULL,
	"is_required" boolean DEFAULT true NOT NULL,
	"status" varchar(20) DEFAULT 'TODO' NOT NULL,
	"due_date" date,
	"assigned_to" uuid,
	"notes" text,
	"completed_by" uuid,
	"completed_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "close_period_tasks_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "close_period_tasks_period_check" CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "close_period_tasks_category_check" CHECK (category IN ('MPESA','BANK','ETIMS','RECEIVABLES','EXPENSES','DOCUMENTS','TAX','REVIEW','GENERAL')),
	CONSTRAINT "close_period_tasks_priority_check" CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
	CONSTRAINT "close_period_tasks_status_check" CHECK (status IN ('TODO','IN_PROGRESS','BLOCKED','COMPLETED')),
	CONSTRAINT "close_period_tasks_title_check" CHECK (length(btrim(title)) BETWEEN 2 AND 180)
);
--> statement-breakpoint
CREATE TABLE "close_template_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"title" varchar(180) NOT NULL,
	"instructions" text,
	"category" varchar(30) DEFAULT 'GENERAL' NOT NULL,
	"priority" varchar(16) DEFAULT 'NORMAL' NOT NULL,
	"is_required" boolean DEFAULT true NOT NULL,
	"due_day" smallint,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "close_template_tasks_workspace_template_id_id_unique" UNIQUE("workspace_id","template_id","id"),
	CONSTRAINT "close_template_tasks_category_check" CHECK (category IN ('MPESA','BANK','ETIMS','RECEIVABLES','EXPENSES','DOCUMENTS','TAX','REVIEW','GENERAL')),
	CONSTRAINT "close_template_tasks_priority_check" CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
	CONSTRAINT "close_template_tasks_due_day_check" CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
	CONSTRAINT "close_template_tasks_title_check" CHECK (length(btrim(title)) BETWEEN 2 AND 180)
);
--> statement-breakpoint
CREATE TABLE "close_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" varchar(1000),
	"template_type" varchar(30) DEFAULT 'CUSTOM' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "close_templates_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "close_templates_type_check" CHECK (template_type = 'CUSTOM'),
	CONSTRAINT "close_templates_name_check" CHECK (length(btrim(name)) BETWEEN 2 AND 120)
);
--> statement-breakpoint
ALTER TABLE "month_end_closes" DROP CONSTRAINT "month_end_closes_status_check";--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD COLUMN "submitted_by" uuid;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD COLUMN "lock_reason" varchar(1000);--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD COLUMN "reopen_reason" varchar(1000);--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_workspace_template_fk" FOREIGN KEY ("workspace_id","template_id") REFERENCES "public"."close_templates"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_period_tasks" ADD CONSTRAINT "close_period_tasks_workspace_template_task_fk" FOREIGN KEY ("workspace_id","template_id","template_task_id") REFERENCES "public"."close_template_tasks"("workspace_id","template_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_template_tasks" ADD CONSTRAINT "close_template_tasks_workspace_template_fk" FOREIGN KEY ("workspace_id","template_id") REFERENCES "public"."close_templates"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_templates" ADD CONSTRAINT "close_templates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_templates" ADD CONSTRAINT "close_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "close_templates" ADD CONSTRAINT "close_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "close_period_tasks_business_period_source_unique" ON "close_period_tasks" USING btree ("business_id","period","source_key");--> statement-breakpoint
CREATE INDEX "close_period_tasks_business_period_idx" ON "close_period_tasks" USING btree ("business_id","period");--> statement-breakpoint
CREATE INDEX "close_period_tasks_workspace_period_idx" ON "close_period_tasks" USING btree ("workspace_id","period");--> statement-breakpoint
CREATE INDEX "close_period_tasks_assignee_due_idx" ON "close_period_tasks" USING btree ("assigned_to","due_date");--> statement-breakpoint
CREATE INDEX "close_period_tasks_business_status_idx" ON "close_period_tasks" USING btree ("business_id","status","due_date");--> statement-breakpoint
CREATE INDEX "close_template_tasks_template_order_idx" ON "close_template_tasks" USING btree ("template_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "close_templates_workspace_name_unique" ON "close_templates" USING btree ("workspace_id",lower(btrim(name)));--> statement-breakpoint
CREATE INDEX "close_templates_workspace_active_idx" ON "close_templates" USING btree ("workspace_id","is_active");--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_status_check" CHECK (status IN ('NOT_STARTED','IN_REVIEW','READY_FOR_FILING','CHANGES_REQUESTED','APPROVED','CLOSED'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION ujumu_assert_period_open(p_business_id uuid, p_date date)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  locked_period text;
  locked_status text;
BEGIN
  IF p_business_id IS NULL OR p_date IS NULL THEN RETURN; END IF;
  locked_period := to_char(p_date, 'YYYY-MM');
  SELECT status INTO locked_status
  FROM month_end_closes
  WHERE business_id = p_business_id
    AND period = locked_period
  FOR SHARE;
  IF locked_status = 'CLOSED' THEN
    RAISE EXCEPTION 'Accounting period % is locked for this business', locked_period
      USING ERRCODE = 'P0001', DETAIL = 'An authorised workspace owner must reopen the period with a reason before changing dated financial records.';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ujumu_check_close_row(p_table text, p_row jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  bid uuid;
  tx_id uuid;
  inv_id uuid;
  alloc_id uuid;
  tx_date timestamptz;
  inv_date date;
  business_tz text;
  from_date date;
  period_end_date date;
  period_date date;
BEGIN
  bid := NULLIF(p_row->>'business_id', '')::uuid;
  IF p_table IN ('transactions','invoices','expenses','bank_statement_entries','etims_records','accountant_evidence_reviews','close_period_tasks','monthly_budgets','payment_promises') THEN
    IF p_table = 'transactions' THEN
      IF NULLIF(p_row->>'transaction_at','') IS NOT NULL THEN
        SELECT timezone INTO business_tz FROM businesses WHERE id=bid;
        PERFORM ujumu_assert_period_open(bid, (p_row->>'transaction_at')::timestamptz AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'));
      END IF;
    ELSIF p_table = 'invoices' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'issue_date','')::date);
    ELSIF p_table = 'expenses' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'expense_date','')::date);
    ELSIF p_table = 'bank_statement_entries' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'transaction_date','')::date);
    ELSIF p_table = 'etims_records' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'invoice_date','')::date);
    ELSIF p_table = 'payment_promises' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'promised_date','')::date);
    ELSE
      period_date := to_date(p_row->>'period' || '-01','YYYY-MM-DD');
      PERFORM ujumu_assert_period_open(bid, period_date);
    END IF;
  ELSIF p_table = 'accountant_import_batches' THEN
    IF p_row->>'status' = 'COMPLETED' THEN
      from_date := NULLIF(p_row->>'period_start','')::date;
      period_end_date := NULLIF(p_row->>'period_end','')::date;
      IF from_date IS NOT NULL THEN
        period_date := date_trunc('month', from_date)::date;
        WHILE period_date <= COALESCE(period_end_date, from_date) LOOP
          PERFORM ujumu_assert_period_open(bid, period_date);
          period_date := (period_date + interval '1 month')::date;
        END LOOP;
      END IF;
    END IF;
  ELSIF p_table = 'expense_attachments' THEN
    SELECT expense_date INTO inv_date FROM expenses
      WHERE business_id=bid AND id=NULLIF(p_row->>'expense_id','')::uuid;
    PERFORM ujumu_assert_period_open(bid, inv_date);
  ELSIF p_table = 'accountant_import_rows' THEN
    SELECT period_start,period_end INTO from_date,period_end_date
      FROM accountant_import_batches
      WHERE business_id=bid AND id=NULLIF(p_row->>'batch_id','')::uuid;
    IF from_date IS NOT NULL THEN
      period_date := date_trunc('month', from_date)::date;
      WHILE period_date <= COALESCE(period_end_date, from_date) LOOP
        PERFORM ujumu_assert_period_open(bid, period_date);
        period_date := (period_date + interval '1 month')::date;
      END LOOP;
    END IF;
  ELSIF p_table = 'allocations' THEN
    tx_id := NULLIF(p_row->>'transaction_id','')::uuid;
    inv_id := NULLIF(p_row->>'invoice_id','')::uuid;
    IF tx_id IS NOT NULL THEN
      SELECT t.transaction_at, b.timezone INTO tx_date,business_tz
      FROM transactions t JOIN businesses b ON b.id=t.business_id
      WHERE t.business_id=bid AND t.id=tx_id;
      IF tx_date IS NOT NULL THEN
        PERFORM ujumu_assert_period_open(bid, tx_date AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'));
      END IF;
    END IF;
    IF inv_id IS NOT NULL THEN
      SELECT issue_date INTO inv_date FROM invoices WHERE business_id=bid AND id=inv_id;
      PERFORM ujumu_assert_period_open(bid, inv_date);
    END IF;
  ELSIF p_table = 'allocation_reversals' THEN
    alloc_id := NULLIF(p_row->>'allocation_id','')::uuid;
    SELECT transaction_id, invoice_id INTO tx_id,inv_id
      FROM allocations WHERE business_id=bid AND id=alloc_id;
    IF tx_id IS NOT NULL THEN
      SELECT t.transaction_at, b.timezone INTO tx_date,business_tz
      FROM transactions t JOIN businesses b ON b.id=t.business_id
      WHERE t.business_id=bid AND t.id=tx_id;
      IF tx_date IS NOT NULL THEN
        PERFORM ujumu_assert_period_open(bid, tx_date AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'));
      END IF;
    END IF;
    IF inv_id IS NOT NULL THEN
      SELECT issue_date INTO inv_date FROM invoices WHERE business_id=bid AND id=inv_id;
      PERFORM ujumu_assert_period_open(bid, inv_date);
    END IF;
  ELSIF p_table = 'exceptions' THEN
    tx_id := NULLIF(p_row->>'transaction_id','')::uuid;
    inv_id := NULLIF(p_row->>'invoice_id','')::uuid;
    IF tx_id IS NOT NULL THEN
      SELECT t.transaction_at, b.timezone INTO tx_date,business_tz
      FROM transactions t JOIN businesses b ON b.id=t.business_id
      WHERE t.business_id=bid AND t.id=tx_id;
      IF tx_date IS NOT NULL THEN
        PERFORM ujumu_assert_period_open(bid, tx_date AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'));
      END IF;
    END IF;
    IF inv_id IS NOT NULL THEN
      SELECT issue_date INTO inv_date FROM invoices WHERE business_id=bid AND id=inv_id;
      PERFORM ujumu_assert_period_open(bid, inv_date);
    END IF;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ujumu_guard_closed_period_write()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM ujumu_check_close_row(TG_TABLE_NAME, to_jsonb(OLD));
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM ujumu_check_close_row(TG_TABLE_NAME, to_jsonb(OLD));
    PERFORM ujumu_check_close_row(TG_TABLE_NAME, to_jsonb(NEW));
    RETURN NEW;
  ELSE
    PERFORM ujumu_check_close_row(TG_TABLE_NAME, to_jsonb(NEW));
    RETURN NEW;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER transactions_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON transactions FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER invoices_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER expenses_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON expenses FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER bank_statement_entries_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON bank_statement_entries FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER etims_records_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON etims_records FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER allocations_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON allocations FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER allocation_reversals_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON allocation_reversals FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER exceptions_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON exceptions FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER accountant_evidence_reviews_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON accountant_evidence_reviews FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER close_period_tasks_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON close_period_tasks FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER accountant_import_batches_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON accountant_import_batches FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER monthly_budgets_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON monthly_budgets FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER payment_promises_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_promises FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER expense_attachments_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON expense_attachments FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
--> statement-breakpoint
CREATE TRIGGER accountant_import_rows_period_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON accountant_import_rows FOR EACH ROW EXECUTE FUNCTION ujumu_guard_closed_period_write();
