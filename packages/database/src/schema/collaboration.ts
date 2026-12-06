import type {
  DocumentCategory,
  DocumentRequestStatus,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationEventType,
} from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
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
  byteCountColumn,
  createdAtColumn,
  nullableTimestampColumn,
  updatedAtColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { customers } from "./customers.js";
import { users } from "./identity.js";
import { businesses } from "./workspaces.js";

/**
 * Scoped, expiring document requests. Only a SHA-256 token hash is stored; the
 * raw bearer token is shown once at creation. A request is intentionally
 * upload-only evidence collection and never exposes invoices, balances or other
 * business records through the public token.
 */
export const documentRequests = pgTable(
  "document_requests",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id"),
    title: varchar("title", { length: 200 }).notNull(),
    description: varchar("description", { length: 2_000 }),
    documentCategory: varchar("document_category", { length: 40 })
      .$type<DocumentCategory>()
      .notNull(),
    period: varchar("period", { length: 7 }),
    dueDate: date("due_date", { mode: "string" }),
    overdueNotifiedAt: nullableTimestampColumn("overdue_notified_at"),
    overdueNotificationLeaseAt: nullableTimestampColumn("overdue_notification_lease_at"),
    overdueNotificationAttempts: smallint("overdue_notification_attempts").notNull().default(0),
    allowedContentTypes: text("allowed_content_types").array().notNull(),
    maxFileSizeBytes: byteCountColumn("max_file_size_bytes"),
    maxUploads: smallint("max_uploads").notNull().default(5),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    status: varchar("status", { length: 20 })
      .$type<DocumentRequestStatus>()
      .notNull()
      .default("ACTIVE"),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    revokedAt: nullableTimestampColumn("revoked_at"),
    revokedBy: uuid("revoked_by").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("document_requests_business_id_id_unique").on(table.businessId, table.id),
    uniqueIndex("document_requests_token_hash_unique").on(table.tokenHash),
    foreignKey({
      name: "document_requests_business_customer_fk",
      columns: [table.businessId, table.customerId],
      foreignColumns: [customers.businessId, customers.id],
    }),
    check(
      "document_requests_title_check",
      sql`length(btrim(${table.title})) > 0 AND length(${table.title}) <= 200`
    ),
    check(
      "document_requests_status_check",
      sql`${table.status} IN ('ACTIVE','REVOKED','EXPIRED')`
    ),
    check(
      "document_requests_period_check",
      sql`${table.period} IS NULL OR ${table.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`
    ),
    check(
      "document_requests_max_size_check",
      sql`${table.maxFileSizeBytes} > 0 AND ${table.maxFileSizeBytes} <= 26214400`
    ),
    check("document_requests_overdue_attempts_check", sql`${table.overdueNotificationAttempts} >= 0 AND ${table.overdueNotificationAttempts} <= 20`),
    check(
      "document_requests_max_uploads_check",
      sql`${table.maxUploads} BETWEEN 1 AND 50`
    ),
    check(
      "document_requests_content_types_check",
      sql`cardinality(${table.allowedContentTypes}) > 0`
    ),
    index("document_requests_business_status_idx").on(
      table.businessId,
      table.status,
      table.dueDate
    ),
    index("document_requests_business_customer_idx").on(
      table.businessId,
      table.customerId
    ),
    index("document_requests_expires_at_idx").on(table.expiresAt),
  ]
);

