import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import { ConflictError, NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError, type InvoiceColumnMapping } from "@ujumu/shared";
import { parseImportFile, type ImportCellValue, type ParsedImportRow } from "../imports/import-file-parser.js";
import { normalizeInvoiceImportRow, suggestInvoiceColumnMapping, validateInvoiceColumnMapping, type NormalizedInvoiceImportRow } from "./invoice-import-validator.js";

export interface InvoiceImportBatchRecord {
  id: string; businessId: string; paymentAccountId: null; uploadedBy: string; importType: "INVOICES";
  originalFilename: string; storageKey: string; fileHash: string; fileSizeBytes: number; status: string;
  totalRows: number | null; acceptedRows: number; rejectedRows: number; duplicateRows: number; possibleDuplicateRows: number;
  sourceHeaders: string[]; worksheetName: string | null; columnMapping: InvoiceColumnMapping | null; createdAt: Date; completedAt: Date | null;
}
export interface InvoiceImportRowPreview { id: string; rowNumber: number; values: ImportCellValue[]; status: string; normalizedData?: NormalizedInvoiceImportRow | null; errors?: Array<{ code: string; message: string }>; }
export interface InvoiceImportWithPreview { batch: InvoiceImportBatchRecord; previewRows: InvoiceImportRowPreview[]; }
export interface InvoiceImportSource { batch: InvoiceImportBatchRecord; rows: Array<{ id: string; rowNumber: number; values: ImportCellValue[] }>; }
export interface InvoiceImportValidationResult { rowNumber: number; status: "VALID" | "REJECTED" | "DUPLICATE"; normalizedData: NormalizedInvoiceImportRow | null; errorDetails: Array<{ code: string; message: string }>; }
export interface CreateInvoiceImportBatchInput { businessId: string; userId: string; originalFilename: string; storageKey: string; fileHash: string; fileSizeBytes: number; sourceHeaders: string[]; worksheetName: string | null; columnMapping: InvoiceColumnMapping; rows: ParsedImportRow[]; }
export interface InvoiceImportsRepository {
  createBatchWithRows(input: CreateInvoiceImportBatchInput): Promise<InvoiceImportBatchRecord | null>;
  listForBusiness(businessId: string, userId: string): Promise<InvoiceImportBatchRecord[] | null>;
  findForBusiness(businessId: string, batchId: string, userId: string): Promise<InvoiceImportWithPreview | null>;
  getForValidation(businessId: string, batchId: string, userId: string): Promise<InvoiceImportSource | null>;
  findExistingInvoiceNumbers(businessId: string, numbers: string[]): Promise<string[]>;
  findExistingPaymentReferences(businessId: string, references: string[]): Promise<string[]>;
  saveValidationResults(input: { businessId: string; batchId: string; userId: string; mapping: InvoiceColumnMapping; results: InvoiceImportValidationResult[]; acceptedRows: number; rejectedRows: number; duplicateRows: number }): Promise<InvoiceImportBatchRecord | null>;
  confirmForBusiness(businessId: string, batchId: string, userId: string): Promise<InvoiceImportBatchRecord | null>;
  cancelForBusiness(businessId: string, batchId: string, userId: string): Promise<InvoiceImportBatchRecord | null>;
}
export interface InvoiceImportsConfig { uploadDirectory: string; maxFileSizeBytes: number; maxRows: number; maxColumns: number; }
export interface InvoiceImportsService {
  uploadFile(input: { businessId: string; userId: string; filename: string; buffer: Buffer }): Promise<InvoiceImportWithPreview>;
  listImports(businessId: string, userId: string): Promise<InvoiceImportBatchRecord[] | null>;
  getImport(businessId: string, batchId: string, userId: string): Promise<InvoiceImportWithPreview | null>;
  validateImport(businessId: string, batchId: string, userId: string, mapping: InvoiceColumnMapping): Promise<InvoiceImportWithPreview>;
  confirmImport(businessId: string, batchId: string, userId: string): Promise<InvoiceImportBatchRecord | null>;
  cancelImport(businessId: string, batchId: string, userId: string): Promise<InvoiceImportBatchRecord | null>;
}
function safeFilename(filename: string): string { return (basename(filename.replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f]/g, "").trim() || "invoices").slice(0, 255); }
async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const details = await lstat(directory);
  if (!details.isDirectory() || details.isSymbolicLink()) throw new ServiceUnavailableError("The private import storage directory is not a safe directory.");
  await chmod(directory, 0o700);
}

