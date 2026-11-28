import type { DatabaseClient } from "@pesarecon/database";
import type { HealthCheckData, ReadinessData } from "@pesarecon/shared";
import type { Env } from "../../config/env.js";

export function buildLiveness(env: Env): HealthCheckData {
  return {
    status: "ok",
    service: env.APP_NAME,
    version: env.APP_VERSION,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.max(0, Math.floor(process.uptime())),
  };
}

export async function buildReadiness(
  env: Env,
  database: DatabaseClient | null,
  onDatabaseError?: (error: unknown) => void
): Promise<ReadinessData> {
  const base = {
    service: env.APP_NAME,
    version: env.APP_VERSION,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  };

  if (!database) {
    return {
      ...base,
      status: "unavailable",
      checks: {
        database: {
          status: "not_configured",
          message: "DATABASE_URL is not configured.",
        },
      },
    };
  }

  try {
    const health = await database.checkHealth();
    return {
      ...base,
      status: "ok",
      checks: {
        database: {
          status: "up",
          latencyMs: health.latencyMs,
        },
      },
    };
  } catch (error) {
    onDatabaseError?.(error);
    return {
      ...base,
      status: "unavailable",
      checks: {
        database: {
          status: "down",
          message: "Database connection failed.",
        },
      },
    };
  }
}
