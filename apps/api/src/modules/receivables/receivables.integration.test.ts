import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ConflictError } from "@ujumu/shared";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresImportsRepository } from "../imports/imports.repository.js";
import { createPostgresCustomersRepository } from "../invoices/customers.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresReceivablesRepository } from "./receivables.repository.js";
import { createReceivablesService } from "./receivables.service.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("receivables PostgreSQL integration", () => {
  it("derives statements, ageing and promise lifecycles without changing invoice balances", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    const businessIds: string[] = [];
    let workspaceId: string | undefined;
    try {
      for (const role of ["owner", "viewer", "outsider"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${role}-${suffix}@example.test`}, 'test-hash', ${`Receivables ${role}`}) RETURNING id`;
        userIds.push(user!.id);
      }
      const [ownerId, viewerId, outsiderId] = userIds;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: ownerId!, name: `Receivables Workspace ${suffix}` });
      workspaceId = workspace.id;
      const businesses = createPostgresBusinessesRepository(database);
      const businessA = await businesses.createForWorkspace({ userId: ownerId!, workspaceId: workspace.id, name: `Receivables Client A ${suffix}`, registrationNumber: "BN-A" });
      const businessB = await businesses.createForWorkspace({ userId: ownerId!, workspaceId: workspace.id, name: `Receivables Client B ${suffix}`, registrationNumber: "BN-B" });
      businessIds.push(businessA!.id, businessB!.id);
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${viewerId!}, 'MEMBER')`;
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessA!.id}, ${viewerId!}, 'VIEWER')`;

      const customers = createPostgresCustomersRepository(database);
      const customerA1 = await customers.createForBusiness({ businessId: businessA!.id, userId: ownerId!, name: "Jane Wanjiku", phone: "0712345678" });
      const customerA2 = await customers.createForBusiness({ businessId: businessA!.id, userId: ownerId!, name: "Peter Otieno" });
      const customerB1 = await customers.createForBusiness({ businessId: businessB!.id, userId: ownerId!, name: "Foreign Customer" });

      const invoices = createPostgresInvoicesRepository(database);
      const inv1 = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-1", customerId: customerA1!.id, amountDueMinor: "10000", issueDate: "2026-11-01", dueDate: "2026-11-30", paymentReference: "INV-1", description: "Consulting" });
      const inv2 = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-2", customerId: customerA1!.id, amountDueMinor: "5000", issueDate: "2026-12-01" });
      const inv3 = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-3", customerId: customerA2!.id, amountDueMinor: "2000", issueDate: "2026-11-15", dueDate: "2026-10-01" });
      const invVoid = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-VOID", customerId: customerA1!.id, amountDueMinor: "9000", issueDate: "2026-11-05", dueDate: "2026-10-01" });
      await invoices.voidForBusiness({ businessId: businessA!.id, invoiceId: invVoid!.id, userId: ownerId! });
      const invB = await invoices.createForBusiness({ businessId: businessB!.id, userId: ownerId!, invoiceNumber: "INV-B", customerId: customerB1!.id, amountDueMinor: "3000", issueDate: "2026-11-01", dueDate: "2026-11-15" });

      const accountA = await businesses.createPaymentAccount({ businessId: businessA!.id, userId: ownerId!, accountType: "PAYBILL", accountIdentifier: `PAY-${suffix}` });
      const accountB = await businesses.createPaymentAccount({ businessId: businessB!.id, userId: ownerId!, accountType: "TILL", accountIdentifier: `TILL-${suffix}` });
      const importRepo = createPostgresImportsRepository(database);
      async function transactionRow(businessId: string, accountId: string, receipt: string, amount: string, transactionAt: string | null): Promise<string> {
        const batch = await importRepo.createBatchWithRows({
          businessId, userId: ownerId!, paymentAccountId: accountId, importType: "MPESA_TRANSACTIONS",
          originalFilename: `${receipt}.csv`, storageKey: `${suffix}-${receipt}.csv`, fileHash: randomUUID().replaceAll("-", "").padEnd(64, "a").slice(0, 64),
          fileSizeBytes: 10, sourceHeaders: ["Receipt"], worksheetName: null, columnMapping: { receiptCode: 0 },
          rows: [{ rowNumber: 2, values: [receipt] }],
        });
        const row = (await importRepo.getForValidation(businessId, batch!.id, ownerId!))!.rows[0]!;
        const [transaction] = await database.sql<{ id: string }[]>`
          INSERT INTO transactions (business_id, payment_account_id, import_row_id, receipt_code, transaction_type, direction, amount_minor, currency, source_fingerprint, transaction_at)
          VALUES (${businessId}, ${accountId}, ${row.id}, ${receipt}, 'PAYMENT', 'CREDIT', ${amount}::bigint, 'KES', ${`${suffix}-${receipt}`}, ${transactionAt}::timestamptz)
          RETURNING id
        `;
        return transaction!.id;
      }
      async function allocate(businessId: string, transactionId: string, invoiceId: string, amount: string, createdAt: string): Promise<string> {
        const [allocation] = await database.sql<{ id: string }[]>`
          INSERT INTO allocations (business_id, transaction_id, invoice_id, amount_minor, allocation_type, source, created_by, created_at)
          VALUES (${businessId}, ${transactionId}, ${invoiceId}, ${amount}::bigint, 'MANUAL', 'MANUAL_REVIEW', ${ownerId!}, ${createdAt}::timestamptz)
          RETURNING id
        `;
        return allocation!.id;
      }

      const tx1 = await transactionRow(businessA!.id, accountA!.id, "PAY-1", "4000", "2026-11-10T10:00:00Z");
      const allocation1 = await allocate(businessA!.id, tx1, inv1!.id, "4000", "2026-11-10T10:05:00Z");
      const tx2 = await transactionRow(businessA!.id, accountA!.id, "PAY-2", "1000", null);
      await allocate(businessA!.id, tx2, inv1!.id, "1000", "2026-11-20T09:00:00Z");
      await database.sql`INSERT INTO allocation_reversals (business_id, allocation_id, amount_minor, reason, reversed_by, created_at) VALUES (${businessA!.id}, ${allocation1}, 500, 'Partial correction', ${ownerId!}, '2026-11-25T09:00:00Z')`;
      const tx3 = await transactionRow(businessA!.id, accountA!.id, "PAY-3", "3000", "2026-12-02T08:00:00Z");
      await allocate(businessA!.id, tx3, inv1!.id, "2000", "2026-12-02T08:05:00Z");
      await allocate(businessA!.id, tx3, inv2!.id, "1000", "2026-12-02T08:06:00Z");
      const txB = await transactionRow(businessB!.id, accountB!.id, "PAY-B", "3000", "2026-11-10T08:00:00Z");
      await allocate(businessB!.id, txB, invB!.id, "3000", "2026-11-10T08:05:00Z");

      const receivables = createReceivablesService(createPostgresReceivablesRepository(database));

      const fullStatement = await receivables.statement(businessA!.id, customerA1!.id, ownerId!, { from: null, to: null });
      expect(fullStatement).toMatchObject({
        openingBalanceMinor: "0", totalDebitsMinor: "15500", totalCreditsMinor: "8000", closingBalanceMinor: "7500",
      });
      expect(fullStatement!.entries.map((entry) => entry.kind)).toEqual(["INVOICE", "ALLOCATION", "ALLOCATION", "ALLOCATION_REVERSAL", "INVOICE", "ALLOCATION", "ALLOCATION"]);
      expect(fullStatement!.entries.filter((entry) => entry.reference === "PAY-2")[0]?.occurredOn).toBe("2026-11-20");

      const periodStatement = await receivables.statement(businessA!.id, customerA1!.id, ownerId!, { from: "2026-11-15", to: "2026-11-30" });
      expect(periodStatement).toMatchObject({ openingBalanceMinor: "6000", totalDebitsMinor: "500", totalCreditsMinor: "1000", closingBalanceMinor: "5500" });
      expect(periodStatement!.entries.map((entry) => entry.kind)).toEqual(["ALLOCATION", "ALLOCATION_REVERSAL"]);

      const otherCustomerStatement = await receivables.statement(businessA!.id, customerA2!.id, ownerId!, { from: null, to: null });
      expect(otherCustomerStatement).toMatchObject({ totalDebitsMinor: "2000", totalCreditsMinor: "0", closingBalanceMinor: "2000" });
      await expect(receivables.statement(businessB!.id, customerA1!.id, ownerId!, { from: null, to: null })).resolves.toBeNull();
      await expect(receivables.statement(businessA!.id, customerA1!.id, outsiderId!, { from: null, to: null })).resolves.toBeNull();

      const ageing = await receivables.ageing(businessA!.id, ownerId!, "2026-12-05");
      expect(ageing).toMatchObject({ asOf: "2026-12-05", totals: { outstandingMinor: "9500", invoiceCount: 3, customerCount: 2 } });
      expect(ageing!.buckets.find((bucket) => bucket.key === "DAYS_1_30")).toMatchObject({ invoiceCount: 1, outstandingMinor: "3500" });
      expect(ageing!.buckets.find((bucket) => bucket.key === "NO_DUE_DATE")).toMatchObject({ invoiceCount: 1, outstandingMinor: "4000" });
      expect(ageing!.buckets.find((bucket) => bucket.key === "DAYS_61_90")).toMatchObject({ invoiceCount: 1, outstandingMinor: "2000" });
      await expect(receivables.ageing(businessA!.id, outsiderId!, "2026-12-05")).resolves.toBeNull();

      const balanceBefore = (await invoices.findForBusiness(businessA!.id, inv1!.id, ownerId!))!.outstandingMinor;
      const created = await receivables.createPromise({ businessId: businessA!.id, customerId: customerA1!.id, userId: ownerId!, invoiceId: inv1!.id, promisedAmountMinor: "3000", promisedDate: "2026-12-20", note: "Customer will pay" });
      expect(created).toMatchObject({ status: "OPEN", promisedAmountMinor: "3000", invoiceNumber: "INV-1", isOverdue: false });
      await expect(receivables.createPromise({ businessId: businessA!.id, customerId: customerA1!.id, userId: viewerId!, promisedAmountMinor: "1000", promisedDate: "2026-12-20" })).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(receivables.createPromise({ businessId: businessA!.id, customerId: customerA1!.id, userId: outsiderId!, promisedAmountMinor: "1000", promisedDate: "2026-12-20" })).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(receivables.createPromise({ businessId: businessA!.id, customerId: customerA1!.id, userId: ownerId!, invoiceId: inv3!.id, promisedAmountMinor: "1000", promisedDate: "2026-12-20" })).rejects.toMatchObject({ name: "NotFoundError" });

      const kept = await receivables.updatePromise({ businessId: businessA!.id, customerId: customerA1!.id, promiseId: created.id, userId: ownerId!, expectedStatus: "OPEN", changes: { status: "KEPT" } });
      expect(kept).toMatchObject({ status: "KEPT", completedBy: ownerId });
      await expect(receivables.updatePromise({ businessId: businessA!.id, customerId: customerA1!.id, promiseId: created.id, userId: ownerId!, expectedStatus: "OPEN", changes: { status: "BROKEN" } })).rejects.toBeInstanceOf(ConflictError);
      await expect(receivables.updatePromise({ businessId: businessA!.id, customerId: customerA1!.id, promiseId: created.id, userId: viewerId!, changes: { note: "viewer" } })).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(receivables.updatePromise({ businessId: businessB!.id, customerId: customerB1!.id, promiseId: created.id, userId: ownerId!, changes: { note: "cross business" } })).rejects.toMatchObject({ name: "NotFoundError" });

      const balanceAfter = (await invoices.findForBusiness(businessA!.id, inv1!.id, ownerId!))!.outstandingMinor;
      expect(balanceAfter).toBe(balanceBefore);
      const [audit] = await database.sql<{ count: number }[]>`SELECT count(*)::int AS count FROM audit_events WHERE business_id = ${businessA!.id} AND entity_type = 'PAYMENT_PROMISE'`;
      expect(audit!.count).toBe(2);
      const listed = await receivables.listCustomerPromises(businessA!.id, customerA1!.id, viewerId!);
      expect(listed).toHaveLength(1);
    } finally {
      for (const id of businessIds) {
        await database.sql`DELETE FROM payment_promises WHERE business_id = ${id}`;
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
