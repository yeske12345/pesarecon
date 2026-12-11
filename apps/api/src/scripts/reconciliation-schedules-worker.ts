import { createDatabase } from "@ujumu/database";
import { loadEnv } from "../config/env.js";
import { loadEnvFiles } from "../config/load-env.js";
import { createWebhookPublisher } from "../modules/api-access/webhook-delivery.js";
import { createPostgresReconciliationRepository } from "../modules/reconciliation/reconciliation.repository.js";
import { createPostgresReconciliationSchedulesRepository } from "../modules/reconciliation/reconciliation.schedules.js";
import { createReconciliationScheduleWorker } from "../modules/reconciliation/reconciliation.schedule-worker.js";
import { createReconciliationService } from "../modules/reconciliation/reconciliation.service.js";

async function main(): Promise<void> {
  loadEnvFiles();
  const env = loadEnv();
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required to run the reconciliation schedule worker.");

  const database = createDatabase({
    url: env.DATABASE_URL,
    maxConnections: 4,
    connectTimeoutSeconds: Math.ceil(env.DATABASE_CONNECT_TIMEOUT_MS / 1000),
    idleTimeoutSeconds: env.DATABASE_IDLE_TIMEOUT_SECONDS,
  });
  const webhookPublisher = createWebhookPublisher(database);
  const schedulesRepository = createPostgresReconciliationSchedulesRepository(database);
  const reconciliationService = createReconciliationService(
    createPostgresReconciliationRepository(database, webhookPublisher)
  );
  const worker = createReconciliationScheduleWorker(schedulesRepository, reconciliationService, {
    batchSize: 10,
    staleRunMinutes: 30,
    logger: {
      info: (context, message) => console.info(message, context),
      warn: (context, message) => console.warn(message, context),
    },
  });

  let stopping = false;
  process.once("SIGINT", () => { stopping = true; });
  process.once("SIGTERM", () => { stopping = true; });

  try {
    while (!stopping) {
      const result = await worker.runBatch();
      if (result.claimed > 0 || result.recovered > 0) {
        console.info("Reconciliation schedule batch finished.", result);
      }
      if (result.claimed === 0) {
        await new Promise((resolve) => setTimeout(resolve, 10_000));
      }
    }
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Reconciliation schedule worker stopped.");
  console.error(error instanceof Error ? error.name : "Unknown worker error");
  process.exitCode = 1;
});
