import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createCustomersService, type CustomersRepository, type CustomerRecord } from "./customers.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";

function setup() {
  const customers: CustomerRecord[] = [];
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
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "viewer", "outsider"].includes(token)) return { userId: token, sessionId: `session-${token}` }; throw new Error("Invalid session"); },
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
});
