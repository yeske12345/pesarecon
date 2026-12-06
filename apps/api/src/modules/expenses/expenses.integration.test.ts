import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ConflictError } from "@ujumu/shared";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresImportsRepository } from "../imports/imports.repository.js";
import { createPostgresCustomersRepository } from "../invoices/customers.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresExpensesRepository } from "./expenses.repository.js";
import { createExpensesService } from "./expenses.service.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("expenses PostgreSQL integration", () => {
  it("handles categories, register lifecycle, budgets, recurring drafts and cash flow", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const uploadDirectory = await mkdtemp(join(tmpdir(), "ujumu-expenses-integration-"));
    const suffix = randomUUID();
    const userIds: string[] = [];
    const businessIds: string[] = [];
    let workspaceId: string | undefined;
    try {
      for (const role of ["owner", "viewer", "accountant", "outsider"]) {
        const [user] = await database.sql<{ id: string }[]>`
          INSERT INTO users (email, password_hash, full_name)
          VALUES (${`${role}-${suffix}@example.test`}, 'test-hash', ${`Expenses ${role}`})
          RETURNING id
        `;
        userIds.push(user!.id);
      }
      const [ownerId, viewerId, accountantId, outsiderId] = userIds;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: ownerId!, name: `Expenses Workspace ${suffix}` });
      workspaceId = workspace.id;
      const businesses = createPostgresBusinessesRepository(database);
      const businessA = await businesses.createForWorkspace({ userId: ownerId!, workspaceId: workspace.id, name: `Expenses Client A ${suffix}`, registrationNumber: "BN-EA" });
      const businessB = await businesses.createForWorkspace({ userId: ownerId!, workspaceId: workspace.id, name: `Expenses Client B ${suffix}`, registrationNumber: "BN-EB" });
      businessIds.push(businessA!.id, businessB!.id);
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${viewerId!}, 'MEMBER')`;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${accountantId!}, 'MEMBER')`;
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessA!.id}, ${viewerId!}, 'VIEWER')`;
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessA!.id}, ${accountantId!}, 'ACCOUNTANT')`;

      const service = createExpensesService(createPostgresExpensesRepository(database), {
        uploadDirectory,
        maxFileSizeBytes: 10 * 1_024 * 1_024,
      });

      // Categories: seeded once, custom category lifecycle, defaults protected.
      const seeded = await service.listCategories(businessA!.id, ownerId!, false);
      expect(seeded).toHaveLength(10);
      const seededAgain = await service.listCategories(businessA!.id, ownerId!, false);
      expect(seededAgain).toHaveLength(10);
      const rent = seeded.find((category) => category.name === "Rent")!;
      await expect(service.updateCategory({ businessId: businessA!.id, categoryId: rent.id, userId: ownerId!, changes: { name: "Rent 2" } })).rejects.toBeInstanceOf(ConflictError);
      const custom = await service.createCategory({ businessId: businessA!.id, userId: accountantId!, name: "Subscriptions" });
      const renamed = await service.updateCategory({ businessId: businessA!.id, categoryId: custom.id, userId: accountantId!, changes: { name: "Software Subscriptions" } });
      expect(renamed.name).toBe("Software Subscriptions");
      await expect(service.createCategory({ businessId: businessA!.id, userId: accountantId!, name: "software subscriptions" })).rejects.toBeInstanceOf(ConflictError);
      await expect(service.createCategory({ businessId: businessA!.id, userId: viewerId!, name: "Blocked" })).rejects.toMatchObject({ name: "NotFoundError" });

      const utilities = seeded.find((category) => category.name === "Utilities")!;

      // Register CRUD and lifecycle.
      const recorded = await service.createExpense({
        businessId: businessA!.id, userId: accountantId!, categoryId: utilities.id,
        supplier: "KPLC", description: "November electricity", expenseDate: "2026-11-15",
        dueDate: "2026-11-25", amountMinor: "120000", status: "RECORDED",
      });
      expect(recorded.status).toBe("RECORDED");
      const planned = await service.createExpense({
        businessId: businessA!.id, userId: ownerId!, categoryId: utilities.id,
        description: "December electricity", expenseDate: "2026-12-02",
        dueDate: "2026-12-15", amountMinor: "130000", status: "PLANNED",
      });
      const paid = await service.createExpense({
        businessId: businessA!.id, userId: ownerId!, categoryId: utilities.id,
        description: "October electricity", expenseDate: "2026-10-05",
        amountMinor: "90000", status: "RECORDED",
      });
      await service.changeExpenseStatus({ businessId: businessA!.id, expenseId: paid.id, userId: ownerId!, status: "PAID" });
      const voided = await service.createExpense({
        businessId: businessA!.id, userId: ownerId!, categoryId: utilities.id,
        description: "Duplicate bill", expenseDate: "2026-11-16",
        amountMinor: "50000", status: "RECORDED",
      });
      await service.changeExpenseStatus({ businessId: businessA!.id, expenseId: voided.id, userId: ownerId!, status: "VOID" });
      await service.updateExpense({
        businessId: businessA!.id, expenseId: recorded.id, userId: accountantId!,
        changes: { amountMinor: "125000", supplier: "Kenya Power" },
      });
      await expect(service.changeExpenseStatus({ businessId: businessA!.id, expenseId: recorded.id, userId: ownerId!, status: "PLANNED" })).rejects.toBeInstanceOf(ConflictError);
      await expect(service.updateExpense({ businessId: businessA!.id, expenseId: voided.id, userId: ownerId!, changes: { amountMinor: "1" } })).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(service.createExpense({
        businessId: businessA!.id, userId: viewerId!, categoryId: utilities.id,
        description: "Viewer bill", expenseDate: "2026-11-10", amountMinor: "100", status: "RECORDED",
      })).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(service.createExpense({
        businessId: businessB!.id, userId: outsiderId!, categoryId: utilities.id,
        description: "Outsider bill", expenseDate: "2026-11-10", amountMinor: "100", status: "RECORDED",
      })).rejects.toMatchObject({ name: "NotFoundError" });

      const search = await service.listExpenses(businessA!.id, viewerId!, { search: "electricity", status: "RECORDED", page: 1, pageSize: 10 });
      expect(search!.total).toBe(1);
      expect(search!.items[0]!.amountMinor).toBe("125000");
      const allForOwner = await service.listExpenses(businessA!.id, ownerId!, { page: 1, pageSize: 10 });
      expect(allForOwner!.total).toBe(4);
      await expect(service.listExpenses(businessB!.id, outsiderId!, { page: 1, pageSize: 10 })).rejects.toMatchObject({ name: "NotFoundError" });

      // Budgets use only RECORDED + PAID expenses by expense date.
      const budget = await service.upsertBudget({
        businessId: businessA!.id, userId: accountantId!, categoryId: utilities.id,
        period: "2026-11", amountMinor: "200000",
      });
      expect(budget.actualMinor).toBe("125000");
      expect(budget.remainingMinor).toBe("75000");
      expect(budget.varianceMinor).toBe("-75000");
      const updatedBudget = await service.upsertBudget({
        businessId: businessA!.id, userId: accountantId!, categoryId: utilities.id,
        period: "2026-11", amountMinor: "100000",
      });
      expect(updatedBudget.remainingMinor).toBe("-25000");
      const november = await service.getBudgetPeriod(businessA!.id, viewerId!, "2026-11");
      expect(november.totals).toMatchObject({ budgetMinor: "100000", actualMinor: "125000", remainingMinor: "-25000" });
      const december = await service.getBudgetPeriod(businessA!.id, viewerId!, "2026-12");
      expect(december.totals.actualMinor).toBe("0");
      await expect(service.upsertBudget({ businessId: businessA!.id, userId: viewerId!, categoryId: utilities.id, period: "2026-11", amountMinor: "1" })).rejects.toMatchObject({ name: "NotFoundError" });

      // Recurring monthly template clamps month-end and advances atomically.
      const recurring = await service.createTemplate({
        businessId: businessA!.id, userId: accountantId!, categoryId: utilities.id,
        supplier: "KPLC", description: "Water", amountMinor: "40000",
        cadence: "MONTHLY", nextOccurrenceDate: "2026-01-31", endDate: null,
      });
      expect(recurring.nextOccurrenceDate).toBe("2026-01-31");
      const firstDraft = await service.generateDraft({ businessId: businessA!.id, templateId: recurring.id, userId: accountantId!, asOfDate: "2026-01-31" });
      expect(firstDraft.expense?.status).toBe("PLANNED");
      expect(firstDraft.expense?.expenseDate).toBe("2026-01-31");
      expect(firstDraft.template.nextOccurrenceDate).toBe("2026-02-28");
      const secondDraft = await service.generateDraft({ businessId: businessA!.id, templateId: recurring.id, userId: accountantId!, asOfDate: "2026-02-28" });
      expect(secondDraft.expense?.expenseDate).toBe("2026-02-28");
      expect(secondDraft.template.nextOccurrenceDate).toBe("2026-03-31");
      await expect(service.generateDraft({ businessId: businessA!.id, templateId: recurring.id, userId: accountantId!, asOfDate: "2026-03-01" })).rejects.toBeInstanceOf(ConflictError);
      const [occurrenceCount] = await database.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM expenses
        WHERE business_id = ${businessA!.id} AND recurring_template_id = ${recurring.id}
      `;
      expect(occurrenceCount!.count).toBe(2);
      await database.sql`UPDATE expense_categories SET is_active = false WHERE business_id = ${businessA!.id} AND id = ${custom.id}`;
      const historical = await service.getBudgetPeriod(businessA!.id, ownerId!, "2026-11");
      expect(historical).toBeTruthy();

      // Cash flow: reversal-aware invoice balance, expenses, and tenant isolation.
      const customers = createPostgresCustomersRepository(database);
      const customer = await customers.createForBusiness({ businessId: businessA!.id, userId: ownerId!, name: "Acme Customer" });
      const invoices = createPostgresInvoicesRepository(database);
      const openInvoice = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-CF-1", customerId: customer!.id, amountDueMinor: "100000", issueDate: "2026-11-01", dueDate: "2026-11-30" });
      const paidInvoice = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-CF-2", customerId: customer!.id, amountDueMinor: "40000", issueDate: "2026-11-02", dueDate: "2026-11-20" });
      const voidInvoice = await invoices.createForBusiness({ businessId: businessA!.id, userId: ownerId!, invoiceNumber: "INV-CF-3", customerId: customer!.id, amountDueMinor: "30000", issueDate: "2026-11-03", dueDate: "2026-11-10" });
      await invoices.voidForBusiness({ businessId: businessA!.id, invoiceId: voidInvoice!.id, userId: ownerId! });

      const accountA = await businesses.createPaymentAccount({ businessId: businessA!.id, userId: ownerId!, accountType: "PAYBILL", accountIdentifier: `PAY-${suffix}` });
      const importRepo = createPostgresImportsRepository(database);
      async function transactionRow(receipt: string, amount: string): Promise<string> {
        const batch = await importRepo.createBatchWithRows({
          businessId: businessA!.id, userId: ownerId!, paymentAccountId: accountA!.id, importType: "MPESA_TRANSACTIONS",
          originalFilename: `${receipt}.csv`, storageKey: `${suffix}-${receipt}.csv`, fileHash: randomUUID().replaceAll("-", "").padEnd(64, "b").slice(0, 64),
          fileSizeBytes: 10, sourceHeaders: ["Receipt"], worksheetName: null, columnMapping: { receiptCode: 0 },
          rows: [{ rowNumber: 2, values: [receipt] }],
        });
        const row = (await importRepo.getForValidation(businessA!.id, batch!.id, ownerId!))!.rows[0]!;
        const [transaction] = await database.sql<{ id: string }[]>`
          INSERT INTO transactions (business_id, payment_account_id, import_row_id, receipt_code, transaction_type, direction, amount_minor, currency, source_fingerprint, transaction_at)
          VALUES (${businessA!.id}, ${accountA!.id}, ${row.id}, ${receipt}, 'PAYMENT', 'CREDIT', ${amount}::bigint, 'KES', ${`${suffix}-${receipt}`}, '2026-11-10T10:00:00Z'::timestamptz)
          RETURNING id
        `;
        return transaction!.id;
      }
      async function allocate(transactionId: string, invoiceId: string, amount: string): Promise<string> {
        const [allocation] = await database.sql<{ id: string }[]>`
          INSERT INTO allocations (business_id, transaction_id, invoice_id, amount_minor, allocation_type, source, created_by, created_at)
          VALUES (${businessA!.id}, ${transactionId}, ${invoiceId}, ${amount}::bigint, 'MANUAL', 'MANUAL_REVIEW', ${ownerId!}, '2026-11-10T10:05:00Z'::timestamptz)
          RETURNING id
        `;
        return allocation!.id;
      }
      const tx = await transactionRow("PAY-CF-1", "70000");
      const allocation = await allocate(tx, openInvoice!.id, "30000");
      await database.sql`INSERT INTO allocation_reversals (business_id, allocation_id, amount_minor, reason, reversed_by, created_at) VALUES (${businessA!.id}, ${allocation}, 5000, 'Correction', ${ownerId!}, '2026-11-12T09:00:00Z')`;
      const tx2 = await transactionRow("PAY-CF-2", "40000");
      await allocate(tx2, paidInvoice!.id, "40000");

      const cashFlow = await service.getCashFlow(businessA!.id, viewerId!, "2026-12-05");
      const collection = cashFlow.expectedInflows.items.find((item) => item.id === openInvoice!.id)!;
      expect(collection.amountMinor).toBe("75000");
      expect(collection.isOverdue).toBe(true);
      expect(cashFlow.expectedInflows.items.some((item) => item.id === paidInvoice!.id)).toBe(false);
      expect(cashFlow.expectedInflows.items.some((item) => item.id === voidInvoice!.id)).toBe(false);
      const outflowIds = cashFlow.expectedOutflows.items.map((item) => item.id);
      expect(outflowIds).toContain(planned.id);
      expect(outflowIds).toContain(recorded.id);
      expect(outflowIds).not.toContain(paid.id);
      expect(outflowIds).not.toContain(voided.id);
      expect(cashFlow.expectedOutflows.overdueMinor).toBe("205000");
      await expect(service.getCashFlow(businessA!.id, outsiderId!, "2026-12-05")).rejects.toMatchObject({ name: "NotFoundError" });

      // Receipts: private storage, metadata, duplicate hash and deletion.
      const receiptBuffer = Buffer.from("%PDF-1.7 receipt");
      const uploaded = await service.uploadAttachment({
        businessId: businessA!.id, expenseId: recorded.id, userId: accountantId!,
        filename: "receipt.pdf", mimetype: "application/pdf", buffer: receiptBuffer,
      });
      expect(uploaded.fileName).toBe("receipt.pdf");
      const files = await readdir(join(uploadDirectory, "expenses"));
      expect(files).toHaveLength(1);
      const file = await service.getAttachmentFile(businessA!.id, recorded.id, uploaded.id, viewerId!);
      expect(file?.buffer.equals(receiptBuffer)).toBe(true);
      await expect(service.uploadAttachment({
        businessId: businessA!.id, expenseId: recorded.id, userId: accountantId!,
        filename: "copy.pdf", mimetype: "application/pdf", buffer: receiptBuffer,
      })).rejects.toBeInstanceOf(ConflictError);
      await service.deleteAttachment(businessA!.id, recorded.id, uploaded.id, accountantId!);
      expect(await readdir(join(uploadDirectory, "expenses"))).toHaveLength(0);

      const [audit] = await database.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM audit_events
        WHERE business_id = ${businessA!.id} AND entity_type IN ('EXPENSE','MONTHLY_BUDGET','RECURRING_EXPENSE_TEMPLATE','EXPENSE_ATTACHMENT','EXPENSE_CATEGORY')
      `;
      expect(audit!.count).toBeGreaterThan(10);
    } finally {
      for (const id of businessIds) {
        await database.sql`DELETE FROM expense_attachments WHERE business_id = ${id}`;
        await database.sql`DELETE FROM expenses WHERE business_id = ${id}`;
        await database.sql`DELETE FROM recurring_expense_templates WHERE business_id = ${id}`;
        await database.sql`DELETE FROM monthly_budgets WHERE business_id = ${id}`;
        await database.sql`DELETE FROM expense_categories WHERE business_id = ${id}`;
        await database.sql`DELETE FROM audit_events WHERE business_id = ${id}`;
        await database.sql`DELETE FROM allocation_reversals WHERE business_id = ${id}`;
        await database.sql`DELETE FROM allocations WHERE business_id = ${id}`;
        await database.sql`DELETE FROM transactions WHERE business_id = ${id}`;
        await database.sql`DELETE FROM invoices WHERE business_id = ${id}`;
        await database.sql`DELETE FROM customers WHERE business_id = ${id}`;
        await database.sql`DELETE FROM import_rows WHERE business_id = ${id}`;
        await database.sql`DELETE FROM import_batches WHERE business_id = ${id}`;
        await database.sql`DELETE FROM payment_accounts WHERE business_id = ${id}`;
        await database.sql`DELETE FROM business_memberships WHERE business_id = ${id}`;
        await database.sql`DELETE FROM businesses WHERE id = ${id}`;
      }
      if (workspaceId) {
        await database.sql`DELETE FROM workspace_memberships WHERE workspace_id = ${workspaceId}`;
        await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      }
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
      await rm(uploadDirectory, { recursive: true, force: true });
    }
  });
});
