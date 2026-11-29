import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createBusinessesService, type BusinessesRepository, type BusinessRecord, type PaymentAccountRecord, type BusinessSetupRecord } from "./businesses.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const workspaceId = "11111111-1111-4111-8111-111111111111";

function setup() {
  const businesses: BusinessRecord[] = [];
  const accounts: PaymentAccountRecord[] = [];
  const repository: BusinessesRepository = {
    async createForWorkspace(input) {
      const record: BusinessRecord = { id: randomUUID(), workspaceId: input.workspaceId, name: input.name, businessType: input.businessType ?? null, registrationNumber: input.registrationNumber ?? null, currency: "KES", timezone: "Africa/Nairobi", isActive: true, role: "BUSINESS_ADMIN", createdAt: new Date("2026-11-28T10:00:00Z"), updatedAt: new Date("2026-11-28T10:00:00Z") };
      businesses.push(record); return record;
    },
    async createForWorkspaceWithPaymentAccount(input) {
      const business: BusinessRecord = { id: randomUUID(), workspaceId: input.workspaceId, name: input.name, businessType: input.businessType ?? null, registrationNumber: input.registrationNumber ?? null, currency: "KES", timezone: "Africa/Nairobi", isActive: true, role: "BUSINESS_ADMIN", createdAt: new Date("2026-11-28T10:00:00Z"), updatedAt: new Date("2026-11-28T10:00:00Z") };
      const paymentAccount: PaymentAccountRecord = { id: randomUUID(), businessId: business.id, accountType: input.paymentAccount.accountType, accountIdentifier: input.paymentAccount.accountIdentifier, displayName: input.paymentAccount.displayName ?? null, isActive: true, createdAt: business.createdAt, updatedAt: business.updatedAt };
      businesses.push(business); accounts.push(paymentAccount); return { business, paymentAccount } satisfies BusinessSetupRecord;
    },
    async listForWorkspace(id, userId) { return businesses.filter((b) => b.workspaceId === id && userId === "user-a"); },
    async findForUser(id, userId) { return businesses.find((b) => b.id === id && userId === "user-a") ?? null; },
    async updateForUser(id, userId, changes) { const b = await this.findForUser(id, userId); if (!b) return null; Object.assign(b, changes); return b; },
    async archiveForUser(id, userId) { const b = await this.findForUser(id, userId); if (!b) return null; b.isActive = false; return b; },
    async restoreForUser(id, userId) { const b = await this.findForUser(id, userId); if (!b || b.isActive) return null; b.isActive = true; return b; },
    async deleteEmptyForUser(id, userId) { const index = businesses.findIndex((b) => b.id === id && userId === "user-a" && !b.isActive); if (index < 0) return false; const [removed] = businesses.splice(index, 1); for (let i = accounts.length - 1; i >= 0; i--) if (accounts[i]?.businessId === id) accounts.splice(i, 1); return Boolean(removed); },
    async listPaymentAccounts(id, userId) { return await this.findForUser(id, userId) ? accounts.filter((a) => a.businessId === id) : null; },
    async createPaymentAccount(input) { if (!(await this.findForUser(input.businessId, input.userId))) return null; const a: PaymentAccountRecord = { id: randomUUID(), businessId: input.businessId, accountType: input.accountType, accountIdentifier: input.accountIdentifier, displayName: input.displayName ?? null, isActive: true, createdAt: new Date(), updatedAt: new Date() }; accounts.push(a); return a; },
    async updatePaymentAccount(input) { const a = accounts.find((x) => x.id === input.accountId && x.businessId === input.businessId); if (!a || input.userId !== "user-a") return null; Object.assign(a, input.changes); return a; },
    async setMemberRole(input) { return input.actorUserId === "user-a" && Boolean(await this.findForUser(input.businessId, input.actorUserId)); },
    async removeMember(input) { return input.actorUserId === "user-a" && Boolean(await this.findForUser(input.businessId, input.actorUserId)); },
    async listMembers(_businessId, actorUserId) { return actorUserId === "user-a" ? [] : null; },
    async listWorkspaceMembersForBusiness(_businessId, actorUserId) { return actorUserId === "user-a" ? [{ userId: "user-a", email: "a@example.test", fullName: "Owner", role: "OWNER" }] : null; },
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (token === "a") return { userId: "user-a", sessionId: "sa" }; if (token === "b") return { userId: "user-b", sessionId: "sb" }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  return buildApp({ env, logger: false, authService, businessesService: createBusinessesService(repository) });
}

describe("business and payment-account routes", () => {
  it("creates a business and grants its creator BUSINESS_ADMIN", async () => {
    const app = await setup();
    try {
      const r = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: " Acme Traders ", businessType: "Retail" } });
      expect(r.statusCode).toBe(201);
      expect(r.json().data.business).toMatchObject({ name: "Acme Traders", role: "BUSINESS_ADMIN", currency: "KES", isActive: true });
    } finally { await app.close(); }
  });

  it("creates a business and its initial payment account in one setup request", async () => {
    const app = await setup();
    try {
      const response = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses/setup`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Atomic Client", paymentAccount: { accountType: "TILL", accountIdentifier: "889900", displayName: "Main Till" } } });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.business).toMatchObject({ name: "Atomic Client", role: "BUSINESS_ADMIN" });
      expect(response.json().data.paymentAccount).toMatchObject({ accountType: "TILL", accountIdentifier: "889900" });
    } finally { await app.close(); }
  });

  it("hides businesses from users without workspace or business membership", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Private Client" } });
      const id = created.json().data.business.id;
      const outsider = await app.inject({ method: "GET", url: `/api/v1/businesses/${id}`, headers: { cookie: `${SESSION_COOKIE_NAME}=b` } });
      expect(outsider.statusCode).toBe(404);
      expect(outsider.json().error.code).toBe("NOT_FOUND");
    } finally { await app.close(); }
  });

  it("lists and updates business member roles only for business administrators", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Membership Client" } });
      const businessId = created.json().data.business.id;
      const members = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/members`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` } });
      expect(members.statusCode).toBe(200);
      expect(members.json().data.members).toEqual([]);
      const updated = await app.inject({ method: "PUT", url: `/api/v1/businesses/${businessId}/members`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { userId: randomUUID(), role: "ACCOUNTANT" } });
      expect(updated.statusCode).toBe(200);
      const denied = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/members`, headers: { cookie: `${SESSION_COOKIE_NAME}=b` } });
      expect(denied.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("allows an administrator to remove a member from one business", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Member Removal Client" } });
      const businessId = created.json().data.business.id;
      const memberUserId = randomUUID();
      const removed = await app.inject({ method: "DELETE", url: `/api/v1/businesses/${businessId}/members/${memberUserId}`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` } });
      expect(removed.statusCode).toBe(200);
      expect(removed.json().data.removed).toBe(true);
    } finally { await app.close(); }
  });

  it("lists eligible workspace members only for a business administrator", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Eligible Members Client" } });
      const businessId = created.json().data.business.id;
      const allowed = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/eligible-members`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` } });
      expect(allowed.statusCode).toBe(200);
      expect(allowed.json().data.members[0]).toMatchObject({ userId: "user-a", role: "OWNER" });
      const denied = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/eligible-members`, headers: { cookie: `${SESSION_COOKIE_NAME}=b` } });
      expect(denied.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("allows an authorized administrator to permanently delete an empty business", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: "/api/v1/workspaces/" + workspaceId + "/businesses", headers: { cookie: SESSION_COOKIE_NAME + "=a" }, payload: { name: "Empty Client To Delete" } });
      const businessId = created.json().data.business.id;
      const activeDelete = await app.inject({ method: "DELETE", url: "/api/v1/businesses/" + businessId, headers: { cookie: SESSION_COOKIE_NAME + "=a" } });
      expect(activeDelete.statusCode).toBe(404);
      const archived = await app.inject({ method: "POST", url: "/api/v1/businesses/" + businessId + "/archive", headers: { cookie: SESSION_COOKIE_NAME + "=a" } });
      expect(archived.statusCode).toBe(200);
      const deleted = await app.inject({ method: "DELETE", url: "/api/v1/businesses/" + businessId, headers: { cookie: SESSION_COOKIE_NAME + "=a" } });
      expect(deleted.statusCode).toBe(200);
      expect(deleted.json().data.deleted).toBe(true);
      const missing = await app.inject({ method: "GET", url: "/api/v1/businesses/" + businessId, headers: { cookie: SESSION_COOKIE_NAME + "=a" } });
      expect(missing.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("allows an authorized administrator to restore an archived business", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Restorable Client" } });
      const businessId = created.json().data.business.id;
      const archived = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/archive`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` } });
      expect(archived.json().data.business.isActive).toBe(false);
      const restored = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/restore`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` } });
      expect(restored.statusCode).toBe(200);
      expect(restored.json().data.business).toMatchObject({ id: businessId, isActive: true });
    } finally { await app.close(); }
  });

  it("creates payment accounts within a business and validates account types", async () => {
    const app = await setup();
    try {
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${workspaceId}/businesses`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { name: "Account Client" } });
      const id = created.json().data.business.id;
      const account = await app.inject({ method: "POST", url: `/api/v1/businesses/${id}/payment-accounts`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { accountType: "PAYBILL", accountIdentifier: "123456", displayName: "Main Paybill" } });
      expect(account.statusCode).toBe(201);
      expect(account.json().data.paymentAccount).toMatchObject({ businessId: id, accountType: "PAYBILL", accountIdentifier: "123456" });
      const corrected = await app.inject({ method: "PATCH", url: `/api/v1/businesses/${id}/payment-accounts/${account.json().data.paymentAccount.id}`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { accountType: "TILL" } });
      expect(corrected.statusCode).toBe(200);
      expect(corrected.json().data.paymentAccount).toMatchObject({ accountType: "TILL", accountIdentifier: "123456" });
      const invalidUpdate = await app.inject({ method: "PATCH", url: `/api/v1/businesses/${id}/payment-accounts/${account.json().data.paymentAccount.id}`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { accountType: "BANK" } });
      expect(invalidUpdate.statusCode).toBe(400);
      const invalid = await app.inject({ method: "POST", url: `/api/v1/businesses/${id}/payment-accounts`, headers: { cookie: `${SESSION_COOKIE_NAME}=a` }, payload: { accountType: "BANK", accountIdentifier: "1" } });
      expect(invalid.statusCode).toBe(400);
    } finally { await app.close(); }
  });
});
