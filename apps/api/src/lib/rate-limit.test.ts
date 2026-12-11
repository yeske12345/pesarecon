import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase, type DatabaseClient } from "@ujumu/database";
import { createPostgresRateLimiter, createRateLimiter } from "./rate-limit.js";
import { createPostgresAuthRateLimitHook } from "../modules/auth/auth.rate-limit.js";
import { RateLimitError } from "../modules/auth/auth.errors.js";
import type { FastifyReply, FastifyRequest } from "fastify";

describe("rate-limit", () => {
  it("enforces in-memory rate limits and resets after window", () => {
    let nowMs = 1_000_000;
    const limiter = createRateLimiter({ limit: 2, windowMs: 10_000, now: () => nowMs });

    expect(limiter.check("k1").allowed).toBe(true);
    expect(limiter.check("k1").allowed).toBe(true);
    const blocked = limiter.check("k1");
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);

    nowMs += 10_001;
    expect(limiter.check("k1").allowed).toBe(true);
  });

  const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  const describeDb = databaseUrl ? describe : describe.skip;

  describeDb("createPostgresRateLimiter", () => {
    let db: DatabaseClient;
    const namespace = `test_rl_${Date.now()}`;
    const authNamespace = `test_auth_rl_${Date.now()}`;

    beforeAll(() => {
      db = createDatabase({ url: databaseUrl! });
    });

    afterAll(async () => {
      await db.sql`DELETE FROM rate_limit_buckets WHERE starts_with(bucket_key, ${namespace + ":"}) OR starts_with(bucket_key, ${authNamespace + ":"})`;
      await db.close();
    });

    it("enforces atomic limits under concurrent requests and isolates keys", async () => {
      // Separate limiter instances share the same PostgreSQL bucket state.
      const limiter = createPostgresRateLimiter({
        getDb: () => db,
        namespace,
        limit: 5,
        windowMs: 60_000,
        cleanupProbability: 0,
      });
      const secondInstance = createPostgresRateLimiter({
        getDb: () => db,
        namespace,
        limit: 5,
        windowMs: 60_000,
        cleanupProbability: 0,
      });

      const keyA = `tenant:t1:key:k1:${Date.now()}`;
      const keyB = `tenant:t2:key:k1:${Date.now()}`;

      const results = await Promise.all(
        Array.from({ length: 10 }, (_, index) => (index % 2 === 0 ? limiter : secondInstance).check(keyA))
      );
      const allowedCount = results.filter((r) => r.allowed).length;
      const blockedCount = results.filter((r) => !r.allowed).length;

      expect(allowedCount).toBe(5);
      expect(blockedCount).toBe(5);

      const otherTenant = await limiter.check(keyB);
      expect(otherTenant.allowed).toBe(true);
      expect(otherTenant.remaining).toBe(4);
    });

    it("shares authentication login limits across independent API hook instances", async () => {
      const firstInstance = createPostgresAuthRateLimitHook(() => db, {
        namespace: authNamespace,
        maxRequests: 10,
        windowMs: 15 * 60_000,
      });
      const secondInstance = createPostgresAuthRateLimitHook(() => db, {
        namespace: authNamespace,
        maxRequests: 10,
        windowMs: 15 * 60_000,
      });
      const request = {
        ip: "198.51.100.77",
        url: "/api/v1/auth/login",
        routeOptions: { url: "/login" },
      } as FastifyRequest;
      const reply = { header: vi.fn() } as unknown as FastifyReply;
      const invoke = (hook: typeof firstInstance) =>
        (hook as unknown as (request: FastifyRequest, reply: FastifyReply) => Promise<void>)(request, reply);

      for (let attempt = 0; attempt < 10; attempt += 1) {
        await invoke(attempt % 2 === 0 ? firstInstance : secondInstance);
      }
      await expect(invoke(secondInstance)).rejects.toBeInstanceOf(RateLimitError);
      expect(reply.header).toHaveBeenCalledWith("retry-after", expect.any(String));
    });

    it("resets bucket after window expires", async () => {
      const limiter = createPostgresRateLimiter({
        getDb: () => db,
        namespace,
        limit: 1,
        windowMs: 1_000,
        cleanupProbability: 0,
      });

      const key = `expiry:${Date.now()}`;
      expect((await limiter.check(key)).allowed).toBe(true);
      expect((await limiter.check(key)).allowed).toBe(false);

      await db.sql`
        UPDATE rate_limit_buckets
        SET expires_at = now() - interval '1 second'
        WHERE bucket_key = ${`${namespace}:${key}`}
      `;

      expect((await limiter.check(key)).allowed).toBe(true);
    });
  });
});
