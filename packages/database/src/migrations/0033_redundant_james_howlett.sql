CREATE TABLE "recurring_invoice_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"description" varchar(1000) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) DEFAULT 'KES' NOT NULL,
	"cadence" varchar(20) NOT NULL,
	"next_occurrence_date" date NOT NULL,
	"anchor_day" smallint NOT NULL,
	"due_days" smallint DEFAULT 0 NOT NULL,
	"invoice_number_prefix" varchar(20) DEFAULT 'INV' NOT NULL,
	"payment_reference" varchar(255),
	"end_date" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_invoice_templates_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "recurring_invoice_templates_amount_positive" CHECK ("recurring_invoice_templates"."amount_minor" > 0),
	CONSTRAINT "recurring_invoice_templates_currency_check" CHECK ("recurring_invoice_templates"."currency" = 'KES'),
	CONSTRAINT "recurring_invoice_templates_cadence_check" CHECK ("recurring_invoice_templates"."cadence" IN ('MONTHLY','QUARTERLY','ANNUAL')),
	CONSTRAINT "recurring_invoice_templates_anchor_day_check" CHECK ("recurring_invoice_templates"."anchor_day" BETWEEN 1 AND 31),
	CONSTRAINT "recurring_invoice_templates_due_days_check" CHECK ("recurring_invoice_templates"."due_days" BETWEEN 0 AND 365),
	CONSTRAINT "recurring_invoice_templates_prefix_check" CHECK ("recurring_invoice_templates"."invoice_number_prefix" ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,19}$')
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "recurring_template_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "occurrence_date" date;--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_business_customer_fk" FOREIGN KEY ("business_id","customer_id") REFERENCES "public"."customers"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_invoice_templates_business_active_next_idx" ON "recurring_invoice_templates" USING btree ("business_id","is_active","next_occurrence_date");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_business_recurring_template_fk" FOREIGN KEY ("business_id","recurring_template_id") REFERENCES "public"."recurring_invoice_templates"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_recurring_template_occurrence_unique" ON "invoices" USING btree ("business_id","recurring_template_id","occurrence_date") WHERE "invoices"."recurring_template_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_recurring_occurrence_check" CHECK (("invoices"."recurring_template_id" IS NULL AND "invoices"."occurrence_date" IS NULL) OR ("invoices"."recurring_template_id" IS NOT NULL AND "invoices"."occurrence_date" IS NOT NULL));