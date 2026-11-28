import type { BusinessMembershipRole, WorkspaceRole } from "@pesarecon/shared";
import {
  boolean,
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
  (table) => [index("businesses_workspace_id_idx").on(table.workspaceId)]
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
