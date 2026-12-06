import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createExpensesService, type ExpenseRecord, type ExpensesRepository } from "./expenses.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const otherBusinessId = "99999999-9999-4999-8999-999999999999";
const categoryId = "22222222-2222-4222-8222-222222222222";
const expenseId = "33333333-3333-4333-8333-333333333333";
const templateId = "44444444-4444-4444-8444-444444444444";
const attachmentId = "55555555-5555-4555-8555-555555555555";
const now = new Date("2026-12-05T08:00:00Z");

const category = {
  id: categoryId,
  businessId,
  name: "Utilities",
  isDefault: true,
  isActive: true,
  createdAt: now,
  updatedAt: now,
};

const expense: ExpenseRecord = {
  id: expenseId,
  businessId,
  categoryId,
  categoryName: "Utilities",
  supplier: "KPLC",
  description: "Electricity",
  expenseDate: "2026-12-01",
  dueDate: "2026-12-10",
  amountMinor: "250000",
  currency: "KES",
  status: "RECORDED",
  recurringTemplateId: null,
  occurrenceDate: null,
  createdBy: "owner",
  updatedBy: null,
  createdAt: now,
  updatedAt: now,
  attachments: [],
};

const template = {
  id: templateId,
  businessId,
  categoryId,
  categoryName: "Utilities",
  supplier: "KPLC",
  description: "Monthly electricity",
  amountMinor: "250000",
  currency: "KES",
  cadence: "MONTHLY" as const,
  nextOccurrenceDate: "2026-12-01",
  anchorDay: 1,
  endDate: null,
  isActive: true,
  createdBy: "owner",
  updatedBy: null,
  createdAt: now,
  updatedAt: now,
};

const attachment = {
  id: attachmentId,
  businessId,
  expenseId,
  fileName: "receipt.pdf",
  contentType: "application/pdf",
  sizeBytes: 8,
  uploadedBy: "owner",
  createdAt: now,
  storageKey: "receipt.pdf",
  fileHash: "a".repeat(64),
};

function isOwner(userId: string): boolean {
  return userId === "owner";
}
function allowed(bizId: string, userId: string): boolean {
  return bizId === businessId && userId !== "outsider";
}

function fakeRepository(): ExpensesRepository {
  let storedKey: string | null = null;
  return {
    async listCategories(bizId, userId) {
      return allowed(bizId, userId) ? [category] : null;
    },
    async createCategory(input) {
      return isOwner(input.userId) ? { ...category, name: input.name, isDefault: false } : null;
    },
    async updateCategory(input) {
      return isOwner(input.userId) ? { ...category, ...input.changes } : null;
    },
    async listExpenses(bizId, userId) {
      return allowed(bizId, userId)
        ? { items: [expense], total: 1, page: 1, pageSize: 25 }
        : null;
    },
    async findExpense(bizId, id, userId) {
      return allowed(bizId, userId) && id === expenseId ? expense : null;
    },
    async createExpense(input) {
      return isOwner(input.userId)
        ? { ...expense, description: input.description, amountMinor: input.amountMinor, status: input.status }
        : null;
    },
    async updateExpense(input) {
      return isOwner(input.userId) ? { ...expense, ...input.changes } : null;
    },
    async changeExpenseStatus(input) {
      return isOwner(input.userId) ? { ...expense, status: input.status } : null;
    },
    async addAttachment(input) {
      if (!isOwner(input.userId)) return null;
      storedKey = input.storageKey;
      return { ...attachment, fileName: input.fileName, storageKey: input.storageKey, fileHash: input.fileHash };
    },
    async getAttachment(bizId, _expenseIdValue, id, userId) {
      return allowed(bizId, userId) && id === attachmentId
        ? { ...attachment, storageKey: storedKey ?? attachment.storageKey }
        : null;
    },
    async deleteAttachment(bizId, _expenseIdValue, id, userId) {
      return allowed(bizId, userId) && id === attachmentId
        ? { ...attachment, storageKey: storedKey ?? attachment.storageKey }
        : null;
    },
    async getBudgetPeriod(bizId, userId, period) {
      return allowed(bizId, userId)
        ? { period: period ?? "2026-12", timezone: "Africa/Nairobi", currency: "KES", rows: [] }
        : null;
    },
    async upsertBudget(input) {
      return isOwner(input.userId)
        ? {
            id: randomUUID(),
            businessId,
            categoryId: input.categoryId,
            categoryName: "Utilities",
            categoryIsActive: true,
            period: input.period,
            amountMinor: input.amountMinor,
            currency: "KES",
            actualMinor: "0",
            createdAt: now,
            updatedAt: now,
          }
        : null;
    },
    async deleteBudget(input) {
      return isOwner(input.userId) ? true : null;
    },
    async listTemplates(bizId, userId) {
      return allowed(bizId, userId) ? [template] : null;
    },
    async createTemplate(input) {
      return isOwner(input.userId) ? { ...template, description: input.description } : null;
    },
    async updateTemplate(input) {
      return isOwner(input.userId) ? { ...template, ...input.changes } : null;
    },
    async generateDraft(input) {
      return isOwner(input.userId)
        ? { generated: true, occurrenceDate: template.nextOccurrenceDate, template, expense }
        : null;
    },
    async getCashFlowSource(bizId, userId) {
      return allowed(bizId, userId)
        ? {
            access: { id: businessId, currency: "KES", timezone: "Africa/Nairobi", canWrite: isOwner(userId) },
            asOf: "2026-12-05",
            invoices: [],
            expenses: [
              {
                id: expenseId,
                description: "Electricity",
                supplier: "KPLC",
                categoryName: "Utilities",
                expenseDate: "2026-12-01",
                dueDate: "2026-12-10",
                amountMinor: "250000",
                status: "RECORDED" as const,
              },
            ],
          }
        : null;
    },
  };
}

