ALTER TABLE "reconciliation_runs" ALTER COLUMN "idempotency_key" SET DEFAULT gen_random_uuid()::text;--> statement-breakpoint
ALTER TABLE "allocation_reversals" ADD COLUMN "idempotency_key" varchar(100) DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
ALTER TABLE "allocation_reversals" ADD COLUMN "request_fingerprint" varchar(128) DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "allocations" ADD COLUMN "match_proposal_id" uuid;--> statement-breakpoint
ALTER TABLE "allocations" ADD COLUMN "idempotency_key" varchar(100) DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
ALTER TABLE "allocations" ADD COLUMN "request_fingerprint" varchar(128) DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "match_proposals" ADD CONSTRAINT "match_proposals_business_id_id_unique" UNIQUE("business_id","id");--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_business_proposal_fk" FOREIGN KEY ("business_id","match_proposal_id") REFERENCES "public"."match_proposals"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "allocations_business_match_proposal_unique" ON "allocations" USING btree ("business_id","match_proposal_id") WHERE "allocations"."match_proposal_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "allocation_reversals" ADD CONSTRAINT "allocation_reversals_business_id_idempotency_key_unique" UNIQUE("business_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_business_id_idempotency_key_unique" UNIQUE("business_id","idempotency_key");