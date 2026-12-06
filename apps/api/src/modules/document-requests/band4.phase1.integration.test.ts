import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresDocumentRequestsRepository } from "./document-requests.repository.js";
import { createDocumentRequestsService } from "./document-requests.service.js";
import { createPostgresExportProfilesRepository } from "../export-profiles/export-profiles.repository.js";
import { createExportProfilesService } from "../export-profiles/export-profiles.service.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("Band 4 phase 1 PostgreSQL integration", () => {
  it("stores scoped document evidence privately and exports business-scoped accounting rows", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const uploadDirectory = await mkdtemp(join(tmpdir(), "ujumu-band4-"));
    const suffix = randomUUID();
    const businessIds: string[] = [];
    let workspaceId: string | undefined;
    try {
      const userIds: string[] = [];
      for (const role of ["owner", "viewer", "accountant", "outsider"]) {
        const [user] = await database.sql<{ id: string }[]>`
          INSERT INTO users (email, password_hash, full_name)
          VALUES (${`${role}-${suffix}@example.test`}, 'test-hash', ${`Band4 ${role}`})
          RETURNING id
        `;
        userIds.push(user!.id);
      }
      const [ownerId, viewerId, accountantId, outsiderId] = userIds;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({
        userId: ownerId!,
        name: `Band4 Workspace ${suffix}`,
      });
      workspaceId = workspace.id;
      const businesses = createPostgresBusinessesRepository(database);
      const businessA = await businesses.createForWorkspace({
        userId: ownerId!,
        workspaceId: workspace.id,
        name: `Band4 Client A ${suffix}`,
        registrationNumber: "BN-B4A",
      });
      const businessB = await businesses.createForWorkspace({
        userId: ownerId!,
        workspaceId: workspace.id,
        name: `Band4 Client B ${suffix}`,
        registrationNumber: "BN-B4B",
      });
      businessIds.push(businessA!.id, businessB!.id);
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${viewerId!}, 'MEMBER')`;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${accountantId!}, 'MEMBER')`;
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessA!.id}, ${viewerId!}, 'VIEWER')`;
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessA!.id}, ${accountantId!}, 'ACCOUNTANT')`;

      const requests = createDocumentRequestsService(createPostgresDocumentRequestsRepository(database), {
        uploadDirectory,
        maxFileSizeBytes: 10 * 1_024 * 1_024,
        portalBaseUrl: "https://app.ujumu.test",
      });

      const created = await requests.createRequest({
        businessId: businessA!.id,
        userId: accountantId!,
        title: "November bank statement",
        description: "Upload the full statement.",
        documentCategory: "BANK_STATEMENT",
        period: "2026-11",
        dueDate: "2026-12-15",
        allowedContentTypes: ["application/pdf"],
        maxFileSizeBytes: 5 * 1_024 * 1_024,
        maxUploads: 2,
      });
      expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(created.request.businessId).toBe(businessA!.id);

      const viewerList = await requests.listRequests(businessA!.id, viewerId!, { page: 1, pageSize: 10 });
      expect(viewerList.total).toBe(1);
      await expect(
        requests.createRequest({
          businessId: businessA!.id,
          userId: viewerId!,
          title: "Viewer request",
          documentCategory: "OTHER",
          allowedContentTypes: ["application/pdf"],
          maxFileSizeBytes: 1_000,
          maxUploads: 1,
        })
      ).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(
        requests.listRequests(businessB!.id, outsiderId!, { page: 1, pageSize: 10 })
      ).rejects.toMatchObject({ name: "NotFoundError" });

      const publicRequest = await requests.getPublicRequest(created.token);
      expect(publicRequest?.title).toBe("November bank statement");
      expect(publicRequest).not.toHaveProperty("businessId");
      expect(await requests.getPublicRequest("y".repeat(43))).toBeNull();

      const uploaded = await requests.uploadPublicFile(created.token, {
        filename: "statement.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.from("%PDF-1.7\nstatement evidence"),
      });
      expect(uploaded.file.fileName).toBe("statement.pdf");
      await expect(
        requests.uploadPublicFile(created.token, {
          filename: "statement.exe",
          mimetype: "application/pdf",
          buffer: Buffer.from("%PDF-1.7\nstatement evidence"),
        })
      ).rejects.toMatchObject({ name: "ValidationError" });
      await expect(
        requests.uploadPublicFile(created.token, {
          filename: "statement.csv",
          mimetype: "text/csv",
          buffer: Buffer.from("a,b\n1,2\n"),
        })
      ).rejects.toMatchObject({ name: "ValidationError" });

      const detail = await requests.getRequest(businessA!.id, created.request.id, viewerId!);
      expect(detail.files).toHaveLength(1);
      expect(detail.events.some((event) => event.eventType === "UPLOADED")).toBe(true);
      const download = await requests.getFile(businessA!.id, created.request.id, uploaded.file.id, viewerId!);
      expect(download.buffer.toString("utf8")).toContain("statement evidence");

      const audits = await database.sql<{ action: string }[]>`
        SELECT action FROM audit_events
        WHERE business_id = ${businessA!.id} AND entity_id = ${created.request.id}
        ORDER BY created_at
      `;
      expect(audits.map((row) => row.action)).toContain("DOCUMENT_REQUEST_CREATED");
      expect(audits.map((row) => row.action)).toContain("DOCUMENT_REQUEST_FILE_UPLOADED");

      await requests.revokeRequest(businessA!.id, created.request.id, accountantId!);
      expect(await requests.getPublicRequest(created.token)).toBeNull();

      // Exports: business A gets only its own rows.
      const [category] = await database.sql<{ id: string }[]>`
        INSERT INTO expense_categories (business_id, name, is_default, created_by)
        VALUES (${businessA!.id}, 'Utilities', false, ${ownerId!}) RETURNING id
      `;
      await database.sql`
        INSERT INTO expenses (business_id, category_id, description, expense_date, amount_minor, currency, status, created_by)
        VALUES
          (${businessA!.id}, ${category!.id}, 'November power', '2026-11-05', 125000, 'KES', 'RECORDED', ${ownerId!}),
          (${businessA!.id}, ${category!.id}, 'Planned December power', '2026-12-05', 130000, 'KES', 'PLANNED', ${ownerId!})
      `;
      await database.sql`
        INSERT INTO invoices (business_id, invoice_number, customer_name, amount_due_minor, currency, issue_date, due_date, status)
        VALUES (${businessA!.id}, ${`INV-${suffix}`}, 'Acme Customer', 250000, 'KES', '2026-11-01', '2026-11-30', 'OPEN')
      `;
      await database.sql`
        INSERT INTO invoices (business_id, invoice_number, customer_name, amount_due_minor, currency, issue_date, due_date, status)
        VALUES (${businessB!.id}, ${`INV-B-${suffix}`}, 'Other Customer', 999000, 'KES', '2026-11-01', '2026-11-30', 'OPEN')
      `;

      const exportsService = createExportProfilesService(createPostgresExportProfilesRepository(database));
      const counts = await exportsService.listProfiles(businessA!.id, viewerId!, {});
      expect(counts.counts.EXPENSES).toBe(1);
      expect(counts.counts.INVOICES).toBe(1);

      const preview = await exportsService.preview(businessA!.id, viewerId!, "ZOHO_BOOKS", "INVOICES", {});
      expect(preview.totalRows).toBe(1);
      expect(preview.sampleRows[0]!.customerName).toBe("Acme Customer");
      expect(preview.sampleRows[0]!.amount).toBe("2500.00");

      const csv = await exportsService.export(businessA!.id, viewerId!, "QUICKBOOKS_ONLINE", "EXPENSES", {});
      expect(csv.rowCount).toBe(1);
      expect(csv.csv).toContain("1250.00");
      expect(csv.csv).not.toContain("1300.00");

      await expect(exportsService.preview(businessB!.id, outsiderId!, "XERO", "INVOICES", {})).rejects.toMatchObject({ name: "NotFoundError" });

      const exportAudits = await database.sql<{ total: number }[]>`
        SELECT count(*)::int AS total FROM audit_events
        WHERE business_id = ${businessA!.id} AND action = 'ACCOUNTING_EXPORT_DOWNLOADED'
      `;
      expect(exportAudits[0]!.total).toBe(1);
    } finally {
      await database.sql`DELETE FROM audit_events WHERE business_id = ANY(${businessIds}::uuid[])`;
      await database.sql`DELETE FROM document_requests WHERE business_id = ANY(${businessIds}::uuid[])`;
      await database.sql`DELETE FROM expenses WHERE business_id = ANY(${businessIds}::uuid[])`;
      await database.sql`DELETE FROM invoices WHERE business_id = ANY(${businessIds}::uuid[])`;
      await database.sql`DELETE FROM expense_categories WHERE business_id = ANY(${businessIds}::uuid[])`;
      await database.sql`DELETE FROM business_memberships WHERE business_id = ANY(${businessIds}::uuid[])`;
      await database.sql`DELETE FROM businesses WHERE id = ANY(${businessIds}::uuid[])`;
      if (workspaceId) {
        await database.sql`DELETE FROM workspace_memberships WHERE workspace_id = ${workspaceId}`;
        await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      }
      await database.sql`DELETE FROM users WHERE email LIKE ${`%-${suffix}@example.test`}`;
      await rm(uploadDirectory, { recursive: true, force: true });
      await database.close();
    }
  });
});
