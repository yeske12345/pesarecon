import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createDatabase, type DatabaseClient } from "./client.js";
import { runMigrations } from "./migrate.js";
import {
  allocationReversals,
  allocations,
  businesses,
  customers,
  importBatches,
  importRows,
  invoices,
  paymentAccounts,
  transactions,
  users,
  workspaces,
} from "./schema/index.js";

const databaseUrl = process.env.DATABASE_URL;

const describeWithDatabase = databaseUrl ? describe : describe.skip;

class RollbackTestData extends Error {
  constructor() {
    super("rollback test data");
  }
}

describeWithDatabase("database integration", () => {
  const setup = async (): Promise<DatabaseClient> => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const client = createDatabase({ url: databaseUrl, maxConnections: 2 });
    await runMigrations(
      client.db,
      fileURLToPath(new URL("./migrations", import.meta.url))
    );
    return client;
  };

  it("connects, applies migrations and reports health", async () => {
    const client = await setup();
    try {
      const health = await client.checkHealth();
      expect(health.ok).toBe(true);
      expect(health.latencyMs).toBeGreaterThanOrEqual(0);
    } finally {
      await client.close();
    }
  });

  it("persists a valid financial chain and rolls it back", async () => {
    const client = await setup();
    try {
      await expect(
        client.db.transaction(async (tx) => {
          const [user] = await tx
            .insert(users)
            .values({
              email: `integration-${randomUUID()}@example.test`,
              passwordHash: "not-a-real-hash",
              fullName: "Integration Test",
            })
            .returning();

          if (!user) throw new Error("user insert failed");

          const [workspace] = await tx
            .insert(workspaces)
            .values({ name: "Integration Workspace" })
            .returning();
          if (!workspace) throw new Error("workspace insert failed");

          const [business] = await tx
            .insert(businesses)
            .values({ workspaceId: workspace.id, name: "Integration Business" })
            .returning();
          if (!business) throw new Error("business insert failed");

          const [account] = await tx
            .insert(paymentAccounts)
            .values({
              businessId: business.id,
              accountType: "PAYBILL",
              accountIdentifier: "247247",
            })
            .returning();
          if (!account) throw new Error("payment account insert failed");

          const [batch] = await tx
            .insert(importBatches)
            .values({
              businessId: business.id,
              paymentAccountId: account.id,
              uploadedBy: user.id,
              importType: "MPESA_TRANSACTIONS",
              originalFilename: "statement.csv",
              storageKey: "imports/statement.csv",
              fileHash: "hash",
              fileSizeBytes: 100,
              status: "COMPLETED",
            })
            .returning();
          if (!batch) throw new Error("import batch insert failed");

          const [row] = await tx
            .insert(importRows)
            .values({
              businessId: business.id,
              importBatchId: batch.id,
              rowNumber: 1,
              rawData: { receipt: "ABC123" },
              status: "IMPORTED",
            })
            .returning();
          if (!row) throw new Error("import row insert failed");

          const [transaction] = await tx
            .insert(transactions)
            .values({
              businessId: business.id,
              paymentAccountId: account.id,
              importRowId: row.id,
              receiptCode: "ABC123",
              transactionType: "PAYMENT",
              direction: "CREDIT",
              amountMinor: 10_000n,
              currency: "KES",
              sourceFingerprint: "fingerprint-1",
              transactionAt: new Date(),
            })
            .returning();
          if (!transaction) throw new Error("transaction insert failed");

          const [customer] = await tx
            .insert(customers)
            .values({ businessId: business.id, name: "Integration Customer" })
            .returning();
          if (!customer) throw new Error("customer insert failed");

          const [invoice] = await tx
            .insert(invoices)
            .values({
              businessId: business.id,
              customerId: customer.id,
              invoiceNumber: `INV-${randomUUID()}`,
              amountDueMinor: 10_000n,
              currency: "KES",
              issueDate: "2026-11-01",
              status: "OPEN",
            })
            .returning();
          if (!invoice) throw new Error("invoice insert failed");

          const [allocation] = await tx
            .insert(allocations)
            .values({
              businessId: business.id,
              transactionId: transaction.id,
              invoiceId: invoice.id,
              amountMinor: 6_000n,
              allocationType: "AUTOMATIC",
              source: "RECONCILIATION",
              createdBy: user.id,
            })
            .returning();
          if (!allocation) throw new Error("allocation insert failed");

          await tx.insert(allocationReversals).values({
            businessId: business.id,
            allocationId: allocation.id,
            amountMinor: 1_000n,
            reason: "Integration test reversal",
            reversedBy: user.id,
          });

          throw new RollbackTestData();
        })
      ).rejects.toBeInstanceOf(RollbackTestData);
    } finally {
      await client.close();
    }
  });

  it("rejects cross-business payment-account references", async () => {
    const client = await setup();
    try {
      await expect(
        client.db.transaction(async (tx) => {
          const [user] = await tx
            .insert(users)
            .values({
              email: `cross-${randomUUID()}@example.test`,
              passwordHash: "not-a-real-hash",
              fullName: "Cross Business Test",
            })
            .returning();
          if (!user) throw new Error("user insert failed");

          const [workspace] = await tx
            .insert(workspaces)
            .values({ name: "Cross Workspace" })
            .returning();
          if (!workspace) throw new Error("workspace insert failed");

          const [businessA] = await tx
            .insert(businesses)
            .values({ workspaceId: workspace.id, name: "Business A" })
            .returning();
          const [businessB] = await tx
            .insert(businesses)
            .values({ workspaceId: workspace.id, name: "Business B" })
            .returning();
          if (!businessA || !businessB) throw new Error("business insert failed");

          const [accountA] = await tx
            .insert(paymentAccounts)
            .values({
              businessId: businessA.id,
              accountType: "PAYBILL",
              accountIdentifier: "111111",
            })
            .returning();
          if (!accountA) throw new Error("payment account insert failed");

          const [batch] = await tx
            .insert(importBatches)
            .values({
              businessId: businessB.id,
              paymentAccountId: null,
              uploadedBy: user.id,
              importType: "INVOICES",
              originalFilename: "invoices.csv",
              storageKey: "imports/invoices.csv",
              fileHash: "hash-b",
              fileSizeBytes: 10,
              status: "COMPLETED",
            })
            .returning();
          if (!batch) throw new Error("import batch insert failed");

          const [row] = await tx
            .insert(importRows)
            .values({
              businessId: businessB.id,
              importBatchId: batch.id,
              rowNumber: 1,
              rawData: {},
              status: "IMPORTED",
            })
            .returning();
          if (!row) throw new Error("import row insert failed");

          await tx.insert(transactions).values({
            businessId: businessB.id,
            paymentAccountId: accountA.id,
            importRowId: row.id,
            transactionType: "PAYMENT",
            direction: "CREDIT",
            amountMinor: 1_000n,
            currency: "KES",
            sourceFingerprint: "fingerprint-cross",
          });
        })
      ).rejects.toThrow();
    } finally {
      await client.close();
    }
  });
});
