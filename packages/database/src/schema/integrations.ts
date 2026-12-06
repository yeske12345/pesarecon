import type {
  AccountingProvider,
  ApiKeyStatus,
  IntegrationConnectionStatus,
  WebhookDeliveryStatus,
} from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  createdAtColumn,
  nullableTimestampColumn,
  updatedAtColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { businesses, workspaces } from "./workspaces.js";

/** Workspace-owned API credentials. Only a hash of the secret is persisted. */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    keyPrefix: varchar("key_prefix", { length: 16 }).notNull(),
    lastFour: varchar("last_four", { length: 4 }).notNull(),
    secretHash: varchar("secret_hash", { length: 64 }).notNull(),
    scopes: text("scopes").array().notNull(),
    status: varchar("status", { length: 20 })
      .$type<ApiKeyStatus>()
      .notNull()
      .default("ACTIVE"),
    expiresAt: nullableTimestampColumn("expires_at"),
    lastUsedAt: nullableTimestampColumn("last_used_at"),
    revokedAt: nullableTimestampColumn("revoked_at"),
    revokedBy: uuid("revoked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("api_keys_workspace_id_id_unique").on(table.workspaceId, table.id),
    uniqueIndex("api_keys_secret_hash_unique").on(table.secretHash),
    check(
      "api_keys_status_check",
      sql`${table.status} IN ('ACTIVE','REVOKED')`
    ),
    check("api_keys_scopes_check", sql`cardinality(${table.scopes}) > 0`),
    check(
      "api_keys_prefix_check",
      sql`length(${table.keyPrefix}) BETWEEN 4 AND 16`
    ),
    index("api_keys_workspace_status_idx").on(table.workspaceId, table.status),
  ]
);

/** Explicit business allow-list for an API key, enforced with a composite FK. */
export const apiKeyBusinesses = pgTable(
  "api_key_businesses",
  {
    apiKeyId: uuid("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("api_key_businesses_api_key_id_business_id_unique").on(
      table.apiKeyId,
      table.businessId
    ),
    foreignKey({
      name: "api_key_businesses_key_workspace_fk",
      columns: [table.workspaceId, table.apiKeyId],
      foreignColumns: [apiKeys.workspaceId, apiKeys.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "api_key_businesses_business_workspace_fk",
      columns: [table.workspaceId, table.businessId],
      foreignColumns: [businesses.workspaceId, businesses.id],
    }).onDelete("cascade"),
    index("api_key_businesses_business_idx").on(table.businessId),
  ]
);

/**
 * Business-scoped webhook endpoint. The signing secret is stored encrypted
 * because HMAC verification requires the original value; it is shown once.
 */
export const webhookEndpoints = pgTable(
  "webhook_endpoints",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    url: text("url").notNull(),
    description: varchar("description", { length: 200 }),
    secretEncrypted: text("secret_encrypted").notNull(),
    events: text("events").array().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("webhook_endpoints_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    check(
      "webhook_endpoints_https_check",
      sql`${table.url} LIKE 'https://%' OR ${table.url} LIKE 'http://localhost%' OR ${table.url} LIKE 'http://127.0.0.1%'`
    ),
    check("webhook_endpoints_events_check", sql`cardinality(${table.events}) > 0`),
    index("webhook_endpoints_business_active_idx").on(
      table.businessId,
      table.isActive
    ),
  ]
);

