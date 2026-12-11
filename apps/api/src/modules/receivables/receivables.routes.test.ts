import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { summariseAgeing } from "./receivables.domain.js";
import { createReceivablesService, type PaymentPromiseRecord, type ReceivablesRepository } from "./receivables.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";
const invoiceId = "33333333-3333-4333-8333-333333333333";
const promiseId = "44444444-4444-4444-8444-444444444444";

const business = {
  id: businessId, name: "Acme Traders Ltd", registrationNumber: "BN-123", businessType: "Retail",
  currency: "KES", timezone: "Africa/Nairobi", canWrite: true,
  branding: { practiceName: "Mwangaza Accounting", accentColor: "#123D4A", footerNote: null },
};

function promise(overrides: Partial<PaymentPromiseRecord> = {}): PaymentPromiseRecord {
  const now = new Date("2026-12-05T08:00:00Z");
  return {
    id: promiseId, businessId, customerId, customerName: "Jane Wanjiku", invoiceId, invoiceNumber: "INV-100",
    promisedAmountMinor: "50000", currency: "KES", promisedDate: "2026-12-20", note: "Customer will pay",
    status: "OPEN", createdBy: "owner", createdByName: "Owner", updatedBy: null, completedAt: null,
    completedBy: null, completedByName: null, isOverdue: false, createdAt: now, updatedAt: now, ...overrides,
  };
}

function setup() {
  const promises: PaymentPromiseRecord[] = [promise()];
  const repository: ReceivablesRepository = {
    async getInvoicePdfData(bizId, invId, userId) {
      if (bizId !== businessId || invId !== invoiceId || userId === "outsider") return null;
      return {
        business,
        invoice: {
          id: invoiceId, businessId, customerId, invoiceNumber: "INV-100", customerName: "Jane Wanjiku",
          customerPhone: userId === "no-phone" ? null : "0712 345 678", customerEmail: "jane@example.test",
          amountDueMinor: "100000", paidMinor: "25000", outstandingMinor: "75000", currency: "KES",
          issueDate: "2026-11-01", dueDate: "2026-11-30", paymentReference: "INV-100",
          description: "Consulting services", status: userId === "draft" ? "DRAFT" : "PARTIALLY_PAID",
        },
        paymentAccounts: [{ id: randomUUID(), accountType: "PAYBILL", accountIdentifier: "123456", displayName: "Collections" }],
        payments: [{ id: randomUUID(), receiptCode: "QWE123", occurredAt: new Date("2026-11-10T08:00:00Z"), amountMinor: "25000", reversedMinor: "0", allocationType: "MANUAL" }],
      };
    },
    async getStatementSource(bizId, custId, userId) {
      if (bizId !== businessId || custId !== customerId || userId === "outsider") return null;
      return {
        business,
        customer: { id: customerId, name: "Jane Wanjiku", phone: "0712345678", email: null },
        events: [
          { id: "i1", kind: "INVOICE", occurredOn: "2026-11-01", reference: "INV-100", description: "Invoice issued", debitMinor: "100000", creditMinor: "0" },
          { id: "a1", kind: "ALLOCATION", occurredOn: "2026-11-10", reference: "QWE123", description: "Payment allocated", debitMinor: "0", creditMinor: "25000" },
        ],
      };
    },
    async getAgeing(bizId, userId) {
      if (bizId !== businessId || userId === "outsider") return null;
      return {
        business,
        asOf: "2026-12-05",
        summary: summariseAgeing([{ invoiceId, invoiceNumber: "INV-100", customerId, customerName: "Jane Wanjiku", issueDate: "2026-11-01", dueDate: "2026-11-30", outstandingMinor: "75000" }], "2026-12-05"),
        promises: [{ id: promiseId, customerId, customerName: "Jane Wanjiku", invoiceId, invoiceNumber: "INV-100", promisedAmountMinor: "50000", promisedDate: "2026-12-20", status: "OPEN", note: null, isOverdue: false }],
      };
    },
    async listPromises(bizId, userId) { return bizId === businessId && userId !== "outsider" ? promises : null; },
    async listCustomerPromises(bizId, custId, userId) { return bizId === businessId && custId === customerId && userId !== "outsider" ? promises : null; },
    async createPromise(input) {
      if (input.userId === "viewer" || input.userId === "outsider") return null;
      const record = promise({ id: randomUUID(), promisedAmountMinor: input.promisedAmountMinor, promisedDate: input.promisedDate, note: input.note ?? null, invoiceId: input.invoiceId ?? null });
      promises.push(record);
      return record;
    },
    async updatePromise(input) {
      if (input.userId === "viewer" || input.userId === "outsider") return null;
      const current = promises.find((item) => item.id === input.promiseId);
      if (!current || current.status !== "OPEN") return null;
      Object.assign(current, input.changes, { updatedAt: new Date() });
      if (input.changes.status && input.changes.status !== "OPEN") {
        current.completedAt = new Date(); current.completedBy = input.userId;
      }
      return current;
    },
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "viewer", "outsider", "no-phone", "draft"].includes(token)) return { userId: token, sessionId: `session-${token}` }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  return buildApp({ env, logger: false, authService, receivablesService: createReceivablesService(repository) });
}

