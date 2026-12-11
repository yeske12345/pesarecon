import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { encryptWebhookSecret } from "./webhook-security.js";
import { createWebhookDeliveryWorker, createWebhookPublisher } from "./webhook-delivery.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("webhook outbox PostgreSQL integration", () => {
  it("deduplicates events, fans out, retries and reaches a terminal failure", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const suffix = randomUUID();
    const encryptionKey = "ab".repeat(32);
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let userId: string | undefined;
    try {
      const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email,password_hash,full_name)
        VALUES (${"webhooks-" + suffix + "@example.test"},'test-hash','Webhook Test') RETURNING id`;
      userId = user!.id;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({
        userId, name: "Webhook Workspace " + suffix,
      });
      workspaceId = workspace.id;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({
        userId, workspaceId, name: "Webhook Business " + suffix,
        registrationNumber: "WH-" + suffix.slice(0,8),
      });
      businessId = business!.id;
      await database.sql`INSERT INTO webhook_endpoints
        (business_id,url,description,secret_encrypted,events,created_by)
        VALUES (${businessId},'https://hooks.example.test/ujumu','Integration test',
          ${encryptWebhookSecret("webhook-test-secret",encryptionKey)},
          ${["reconciliation.completed"]}::text[],${userId})`;

      const publisher = createWebhookPublisher(database);
      const event = {
        businessId,
        eventType: "reconciliation.completed" as const,
        dedupeKey: "reconciliation.completed:" + suffix,
        payload: { reconciliationRunId: randomUUID(), matchedCount: 3, unmatchedCount: 1 },
      };
      await expect(publisher.publish(event)).resolves.toBe(true);
      await expect(publisher.publish(event)).resolves.toBe(false);
      const [counts] = await database.sql<{ events: number; deliveries: number }[]>`
        SELECT (SELECT count(*)::int FROM webhook_events WHERE business_id=${businessId}) AS events,
          (SELECT count(*)::int FROM webhook_deliveries WHERE business_id=${businessId}) AS deliveries`;
      expect(counts).toEqual({ events: 1, deliveries: 1 });

      // A caller-owned transaction must roll its webhook outbox event back with the source operation.
      const rolledBackEvent = { ...event, dedupeKey: "rollback:" + suffix };
      await expect(database.sql.begin(async (tx) => {
        await publisher.publish(rolledBackEvent, tx);
        throw new Error("ROLLBACK_OUTBOX_TEST");
      })).rejects.toThrow("ROLLBACK_OUTBOX_TEST");
      const [rolledBackCount] = await database.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM webhook_events
        WHERE business_id=${businessId} AND dedupe_key=${rolledBackEvent.dedupeKey}`;
      expect(rolledBackCount?.count).toBe(0);

      let clock = new Date(Date.now() + 5_000);
      const secrets: string[] = [];
      const worker = createWebhookDeliveryWorker(database, {
        workerId: "worker-" + suffix, encryptionKey, timeoutMs: 1_000, maxAttempts: 2,
        now: () => clock,
        sendDelivery: async (input) => {
          secrets.push(input.secret);
          return { status: 503, durationMs: 12 };
        },
      });
      await expect(worker.runBatch()).resolves.toBe(1);
      let [delivery] = await database.sql<{ status: string; attempts: number }[]>`
        SELECT status,attempts FROM webhook_deliveries WHERE business_id=${businessId}`;
      expect(delivery).toMatchObject({ status: "PENDING", attempts: 1 });
      clock = new Date(clock.getTime() + 31_000);
      await expect(worker.runBatch()).resolves.toBe(1);
      [delivery] = await database.sql<{ status: string; attempts: number; responseStatus: number }[]>`
        SELECT status,attempts,response_status AS "responseStatus" FROM webhook_deliveries WHERE business_id=${businessId}`;
      expect(delivery).toMatchObject({ status: "FAILED", attempts: 2, responseStatus: 503 });
      expect(secrets).toEqual(["webhook-test-secret", "webhook-test-secret"]);

      const successfulEvent = { ...event, dedupeKey: "success:" + suffix };
      await expect(publisher.publish(successfulEvent)).resolves.toBe(true);
      const successWorker = createWebhookDeliveryWorker(database, {
        workerId: "success-worker-" + suffix, encryptionKey, timeoutMs: 1_000, maxAttempts: 3,
        now: () => clock,
        sendDelivery: async (input) => {
          expect(input.secret).toBe("webhook-test-secret");
          expect(input.body).toContain('"type":"reconciliation.completed"');
          return { status: 204, durationMs: 7 };
        },
      });
      await expect(successWorker.runBatch()).resolves.toBe(1);
      const [successfulDelivery] = await database.sql<{ status: string; attempts: number; responseStatus: number }[]>`
        SELECT status,attempts,response_status AS "responseStatus" FROM webhook_deliveries
        WHERE business_id=${businessId} ORDER BY created_at DESC,id DESC LIMIT 1`;
      expect(successfulDelivery).toMatchObject({ status: "DELIVERED", attempts: 1, responseStatus: 204 });

      const leaseWorker = createWebhookDeliveryWorker(database, {
        workerId: "lease-worker-" + suffix, encryptionKey, timeoutMs: 1_000, maxAttempts: 2,
        leaseTimeoutMs: 60_000,
        now: () => clock,
        sendDelivery: async () => ({ status: 204, durationMs: 3 }),
      });

      const exhaustedLeaseEvent = { ...event, dedupeKey: "lease-exhausted:" + suffix };
      await publisher.publish(exhaustedLeaseEvent);
      await database.sql`
        UPDATE webhook_deliveries
        SET status='DELIVERING',attempts=2,locked_at=now()-interval '10 minutes',locked_by='crashed-worker'
        WHERE business_id=${businessId}
          AND webhook_event_id=(SELECT id FROM webhook_events WHERE business_id=${businessId} AND dedupe_key=${exhaustedLeaseEvent.dedupeKey})`;
      await expect(leaseWorker.runBatch()).resolves.toBe(0);
      const [exhaustedLease] = await database.sql<{status:string;attempts:number;errorCode:string|null}[]>`
        SELECT status,attempts,error_code AS "errorCode" FROM webhook_deliveries
        WHERE business_id=${businessId}
          AND webhook_event_id=(SELECT id FROM webhook_events WHERE business_id=${businessId} AND dedupe_key=${exhaustedLeaseEvent.dedupeKey})`;
      expect(exhaustedLease).toMatchObject({
        status: "FAILED",
        attempts: 2,
        errorCode: "LEASE_EXPIRED_MAX_ATTEMPTS",
      });

      const recoverableLeaseEvent = { ...event, dedupeKey: "lease-recoverable:" + suffix };
      await publisher.publish(recoverableLeaseEvent);
      await database.sql`
        UPDATE webhook_deliveries
        SET status='DELIVERING',attempts=1,locked_at=now()-interval '10 minutes',locked_by='crashed-worker'
        WHERE business_id=${businessId}
          AND webhook_event_id=(SELECT id FROM webhook_events WHERE business_id=${businessId} AND dedupe_key=${recoverableLeaseEvent.dedupeKey})`;
      await expect(leaseWorker.runBatch()).resolves.toBe(1);
      const [recoveredLease] = await database.sql<{status:string;attempts:number}[]>`
        SELECT status,attempts FROM webhook_deliveries
        WHERE business_id=${businessId}
          AND webhook_event_id=(SELECT id FROM webhook_events WHERE business_id=${businessId} AND dedupe_key=${recoverableLeaseEvent.dedupeKey})`;
      expect(recoveredLease).toMatchObject({ status: "DELIVERED", attempts: 2 });
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM webhook_deliveries WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM webhook_events WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM webhook_endpoints WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      if (userId) await database.sql`DELETE FROM users WHERE id=${userId}`;
      await database.close();
    }
  });
});
