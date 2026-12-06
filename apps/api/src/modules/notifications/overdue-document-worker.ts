import type { DatabaseClient } from "@ujumu/database";
import type { NotificationsService } from "./notifications.service.js";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";

interface OverdueDocumentRequest {
  id: string;
  businessId: string;
  createdBy: string;
  title: string;
  documentCategory: string;
  dueDate: string;
  customerName: string | null;
  businessName: string;
}

export interface OverdueDocumentWorkerOptions {
  batchSize?: number;
  leaseTimeoutMs?: number;
  now?: () => Date;
  logger?: { warn: (context: object, message: string) => void };
}

export function createOverdueDocumentRequestWorker(
  database: DatabaseClient,
  notifications: NotificationsService,
  webhooks: WebhookPublisher,
  options: OverdueDocumentWorkerOptions = {}
) {
  const now = options.now ?? (() => new Date());
  const batchSize = Math.max(1, Math.min(100, options.batchSize ?? 25));
  const leaseTimeoutMs = Math.max(60_000, options.leaseTimeoutMs ?? 5 * 60_000);

  async function claim(): Promise<OverdueDocumentRequest[]> {
    const staleBefore = new Date(now().getTime() - leaseTimeoutMs).toISOString();
    return database.sql.begin(async (tx) => tx<OverdueDocumentRequest[]>`
      WITH due AS (
        SELECT d.id,d.business_id AS "businessId",d.created_by AS "createdBy",
          d.title,d.document_category AS "documentCategory",d.due_date::text AS "dueDate",
          cu.name AS "customerName",b.name AS "businessName"
        FROM document_requests d
        LEFT JOIN customers cu ON cu.business_id=d.business_id AND cu.id=d.customer_id
        INNER JOIN businesses b ON b.id=d.business_id
        WHERE d.status='ACTIVE'
          AND d.due_date IS NOT NULL
          AND d.due_date <= ${now().toISOString().slice(0,10)}::date
          AND d.expires_at > ${now().toISOString()}::timestamptz
          AND d.overdue_notified_at IS NULL
          AND d.overdue_notification_attempts < 20
          AND (d.overdue_notification_lease_at IS NULL OR d.overdue_notification_lease_at < ${staleBefore}::timestamptz)
        ORDER BY d.due_date,d.created_at,d.id
        LIMIT ${batchSize}
        FOR UPDATE OF d SKIP LOCKED
      )
      UPDATE document_requests d
      SET overdue_notification_lease_at=${now().toISOString()}::timestamptz,
          overdue_notification_attempts=d.overdue_notification_attempts+1,
          updated_at=now()
      FROM due
      WHERE d.id=due.id
      RETURNING due.id,due."businessId",due."createdBy",due.title,due."documentCategory",
        due."dueDate",due."customerName",due."businessName"
    `);
  }

  async function process(request: OverdueDocumentRequest): Promise<void> {
    try {
      await notifications.dispatch({
        businessId: request.businessId,
        eventType: "DOCUMENT_REQUEST_OVERDUE",
        actorUserId: request.createdBy,
        payloadSummary: {
          documentRequestId: request.id,
          documentCategory: request.documentCategory,
          dueDate: request.dueDate,
        },
        parameters: [request.title, request.dueDate],
      });
      await webhooks.publish({
        businessId: request.businessId,
        eventType: "document_request.overdue",
        dedupeKey: `document_request.overdue:${request.id}`,
        payload: {
          documentRequestId: request.id,
          documentCategory: request.documentCategory,
          dueDate: request.dueDate,
        },
      });
      await database.sql`
        UPDATE document_requests
        SET overdue_notified_at=${now().toISOString()}::timestamptz,
            overdue_notification_lease_at=NULL,updated_at=now()
        WHERE id=${request.id} AND business_id=${request.businessId}
      `;
    } catch (error) {
      await database.sql`
        UPDATE document_requests SET overdue_notification_lease_at=NULL,updated_at=now()
        WHERE id=${request.id} AND business_id=${request.businessId} AND overdue_notified_at IS NULL
      `;
      options.logger?.warn({ businessId: request.businessId, eventType: "DOCUMENT_REQUEST_OVERDUE", error: error instanceof Error ? error.name : "unknown" }, "Overdue document request dispatch failed and will be retried.");
    }
  }

  return {
    async runBatch(): Promise<number> {
      const requests = await claim();
      await Promise.all(requests.map(process));
      return requests.length;
    },
  };
}
