import { sql } from "drizzle-orm";
import type { BusinessMembershipRole, WorkspaceRole } from "@ujumu/shared";
import {
  boolean,
  check,
  text,
  timestamp,
  uuid as uuidType,
  char,
  index,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
import { users } from "./identity.js";

export const workspaces = pgTable("workspaces", {
  id: uuidPrimaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
});

/**
 * Workspace-level identity applied to generated PDF reports. Logo URLs are
 * deliberately not stored: rendering must never fetch a user-supplied remote
 * image (SSRF), and there is no workspace logo storage in this release.
 */
export const workspaceReportBranding = pgTable(
  "workspace_report_branding",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    practiceName: varchar("practice_name", { length: 120 }).notNull(),
    accentColor: varchar("accent_color", { length: 7 }).notNull().default("#123D4A"),
    footerNote: varchar("footer_note", { length: 200 }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    uniqueIndex("workspace_report_branding_workspace_id_unique").on(table.workspaceId),
    index("workspace_report_branding_updated_by_idx").on(table.updatedBy),
    check(
      "workspace_report_branding_accent_color_check",
      sql`${table.accentColor} ~ '^#[0-9A-Fa-f]{6}$'`
    ),
  ]
);

export const workspaceMemberships = pgTable(
  "workspace_memberships",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 30 }).$type<WorkspaceRole>().notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    uniqueIndex("workspace_memberships_workspace_id_user_id_unique").on(
      table.workspaceId,
      table.userId
    ),
  ]
);


export const workspaceInvitations = pgTable("workspace_invitations", {
  id: uuidPrimaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  email: varchar("email", { length: 255 }).notNull(),
  workspaceRole: varchar("workspace_role", { length: 30 }).notNull(),
  businessRole: varchar("business_role", { length: 30 }),
  businessIds: uuidType("business_ids").array().notNull().default([]),
  tokenHash: text("token_hash").notNull(),
  invitedBy: uuid("invited_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAtColumn(),
}, (table) => [
  uniqueIndex("workspace_invitations_token_hash_unique").on(table.tokenHash),
  index("workspace_invitations_workspace_created_idx").on(table.workspaceId, table.createdAt),
  index("workspace_invitations_email_idx").on(table.email),
  uniqueIndex("workspace_invitations_pending_unique").on(table.workspaceId, table.email).where(sql`accepted_at IS NULL AND revoked_at IS NULL`),
]);

export const businesses = pgTable(
  "businesses",
  {
    id: uuidPrimaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 255 }).notNull(),
    businessType: varchar("business_type", { length: 100 }),
    registrationNumber: varchar("registration_number", { length: 100 }),
    currency: char("currency", { length: 3 }).notNull().default("KES"),
    timezone: varchar("timezone", { length: 100 }).notNull().default("Africa/Nairobi"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [uniqueIndex("businesses_workspace_id_id_unique").on(table.workspaceId, table.id), index("businesses_workspace_id_idx").on(table.workspaceId)]
);

export const businessMemberships = pgTable(
  "business_memberships",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 30 }).$type<BusinessMembershipRole>().notNull(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    uniqueIndex("business_memberships_business_id_user_id_unique").on(
      table.businessId,
      table.userId
    ),
  ]
);

export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
export type WorkspaceMembership = typeof workspaceMemberships.$inferSelect;
export type NewWorkspaceMembership = typeof workspaceMemberships.$inferInsert;
export type Business = typeof businesses.$inferSelect;
export type NewBusiness = typeof businesses.$inferInsert;
export type BusinessMembership = typeof businessMemberships.$inferSelect;
export type NewBusinessMembership = typeof businessMemberships.$inferInsert;

export type WorkspaceInvitation = typeof workspaceInvitations.$inferSelect;
export type NewWorkspaceInvitation = typeof workspaceInvitations.$inferInsert;
