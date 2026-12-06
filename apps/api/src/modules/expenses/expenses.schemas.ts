import {
  EXPENSE_STATUSES,
  RECURRING_EXPENSE_CADENCES,
} from "@ujumu/shared";
import { z } from "zod";

const uuid = z.string().uuid();
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Date must be a real calendar date in YYYY-MM-DD format.");
const amountMinor = z.string().refine(
  (value) =>
    /^[1-9]\d{0,18}$/.test(value) &&
    BigInt(value) <= 9_223_372_036_854_775_807n,
  "Amount must be a positive integer minor-unit value within the supported limit."
);
const period = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Period must be a real month in YYYY-MM format.")
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    return year >= 2000 && year <= 2100;
  }, "Period must be between 2000-01 and 2100-12.");

export const expensesBusinessParams = z.object({ businessId: uuid });
export const expenseParams = z.object({ businessId: uuid, expenseId: uuid });
export const expenseAttachmentParams = z.object({
  businessId: uuid,
  expenseId: uuid,
  attachmentId: uuid,
});
export const expenseCategoryParams = z.object({
  businessId: uuid,
  categoryId: uuid,
});
export const expenseTemplateParams = z.object({
  businessId: uuid,
  templateId: uuid,
});
export const expenseBudgetParams = z.object({
  businessId: uuid,
  budgetId: uuid,
});

export const categoryListQuery = z
  .object({
    includeInactive: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .strict();

export const createCategoryBody = z
  .object({ name: z.string().trim().min(1).max(100) })
  .strict();

export const updateCategoryBody = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be supplied.");

export const expenseListQuery = z
  .object({
    search: z.string().trim().max(200).optional(),
    status: z.enum(EXPENSE_STATUSES).optional(),
    categoryId: uuid.optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.from && value.to && value.from > value.to) {
      context.addIssue({
        code: "custom",
        path: ["to"],
        message: "The end date must be on or after the start date.",
      });
    }
  });

const expenseCommon = {
  categoryId: uuid,
  supplier: z.string().trim().max(255).nullable().optional(),
  description: z.string().trim().min(1).max(1_000),
  expenseDate: dateOnly,
  dueDate: dateOnly.nullable().optional(),
  amountMinor,
};

export const createExpenseBody = z
  .object({
    ...expenseCommon,
    status: z.enum(["PLANNED", "RECORDED"]).default("RECORDED"),
  })
  .strict();

export const updateExpenseBody = z
  .object({
    categoryId: uuid.optional(),
    supplier: z.string().trim().max(255).nullable().optional(),
    description: z.string().trim().min(1).max(1_000).optional(),
    expenseDate: dateOnly.optional(),
    dueDate: dateOnly.nullable().optional(),
    amountMinor: amountMinor.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be supplied.");

export const changeExpenseStatusBody = z
  .object({
    status: z.enum(EXPENSE_STATUSES),
    expectedStatus: z.enum(EXPENSE_STATUSES).optional(),
  })
  .strict();

export const budgetPeriodQuery = z
  .object({ period: period.optional() })
  .strict();

export const upsertBudgetBody = z
  .object({
    categoryId: uuid,
    period,
    amountMinor,
  })
  .strict();

export const createTemplateBody = z
  .object({
    categoryId: uuid,
    supplier: z.string().trim().max(255).nullable().optional(),
    description: z.string().trim().min(1).max(1_000),
    amountMinor,
    cadence: z.enum(RECURRING_EXPENSE_CADENCES),
    nextOccurrenceDate: dateOnly,
    endDate: dateOnly.nullable().optional(),
  })
  .strict()
  .refine(
    (value) => !value.endDate || value.endDate >= value.nextOccurrenceDate,
    {
      path: ["endDate"],
      message: "The end date cannot be before the next occurrence date.",
    }
  );

export const updateTemplateBody = z
  .object({
    categoryId: uuid.optional(),
    supplier: z.string().trim().max(255).nullable().optional(),
    description: z.string().trim().min(1).max(1_000).optional(),
    amountMinor: amountMinor.optional(),
    cadence: z.enum(RECURRING_EXPENSE_CADENCES).optional(),
    nextOccurrenceDate: dateOnly.optional(),
    endDate: dateOnly.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be supplied.");

export const generateDraftBody = z
  .object({ asOfDate: dateOnly.optional() })
  .strict()
  .default({});

export const cashFlowQuery = z
  .object({ asOf: dateOnly.optional() })
  .strict();
