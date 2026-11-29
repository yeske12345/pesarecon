import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import { NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError, type ImportColumnMapping } from "@ujumu/shared";
import { parseImportFile, type ImportCellValue, type ParsedImportRow } from "./import-file-parser.js";
import { normalizeImportRow, suggestColumnMapping, validateColumnMapping, type NormalizedMpesaTransaction } from "./import-row-validator.js";

export interface ImportBatchRecord {
  id: string; businessId: string; paymentAccountId: string | null; uploadedBy: string;
  importType: "MPESA_TRANSACTIONS" | "INVOICES"; originalFilename: string; storageKey: string;
  fileHash: string; fileSizeBytes: number; status: string; totalRows: number | null;
  acceptedRows: number; rejectedRows: number; duplicateRows: number; possibleDuplicateRows: number; sourceHeaders: string[];
  worksheetName: string | null; columnMapping: ImportColumnMapping | null; createdAt: Date; completedAt: Date | null;
}
export interface PotentialDuplicateCandidate { transactionId: string; receiptCode: string | null; transactionAt: Date | string | null; amountMinor: string; payerPhone: string | null; direction: string; }
export interface ImportRowError { code: string; message: string; candidateTransactions?: PotentialDuplicateCandidate[]; candidateRowNumbers?: number[]; }
export interface ImportRowPreview { id?: string; rowNumber: number; values: ImportCellValue[]; status: string; normalizedData?: NormalizedMpesaTransaction | null; errors?: ImportRowError[]; }
export interface ImportBatchWithPreview { batch: ImportBatchRecord; previewRows: ImportRowPreview[]; }
export interface ImportValidationSource { batch: ImportBatchRecord; rows: Array<{ id: string; rowNumber: number; values: ImportCellValue[] }>; }
export interface ImportValidationResult { rowNumber: number; status: "VALID" | "REJECTED" | "DUPLICATE" | "POSSIBLE_DUPLICATE"; normalizedData: NormalizedMpesaTransaction | null; errorDetails: ImportRowError[]; }
export interface CreateImportBatchInput {
  businessId: string; userId: string; paymentAccountId: string; importType: "MPESA_TRANSACTIONS";
  originalFilename: string; storageKey: string; fileHash: string; fileSizeBytes: number;
  sourceHeaders: string[]; worksheetName: string | null; columnMapping: ImportColumnMapping; rows: ParsedImportRow[];
}
export interface ImportsRepository {
  createBatchWithRows(input: CreateImportBatchInput): Promise<ImportBatchRecord | null>;
  listForBusiness(businessId: string, userId: string): Promise<ImportBatchRecord[] | null>;
  findForBusiness(businessId: string, batchId: string, userId: string): Promise<ImportBatchWithPreview | null>;
  cancelForBusiness(businessId: string, batchId: string, userId: string): Promise<ImportBatchRecord | null>;
  getForValidation(businessId: string, batchId: string, userId: string): Promise<ImportValidationSource | null>;
  findExistingReceiptCodes(businessId: string, receiptCodes: string[]): Promise<string[]>;
  findPotentialDuplicateCandidates(businessId: string, candidates: Array<{ rowNumber: number; amountMinor: string; payerPhone: string; transactionAt: string; direction: string }>): Promise<Array<{ rowNumber: number; candidates: PotentialDuplicateCandidate[] }>>;
  saveValidationResults(input: { businessId: string; batchId: string; userId: string; mapping: ImportColumnMapping; results: ImportValidationResult[]; acceptedRows: number; rejectedRows: number; duplicateRows: number; possibleDuplicateRows: number }): Promise<ImportBatchRecord | null>;
  resolvePotentialDuplicate(input: { businessId: string; batchId: string; rowId: string; userId: string; decision: "IMPORT" | "SKIP" }): Promise<ImportBatchRecord | null>;
  confirmForBusiness(businessId: string, batchId: string, userId: string): Promise<ImportBatchRecord | null>;
}
export interface ImportsServiceConfig { uploadDirectory: string; maxFileSizeBytes: number; maxRows: number; maxColumns: number; }
export interface UploadStatementInput { businessId: string; userId: string; paymentAccountId: string; filename: string; buffer: Buffer; }
export interface ImportsService {
  uploadStatement(input: UploadStatementInput): Promise<ImportBatchWithPreview>;
  listImports(businessId: string, userId: string): Promise<ImportBatchRecord[] | null>;
  getImport(businessId: string, batchId: string, userId: string): Promise<ImportBatchWithPreview | null>;
  cancelImport(businessId: string, batchId: string, userId: string): Promise<ImportBatchRecord | null>;
  validateImport(businessId: string, batchId: string, userId: string, mapping: ImportColumnMapping): Promise<ImportBatchWithPreview>;
  confirmImport(businessId: string, batchId: string, userId: string): Promise<ImportBatchRecord | null>;
  resolvePotentialDuplicate(businessId: string, batchId: string, rowId: string, userId: string, decision: "IMPORT" | "SKIP"): Promise<ImportBatchRecord | null>;
}

