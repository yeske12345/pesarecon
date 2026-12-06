import type { DatabaseClient } from "@ujumu/database";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { parseQuery } from "./lib/validation.js";

const testEnv = loadEnv({
  NODE_ENV: "test",
  APP_NAME: "Ujumu",
  APP_VERSION: "0.1.0",
  LOG_LEVEL: "silent",
});

function fakeDatabase(
  checkHealth: () => Promise<{ ok: true; latencyMs: number }> = async () => ({
    ok: true,
    latencyMs: 1,
  })
): DatabaseClient {
  return {
    db: {} as DatabaseClient["db"],
    sql: {} as DatabaseClient["sql"],
    checkHealth,
    close: async () => {},
  };
}

describe("API foundation", () => {
  it("serves the liveness endpoint with the standard response envelope", async () => {
    const app = await buildApp({ env: testEnv, logger: false });
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health" });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        data: {
          status: "ok",
          service: "Ujumu",
          version: "0.1.0",
          environment: "test",
        },
      });
      expect(response.headers["x-request-id"]).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it("rejects cross-origin state-changing requests across the API", async () => {
    const app = await buildApp({ env: testEnv, database: null, logger: false });
    app.post("/api/v1/test/csrf", async (_request, reply) => reply.code(204).send());
    try {
      const crossOrigin = await app.inject({
        method: "POST",
        url: "/api/v1/test/csrf",
        headers: { origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
      });
      expect(crossOrigin.statusCode).toBe(403);
      expect(crossOrigin.json().error.code).toBe("FORBIDDEN");

      // SameSite cookies are sent between sibling subdomains, so an exact
      // Origin check must reject a hostile same-site origin too.
      const sameSiteSibling = await app.inject({
        method: "POST",
        url: "/api/v1/test/csrf",
        headers: { origin: "https://evil.ujumu.test", host: "api.ujumu.test", "sec-fetch-site": "same-site" },
      });
      expect(sameSiteSibling.statusCode).toBe(403);

      const sameOrigin = await app.inject({
        method: "POST",
        url: "/api/v1/test/csrf",
        headers: { origin: "http://localhost", host: "localhost", "sec-fetch-site": "same-origin" },
      });
      expect(sameOrigin.statusCode).toBe(204);

      const nonBrowserClient = await app.inject({ method: "POST", url: "/api/v1/test/csrf" });
      expect(nonBrowserClient.statusCode).toBe(204);
    } finally {
      await app.close();
    }
  });

  it("trusts forwarded client IP headers only from configured proxy addresses", async () => {
    const proxyEnv = loadEnv({ NODE_ENV: "test", TRUST_PROXY: "127.0.0.1" });
    const app = await buildApp({ env: proxyEnv, database: null, logger: false });
    app.get("/api/v1/test/client-ip", async (request) => ({ ip: request.ip }));
    try {
      const trustedProxy = await app.inject({
        method: "GET",
        url: "/api/v1/test/client-ip",
        remoteAddress: "127.0.0.1",
        headers: { "x-forwarded-for": "203.0.113.42" },
      });
      expect(trustedProxy.json().ip).toBe("203.0.113.42");

      const untrustedSource = await app.inject({
        method: "GET",
        url: "/api/v1/test/client-ip",
        remoteAddress: "127.0.0.2",
        headers: { "x-forwarded-for": "203.0.113.99" },
      });
      expect(untrustedSource.json().ip).toBe("127.0.0.2");
    } finally {
      await app.close();
    }
  });

  it("mounts the authentication routes in the versioned API", async () => {
    const app = await buildApp({ env: testEnv, database: null, logger: false });
    try {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
    }
  });

  it("mounts protected workspace routes in the versioned API", async () => {
    const app = await buildApp({ env: testEnv, database: null, logger: false });
    try {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/workspaces",
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
    }
  });

  it("reports readiness when the database is available", async () => {
    const app = await buildApp({ env: testEnv, database: fakeDatabase(), logger: false });
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health/ready" });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        data: {
          status: "ok",
          checks: { database: { status: "up", latencyMs: 1 } },
        },
      });
    } finally {
      await app.close();
    }
  });

  it("returns 503 when the database is not configured", async () => {
    const app = await buildApp({ env: testEnv, database: null, logger: false });
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health/ready" });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({
        data: {
          status: "unavailable",
          checks: { database: { status: "not_configured" } },
        },
      });
    } finally {
      await app.close();
    }
  });

  it("returns 503 without leaking database errors", async () => {
    const app = await buildApp({
      env: testEnv,
      database: fakeDatabase(async () => {
        throw new Error("password=secret connection refused");
      }),
      logger: false,
    });
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/health/ready" });
      const body = response.json();

      expect(response.statusCode).toBe(503);
      expect(body.data.checks.database).toEqual({
        status: "down",
        message: "Database connection failed.",
      });
      expect(JSON.stringify(body)).not.toContain("secret");
    } finally {
      await app.close();
    }
  });

  it("returns a consistent 404 error shape", async () => {
    const app = await buildApp({ env: testEnv, logger: false });
    try {
      const response = await app.inject({ method: "GET", url: "/api/v1/unknown" });
      const body = response.json();

      expect(response.statusCode).toBe(404);
      expect(body.error.code).toBe("NOT_FOUND");
      expect(body.error.requestId).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it("turns Zod validation failures into a consistent 400 response", async () => {
    const app = await buildApp({ env: testEnv, logger: false });
    app.get("/api/v1/test/validate", async (request) => {
      const query = parseQuery(
        z.object({ count: z.coerce.number().int().min(1) }),
        request.query
      );
      return { data: query };
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/test/validate?count=0",
      });
      const body = response.json();

      expect(response.statusCode).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details).toEqual([
        expect.objectContaining({ path: "count", code: "too_small" }),
      ]);
      expect(body.error.requestId).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it("honours a valid incoming request ID", async () => {
    const requestId = "11111111-1111-4111-8111-111111111111";
    const app = await buildApp({ env: testEnv, logger: false });
    try {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/health",
        headers: { "x-request-id": requestId },
      });

      expect(response.headers["x-request-id"]).toBe(requestId);
    } finally {
      await app.close();
    }
  });
});