export function createInvoiceImportsService(repository: InvoiceImportsRepository, config: InvoiceImportsConfig): InvoiceImportsService {
  const uploadDirectory = isAbsolute(config.uploadDirectory) ? config.uploadDirectory : resolve(process.cwd(), config.uploadDirectory);
  return {
    async uploadFile(input) {
      if (input.buffer.byteLength > config.maxFileSizeBytes) throw new PayloadTooLargeError(`The uploaded file exceeds the ${Math.floor(config.maxFileSizeBytes / 1_048_576)} MB limit.`);
      const filename = safeFilename(input.filename);
      const parsed = await parseImportFile(input.buffer, filename, { maxRows: config.maxRows, maxColumns: config.maxColumns });
      await ensurePrivateDirectory(uploadDirectory);
      const storageKey = `${randomUUID()}${extname(filename).toLowerCase()}`;
      const storagePath = join(uploadDirectory, storageKey);
      await writeFile(storagePath, input.buffer, { flag: "wx", mode: 0o600 });
      let batch: InvoiceImportBatchRecord | null;
      try {
        batch = await repository.createBatchWithRows({ businessId: input.businessId, userId: input.userId, originalFilename: filename, storageKey, fileHash: createHash("sha256").update(input.buffer).digest("hex"), fileSizeBytes: input.buffer.byteLength, sourceHeaders: parsed.headers, worksheetName: parsed.worksheetName, columnMapping: suggestInvoiceColumnMapping(parsed.headers), rows: parsed.rows });
      } catch (error) {
        await unlink(storagePath).catch(() => undefined);
        throw error;
      }
      if (!batch) {
        await unlink(storagePath).catch(() => undefined);
        throw new NotFoundError("Business not found or you do not have permission to import invoices.");
      }
      const preview = await repository.findForBusiness(input.businessId, batch.id, input.userId);
      if (!preview) throw new NotFoundError("Invoice import preview could not be loaded.");
      return preview;
    },
    listImports: (businessId, userId) => repository.listForBusiness(businessId, userId),
    getImport: (businessId, batchId, userId) => repository.findForBusiness(businessId, batchId, userId),
    confirmImport: (businessId, batchId, userId) => repository.confirmForBusiness(businessId, batchId, userId),
    cancelImport: (businessId, batchId, userId) => repository.cancelForBusiness(businessId, batchId, userId),
    async validateImport(businessId, batchId, userId, mapping) {
      const source = await repository.getForValidation(businessId, batchId, userId);
      if (!source) throw new NotFoundError("Invoice import not found or access denied.");
      const mappingErrors = validateInvoiceColumnMapping(mapping, source.batch.sourceHeaders);
      if (mappingErrors.length) throw new ValidationError("The invoice column mapping is incomplete or invalid.", { details: mappingErrors });
      const normalized = source.rows.map((row) => ({ row, result: normalizeInvoiceImportRow(row.values, mapping) }));
      const invoiceNumbers = normalized.flatMap(({ result }) => result.ok ? [result.data.invoiceNumber.trim().toLowerCase()] : []);
      const paymentReferences = normalized.flatMap(({ result }) => result.ok && result.data.paymentReference ? [result.data.paymentReference.trim().toLowerCase()] : []);
      const [existingInvoices, existingReferences] = await Promise.all([
        repository.findExistingInvoiceNumbers(businessId, [...new Set(invoiceNumbers)]),
        repository.findExistingPaymentReferences(businessId, [...new Set(paymentReferences)]),
      ]);
      const existing = new Set(existingInvoices.map((value) => value.trim().toLowerCase()));
      const existingRefs = new Set(existingReferences.map((value) => value.trim().toLowerCase()));
      const seen = new Set<string>(); const seenRefs = new Set<string>();
      const results: InvoiceImportValidationResult[] = normalized.map(({ row, result }) => {
        if (!result.ok) return { rowNumber: row.rowNumber, status: "REJECTED", normalizedData: null, errorDetails: result.errors };
        const key = result.data.invoiceNumber.trim().toLowerCase();
        const reference = result.data.paymentReference?.trim().toLowerCase() ?? null;
        const duplicateErrors: Array<{ code: string; message: string }> = [];
        if (existing.has(key) || seen.has(key)) duplicateErrors.push({ code: "DUPLICATE_INVOICE_NUMBER", message: "This invoice number already exists in this business or appears earlier in this file." });
        if (reference && (existingRefs.has(reference) || seenRefs.has(reference))) duplicateErrors.push({ code: "DUPLICATE_PAYMENT_REFERENCE", message: "This payment reference is already assigned to an invoice in this business or appears earlier in this file." });
        if (duplicateErrors.length) return { rowNumber: row.rowNumber, status: "DUPLICATE", normalizedData: result.data, errorDetails: duplicateErrors };
        seen.add(key); if (reference) seenRefs.add(reference);
        return { rowNumber: row.rowNumber, status: "VALID", normalizedData: result.data, errorDetails: [] };
      });
      const acceptedRows = results.filter((row) => row.status === "VALID").length;
      const rejectedRows = results.filter((row) => row.status === "REJECTED").length;
      const duplicateRows = results.filter((row) => row.status === "DUPLICATE").length;
      const batch = await repository.saveValidationResults({ businessId, batchId, userId, mapping, results, acceptedRows, rejectedRows, duplicateRows });
      if (!batch) throw new ConflictError("Invoice import is already processed or access is denied.");
      return { batch, previewRows: results.slice(0, 20).map((row, index) => ({ id: source.rows[index]!.id, rowNumber: row.rowNumber, values: source.rows[index]!.values, status: row.status, normalizedData: row.normalizedData, errors: row.errorDetails })) };
    },
  };
}
