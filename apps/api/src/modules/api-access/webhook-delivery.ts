import { createHmac, randomUUID } from "node:crypto";
import { request as httpsRequest } from "node:https";
import { lookup } from "node:dns/promises";
import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import type { WebhookEventType } from "@ujumu/shared";
import { decryptWebhookSecret, isNonPublicAddress, validateWebhookUrl } from "./webhook-security.js";

export interface PublishWebhookEventInput {
  businessId: string;
  eventType: WebhookEventType;
  payload: Record<string, unknown>;
  dedupeKey: string;
}

export interface WebhookPublisher {
  publish(input: PublishWebhookEventInput, tx?: SqlExecutor): Promise<boolean>;
}

async function insertWebhookOutbox(
  tx: SqlExecutor,
  input: PublishWebhookEventInput
): Promise<boolean> {
  const [event] = await tx`
    INSERT INTO webhook_events (business_id,event_type,payload,dedupe_key)
    VALUES (${input.businessId},${input.eventType},${JSON.stringify(input.payload)}::jsonb,${input.dedupeKey})
    ON CONFLICT (business_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    RETURNING id
  `;
  if (!event) return false;
  await tx`
    INSERT INTO webhook_deliveries (business_id,webhook_event_id,endpoint_id)
    SELECT e.business_id,e.id,w.id
    FROM webhook_events e
    INNER JOIN webhook_endpoints w ON w.business_id=e.business_id
      AND w.is_active=true AND w.events @> ARRAY[e.event_type]::text[]
    WHERE e.id=${event.id} AND e.business_id=${input.businessId}
  `;
  return true;
}

export function createWebhookPublisher(database: DatabaseClient): WebhookPublisher {
  return {
    async publish(input: PublishWebhookEventInput, tx?: SqlExecutor): Promise<boolean> {
      if (tx) {
        return insertWebhookOutbox(tx, input);
      }
      return database.sql.begin((innerTx) => insertWebhookOutbox(innerTx, input));
    },
  };
}

interface ClaimedDelivery {
  id: string;
  businessId: string;
  eventId: string;
  eventType: WebhookEventType;
  payload: Record<string, unknown>;
  endpointId: string;
  url: string;
  secretEncrypted: string;
  attempts: number;
}

export interface WebhookWorkerOptions {
  workerId?: string;
  encryptionKey: string;
  timeoutMs: number;
  maxAttempts: number;
  batchSize?: number;
  leaseTimeoutMs?: number;
  now?: () => Date;
  sendDelivery?: (input: {
    url: string; body: string; secret: string; deliveryId: string; eventId: string;
    eventType: string; timestamp: string; timeoutMs: number;
  }) => Promise<{ status: number; durationMs: number }>;
}

export function createWebhookSignature(secret: string, timestamp: string, body: string): string {
  const digest = createHmac("sha256", secret).update(timestamp).update(".").update(body).digest("hex");
  return `sha256=${digest}`;
}

async function sendSignedWebhook(input: {
  url: string; body: string; secret: string; deliveryId: string; eventId: string;
  eventType: string; timestamp: string; timeoutMs: number;
}): Promise<{ status: number; durationMs: number }> {
  const target = new URL(await validateWebhookUrl(input.url));
  const addresses = await lookup(target.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => isNonPublicAddress(entry.address))) {
    throw new Error("WEBHOOK_DESTINATION_BLOCKED");
  }
  const selected = addresses[0]!;
  const signature = createWebhookSignature(input.secret, input.timestamp, input.body);
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const req = httpsRequest(target, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(input.body),
        "user-agent": "Ujumu-Webhooks/1.0",
        "x-ujumu-event": input.eventType,
        "x-ujumu-delivery": input.deliveryId,
        "x-ujumu-event-id": input.eventId,
        "x-ujumu-timestamp": input.timestamp,
        "x-ujumu-signature": signature,
      },
      timeout: input.timeoutMs,
      maxHeaderSize: 16 * 1024,
      lookup: (_hostname, _options, callback) => {
        callback(null, selected.address, selected.family as 4 | 6);
      },
    }, (response) => {
      response.resume();
      response.on("end", () => resolve({
        status: response.statusCode ?? 0,
        durationMs: Date.now() - started,
      }));
    });
    req.on("timeout", () => req.destroy(new Error("WEBHOOK_TIMEOUT")));
    req.on("error", reject);
    req.end(input.body);
  });
}

