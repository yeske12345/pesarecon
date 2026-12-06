ALTER TABLE "invoices" ADD CONSTRAINT "invoices_business_customer_id_id_unique" UNIQUE("business_id","customer_id","id");--> statement-breakpoint
CREATE TABLE "payment_promises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"invoice_id" uuid,
	"promised_amount_minor" bigint NOT NULL,
	"currency" char(3) DEFAULT 'KES' NOT NULL,
	"promised_date" date NOT NULL,
	"note" text,
	"status" varchar(20) DEFAULT 'OPEN' NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"completed_at" timestamp with time zone,
	"completed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_promises_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "payment_promises_amount_minor_positive" CHECK ("payment_promises"."promised_amount_minor" > 0),
	CONSTRAINT "payment_promises_currency_check" CHECK ("payment_promises"."currency" = 'KES'),
	CONSTRAINT "payment_promises_status_check" CHECK ("payment_promises"."status" IN ('OPEN','KEPT','BROKEN','CANCELLED')),
	CONSTRAINT "payment_promises_completion_check" CHECK (("payment_promises"."status" = 'OPEN' AND "payment_promises"."completed_at" IS NULL) OR ("payment_promises"."status" IN ('KEPT','BROKEN','CANCELLED') AND "payment_promises"."completed_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "payment_promises" ADD CONSTRAINT "payment_promises_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_promises" ADD CONSTRAINT "payment_promises_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_promises" ADD CONSTRAINT "payment_promises_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_promises" ADD CONSTRAINT "payment_promises_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_promises" ADD CONSTRAINT "payment_promises_business_customer_fk" FOREIGN KEY ("business_id","customer_id") REFERENCES "public"."customers"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_promises" ADD CONSTRAINT "payment_promises_business_customer_invoice_fk" FOREIGN KEY ("business_id","customer_id","invoice_id") REFERENCES "public"."invoices"("business_id","customer_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_promises_business_customer_status_idx" ON "payment_promises" USING btree ("business_id","customer_id","status");--> statement-breakpoint
CREATE INDEX "payment_promises_business_promised_date_idx" ON "payment_promises" USING btree ("business_id","promised_date");