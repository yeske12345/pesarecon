import type { DatabaseClient } from "@pesarecon/database";
import type { FastifyInstance } from "fastify";

/**
 * Decorates the Fastify instance with the database client (or null when the
 * environment has no DATABASE_URL). The server process owns the client
 * lifecycle; this plugin never closes it.
 */
export function registerDatabase(app: FastifyInstance, database: DatabaseClient | null): void {
  app.decorate("db", database);
}