/**
 * Durable event outbox. A row is written transactionally with the producing
 * business action; deliveries are fanned out to subscribed endpoints.
 */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    eventType: varchar("event_type", { length: 60 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    dedupeKey: varchar("dedupe_key", { length: 200 }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("webhook_events_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    uniqueIndex("webhook_events_business_dedupe_unique")
      .on(table.businessId, table.dedupeKey)
      .where(sql`${table.dedupeKey} IS NOT NULL`),
    check(
      "webhook_events_payload_check",
      sql`jsonb_typeof(${table.payload}) = 'object'`
    ),
    index("webhook_events_business_created_idx").on(
      table.businessId,
      table.createdAt
    ),
  ]
);

/** Per-endpoint delivery attempt with lease, bounded retry and idempotency. */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    webhookEventId: uuid("webhook_event_id").notNull(),
    endpointId: uuid("endpoint_id").notNull(),
    status: varchar("status", { length: 20 })
      .$type<WebhookDeliveryStatus>()
      .notNull()
      .default("PENDING"),
    attempts: smallint("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lockedAt: nullableTimestampColumn("locked_at"),
    lockedBy: varchar("locked_by", { length: 100 }),
    lastAttemptAt: nullableTimestampColumn("last_attempt_at"),
    responseStatus: integer("response_status"),
    errorCode: varchar("error_code", { length: 60 }),
    durationMs: integer("duration_ms"),
    deliveredAt: nullableTimestampColumn("delivered_at"),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("webhook_deliveries_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    foreignKey({
      name: "webhook_deliveries_business_event_fk",
      columns: [table.businessId, table.webhookEventId],
      foreignColumns: [webhookEvents.businessId, webhookEvents.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "webhook_deliveries_business_endpoint_fk",
      columns: [table.businessId, table.endpointId],
      foreignColumns: [webhookEndpoints.businessId, webhookEndpoints.id],
    }).onDelete("cascade"),
    check(
      "webhook_deliveries_status_check",
      sql`${table.status} IN ('PENDING','DELIVERING','DELIVERED','FAILED')`
    ),
    check(
      "webhook_deliveries_attempts_check",
      sql`${table.attempts} >= 0 AND ${table.attempts} <= 50`
    ),
    index("webhook_deliveries_due_idx").on(table.status, table.nextAttemptAt),
    index("webhook_deliveries_business_created_idx").on(
      table.businessId,
      table.createdAt
    ),
  ]
);

/**
 * Provider-neutral accounting connection. OAuth tokens are AES-256-GCM
 * encrypted at rest. No token is ever returned by the API.
 */
export const integrationConnections = pgTable(
  "integration_connections",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    provider: varchar("provider", { length: 40 })
      .$type<AccountingProvider>()
      .notNull(),
    status: varchar("status", { length: 20 })
      .$type<IntegrationConnectionStatus>()
      .notNull()
      .default("DISCONNECTED"),
    externalTenantId: varchar("external_tenant_id", { length: 200 }),
    accessTokenEncrypted: text("access_token_encrypted"),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    tokenExpiresAt: nullableTimestampColumn("token_expires_at"),
    scopes: text("scopes").array().notNull(),
    providerMetadata: jsonb("provider_metadata").$type<Record<string, unknown>>().notNull().default({}),
    lastSyncedAt: nullableTimestampColumn("last_synced_at"),
    connectedBy: uuid("connected_by").references(() => users.id, {
      onDelete: "set null",
    }),
    disconnectedAt: nullableTimestampColumn("disconnected_at"),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("integration_connections_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    uniqueIndex("integration_connections_business_provider_unique").on(
      table.businessId,
      table.provider
    ),
    foreignKey({
      name: "integration_connections_business_workspace_fk",
      columns: [table.workspaceId, table.businessId],
      foreignColumns: [businesses.workspaceId, businesses.id],
    }).onDelete("cascade"),
    check(
      "integration_connections_provider_check",
      sql`${table.provider} IN ('QUICKBOOKS_ONLINE','XERO','SAGE_ACCOUNTING','ZOHO_BOOKS')`
    ),
    check(
      "integration_connections_status_check",
      sql`${table.status} IN ('CONNECTED','DISCONNECTED','ERROR')`
    ),
    index("integration_connections_workspace_idx").on(table.workspaceId),
  ]
);

/** One-use OAuth state with encrypted PKCE verifier and exact redirect URI. */
export const integrationOauthStates = pgTable(
  "integration_oauth_states",
  {
    id: uuidPrimaryKey(),
    stateHash: varchar("state_hash", { length: 64 }).notNull(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 40 })
      .$type<AccountingProvider>()
      .notNull(),
    redirectUri: text("redirect_uri").notNull(),
    codeVerifierEncrypted: text("code_verifier_encrypted"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    consumedAt: nullableTimestampColumn("consumed_at"),
    createdAt: createdAtColumn(),
  },
  (table) => [
    foreignKey({
      name: "integration_oauth_states_business_workspace_fk",
      columns: [table.workspaceId, table.businessId],
      foreignColumns: [businesses.workspaceId, businesses.id],
    }).onDelete("cascade"),
    uniqueIndex("integration_oauth_states_state_hash_unique").on(table.stateHash),
    check(
      "integration_oauth_states_provider_check",
      sql`${table.provider} IN ('QUICKBOOKS_ONLINE','XERO','SAGE_ACCOUNTING','ZOHO_BOOKS')`
    ),
    index("integration_oauth_states_expires_idx").on(table.expiresAt),
  ]
);

/** Local-to-external identity map for idempotent one-way pushes. */
export const integrationExternalRecords = pgTable(
  "integration_external_records",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    provider: varchar("provider", { length: 40 })
      .$type<AccountingProvider>()
      .notNull(),
    entityType: varchar("entity_type", { length: 20 }).notNull(),
    localId: uuid("local_id").notNull(),
    externalId: varchar("external_id", { length: 200 }),
    idempotencyKey: varchar("idempotency_key", { length: 200 }).notNull(),
    syncStatus: varchar("sync_status", { length: 20 }).notNull().default("PENDING"),
    lastPushedAt: nullableTimestampColumn("last_pushed_at"),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    uniqueIndex("integration_external_records_identity_unique").on(
      table.businessId,
      table.provider,
      table.entityType,
      table.localId
    ),
    uniqueIndex("integration_external_records_idempotency_unique").on(
      table.businessId,
      table.provider,
      table.idempotencyKey
    ),
    check(
      "integration_external_records_provider_check",
      sql`${table.provider} IN ('QUICKBOOKS_ONLINE','XERO','SAGE_ACCOUNTING','ZOHO_BOOKS')`
    ),
    check(
      "integration_external_records_entity_check",
      sql`${table.entityType} IN ('INVOICE','EXPENSE','PAYMENT')`
    ),
    check(
      "integration_external_records_status_check",
      sql`${table.syncStatus} IN ('PENDING','PUSHED','FAILED','BLOCKED')`
    ),
    index("integration_external_records_business_provider_idx").on(
      table.businessId,
      table.provider
    ),
  ]
);

export type ApiKey = typeof apiKeys.$inferSelect;
export type ApiKeyBusiness = typeof apiKeyBusinesses.$inferSelect;
export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;
export type IntegrationConnection = typeof integrationConnections.$inferSelect;
export type IntegrationOauthState = typeof integrationOauthStates.$inferSelect;
export type IntegrationExternalRecord = typeof integrationExternalRecords.$inferSelect;