const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE_NAME}=${token}` });

describe("receivables routes", () => {
  it("requires authentication for documents and statements", async () => {
    const app = await setup();
    try {
      for (const url of [
        `/api/v1/businesses/${businessId}/invoices/${invoiceId}/pdf`,
        `/api/v1/businesses/${businessId}/invoices/${invoiceId}/reminder`,
        `/api/v1/businesses/${businessId}/customers/${customerId}/statement`,
        `/api/v1/businesses/${businessId}/receivables/ageing`,
        `/api/v1/businesses/${businessId}/receivables/payment-promises`,
      ]) {
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
      }
    } finally { await app.close(); }
  });

  it("downloads a safe invoice PDF and denies cross-business access", async () => {
    const app = await setup();
    try {
      const pdf = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/pdf`, headers: cookie("owner") });
      expect(pdf.statusCode).toBe(200);
      expect(pdf.headers["content-type"]).toBe("application/pdf");
      expect(pdf.headers["content-disposition"]).toBe('attachment; filename="invoice-INV-100.pdf"');
      expect(pdf.headers["cache-control"]).toBe("private, no-store");
      expect(pdf.headers["x-content-type-options"]).toBe("nosniff");
      expect(pdf.rawPayload.toString("ascii").startsWith("%PDF-1.4")).toBe(true);
      const denied = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/pdf`, headers: cookie("outsider") });
      expect(denied.statusCode).toBe(404);
      const unknown = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices/${randomUUID()}/pdf`, headers: cookie("owner") });
      expect(unknown.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("does not render recurring drafts as issued invoice PDFs or payment reminders", async () => {
    const app = await setup();
    try {
      const pdf = await app.inject({
        method: "GET",
        url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/pdf`,
        headers: cookie("draft"),
      });
      expect(pdf.statusCode).toBe(404);

      const reminder = await app.inject({
        method: "GET",
        url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/reminder`,
        headers: cookie("draft"),
      });
      expect(reminder.statusCode).toBe(200);
      expect(reminder.json().data.reminder).toMatchObject({
        eligible: false,
        message: null,
        whatsappUrl: null,
        ineligibleReason: "Issue this draft before preparing a payment reminder.",
      });
    } finally { await app.close(); }
  });

  it("returns a server-generated reminder and disables WhatsApp without a phone", async () => {
    const app = await setup();
    try {
      const reminder = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/reminder`, headers: cookie("owner") });
      expect(reminder.statusCode).toBe(200);
      const data = reminder.json().data.reminder;
      expect(data).toMatchObject({ invoiceNumber: "INV-100", outstandingMinor: "75000", eligible: true, isOverdue: true, whatsappPhone: "254712345678" });
      expect(data.message).toContain("KES 750.00");
      expect(data.message).toContain("overdue");
      expect(data.whatsappUrl).toContain("https://wa.me/254712345678?text=");
      const noPhone = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/reminder`, headers: cookie("no-phone") });
      expect(noPhone.json().data.reminder).toMatchObject({ whatsappPhone: null, whatsappUrl: null, whatsappDisabledReason: expect.stringContaining("no valid phone") });
    } finally { await app.close(); }
  });

  it("serves statement JSON and validates date ranges", async () => {
    const app = await setup();
    try {
      const statement = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/statement?from=2026-11-01&to=2026-11-30`, headers: cookie("owner") });
      expect(statement.statusCode).toBe(200);
      expect(statement.json().data.statement).toMatchObject({ openingBalanceMinor: "0", totalDebitsMinor: "100000", totalCreditsMinor: "25000", closingBalanceMinor: "75000" });
      expect(statement.json().data.statement.entries).toHaveLength(2);
      const invalid = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/statement?from=2026-12-01&to=2026-11-01`, headers: cookie("owner") });
      expect(invalid.statusCode).toBe(400);
      const tooLong = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/statement?from=2025-01-01&to=2026-12-01`, headers: cookie("owner") });
      expect(tooLong.statusCode).toBe(400);
      const denied = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/statement`, headers: cookie("outsider") });
      expect(denied.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("exports statements as CSV and PDF with private headers", async () => {
    const app = await setup();
    try {
      const csv = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/statement/export?format=csv&from=2026-11-01&to=2026-11-30`, headers: cookie("owner") });
      expect(csv.statusCode).toBe(200);
      expect(csv.headers["content-type"]).toContain("text/csv");
      expect(csv.headers["content-disposition"]).toContain("statement-Jane-Wanjiku-2026-11-01-to-2026-11-30.csv");
      expect(csv.body).toContain("INV-100");
      expect(csv.body).toContain("75000");
      const pdf = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/statement/export?format=pdf`, headers: cookie("owner") });
      expect(pdf.statusCode).toBe(200);
      expect(pdf.headers["content-type"]).toBe("application/pdf");
      expect(pdf.rawPayload.toString("ascii")).toContain("CUSTOMER ACCOUNT STATEMENT");
    } finally { await app.close(); }
  });

  it("returns the ageing read model from the server", async () => {
    const app = await setup();
    try {
      const ageing = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/receivables/ageing?asOf=2026-12-05`, headers: cookie("viewer") });
      expect(ageing.statusCode).toBe(200);
      expect(ageing.json().data.ageing).toMatchObject({ asOf: "2026-12-05", totals: { outstandingMinor: "75000", invoiceCount: 1 }, currency: "KES" });
      expect(ageing.json().data.ageing.buckets.find((bucket: { key: string }) => bucket.key === "DAYS_1_30")).toMatchObject({ outstandingMinor: "75000" });
      expect(ageing.json().data.ageing.promises).toHaveLength(1);
    } finally { await app.close(); }
  });

  it("lets members read promises, allows managers to transition them, and blocks viewers", async () => {
    const app = await setup();
    try {
      const list = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers/${customerId}/payment-promises`, headers: cookie("viewer") });
      expect(list.statusCode).toBe(200);
      expect(list.json().data.promises).toHaveLength(1);
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${customerId}/payment-promises`, headers: cookie("owner"), payload: { promisedAmountMinor: "25000", promisedDate: "2026-12-18", invoiceId, note: "Call promised" } });
      expect(created.statusCode).toBe(201);
      expect(created.json().data.promise).toMatchObject({ promisedAmountMinor: "25000", status: "OPEN" });
      const transition = await app.inject({ method: "PATCH", url: `/api/v1/businesses/${businessId}/customers/${customerId}/payment-promises/${promiseId}`, headers: cookie("owner"), payload: { status: "KEPT", expectedStatus: "OPEN" } });
      expect(transition.statusCode).toBe(200);
      expect(transition.json().data.promise.status).toBe("KEPT");
      const viewerWrite = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${customerId}/payment-promises`, headers: cookie("viewer"), payload: { promisedAmountMinor: "25000", promisedDate: "2026-12-18" } });
      expect(viewerWrite.statusCode).toBe(404);
      const invalidAmount = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${customerId}/payment-promises`, headers: cookie("owner"), payload: { promisedAmountMinor: "10.50", promisedDate: "2026-12-18" } });
      expect(invalidAmount.statusCode).toBe(400);
      const invalidDate = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${customerId}/payment-promises`, headers: cookie("owner"), payload: { promisedAmountMinor: "100", promisedDate: "2026-02-31" } });
      expect(invalidDate.statusCode).toBe(400);
    } finally { await app.close(); }
  });
});
