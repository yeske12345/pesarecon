import type { ExpenseStatus, RecurringExpenseCadence } from "@ujumu/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  smallint,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  byteCountColumn,
  createdAtColumn,
  moneyMinorColumn,
  updatedAtColumn,
  uuidPrimaryKey,
} from "./columns.js";
import { users } from "./identity.js";
import { businesses } from "./workspaces.js";

/**
 * Business-scoped expense categories. Default categories are seeded once per
 * business and cannot be renamed or deactivated through the API, so historical
 * expenses and budgets keep a stable meaning.
 */
export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 100 }).notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("expense_categories_business_id_id_unique").on(table.businessId, table.id),
    uniqueIndex("expense_categories_business_name_unique").on(
      table.businessId,
      sql`lower(btrim(${table.name}))`
    ),
    check(
      "expense_categories_name_check",
      sql`length(btrim(${table.name})) > 0 AND length(${table.name}) <= 100`
    ),
    index("expense_categories_business_active_idx").on(
      table.businessId,
      table.isActive
    ),
  ]
);

/**
 * Reusable recurring expense schedules. Generation is an explicit user action;
 * no worker posts expenses automatically. `anchor_day` preserves the intended
 * day-of-month so month-end occurrences do not drift after short months.
 */
export const recurringExpenseTemplates = pgTable(
  "recurring_expense_templates",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").notNull(),
    supplier: varchar("supplier", { length: 255 }),
    description: varchar("description", { length: 1_000 }).notNull(),
    amountMinor: moneyMinorColumn("amount_minor"),
    currency: char("currency", { length: 3 }).notNull().default("KES"),
    cadence: varchar("cadence", { length: 20 })
      .$type<RecurringExpenseCadence>()
      .notNull(),
    nextOccurrenceDate: date("next_occurrence_date", { mode: "string" }).notNull(),
    anchorDay: smallint("anchor_day").notNull(),
    endDate: date("end_date", { mode: "string" }),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("recurring_expense_templates_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    foreignKey({
      name: "recurring_expense_templates_business_category_fk",
      columns: [table.businessId, table.categoryId],
      foreignColumns: [expenseCategories.businessId, expenseCategories.id],
    }),
    check(
      "recurring_expense_templates_amount_positive",
      sql`${table.amountMinor} > 0`
    ),
    check(
      "recurring_expense_templates_currency_check",
      sql`${table.currency} = 'KES'`
    ),
    check(
      "recurring_expense_templates_cadence_check",
      sql`${table.cadence} IN ('WEEKLY','MONTHLY','QUARTERLY','ANNUAL')`
    ),
    check(
      "recurring_expense_templates_anchor_day_check",
      sql`${table.anchorDay} BETWEEN 1 AND 31`
    ),
    index("recurring_expense_templates_business_active_next_idx").on(
      table.businessId,
      table.isActive,
      table.nextOccurrenceDate
    ),
  ]
);

