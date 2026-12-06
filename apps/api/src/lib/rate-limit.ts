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
