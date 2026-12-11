import type { DatabaseClient } from "@ujumu/database";

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-process fixed-window limiter. It is intentionally not a distributed
 * limiter: a multi-instance deployment must put a shared limiter (for example
 * at the edge proxy) in front of these routes. Documented in the API reference.
 */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}) {
  const buckets = new Map<string, Bucket>();
  const now = options.now ?? (() => Date.now());

  return {
    check(key: string, cost = 1): RateLimitDecision {
      const current = now();
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= current) {
        bucket = { count: 0, resetAt: current + options.windowMs };
        buckets.set(key, bucket);
      }
      const allowed = bucket.count + cost <= options.limit;
      if (allowed) bucket.count += cost;
      return {
        allowed,
        remaining: Math.max(0, options.limit - bucket.count),
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - current) / 1_000)),
      };
    },
    reset(): void {
      buckets.clear();
    },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;

export interface PostgresRateLimiterOptions {
  getDb: () => DatabaseClient;
  namespace: string;
  limit: number;
  windowMs: number;
  cleanupProbability?: number;
}

/**
 * Durable PostgreSQL-backed fixed-window rate limiter.
 * Uses an atomic INSERT ... ON CONFLICT DO UPDATE so limits are shared across
 * API instances without Redis. Periodically prunes expired buckets.
 */
export function createPostgresRateLimiter(options: PostgresRateLimiterOptions) {
  const cleanupProbability = options.cleanupProbability ?? 0.02;

  return {
    async check(key: string, cost = 1): Promise<RateLimitDecision> {
      const db = options.getDb();
      const bucketKey = `${options.namespace}:${key}`;
      const windowMs = Math.max(1_000, Math.floor(options.windowMs));
      const limit = Math.max(1, Math.min(2_147_483_646, Math.floor(options.limit)));
      const safeCost = Math.max(1, Math.min(limit + 1, Math.floor(cost)));

      const rows = await db.sql<{
        count: number;
        expiresAt: Date | string;
      }[]>`
        INSERT INTO rate_limit_buckets (bucket_key, window_start, count, expires_at, updated_at)
        VALUES (
          ${bucketKey},
          now(),
          ${safeCost},
          now() + (${windowMs}::text || ' milliseconds')::interval,
          now()
        )
        ON CONFLICT (bucket_key) DO UPDATE
        SET
          window_start = CASE
            WHEN rate_limit_buckets.expires_at <= now() THEN now()
            ELSE rate_limit_buckets.window_start
          END,
          count = CASE
            WHEN rate_limit_buckets.expires_at <= now() THEN ${safeCost}
            ELSE LEAST(rate_limit_buckets.count::bigint + ${safeCost}::bigint, ${limit + 1}::bigint)::integer
          END,
          expires_at = CASE
            WHEN rate_limit_buckets.expires_at <= now() THEN now() + (${windowMs}::text || ' milliseconds')::interval
            ELSE rate_limit_buckets.expires_at
          END,
          updated_at = now()
        RETURNING
          count,
          expires_at AS "expiresAt"
      `;

      const row = rows[0]!;
      const count = Number(row.count);
      const expiresAtMs = new Date(row.expiresAt).getTime();
      const allowed = count <= limit;
      const remaining = Math.max(0, limit - count);
      const retryAfterSeconds = Math.max(1, Math.ceil((expiresAtMs - Date.now()) / 1_000));

      if (Math.random() < cleanupProbability) {
        void db.sql`
          DELETE FROM rate_limit_buckets
          WHERE bucket_key IN (
            SELECT bucket_key FROM rate_limit_buckets
            WHERE expires_at <= now()
            LIMIT 100
          )
        `.catch(() => undefined);
      }

      return { allowed, remaining, retryAfterSeconds };
    },
    async reset(keyPrefix?: string): Promise<void> {
      const db = options.getDb();
      const prefix = keyPrefix ? `${options.namespace}:${keyPrefix}` : `${options.namespace}:`;
      await db.sql`DELETE FROM rate_limit_buckets WHERE starts_with(bucket_key, ${prefix})`;
    },
  };
}

export type PostgresRateLimiter = ReturnType<typeof createPostgresRateLimiter>;
