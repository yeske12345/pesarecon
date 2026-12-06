CREATE TABLE "workspace_report_branding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"practice_name" varchar(120) NOT NULL,
	"accent_color" varchar(7) DEFAULT '#123D4A' NOT NULL,
	"footer_note" varchar(200),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_report_branding_accent_color_check" CHECK ("workspace_report_branding"."accent_color" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "customer_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"alias" varchar(100) NOT NULL,
	"normalized_alias" varchar(100) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_aliases_normalized_not_empty_check" CHECK (length(btrim("customer_aliases"."normalized_alias")) > 0)
);
--> statement-breakpoint
CREATE TABLE "bulk_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid,
	"business_id" uuid,
	"idempotency_key" varchar(100) NOT NULL,
	"operation_type" varchar(50) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"response" jsonb,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "bulk_operations_single_scope_check" CHECK (("bulk_operations"."workspace_id" IS NOT NULL) <> ("bulk_operations"."business_id" IS NOT NULL)),
	CONSTRAINT "bulk_operations_status_check" CHECK ("bulk_operations"."status" IN ('PENDING','COMPLETED','FAILED'))
);
--> statement-breakpoint
CREATE TABLE "business_reconciliation_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"alias_evidence_enabled" boolean DEFAULT true NOT NULL,
	"reference_normalisation_enabled" boolean DEFAULT false NOT NULL,
	"historical_payer_evidence_enabled" boolean DEFAULT true NOT NULL,
	"grouped_settlements_enabled" boolean DEFAULT true NOT NULL,
	"probabilistic_assignment_enabled" boolean DEFAULT true NOT NULL,
	"minimum_score_basis_points" integer DEFAULT 6500 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_reconciliation_settings_minimum_score_check" CHECK ("business_reconciliation_settings"."minimum_score_basis_points" BETWEEN 6500 AND 9500)
);
--> statement-breakpoint
CREATE TABLE "reconciliation_schedule_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schedule_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"trigger" varchar(20) NOT NULL,
	"status" varchar(20) NOT NULL,
	"reconciliation_run_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"error_message" varchar(500),
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_schedule_runs_trigger_check" CHECK ("reconciliation_schedule_runs"."trigger" IN ('SCHEDULED','MANUAL')),
	CONSTRAINT "reconciliation_schedule_runs_status_check" CHECK ("reconciliation_schedule_runs"."status" IN ('RUNNING','COMPLETED','FAILED','SKIPPED'))
);
--> statement-breakpoint
CREATE TABLE "reconciliation_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"cadence" varchar(20) NOT NULL,
	"time_of_day" varchar(5) NOT NULL,
	"day_of_week" smallint,
	"day_of_month" smallint,
	"is_active" boolean DEFAULT true NOT NULL,
	"next_run_at" timestamp with time zone NOT NULL,
	"last_run_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_schedules_cadence_check" CHECK ("reconciliation_schedules"."cadence" IN ('DAILY','WEEKLY','MONTHLY')),
	CONSTRAINT "reconciliation_schedules_time_of_day_check" CHECK ("reconciliation_schedules"."time_of_day" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "reconciliation_schedules_cadence_fields_check" CHECK (("reconciliation_schedules"."cadence" = 'DAILY' AND "reconciliation_schedules"."day_of_week" IS NULL AND "reconciliation_schedules"."day_of_month" IS NULL)
        OR ("reconciliation_schedules"."cadence" = 'WEEKLY' AND "reconciliation_schedules"."day_of_week" BETWEEN 1 AND 7 AND "reconciliation_schedules"."day_of_month" IS NULL)
        OR ("reconciliation_schedules"."cadence" = 'MONTHLY' AND "reconciliation_schedules"."day_of_month" BETWEEN 1 AND 28 AND "reconciliation_schedules"."day_of_week" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "reconciliation_runs" ADD COLUMN "settings_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "workspace_report_branding" ADD CONSTRAINT "workspace_report_branding_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_report_branding" ADD CONSTRAINT "workspace_report_branding_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_aliases" ADD CONSTRAINT "customer_aliases_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_aliases" ADD CONSTRAINT "customer_aliases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_aliases" ADD CONSTRAINT "customer_aliases_business_customer_fk" FOREIGN KEY ("business_id","customer_id") REFERENCES "public"."customers"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_operations" ADD CONSTRAINT "bulk_operations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_operations" ADD CONSTRAINT "bulk_operations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_operations" ADD CONSTRAINT "bulk_operations_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_reconciliation_settings" ADD CONSTRAINT "business_reconciliation_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_reconciliation_settings" ADD CONSTRAINT "business_reconciliation_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_schedule_runs" ADD CONSTRAINT "reconciliation_schedule_runs_schedule_id_reconciliation_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."reconciliation_schedules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_schedule_runs" ADD CONSTRAINT "reconciliation_schedule_runs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_schedule_runs" ADD CONSTRAINT "reconciliation_schedule_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_schedule_runs" ADD CONSTRAINT "reconciliation_schedule_runs_business_run_fk" FOREIGN KEY ("business_id","reconciliation_run_id") REFERENCES "public"."reconciliation_runs"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_schedules" ADD CONSTRAINT "reconciliation_schedules_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_schedules" ADD CONSTRAINT "reconciliation_schedules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_report_branding_workspace_id_unique" ON "workspace_report_branding" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_report_branding_updated_by_idx" ON "workspace_report_branding" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_aliases_business_normalized_alias_unique" ON "customer_aliases" USING btree ("business_id","normalized_alias");--> statement-breakpoint
CREATE INDEX "customer_aliases_business_customer_idx" ON "customer_aliases" USING btree ("business_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bulk_operations_workspace_idempotency_unique" ON "bulk_operations" USING btree ("workspace_id","idempotency_key") WHERE "bulk_operations"."workspace_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bulk_operations_business_idempotency_unique" ON "bulk_operations" USING btree ("business_id","idempotency_key") WHERE "bulk_operations"."business_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "bulk_operations_workspace_created_idx" ON "bulk_operations" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "bulk_operations_business_created_idx" ON "bulk_operations" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_schedule_runs_scheduled_unique" ON "reconciliation_schedule_runs" USING btree ("schedule_id","scheduled_for") WHERE "reconciliation_schedule_runs"."trigger" = 'SCHEDULED';--> statement-breakpoint
CREATE INDEX "reconciliation_schedule_runs_schedule_started_idx" ON "reconciliation_schedule_runs" USING btree ("schedule_id","started_at");--> statement-breakpoint
CREATE INDEX "reconciliation_schedule_runs_status_started_idx" ON "reconciliation_schedule_runs" USING btree ("status","started_at");--> statement-breakpoint
CREATE INDEX "reconciliation_schedules_due_idx" ON "reconciliation_schedules" USING btree ("is_active","next_run_at");--> statement-breakpoint
CREATE INDEX "reconciliation_schedules_business_created_idx" ON "reconciliation_schedules" USING btree ("business_id","created_at");