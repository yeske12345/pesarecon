import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import type { NotificationsService } from "./notifications.service.js";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import { createOverdueDocumentRequestWorker } from "./overdue-document-worker.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("overdue document worker PostgreSQL integration", () => {
  it("claims due requests, publishes once, and retries a failed dispatch", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const suffix = randomUUID();
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let userId: string | undefined;
    const requestIds: string[] = [];
    try {
      const [user] = await database.sql<{ id: string }[]>`INSERT INTO users(email,password_hash,full_name)
        VALUES (${"overdue-" + suffix + "@example.test"},'test-hash','Overdue Worker Test') RETURNING id`;
      userId = user!.id;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId, name: "Overdue Workspace " + suffix });
      workspaceId = workspace.id;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({
        userId, workspaceId, name: "Overdue Business " + suffix, registrationNumber: "OD-" + suffix.slice(0,8),
      });
      businessId = business!.id;
      const dueDate = new Date(Date.now() - 86_400_000).toISOString().slice(0,10);
      for (const title of ["Already overdue", "Retry overdue"]) {
        const [row] = await database.sql<{ id: string }[]>`INSERT INTO document_requests
          (business_id,title,document_category,due_date,allowed_content_types,max_file_size_bytes,max_uploads,
            token_hash,status,expires_at,created_by)
          VALUES (${businessId},${title},'OTHER',${dueDate},${["application/pdf"]}::text[],${1_000_000},${5},
            ${randomUUID().replaceAll("-","").padEnd(64,"0")},'ACTIVE',now()+interval '30 days',${userId})
          RETURNING id`;
        requestIds.push(row!.id);
      }

      let failRequestId = requestIds[1];
      const dispatched: string[] = [];
      const notifications = {
        dispatch: async (input: { payloadSummary: Record<string,unknown> }) => {
          const id = String(input.payloadSummary.documentRequestId);
          if (id === failRequestId) {
            failRequestId = "";
            throw new Error("synthetic notification repository failure");
          }
          dispatched.push(id);
        },
      } as unknown as NotificationsService;
      const webhookEvents: string[] = [];
      const webhooks = {
        publish: async (input: { dedupeKey: string }) => { webhookEvents.push(input.dedupeKey); return true; },
      } as unknown as WebhookPublisher;
      const worker = createOverdueDocumentRequestWorker(database, notifications, webhooks, {
        batchSize: 10, now: () => new Date(),
      });

      await expect(worker.runBatch()).resolves.toBe(2);
      await expect(worker.runBatch()).resolves.toBe(1);
      await expect(worker.runBatch()).resolves.toBe(0);

      const rows = await database.sql<{ id: string; overdueNotifiedAt: Date | null; attempts: number }[]>`
        SELECT id,overdue_notified_at AS "overdueNotifiedAt",
          overdue_notification_attempts AS attempts
        FROM document_requests WHERE id=ANY(${requestIds}::uuid[]) ORDER BY id`;
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.overdueNotifiedAt !== null)).toBe(true);
      expect(rows.every((row) => row.attempts >= 1)).toBe(true);
      expect(dispatched).toHaveLength(2);
      expect(webhookEvents).toHaveLength(2);
      expect(new Set(webhookEvents).size).toBe(2);
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM document_requests WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM audit_events WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      if (userId) await database.sql`DELETE FROM users WHERE id=${userId}`;
      await database.close();
    }
  });
});
