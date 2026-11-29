CREATE TABLE "reconciliation_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"reconciliation_run_id" uuid NOT NULL,
	"transaction_id" uuid,
	"invoice_id" uuid,
	"outcome" varchar(30) NOT NULL,
	"reason_code" varchar(60) NOT NULL,
	"reason" varchar(1000) NOT NULL,
	"proposed_match_count" integer DEFAULT 0 NOT NULL,
	"outstanding_minor" bigint,
	"source_snapshot" jsonb NOT NULL,
	"explanation" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_results_exactly_one_target_check" CHECK (("reconciliation_results"."transaction_id" IS NOT NULL) <> ("reconciliation_results"."invoice_id" IS NOT NULL)),
	CONSTRAINT "reconciliation_results_target_outcome_check" CHECK (("reconciliation_results"."transaction_id" IS NOT NULL AND "reconciliation_results"."outcome" <> 'UNPAID_INVOICE' AND "reconciliation_results"."outstanding_minor" IS NULL) OR ("reconciliation_results"."invoice_id" IS NOT NULL AND "reconciliation_results"."outcome" = 'UNPAID_INVOICE' AND "reconciliation_results"."outstanding_minor" > 0)),
	CONSTRAINT "reconciliation_results_proposed_match_count_nonnegative" CHECK ("reconciliation_results"."proposed_match_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "reconciliation_runs" ADD COLUMN "idempotency_key" varchar(100) DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
ALTER TABLE "reconciliation_runs" ADD COLUMN "rules_version" varchar(20) DEFAULT 'v1' NOT NULL;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_business_run_fk" FOREIGN KEY ("business_id","reconciliation_run_id") REFERENCES "public"."reconciliation_runs"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_business_transaction_fk" FOREIGN KEY ("business_id","transaction_id") REFERENCES "public"."transactions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_business_invoice_fk" FOREIGN KEY ("business_id","invoice_id") REFERENCES "public"."invoices"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_results_run_transaction_unique" ON "reconciliation_results" USING btree ("business_id","reconciliation_run_id","transaction_id") WHERE "reconciliation_results"."transaction_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_results_run_invoice_unique" ON "reconciliation_results" USING btree ("business_id","reconciliation_run_id","invoice_id") WHERE "reconciliation_results"."invoice_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "reconciliation_results_run_outcome_idx" ON "reconciliation_results" USING btree ("reconciliation_run_id","outcome");--> statement-breakpoint
ALTER TABLE "match_proposals" ADD CONSTRAINT "match_proposals_run_transaction_invoice_unique" UNIQUE("business_id","reconciliation_run_id","transaction_id","invoice_id");--> statement-breakpoint
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_business_id_idempotency_key_unique" UNIQUE("business_id","idempotency_key");