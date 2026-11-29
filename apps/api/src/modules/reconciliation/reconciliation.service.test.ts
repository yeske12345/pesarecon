import { describe, expect, it, vi } from "vitest";
import type { ReconciliationResult } from "@ujumu/reconciliation";
import { ConflictError } from "@ujumu/shared";
import { createReconciliationService, type ReconciliationRepository } from "./reconciliation.service.js";

const businessId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const dataset = {
  transactions: [{ id: "tx-1", businessId, receiptCode: null, accountReference: "INV-1", amountMinor: 10000n, availableMinor: 10000n, currency: "KES", transactionType: "PAYMENT" as const, direction: "CREDIT" as const, transactionAt: "2026-11-10T08:00:00.000Z", transactionDate: "2026-11-10", payerPhone: "0712345678", payerName: "Jane" }],
  invoices: [{ id: "inv-1", businessId, invoiceNumber: "INV-1", paymentReference: "INV-1", amountDueMinor: 10000n, outstandingMinor: 10000n, currency: "KES", status: "OPEN" as const, customerName: "Jane", customerPhone: "254712345678", issueDate: "2026-11-01", dueDate: null }],
};
const persisted = { run: { id: "run-1", businessId, initiatedBy: userId, status: "COMPLETED" as const, idempotencyKey: "request-1", rulesVersion: "v1", periodStart: null, periodEnd: null, transactionCount: 1, invoiceCount: 1, matchedCount: 1, suggestedCount: 0, unmatchedCount: 0, startedAt: "2026-11-10T08:00:00.000Z", completedAt: "2026-11-10T08:00:00.000Z" }, proposals: [], results: [] };

function setup() {
  const repository: ReconciliationRepository = {
    loadInput: vi.fn().mockResolvedValue(dataset),
    findRunByIdempotencyKey: vi.fn().mockResolvedValue(null),
    createRunWithResults: vi.fn().mockResolvedValue(persisted),
    listRuns: vi.fn().mockResolvedValue([]),
    findRun: vi.fn().mockResolvedValue(persisted),
  };
  return { repository, service: createReconciliationService(repository) };
}

describe("reconciliation service", () => {
  it("loads business data, runs deterministic matching and persists the result", async () => {
    const { repository, service } = setup();
    const result = await service.createRun({ businessId, userId, idempotencyKey: "request-1" });
    expect(result).toEqual(persisted);
    expect(repository.loadInput).toHaveBeenCalledWith({ businessId, userId, period: undefined });
    expect(repository.createRunWithResults).toHaveBeenCalledWith(expect.objectContaining({ businessId, userId, idempotencyKey: "request-1", dataset, result: expect.objectContaining<Partial<ReconciliationResult>>({ summary: { transactionCount: 1, invoiceCount: 1, matchedCount: 0, suggestedCount: 1, unmatchedCount: 0 } }) }));
  });

  it("returns the existing run for a repeated idempotency key without rerunning", async () => {
    const { repository, service } = setup();
    vi.mocked(repository.findRunByIdempotencyKey).mockResolvedValue(persisted);
    const result = await service.createRun({ businessId, userId, idempotencyKey: "request-1" });
    expect(result).toEqual(persisted);
    expect(repository.loadInput).not.toHaveBeenCalled();
    expect(repository.createRunWithResults).not.toHaveBeenCalled();
  });

  it("rejects an idempotency key reused for a different period", async () => {
    const { repository, service } = setup();
    vi.mocked(repository.findRunByIdempotencyKey).mockRejectedValue(new ConflictError("different period"));
    await expect(service.createRun({ businessId, userId, idempotencyKey: "request-1", period: { startDate: "2026-11-01", endDate: "2026-11-30" } })).rejects.toBeInstanceOf(ConflictError);
    expect(repository.loadInput).not.toHaveBeenCalled();
  });

  it("returns null when the user cannot access the business", async () => {
    const { repository, service } = setup();
    vi.mocked(repository.loadInput).mockResolvedValue(null);
    await expect(service.createRun({ businessId, userId, idempotencyKey: "request-1" })).resolves.toBeNull();
    expect(repository.createRunWithResults).not.toHaveBeenCalled();
  });
});
