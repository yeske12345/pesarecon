CREATE TABLE "accountant_evidence_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"subject_key" varchar(160) NOT NULL,
	"review_type" varchar(24) NOT NULL,
	"bank_entry_id" uuid,
	"etims_record_id" uuid,
	"matched_mpesa_transaction_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" varchar(16) NOT NULL,
	"note" varchar(2000) NOT NULL,
	"reviewed_by" uuid NOT NULL,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accountant_evidence_reviews_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "accountant_evidence_reviews_period_check" CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "accountant_evidence_reviews_type_check" CHECK (review_type IN ('MPESA_SETTLEMENT','ETIMS_BANK','BANK_ENTRY','ETIMS_RECORD')),
	CONSTRAINT "accountant_evidence_reviews_status_check" CHECK (status IN ('CONFIRMED','EXPLAINED')),
	CONSTRAINT "accountant_evidence_reviews_subject_check" CHECK (((review_type = 'MPESA_SETTLEMENT' AND bank_entry_id IS NOT NULL AND etims_record_id IS NULL) OR (review_type = 'ETIMS_BANK' AND bank_entry_id IS NOT NULL AND etims_record_id IS NOT NULL) OR (review_type = 'BANK_ENTRY' AND bank_entry_id IS NOT NULL AND etims_record_id IS NULL AND status = 'EXPLAINED') OR (review_type = 'ETIMS_RECORD' AND bank_entry_id IS NULL AND etims_record_id IS NOT NULL AND status = 'EXPLAINED')))
);
--> statement-breakpoint
ALTER TABLE "accountant_evidence_reviews" ADD CONSTRAINT "accountant_evidence_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_evidence_reviews" ADD CONSTRAINT "accountant_evidence_reviews_workspace_business_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_evidence_reviews" ADD CONSTRAINT "accountant_evidence_reviews_business_bank_entry_fk" FOREIGN KEY ("business_id","bank_entry_id") REFERENCES "public"."bank_statement_entries"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accountant_evidence_reviews" ADD CONSTRAINT "accountant_evidence_reviews_business_etims_record_fk" FOREIGN KEY ("business_id","etims_record_id") REFERENCES "public"."etims_records"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accountant_evidence_reviews_subject_unique" ON "accountant_evidence_reviews" USING btree ("business_id","review_type","subject_key");--> statement-breakpoint
CREATE INDEX "accountant_evidence_reviews_business_period_idx" ON "accountant_evidence_reviews" USING btree ("business_id","period");--> statement-breakpoint
CREATE INDEX "accountant_evidence_reviews_workspace_period_idx" ON "accountant_evidence_reviews" USING btree ("workspace_id","period");