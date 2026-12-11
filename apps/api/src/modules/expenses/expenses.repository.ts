import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import {
  DEFAULT_EXPENSE_CATEGORY_NAMES,
  advanceOccurrenceDate,
  canTransitionExpense,
  currentMonthInTimeZone,
  localDateInTimeZone,
} from "./expenses.domain.js";
import type {
  AddAttachmentInput,
  BudgetPeriodSource,
  BudgetRowRecord,
  CashFlowSource,
  ChangeExpenseStatusInput,
  CreateExpenseInput,
  CreateTemplateInput,
  DeleteBudgetInput,
  ExpenseAccess,
  ExpenseAttachmentStorageRecord,
  ExpenseAttachmentSummary,
  ExpenseCategoryRecord,
  ExpenseFilters,
  ExpenseListResult,
  ExpenseRecord,
  ExpensesRepository,
  GenerateDraftInput,
  GenerateDraftResult,
  RecurringExpenseTemplateRecord,
  UpdateExpenseInput,
  UpdateTemplateInput,
  UpsertBudgetInput,
} from "./expenses.service.js";

interface AccessRow {
  id: string;
  currency: string;
  timezone: string;
  canWrite: boolean;
}

interface RawAttachment extends Omit<ExpenseAttachmentSummary, "createdAt"> {
  createdAt: Date | string;
}

interface RawExpense extends Omit<ExpenseRecord, "createdAt" | "updatedAt" | "attachments"> {
  createdAt: Date | string;
  updatedAt: Date | string;
  attachments: RawAttachment[] | null;
}