/** Private uploaded evidence for a document request. Never publicly addressed. */
export const documentRequestFiles = pgTable(
  "document_request_files",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    documentRequestId: uuid("document_request_id").notNull(),
    storageKey: varchar("storage_key", { length: 200 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    contentType: varchar("content_type", { length: 100 }).notNull(),
    fileHash: varchar("file_hash", { length: 64 }).notNull(),
    sizeBytes: byteCountColumn("size_bytes"),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    uploadSource: varchar("upload_source", { length: 20 })
      .$type<"PORTAL" | "STAFF">()
      .notNull()
      .default("PORTAL"),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("document_request_files_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    uniqueIndex("document_request_files_storage_key_unique").on(table.storageKey),
    foreignKey({
      name: "document_request_files_business_request_fk",
      columns: [table.businessId, table.documentRequestId],
      foreignColumns: [documentRequests.businessId, documentRequests.id],
    }).onDelete("cascade"),
    check(
      "document_request_files_size_positive",
      sql`${table.sizeBytes} > 0`
    ),
    check(
      "document_request_files_content_type_check",
      sql`${table.contentType} IN ('application/pdf','image/jpeg','image/png','image/webp','text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel')`
    ),
    check(
      "document_request_files_source_check",
      sql`${table.uploadSource} IN ('PORTAL','STAFF')`
    ),
    index("document_request_files_business_request_created_idx").on(
      table.businessId,
      table.documentRequestId,
      table.createdAt
    ),
  ]
);

/**
 * Request-scoped event timeline used by both the authenticated management view
 * and the public portal status response. It deliberately contains no financial
 * data or other-client information.
 */
export const documentRequestEvents = pgTable(
  "document_request_events",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    documentRequestId: uuid("document_request_id").notNull(),
    eventType: varchar("event_type", { length: 40 }).notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    foreignKey({
      name: "document_request_events_business_request_fk",
      columns: [table.businessId, table.documentRequestId],
      foreignColumns: [documentRequests.businessId, documentRequests.id],
    }).onDelete("cascade"),
    check(
      "document_request_events_type_check",
      sql`${table.eventType} IN ('CREATED','REVOKED','EXPIRED','VIEWED','UPLOADED','DOWNLOADED')`
    ),
    index("document_request_events_business_request_created_idx").on(
      table.businessId,
      table.documentRequestId,
      table.createdAt
    ),
  ]
);

/**
 * Business/event notification preferences. WhatsApp is usable only when all of
 * consent, recipient, approved template name/language and server credentials
 * are present. Email is recorded but no email provider is configured.
 */
export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    eventType: varchar("event_type", { length: 60 })
      .$type<NotificationEventType>()
      .notNull(),
    emailEnabled: boolean("email_enabled").notNull().default(false),
    whatsappEnabled: boolean("whatsapp_enabled").notNull().default(false),
    whatsappRecipientPhone: varchar("whatsapp_recipient_phone", { length: 32 }),
    whatsappConsentAt: nullableTimestampColumn("whatsapp_consent_at"),
    whatsappTemplateName: varchar("whatsapp_template_name", { length: 100 }),
    whatsappTemplateLanguage: varchar("whatsapp_template_language", { length: 20 }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("notification_preferences_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    uniqueIndex("notification_preferences_business_event_unique").on(
      table.businessId,
      table.eventType
    ),
    check(
      "notification_preferences_event_check",
      sql`${table.eventType} IN ('RECONCILIATION_COMPLETED','EXCEPTION_CREATED','EXCEPTION_ASSIGNED','DOCUMENT_REQUEST_CREATED','DOCUMENT_REQUEST_OVERDUE')`
    ),
    check(
      "notification_preferences_consent_check",
      sql`${table.whatsappEnabled} = false OR (${table.whatsappRecipientPhone} IS NOT NULL AND ${table.whatsappConsentAt} IS NOT NULL AND ${table.whatsappTemplateName} IS NOT NULL AND ${table.whatsappTemplateLanguage} IS NOT NULL)`
    ),
    index("notification_preferences_business_idx").on(table.businessId),
  ]
);

/**
 * Delivery ledger. A provider 2xx is `ACCEPTED`; delivery/read states only come
 * from a verified provider status webhook. Failure reasons are recorded without
 * storing message bodies or credentials.
 */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    eventType: varchar("event_type", { length: 60 })
      .$type<NotificationEventType>()
      .notNull(),
    channel: varchar("channel", { length: 20 })
      .$type<NotificationChannel>()
      .notNull(),
    status: varchar("status", { length: 20 })
      .$type<NotificationDeliveryStatus>()
      .notNull()
      .default("QUEUED"),
    recipientMasked: varchar("recipient_masked", { length: 60 }),
    providerMessageId: varchar("provider_message_id", { length: 200 }),
    providerStatus: varchar("provider_status", { length: 40 }),
    errorCode: varchar("error_code", { length: 40 }),
    errorMessage: varchar("error_message", { length: 300 }),
    payloadSummary: jsonb("payload_summary").$type<Record<string, unknown>>(),
    attempts: smallint("attempts").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("notification_deliveries_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    check(
      "notification_deliveries_channel_check",
      sql`${table.channel} IN ('EMAIL','WHATSAPP')`
    ),
    check(
      "notification_deliveries_status_check",
      sql`${table.status} IN ('QUEUED','ACCEPTED','SENT','DELIVERED','READ','FAILED','SKIPPED')`
    ),
    index("notification_deliveries_business_created_idx").on(
      table.businessId,
      table.createdAt
    ),
    index("notification_deliveries_provider_message_idx").on(
      table.providerMessageId
    ),
  ]
);

export type DocumentRequest = typeof documentRequests.$inferSelect;
export type NewDocumentRequest = typeof documentRequests.$inferInsert;
export type DocumentRequestFile = typeof documentRequestFiles.$inferSelect;
export type NewDocumentRequestFile = typeof documentRequestFiles.$inferInsert;
export type DocumentRequestEvent = typeof documentRequestEvents.$inferSelect;
export type NotificationPreference = typeof notificationPreferences.$inferSelect;
export type NotificationDelivery = typeof notificationDeliveries.$inferSelect;
