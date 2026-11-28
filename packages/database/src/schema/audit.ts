import {
  index,
  jsonb,
  pgTable,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, uuidPrimaryKey } from "./columns.js";
import { users } from "./identity.js";
import { businesses } from "./workspaces.js";

/**
 * Append-only audit history. Application code must never update or delete
 * audit rows. `business_id` and actor references become null if the parent is
 * removed so that the historical record is retained.
 */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id").references(() => businesses.id, {
      onDelete: "set null",
    }),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 100 }).notNull(),
    entityId: uuid("entity_id"),
    beforeData: jsonb("before_data").$type<Record<string, unknown>>(),
    afterData: jsonb("after_data").$type<Record<string, unknown>>(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    requestId: uuid("request_id"),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("audit_events_business_id_created_at_idx").on(
      table.businessId,
      table.createdAt
    ),
    index("audit_events_actor_user_id_created_at_idx").on(
      table.actorUserId,
      table.createdAt
    ),
    index("audit_events_entity_type_entity_id_idx").on(
      table.entityType,
      table.entityId
    ),
  ]
);

export type AuditEvent = typeof auditEvents.$inferSelect;
export type NewAuditEvent = typeof auditEvents.$inferInsert;
