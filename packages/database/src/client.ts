import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type ISql } from "postgres";
import * as schema from "./schema/index.js";

export type SqlClient = ReturnType<typeof postgres>;
export type SqlExecutor = ISql;
export type Database = PostgresJsDatabase<typeof schema>;

export interface DatabaseConfig {
  /** PostgreSQL connection string. Never log this value. */
  url: string;
  maxConnections?: number;
  connectTimeoutSeconds?: number;
  idleTimeoutSeconds?: number;
}

export interface DatabaseHealth {
  ok: true;
  latencyMs: number;
}

export interface DatabaseClient {
  readonly db: Database;
  readonly sql: SqlClient;
  checkHealth(): Promise<DatabaseHealth>;
  close(): Promise<void>;
}

/**
 * Creates a lazily-connected PostgreSQL client and a typed Drizzle instance.
 * The client is not connected until the first query or health check.
 */
export function createDatabase(config: DatabaseConfig): DatabaseClient {
  const sql = postgres(config.url, {
    max: config.maxConnections ?? 10,
    connect_timeout: config.connectTimeoutSeconds ?? 5,
    idle_timeout: config.idleTimeoutSeconds ?? 30,
    onnotice: () => {
      // PostgreSQL notices are not useful in routine application logs.
    },
  });

  const db = drizzle(sql, { schema });
  let closed = false;

  return {
    db,
    sql,
    async checkHealth() {
      const startedAt = performance.now();
      await sql`select 1 as ok`;
      return {
        ok: true,
        latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      };
    },
    async close() {
      if (closed) return;
      closed = true;
      await sql.end({ timeout: 5 });
    },
  };
}
