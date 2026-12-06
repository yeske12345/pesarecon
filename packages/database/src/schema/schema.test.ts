import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  allocationReversals,
  allocations,
  auditEvents,
  businesses,
  importBatches,
  importRows,
  invoices,
  matchProposals,
  paymentAccounts,
  paymentPromises,
  transactions,
  users,
} from "./index.js";

describe("database schema organisation", () => {
  it("uses the agreed snake_case table names", () => {
    expect(getTableName(users)).toBe("users");
    expect(getTableName(businesses)).toBe("businesses");
    expect(getTableName(paymentAccounts)).toBe("payment_accounts");
    expect(getTableName(importBatches)).toBe("import_batches");
    expect(getTableName(importRows)).toBe("import_rows");
    expect(getTableName(transactions)).toBe("transactions");
    expect(getTableName(invoices)).toBe("invoices");
    expect(getTableName(allocations)).toBe("allocations");
    expect(getTableName(allocationReversals)).toBe("allocation_reversals");
    expect(getTableName(matchProposals)).toBe("match_proposals");
    expect(getTableName(auditEvents)).toBe("audit_events");
    expect(getTableName(paymentPromises)).toBe("payment_promises");
  });

  it("stores financial amounts as required bigint minor units", () => {
    for (const table of [transactions, invoices, allocations, allocationReversals, matchProposals, paymentPromises]) {
      const columns = getTableColumns(table);
      const amountColumn = Object.values(columns).find((column) =>
        column.name.endsWith("_minor")
      );

      expect(amountColumn).toBeDefined();
      expect(amountColumn?.dataType).toBe("bigint");
      expect(amountColumn?.notNull).toBe(true);
    }
  });

  it("uses UUID primary keys and timezone-aware timestamps", () => {
    const transactionColumns = getTableColumns(transactions);
    expect(transactionColumns.id.primary).toBe(true);
    expect(transactionColumns.id.dataType).toBe("string");
    expect(transactionColumns.createdAt.dataType).toBe("date");
    expect(transactionColumns.createdAt.columnType).toBe("PgTimestamp");
  });

  it("supports idempotent allocations and links accepted proposals", () => {
    const allocationColumns = getTableColumns(allocations);
    expect(allocationColumns.matchProposalId).toBeDefined();
    expect(allocationColumns.idempotencyKey.notNull).toBe(true);
    expect(allocationColumns.requestFingerprint.notNull).toBe(true);
  });

  it("supports idempotent append-only allocation reversals", () => {
    const reversalColumns = getTableColumns(allocationReversals);
    expect(reversalColumns.idempotencyKey.notNull).toBe(true);
    expect(reversalColumns.requestFingerprint.notNull).toBe(true);
  });
});
