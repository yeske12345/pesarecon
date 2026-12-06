CREATE TABLE "expense_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"storage_key" varchar(200) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"content_type" varchar(100) NOT NULL,
	"file_hash" varchar(64) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_attachments_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "expense_attachments_content_type_check" CHECK ("expense_attachments"."content_type" IN ('application/pdf','image/jpeg','image/png','image/webp')),
	CONSTRAINT "expense_attachments_size_positive" CHECK ("expense_attachments"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_categories_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "expense_categories_name_check" CHECK (length(btrim("expense_categories"."name")) > 0 AND length("expense_categories"."name") <= 100)
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"recurring_template_id" uuid,
	"occurrence_date" date,
	"supplier" varchar(255),
	"description" varchar(1000) NOT NULL,
	"expense_date" date NOT NULL,
	"due_date" date,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) DEFAULT 'KES' NOT NULL,
	"status" varchar(20) NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expenses_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "expenses_amount_minor_positive" CHECK ("expenses"."amount_minor" > 0),
	CONSTRAINT "expenses_currency_check" CHECK ("expenses"."currency" = 'KES'),
	CONSTRAINT "expenses_status_check" CHECK ("expenses"."status" IN ('PLANNED','RECORDED','PAID','VOID')),
	CONSTRAINT "expenses_template_occurrence_check" CHECK (("expenses"."recurring_template_id" IS NULL AND "expenses"."occurrence_date" IS NULL) OR ("expenses"."recurring_template_id" IS NOT NULL AND "expenses"."occurrence_date" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "monthly_budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"period" varchar(7) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) DEFAULT 'KES' NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_budgets_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "monthly_budgets_business_category_period_unique" UNIQUE("business_id","category_id","period"),
	CONSTRAINT "monthly_budgets_amount_positive" CHECK ("monthly_budgets"."amount_minor" > 0),
	CONSTRAINT "monthly_budgets_currency_check" CHECK ("monthly_budgets"."currency" = 'KES'),
	CONSTRAINT "monthly_budgets_period_check" CHECK ("monthly_budgets"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "recurring_expense_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"supplier" varchar(255),
	"description" varchar(1000) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) DEFAULT 'KES' NOT NULL,
	"cadence" varchar(20) NOT NULL,
	"next_occurrence_date" date NOT NULL,
	"anchor_day" smallint NOT NULL,
	"end_date" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_expense_templates_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "recurring_expense_templates_amount_positive" CHECK ("recurring_expense_templates"."amount_minor" > 0),
	CONSTRAINT "recurring_expense_templates_currency_check" CHECK ("recurring_expense_templates"."currency" = 'KES'),
	CONSTRAINT "recurring_expense_templates_cadence_check" CHECK ("recurring_expense_templates"."cadence" IN ('WEEKLY','MONTHLY','QUARTERLY','ANNUAL')),
	CONSTRAINT "recurring_expense_templates_anchor_day_check" CHECK ("recurring_expense_templates"."anchor_day" BETWEEN 1 AND 31)
);
--> statement-breakpoint
ALTER TABLE "expense_attachments" ADD CONSTRAINT "expense_attachments_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_attachments" ADD CONSTRAINT "expense_attachments_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_attachments" ADD CONSTRAINT "expense_attachments_business_expense_fk" FOREIGN KEY ("business_id","expense_id") REFERENCES "public"."expenses"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_business_category_fk" FOREIGN KEY ("business_id","category_id") REFERENCES "public"."expense_categories"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_business_template_fk" FOREIGN KEY ("business_id","recurring_template_id") REFERENCES "public"."recurring_expense_templates"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_budgets" ADD CONSTRAINT "monthly_budgets_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_budgets" ADD CONSTRAINT "monthly_budgets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_budgets" ADD CONSTRAINT "monthly_budgets_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_budgets" ADD CONSTRAINT "monthly_budgets_business_category_fk" FOREIGN KEY ("business_id","category_id") REFERENCES "public"."expense_categories"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expense_templates" ADD CONSTRAINT "recurring_expense_templates_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expense_templates" ADD CONSTRAINT "recurring_expense_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expense_templates" ADD CONSTRAINT "recurring_expense_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expense_templates" ADD CONSTRAINT "recurring_expense_templates_business_category_fk" FOREIGN KEY ("business_id","category_id") REFERENCES "public"."expense_categories"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expense_attachments_storage_key_unique" ON "expense_attachments" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_attachments_expense_hash_unique" ON "expense_attachments" USING btree ("business_id","expense_id","file_hash");--> statement-breakpoint
CREATE INDEX "expense_attachments_business_expense_idx" ON "expense_attachments" USING btree ("business_id","expense_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_categories_business_name_unique" ON "expense_categories" USING btree ("business_id",lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "expense_categories_business_active_idx" ON "expense_categories" USING btree ("business_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_template_occurrence_unique" ON "expenses" USING btree ("business_id","recurring_template_id","occurrence_date") WHERE "expenses"."recurring_template_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "expenses_business_status_expense_date_idx" ON "expenses" USING btree ("business_id","status","expense_date");--> statement-breakpoint
CREATE INDEX "expenses_business_due_date_idx" ON "expenses" USING btree ("business_id","due_date");--> statement-breakpoint
CREATE INDEX "expenses_business_category_idx" ON "expenses" USING btree ("business_id","category_id");--> statement-breakpoint
CREATE INDEX "expenses_business_template_idx" ON "expenses" USING btree ("business_id","recurring_template_id");--> statement-breakpoint
CREATE INDEX "monthly_budgets_business_period_idx" ON "monthly_budgets" USING btree ("business_id","period");--> statement-breakpoint
CREATE INDEX "recurring_expense_templates_business_active_next_idx" ON "recurring_expense_templates" USING btree ("business_id","is_active","next_occurrence_date");