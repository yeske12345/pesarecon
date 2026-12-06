import { createDatabase } from "@ujumu/database";
import { createWebhookDeliveryWorker } from "../modules/api-access/webhook-delivery.js";
import { loadEnv } from "../config/env.js";
import { loadEnvFiles } from "../config/load-env.js";

async function main(): Promise<void> {
  loadEnvFiles();
  const env = loadEnv();
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required to run the webhook worker.");
  if (!env.DATA_ENCRYPTION_KEY) throw new Error("DATA_ENCRYPTION_KEY is required to run the webhook worker.");

  const database = createDatabase({
    url: env.DATABASE_URL,
    maxConnections: 4,
    connectTimeoutSeconds: Math.ceil(env.DATABASE_CONNECT_TIMEOUT_MS / 1000),
    idleTimeoutSeconds: env.DATABASE_IDLE_TIMEOUT_SECONDS,
  });
  const worker = createWebhookDeliveryWorker(database, {
    encryptionKey: env.DATA_ENCRYPTION_KEY,
    timeoutMs: env.WEBHOOK_TIMEOUT_MS,
    maxAttempts: env.WEBHOOK_MAX_ATTEMPTS,
    batchSize: 20,
  });

  let stopping = false;
  process.once("SIGINT", () => { stopping = true; });
  process.once("SIGTERM", () => { stopping = true; });

  try {
    while (!stopping) {
      const count = await worker.runBatch();
      if (count === 0) await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Webhook worker stopped.");
  console.error(error instanceof Error ? error.name : "Unknown worker error");
  process.exitCode = 1;
});
