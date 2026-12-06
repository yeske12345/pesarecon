CREATE TABLE "document_request_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"document_request_id" uuid NOT NULL,
	"event_type" varchar(40) NOT NULL,
	"actor_user_id" uuid,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_request_events_type_check" CHECK ("document_request_events"."event_type" IN ('CREATED','REVOKED','EXPIRED','VIEWED','UPLOADED','DOWNLOADED'))
);
--> statement-breakpoint
CREATE TABLE "document_request_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"document_request_id" uuid NOT NULL,
	"storage_key" varchar(200) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"content_type" varchar(100) NOT NULL,
	"file_hash" varchar(64) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"uploaded_by_user_id" uuid,
	"upload_source" varchar(20) DEFAULT 'PORTAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_request_files_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "document_request_files_size_positive" CHECK ("document_request_files"."size_bytes" > 0),
	CONSTRAINT "document_request_files_content_type_check" CHECK ("document_request_files"."content_type" IN ('application/pdf','image/jpeg','image/png','image/webp','text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel')),
	CONSTRAINT "document_request_files_source_check" CHECK ("document_request_files"."upload_source" IN ('PORTAL','STAFF'))
);
--> statement-breakpoint
CREATE TABLE "document_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"customer_id" uuid,
	"title" varchar(200) NOT NULL,
	"description" varchar(2000),
	"document_category" varchar(40) NOT NULL,
	"period" varchar(7),
	"due_date" date,
	"allowed_content_types" text[] NOT NULL,
	"max_file_size_bytes" bigint NOT NULL,
	"max_uploads" smallint DEFAULT 5 NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_requests_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "document_requests_title_check" CHECK (length(btrim("document_requests"."title")) > 0 AND length("document_requests"."title") <= 200),
	CONSTRAINT "document_requests_status_check" CHECK ("document_requests"."status" IN ('ACTIVE','REVOKED','EXPIRED')),
	CONSTRAINT "document_requests_period_check" CHECK ("document_requests"."period" IS NULL OR "document_requests"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "document_requests_max_size_check" CHECK ("document_requests"."max_file_size_bytes" > 0 AND "document_requests"."max_file_size_bytes" <= 26214400),
	CONSTRAINT "document_requests_max_uploads_check" CHECK ("document_requests"."max_uploads" BETWEEN 1 AND 50),
	CONSTRAINT "document_requests_content_types_check" CHECK (cardinality("document_requests"."allowed_content_types") > 0)
);
--> statement-breakpoint
CREATE TABLE "notification_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"event_type" varchar(60) NOT NULL,
	"channel" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'QUEUED' NOT NULL,
	"recipient_masked" varchar(60),
	"provider_message_id" varchar(200),
	"provider_status" varchar(40),
	"error_code" varchar(40),
	"error_message" varchar(300),
	"payload_summary" jsonb,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_deliveries_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "notification_deliveries_channel_check" CHECK ("notification_deliveries"."channel" IN ('EMAIL','WHATSAPP')),
	CONSTRAINT "notification_deliveries_status_check" CHECK ("notification_deliveries"."status" IN ('QUEUED','ACCEPTED','SENT','DELIVERED','READ','FAILED','SKIPPED'))
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"event_type" varchar(60) NOT NULL,
	"email_enabled" boolean DEFAULT false NOT NULL,
	"whatsapp_enabled" boolean DEFAULT false NOT NULL,
	"whatsapp_recipient_phone" varchar(32),
	"whatsapp_consent_at" timestamp with time zone,
	"whatsapp_template_name" varchar(100),
	"whatsapp_template_language" varchar(20),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "notification_preferences_event_check" CHECK ("notification_preferences"."event_type" IN ('RECONCILIATION_COMPLETED','EXCEPTION_CREATED','EXCEPTION_ASSIGNED','DOCUMENT_REQUEST_CREATED','DOCUMENT_REQUEST_OVERDUE')),
	CONSTRAINT "notification_preferences_consent_check" CHECK ("notification_preferences"."whatsapp_enabled" = false OR ("notification_preferences"."whatsapp_recipient_phone" IS NOT NULL AND "notification_preferences"."whatsapp_consent_at" IS NOT NULL AND "notification_preferences"."whatsapp_template_name" IS NOT NULL AND "notification_preferences"."whatsapp_template_language" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "api_key_businesses" (
	"api_key_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_key_businesses_api_key_id_business_id_unique" UNIQUE("api_key_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"key_prefix" varchar(16) NOT NULL,
	"last_four" varchar(4) NOT NULL,
	"secret_hash" varchar(64) NOT NULL,
	"scopes" text[] NOT NULL,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"expires_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_status_check" CHECK ("api_keys"."status" IN ('ACTIVE','REVOKED')),
	CONSTRAINT "api_keys_scopes_check" CHECK (cardinality("api_keys"."scopes") > 0),
	CONSTRAINT "api_keys_prefix_check" CHECK (length("api_keys"."key_prefix") BETWEEN 4 AND 16)
);
--> statement-breakpoint
CREATE TABLE "integration_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"provider" varchar(40) NOT NULL,
	"status" varchar(20) DEFAULT 'DISCONNECTED' NOT NULL,
	"external_tenant_id" varchar(200),
	"access_token_encrypted" text,
	"refresh_token_encrypted" text,
	"token_expires_at" timestamp with time zone,
	"scopes" text[] NOT NULL,
	"last_synced_at" timestamp with time zone,
	"connected_by" uuid,
	"disconnected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_connections_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "integration_connections_provider_check" CHECK ("integration_connections"."provider" IN ('QUICKBOOKS_ONLINE','XERO','SAGE_ACCOUNTING','ZOHO_BOOKS')),
	CONSTRAINT "integration_connections_status_check" CHECK ("integration_connections"."status" IN ('CONNECTED','DISCONNECTED','ERROR'))
);
--> statement-breakpoint
CREATE TABLE "integration_external_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"provider" varchar(40) NOT NULL,
	"entity_type" varchar(20) NOT NULL,
	"local_id" uuid NOT NULL,
	"external_id" varchar(200),
	"idempotency_key" varchar(200) NOT NULL,
	"sync_status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"last_pushed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_external_records_provider_check" CHECK ("integration_external_records"."provider" IN ('QUICKBOOKS_ONLINE','XERO','SAGE_ACCOUNTING','ZOHO_BOOKS')),
	CONSTRAINT "integration_external_records_entity_check" CHECK ("integration_external_records"."entity_type" IN ('INVOICE','EXPENSE','PAYMENT')),
	CONSTRAINT "integration_external_records_status_check" CHECK ("integration_external_records"."sync_status" IN ('PENDING','PUSHED','FAILED','BLOCKED'))
);
--> statement-breakpoint
CREATE TABLE "integration_oauth_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state_hash" varchar(64) NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"provider" varchar(40) NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_verifier_encrypted" text,
	"created_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_oauth_states_provider_check" CHECK ("integration_oauth_states"."provider" IN ('QUICKBOOKS_ONLINE','XERO','SAGE_ACCOUNTING','ZOHO_BOOKS'))
);
--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"webhook_event_id" uuid NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" varchar(100),
	"last_attempt_at" timestamp with time zone,
	"response_status" integer,
	"error_code" varchar(60),
	"duration_ms" integer,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_deliveries_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "webhook_deliveries_status_check" CHECK ("webhook_deliveries"."status" IN ('PENDING','DELIVERING','DELIVERED','FAILED')),
	CONSTRAINT "webhook_deliveries_attempts_check" CHECK ("webhook_deliveries"."attempts" >= 0 AND "webhook_deliveries"."attempts" <= 50)
);
--> statement-breakpoint
CREATE TABLE "webhook_endpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"url" text NOT NULL,
	"description" varchar(200),
	"secret_encrypted" text NOT NULL,
	"events" text[] NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_endpoints_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "webhook_endpoints_https_check" CHECK ("webhook_endpoints"."url" LIKE 'https://%' OR "webhook_endpoints"."url" LIKE 'http://localhost%' OR "webhook_endpoints"."url" LIKE 'http://127.0.0.1%'),
	CONSTRAINT "webhook_endpoints_events_check" CHECK (cardinality("webhook_endpoints"."events") > 0)
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"event_type" varchar(60) NOT NULL,
	"payload" jsonb NOT NULL,
	"dedupe_key" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_events_business_id_id_unique" UNIQUE("business_id","id"),
	CONSTRAINT "webhook_events_payload_check" CHECK (jsonb_typeof("webhook_events"."payload") = 'object')
);
--> statement-breakpoint
ALTER TABLE "document_request_events" ADD CONSTRAINT "document_request_events_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_events" ADD CONSTRAINT "document_request_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_events" ADD CONSTRAINT "document_request_events_business_request_fk" FOREIGN KEY ("business_id","document_request_id") REFERENCES "public"."document_requests"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_files" ADD CONSTRAINT "document_request_files_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_files" ADD CONSTRAINT "document_request_files_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_request_files" ADD CONSTRAINT "document_request_files_business_request_fk" FOREIGN KEY ("business_id","document_request_id") REFERENCES "public"."document_requests"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_business_customer_fk" FOREIGN KEY ("business_id","customer_id") REFERENCES "public"."customers"("business_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_key_businesses" ADD CONSTRAINT "api_key_businesses_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_key_businesses" ADD CONSTRAINT "api_key_businesses_business_workspace_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_connected_by_users_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_business_workspace_fk" FOREIGN KEY ("workspace_id","business_id") REFERENCES "public"."businesses"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_external_records" ADD CONSTRAINT "integration_external_records_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_oauth_states" ADD CONSTRAINT "integration_oauth_states_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_oauth_states" ADD CONSTRAINT "integration_oauth_states_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_oauth_states" ADD CONSTRAINT "integration_oauth_states_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_business_event_fk" FOREIGN KEY ("business_id","webhook_event_id") REFERENCES "public"."webhook_events"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_business_endpoint_fk" FOREIGN KEY ("business_id","endpoint_id") REFERENCES "public"."webhook_endpoints"("business_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_request_events_business_request_created_idx" ON "document_request_events" USING btree ("business_id","document_request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "document_request_files_storage_key_unique" ON "document_request_files" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "document_request_files_business_request_created_idx" ON "document_request_files" USING btree ("business_id","document_request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "document_requests_token_hash_unique" ON "document_requests" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "document_requests_business_status_idx" ON "document_requests" USING btree ("business_id","status","due_date");--> statement-breakpoint
CREATE INDEX "document_requests_business_customer_idx" ON "document_requests" USING btree ("business_id","customer_id");--> statement-breakpoint
CREATE INDEX "document_requests_expires_at_idx" ON "document_requests" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "notification_deliveries_business_created_idx" ON "notification_deliveries" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "notification_deliveries_provider_message_idx" ON "notification_deliveries" USING btree ("provider_message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_preferences_business_event_unique" ON "notification_preferences" USING btree ("business_id","event_type");--> statement-breakpoint
CREATE INDEX "notification_preferences_business_idx" ON "notification_preferences" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "api_key_businesses_business_idx" ON "api_key_businesses" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_secret_hash_unique" ON "api_keys" USING btree ("secret_hash");--> statement-breakpoint
CREATE INDEX "api_keys_workspace_status_idx" ON "api_keys" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_connections_business_provider_unique" ON "integration_connections" USING btree ("business_id","provider");--> statement-breakpoint
CREATE INDEX "integration_connections_workspace_idx" ON "integration_connections" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_external_records_identity_unique" ON "integration_external_records" USING btree ("business_id","provider","entity_type","local_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_external_records_idempotency_unique" ON "integration_external_records" USING btree ("business_id","provider","idempotency_key");--> statement-breakpoint
CREATE INDEX "integration_external_records_business_provider_idx" ON "integration_external_records" USING btree ("business_id","provider");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_oauth_states_state_hash_unique" ON "integration_oauth_states" USING btree ("state_hash");--> statement-breakpoint
CREATE INDEX "integration_oauth_states_expires_idx" ON "integration_oauth_states" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_due_idx" ON "webhook_deliveries" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_business_created_idx" ON "webhook_deliveries" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "webhook_endpoints_business_active_idx" ON "webhook_endpoints" USING btree ("business_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_events_business_dedupe_unique" ON "webhook_events" USING btree ("business_id","dedupe_key") WHERE "webhook_events"."dedupe_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "webhook_events_business_created_idx" ON "webhook_events" USING btree ("business_id","created_at");