/**
 * Expense register. Amounts are positive KES minor units. `PLANNED` records an
 * expected bill; `RECORDED` and `PAID` are actual spend; `VOID` is excluded from
 * all spend and cash-flow calculations. A generated recurring draft carries the
 * template/occurrence identity, and the unique index guarantees one expense per
 * template occurrence even if a request is retried.
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").notNull(),
    recurringTemplateId: uuid("recurring_template_id"),
    occurrenceDate: date("occurrence_date", { mode: "string" }),
    supplier: varchar("supplier", { length: 255 }),
    description: varchar("description", { length: 1_000 }).notNull(),
    expenseDate: date("expense_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    amountMinor: moneyMinorColumn("amount_minor"),
    currency: char("currency", { length: 3 }).notNull().default("KES"),
    status: varchar("status", { length: 20 }).$type<ExpenseStatus>().notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("expenses_business_id_id_unique").on(table.businessId, table.id),
    foreignKey({
      name: "expenses_business_category_fk",
      columns: [table.businessId, table.categoryId],
      foreignColumns: [expenseCategories.businessId, expenseCategories.id],
    }),
    foreignKey({
      name: "expenses_business_template_fk",
      columns: [table.businessId, table.recurringTemplateId],
      foreignColumns: [
        recurringExpenseTemplates.businessId,
        recurringExpenseTemplates.id,
      ],
    }),
    check("expenses_amount_minor_positive", sql`${table.amountMinor} > 0`),
    check("expenses_currency_check", sql`${table.currency} = 'KES'`),
    check(
      "expenses_status_check",
      sql`${table.status} IN ('PLANNED','RECORDED','PAID','VOID')`
    ),
    check(
      "expenses_template_occurrence_check",
      sql`(${table.recurringTemplateId} IS NULL AND ${table.occurrenceDate} IS NULL) OR (${table.recurringTemplateId} IS NOT NULL AND ${table.occurrenceDate} IS NOT NULL)`
    ),
    uniqueIndex("expenses_template_occurrence_unique")
      .on(table.businessId, table.recurringTemplateId, table.occurrenceDate)
      .where(sql`${table.recurringTemplateId} IS NOT NULL`),
    index("expenses_business_status_expense_date_idx").on(
      table.businessId,
      table.status,
      table.expenseDate
    ),
    index("expenses_business_due_date_idx").on(table.businessId, table.dueDate),
    index("expenses_business_category_idx").on(table.businessId, table.categoryId),
    index("expenses_business_template_idx").on(
      table.businessId,
      table.recurringTemplateId
    ),
  ]
);

/** Private receipt metadata. Stored files never expose a filesystem path. */
export const expenseAttachments = pgTable(
  "expense_attachments",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    expenseId: uuid("expense_id").notNull(),
    storageKey: varchar("storage_key", { length: 200 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    contentType: varchar("content_type", { length: 100 }).notNull(),
    fileHash: varchar("file_hash", { length: 64 }).notNull(),
    sizeBytes: byteCountColumn("size_bytes"),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    unique("expense_attachments_business_id_id_unique").on(
      table.businessId,
      table.id
    ),
    uniqueIndex("expense_attachments_storage_key_unique").on(table.storageKey),
    foreignKey({
      name: "expense_attachments_business_expense_fk",
      columns: [table.businessId, table.expenseId],
      foreignColumns: [expenses.businessId, expenses.id],
    }).onDelete("cascade"),
    uniqueIndex("expense_attachments_expense_hash_unique").on(
      table.businessId,
      table.expenseId,
      table.fileHash
    ),
    check(
      "expense_attachments_content_type_check",
      sql`${table.contentType} IN ('application/pdf','image/jpeg','image/png','image/webp')`
    ),
    check(
      "expense_attachments_size_positive",
      sql`${table.sizeBytes} > 0`
    ),
    index("expense_attachments_business_expense_idx").on(
      table.businessId,
      table.expenseId,
      table.createdAt
    ),
  ]
);

/** One positive KES budget amount per business/category/calendar month. */
export const monthlyBudgets = pgTable(
  "monthly_budgets",
  {
    id: uuidPrimaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    amountMinor: moneyMinorColumn("amount_minor"),
    currency: char("currency", { length: 3 }).notNull().default("KES"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    unique("monthly_budgets_business_id_id_unique").on(table.businessId, table.id),
    unique("monthly_budgets_business_category_period_unique").on(
      table.businessId,
      table.categoryId,
      table.period
    ),
    foreignKey({
      name: "monthly_budgets_business_category_fk",
      columns: [table.businessId, table.categoryId],
      foreignColumns: [expenseCategories.businessId, expenseCategories.id],
    }),
    check("monthly_budgets_amount_positive", sql`${table.amountMinor} > 0`),
    check("monthly_budgets_currency_check", sql`${table.currency} = 'KES'`),
    check(
      "monthly_budgets_period_check",
      sql`${table.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`
    ),
    index("monthly_budgets_business_period_idx").on(table.businessId, table.period),
  ]
);

export type ExpenseCategory = typeof expenseCategories.$inferSelect;
export type NewExpenseCategory = typeof expenseCategories.$inferInsert;
export type RecurringExpenseTemplate = typeof recurringExpenseTemplates.$inferSelect;
export type NewRecurringExpenseTemplate =
  typeof recurringExpenseTemplates.$inferInsert;
export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;
export type ExpenseAttachment = typeof expenseAttachments.$inferSelect;
export type NewExpenseAttachment = typeof expenseAttachments.$inferInsert;
export type MonthlyBudget = typeof monthlyBudgets.$inferSelect;
export type NewMonthlyBudget = typeof monthlyBudgets.$inferInsert;
