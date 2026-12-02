import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ConflictError } from "@ujumu/shared";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresCustomersRepository } from "./customers.repository.js";
import { createPostgresInvoicesRepository } from "./invoices.repository.js";
import { createPostgresImportsRepository } from "../imports/imports.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("invoices PostgreSQL integration", () => {
  it("isolates invoices, prevents normalized duplicates, and derives balances from allocations and reversals", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 4 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    const businessIds: string[] = [];
    let workspaceId: string | undefined;
    try {
      for (const role of ["owner", "viewer", "outsider", "admin"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${role}-${suffix}@example.test`}, 'test-hash', 'Invoice Integration') RETURNING id`;
        userIds.push(user!.id);
      }
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: userIds[0]!, name: `Invoice Workspace ${suffix}` });
      workspaceId = workspace.id;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${userIds[1]!}, 'MEMBER'), (${workspace.id}, ${userIds[3]!}, 'ADMIN')`;
      const businesses = createPostgresBusinessesRepository(database);
      for (const name of ["Invoice Client A", "Invoice Client B"]) {
        const business = await businesses.createForWorkspace({ userId: userIds[0]!, workspaceId: workspace.id, name: `${name} ${suffix}` });
        businessIds.push(business!.id);
      }
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessIds[0]!}, ${userIds[1]!}, 'VIEWER')`;
      const customerRepo = createPostgresCustomersRepository(database);
      const customer = await customerRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, name: "Jane Wanjiku" });
      const invoiceRepo = createPostgresInvoicesRepository(database);
      const invoice = await invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, invoiceNumber: "INV-100", customerId: customer!.id, amountDueMinor: "10000", issueDate: "2026-11-01", dueDate: "2026-11-30", paymentReference: "INV-100" });
      expect(invoice).toMatchObject({ invoiceNumber: "INV-100", status: "OPEN", paidMinor: "0", outstandingMinor: "10000", customerName: "Jane Wanjiku" });
      await expect(customerRepo.archiveForBusiness({ businessId: businessIds[0]!, customerId: customer!.id, userId: userIds[0]! })).resolves.toMatchObject({ archivedAt: expect.any(Date) });
      await expect(invoiceRepo.findForBusiness(businessIds[0]!, invoice!.id, userIds[0]!)).resolves.toMatchObject({ customerName: "Jane Wanjiku" });
      await expect(invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, invoiceNumber: "INV-ARCHIVED-CUSTOMER", customerId: customer!.id, amountDueMinor: "1000", issueDate: "2026-11-01" })).resolves.toBeNull();
      await expect(customerRepo.restoreForBusiness({ businessId: businessIds[0]!, customerId: customer!.id, userId: userIds[0]! })).resolves.toMatchObject({ archivedAt: null });
      await expect(invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, invoiceNumber: " inv-100 ", amountDueMinor: "20000", issueDate: "2026-11-02" })).rejects.toBeInstanceOf(ConflictError);
      await expect(invoiceRepo.listForBusiness(businessIds[0]!, userIds[1]!)).resolves.toHaveLength(1);
      await expect(invoiceRepo.listForBusiness(businessIds[0]!, userIds[2]!)).resolves.toBeNull();
      await expect(invoiceRepo.findForBusiness(businessIds[1]!, invoice!.id, userIds[0]!)).resolves.toBeNull();
      await expect(invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, invoiceNumber: "INV-FOREIGN", customerId: randomUUID(), amountDueMinor: "10000", issueDate: "2026-11-01" })).resolves.toBeNull();
      await expect(invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[1]!, invoiceNumber: "INV-VIEWER", amountDueMinor: "10000", issueDate: "2026-11-01" })).resolves.toBeNull();

      const account = await businesses.createPaymentAccount({ businessId: businessIds[0]!, userId: userIds[0]!, accountType: "PAYBILL", accountIdentifier: `INV-${suffix}` });
      const importRepo = createPostgresImportsRepository(database);
      const batch = await importRepo.createBatchWithRows({ businessId: businessIds[0]!, userId: userIds[0]!, paymentAccountId: account!.id, importType: "MPESA_TRANSACTIONS", originalFilename: "payment.csv", storageKey: `${suffix}.csv`, fileHash: "a".repeat(64), fileSizeBytes: 10, sourceHeaders: ["Receipt"], worksheetName: null, columnMapping: { receiptCode: 0 }, rows: [{ rowNumber: 2, values: ["PAY-100"] }] });
      const importRow = (await importRepo.getForValidation(businessIds[0]!, batch!.id, userIds[0]!))!.rows[0]!;
      const [transaction] = await database.sql<{ id: string }[]>`
        INSERT INTO transactions (business_id, payment_account_id, import_row_id, receipt_code, transaction_type, direction, amount_minor, currency, source_fingerprint)
        VALUES (${businessIds[0]!}, ${account!.id}, ${importRow.id}, 'PAY-100', 'PAYMENT', 'CREDIT', 10000, 'KES', ${suffix}) RETURNING id
      `;
      const [allocation] = await database.sql<{ id: string }[]>`
        INSERT INTO allocations (business_id, transaction_id, invoice_id, amount_minor, allocation_type, source, created_by)
        VALUES (${businessIds[0]!}, ${transaction!.id}, ${invoice!.id}, 10000, 'MANUAL', 'MANUAL_REVIEW', ${userIds[0]!}) RETURNING id
      `;
      const paid = await invoiceRepo.findForBusiness(businessIds[0]!, invoice!.id, userIds[0]!);
      expect(paid).toMatchObject({ status: "PAID", paidMinor: "10000", outstandingMinor: "0" });
      await database.sql`INSERT INTO allocation_reversals (business_id, allocation_id, amount_minor, reason, reversed_by) VALUES (${businessIds[0]!}, ${allocation!.id}, 1000, 'Partial correction', ${userIds[0]!})`;
      const reversed = await invoiceRepo.findForBusiness(businessIds[0]!, invoice!.id, userIds[0]!);
      expect(reversed).toMatchObject({ status: "PARTIALLY_PAID", paidMinor: "9000", outstandingMinor: "1000", paymentHistory: [expect.objectContaining({ allocatedMinor: "10000", reversedMinor: "1000", effectiveMinor: "9000", reversals: [expect.objectContaining({ amountMinor: "1000", reason: "Partial correction" })] })] });
      await expect(invoiceRepo.voidForBusiness({ businessId: businessIds[0]!, invoiceId: invoice!.id, userId: userIds[0]! })).resolves.toBeNull();
      const voidable = await invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, invoiceNumber: "INV-VOID", amountDueMinor: "5000", issueDate: "2026-11-02" });
      await expect(invoiceRepo.voidForBusiness({ businessId: businessIds[0]!, invoiceId: voidable!.id, userId: userIds[0]! })).resolves.toMatchObject({ status: "VOID" });
      const adminVoidable = await invoiceRepo.createForBusiness({ businessId: businessIds[0]!, userId: userIds[3]!, invoiceNumber: "INV-VOID-ADMIN", amountDueMinor: "2500", issueDate: "2026-11-02" });
      await expect(invoiceRepo.voidForBusiness({ businessId: businessIds[0]!, invoiceId: adminVoidable!.id, userId: userIds[3]! })).resolves.toMatchObject({ status: "VOID" });
      const audit = await database.sql<Array<{ count: number }>>`SELECT count(*)::int AS count FROM audit_events WHERE business_id = ${businessIds[0]!} AND entity_type = 'INVOICE'`;
      expect(audit[0]?.count).toBe(5);
    } finally {
      for (const id of businessIds) {
        await database.sql`DELETE FROM audit_events WHERE business_id = ${id}`;
        await database.sql`DELETE FROM allocation_reversals WHERE business_id = ${id}`;
        await database.sql`DELETE FROM allocations WHERE business_id = ${id}`;
        await database.sql`DELETE FROM transactions WHERE business_id = ${id}`;
        await database.sql`DELETE FROM invoices WHERE business_id = ${id}`;
        await database.sql`DELETE FROM customers WHERE business_id = ${id}`;
        await database.sql`DELETE FROM import_rows WHERE business_id = ${id}`;
        await database.sql`DELETE FROM import_batches WHERE business_id = ${id}`;
        await database.sql`DELETE FROM payment_accounts WHERE business_id = ${id}`;
        await database.sql`DELETE FROM businesses WHERE id = ${id}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
    }
  });
});
