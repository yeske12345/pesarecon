import { NotFoundError, PayloadTooLargeError, ValidationError, type CustomerColumnMapping } from "@ujumu/shared";
import { basename } from "node:path";
import { parseImportFile, type ImportCellValue, type ImportFileFormat } from "../imports/import-file-parser.js";
import {
  createCustomerImportSessionStore,
  type CustomerImportSession,
} from "./customer-import-session-store.js";
import {
  findCustomerDuplicates,
  normalizeCustomerImportRow,
  suggestCustomerColumnMapping,
  toCustomerImportIdentity,
  validateCustomerColumnMapping,
  type CustomerImportCandidate,
  type CustomerImportIdentity,
  type NormalizedCustomerImportRow,
} from "./customer-import-validator.js";

export interface CustomerImportIdentityRecord {
  externalReference: string | null;
  email: string | null;
  phone: string | null;
}

export interface InsertValidCustomersInput {
  businessId: string;
  userId: string;
  candidates: CustomerImportCandidate[];
}

export interface CustomerImportsRepository {
  canImportForBusiness(businessId: string, userId: string): Promise<boolean>;
  listCustomerIdentities(businessId: string, userId: string): Promise<CustomerImportIdentityRecord[] | null>;
  insertValidCustomers(input: InsertValidCustomersInput): Promise<{ importedRows: number } | null>;
}

export interface CustomerImportsConfig {
  maxFileSizeBytes: number;
  maxRows: number;
  maxColumns: number;
  sessionTtlMs?: number;
  sessionMaxSessions?: number;
}

export type CustomerImportRowStatus = "VALID" | "DUPLICATE" | "REJECTED";

export interface CustomerImportRowPreview {
  rowNumber: number;
  values: ImportCellValue[];
  status: CustomerImportRowStatus;
  normalizedData: NormalizedCustomerImportRow | null;
  errors: Array<{ code: string; message: string }>;
}

export interface CustomerImportSessionSummary {
  token: string;
  filename: string;
  format: ImportFileFormat;
  worksheetName: string | null;
  headers: string[];
  totalRows: number;
  suggestedMapping: CustomerColumnMapping;
}

export interface CustomerImportValidationPreview {
  session: CustomerImportSessionSummary;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  rejectedRows: number;
  previewRows: CustomerImportRowPreview[];
  previewLimit: number;
}

export interface CustomerImportConfirmResult {
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  rejectedRows: number;
}

export interface CustomerImportsService {
  previewFile(input: { businessId: string; userId: string; filename: string; buffer: Buffer }): Promise<CustomerImportSessionSummary>;
  validateImport(input: { businessId: string; userId: string; token: string; mapping: CustomerColumnMapping }): Promise<CustomerImportValidationPreview>;
  confirmImport(input: { businessId: string; userId: string; token: string; mapping: CustomerColumnMapping }): Promise<CustomerImportConfirmResult>;
}

const PREVIEW_ROW_LIMIT = 200;

function safeFilename(filename: string): string {
  return (basename(filename.replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f]/g, "").trim() || "customers").slice(0, 255);
}

function sessionSummary(session: CustomerImportSession): CustomerImportSessionSummary {
  return {
    token: session.token,
    filename: session.filename,
    format: session.format,
    worksheetName: session.worksheetName,
    headers: session.headers,
    totalRows: session.totalRows,
    suggestedMapping: suggestCustomerColumnMapping(session.headers),
  };
}

function identities(existing: CustomerImportIdentityRecord[]): CustomerImportIdentity[] {
  return existing.map((customer) => toCustomerImportIdentity(customer));
}