function safeOriginalFilename(filename: string): string {
  const normalized = basename(filename.replace(/\\/g, "/"))
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return (normalized || "statement").slice(0, 255);
}

async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const details = await lstat(directory);
  if (!details.isDirectory() || details.isSymbolicLink()) {
    throw new ServiceUnavailableError("The private import storage directory is not a safe directory.");
  }
  await chmod(directory, 0o700);
}

export function createImportsService(repository: ImportsRepository, config: ImportsServiceConfig): ImportsService {
  const uploadDirectory = isAbsolute(config.uploadDirectory)
    ? config.uploadDirectory
    : resolve(process.cwd(), config.uploadDirectory);

  return {
    async uploadStatement(input) {
      if (input.buffer.byteLength > config.maxFileSizeBytes) {
        throw new PayloadTooLargeError(`The uploaded file exceeds the ${Math.floor(config.maxFileSizeBytes / 1_048_576)} MB limit.`);
      }
      const originalFilename = safeOriginalFilename(input.filename);
      const parsed = await parseImportFile(input.buffer, originalFilename, {
        maxRows: config.maxRows,
        maxColumns: config.maxColumns,
      });
      await ensurePrivateDirectory(uploadDirectory);
      const extension = extname(originalFilename).toLowerCase();
      const storageKey = `${randomUUID()}${extension}`;
      const storagePath = join(uploadDirectory, storageKey);
      const fileHash = createHash("sha256").update(input.buffer).digest("hex");
      await writeFile(storagePath, input.buffer, { flag: "wx", mode: 0o600 });

      try {
        const batch = await repository.createBatchWithRows({
          businessId: input.businessId,
          userId: input.userId,
          paymentAccountId: input.paymentAccountId,
          importType: "MPESA_TRANSACTIONS",
          originalFilename,
          storageKey,
          fileHash,
          fileSizeBytes: input.buffer.byteLength,
          sourceHeaders: parsed.headers,
          worksheetName: parsed.worksheetName,
          columnMapping: suggestColumnMapping(parsed.headers),
          rows: parsed.rows,
        });
        if (!batch) throw new NotFoundError("Business or payment account not found, or access denied.");
        return { batch, previewRows: parsed.rows.slice(0, 20).map((row) => ({ ...row, status: "PENDING" })) };
      } catch (error) {
        await unlink(storagePath).catch(() => undefined);
        throw error;
      }
    },
    listImports: (businessId, userId) => repository.listForBusiness(businessId, userId),
    getImport: (businessId, batchId, userId) => repository.findForBusiness(businessId, batchId, userId),
    cancelImport: (businessId, batchId, userId) => repository.cancelForBusiness(businessId, batchId, userId),
    confirmImport: (businessId, batchId, userId) => repository.confirmForBusiness(businessId, batchId, userId),
    resolvePotentialDuplicate: (businessId, batchId, rowId, userId, decision) => repository.resolvePotentialDuplicate({ businessId, batchId, rowId, userId, decision }),
    async validateImport(businessId, batchId, userId, mapping) {
      const source = await repository.getForValidation(businessId, batchId, userId);
      if (!source) throw new NotFoundError("Import not found or access denied.");
      const mappingErrors = validateColumnMapping(mapping, source.batch.sourceHeaders);
      if (mappingErrors.length > 0) throw new ValidationError("The column mapping is incomplete or invalid.", { details: mappingErrors });

      const normalized = source.rows.map((row) => ({ row, result: normalizeImportRow(row.values, mapping) }));
      const receiptCodes = normalized.flatMap(({ result }) => result.ok && result.data.receiptCode ? [result.data.receiptCode.trim().toUpperCase()] : []);
      const existingReceiptCodes = new Set((await repository.findExistingReceiptCodes(businessId, [...new Set(receiptCodes)])).map((code) => code.trim().toUpperCase()));
      const potentialCandidates = normalized.flatMap(({ row, result }) => result.ok && !result.data.receiptCode && result.data.payerPhone && result.data.transactionAt
        ? [{ rowNumber: row.rowNumber, amountMinor: result.data.amountMinor, payerPhone: result.data.payerPhone, transactionAt: result.data.transactionAt, direction: result.data.direction }]
        : []);
      const potentialMatches = await repository.findPotentialDuplicateCandidates(businessId, potentialCandidates);
      const existingPotentialRows = new Map(potentialMatches.map((match) => [match.rowNumber, match.candidates]));
      const seenReceiptCodes = new Set<string>();
      const seenPotentialRows: Array<{ rowNumber: number; data: NormalizedMpesaTransaction }> = [];
      const results: ImportValidationResult[] = normalized.map(({ row, result }) => {
        if (!result.ok) return { rowNumber: row.rowNumber, status: "REJECTED", normalizedData: null, errorDetails: result.errors };
        const receiptCode = result.data.receiptCode?.trim().toUpperCase();
        if (receiptCode && (existingReceiptCodes.has(receiptCode) || seenReceiptCodes.has(receiptCode))) {
          return { rowNumber: row.rowNumber, status: "DUPLICATE", normalizedData: result.data, errorDetails: [{ code: "DUPLICATE_RECEIPT", message: "This M-Pesa receipt code already exists in this business or appears earlier in this file." }] };
        }
        if (receiptCode) seenReceiptCodes.add(receiptCode);
        if (!receiptCode && result.data.payerPhone && result.data.transactionAt) {
          const time = Date.parse(result.data.transactionAt);
          const sameBatchCandidates = seenPotentialRows.filter((previous) => previous.data.amountMinor === result.data.amountMinor && previous.data.payerPhone === result.data.payerPhone && previous.data.direction === result.data.direction && previous.data.transactionAt !== null && Math.abs(Date.parse(previous.data.transactionAt) - time) <= 120_000);
          const existingCandidates = existingPotentialRows.get(row.rowNumber) ?? [];
          if (existingCandidates.length > 0 || sameBatchCandidates.length > 0) {
            return { rowNumber: row.rowNumber, status: "POSSIBLE_DUPLICATE", normalizedData: result.data, errorDetails: [{ code: "POSSIBLE_DUPLICATE", message: "A transaction with the same amount, phone and a nearby time exists. Review the candidate before importing this row.", candidateTransactions: existingCandidates, candidateRowNumbers: sameBatchCandidates.map((candidate) => candidate.rowNumber) }] };
          }
          seenPotentialRows.push({ rowNumber: row.rowNumber, data: result.data });
        }
        return { rowNumber: row.rowNumber, status: "VALID", normalizedData: result.data, errorDetails: [] };
      });
      const acceptedRows = results.filter((row) => row.status === "VALID").length;
      const rejectedRows = results.filter((row) => row.status === "REJECTED").length;
      const duplicateRows = results.filter((row) => row.status === "DUPLICATE").length;
      const possibleDuplicateRows = results.filter((row) => row.status === "POSSIBLE_DUPLICATE").length;
      const batch = await repository.saveValidationResults({ businessId, batchId, userId, mapping, results, acceptedRows, rejectedRows, duplicateRows, possibleDuplicateRows });
      if (!batch) throw new NotFoundError("Import not found, already processed, or access denied.");
      const previewRows = results.slice(0, 20).map((row, index) => ({ id: source.rows[index]!.id, rowNumber: row.rowNumber, values: source.rows[index]!.values, status: row.status, normalizedData: row.normalizedData, errors: row.errorDetails }));
      return { batch, previewRows };
    },
  };
}
