import { sql } from "drizzle-orm";
import {
  boolean, check, date, foreignKey, index, integer, pgTable, smallint,
  text, unique, uniqueIndex, uuid, varchar,
} from "drizzle-orm/pg-core";
import { createdAtColumn, nullableTimestampColumn, updatedAtColumn, uuidPrimaryKey } from "./columns.js";
import { users } from "./identity.js";
import { businesses, workspaces } from "./workspaces.js";

export const closeTemplates = pgTable("close_templates", {
  id: uuidPrimaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  description: varchar("description", { length: 1000 }),
  templateType: varchar("template_type", { length: 30 }).notNull().default("CUSTOM"),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
}, (table) => [
  unique("close_templates_workspace_id_id_unique").on(table.workspaceId, table.id),
  uniqueIndex("close_templates_workspace_name_unique").on(table.workspaceId, sql.raw("lower(btrim(name))")),
  check("close_templates_type_check", sql.raw("template_type = 'CUSTOM'")),
  check("close_templates_name_check", sql.raw("length(btrim(name)) BETWEEN 2 AND 120")),
  index("close_templates_workspace_active_idx").on(table.workspaceId, table.isActive),
]);

export const closeTemplateTasks = pgTable("close_template_tasks", {
  id: uuidPrimaryKey(),
  workspaceId: uuid("workspace_id").notNull(),
  templateId: uuid("template_id").notNull(),
  title: varchar("title", { length: 180 }).notNull(),
  instructions: text("instructions"),
  category: varchar("category", { length: 30 }).notNull().default("GENERAL"),
  priority: varchar("priority", { length: 16 }).notNull().default("NORMAL"),
  isRequired: boolean("is_required").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  dueDay: smallint("due_day"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
}, (table) => [
  unique("close_template_tasks_workspace_template_id_id_unique").on(table.workspaceId, table.templateId, table.id),
  foreignKey({ name: "close_template_tasks_workspace_template_fk", columns: [table.workspaceId, table.templateId], foreignColumns: [closeTemplates.workspaceId, closeTemplates.id] }),
  check("close_template_tasks_category_check", sql.raw("category IN ('MPESA','BANK','ETIMS','RECEIVABLES','EXPENSES','DOCUMENTS','TAX','REVIEW','GENERAL')")),
  check("close_template_tasks_priority_check", sql.raw("priority IN ('LOW','NORMAL','HIGH','URGENT')")),
  check("close_template_tasks_due_day_check", sql.raw("due_day IS NULL OR due_day BETWEEN 1 AND 31")),
  check("close_template_tasks_title_check", sql.raw("length(btrim(title)) BETWEEN 2 AND 180")),
  index("close_template_tasks_template_order_idx").on(table.templateId, table.sortOrder),
]);

export const closePeriodTasks = pgTable("close_period_tasks", {
  id: uuidPrimaryKey(),
  workspaceId: uuid("workspace_id").notNull(),
  businessId: uuid("business_id").notNull(),
  period: varchar("period", { length: 7 }).notNull(),
  sourceKey: varchar("source_key", { length: 180 }).notNull(),
  templateId: uuid("template_id"),
  templateTaskId: uuid("template_task_id"),
  title: varchar("title", { length: 180 }).notNull(),
  instructions: text("instructions"),
  category: varchar("category", { length: 30 }).notNull().default("GENERAL"),
  priority: varchar("priority", { length: 16 }).notNull().default("NORMAL"),
  isRequired: boolean("is_required").notNull().default(true),
  status: varchar("status", { length: 20 }).notNull().default("TODO"),
  dueDate: date("due_date", { mode: "string" }),
  assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
  notes: text("notes"),
  completedBy: uuid("completed_by").references(() => users.id, { onDelete: "set null" }),
  completedAt: nullableTimestampColumn("completed_at"),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  updatedBy: uuid("updated_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
}, (table) => [
  unique("close_period_tasks_business_id_id_unique").on(table.businessId, table.id),
  uniqueIndex("close_period_tasks_business_period_source_unique").on(table.businessId, table.period, table.sourceKey),
  foreignKey({ name: "close_period_tasks_workspace_business_fk", columns: [table.workspaceId, table.businessId], foreignColumns: [businesses.workspaceId, businesses.id] }),
  foreignKey({ name: "close_period_tasks_workspace_template_fk", columns: [table.workspaceId, table.templateId], foreignColumns: [closeTemplates.workspaceId, closeTemplates.id] }),
  foreignKey({ name: "close_period_tasks_workspace_template_task_fk", columns: [table.workspaceId, table.templateId, table.templateTaskId], foreignColumns: [closeTemplateTasks.workspaceId, closeTemplateTasks.templateId, closeTemplateTasks.id] }),
  check("close_period_tasks_period_check", sql.raw("period ~ '^\\d{4}-(0[1-9]|1[0-2])$'")),
  check("close_period_tasks_category_check", sql.raw("category IN ('MPESA','BANK','ETIMS','RECEIVABLES','EXPENSES','DOCUMENTS','TAX','REVIEW','GENERAL')")),
  check("close_period_tasks_priority_check", sql.raw("priority IN ('LOW','NORMAL','HIGH','URGENT')")),
  check("close_period_tasks_status_check", sql.raw("status IN ('TODO','IN_PROGRESS','BLOCKED','COMPLETED')")),
  check("close_period_tasks_title_check", sql.raw("length(btrim(title)) BETWEEN 2 AND 180")),
  index("close_period_tasks_business_period_idx").on(table.businessId, table.period),
  index("close_period_tasks_workspace_period_idx").on(table.workspaceId, table.period),
  index("close_period_tasks_assignee_due_idx").on(table.assignedTo, table.dueDate),
  index("close_period_tasks_business_status_idx").on(table.businessId, table.status, table.dueDate),
]);

export type CloseTemplate = typeof closeTemplates.$inferSelect;
export type NewCloseTemplate = typeof closeTemplates.$inferInsert;
export type CloseTemplateTask = typeof closeTemplateTasks.$inferSelect;
export type NewCloseTemplateTask = typeof closeTemplateTasks.$inferInsert;
export type ClosePeriodTask = typeof closePeriodTasks.$inferSelect;
export type NewClosePeriodTask = typeof closePeriodTasks.$inferInsert;
