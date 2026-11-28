import { createDatabase, type DatabaseClient } from "@pesarecon/database";
import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { loadEnvFiles } from "./config/load-env.js";
import { runShutdown } from "./lib/shutdown.js";

async function main(): Promise<void> {
  loadEnvFiles();
  const env = loadEnv();

  const database: DatabaseClient | null = env.DATABASE_URL
    ? createDatabase({
        url: env.DATABASE_URL,
        maxConnections: env.DATABASE_POOL_MAX,
        connectTimeoutSeconds: Math.ceil(env.DATABASE_CONNECT_TIMEOUT_MS / 1_000),
        idleTimeoutSeconds: env.DATABASE_IDLE_TIMEOUT_SECONDS,
      })
    : null;

  const app = await buildApp({ env, database });
  let shuttingDown = false;

  const shutdown = async (signal: string, exitCode = 0): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    app.log.info({ signal }, "Shutting down API");

    const result = await runShutdown(
      [
        { name: "http", run: () => app.close() },
        ...(database ? [{ name: "database", run: () => database.close() }] : []),
      ],
      env.SHUTDOWN_TIMEOUT_MS
    );

    if (result.timedOut) {
      app.log.error({ signal }, "Shutdown timed out");
    } else {
      app.log.info(
        { signal, completed: result.completed, failed: result.errors.length },
        "Shutdown complete"
      );
    }

    process.exit(result.timedOut || result.errors.length > 0 ? 1 : exitCode);
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("uncaughtException", (error) => {
    app.log.fatal({ err: error }, "Uncaught exception");
    void shutdown("uncaughtException", 1);
  });
  process.once("unhandledRejection", (reason) => {
    app.log.fatal({ err: reason }, "Unhandled promise rejection");
    void shutdown("unhandledRejection", 1);
  });

  try {
    await app.listen({ host: env.HOST, port: env.PORT });
    app.log.info(
      { host: env.HOST, port: env.PORT, databaseConfigured: database !== null },
      "API listening"
    );
  } catch (error) {
    app.log.error({ err: error }, "Failed to start API");
    await database?.close();
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error("Failed to start API.");
  console.error(error);
  process.exitCode = 1;
});
