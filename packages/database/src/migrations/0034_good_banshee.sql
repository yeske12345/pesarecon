CREATE TABLE "exception_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"exception_id" uuid NOT NULL,
	"storage_key" varchar(80) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"content_type" varchar(120) NOT NULL,
	"file_hash" varchar(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" text,
	CONSTRAINT "exception_evidence_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "exception_evidence_size_positive" CHECK ("exception_evidence"."size_bytes" BETWEEN 1 AND 26214400),
	CONSTRAINT "exception_evidence_void_consistency" CHECK (("exception_evidence"."voided_at" IS NULL AND "exception_evidence"."voided_by" IS NULL AND "exception_evidence"."void_reason" IS NULL) OR ("exception_evidence"."voided_at" IS NOT NULL AND "exception_evidence"."void_reason" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "exception_evidence" ADD CONSTRAINT "exception_evidence_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exception_evidence" ADD CONSTRAINT "exception_evidence_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exception_evidence" ADD CONSTRAINT "exception_evidence_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "exceptions_business_id_id_unique" ON "exceptions" USING btree ("business_id","id");
--> statement-breakpoint
ALTER TABLE "exception_evidence" ADD CONSTRAINT "exception_evidence_business_exception_fk" FOREIGN KEY ("business_id","exception_id") REFERENCES "public"."exceptions"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exception_evidence_business_exception_created_idx" ON "exception_evidence" USING btree ("business_id","exception_id","created_at");