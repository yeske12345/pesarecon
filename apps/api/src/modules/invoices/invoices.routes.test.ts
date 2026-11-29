import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createInvoicesService, type InvoicesRepository, type InvoiceRecord } from "./invoices.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";

function setup() {
  const invoices: InvoiceRecord[] = [];
  const repository: InvoicesRepository = {
    async listForBusiness(id, userId) { return id === businessId && userId !== "outsider" ? invoices : null; },
    async findForBusiness(id, invoiceId, userId) { return id === businessId && userId !== "outsider" ? invoices.find((item) => item.id === invoiceId) ?? null : null; },
    async createForBusiness(input) {
      if (input.businessId !== businessId || input.userId === "viewer" || input.userId === "outsider" || (input.customerId && input.customerId !== customerId)) return null;
      const now = new Date("2026-11-28T10:00:00Z");
      const invoice: InvoiceRecord = { id: randomUUID(), businessId, customerId: input.customerId ?? null, customerName: input.customerId ? "Jane Wanjiku" : input.customerName ?? null, customerPhone: input.customerPhone ?? null, customerEmail: input.customerEmail ?? null, importRowId: null, sourceImportBatchId: null, sourceRowNumber: null, sourceFilename: null, invoiceNumber: input.invoiceNumber, amountDueMinor: input.amountDueMinor, currency: "KES", issueDate: input.issueDate, dueDate: input.dueDate ?? null, paymentReference: input.paymentReference ?? null, description: input.description ?? null, status: "OPEN", paidMinor: "0", outstandingMinor: input.amountDueMinor, hasAllocations: false, createdAt: now, updatedAt: now };
      invoices.push(invoice); return invoice;
    },
    async updateForBusiness(input) { if (input.userId === "viewer" || input.userId === "outsider") return null; const invoice = invoices.find((item) => item.id === input.invoiceId && item.businessId === input.businessId); if (!invoice || invoice.status === "VOID") return null; Object.assign(invoice, input.changes); return invoice; },
    async voidForBusiness(input) { if (input.userId === "viewer" || input.userId === "outsider") return null; const invoice = invoices.find((item) => item.id === input.invoiceId && item.businessId === input.businessId); if (!invoice || invoice.paidMinor !== "0") return null; invoice.status = "VOID"; return invoice; },
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "viewer", "outsider"].includes(token)) return { userId: token, sessionId: `session-${token}` }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  return buildApp({ env, logger: false, authService, invoicesService: createInvoicesService(repository) });
}

describe("invoice routes", () => {
  it("creates and lists invoices with server-derived initial balances", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { invoiceNumber: " INV-001 ", customerId, amountDueMinor: "125050", issueDate: "2026-11-01", dueDate: "2026-11-30", paymentReference: "INV-001" } });
      expect(created.statusCode).toBe(201);
      expect(created.json().data.invoice).toMatchObject({ invoiceNumber: "INV-001", status: "OPEN", paidMinor: "0", outstandingMinor: "125050", amountDueMinor: "125050" });
      const listed = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices?search=INV-001`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(listed.statusCode).toBe(200);
      expect(listed.json().data.invoices).toHaveLength(1);
    } finally { await app.close(); }
  });

  it("rejects client-supplied balances/status and invalid amount/date fields", async () => {
    const app = await setup();
    try {
      const payload = { invoiceNumber: "INV-002", amountDueMinor: "100.50", issueDate: "2026-02-31", paidMinor: "100", status: "PAID" };
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload });
      expect(response.statusCode).toBe(400);
      const unknown = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { invoiceNumber: "INV-003", amountDueMinor: "10000", issueDate: "2026-11-01", paidMinor: "1" } });
      expect(unknown.statusCode).toBe(400);
    } finally { await app.close(); }
  });

  it("allows viewers to read but not create invoices and rejects cross-business customers", async () => {
    const app = await setup();
    try {
      const list = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=viewer` } });
      expect(list.statusCode).toBe(200);
      const denied = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=viewer` }, payload: { invoiceNumber: "INV-004", amountDueMinor: "10000", issueDate: "2026-11-01" } });
      expect(denied.statusCode).toBe(404);
      const foreignCustomer = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { invoiceNumber: "INV-005", customerId: randomUUID(), amountDueMinor: "10000", issueDate: "2026-11-01" } });
      expect(foreignCustomer.statusCode).toBe(404);
    } finally { await app.close(); }
  });
  it("updates invoice metadata, validates due dates, and voids only eligible invoices", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { invoiceNumber: "INV-UPDATE", amountDueMinor: "10000", issueDate: "2026-11-01", dueDate: "2026-11-30" } });
      const invoiceId = created.json().data.invoice.id;
      const invalidDate = await app.inject({ method: "PATCH", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { issueDate: "2026-12-01" } });
      expect(invalidDate.statusCode).toBe(400);
      const updated = await app.inject({ method: "PATCH", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { description: "Updated scope" } });
      expect(updated.statusCode).toBe(200);
      expect(updated.json().data.invoice.description).toBe("Updated scope");
      const voided = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/invoices/${invoiceId}/void`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(voided.statusCode).toBe(200);
      expect(voided.json().data.invoice.status).toBe("VOID");
    } finally { await app.close(); }
  });

});