interface RawTemplate
  extends Omit<RecurringExpenseTemplateRecord, "createdAt" | "updatedAt"> {
  createdAt: Date | string;
  updatedAt: Date | string;
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function asAccess(row: AccessRow): ExpenseAccess {
  return {
    id: row.id,
    currency: row.currency,
    timezone: row.timezone,
    canWrite: row.canWrite,
  };
}

function mapAttachment(row: RawAttachment): ExpenseAttachmentSummary {
  return { ...row, createdAt: asDate(row.createdAt) };
}

function mapExpense(row: RawExpense): ExpenseRecord {
  return {
    ...row,
    createdAt: asDate(row.createdAt),
    updatedAt: asDate(row.updatedAt),
    attachments: (row.attachments ?? []).map(mapAttachment),
  };
}

function mapTemplate(row: RawTemplate): RecurringExpenseTemplateRecord {
  return {
    ...row,
    createdAt: asDate(row.createdAt),
    updatedAt: asDate(row.updatedAt),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

const EXPENSE_COLUMNS = `
  e.id, e.business_id AS "businessId", e.category_id AS "categoryId",
  c.name AS "categoryName", e.supplier, e.description,
  e.expense_date::text AS "expenseDate", e.due_date::text AS "dueDate",
  e.amount_minor::text AS "amountMinor", e.currency, e.status,
  e.recurring_template_id AS "recurringTemplateId",
  e.occurrence_date::text AS "occurrenceDate",
  e.created_by AS "createdBy", e.updated_by AS "updatedBy",
  e.created_at AS "createdAt", e.updated_at AS "updatedAt",
  COALESCE(att.items, '[]'::jsonb) AS attachments
`;

const EXPENSE_FROM = `
  FROM expenses e
  INNER JOIN expense_categories c ON c.business_id = e.business_id AND c.id = e.category_id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
      'id', a.id, 'businessId', a.business_id, 'expenseId', a.expense_id,
      'fileName', a.original_filename, 'contentType', a.content_type,
      'sizeBytes', a.size_bytes, 'uploadedBy', a.uploaded_by, 'createdAt', a.created_at
    ) ORDER BY a.created_at, a.id) AS items
    FROM expense_attachments a
    WHERE a.business_id = e.business_id AND a.expense_id = e.id
  ) att ON TRUE
`;

const TEMPLATE_COLUMNS = `
  t.id, t.business_id AS "businessId", t.category_id AS "categoryId",
  c.name AS "categoryName", t.supplier, t.description,
  t.amount_minor::text AS "amountMinor", t.currency, t.cadence,
  t.next_occurrence_date::text AS "nextOccurrenceDate", t.anchor_day AS "anchorDay",
  t.end_date::text AS "endDate", t.is_active AS "isActive",
  t.created_by AS "createdBy", t.updated_by AS "updatedBy",
  t.created_at AS "createdAt", t.updated_at AS "updatedAt"
`;

const ATTACHMENT_COLUMNS = `
  a.id, a.business_id AS "businessId", a.expense_id AS "expenseId",
  a.original_filename AS "fileName", a.content_type AS "contentType",
  a.size_bytes AS "sizeBytes", a.uploaded_by AS "uploadedBy",
  a.created_at AS "createdAt", a.storage_key AS "storageKey", a.file_hash AS "fileHash"
`;

const ATTACHMENT_RETURNING_COLUMNS = `
  id, business_id AS "businessId", expense_id AS "expenseId",
  original_filename AS "fileName", content_type AS "contentType",
  size_bytes AS "sizeBytes", uploaded_by AS "uploadedBy",
  created_at AS "createdAt", storage_key AS "storageKey", file_hash AS "fileHash"
`;

export function createPostgresExpensesRepository(
  database: DatabaseClient
): ExpensesRepository {
  const { sql } = database;

  async function loadAccess(
    executor: SqlExecutor,
    businessId: string,
    userId: string,
    requireWrite: boolean
  ): Promise<AccessRow | null> {
    const [row] = await executor<AccessRow[]>`
      SELECT b.id, b.currency, b.timezone,
        CASE WHEN wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')
          THEN true ELSE false END AS "canWrite"
      FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true
        AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
      LIMIT 1
    `;
    if (!row || (requireWrite && !row.canWrite)) return null;
    return row;
  }

  async function loadExpense(
    executor: SqlExecutor,
    businessId: string,
    expenseId: string
  ): Promise<ExpenseRecord | null> {
    const [row] = await executor<RawExpense[]>`
      SELECT ${executor.unsafe(EXPENSE_COLUMNS)}
      ${executor.unsafe(EXPENSE_FROM)}
      WHERE e.business_id = ${businessId} AND e.id = ${expenseId}
      LIMIT 1
    `;
    return row ? mapExpense(row) : null;
  }

  async function loadTemplate(
    executor: SqlExecutor,
    businessId: string,
    templateId: string
  ): Promise<RecurringExpenseTemplateRecord | null> {
    const [row] = await executor<RawTemplate[]>`
      SELECT ${executor.unsafe(TEMPLATE_COLUMNS)}
      FROM recurring_expense_templates t
      INNER JOIN expense_categories c ON c.business_id = t.business_id AND c.id = t.category_id
      WHERE t.business_id = ${businessId} AND t.id = ${templateId}
      LIMIT 1
    `;
    return row ? mapTemplate(row) : null;
  }

  async function loadBudgetRow(
    executor: SqlExecutor,
    businessId: string,
    budgetId: string
  ): Promise<BudgetRowRecord | null> {
    const [row] = await executor<BudgetRowRecord[]>`
      SELECT mb.id, mb.business_id AS "businessId", mb.category_id AS "categoryId",
        c.name AS "categoryName", c.is_active AS "categoryIsActive", mb.period,
        mb.amount_minor::text AS "amountMinor", mb.currency,
        COALESCE(spend.actual_minor, 0)::text AS "actualMinor",
        mb.created_at AS "createdAt", mb.updated_at AS "updatedAt"
      FROM monthly_budgets mb
      INNER JOIN expense_categories c ON c.business_id = mb.business_id AND c.id = mb.category_id
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(e.amount_minor), 0) AS actual_minor
        FROM expenses e
        WHERE e.business_id = mb.business_id AND e.category_id = mb.category_id
          AND e.status IN ('RECORDED','PAID')
          AND e.expense_date >= (mb.period || '-01')::date
          AND e.expense_date < ((mb.period || '-01')::date + interval '1 month')
      ) spend ON TRUE
      WHERE mb.business_id = ${businessId} AND mb.id = ${budgetId}
      LIMIT 1
    `;
    return row
      ? { ...row, createdAt: asDate(row.createdAt), updatedAt: asDate(row.updatedAt) }
      : null;
  }

  return {
    async listCategories(businessId, userId, includeInactive) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, false);
        if (!access) return null;
        const seededNames: string[] = [];
        for (const name of DEFAULT_EXPENSE_CATEGORY_NAMES) {
          const [inserted] = await tx<{ name: string }[]>`
            INSERT INTO expense_categories (business_id, name, is_default, is_active, created_by, updated_by)
            VALUES (${businessId}, ${name}, true, true, ${userId}, ${userId})
            ON CONFLICT DO NOTHING
            RETURNING name
          `;
          if (inserted) seededNames.push(inserted.name);
        }
        if (seededNames.length) {
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, metadata)
            VALUES (${businessId}, ${userId}, 'EXPENSE_CATEGORIES_SEEDED', 'EXPENSE_CATEGORY',
              ${JSON.stringify({ categories: seededNames })}::jsonb)
          `;
        }
        const rows = await tx<ExpenseCategoryRecord[]>`
          SELECT id, business_id AS "businessId", name, is_default AS "isDefault",
            is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
          FROM expense_categories
          WHERE business_id = ${businessId} AND (${includeInactive} OR is_active = true)
          ORDER BY is_default DESC, lower(name), id
        `;
        return rows.map((row) => ({
          ...row,
          createdAt: asDate(row.createdAt),
          updatedAt: asDate(row.updatedAt),
        }));
      });
    },

    async createCategory(input) {
      try {
        return await sql.begin(async (tx) => {
          const access = await loadAccess(tx, input.businessId, input.userId, true);
          if (!access) return null;
          const [row] = await tx<ExpenseCategoryRecord[]>`
            INSERT INTO expense_categories (business_id, name, is_default, is_active, created_by, updated_by)
            VALUES (${input.businessId}, ${input.name}, false, true, ${input.userId}, ${input.userId})
            RETURNING id, business_id AS "businessId", name, is_default AS "isDefault",
              is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
          `;
          if (!row) return null;
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
            VALUES (${input.businessId}, ${input.userId}, 'EXPENSE_CATEGORY_CREATED', 'EXPENSE_CATEGORY',
              ${row.id}, ${JSON.stringify({ name: row.name, isActive: true, isDefault: false })}::jsonb)
          `;
          return {
            ...row,
            createdAt: asDate(row.createdAt),
            updatedAt: asDate(row.updatedAt),
          };
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError("A category with this name already exists for this business.");
        }
        throw error;
      }
    },

    async updateCategory(input) {
      try {
        return await sql.begin(async (tx) => {
          const access = await loadAccess(tx, input.businessId, input.userId, true);
          if (!access) return null;
          const [current] = await tx<ExpenseCategoryRecord[]>`
            SELECT id, business_id AS "businessId", name, is_default AS "isDefault",
              is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
            FROM expense_categories
            WHERE business_id = ${input.businessId} AND id = ${input.categoryId}
            FOR UPDATE
          `;
          if (!current) return null;
          if (current.isDefault) {
            throw new ConflictError(
              "Standard categories cannot be renamed or deactivated. Add a custom category instead."
            );
          }
          const [row] = await tx<ExpenseCategoryRecord[]>`
            UPDATE expense_categories SET
              name = CASE WHEN ${input.changes.name !== undefined} THEN ${input.changes.name ?? current.name} ELSE name END,
              is_active = CASE WHEN ${input.changes.isActive !== undefined} THEN ${input.changes.isActive ?? current.isActive} ELSE is_active END,
              updated_by = ${input.userId},
              updated_at = now()
            WHERE business_id = ${input.businessId} AND id = ${input.categoryId}
            RETURNING id, business_id AS "businessId", name, is_default AS "isDefault",
              is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
          `;
          if (!row) return null;
          const action =
            input.changes.isActive === false
              ? "EXPENSE_CATEGORY_DEACTIVATED"
              : input.changes.isActive === true
                ? "EXPENSE_CATEGORY_REACTIVATED"
                : "EXPENSE_CATEGORY_RENAMED";
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
            VALUES (${input.businessId}, ${input.userId}, ${action}, 'EXPENSE_CATEGORY', ${row.id},
              ${JSON.stringify({ name: current.name, isActive: current.isActive })}::jsonb,
              ${JSON.stringify({ name: row.name, isActive: row.isActive })}::jsonb)
          `;
          return {
            ...row,
            createdAt: asDate(row.createdAt),
            updatedAt: asDate(row.updatedAt),
          };
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError("A category with this name already exists for this business.");
        }
        throw error;
      }
    },

    async listExpenses(businessId, userId, filters) {
      const access = await loadAccess(sql, businessId, userId, false);
      if (!access) return null;
      const search = filters.search ?? null;
      const status = filters.status ?? null;
      const categoryId = filters.categoryId ?? null;
      const from = filters.from ?? null;
      const to = filters.to ?? null;
      const rows = await sql<(RawExpense & { total: number })[]>`
        SELECT ${sql.unsafe(EXPENSE_COLUMNS)}, COUNT(*) OVER()::int AS total
        ${sql.unsafe(EXPENSE_FROM)}
        WHERE e.business_id = ${businessId}
          AND (${search}::text IS NULL OR e.description ILIKE ${`%${filters.search ?? ""}%`} OR COALESCE(e.supplier, '') ILIKE ${`%${filters.search ?? ""}%`})
          AND (${status}::varchar IS NULL OR e.status = ${status}::varchar)
          AND (${categoryId}::uuid IS NULL OR e.category_id = ${categoryId}::uuid)
          AND (${from}::date IS NULL OR e.expense_date >= ${from}::date)
          AND (${to}::date IS NULL OR e.expense_date <= ${to}::date)
        ORDER BY e.expense_date DESC, e.created_at DESC, e.id
        LIMIT ${filters.pageSize} OFFSET ${(filters.page - 1) * filters.pageSize}
      `;
      return {
        items: rows.map(mapExpense),
        total: rows[0]?.total ?? 0,
        page: filters.page,
        pageSize: filters.pageSize,
      } satisfies ExpenseListResult;
    },

    async findExpense(businessId, expenseId, userId) {
      const access = await loadAccess(sql, businessId, userId, false);
      if (!access) return null;
      return loadExpense(sql, businessId, expenseId);
    },

    async createExpense(input: CreateExpenseInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [inserted] = await tx<{ id: string }[]>`
          INSERT INTO expenses (
            business_id, category_id, recurring_template_id, occurrence_date,
            supplier, description, expense_date, due_date, amount_minor, currency,
            status, created_by, updated_by
          )
          SELECT ${input.businessId}, c.id, NULL, NULL, ${input.supplier ?? null},
            ${input.description}, ${input.expenseDate}::date, ${input.dueDate ?? null}::date,
            ${input.amountMinor}::bigint, 'KES', ${input.status}, ${input.userId}, ${input.userId}
          FROM expense_categories c
          WHERE c.business_id = ${input.businessId} AND c.id = ${input.categoryId}
            AND c.is_active = true
          RETURNING id
        `;
        if (!inserted) return null;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'EXPENSE_CREATED', 'EXPENSE', ${inserted.id},
            ${JSON.stringify({
              categoryId: input.categoryId,
              supplier: input.supplier ?? null,
              description: input.description,
              expenseDate: input.expenseDate,
              dueDate: input.dueDate ?? null,
              amountMinor: input.amountMinor,
              currency: "KES",
              status: input.status,
            })}::jsonb)
        `;
        return loadExpense(tx, input.businessId, inserted.id);
      });
    },

    async updateExpense(input: UpdateExpenseInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [current] = await tx<RawExpense[]>`
          SELECT ${tx.unsafe(EXPENSE_COLUMNS)}
          ${tx.unsafe(EXPENSE_FROM)}
          WHERE e.business_id = ${input.businessId} AND e.id = ${input.expenseId}
          FOR UPDATE OF e
        `;
        if (!current || current.status === "VOID") return null;
        if (input.changes.categoryId !== undefined) {
          const [category] = await tx<{ id: string }[]>`
            SELECT id FROM expense_categories
            WHERE business_id = ${input.businessId} AND id = ${input.changes.categoryId}
              AND is_active = true
            LIMIT 1
          `;
          if (!category) return null;
        }
        const next = {
          categoryId: input.changes.categoryId ?? current.categoryId,
          supplier:
            input.changes.supplier !== undefined
              ? input.changes.supplier
              : current.supplier,
          description: input.changes.description ?? current.description,
          expenseDate: input.changes.expenseDate ?? current.expenseDate,
          dueDate:
            input.changes.dueDate !== undefined ? input.changes.dueDate : current.dueDate,
          amountMinor: input.changes.amountMinor ?? current.amountMinor,
        };
        const [updated] = await tx<{ id: string }[]>`
          UPDATE expenses SET
            category_id = ${next.categoryId},
            supplier = ${next.supplier},
            description = ${next.description},
            expense_date = ${next.expenseDate}::date,
            due_date = ${next.dueDate}::date,
            amount_minor = ${next.amountMinor}::bigint,
            updated_by = ${input.userId},
            updated_at = now()
          WHERE business_id = ${input.businessId} AND id = ${input.expenseId}
          RETURNING id
        `;
        if (!updated) return null;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'EXPENSE_UPDATED', 'EXPENSE', ${input.expenseId},
            ${JSON.stringify({
              categoryId: current.categoryId,
              supplier: current.supplier,
              description: current.description,
              expenseDate: current.expenseDate,
              dueDate: current.dueDate,
              amountMinor: current.amountMinor,
            })}::jsonb,
            ${JSON.stringify(next)}::jsonb)
        `;
        return loadExpense(tx, input.businessId, input.expenseId);
      });
    },

    async changeExpenseStatus(input: ChangeExpenseStatusInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [current] = await tx<{ id: string; status: ExpenseRecord["status"] }[]>`
          SELECT id, status FROM expenses
          WHERE business_id = ${input.businessId} AND id = ${input.expenseId}
          FOR UPDATE
        `;
        if (!current) return null;
        if (input.expectedStatus && current.status !== input.expectedStatus) {
          throw new ConflictError(
            "This expense was changed by someone else. Refresh and try again."
          );
        }
        if (current.status === input.status) {
          return loadExpense(tx, input.businessId, input.expenseId);
        }
        if (!canTransitionExpense(current.status, input.status)) {
          throw new ConflictError(
            `An expense cannot move from ${current.status} to ${input.status}.`
          );
        }
        const [updated] = await tx<{ id: string }[]>`
          UPDATE expenses SET status = ${input.status}, updated_by = ${input.userId}, updated_at = now()
          WHERE business_id = ${input.businessId} AND id = ${input.expenseId}
          RETURNING id
        `;
        if (!updated) return null;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'EXPENSE_STATUS_CHANGED', 'EXPENSE', ${input.expenseId},
            ${JSON.stringify({ status: current.status })}::jsonb,
            ${JSON.stringify({ status: input.status })}::jsonb)
        `;
        return loadExpense(tx, input.businessId, input.expenseId);
      });
    },

    async addAttachment(input: AddAttachmentInput) {
      try {
        return await sql.begin(async (tx) => {
          const access = await loadAccess(tx, input.businessId, input.userId, true);
          if (!access) return null;
          const [expense] = await tx<{ id: string }[]>`
            SELECT id FROM expenses
            WHERE business_id = ${input.businessId} AND id = ${input.expenseId}
            FOR UPDATE
          `;
          if (!expense) return null;
          const [row] = await tx<ExpenseAttachmentStorageRecord[]>`
            INSERT INTO expense_attachments (
              business_id, expense_id, storage_key, original_filename, content_type,
              file_hash, size_bytes, uploaded_by
            )
            VALUES (${input.businessId}, ${input.expenseId}, ${input.storageKey},
              ${input.fileName}, ${input.contentType}, ${input.fileHash}, ${input.sizeBytes},
              ${input.userId})
            RETURNING ${tx.unsafe(ATTACHMENT_RETURNING_COLUMNS)}
          `;
          if (!row) return null;
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, metadata)
            VALUES (${input.businessId}, ${input.userId}, 'EXPENSE_ATTACHMENT_UPLOADED',
              'EXPENSE_ATTACHMENT', ${row.id},
              ${JSON.stringify({
                expenseId: input.expenseId,
                fileName: input.fileName,
                contentType: input.contentType,
                sizeBytes: input.sizeBytes,
                fileHash: input.fileHash,
              })}::jsonb)
          `;
          return { ...row, createdAt: asDate(row.createdAt) };
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError(
            "This receipt has already been attached to the expense."
          );
        }
        throw error;
      }
    },

    async getAttachment(businessId, expenseId, attachmentId, userId) {
      const access = await loadAccess(sql, businessId, userId, false);
      if (!access) return null;
      const [row] = await sql<ExpenseAttachmentStorageRecord[]>`
        SELECT ${sql.unsafe(ATTACHMENT_COLUMNS)}
        FROM expense_attachments a
        WHERE a.business_id = ${businessId} AND a.expense_id = ${expenseId} AND a.id = ${attachmentId}
        LIMIT 1
      `;
      return row ? { ...row, createdAt: asDate(row.createdAt) } : null;
    },

    async deleteAttachment(businessId, expenseId, attachmentId, userId) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, true);
        if (!access) return null;
        const [current] = await tx<ExpenseAttachmentStorageRecord[]>`
          SELECT ${tx.unsafe(ATTACHMENT_COLUMNS)}
          FROM expense_attachments a
          WHERE a.business_id = ${businessId} AND a.expense_id = ${expenseId} AND a.id = ${attachmentId}
          FOR UPDATE OF a
        `;
        if (!current) return null;
        await tx`
          DELETE FROM expense_attachments
          WHERE business_id = ${businessId} AND expense_id = ${expenseId} AND id = ${attachmentId}
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data)
          VALUES (${businessId}, ${userId}, 'EXPENSE_ATTACHMENT_DELETED', 'EXPENSE_ATTACHMENT', ${attachmentId},
            ${JSON.stringify({
              expenseId,
              fileName: current.fileName,
              contentType: current.contentType,
              sizeBytes: current.sizeBytes,
            })}::jsonb)
        `;
        return { ...current, createdAt: asDate(current.createdAt) };
      });
    },

    async getBudgetPeriod(businessId, userId, period) {
      const access = await loadAccess(sql, businessId, userId, false);
      if (!access) return null;
      const effectivePeriod = period ?? currentMonthInTimeZone(access.timezone);
      const rows = await sql<BudgetRowRecord[]>`
        SELECT mb.id, mb.business_id AS "businessId", mb.category_id AS "categoryId",
          c.name AS "categoryName", c.is_active AS "categoryIsActive", mb.period,
          mb.amount_minor::text AS "amountMinor", mb.currency,
          COALESCE(spend.actual_minor, 0)::text AS "actualMinor",
          mb.created_at AS "createdAt", mb.updated_at AS "updatedAt"
        FROM monthly_budgets mb
        INNER JOIN expense_categories c ON c.business_id = mb.business_id AND c.id = mb.category_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(e.amount_minor), 0) AS actual_minor
          FROM expenses e
          WHERE e.business_id = mb.business_id AND e.category_id = mb.category_id
            AND e.status IN ('RECORDED','PAID')
            AND e.expense_date >= (mb.period || '-01')::date
            AND e.expense_date < ((mb.period || '-01')::date + interval '1 month')
        ) spend ON TRUE
        WHERE mb.business_id = ${businessId} AND mb.period = ${effectivePeriod}
        ORDER BY lower(c.name), mb.id
      `;
      return {
        period: effectivePeriod,
        timezone: access.timezone,
        currency: access.currency,
        rows: rows.map((row) => ({
          ...row,
          createdAt: asDate(row.createdAt),
          updatedAt: asDate(row.updatedAt),
        })),
      } satisfies BudgetPeriodSource;
    },

    async upsertBudget(input: UpsertBudgetInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [category] = await tx<{ id: string }[]>`
          SELECT id FROM expense_categories
          WHERE business_id = ${input.businessId} AND id = ${input.categoryId} AND is_active = true
          LIMIT 1
        `;
        if (!category) return null;
        const [existing] = await tx<{ id: string; amountMinor: string }[]>`
          SELECT id, amount_minor::text AS "amountMinor" FROM monthly_budgets
          WHERE business_id = ${input.businessId} AND category_id = ${input.categoryId} AND period = ${input.period}
          FOR UPDATE
        `;
        let budgetId: string;
        if (existing) {
          const [updated] = await tx<{ id: string }[]>`
            UPDATE monthly_budgets SET amount_minor = ${input.amountMinor}::bigint,
              updated_by = ${input.userId}, updated_at = now()
            WHERE business_id = ${input.businessId} AND id = ${existing.id}
            RETURNING id
          `;
          budgetId = updated!.id;
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
            VALUES (${input.businessId}, ${input.userId}, 'BUDGET_UPDATED', 'MONTHLY_BUDGET', ${budgetId},
              ${JSON.stringify({ period: input.period, categoryId: input.categoryId, amountMinor: existing.amountMinor })}::jsonb,
              ${JSON.stringify({ period: input.period, categoryId: input.categoryId, amountMinor: input.amountMinor })}::jsonb)
          `;
        } else {
          const [inserted] = await tx<{ id: string }[]>`
            INSERT INTO monthly_budgets (business_id, category_id, period, amount_minor, currency, created_by, updated_by)
            VALUES (${input.businessId}, ${input.categoryId}, ${input.period}, ${input.amountMinor}::bigint,
              'KES', ${input.userId}, ${input.userId})
            RETURNING id
          `;
          budgetId = inserted!.id;
          await tx`
            INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
            VALUES (${input.businessId}, ${input.userId}, 'BUDGET_CREATED', 'MONTHLY_BUDGET', ${budgetId},
              ${JSON.stringify({ period: input.period, categoryId: input.categoryId, amountMinor: input.amountMinor })}::jsonb)
          `;
        }
        return loadBudgetRow(tx, input.businessId, budgetId);
      });
    },

    async deleteBudget(input: DeleteBudgetInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [current] = await tx<{ id: string; categoryId: string; period: string; amountMinor: string }[]>`
          SELECT id, category_id AS "categoryId", period, amount_minor::text AS "amountMinor"
          FROM monthly_budgets
          WHERE business_id = ${input.businessId} AND id = ${input.budgetId}
          FOR UPDATE
        `;
        if (!current) return false;
        await tx`
          DELETE FROM monthly_budgets
          WHERE business_id = ${input.businessId} AND id = ${input.budgetId}
        `;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data)
          VALUES (${input.businessId}, ${input.userId}, 'BUDGET_DELETED', 'MONTHLY_BUDGET', ${input.budgetId},
            ${JSON.stringify(current)}::jsonb)
        `;
        return true;
      });
    },

    async listTemplates(businessId, userId) {
      const access = await loadAccess(sql, businessId, userId, false);
      if (!access) return null;
      const rows = await sql<RawTemplate[]>`
        SELECT ${sql.unsafe(TEMPLATE_COLUMNS)}
        FROM recurring_expense_templates t
        INNER JOIN expense_categories c ON c.business_id = t.business_id AND c.id = t.category_id
        WHERE t.business_id = ${businessId}
        ORDER BY t.is_active DESC, t.next_occurrence_date, lower(t.description), t.id
      `;
      return rows.map(mapTemplate);
    },

    async createTemplate(input: CreateTemplateInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const anchorDay = Number(input.nextOccurrenceDate.slice(8, 10));
        const [inserted] = await tx<{ id: string }[]>`
          INSERT INTO recurring_expense_templates (
            business_id, category_id, supplier, description, amount_minor, currency,
            cadence, next_occurrence_date, anchor_day, end_date, is_active, created_by, updated_by
          )
          SELECT ${input.businessId}, c.id, ${input.supplier ?? null}, ${input.description},
            ${input.amountMinor}::bigint, 'KES', ${input.cadence}, ${input.nextOccurrenceDate}::date,
            ${anchorDay}, ${input.endDate ?? null}::date, true, ${input.userId}, ${input.userId}
          FROM expense_categories c
          WHERE c.business_id = ${input.businessId} AND c.id = ${input.categoryId}
            AND c.is_active = true
          RETURNING id
        `;
        if (!inserted) return null;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECURRING_EXPENSE_TEMPLATE_CREATED',
            'RECURRING_EXPENSE_TEMPLATE', ${inserted.id},
            ${JSON.stringify({
              categoryId: input.categoryId,
              supplier: input.supplier ?? null,
              description: input.description,
              amountMinor: input.amountMinor,
              cadence: input.cadence,
              nextOccurrenceDate: input.nextOccurrenceDate,
              endDate: input.endDate ?? null,
            })}::jsonb)
        `;
        return loadTemplate(tx, input.businessId, inserted.id);
      });
    },

    async updateTemplate(input: UpdateTemplateInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [current] = await tx<RawTemplate[]>`
          SELECT ${tx.unsafe(TEMPLATE_COLUMNS)}
          FROM recurring_expense_templates t
          INNER JOIN expense_categories c ON c.business_id = t.business_id AND c.id = t.category_id
          WHERE t.business_id = ${input.businessId} AND t.id = ${input.templateId}
          FOR UPDATE OF t
        `;
        if (!current) return null;
        if (input.changes.categoryId !== undefined) {
          const [category] = await tx<{ id: string }[]>`
            SELECT id FROM expense_categories
            WHERE business_id = ${input.businessId} AND id = ${input.changes.categoryId}
              AND is_active = true
            LIMIT 1
          `;
          if (!category) return null;
        }
        const nextOccurrenceDate =
          input.changes.nextOccurrenceDate ?? current.nextOccurrenceDate;
        const endDate =
          input.changes.endDate !== undefined ? input.changes.endDate : current.endDate;
        if (endDate && endDate < nextOccurrenceDate) {
          throw new ConflictError(
            "The end date cannot be before the next occurrence date."
          );
        }
        const next = {
          categoryId: input.changes.categoryId ?? current.categoryId,
          supplier:
            input.changes.supplier !== undefined
              ? input.changes.supplier
              : current.supplier,
          description: input.changes.description ?? current.description,
          amountMinor: input.changes.amountMinor ?? current.amountMinor,
          cadence: input.changes.cadence ?? current.cadence,
          nextOccurrenceDate,
          anchorDay:
            input.changes.nextOccurrenceDate !== undefined
              ? Number(nextOccurrenceDate.slice(8, 10))
              : current.anchorDay,
          endDate,
          isActive: input.changes.isActive ?? current.isActive,
        };
        await tx`
          UPDATE recurring_expense_templates SET
            category_id = ${next.categoryId},
            supplier = ${next.supplier},
            description = ${next.description},
            amount_minor = ${next.amountMinor}::bigint,
            cadence = ${next.cadence},
            next_occurrence_date = ${next.nextOccurrenceDate}::date,
            anchor_day = ${next.anchorDay},
            end_date = ${next.endDate}::date,
            is_active = ${next.isActive},
            updated_by = ${input.userId},
            updated_at = now()
          WHERE business_id = ${input.businessId} AND id = ${input.templateId}
        `;
        const action =
          input.changes.isActive === false
            ? "RECURRING_EXPENSE_TEMPLATE_DISABLED"
            : input.changes.isActive === true
              ? "RECURRING_EXPENSE_TEMPLATE_ENABLED"
              : "RECURRING_EXPENSE_TEMPLATE_UPDATED";
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.businessId}, ${input.userId}, ${action}, 'RECURRING_EXPENSE_TEMPLATE', ${input.templateId},
            ${JSON.stringify({
              categoryId: current.categoryId,
              supplier: current.supplier,
              description: current.description,
              amountMinor: current.amountMinor,
              cadence: current.cadence,
              nextOccurrenceDate: current.nextOccurrenceDate,
              endDate: current.endDate,
              isActive: current.isActive,
            })}::jsonb,
            ${JSON.stringify(next)}::jsonb)
        `;
        return loadTemplate(tx, input.businessId, input.templateId);
      });
    },

    async generateDraft(input: GenerateDraftInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const [current] = await tx<RawTemplate[]>`
          SELECT ${tx.unsafe(TEMPLATE_COLUMNS)}
          FROM recurring_expense_templates t
          INNER JOIN expense_categories c ON c.business_id = t.business_id AND c.id = t.category_id
          WHERE t.business_id = ${input.businessId} AND t.id = ${input.templateId}
          FOR UPDATE OF t
        `;
        if (!current) return null;
        const template = mapTemplate(current);
        const asOf = input.asOfDate ?? localDateInTimeZone(access.timezone);
        const occurrenceDate = template.nextOccurrenceDate;
        const notDue =
          !template.isActive ||
          (template.endDate !== null && occurrenceDate > template.endDate) ||
          occurrenceDate > asOf;
        if (notDue) {
          return {
            generated: false,
            occurrenceDate,
            template,
            expense: null,
          } satisfies GenerateDraftResult;
        }

        const [existing] = await tx<{ id: string }[]>`
          SELECT id FROM expenses
          WHERE business_id = ${input.businessId}
            AND recurring_template_id = ${input.templateId}
            AND occurrence_date = ${occurrenceDate}::date
          LIMIT 1
        `;
        let expenseId: string | null = existing?.id ?? null;
        if (!expenseId) {
          const [inserted] = await tx<{ id: string }[]>`
            INSERT INTO expenses (
              business_id, category_id, recurring_template_id, occurrence_date,
              supplier, description, expense_date, due_date, amount_minor, currency,
              status, created_by, updated_by
            )
            SELECT ${input.businessId}, t.category_id, t.id, ${occurrenceDate}::date,
              t.supplier, t.description, ${occurrenceDate}::date, ${occurrenceDate}::date,
              t.amount_minor, 'KES', 'PLANNED', ${input.userId}, ${input.userId}
            FROM recurring_expense_templates t
            WHERE t.business_id = ${input.businessId} AND t.id = ${input.templateId}
            RETURNING id
          `;
          expenseId = inserted?.id ?? null;
        }
        if (!expenseId) {
          return {
            generated: false,
            occurrenceDate,
            template,
            expense: null,
          } satisfies GenerateDraftResult;
        }

        const nextDate = advanceOccurrenceDate(
          occurrenceDate,
          template.cadence,
          template.anchorDay
        );
        const nextActive =
          template.isActive && (template.endDate === null || nextDate <= template.endDate);
        await tx`
          UPDATE recurring_expense_templates SET
            next_occurrence_date = ${nextDate}::date,
            is_active = ${nextActive},
            updated_by = ${input.userId},
            updated_at = now()
          WHERE business_id = ${input.businessId} AND id = ${input.templateId}
        `;
        const expense = await loadExpense(tx, input.businessId, expenseId);
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, entity_id, after_data)
          VALUES (${input.businessId}, ${input.userId}, 'RECURRING_EXPENSE_TEMPLATE_DRAFT_GENERATED',
            'RECURRING_EXPENSE_TEMPLATE', ${input.templateId},
            ${JSON.stringify({
              expenseId,
              occurrenceDate,
              nextOccurrenceDate: nextDate,
              amountMinor: template.amountMinor,
              status: "PLANNED",
            })}::jsonb)
        `;
        const updatedTemplate = await loadTemplate(tx, input.businessId, input.templateId);
        return {
          generated: existing === undefined,
          occurrenceDate,
          template: updatedTemplate ?? template,
          expense,
        } satisfies GenerateDraftResult;
      });
    },

    async getCashFlowSource(businessId, userId, asOf) {
      const access = await loadAccess(sql, businessId, userId, false);
      if (!access) return null;
      const effectiveAsOf = asOf ?? localDateInTimeZone(access.timezone);
      const invoices = await sql<CashFlowSource["invoices"]>`
        SELECT i.id, i.invoice_number AS "invoiceNumber",
          COALESCE(c.name, i.customer_name) AS "customerName",
          i.issue_date::text AS "issueDate", i.due_date::text AS "dueDate",
          GREATEST(i.amount_due_minor - COALESCE(balance.paid_minor, 0), 0)::text AS "outstandingMinor"
        FROM invoices i
        LEFT JOIN customers c ON c.business_id = i.business_id AND c.id = i.customer_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(GREATEST(a.amount_minor - COALESCE(reversed.amount_minor, 0), 0)), 0) AS paid_minor
          FROM allocations a
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(ar.amount_minor), 0) AS amount_minor
            FROM allocation_reversals ar
            WHERE ar.business_id = a.business_id AND ar.allocation_id = a.id
          ) reversed ON TRUE
          WHERE a.business_id = i.business_id AND a.invoice_id = i.id
        ) balance ON TRUE
        WHERE i.business_id = ${businessId} AND i.status NOT IN ('VOID','DRAFT')
          AND i.amount_due_minor > COALESCE(balance.paid_minor, 0)
        ORDER BY i.due_date NULLS LAST, i.issue_date, i.invoice_number, i.id
      `;
      const expenses = await sql<CashFlowSource["expenses"]>`
        SELECT e.id, e.description, e.supplier, c.name AS "categoryName",
          e.expense_date::text AS "expenseDate", e.due_date::text AS "dueDate",
          e.amount_minor::text AS "amountMinor", e.status
        FROM expenses e
        INNER JOIN expense_categories c ON c.business_id = e.business_id AND c.id = e.category_id
        WHERE e.business_id = ${businessId} AND e.status IN ('PLANNED','RECORDED')
        ORDER BY e.due_date NULLS LAST, e.expense_date, e.created_at, e.id
      `;
      return {
        access: asAccess(access),
        asOf: effectiveAsOf,
        invoices,
        expenses,
      } satisfies CashFlowSource;
    },
  };
}