export function createWebhookDeliveryWorker(database: DatabaseClient, options: WebhookWorkerOptions) {
  const workerId = options.workerId ?? `ujumu-${randomUUID()}`;
  const send = options.sendDelivery ?? sendSignedWebhook;
  const now = options.now ?? (() => new Date());

  async function claim(): Promise<ClaimedDelivery[]> {
    const currentTime = now();
    const maxAttempts = Math.max(1, Math.floor(options.maxAttempts));
    const leaseTimeoutMs = Math.max(10_000, Math.floor(options.leaseTimeoutMs ?? 120_000));
    const staleBefore = new Date(currentTime.getTime() - leaseTimeoutMs).toISOString();
    const dueBefore = currentTime.toISOString();

    return database.sql.begin(async (tx) => {
      // A worker that crashed on its final allowed attempt must become terminal,
      // not be reclaimed forever with attempts increasing beyond the configured cap.
      await tx`
        UPDATE webhook_deliveries
        SET status='FAILED',error_code='LEASE_EXPIRED_MAX_ATTEMPTS',
            locked_at=NULL,locked_by=NULL,updated_at=now()
        WHERE status='DELIVERING'
          AND locked_at < ${staleBefore}::timestamptz
          AND attempts >= ${maxAttempts}
      `;

      return tx<ClaimedDelivery[]>`
        WITH due AS (
          SELECT d.id
          FROM webhook_deliveries d
          WHERE (d.status='PENDING' AND d.next_attempt_at <= ${dueBefore}::timestamptz)
             OR (d.status='DELIVERING' AND d.locked_at < ${staleBefore}::timestamptz AND d.attempts < ${maxAttempts})
          ORDER BY d.next_attempt_at,d.created_at,d.id
          LIMIT ${Math.max(1,Math.min(options.batchSize ?? 20,100))}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE webhook_deliveries d
        SET status='DELIVERING',attempts=d.attempts+1,locked_at=now(),locked_by=${workerId},
            last_attempt_at=now(),updated_at=now()
        FROM due,webhook_events e,webhook_endpoints w
        WHERE d.id=due.id AND e.id=d.webhook_event_id AND e.business_id=d.business_id
          AND w.id=d.endpoint_id AND w.business_id=d.business_id AND w.is_active=true
        RETURNING d.id,d.business_id AS "businessId",e.id AS "eventId",e.event_type AS "eventType",
          e.payload,w.id AS "endpointId",w.url,w.secret_encrypted AS "secretEncrypted",d.attempts
      `;
    });
  }

  async function markSuccess(delivery: ClaimedDelivery, status: number, durationMs: number) {
    await database.sql`
      UPDATE webhook_deliveries SET status='DELIVERED',response_status=${status},duration_ms=${durationMs},
        delivered_at=now(),locked_at=NULL,locked_by=NULL,error_code=NULL,updated_at=now()
      WHERE id=${delivery.id} AND locked_by=${workerId} AND status='DELIVERING'
    `;
  }

  async function markFailure(delivery: ClaimedDelivery, errorCode: string, status: number | null, durationMs: number | null) {
    const terminal = delivery.attempts >= Math.max(1, Math.floor(options.maxAttempts));
    const backoffSeconds = Math.min(21_600, 30 * (2 ** Math.max(0, delivery.attempts - 1)));
    await database.sql`
      UPDATE webhook_deliveries SET status=${terminal ? "FAILED" : "PENDING"},
        response_status=${status},duration_ms=${durationMs},error_code=${errorCode.slice(0,60)},
        next_attempt_at=${new Date(now().getTime() + backoffSeconds*1000).toISOString()}::timestamptz,
        locked_at=NULL,locked_by=NULL,updated_at=now()
      WHERE id=${delivery.id} AND locked_by=${workerId} AND status='DELIVERING'
    `;
  }

  async function processOne(delivery: ClaimedDelivery): Promise<void> {
    try {
      const secret = decryptWebhookSecret(delivery.secretEncrypted, options.encryptionKey);
      const timestamp = String(Math.floor(now().getTime()/1000));
      const body = JSON.stringify({
        id: delivery.eventId,
        type: delivery.eventType,
        businessId: delivery.businessId,
        occurredAt: now().toISOString(),
        data: delivery.payload,
      });
      const result = await send({
        url: delivery.url, body, secret, deliveryId: delivery.id,
        eventId: delivery.eventId, eventType: delivery.eventType, timestamp,
        timeoutMs: options.timeoutMs,
      });
      if (result.status >= 200 && result.status < 300) {
        await markSuccess(delivery, result.status, result.durationMs);
      } else {
        await markFailure(delivery,`HTTP_${result.status}`, result.status, result.durationMs);
      }
    } catch (error) {
      const code = error instanceof Error && /^[A-Z0-9_]{1,60}$/.test(error.message)
        ? error.message : "DELIVERY_FAILED";
      await markFailure(delivery, code, null, null);
    }
  }

  return {
    async runBatch(): Promise<number> {
      const deliveries = await claim();
      await Promise.all(deliveries.map(processOne));
      return deliveries.length;
    },
    workerId,
  };
}