async function setup() {
  const uploadDirectory = await mkdtemp(join(tmpdir(), "ujumu-expenses-"));
  const repository = fakeRepository();
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) {
      if (["owner", "viewer", "outsider"].includes(token)) {
        return { userId: token, sessionId: `session-${token}` };
      }
      throw new Error("Invalid session");
    },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  const app = await buildApp({
    env,
    logger: false,
    authService,
    expensesService: createExpensesService(repository, {
      uploadDirectory,
      maxFileSizeBytes: 10 * 1_024 * 1_024,
    }),
  });
  return { app, uploadDirectory };
}

const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE_NAME}=${token}` });

function multipart(fileName: string, contentType: string, body: Buffer) {
  const boundary = `----ujumu-${randomUUID()}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return {
    payload: Buffer.concat([head, body, tail]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

describe("expenses routes", () => {
  it("requires authentication", async () => {
    const { app } = await setup();
    try {
      const urls = [
        `/api/v1/businesses/${businessId}/expenses`,
        `/api/v1/businesses/${businessId}/expense-categories`,
        `/api/v1/businesses/${businessId}/budgets`,
        `/api/v1/businesses/${businessId}/recurring-expense-templates`,
        `/api/v1/businesses/${businessId}/expenses/cash-flow`,
      ];
      for (const url of urls) {
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
      }
    } finally {
      await app.close();
    }
  });

  it("lists business-scoped expenses and rejects a foreign business", async () => {
    const { app } = await setup();
    try {
      const listed = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/expenses`, headers: cookie("viewer") });
      expect(listed.statusCode).toBe(200);
      expect(listed.json().data.expenses).toHaveLength(1);
      const foreign = await app.inject({ method: "GET", url: `/api/v1/businesses/${otherBusinessId}/expenses`, headers: cookie("owner") });
      expect(foreign.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("prevents viewers from writing and outsiders from reading", async () => {
    const { app } = await setup();
    try {
      const body = {
        categoryId,
        description: "Electricity",
        expenseDate: "2026-12-01",
        amountMinor: "250000",
      };
      const viewerWrite = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/expenses`, headers: cookie("viewer"), payload: body });
      expect(viewerWrite.statusCode).toBe(404);
      const outsiderRead = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/expenses`, headers: cookie("outsider") });
      expect(outsiderRead.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("validates amounts, dates and budget periods", async () => {
    const { app } = await setup();
    try {
      const invalidAmount = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/expenses`,
        headers: cookie("owner"),
        payload: { categoryId, description: "Bad", expenseDate: "2026-12-01", amountMinor: "0" },
      });
      expect(invalidAmount.statusCode).toBe(400);
      const invalidDate = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/expenses`,
        headers: cookie("owner"),
        payload: { categoryId, description: "Bad", expenseDate: "2026-02-30", amountMinor: "100" },
      });
      expect(invalidDate.statusCode).toBe(400);
      const invalidPeriod = await app.inject({
        method: "GET",
        url: `/api/v1/businesses/${businessId}/budgets?period=2026-13`,
        headers: cookie("owner"),
      });
      expect(invalidPeriod.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("rejects receipts whose bytes are not an allowed file type", async () => {
    const { app } = await setup();
    try {
      const request = multipart("receipt.pdf", "application/pdf", Buffer.from("not-a-pdf"));
      const response = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/expenses/${expenseId}/attachments`,
        headers: { ...cookie("owner"), ...request.headers },
        payload: request.payload,
      });
      expect(response.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("stores and serves a private receipt with safe download headers", async () => {
    const { app } = await setup();
    try {
      const request = multipart("receipt.pdf", "application/pdf", Buffer.from("%PDF-1.7 test"));
      const uploaded = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/expenses/${expenseId}/attachments`,
        headers: { ...cookie("owner"), ...request.headers },
        payload: request.payload,
      });
      expect(uploaded.statusCode).toBe(201);
      expect(uploaded.json().data.attachment.fileName).toBe("receipt.pdf");
      const downloaded = await app.inject({
        method: "GET",
        url: `/api/v1/businesses/${businessId}/expenses/${expenseId}/attachments/${attachmentId}`,
        headers: cookie("owner"),
      });
      expect(downloaded.statusCode).toBe(200);
      expect(downloaded.headers["content-type"]).toBe("application/pdf");
      expect(downloaded.headers["cache-control"]).toBe("private, no-store");
      expect(downloaded.headers["x-content-type-options"]).toBe("nosniff");
      expect(downloaded.headers["content-disposition"]).toContain("receipt.pdf");
    } finally {
      await app.close();
    }
  });

  it("builds a labelled expected cash flow", async () => {
    const { app } = await setup();
    try {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/businesses/${businessId}/expenses/cash-flow?asOf=2026-12-05`,
        headers: cookie("owner"),
      });
      expect(response.statusCode).toBe(200);
      const cashFlow = response.json().data.cashFlow;
      expect(cashFlow.asOf).toBe("2026-12-05");
      expect(cashFlow.expectedOutflows.totalMinor).toBe("250000");
      expect(cashFlow.expectedOutflows.items[0].isOverdue).toBe(false);
      expect(cashFlow.disclaimer).toContain("not a bank balance");
    } finally {
      await app.close();
    }
  });

  it("generates the next recurring draft", async () => {
    const { app } = await setup();
    try {
      const response = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/recurring-expense-templates/${templateId}/generate`,
        headers: cookie("owner"),
        payload: {},
      });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.generated).toBe(true);
      expect(response.json().data.occurrenceDate).toBe("2026-12-01");
    } finally {
      await app.close();
    }
  });
});
