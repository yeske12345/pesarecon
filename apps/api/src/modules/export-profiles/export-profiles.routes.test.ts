import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createExportProfilesService, type ExportProfilesRepository } from "./export-profiles.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const otherBusinessId = "99999999-9999-4999-8999-999999999999";

function fakeRepository(audit: (input: unknown) => void): ExportProfilesRepository {
  return {
    async listCounts(bizId) {
      return bizId === businessId ? { businessName: "Acme Traders", counts: { EXPENSES: 1, INVOICES: 2, PAYMENTS: 0 } } : null;
    },
    async loadDataset(bizId, _userId, entity) {
      if (bizId !== businessId) return null;
      return {
        businessName: "Acme Traders",
        currency: "KES",
        rows:
          entity === "EXPENSES"
            ? [{ sourceId: "expense-1", status: "RECORDED", expenseDate: "2026-11-01", dueDate: null, supplier: "=SUM(A1)", description: "Rent, November", category: "Rent", amountMinor: "125000", currency: "KES" }]
            : [],
      };
    },
    async auditExport(input) {
      audit(input);
    },
  };
}

async function setup() {
  const audit = vi.fn();
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) {
      if (["owner", "viewer", "outsider"].includes(token)) return { userId: token, sessionId: `session-${token}` };
      throw new Error("Invalid session");
    },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  const app = await buildApp({
    env,
    logger: false,
    authService,
    exportProfilesService: createExportProfilesService(fakeRepository(audit)),
  });
  return { app, audit };
}

const cookie = (token: string) => ({ cookie: `${SESSION_COOKIE_NAME}=${token}` });

describe("accounting export profile routes", () => {
  it("requires authentication and returns profile counts for the business", async () => {
    const { app } = await setup();
    try {
      expect((await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/export-profiles` })).statusCode).toBe(401);
      const listed = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/export-profiles`, headers: cookie("viewer") });
      expect(listed.statusCode).toBe(200);
      expect(listed.json().data.counts).toEqual({ EXPENSES: 1, INVOICES: 2, PAYMENTS: 0 });
      expect(listed.json().data.profiles.map((profile: { id: string }) => profile.id)).toEqual([
        "QUICKBOOKS_ONLINE",
        "XERO",
        "SAGE",
        "ZOHO_BOOKS",
      ]);
      const foreign = await app.inject({ method: "GET", url: `/api/v1/businesses/${otherBusinessId}/export-profiles`, headers: cookie("owner") });
      expect(foreign.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("previews counts and exports protected CSV with an audit record", async () => {
    const { app, audit } = await setup();
    try {
      const preview = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/export-profiles/XERO/EXPENSES/preview`, headers: cookie("viewer") });
      expect(preview.statusCode).toBe(200);
      expect(preview.json().data.preview.totalRows).toBe(1);
      expect(preview.json().data.preview.sampleRows[0].amount).toBe("1250.00");
      expect(preview.json().data.preview.limitations.length).toBeGreaterThan(0);

      const exported = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/export-profiles/XERO/EXPENSES/export`, headers: cookie("viewer") });
      expect(exported.statusCode).toBe(200);
      expect(exported.headers["content-type"]).toContain("text/csv");
      expect(exported.body).toContain("'=SUM(A1)");
      expect(exported.body).toContain("1250.00");
      expect(audit).toHaveBeenCalledWith(expect.objectContaining({ businessId, entity: "EXPENSES", rowCount: 1 }));

      const badRange = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/export-profiles/XERO/EXPENSES/preview?from=2026-12-31&to=2026-01-01`, headers: cookie("owner") });
      expect(badRange.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
