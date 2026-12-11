import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { RecurringInvoiceTemplateRecord } from "./recurring-invoices.repository.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const templateId = "22222222-2222-4222-8222-222222222222";
const invoiceId = "33333333-3333-4333-8333-333333333333";
const customerId = "44444444-4444-4444-8444-444444444444";

function createTemplate(): RecurringInvoiceTemplateRecord {
  const now = new Date("2027-01-01T00:00:00Z");
  return {
    id: templateId, businessId, customerId, customerName: "Jane Wanjiku",
    description: "Monthly bookkeeping", amountMinor: "125000", cadence: "MONTHLY",
    nextOccurrenceDate: "2027-01-31", anchorDay: 31, dueDays: 15,
    invoiceNumberPrefix: "BOOK", paymentReference: null, endDate: null,
    isActive: true, createdAt: now, updatedAt: now,
  };
}

async function createApp() {
  const template = createTemplate();
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) {
      if (token === "owner" || token === "viewer") return { userId: token, sessionId: "session-" + token };
      throw new Error("Invalid session");
    },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  const repository = {
    async listForBusiness(id: string, userId: string) {
      if (id !== businessId || userId === "outsider") return null;
      return [template];
    },
    async createTemplate(input: { businessId: string; userId: string }) {
      return input.businessId === businessId && input.userId === "owner" ? template : null;
    },
    async updateTemplate(input: { businessId: string; templateId: string; userId: string }) {
      return input.businessId === businessId && input.templateId === templateId && input.userId === "owner"
        ? template
        : null;
    },
    async generateDraft(input: { businessId: string; templateId: string; userId: string }) {
      if (input.businessId !== businessId || input.templateId !== templateId || input.userId !== "owner") return null;
      return {
        generated: true, occurrenceDate: "2027-01-31", nextOccurrenceDate: "2027-02-28",
        template, invoice: { id: invoiceId, invoiceNumber: "BOOK-123-20270131", status: "DRAFT" as const, occurrenceDate: "2027-01-31" },
      };
    },
    async issueDraft(input: { businessId: string; invoiceId: string; userId: string }) {
      if (input.businessId !== businessId || input.invoiceId !== invoiceId || input.userId !== "owner") return null;
      return { id: invoiceId, invoiceNumber: "BOOK-123-20270131", status: "OPEN" as const, occurrenceDate: "2027-01-31" };
    },
  };

  const app = await buildApp({ env, logger: false, authService, recurringInvoicesRepository: repository as never });
  return app;
}

describe("recurring invoice routes", () => {
  it("lists and creates templates with server-derived business scope", async () => {
    const app = await createApp();
    try {
      const listed = await app.inject({
        method: "GET", url: `/api/v1/businesses/${businessId}/recurring-invoice-templates`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner` },
      });
      expect(listed.statusCode).toBe(200);
      expect(listed.json().data.templates).toHaveLength(1);

      const created = await app.inject({
        method: "POST", url: `/api/v1/businesses/${businessId}/recurring-invoice-templates`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner` },
        payload: {
          customerId, description: "Monthly bookkeeping", amountMinor: "125000",
          cadence: "MONTHLY", nextOccurrenceDate: "2027-01-31", dueDays: 15,
          invoiceNumberPrefix: "BOOK",
        },
      });
      expect(created.statusCode).toBe(201);
      expect(created.json().data.template).toMatchObject({ customerId, cadence: "MONTHLY" });

      const invalid = await app.inject({
        method: "POST", url: `/api/v1/businesses/${businessId}/recurring-invoice-templates`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner` },
        payload: {
          customerId, description: "Invalid", amountMinor: "0",
          cadence: "MONTHLY", nextOccurrenceDate: "2027-02-29", dueDays: 500,
          invoiceNumberPrefix: "BOOK",
        },
      });
      expect(invalid.statusCode).toBe(400);
    } finally { await app.close(); }
  });

  it("keeps generation and issuance as explicit authenticated actions", async () => {
    const app = await createApp();
    try {
      const generated = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/recurring-invoice-templates/${templateId}/generate`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner` },
        payload: { occurrenceDate: "2027-01-31" },
      });
      expect(generated.statusCode).toBe(201);
      expect(generated.json().data).toMatchObject({
        generated: true, invoice: { status: "DRAFT", id: invoiceId },
      });

      const issued = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/issue`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner` },
      });
      expect(issued.statusCode).toBe(200);
      expect(issued.json().data.invoice.status).toBe("OPEN");

      const viewerIssue = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/issue`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=viewer` },
      });
      expect(viewerIssue.statusCode).toBe(404);
    } finally { await app.close(); }
  });
});
