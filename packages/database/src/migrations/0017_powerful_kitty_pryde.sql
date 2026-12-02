CREATE TABLE "accountant_import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"source_type" varchar(30) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"storage_key" varchar(255) NOT NULL,
	"file_hash" varchar(64) NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"source_headers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"period_start" date,
	"period_end" date,
	"status" varchar(24) DEFAULT 'UPLOADED' NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"accepted_rows" integer DEFAULT 0 NOT NULL,
	"rejected_rows" integer DEFAULT 0 NOT NULL,
	"duplicate_rows" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "accountant_import_batches_business_id_id_unique" UNIQUE("business_id","id")
);
--> statement-breakpoint
CREATE TABLE "accountant_import_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"raw_data" jsonb NOT NULL,
	"normalized_data" jsonb,
	"status" varchar(24) DEFAULT 'VALID' NOT NULL,
	"error_details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accountant_import_rows_business_id_id_unique" UNIQUE("business_id","id")
);
--> statement-breakpoint
CREATE TABLE "bank_statement_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"import_row_id" uuid NOT NULL,
	"account_name" varchar(255),
	"account_number" varchar(100),
	"currency" varchar(3) DEFAULT 'KES' NOT NULL,
	"transaction_date" date NOT NULL,
	"value_date" date,
	"narration" varchar(1000) NOT NULL,
	"reference" varchar(255),
	"debit_minor" bigint DEFAULT 0 NOT NULL,
	"credit_minor" bigint DEFAULT 0 NOT NULL,
	"running_balance_minor" bigint NOT NULL,
	"classification" varchar(40) NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_statement_entries_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "bank_statement_entries_one_direction_check" CHECK ((debit_minor = 0 AND credit_minor > 0) OR (credit_minor = 0 AND debit_minor > 0))
);
--> statement-breakpoint
CREATE TABLE "etims_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"import_row_id" uuid NOT NULL,
	"report_type" varchar(16) NOT NULL,
	"transaction_type" varchar(20) NOT NULL,
	"invoice_date" date NOT NULL,
	"invoice_number" varchar(120),
	"cu_invoice_number" varchar(120),
	"counterparty_pin" varchar(20),
	"counterparty_name" varchar(255),
	"description" varchar(1000),
	"taxable_minor" bigint NOT NULL,
	"vat_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "etims_records_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "etims_records_report_type_check" CHECK (report_type IN ('SALES','PURCHASES')),
	CONSTRAINT "etims_records_transaction_type_check" CHECK (transaction_type IN ('SALE','PURCHASE','CREDIT_NOTE')),
	CONSTRAINT "etims_records_amounts_nonnegative_check" CHECK (taxable_minor >= 0 AND vat_minor >= 0 AND total_minor >= 0)
);
--> statement-breakpoint
CREATE TABLE "month_end_closes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"status" varchar(24) DEFAULT 'NOT_STARTED' NOT NULL,
	"notes" varchar(4000),
	"signed_off_by" uuid,
	"signed_off_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "month_end_closes_workspace_business_period_unique" UNIQUE("workspace_id","business_id","period"),
	CONSTRAINT "month_end_closes_period_check" CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "month_end_closes_status_check" CHECK (status IN ('NOT_STARTED','IN_REVIEW','READY_FOR_FILING','CLOSED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "businesses_workspace_id_id_unique" ON "businesses" USING btree ("workspace_id","id");--> statement-breakpoint
ALTER TABLE "accountant_import_batches" ADD CONSTRAINT "accountant_import_batches_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_import_batches" ADD CONSTRAINT "accountant_import_batches_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_import_batches" ADD CONSTRAINT "accountant_import_batches_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_import_rows" ADD CONSTRAINT "accountant_import_rows_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_import_rows" ADD CONSTRAINT "accountant_import_rows_business_batch_fk" FOREIGN KEY ("business_id","batch_id") REFERENCES "public"."accountant_import_batches"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_business_batch_fk" FOREIGN KEY ("business_id","batch_id") REFERENCES "public"."accountant_import_batches"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_business_row_fk" FOREIGN KEY ("business_id","import_row_id") REFERENCES "public"."accountant_import_rows"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etims_records" ADD CONSTRAINT "etims_records_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etims_records" ADD CONSTRAINT "etims_records_business_batch_fk" FOREIGN KEY ("business_id","batch_id") REFERENCES "public"."accountant_import_batches"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etims_records" ADD CONSTRAINT "etims_records_business_row_fk" FOREIGN KEY ("business_id","import_row_id") REFERENCES "public"."accountant_import_rows"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_signed_off_by_users_id_fk" FOREIGN KEY ("signed_off_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_end_closes" ADD CONSTRAINT "month_end_closes_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accountant_import_batches_source_hash_unique" ON "accountant_import_batches" USING btree ("workspace_id","business_id","source_type","file_hash");--> statement-breakpoint
CREATE INDEX "accountant_import_batches_business_created_idx" ON "accountant_import_batches" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "accountant_import_batches_business_period_idx" ON "accountant_import_batches" USING btree ("business_id","period_start","period_end");--> statement-breakpoint
CREATE UNIQUE INDEX "accountant_import_rows_batch_row_unique" ON "accountant_import_rows" USING btree ("batch_id","row_number");--> statement-breakpoint
CREATE INDEX "accountant_import_rows_business_status_idx" ON "accountant_import_rows" USING btree ("business_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_statement_entries_business_fingerprint_unique" ON "bank_statement_entries" USING btree ("business_id","fingerprint");--> statement-breakpoint
CREATE INDEX "bank_statement_entries_business_date_idx" ON "bank_statement_entries" USING btree ("business_id","transaction_date");--> statement-breakpoint
CREATE INDEX "bank_statement_entries_business_reference_idx" ON "bank_statement_entries" USING btree ("business_id","reference");--> statement-breakpoint
CREATE INDEX "bank_statement_entries_business_classification_idx" ON "bank_statement_entries" USING btree ("business_id","classification");--> statement-breakpoint
CREATE UNIQUE INDEX "etims_records_business_fingerprint_unique" ON "etims_records" USING btree ("business_id","fingerprint");--> statement-breakpoint
CREATE INDEX "etims_records_business_date_idx" ON "etims_records" USING btree ("business_id","invoice_date");--> statement-breakpoint
CREATE INDEX "etims_records_business_invoice_idx" ON "etims_records" USING btree ("business_id","invoice_number");--> statement-breakpoint
CREATE INDEX "etims_records_business_cu_number_idx" ON "etims_records" USING btree ("business_id","cu_invoice_number");--> statement-breakpoint
CREATE INDEX "month_end_closes_workspace_period_idx" ON "month_end_closes" USING btree ("workspace_id","period");--> statement-breakpoint
CREATE INDEX "month_end_closes_business_period_idx" ON "month_end_closes" USING btree ("business_id","period");--> statement-breakpoint
