import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { FinancialOperationsService } from "./financial-operations.service.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const transactionId = "22222222-2222-4222-8222-222222222222";
const invoiceId = "33333333-3333-4333-8333-333333333333";
const allocationId = "44444444-4444-4444-8444-444444444444";

async function setup() {
  const service: FinancialOperationsService = {
    createManualAllocation: vi.fn(async (input) => input.userId === "viewer" ? null : ({
      allocation: {
        id: allocationId, businessId: input.businessId, transactionId: input.transactionId,
        invoiceId: input.invoiceId, amountMinor: input.amountMinor, allocationType: "MANUAL",
        source: "MANUAL_REVIEW", createdBy: input.userId, createdAt: "2026-11-28T10:00:00.000Z",
      },
    })),
    rejectProposal: vi.fn(async (input) => ({proposalId:input.proposalId,status:"REJECTED" as const})),
    acceptProposal: vi.fn(async (input) => ({ allocation: { id: allocationId, businessId: input.businessId, transactionId, invoiceId, amountMinor: input.amountMinor ?? "2500", allocationType: "MANUAL", source: "RECONCILIATION", createdBy: input.userId, createdAt: "2026-11-28T10:00:00.000Z" } })),
    linkTransactionReversal: vi.fn(async (input) => ({ transactionId: input.transactionId, originalTransactionId: input.originalTransactionId, linked: true as const })),
    acceptProposalsBulk: vi.fn(async (input) => ({
      operationId: "66666666-6666-4666-8666-666666666666",
      outcomes: input.proposalIds.map((proposalId: string) => ({ proposalId, status: "SUCCEEDED" as const, message: "Allocated." })),
      succeeded: input.proposalIds.length, failed: 0, replayed: false,
    })),
    reverseAllocation: vi.fn(async (input) => ({
      reversal: {
        id: "55555555-5555-4555-8555-555555555555", allocationId: input.allocationId,
        amountMinor: input.amountMinor, reason: input.reason, reversedBy: input.userId,
        createdAt: "2026-11-28T10:00:00.000Z",
      },
    })),
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
    async authenticateSession(token) {
      if (["owner", "viewer"].includes(token)) return { userId: token, sessionId: "session-" + token };
      throw new Error("Invalid session");
    },
    async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
  };
  return { app: await buildApp({ env, logger: false, authService, financialOperationsService: service }), service };
}

describe("financial operations routes", () => {
  it("creates a manual allocation with a validated idempotency key", async () => {
    const { app, service } = await setup();
    try {
      const response = await app.inject({
        method: "POST", url: `/api/v1/businesses/${businessId}/transactions/${transactionId}/allocations`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "allocation-123" },
        payload: { invoiceId, amountMinor: "2500" },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.allocation).toMatchObject({ id: allocationId, amountMinor: "2500" });
      expect(service.createManualAllocation).toHaveBeenCalledWith({
        businessId, transactionId, userId: "owner", invoiceId, amountMinor: "2500", idempotencyKey: "allocation-123",
      });
    } finally { await app.close(); }
  });

  it("accepts a reconciliation proposal with an idempotency key", async () => {
    const { app, service } = await setup();
    const runId = "66666666-6666-4666-8666-666666666666";
    const proposalId = "77777777-7777-4777-8777-777777777777";
    try {
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-runs/${runId}/proposals/${proposalId}/accept`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "proposal-accept-1" }, payload: {} });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.allocation.source).toBe("RECONCILIATION");
      expect(service.acceptProposal).toHaveBeenCalledWith({ businessId, runId, proposalId, userId: "owner", amountMinor: undefined, idempotencyKey: "proposal-accept-1" });
    } finally { await app.close(); }
  });

  it("rejects a reconciliation proposal with an audit reason", async () => {
    const { app, service } = await setup();
    const runId = "66666666-6666-4666-8666-666666666666";
    const proposalId = "77777777-7777-4777-8777-777777777777";
    try {
      const response = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/reconciliation-runs/${runId}/proposals/${proposalId}/reject`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { reason: "Payer details do not agree." } });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({ proposalId, status: "REJECTED" });
      expect(service.rejectProposal).toHaveBeenCalledWith({ businessId, runId, proposalId, userId: "owner", reason: "Payer details do not agree." });
    } finally { await app.close(); }
  });

  it("reverses an allocation with a reason and idempotency key", async () => {
    const { app, service } = await setup();
    try {
      const response = await app.inject({
        method: "POST", url: `/api/v1/businesses/${businessId}/allocations/${allocationId}/reversals`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "reversal-123" },
        payload: { amountMinor: "500", reason: "Partial customer refund" },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.reversal).toMatchObject({ allocationId, amountMinor: "500" });
      expect(service.reverseAllocation).toHaveBeenCalledWith({
        businessId, allocationId, userId: "owner", amountMinor: "500",
        reason: "Partial customer refund", idempotencyKey: "reversal-123",
      });
    } finally { await app.close(); }
  });

  it("rejects missing idempotency keys, unauthenticated requests and viewers", async () => {
    const { app } = await setup();
    try {
      const url = `/api/v1/businesses/${businessId}/transactions/${transactionId}/allocations`;
      const missingKey = await app.inject({ method: "POST", url, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { invoiceId, amountMinor: "100" } });
      expect(missingKey.statusCode).toBe(400);
      const unauthenticated = await app.inject({ method: "POST", url, payload: { invoiceId, amountMinor: "100" } });
      expect(unauthenticated.statusCode).toBe(401);
      const viewer = await app.inject({ method: "POST", url, headers: { cookie: `${SESSION_COOKIE_NAME}=viewer`, "idempotency-key": "viewer-123" }, payload: { invoiceId, amountMinor: "100" } });
      expect(viewer.statusCode).toBe(404);
    } finally { await app.close(); }
  });
});
