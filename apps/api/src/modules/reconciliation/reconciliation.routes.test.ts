import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createReconciliationService, type ReconciliationRepository } from "./reconciliation.service.js";
import type { ReconciliationRunDetail } from "./reconciliation.repository.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const runId = "33333333-3333-4333-8333-333333333333";
const run: ReconciliationRunDetail = {
  run: { id: runId, businessId, initiatedBy: "owner", status: "COMPLETED", idempotencyKey: "request-123", rulesVersion: "v1", periodStart: null, periodEnd: null, transactionCount: 1, invoiceCount: 1, matchedCount: 1, suggestedCount: 0, unmatchedCount: 0, startedAt: "2026-11-28T10:00:00.000Z", completedAt: "2026-11-28T10:00:01.000Z" },
  proposals: [], results: [],
};

async function setup() {
  const repository: ReconciliationRepository = {
    async loadInput() { return { transactions: [], invoices: [] }; },
    async findRunByIdempotencyKey() { return null; },
    createRunWithResults: vi.fn(async () => run),
    async listRuns(_businessId, userId) { return userId === "outsider" ? null : { runs: [run.run], total: 1 }; },
    async findRun(_businessId, id, userId) { return userId === "outsider" || id !== runId ? null : run; },
  };
  const service = createReconciliationService(repository);
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "outsider"].includes(token)) return { userId: token, sessionId: `session-${token}` }; throw new Error("Invalid session"); },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  return { app: await buildApp({ env, logger: false, authService, reconciliationService: service }), repository };
}

describe("reconciliation routes", () => {
  it("creates a run using the idempotency key and optional period", async () => {
    const { app, repository } = await setup();
    try {
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-runs`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "request-123" }, payload: { period: { startDate: "2026-11-01", endDate: "2026-11-30" } } });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.run).toMatchObject({ id: runId, status: "COMPLETED" });
      expect(repository.createRunWithResults).toHaveBeenCalled();
    } finally { await app.close(); }
  });

  it("requires a valid idempotency key and valid period", async () => {
    const { app } = await setup();
    try {
      const missing = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-runs`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: {} });
      expect(missing.statusCode).toBe(400);
      const invalid = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-runs`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "request-123" }, payload: { period: { startDate: "2026-12-31", endDate: "2026-11-01" } } });
      expect(invalid.statusCode).toBe(400);
    } finally { await app.close(); }
  });

  it("lists and retrieves persisted run details", async () => {
    const { app } = await setup();
    try {
      const list = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-runs`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(list.statusCode).toBe(200);
      expect(list.json().data).toMatchObject({ runs: [run.run], total: 1 });
      const filtered = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-runs?page=2&pageSize=10&startDate=2026-11-01&endDate=2026-11-30`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(filtered.statusCode).toBe(200);
      const invalidFilters = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-runs?startDate=2026-12-01&endDate=2026-11-01`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(invalidFilters.statusCode).toBe(400);
      const detail = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-runs/${runId}`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` } });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().data).toEqual(run);
    } finally { await app.close(); }
  });

  it("rejects unauthenticated requests and hides inaccessible business runs", async () => {
    const { app } = await setup();
    try {
      const unauthenticated = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-runs` });
      expect(unauthenticated.statusCode).toBe(401);
      const denied = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/reconciliation-runs`, headers: { cookie: `${SESSION_COOKIE_NAME}=outsider` } });
      expect(denied.statusCode).toBe(404);
    } finally { await app.close(); }
  });
});
