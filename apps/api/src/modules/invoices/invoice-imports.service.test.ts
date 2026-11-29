import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InvoiceImportBatchRecord, InvoiceImportsRepository } from "./invoice-imports.service.js";
import { createInvoiceImportsService } from "./invoice-imports.service.js";

const directories: string[] = [];
afterEach(async () => { for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true }); });
const batch: InvoiceImportBatchRecord = { id: "batch-1", businessId: "business-1", paymentAccountId: null, uploadedBy: "user-1", originalFilename: "invoices.csv", storageKey: "random.csv", fileHash: "a".repeat(64), importType: "INVOICES", fileSizeBytes: 64, status: "UPLOADED", totalRows: 3, acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0, sourceHeaders: ["Invoice No", "Amount Due", "Issue Date"], worksheetName: null, columnMapping: { invoiceNumber: 0, amountDue: 1, issueDate: 2 }, createdAt: new Date(), completedAt: null };
function repository(overrides: Partial<InvoiceImportsRepository> = {}): InvoiceImportsRepository {
  return {
    createBatchWithRows: vi.fn().mockResolvedValue(batch), listForBusiness: vi.fn(), findForBusiness: vi.fn().mockResolvedValue({ batch, previewRows: [] }), getForValidation: vi.fn(), findExistingInvoiceNumbers: vi.fn().mockResolvedValue([]), findExistingPaymentReferences: vi.fn().mockResolvedValue([]), saveValidationResults: vi.fn().mockResolvedValue({ ...batch, status: "READY_FOR_CONFIRMATION" }), confirmForBusiness: vi.fn(), cancelForBusiness: vi.fn(), ...overrides,
  };
}

describe("invoice imports service", () => {
  it("stores CSV uploads privately with a generated filename and preserves source rows", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-invoice-import-")); directories.push(directory);
    const repo = repository();
    const service = createInvoiceImportsService(repo, { uploadDirectory: directory, maxFileSizeBytes: 1024, maxRows: 100, maxColumns: 20 });
    const buffer = Buffer.from("Invoice No,Amount Due,Issue Date\nINV-001,1250.50,28/11/2026\n");
    await service.uploadFile({ businessId: "business-1", userId: "user-1", filename: "../../invoices.csv", buffer });
    expect(repo.createBatchWithRows).toHaveBeenCalledWith(expect.objectContaining({ businessId: "business-1", originalFilename: "invoices.csv", rows: [{ rowNumber: 2, values: ["INV-001", "1250.50", "28/11/2026"] }] }));
    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[0-9a-f-]{36}\.csv$/);
    expect(await readFile(join(directory, files[0]!))).toEqual(buffer);
    expect((await stat(join(directory, files[0]!))).mode & 0o777).toBe(0o600);
  });

  it("classifies existing and in-file duplicate invoice numbers without overwriting them", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-invoice-import-")); directories.push(directory);
    const saveValidationResults = vi.fn().mockResolvedValue({ ...batch, status: "READY_FOR_CONFIRMATION", acceptedRows: 1, rejectedRows: 1, duplicateRows: 2 });
    const repo = repository({
      getForValidation: vi.fn().mockResolvedValue({ batch, rows: [
        { id: "row-1", rowNumber: 2, values: ["INV-001", "100.00", "2026-11-01"] },
        { id: "row-2", rowNumber: 3, values: ["inv-002", "200.00", "2026-11-01"] },
        { id: "row-3", rowNumber: 4, values: [" inv-001 ", "300.00", "2026-11-01"] },
        { id: "row-4", rowNumber: 5, values: ["INV-004", "bad", "2026-11-01"] },
      ] }),
      findExistingInvoiceNumbers: vi.fn().mockResolvedValue(["INV-002"]),
      findExistingPaymentReferences: vi.fn().mockResolvedValue(["REF-EXISTING"]),
      saveValidationResults,
    });
    const service = createInvoiceImportsService(repo, { uploadDirectory: directory, maxFileSizeBytes: 1024, maxRows: 100, maxColumns: 20 });
    const result = await service.validateImport("business-1", "batch-1", "user-1", { invoiceNumber: 0, amountDue: 1, issueDate: 2 });
    expect(saveValidationResults).toHaveBeenCalledWith(expect.objectContaining({ acceptedRows: 1, rejectedRows: 1, duplicateRows: 2 }));
    expect(result.previewRows.map((row) => row.status)).toEqual(["VALID", "DUPLICATE", "DUPLICATE", "REJECTED"]);
    expect(result.previewRows[1]?.errors?.[0]?.code).toBe("DUPLICATE_INVOICE_NUMBER");
    expect(result.previewRows[0]?.normalizedData?.amountDueMinor).toBe("10000");
  });
  it("rejects duplicate payment references before confirmation", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-invoice-import-")); directories.push(directory);
    const saveValidationResults = vi.fn().mockResolvedValue({ ...batch, status: "READY_FOR_CONFIRMATION", acceptedRows: 0, rejectedRows: 0, duplicateRows: 1 });
    const repo = repository({
      getForValidation: vi.fn().mockResolvedValue({ batch: { ...batch, sourceHeaders: ["Invoice", "Amount", "Issue Date", "Payment Reference"] }, rows: [{ id: "row-ref", rowNumber: 2, values: ["INV-005", "400.00", "2026-11-01", "REF-EXISTING"] }] }),
      findExistingPaymentReferences: vi.fn().mockResolvedValue(["REF-EXISTING"]),
      saveValidationResults,
    });
    const service = createInvoiceImportsService(repo, { uploadDirectory: directory, maxFileSizeBytes: 1024, maxRows: 100, maxColumns: 20 });
    const result = await service.validateImport("business-1", "batch-1", "user-1", { invoiceNumber: 0, amountDue: 1, issueDate: 2, paymentReference: 3 });
    expect(result.previewRows[0]?.status).toBe("DUPLICATE");
    expect(result.previewRows[0]?.errors?.[0]?.code).toBe("DUPLICATE_PAYMENT_REFERENCE");
    expect(saveValidationResults).toHaveBeenCalledWith(expect.objectContaining({ acceptedRows: 0, duplicateRows: 1 }));
  });

});
