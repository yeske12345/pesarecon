import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConflictError } from "@ujumu/shared";
import { createImportsService, type ImportsRepository, type ImportBatchRecord } from "./imports.service.js";

const batch: ImportBatchRecord = {
  id: "batch-1", businessId: "business-1", paymentAccountId: "account-1", uploadedBy: "user-1",
  importType: "MPESA_TRANSACTIONS", originalFilename: "statement.csv", storageKey: "generated.csv",
  fileHash: "hash", fileSizeBytes: 36, status: "UPLOADED", totalRows: 1, acceptedRows: 0,
  rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0, sourceHeaders: ["Receipt", "Amount"], worksheetName: null, columnMapping: null,
  createdAt: new Date("2026-11-28T00:00:00Z"), completedAt: null,
};

const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))); });

function repository(overrides: Partial<ImportsRepository> = {}): ImportsRepository {
  return {
    createBatchWithRows: vi.fn().mockResolvedValue(batch),
    listForBusiness: vi.fn(),
    findForBusiness: vi.fn(),
    cancelForBusiness: vi.fn(),
    getForValidation: vi.fn(),
    findExistingReceiptCodes: vi.fn().mockResolvedValue([]),
    findPotentialDuplicateCandidates: vi.fn().mockResolvedValue([]),
    saveValidationResults: vi.fn(),
    resolvePotentialDuplicate: vi.fn(),
    confirmForBusiness: vi.fn(),
    ...overrides,
  };
}

describe("imports service", () => {
  it("stores an upload under a generated private filename and persists its parsed raw rows", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-import-")); dirs.push(directory);
    const repo = repository();
    const service = createImportsService(repo, { uploadDirectory: directory, maxFileSizeBytes: 1024, maxRows: 100, maxColumns: 20 });
    const buffer = Buffer.from("Receipt,Amount\nQX123,1500\n");
    const result = await service.uploadStatement({ businessId: "business-1", userId: "user-1", paymentAccountId: "account-1", filename: "../../client-statement.csv", buffer });
    expect(repo.createBatchWithRows).toHaveBeenCalledWith(expect.objectContaining({
      businessId: "business-1", userId: "user-1", paymentAccountId: "account-1",
      originalFilename: "client-statement.csv", importType: "MPESA_TRANSACTIONS",
      sourceHeaders: ["Receipt", "Amount"], rows: [{ rowNumber: 2, values: ["QX123", "1500"] }],
    }));
    const stored = await readdir(directory);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatch(/^[0-9a-f-]{36}\.csv$/);
    expect(await readFile(join(directory, stored[0]!))).toEqual(buffer);
    expect((await stat(join(directory, stored[0]!))).mode & 0o777).toBe(0o600);
    expect(result.previewRows).toEqual([{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }]);
  });

  it("removes the private file if the database rejects the import", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-import-")); dirs.push(directory);
    const repo = repository({ createBatchWithRows: vi.fn().mockRejectedValue(new ConflictError("Already imported.")) });
    const service = createImportsService(repo, { uploadDirectory: directory, maxFileSizeBytes: 1024, maxRows: 100, maxColumns: 20 });
    await expect(service.uploadStatement({ businessId: "business-1", userId: "user-1", paymentAccountId: "account-1", filename: "statement.csv", buffer: Buffer.from("Receipt,Amount\nQX123,1500\n") })).rejects.toBeInstanceOf(ConflictError);
    expect(await readdir(directory)).toEqual([]);
  });

  it("validates rows, flags exact duplicates and sends ambiguous matches to human review", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-import-")); dirs.push(directory);
    const source = {
      batch: { ...batch, sourceHeaders: ["Receipt", "Paid In", "Phone", "Completion Time", "Details"], paymentAccountId: "account-1" },
      rows: [
        { id: "row-2", rowNumber: 2, values: ["QX001", "1500.00", "0712345678", "28/11/2026 14:05:06", "Customer payment"] },
        { id: "row-3", rowNumber: 3, values: ["QX002", "200.00", "", "", "Customer payment"] },
        { id: "row-4", rowNumber: 4, values: ["QX002", "200.00", "", "", "Duplicate receipt"] },
        { id: "row-5", rowNumber: 5, values: ["QX003", "bad", "", "", "Invalid amount"] },
        { id: "row-6", rowNumber: 6, values: ["", "100.00", "254712345678", "2026-11-28T11:05:30.000Z", "No receipt"] },
        { id: "row-7", rowNumber: 7, values: ["", "100.00", "0712345678", "2026-11-28T11:06:30.000Z", "Same batch candidate"] },
        { id: "row-8", rowNumber: 8, values: ["", "200.00", "254723456789", "2026-11-28T12:00:00.000Z", "Existing candidate"] },
      ],
    };
    const saveValidationResults = vi.fn().mockImplementation(async (input) => ({ ...batch, status: "READY_FOR_CONFIRMATION", columnMapping: input.mapping, acceptedRows: input.acceptedRows, rejectedRows: input.rejectedRows, duplicateRows: input.duplicateRows, possibleDuplicateRows: input.possibleDuplicateRows }));
    const findPotentialDuplicateCandidates = vi.fn().mockResolvedValue([{ rowNumber: 8, candidates: [{ transactionId: "existing-transaction", receiptCode: "QX999", transactionAt: "2026-11-28T11:59:00.000Z", amountMinor: "20000", payerPhone: "254723456789", direction: "CREDIT" }] }]);
    const repo = repository({
      getForValidation: vi.fn().mockResolvedValue(source),
      findExistingReceiptCodes: vi.fn().mockResolvedValue(["QX001"]),
      findPotentialDuplicateCandidates,
      saveValidationResults,
    });
    const service = createImportsService(repo, { uploadDirectory: directory, maxFileSizeBytes: 1024, maxRows: 100, maxColumns: 20 });
    const result = await service.validateImport("business-1", "batch-1", "user-1", { receiptCode: 0, paidIn: 1, payerPhone: 2, transactionAt: 3, details: 4 });
    expect(saveValidationResults).toHaveBeenCalledWith(expect.objectContaining({ acceptedRows: 2, rejectedRows: 1, duplicateRows: 2, possibleDuplicateRows: 2 }));
    expect(findPotentialDuplicateCandidates).toHaveBeenCalledWith("business-1", expect.arrayContaining([expect.objectContaining({ rowNumber: 6, payerPhone: "254712345678" })]));
    expect(result.previewRows.map((row) => row.status)).toEqual(["DUPLICATE", "VALID", "DUPLICATE", "REJECTED", "VALID", "POSSIBLE_DUPLICATE", "POSSIBLE_DUPLICATE"]);
    expect(result.previewRows[5]?.id).toBe("row-7");
    expect(result.previewRows[5]?.errors?.[0]?.code).toBe("POSSIBLE_DUPLICATE");
    expect(result.previewRows[6]?.errors?.[0]?.candidateTransactions?.[0]).toMatchObject({ transactionId: "existing-transaction", receiptCode: "QX999" });
  });

  it("rejects oversized files before writing them to disk", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-import-")); dirs.push(directory);
    const service = createImportsService(repository(), { uploadDirectory: directory, maxFileSizeBytes: 10, maxRows: 100, maxColumns: 20 });
    await expect(service.uploadStatement({ businessId: "business-1", userId: "user-1", paymentAccountId: "account-1", filename: "statement.csv", buffer: Buffer.alloc(11) })).rejects.toMatchObject({ statusCode: 413 });
    expect(await readdir(directory)).toEqual([]);
  });
});
