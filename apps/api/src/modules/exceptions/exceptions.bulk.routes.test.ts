import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { BulkExceptionsRepository } from "./exceptions.bulk.js";

const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });
const businessId = "11111111-1111-4111-8111-111111111111";
const e1 = "22222222-2222-4222-8222-222222222222";
const e2 = "33333333-3333-4333-8333-333333333333";

async function setup(outcomes: Array<{ exceptionId: string; status: "SUCCEEDED" | "SKIPPED" | "FAILED"; message: string }> = [
  { exceptionId: e1, status: "SUCCEEDED", message: "Assigned for review." },
  { exceptionId: e2, status: "SKIPPED", message: "Exception is already resolved." },
]) {
  const bulk: BulkExceptionsRepository = {
    execute: vi.fn(async (input) => input.userId === "outsider" ? null : {
      operationId: "44444444-4444-4444-8444-444444444444", action: input.action, outcomes,
      succeeded: outcomes.filter((item) => item.status === "SUCCEEDED").length,
      failed: outcomes.filter((item) => item.status !== "SUCCEEDED").length,
      replayed: false,
    }),
  };
  const authService: AuthService = {
    async register() { throw new Error("Not used"); },
    async login() { throw new Error("Not used"); },
    async authenticateSession(token) { if (["owner", "outsider"].includes(token)) return { userId: token, sessionId: "session-" + token }; throw new Error("Invalid session"); },
    async logout() {},
    async getCurrentUser() { throw new Error("Not used"); },
  };
  return { app: await buildApp({ env, logger: false, authService, bulkExceptionsService: bulk }), bulk };
}

describe("bulk exception routes", () => {
  it("applies an explicitly selected bulk assignment with per-record outcomes", async () => {
    const { app, bulk } = await setup();
    try {
      const response = await app.inject({
        method: "POST", url: `/api/v1/businesses/${businessId}/exceptions/bulk`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "bulk-assign-1" },
        payload: { action: "ASSIGN", exceptionIds: [e1, e2], assignedTo: "55555555-5555-4555-8555-555555555555" },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data.result.succeeded).toBe(1);
      expect(response.json().data.result.outcomes[1].status).toBe("SKIPPED");
      expect(bulk.execute).toHaveBeenCalledWith(expect.objectContaining({ businessId, userId: "owner", action: "ASSIGN", assignedTo: "55555555-5555-4555-8555-555555555555" }));
    } finally { await app.close(); }
  });

  it("requires an idempotency key and rejects duplicate or malformed selections", async () => {
    const { app, bulk } = await setup();
    try {
      const noKey = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/exceptions/bulk`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner` }, payload: { action: "RESOLVE", exceptionIds: [e1], note: "Handled offline" } });
      expect(noKey.statusCode).toBe(400);
      const duplicates = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/exceptions/bulk`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "bulk-resolve-1" }, payload: { action: "RESOLVE", exceptionIds: [e1, e1], note: "Handled offline" } });
      expect(duplicates.statusCode).toBe(400);
      const empty = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/exceptions/bulk`, headers: { cookie: `${SESSION_COOKIE_NAME}=owner`, "idempotency-key": "bulk-resolve-2" }, payload: { action: "RESOLVE", exceptionIds: [], note: "Handled offline" } });
      expect(empty.statusCode).toBe(400);
      expect(bulk.execute).not.toHaveBeenCalled();
    } finally { await app.close(); }
  });

  it("returns not found for users without business access", async () => {
    const { app } = await setup();
    try {
      const response = await app.inject({
        method: "POST", url: `/api/v1/businesses/${businessId}/exceptions/bulk`,
        headers: { cookie: `${SESSION_COOKIE_NAME}=outsider`, "idempotency-key": "bulk-denied-1" },
        payload: { action: "DISMISS", exceptionIds: [e1], note: "Not mine" },
      });
      expect(response.statusCode).toBe(404);
    } finally { await app.close(); }
  });
});
