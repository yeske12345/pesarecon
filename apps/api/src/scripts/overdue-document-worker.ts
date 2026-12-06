import { createDatabase } from "@ujumu/database";
import { createWhatsappCloudTransport } from "../modules/notifications/notifications.whatsapp.js";
import { createPostgresNotificationsRepository } from "../modules/notifications/notifications.repository.js";
import { createNotificationsService } from "../modules/notifications/notifications.service.js";
import { createWebhookPublisher } from "../modules/api-access/webhook-delivery.js";
import { createOverdueDocumentRequestWorker } from "../modules/notifications/overdue-document-worker.js";
import { loadEnv } from "../config/env.js";
import { loadEnvFiles } from "../config/load-env.js";

async function main(): Promise<void> {
  loadEnvFiles();
  const env = loadEnv();
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required to run the overdue document worker.");
  if (!env.DATA_ENCRYPTION_KEY) throw new Error("DATA_ENCRYPTION_KEY is required to run the overdue document worker.");
  const database = createDatabase({
    url: env.DATABASE_URL,
    maxConnections: 4,
    connectTimeoutSeconds: Math.ceil(env.DATABASE_CONNECT_TIMEOUT_MS / 1000),
    idleTimeoutSeconds: env.DATABASE_IDLE_TIMEOUT_SECONDS,
  });
  const notifications = createNotificationsService(createPostgresNotificationsRepository(database), {
    whatsapp: {
      enabled: env.WHATSAPP_CLOUD_ENABLED,
      dryRun: env.WHATSAPP_DRY_RUN,
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      graphApiVersion: env.WHATSAPP_GRAPH_API_VERSION,
    },
    transport: env.WHATSAPP_CLOUD_ENABLED && !env.WHATSAPP_DRY_RUN && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID
      ? createWhatsappCloudTransport()
      : null,
  });
  const worker = createOverdueDocumentRequestWorker(database, notifications, createWebhookPublisher(database), {
    batchSize: 25,
    logger: { warn: (context, message) => console.warn(message, context) },
  });
  let stopping = false;
  process.once("SIGINT", () => { stopping = true; });
  process.once("SIGTERM", () => { stopping = true; });
  try {
    while (!stopping) {
      const count = await worker.runBatch();
      if (count === 0) await new Promise((resolve) => setTimeout(resolve, 60_000));
    }
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Overdue document worker stopped.");
  console.error(error instanceof Error ? error.name : "Unknown worker error");
  process.exitCode = 1;
});
