import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { ReportBrandingService } from "./reports.branding.js";
import type { PracticeReportsService } from "./reports.practice.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const workspaceId = "11111111-1111-4111-8111-111111111111";

async function setup() {
  const brandingService: ReportBrandingService = {
    get: vi.fn(async (_workspaceId, userId) => userId === "outsider" ? null : {
      workspaceId, practiceName: "North Star Accountants", accentColor: "#0B4F6C", footerNote: null, isDefault: false, updatedAt: "2026-11-28T10:00:00.000Z",
    }),
    update: vi.fn(async (input) => input.userId === "outsider" ? null : {
      workspaceId, practiceName: input.practiceName, accentColor: input.accentColor, footerNote: input.footerNote, isDefault: false, updatedAt: "2026-11-28T10:00:00.000Z",
    }),
  };
  const practiceService: PracticeReportsService = {
    activity: vi.fn(async () => ({ clients: [], events: [], actors: [{ userId: "owner", name: "Owner" }], nextCursor: null, hasMore: false })),
    analytics: vi.fn(async () => ({
      workspaceId, workspaceName: "North Star", from: null, to: null,
      businesses: [{ businessId: "b1", businessName: "Client Ltd", currency: "KES", paymentVolumeMinor: "10000", allocatedMinor: "5000", unallocatedMinor: "5000", outstandingInvoicesMinor: "3000", openExceptions: 1, reconciliationRuns: 2, lastReconciliationAt: null }],
      totals: { paymentVolumeMinor: "10000", allocatedMinor: "5000", unallocatedMinor: "5000", outstandingInvoicesMinor: "3000", openExceptions: 1, reconciliationRuns: 2 },
      exceptionBreakdown: [{ type: "UNPAID_INVOICE", count: 1 }],
    })),
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "outsider"].includes(token)) return { userId: token, sessionId: "session-" + token }; throw new Error("Invalid session"); },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  return { app: await buildApp({ env, logger: false, authService, brandingService, practiceService }), brandingService, practiceService };
}

describe("Band 1 report studio and practice routes", () => {
  it("reads and updates workspace branding for members only", async () => {
    const { app, brandingService } = await setup();
    try {
      const read = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/report-branding`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(read.statusCode).toBe(200);
      expect(read.json().data.branding.practiceName).toBe("North Star Accountants");
      const updated = await app.inject({ method: "PUT", url: `/api/v1/workspaces/${workspaceId}/report-branding`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { practiceName: "New Practice", accentColor: "#0B4F6C", footerNote: "Confidential" } });
      expect(updated.statusCode).toBe(200);
      expect(brandingService.update).toHaveBeenCalledWith(expect.objectContaining({ workspaceId, practiceName: "New Practice" }));
      const denied = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/report-branding`, headers: { cookie: `${SESSION_COOKIE_NAME}=outsider` } });
      expect(denied.statusCode).toBe(404);
    } finally { await app.close(); }
  });

  it("rejects unreadable accent colours and logo-style fields", async () => {
    const { app, brandingService } = await setup();
    try {
      const light = await app.inject({ method: "PUT", url: `/api/v1/workspaces/${workspaceId}/report-branding`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { practiceName: "P", accentColor: "#777777" } });
      expect(light.statusCode).toBe(400);
      const tooLight = await app.inject({ method: "PUT", url: `/api/v1/workspaces/${workspaceId}/report-branding`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { practiceName: "P", accentColor: "#FFFFFF" } });
      expect(tooLight.statusCode).toBe(400);
      const logoUrl = await app.inject({ method: "PUT", url: `/api/v1/workspaces/${workspaceId}/report-branding`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { practiceName: "P", accentColor: "#0B4F6C", logoUrl: "https://example.test/logo.png" } });
      expect(logoUrl.statusCode).toBe(400);
      expect(brandingService.update).not.toHaveBeenCalled();
    } finally { await app.close(); }
  });

  it("serves practice activity, analytics and CSV export", async () => {
    const { app, practiceService } = await setup();
    try {
      const activity = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/activity?limit=25&actorUserId=11111111-1111-4111-8111-111111111111`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(activity.statusCode).toBe(200);
      expect(activity.json().data.actors).toEqual([{ userId: "owner", name: "Owner" }]);
      expect(practiceService.activity).toHaveBeenCalledWith(workspaceId, "owner", { limit: 25, actorUserId: "11111111-1111-4111-8111-111111111111" });
      const cursor = "2026-11-28T10:00:00.123456Z|11111111-1111-4111-8111-111111111111";
      const nextPage = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/activity?limit=25&cursor=${encodeURIComponent(cursor)}`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(nextPage.statusCode).toBe(200);
      expect(practiceService.activity).toHaveBeenLastCalledWith(workspaceId, "owner", { limit: 25, cursor });
      const badCursor = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/activity?cursor=not-a-cursor`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(badCursor.statusCode).toBe(400);
      const badActor = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/activity?actorUserId=not-a-uuid`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(badActor.statusCode).toBe(400);
      const analytics = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/analytics`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(analytics.statusCode).toBe(200);
      expect(analytics.json().data.totals.paymentVolumeMinor).toBe("10000");
      const csv = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/analytics/export`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(csv.statusCode).toBe(200);
      expect(csv.headers["content-type"]).toContain("text/csv");
      expect(csv.body).toContain("Client Ltd");
      expect(csv.body).toContain("TOTAL");
      const invalid = await app.inject({ method: "GET", url: `/api/v1/workspaces/${workspaceId}/analytics?from=2026-11-20&to=2026-11-01`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(invalid.statusCode).toBe(400);
    } finally { await app.close(); }
  });
});
