import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ConflictError } from "@ujumu/shared";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresInvoiceImportsRepository } from "./invoice-imports.repository.js";
import { createPostgresInvoicesRepository } from "./invoices.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("invoice imports PostgreSQL integration", () => {
  it("confirms invoice rows atomically, preserves provenance, and rejects repeated batches", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 3 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let batchId: string | undefined;
    try {
      const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`invoice-import-${suffix}@example.test`}, 'test-hash', 'Invoice Import') RETURNING id`;
      userIds.push(user!.id);
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: user!.id, name: `Invoice Import Workspace ${suffix}` });
      workspaceId = workspace.id;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({ userId: user!.id, workspaceId, name: `Invoice Import Client ${suffix}` });
      businessId = business!.id;
      const invoices = createPostgresInvoicesRepository(database);
      await invoices.createForBusiness({ businessId, userId: user!.id, invoiceNumber: "INV-001", amountDueMinor: "5000", issueDate: "2026-11-01", paymentReference: "REF-EXISTING" });
      const repository = createPostgresInvoiceImportsRepository(database);
      const mapping = { invoiceNumber: 0, customerName: 1, customerPhone: 2, customerEmail: 3, amountDue: 4, issueDate: 5, paymentReference: 6 };
      const created = await repository.createBatchWithRows({ businessId, userId: user!.id, originalFilename: "invoices.csv", storageKey: `${suffix}.csv`, fileHash: "b".repeat(64), fileSizeBytes: 100, sourceHeaders: ["Invoice", "Customer", "Phone", "Email", "Amount", "Issue Date", "Payment Reference"], worksheetName: null, columnMapping: mapping, rows: [
        { rowNumber: 2, values: ["INV-001", "Existing", "", "", "50.00", "2026-11-01", ""] },
        { rowNumber: 3, values: ["INV-002", "Jane Wanjiku", "0712345678", "JANE@EXAMPLE.TEST", "125.50", "2026-11-02", "INV-002"] },
        { rowNumber: 4, values: ["INV-003", "Another Customer", "", "", "50.00", "2026-11-03", "REF-EXISTING"] },
      ] });
      batchId = created!.id;
      expect(created).toMatchObject({ importType: "INVOICES", paymentAccountId: null, totalRows: 3 });
      await expect(repository.createBatchWithRows({ businessId, userId: user!.id, originalFilename: "copy.csv", storageKey: `${suffix}-copy.csv`, fileHash: "b".repeat(64), fileSizeBytes: 100, sourceHeaders: ["Invoice"], worksheetName: null, columnMapping: { invoiceNumber: 0 }, rows: [{ rowNumber: 2, values: ["INV-003"] }] })).rejects.toBeInstanceOf(ConflictError);
      const source = await repository.getForValidation(businessId, batchId, user!.id);
      expect(source?.rows).toHaveLength(3);
      const normalized = [
        { invoiceNumber: "INV-001", customerName: "Existing", customerPhone: null, customerEmail: null, amountDueMinor: "5000", currency: "KES" as const, issueDate: "2026-11-01", dueDate: null, paymentReference: null, description: null },
        { invoiceNumber: "INV-002", customerName: "Jane Wanjiku", customerPhone: "254712345678", customerEmail: "jane@example.test", amountDueMinor: "12550", currency: "KES" as const, issueDate: "2026-11-02", dueDate: null, paymentReference: "INV-002", description: "November services" },
        { invoiceNumber: "INV-003", customerName: "Another Customer", customerPhone: null, customerEmail: null, amountDueMinor: "5000", currency: "KES" as const, issueDate: "2026-11-03", dueDate: null, paymentReference: "REF-EXISTING", description: null },
      ];
      const ready = await repository.saveValidationResults({ businessId, batchId, userId: user!.id, mapping, acceptedRows: 3, rejectedRows: 0, duplicateRows: 0, results: normalized.map((data, index) => ({ rowNumber: index + 2, status: "VALID" as const, normalizedData: data, errorDetails: [] })) });
      expect(ready?.status).toBe("READY_FOR_CONFIRMATION");
      const completed = await repository.confirmForBusiness(businessId, batchId, user!.id);
      expect(completed).toMatchObject({ status: "COMPLETED_WITH_ERRORS", acceptedRows: 1, duplicateRows: 2, rejectedRows: 0 });
      const rows = await database.sql<Array<{ rowNumber: number; status: string }>>`SELECT row_number AS "rowNumber", status FROM import_rows WHERE import_batch_id = ${batchId} ORDER BY row_number`;
      expect(rows).toEqual([{ rowNumber: 2, status: "DUPLICATE" }, { rowNumber: 3, status: "IMPORTED" }, { rowNumber: 4, status: "DUPLICATE" }]);
      const imported = await invoices.listForBusiness(businessId, user!.id);
      expect(imported).toEqual(expect.arrayContaining([expect.objectContaining({ invoiceNumber: "INV-002", customerName: "Jane Wanjiku", customerPhone: "254712345678", customerEmail: "jane@example.test", amountDueMinor: "12550", outstandingMinor: "12550", status: "OPEN", importRowId: expect.any(String), sourceImportBatchId: batchId, sourceRowNumber: 3, sourceFilename: "invoices.csv" })]));
      await expect(repository.confirmForBusiness(businessId, batchId, user!.id)).resolves.toBeNull();
      const allDuplicate = await repository.createBatchWithRows({ businessId, userId: user!.id, originalFilename: "duplicates.csv", storageKey: `${suffix}-duplicates.csv`, fileHash: "c".repeat(64), fileSizeBytes: 30, sourceHeaders: ["Invoice", "Amount", "Issue Date"], worksheetName: null, columnMapping: { invoiceNumber: 0, amountDue: 1, issueDate: 2 }, rows: [{ rowNumber: 2, values: ["INV-001", "50.00", "2026-11-01"] }] });
      await repository.saveValidationResults({ businessId, batchId: allDuplicate!.id, userId: user!.id, mapping: { invoiceNumber: 0, amountDue: 1, issueDate: 2 }, acceptedRows: 0, rejectedRows: 0, duplicateRows: 1, results: [{ rowNumber: 2, status: "DUPLICATE", normalizedData: { invoiceNumber: "INV-001", customerName: null, customerPhone: null, customerEmail: null, amountDueMinor: "5000", currency: "KES", issueDate: "2026-11-01", dueDate: null, paymentReference: null, description: null }, errorDetails: [{ code: "DUPLICATE_INVOICE_NUMBER", message: "Already exists" }] }] });
      await expect(repository.confirmForBusiness(businessId, allDuplicate!.id, user!.id)).resolves.toMatchObject({ status: "COMPLETED_WITH_ERRORS", acceptedRows: 0, duplicateRows: 1 });
      const audit = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM audit_events WHERE business_id = ${businessId} AND action = 'INVOICE_IMPORT_CONFIRMED'`;
      expect(audit[0]?.count).toBe(2);
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM audit_events WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM invoices WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM import_rows WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM import_batches WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM customers WHERE business_id = ${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id = ${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
    }
  });
});
