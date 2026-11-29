import type { preHandlerHookHandler } from "fastify";
import { RateLimitError } from "./auth.errors.js";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface AuthRateLimitOptions {
  maxRequests?: number;
  windowMs?: number;
  now?: () => number;
}

/** In-memory per-process limiter suitable for the initial single-instance beta. */
export function createAuthRateLimitHook(
  options: AuthRateLimitOptions = {}
): preHandlerHookHandler {
  const maxRequests = options.maxRequests ?? 10;
  const windowMs = options.windowMs ?? 15 * 60 * 1_000;
  const now = options.now ?? Date.now;
  const buckets = new Map<string, RateLimitBucket>();

  return async (request, reply) => {
    const currentTime = now();
    const routeKey = request.routeOptions.url ?? request.url.split("?")[0] ?? "unknown";
    const key = `${request.ip}:${routeKey}`;
    let bucket = buckets.get(key);

    if (!bucket || currentTime >= bucket.resetAt) {
      bucket = { count: 0, resetAt: currentTime + windowMs };
      buckets.set(key, bucket);
    }

    if (bucket.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1_000));
      reply.header("retry-after", String(retryAfterSeconds));
      throw new RateLimitError(retryAfterSeconds);
    }

    bucket.count += 1;

    if (buckets.size > 10_000) {
      for (const [bucketKey, value] of buckets) {
        if (currentTime >= value.resetAt) buckets.delete(bucketKey);
      }
    }
  };
}
