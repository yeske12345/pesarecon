import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { ReportsService } from "./reports.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const dataset = {
  businessId,
  businessName: "Client Ltd",
  currency: "KES",
  reportType: "SUMMARY" as const,
  periodLabel: "All time",
  columns: [{ key: "metric", header: "Metric" }, { key: "value", header: "Value" }],
  rows: [{ metric: "Imported", value: "KES 100.00" }],
};

async function setup() {
  const reportsService: ReportsService = { exportReport: vi.fn(async () => dataset) };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (token === "owner") return { userId: "owner", sessionId: "session-owner" }; throw new Error("Invalid session"); },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  return { app: await buildApp({ env, logger: false, authService, reportsService }), reportsService };
}

describe("report export routes", () => {
  it("returns a private CSV attachment for an authenticated business member", async () => {
    const { app, reportsService } = await setup();
    try {
      const response = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reports/SUMMARY/export?format=csv`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/csv");
      expect(response.headers["content-disposition"]).toContain("ujumu-summary-all-time.csv");
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(response.body).toContain("KES 100.00");
      expect(reportsService.exportReport).toHaveBeenCalledWith(businessId, "owner", "SUMMARY", { from: undefined, to: undefined });
    } finally { await app.close(); }
  });

  it("returns an XLSX attachment and rejects invalid date ranges", async () => {
    const { app, reportsService } = await setup();
    try {
      const xlsx = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reports/SUMMARY/export?format=xlsx`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(xlsx.statusCode).toBe(200);
      expect(Buffer.from(xlsx.rawPayload).subarray(0, 2).toString("ascii")).toBe("PK");
      const invalid = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reports/SUMMARY/export?format=csv&from=2026-11-20&to=2026-11-01`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(invalid.statusCode).toBe(400);
      expect(reportsService.exportReport).toHaveBeenCalledTimes(1);
    } finally { await app.close(); }
  });

  it("returns a private PDF attachment and passes the preparer label to the renderer", async () => {
    const { app } = await setup();
    try {
      const response = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reports/SUMMARY/export?format=pdf&preparedBy=North%20Star%20Accountants`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
      expect(response.headers["content-disposition"]).toContain("ujumu-summary-all-time.pdf");
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(response.body.startsWith("%PDF-1.4")).toBe(true);
      expect(response.body).toContain("Prepared by: North Star Accountants");
    } finally { await app.close(); }
  });

  it("rejects unauthenticated exports", async () => {
    const { app } = await setup();
    try {
      const response = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reports/SUMMARY/export?format=csv` });
      expect(response.statusCode).toBe(401);
    } finally { await app.close(); }
  });
});
