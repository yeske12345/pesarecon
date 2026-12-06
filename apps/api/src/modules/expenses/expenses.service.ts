import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, isAbsolute, join, resolve, sep } from "node:path";
import {
  ConflictError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  ValidationError,
  type ExpenseStatus,
  type RecurringExpenseCadence,
} from "@ujumu/shared";
import {
  CASH_FLOW_DISCLAIMER,
  calculateBudgetVariance,
  detectReceiptContentType,
  isOverdue,
  isRealDateOnly,
  isValidBudgetPeriod,
  type BudgetVariance,
} from "./expenses.domain.js";

export const EXPENSE_RECEIPT_MAX_BYTES = 10 * 1_024 * 1_024;

export interface ExpenseAccess {
  id: string;
  currency: string;
  timezone: string;
  canWrite: boolean;
}

export interface ExpenseCategoryRecord {
  id: string;
  businessId: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpenseAttachmentSummary {
  id: string;
  businessId: string;
  expenseId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: Date;
}

export interface ExpenseAttachmentStorageRecord extends ExpenseAttachmentSummary {
  storageKey: string;
  fileHash: string;
}

export interface ExpenseRecord {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  supplier: string | null;
  description: string;
  expenseDate: string;
  dueDate: string | null;
  amountMinor: string;
  currency: string;
  status: ExpenseStatus;
  recurringTemplateId: string | null;
  occurrenceDate: string | null;
  createdBy: string;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  attachments: ExpenseAttachmentSummary[];
}

export interface ExpenseFilters {
  search?: string;
  status?: ExpenseStatus;
  categoryId?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export interface ExpenseListResult {
  items: ExpenseRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateExpenseInput {
  businessId: string;
  userId: string;
  categoryId: string;
  supplier?: string | null;
  description: string;
  expenseDate: string;
  dueDate?: string | null;
  amountMinor: string;
  status: ExpenseStatus;
}

export interface UpdateExpenseInput {
  businessId: string;
  expenseId: string;
  userId: string;
  changes: {
    categoryId?: string;
    supplier?: string | null;
    description?: string;
    expenseDate?: string;
    dueDate?: string | null;
    amountMinor?: string;
  };
}

export interface ChangeExpenseStatusInput {
  businessId: string;
  expenseId: string;
  userId: string;
  status: ExpenseStatus;
  expectedStatus?: ExpenseStatus;
}

export interface AddAttachmentInput {
  businessId: string;
  expenseId: string;
  userId: string;
  fileName: string;
  contentType: string;
  storageKey: string;
  fileHash: string;
  sizeBytes: number;
}

export interface RecurringExpenseTemplateRecord {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  supplier: string | null;
  description: string;
  amountMinor: string;
  currency: string;
  cadence: RecurringExpenseCadence;
  nextOccurrenceDate: string;
  anchorDay: number;
  endDate: string | null;
  isActive: boolean;
  createdBy: string;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateTemplateInput {
  businessId: string;
  userId: string;
  categoryId: string;
  supplier?: string | null;
  description: string;
  amountMinor: string;
  cadence: RecurringExpenseCadence;
  nextOccurrenceDate: string;
  endDate?: string | null;
}

export interface UpdateTemplateInput {
  businessId: string;
  templateId: string;
  userId: string;
  changes: {
    categoryId?: string;
    supplier?: string | null;
    description?: string;
    amountMinor?: string;
    cadence?: RecurringExpenseCadence;
    nextOccurrenceDate?: string;
    endDate?: string | null;
    isActive?: boolean;
  };
}

export interface GenerateDraftInput {
  businessId: string;
  templateId: string;
  userId: string;
  asOfDate?: string;
}

export interface GenerateDraftResult {
  generated: boolean;
  occurrenceDate: string;
  template: RecurringExpenseTemplateRecord;
  expense: ExpenseRecord | null;
}

export interface MonthlyBudgetRecord {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  categoryIsActive: boolean;
  period: string;
  amountMinor: string;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BudgetRowRecord extends MonthlyBudgetRecord {
  actualMinor: string;
}

export interface BudgetPeriodSource {
  period: string;
  timezone: string;
  currency: string;
  rows: BudgetRowRecord[];
}

export interface BudgetLineDto extends MonthlyBudgetRecord, BudgetVariance {
  actualMinor: string;
}

export interface BudgetPeriodDto {
  period: string;
  timezone: string;
  currency: string;
  budgets: BudgetLineDto[];
  totals: {
    budgetMinor: string;
    actualMinor: string;
    remainingMinor: string;
    varianceMinor: string;
  };
}

export interface UpsertBudgetInput {
  businessId: string;
  userId: string;
  categoryId: string;
  period: string;
  amountMinor: string;
}

export interface DeleteBudgetInput {
  businessId: string;
  budgetId: string;
  userId: string;
}

export interface CashFlowInvoiceSource {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  issueDate: string;
  dueDate: string | null;
  outstandingMinor: string;
}

export interface CashFlowExpenseSource {
  id: string;
  description: string;
  supplier: string | null;
  categoryName: string;
  expenseDate: string;
  dueDate: string | null;
  amountMinor: string;
  status: ExpenseStatus;
}

export interface CashFlowSource {
  access: ExpenseAccess;
  asOf: string;
  invoices: CashFlowInvoiceSource[];
  expenses: CashFlowExpenseSource[];
}

export interface CashFlowItem {
  id: string;
  kind: "EXPECTED_COLLECTION" | "EXPECTED_OUTFLOW";
  date: string | null;
  amountMinor: string;
  isOverdue: boolean;
  isUndated: boolean;
  label: string;
  reference: string;
  detail: string;
  status?: ExpenseStatus;
}

export interface CashFlowSection {
  totalMinor: string;
  count: number;
  overdueMinor: string;
  undatedMinor: string;
  items: CashFlowItem[];
}

export interface CashFlowDto {
  asOf: string;
  timezone: string;
  currency: string;
  expectedInflows: CashFlowSection;
  expectedOutflows: CashFlowSection;
  netExpectedMinor: string;
  disclaimer: string;
}

export interface ExpensesRepository {
  listCategories(
    businessId: string,
    userId: string,
    includeInactive: boolean
  ): Promise<ExpenseCategoryRecord[] | null>;
  createCategory(input: {
    businessId: string;
    userId: string;
    name: string;
  }): Promise<ExpenseCategoryRecord | null>;
  updateCategory(input: {
    businessId: string;
    categoryId: string;
    userId: string;
    changes: { name?: string; isActive?: boolean };
  }): Promise<ExpenseCategoryRecord | null>;
  listExpenses(
    businessId: string,
    userId: string,
    filters: ExpenseFilters
  ): Promise<ExpenseListResult | null>;
  findExpense(
    businessId: string,
    expenseId: string,
    userId: string
  ): Promise<ExpenseRecord | null>;
  createExpense(input: CreateExpenseInput): Promise<ExpenseRecord | null>;
  updateExpense(input: UpdateExpenseInput): Promise<ExpenseRecord | null>;
  changeExpenseStatus(input: ChangeExpenseStatusInput): Promise<ExpenseRecord | null>;
  addAttachment(input: AddAttachmentInput): Promise<ExpenseAttachmentStorageRecord | null>;
  getAttachment(
    businessId: string,
    expenseId: string,
    attachmentId: string,
    userId: string
  ): Promise<ExpenseAttachmentStorageRecord | null>;
  deleteAttachment(
    businessId: string,
    expenseId: string,
    attachmentId: string,
    userId: string
  ): Promise<ExpenseAttachmentStorageRecord | null>;
  getBudgetPeriod(
    businessId: string,
    userId: string,
    period: string | undefined
  ): Promise<BudgetPeriodSource | null>;
  upsertBudget(input: UpsertBudgetInput): Promise<BudgetRowRecord | null>;
  deleteBudget(input: DeleteBudgetInput): Promise<boolean | null>;
  listTemplates(
    businessId: string,
    userId: string
  ): Promise<RecurringExpenseTemplateRecord[] | null>;
  createTemplate(input: CreateTemplateInput): Promise<RecurringExpenseTemplateRecord | null>;
  updateTemplate(input: UpdateTemplateInput): Promise<RecurringExpenseTemplateRecord | null>;
  generateDraft(input: GenerateDraftInput): Promise<GenerateDraftResult | null>;
  getCashFlowSource(
    businessId: string,
    userId: string,
    asOf: string | undefined
  ): Promise<CashFlowSource | null>;
}

export interface ExpensesServiceConfig {
  uploadDirectory: string;
  maxFileSizeBytes: number;
}

export interface AttachmentFile {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface ExpensesService {
  listCategories(
    businessId: string,
    userId: string,
    includeInactive: boolean
  ): Promise<ExpenseCategoryRecord[]>;
  createCategory(input: {
    businessId: string;
    userId: string;
    name: string;
  }): Promise<ExpenseCategoryRecord>;
  updateCategory(input: {
    businessId: string;
    categoryId: string;
    userId: string;
    changes: { name?: string; isActive?: boolean };
  }): Promise<ExpenseCategoryRecord>;
  listExpenses(
    businessId: string,
    userId: string,
    filters: ExpenseFilters
  ): Promise<ExpenseListResult>;
  findExpense(
    businessId: string,
    expenseId: string,
    userId: string
  ): Promise<ExpenseRecord>;
  createExpense(input: CreateExpenseInput): Promise<ExpenseRecord>;
  updateExpense(input: UpdateExpenseInput): Promise<ExpenseRecord>;
  changeExpenseStatus(input: ChangeExpenseStatusInput): Promise<ExpenseRecord>;
  uploadAttachment(input: {
    businessId: string;
    expenseId: string;
    userId: string;
    filename: string;
    mimetype: string;
    buffer: Buffer;
  }): Promise<ExpenseAttachmentSummary>;
  getAttachmentFile(
    businessId: string,
    expenseId: string,
    attachmentId: string,
    userId: string
  ): Promise<AttachmentFile | null>;
  deleteAttachment(
    businessId: string,
    expenseId: string,
    attachmentId: string,
    userId: string
  ): Promise<{ removed: boolean }>;
  getBudgetPeriod(
    businessId: string,
    userId: string,
    period: string | undefined
  ): Promise<BudgetPeriodDto>;
  upsertBudget(input: UpsertBudgetInput): Promise<BudgetLineDto>;
  deleteBudget(input: DeleteBudgetInput): Promise<{ removed: boolean }>;
  listTemplates(
    businessId: string,
    userId: string
  ): Promise<RecurringExpenseTemplateRecord[]>;
  createTemplate(input: CreateTemplateInput): Promise<RecurringExpenseTemplateRecord>;
  updateTemplate(input: UpdateTemplateInput): Promise<RecurringExpenseTemplateRecord>;
  generateDraft(input: GenerateDraftInput): Promise<GenerateDraftResult>;
  getCashFlow(
    businessId: string,
    userId: string,
    asOf: string | undefined
  ): Promise<CashFlowDto>;
}

function requireDate(value: string, label: string): string {
  if (!isRealDateOnly(value)) {
    throw new ValidationError(`${label} must be a real calendar date in YYYY-MM-DD format.`);
  }
  return value;
}

function normalizeDescription(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new ValidationError("Enter an expense description.");
  return trimmed;
}

function sanitizeDisplayFilename(filename: string): string {
  const normalized = filename.normalize("NFC");
  if (
    !normalized ||
    normalized.length > 255 ||
    normalized.includes("\u0000") ||
    normalized.includes("/") ||
    normalized.includes("\\") ||
    normalized.includes("..")
  ) {
    throw new ValidationError("The receipt filename is not safe.");
  }
  const cleaned = normalized.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255);
  if (!cleaned) throw new ValidationError("The receipt filename is not safe.");
  return cleaned;
}

function declaredTypeMatches(
  detectedContentType: string,
  declaredMimetype: string
): boolean {
  const declared = declaredMimetype.trim().toLowerCase();
  return (
    declared === detectedContentType ||
    declared === "application/octet-stream"
  );
}

async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const details = await lstat(directory);
  if (!details.isDirectory() || details.isSymbolicLink()) {
    throw new ServiceUnavailableError(
      "The private receipt storage directory is not a safe directory."
    );
  }
  await chmod(directory, 0o700);
}

function section(items: CashFlowItem[], field: "amountMinor" = "amountMinor"): CashFlowSection {
  let total = 0n;
  let overdue = 0n;
  let undated = 0n;
  for (const item of items) {
    total += BigInt(item[field]);
    if (item.isOverdue) overdue += BigInt(item[field]);
    if (item.isUndated) undated += BigInt(item[field]);
  }
  return {
    totalMinor: total.toString(),
    count: items.length,
    overdueMinor: overdue.toString(),
    undatedMinor: undated.toString(),
    items,
  };
}

export function createExpensesService(
  repository: ExpensesRepository,
  config: ExpensesServiceConfig
): ExpensesService {
  const uploadRoot = isAbsolute(config.uploadDirectory)
    ? config.uploadDirectory
    : resolve(process.cwd(), config.uploadDirectory);
  const attachmentDirectory = join(uploadRoot, "expenses");
  const maxFileSizeBytes = Math.min(config.maxFileSizeBytes, EXPENSE_RECEIPT_MAX_BYTES);

  function attachmentPath(storageKey: string): string {
    if (!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i.test(storageKey)) {
      throw new ServiceUnavailableError("The stored receipt reference is invalid.");
    }
    const path = resolve(attachmentDirectory, storageKey);
    if (!path.startsWith(`${attachmentDirectory}${sep}`)) {
      throw new ServiceUnavailableError("The stored receipt reference is invalid.");
    }
    return path;
  }

  function summary(record: ExpenseAttachmentStorageRecord): ExpenseAttachmentSummary {
    const { storageKey: _storageKey, fileHash: _fileHash, ...rest } = record;
    return rest;
  }

  return {
    async listCategories(businessId, userId, includeInactive) {
      const categories = await repository.listCategories(businessId, userId, includeInactive);
      if (!categories) throw new NotFoundError("Business not found.");
      return categories;
    },

    async createCategory(input) {
      const name = input.name.trim();
      if (!name) throw new ValidationError("Enter a category name.");
      const record = await repository.createCategory({ ...input, name });
      if (!record) {
        throw new NotFoundError(
          "Business not found or you do not have permission to manage categories."
        );
      }
      return record;
    },

    async updateCategory(input) {
      const changes = {
        ...input.changes,
        ...(input.changes.name !== undefined ? { name: input.changes.name.trim() } : {}),
      };
      if (changes.name !== undefined && !changes.name) {
        throw new ValidationError("Enter a category name.");
      }
      const record = await repository.updateCategory({ ...input, changes });
      if (!record) {
        throw new NotFoundError(
          "Category not found or you do not have permission to change it."
        );
      }
      return record;
    },

    async listExpenses(businessId, userId, filters) {
      const result = await repository.listExpenses(businessId, userId, filters);
      if (!result) throw new NotFoundError("Business not found.");
      return result;
    },

    async findExpense(businessId, expenseId, userId) {
      const record = await repository.findExpense(businessId, expenseId, userId);
      if (!record) throw new NotFoundError("Expense not found.");
      return record;
    },

    async createExpense(input) {
      const record = await repository.createExpense({
        ...input,
        description: normalizeDescription(input.description),
        supplier: input.supplier?.trim() || null,
        expenseDate: requireDate(input.expenseDate, "Expense date"),
        dueDate: input.dueDate ? requireDate(input.dueDate, "Due date") : null,
      });
      if (!record) {
        throw new NotFoundError(
          "Business or category not found, the category is inactive, or you do not have write permission."
        );
      }
      return record;
    },

    async updateExpense(input) {
      const changes = {
        ...input.changes,
        ...(input.changes.description !== undefined
          ? { description: normalizeDescription(input.changes.description) }
          : {}),
        ...(input.changes.supplier !== undefined
          ? { supplier: input.changes.supplier?.trim() || null }
          : {}),
        ...(input.changes.expenseDate !== undefined
          ? { expenseDate: requireDate(input.changes.expenseDate, "Expense date") }
          : {}),
        ...(input.changes.dueDate !== undefined
          ? {
              dueDate: input.changes.dueDate
                ? requireDate(input.changes.dueDate, "Due date")
                : null,
            }
          : {}),
      };
      const record = await repository.updateExpense({ ...input, changes });
      if (!record) {
        throw new NotFoundError(
          "Expense not found, is void, the category is inactive, or you do not have write permission."
        );
      }
      return record;
    },

    async changeExpenseStatus(input) {
      const record = await repository.changeExpenseStatus(input);
      if (!record) {
        throw new NotFoundError(
          "Expense not found or you do not have permission to change it."
        );
      }
      return record;
    },

    async uploadAttachment(input) {
      if (!input.buffer.byteLength) {
        throw new ValidationError("The receipt file is empty.");
      }
      if (input.buffer.byteLength > maxFileSizeBytes) {
        throw new PayloadTooLargeError(
          `A receipt must be ${Math.floor(maxFileSizeBytes / 1_048_576)} MB or smaller.`
        );
      }
      const fileName = sanitizeDisplayFilename(input.filename);
      const detected = detectReceiptContentType(input.buffer);
      if (!detected) {
        throw new ValidationError(
          "Receipts must be a PDF, JPEG, PNG or WebP file with a valid file signature."
        );
      }
      const declaredExtension = extname(fileName).toLowerCase();
      const extensionMatches =
        detected.extension === "jpg"
          ? declaredExtension === ".jpg" || declaredExtension === ".jpeg"
          : declaredExtension === `.${detected.extension}`;
      if (!extensionMatches || !declaredTypeMatches(detected.contentType, input.mimetype)) {
        throw new ValidationError(
          "The receipt filename, declared content type and actual file contents do not match an allowed PDF, JPEG, PNG or WebP file."
        );
      }

      await ensurePrivateDirectory(attachmentDirectory);
      const storageKey = `${randomUUID()}.${detected.extension}`;
      const storagePath = attachmentPath(storageKey);
      const fileHash = createHash("sha256").update(input.buffer).digest("hex");
      await writeFile(storagePath, input.buffer, { flag: "wx", mode: 0o600 });

      let attachment: ExpenseAttachmentStorageRecord | null;
      try {
        attachment = await repository.addAttachment({
          businessId: input.businessId,
          expenseId: input.expenseId,
          userId: input.userId,
          fileName,
          contentType: detected.contentType,
          storageKey,
          fileHash,
          sizeBytes: input.buffer.byteLength,
        });
      } catch (error) {
        await unlink(storagePath).catch(() => undefined);
        throw error;
      }
      if (!attachment) {
        await unlink(storagePath).catch(() => undefined);
        throw new NotFoundError(
          "Expense not found or you do not have permission to attach a receipt."
        );
      }
      return summary(attachment);
    },

    async getAttachmentFile(businessId, expenseId, attachmentId, userId) {
      const attachment = await repository.getAttachment(
        businessId,
        expenseId,
        attachmentId,
        userId
      );
      if (!attachment) return null;
      const path = attachmentPath(attachment.storageKey);
      let buffer: Buffer;
      try {
        buffer = await readFile(path);
      } catch {
        throw new NotFoundError("The stored receipt file is not available.");
      }
      return {
        buffer,
        fileName: attachment.fileName,
        contentType: attachment.contentType,
        sizeBytes: attachment.sizeBytes,
      };
    },

    async deleteAttachment(businessId, expenseId, attachmentId, userId) {
      const attachment = await repository.deleteAttachment(
        businessId,
        expenseId,
        attachmentId,
        userId
      );
      if (!attachment) {
        throw new NotFoundError(
          "Receipt not found or you do not have permission to remove it."
        );
      }
      try {
        await unlink(attachmentPath(attachment.storageKey));
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
          throw new ServiceUnavailableError(
            "The receipt record was removed but the stored file could not be cleaned up."
          );
        }
      }
      return { removed: true };
    },

    async getBudgetPeriod(businessId, userId, period) {
      if (period !== undefined && !isValidBudgetPeriod(period)) {
        throw new ValidationError("Budget period must be a real month in YYYY-MM format.");
      }
      const source = await repository.getBudgetPeriod(businessId, userId, period);
      if (!source) throw new NotFoundError("Business not found.");
      const budgets = source.rows.map((row) => ({
        ...row,
        ...calculateBudgetVariance(row.amountMinor, row.actualMinor),
      }));
      const totals = budgets.reduce(
        (accumulator, budget) => ({
          budgetMinor: (BigInt(accumulator.budgetMinor) + BigInt(budget.amountMinor)).toString(),
          actualMinor: (BigInt(accumulator.actualMinor) + BigInt(budget.actualMinor)).toString(),
        }),
        { budgetMinor: "0", actualMinor: "0" }
      );
      return {
        period: source.period,
        timezone: source.timezone,
        currency: source.currency,
        budgets,
        totals: { ...totals, ...calculateBudgetVariance(totals.budgetMinor, totals.actualMinor) },
      };
    },

    async upsertBudget(input) {
      if (!isValidBudgetPeriod(input.period)) {
        throw new ValidationError("Budget period must be a real month in YYYY-MM format.");
      }
      const record = await repository.upsertBudget(input);
      if (!record) {
        throw new NotFoundError(
          "Business or category not found, the category is inactive, or you do not have write permission."
        );
      }
      return { ...record, ...calculateBudgetVariance(record.amountMinor, record.actualMinor) };
    },

    async deleteBudget(input) {
      const removed = await repository.deleteBudget(input);
      if (removed === null) {
        throw new NotFoundError(
          "Budget not found or you do not have permission to remove it."
        );
      }
      return { removed };
    },

    async listTemplates(businessId, userId) {
      const templates = await repository.listTemplates(businessId, userId);
      if (!templates) throw new NotFoundError("Business not found.");
      return templates;
    },

    async createTemplate(input) {
      const nextOccurrenceDate = requireDate(input.nextOccurrenceDate, "Next occurrence date");
      const endDate = input.endDate ? requireDate(input.endDate, "End date") : null;
      if (endDate && endDate < nextOccurrenceDate) {
        throw new ValidationError("The end date cannot be before the next occurrence date.");
      }
      const record = await repository.createTemplate({
        ...input,
        description: normalizeDescription(input.description),
        supplier: input.supplier?.trim() || null,
        nextOccurrenceDate,
        endDate,
      });
      if (!record) {
        throw new NotFoundError(
          "Business or category not found, the category is inactive, or you do not have write permission."
        );
      }
      return record;
    },

    async updateTemplate(input) {
      const changes = {
        ...input.changes,
        ...(input.changes.description !== undefined
          ? { description: normalizeDescription(input.changes.description) }
          : {}),
        ...(input.changes.supplier !== undefined
          ? { supplier: input.changes.supplier?.trim() || null }
          : {}),
        ...(input.changes.nextOccurrenceDate !== undefined
          ? {
              nextOccurrenceDate: requireDate(
                input.changes.nextOccurrenceDate,
                "Next occurrence date"
              ),
            }
          : {}),
        ...(input.changes.endDate !== undefined
          ? {
              endDate: input.changes.endDate
                ? requireDate(input.changes.endDate, "End date")
                : null,
            }
          : {}),
      };
      const record = await repository.updateTemplate({ ...input, changes });
      if (!record) {
        throw new NotFoundError(
          "Template not found, the category is inactive, or you do not have write permission."
        );
      }
      return record;
    },

    async generateDraft(input) {
      if (input.asOfDate !== undefined) requireDate(input.asOfDate, "As-of date");
      const result = await repository.generateDraft(input);
      if (!result) {
        throw new NotFoundError(
          "Template not found or you do not have permission to generate drafts."
        );
      }
      if (!result.generated) {
        throw new ConflictError(
          result.expense
            ? "An expense already exists for this template occurrence."
            : "The next occurrence is not due yet or the template is inactive."
        );
      }
      return result;
    },

    async getCashFlow(businessId, userId, asOf) {
      if (asOf !== undefined) requireDate(asOf, "As-of date");
      const source = await repository.getCashFlowSource(businessId, userId, asOf);
      if (!source) throw new NotFoundError("Business not found.");
      return buildCashFlow(source);
    },
  };
}

function buildCashFlow(source: CashFlowSource): CashFlowDto {
  const effectiveAsOf = source.asOf;
  const inflows: CashFlowItem[] = source.invoices.map((invoice) => ({
    id: invoice.id,
    kind: "EXPECTED_COLLECTION",
    date: invoice.dueDate,
    amountMinor: invoice.outstandingMinor,
    isOverdue: isOverdue(invoice.dueDate, effectiveAsOf),
    isUndated: invoice.dueDate === null,
    label: invoice.invoiceNumber,
    reference: invoice.customerName ?? "Customer",
    detail: "Outstanding invoice balance (amounts less effective allocations and reversals)",
  }));
  const outflows: CashFlowItem[] = source.expenses.map((expense) => ({
    id: expense.id,
    kind: "EXPECTED_OUTFLOW",
    date: expense.dueDate,
    amountMinor: expense.amountMinor,
    isOverdue: isOverdue(expense.dueDate, effectiveAsOf),
    isUndated: expense.dueDate === null,
    label: expense.description,
    reference: expense.supplier ?? expense.categoryName,
    detail: `${expense.status} expense · ${expense.categoryName}`,
    status: expense.status,
  }));
  const expectedInflows = section(inflows);
  const expectedOutflows = section(outflows);
  return {
    asOf: effectiveAsOf,
    timezone: source.access.timezone,
    currency: source.access.currency,
    expectedInflows,
    expectedOutflows,
    netExpectedMinor: (
      BigInt(expectedInflows.totalMinor) - BigInt(expectedOutflows.totalMinor)
    ).toString(),
    disclaimer: CASH_FLOW_DISCLAIMER,
  };
}