function evaluateSessionRows(session: CustomerImportSession, mapping: CustomerColumnMapping, existing: CustomerImportIdentity[]) {
  const normalizedRows = session.rows.map((row) => ({ row, result: normalizeCustomerImportRow(row.values, mapping, row.rowNumber) }));
  const candidates: CustomerImportCandidate[] = normalizedRows.flatMap(({ row, result }) => result.ok ? [{ rowNumber: row.rowNumber, data: result.data }] : []);
  const duplicates = findCustomerDuplicates(candidates, existing);
  const duplicateByRow = new Map(duplicates.map((duplicate) => [duplicate.rowNumber, duplicate]));

  const rows: CustomerImportRowPreview[] = normalizedRows.map(({ row, result }) => {
    if (!result.ok) {
      return { rowNumber: row.rowNumber, values: row.values, status: "REJECTED" as const, normalizedData: null, errors: result.errors };
    }
    const duplicate = duplicateByRow.get(row.rowNumber);
    if (duplicate) {
      return { rowNumber: row.rowNumber, values: row.values, status: "DUPLICATE" as const, normalizedData: result.data, errors: [{ code: duplicate.code, message: duplicate.message }] };
    }
    return { rowNumber: row.rowNumber, values: row.values, status: "VALID" as const, normalizedData: result.data, errors: [] };
  });

  return {
    rows,
    candidates,
    duplicateRowNumbers: new Set(duplicates.map((duplicate) => duplicate.rowNumber)),
    validRows: rows.filter((row) => row.status === "VALID").length,
    duplicateRows: rows.filter((row) => row.status === "DUPLICATE").length,
    rejectedRows: rows.filter((row) => row.status === "REJECTED").length,
  };
}

export function createCustomerImportsService(repository: CustomerImportsRepository, config: CustomerImportsConfig): CustomerImportsService {
  const sessions = createCustomerImportSessionStore({
    ttlMs: config.sessionTtlMs,
    maxSessions: config.sessionMaxSessions,
  });

  const loadSession = (token: string, businessId: string, userId: string): CustomerImportSession => {
    const session = sessions.get(token, businessId, userId);
    if (!session) throw new NotFoundError("The customer import preview expired or could not be found. Upload the file again.");
    return session;
  };

  return {
    async previewFile(input) {
      if (!(await repository.canImportForBusiness(input.businessId, input.userId))) {
        throw new NotFoundError("Business not found or you do not have permission to import customers.");
      }
      if (input.buffer.byteLength > config.maxFileSizeBytes) {
        throw new PayloadTooLargeError(`The uploaded file exceeds the ${Math.floor(config.maxFileSizeBytes / 1_048_576)} MB limit.`);
      }
      const filename = safeFilename(input.filename);
      const parsed = await parseImportFile(input.buffer, filename, { maxRows: config.maxRows, maxColumns: config.maxColumns });
      const session = sessions.create({
        businessId: input.businessId,
        userId: input.userId,
        filename,
        format: parsed.format,
        worksheetName: parsed.worksheetName,
        headers: parsed.headers,
        rows: parsed.rows,
      });
      return sessionSummary(session);
    },

    async validateImport(input) {
      const session = loadSession(input.token, input.businessId, input.userId);
      const mappingErrors = validateCustomerColumnMapping(input.mapping, session.headers);
      if (mappingErrors.length) throw new ValidationError("The customer column mapping is incomplete or invalid.", { details: mappingErrors });
      const existing = await repository.listCustomerIdentities(input.businessId, input.userId);
      if (!existing) throw new NotFoundError("Business not found or you do not have permission to import customers.");
      const evaluation = evaluateSessionRows(session, input.mapping, identities(existing));
      return {
        session: sessionSummary(session),
        totalRows: session.totalRows,
        validRows: evaluation.validRows,
        duplicateRows: evaluation.duplicateRows,
        rejectedRows: evaluation.rejectedRows,
        previewRows: evaluation.rows.slice(0, PREVIEW_ROW_LIMIT),
        previewLimit: PREVIEW_ROW_LIMIT,
      };
    },

    async confirmImport(input) {
      const session = loadSession(input.token, input.businessId, input.userId);
      const mappingErrors = validateCustomerColumnMapping(input.mapping, session.headers);
      if (mappingErrors.length) throw new ValidationError("The customer column mapping is incomplete or invalid.", { details: mappingErrors });
      const existing = await repository.listCustomerIdentities(input.businessId, input.userId);
      if (!existing) throw new NotFoundError("Business not found or you do not have permission to import customers.");
      const evaluation = evaluateSessionRows(session, input.mapping, identities(existing));
      const candidates = evaluation.candidates.filter((candidate) => !evaluation.duplicateRowNumbers.has(candidate.rowNumber));
      const inserted = await repository.insertValidCustomers({ businessId: input.businessId, userId: input.userId, candidates });
      if (!inserted) throw new NotFoundError("Business not found or you do not have permission to import customers.");
      const rejectedRows = evaluation.rejectedRows;
      const importedRows = inserted.importedRows;
      sessions.delete(session.token);
      return {
        totalRows: session.totalRows,
        importedRows,
        duplicateRows: Math.max(0, session.totalRows - importedRows - rejectedRows),
        rejectedRows,
      };
    },
  };
}
