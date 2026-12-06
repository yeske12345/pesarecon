import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { classifyCustomerImportRows, customerContactKeySet } from "./customer-import-validator.js";
import { createCustomersService, type CustomersRepository, type CustomerRecord } from "./customers.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";

function multipartUpload(content: string, options: { filename?: string; mimetype?: string; mapping?: unknown } = {}) {
  const boundary = `----Ujumu${randomUUID().replace(/-/g, "")}`;
  const filename = options.filename ?? "customers.csv";
  const mimetype = options.mimetype ?? "text/csv";
  const parts = [`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n${content}\r\n`];
  if (options.mapping !== undefined) parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="mapping"\r\n\r\n${JSON.stringify(options.mapping)}\r\n`);
  parts.push(`--${boundary}--\r\n`);
  return { body: Buffer.from(parts.join("")), contentType: `multipart/form-data; boundary=${boundary}` };
}

function setup() {
  const customers: CustomerRecord[] = [];
  const canImport = (id: string, userId: string) => id === businessId && userId !== "outsider" && userId !== "viewer";
  const repository: CustomersRepository = {
    async listForBusiness(id, userId, search, includeArchived = false) {
      if (id !== businessId || userId === "outsider") return null;
      const normalized = search?.toLowerCase();
      return customers.filter((customer) => (includeArchived || !customer.archivedAt) && (!normalized || [customer.name, customer.phone, customer.email, customer.externalReference].some((value) => value?.toLowerCase().includes(normalized))));
    },
    async archiveForBusiness(input) { if (input.userId === "viewer" || input.userId === "outsider") return null; const customer = customers.find((item) => item.id === input.customerId && item.businessId === input.businessId && !item.archivedAt); if (!customer) return null; customer.archivedAt = new Date("2026-11-28T12:00:00Z"); return customer; },
    async restoreForBusiness(input) { if (input.userId === "viewer" || input.userId === "outsider") return null; const customer = customers.find((item) => item.id === input.customerId && item.businessId === input.businessId && item.archivedAt); if (!customer) return null; customer.archivedAt = null; return customer; },
    async createForBusiness(input) {
      if (input.businessId !== businessId || input.userId === "outsider" || input.userId === "viewer") return null;
      const now = new Date("2026-11-28T10:00:00Z");
      const customer = { id: randomUUID(), businessId: input.businessId, name: input.name, phone: input.phone ?? null, email: input.email ?? null, externalReference: input.externalReference ?? null, archivedAt: null, createdAt: now, updatedAt: now };
      customers.push(customer); return customer;
    },
    async updateForBusiness(input) {
      if (input.userId === "outsider" || input.userId === "viewer") return null;
      const customer = customers.find((item) => item.id === input.customerId && item.businessId === input.businessId);
      if (!customer) return null;
      Object.assign(customer, input.changes, { updatedAt: new Date("2026-11-28T11:00:00Z") }); return customer;
    },
    async canImportForBusiness(id, userId) { return canImport(id, userId); },
    async findCustomerImportConflicts(id, userId) {
      if (!canImport(id, userId)) return null;
      return customers.map((customer) => ({ externalReference: customer.externalReference, email: customer.email, phone: customer.phone }));
    },
    async importCustomersForBusiness(input) {
      if (!canImport(input.businessId, input.userId)) return null;
      const classification = classifyCustomerImportRows(input.rows, customerContactKeySet(customers));
      const now = new Date("2026-11-28T10:00:00Z");
      const created = classification.accepted.map((row) => ({ id: randomUUID(), businessId: input.businessId, name: row.name, phone: row.phone, email: row.email, externalReference: row.externalReference, archivedAt: null, createdAt: now, updatedAt: now }));
      customers.push(...created);
      return { inserted: created.length, customers: created, duplicates: classification.duplicates };
    },
    async listAliases() { return []; },
    async addAlias(input) {
      if (input.userId === "viewer" || input.userId === "outsider") return null;
      return { id: randomUUID(), businessId: input.businessId, customerId: input.customerId, alias: input.alias, normalizedAlias: input.alias.toUpperCase(), createdBy: input.userId, createdAt: new Date("2026-11-28T10:00:00Z") };
    },
    async removeAlias() { return true; },
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "viewer", "outsider", "accountant"].includes(token)) return { userId: token, sessionId: `session-${token}` }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  return buildApp({ env, logger: false, authService, customersService: createCustomersService(repository) });
}

describe("customer routes", () => {
  it("creates and lists customers in the selected business", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: " Jane Wanjiku ", phone: "0712345678", email: "jane@example.test", externalReference: "C-001" } });
      expect(created.statusCode).toBe(201);
      expect(created.json().data.customer).toMatchObject({ businessId, name: "Jane Wanjiku", phone: "0712345678", email: "jane@example.test", externalReference: "C-001" });
      const listed = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(listed.statusCode).toBe(200);
      expect(listed.json().data.customers).toHaveLength(1);
    } finally { await app.close(); }
  });

  it("allows viewers to list customers but prevents customer creation or editing", async () => {
    const app = await setup();
    try {
      expect((await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=viewer` } })).statusCode).toBe(200);
      expect((await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=viewer` }, payload: { name: "Blocked" } })).statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("searches customers and supports archive/restore without deleting historical records", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: "Jane Wanjiku", phone: "0712345678" } });
      const customerId = created.json().data.customer.id;
      const searched = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers?search=jane`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(searched.json().data.customers).toHaveLength(1);
      const archived = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${customerId}/archive`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(archived.statusCode).toBe(200);
      expect(archived.json().data.customer.archivedAt).toBeTruthy();
      const active = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(active.json().data.customers).toHaveLength(0);
      const all = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers?includeArchived=true`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(all.json().data.customers).toHaveLength(1);
      const restored = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${customerId}/restore`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(restored.statusCode).toBe(200);
      expect(restored.json().data.customer.archivedAt).toBeNull();
    } finally { await app.close(); }
  });

  it("prevents viewers from archiving or restoring customers", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: "Read Only" } });
      const id = created.json().data.customer.id;
      expect((await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/${id}/archive`, headers: { cookie: `${SESSION_COOKIE_NAME}=viewer` } })).statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("validates customer fields and hides cross-business IDs", async () => {
    const app = await setup();
    try {
      const invalid = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: "  ", email: "not-an-email" } });
      expect(invalid.statusCode).toBe(400);
      const missing = await app.inject({ method: "PATCH", url: `/api/v1/businesses/${businessId}/customers/${randomUUID()}`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: "Changed" } });
      expect(missing.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("previews valid, duplicate and rejected customer rows, then imports only valid rows", async () => {
    const app = await setup();
    try {
      await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: "Existing Customer", phone: "0711111111", email: "existing@example.test", externalReference: "C-OLD" } });
      const csv = [
        "Customer Name,Phone,Email,Customer Reference",
        "Jane Wanjiku,0722000001,jane@example.test,C-001",
        "Existing Customer,0711111111,existing@example.test,C-OLD",
        "Broken Row,,not-an-email,",
        "Jane Again,,jane@example.test,",
        "Jane Wanjiku,0722000009,,",
      ].join("\n");
      const form = multipartUpload(csv);
      const preview = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/preview`, headers: { ...{ cookie: `${SESSION_COOKIE_NAME}=owner` }, "content-type": form.contentType }, payload: form.body });
      expect(preview.statusCode).toBe(201);
      const data = preview.json().data.preview;
      expect(data.mapping).toEqual({ name: 0, phone: 1, email: 2, externalReference: 3 });
      expect(data.summary).toEqual({ totalRows: 5, validRows: 2, duplicateRows: 2, rejectedRows: 1 });
      expect(data.rows.map((row: { status: string }) => row.status)).toEqual(["VALID", "DUPLICATE", "REJECTED", "DUPLICATE", "VALID"]);

      const validRows = data.rows.filter((row: { status: string }) => row.status === "VALID").map((row: { normalized: unknown }) => row.normalized);
      const confirmed = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/confirm`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { rows: validRows } });
      expect(confirmed.statusCode).toBe(200);
      expect(confirmed.json().data.result).toMatchObject({ inserted: 2, duplicateRows: 0, rejectedRows: 0 });
      const listed = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(listed.json().data.customers).toHaveLength(3);

      const repeated = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/confirm`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { rows: validRows } });
      expect(repeated.statusCode).toBe(200);
      expect(repeated.json().data.result).toMatchObject({ inserted: 0, duplicateRows: 2, rejectedRows: 0 });
    } finally { await app.close(); }
  });

  it("revalidates submitted rows and rechecks duplicates at confirmation", async () => {
    const app = await setup();
    try {
      await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { name: "Existing Customer", email: "existing@example.test" } });
      const confirmed = await app.inject({
        method: "POST",
        url: `/api/v1/businesses/${businessId}/customers/imports/confirm`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner` },
        payload: { rows: [
          { rowNumber: 2, name: "Duplicate Email", email: "existing@example.test" },
          { rowNumber: 3, name: "", email: "not-an-email" },
          { rowNumber: 4, name: "Brand New", phone: "0722000002" },
        ] },
      });
      expect(confirmed.statusCode).toBe(200);
      expect(confirmed.json().data.result).toMatchObject({ inserted: 1, duplicateRows: 1, rejectedRows: 1 });
      expect(confirmed.json().data.result.issues.map((issue: { rowNumber: number }) => issue.rowNumber)).toEqual([2, 3]);
    } finally { await app.close(); }
  });

  it("restricts customer imports to owners, admins and accounting staff", async () => {
    const app = await setup();
    try {
      const form = multipartUpload("Customer Name\nJane\n");
      const viewerPreview = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/preview`, headers: { ...{ cookie: `${SESSION_COOKIE_NAME}=viewer` }, "content-type": form.contentType }, payload: form.body });
      expect(viewerPreview.statusCode).toBe(404);
      const outsiderConfirm = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/confirm`, headers: { cookie: `${SESSION_COOKIE_NAME}=outsider` }, payload: { rows: [{ name: "Blocked" }] } });
      expect(outsiderConfirm.statusCode).toBe(404);
      const accountantForm = multipartUpload("Customer Name\nJane\n");
      const accountantPreview = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/preview`, headers: { ...{ cookie: `${SESSION_COOKIE_NAME}=accountant` }, "content-type": accountantForm.contentType }, payload: accountantForm.body });
      expect(accountantPreview.statusCode).toBe(201);
    } finally { await app.close(); }
  });

  it("rejects invalid mappings and unsupported customer import file types", async () => {
    const app = await setup();
    try {
      const invalidMapping = multipartUpload("Customer Name\nJane\n", { mapping: { name: 9 } });
      const rejectedMapping = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/preview`, headers: { ...{ cookie: `${SESSION_COOKIE_NAME}=owner` }, "content-type": invalidMapping.contentType }, payload: invalidMapping.body });
      expect(rejectedMapping.statusCode).toBe(400);
      const unsupported = multipartUpload("Customer Name\nJane\n", { filename: "customers.txt", mimetype: "text/plain" });
      const rejectedFile = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/customers/imports/preview`, headers: { ...{ cookie: `${SESSION_COOKIE_NAME}=owner` }, "content-type": unsupported.contentType }, payload: unsupported.body });
      expect(rejectedFile.statusCode).toBe(400);
    } finally { await app.close(); }
  });
});
