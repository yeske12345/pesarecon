import { NotFoundError, ValidationError } from "@ujumu/shared";
import { parseImportFile, type ImportCellValue, type ParsedImportFile } from "../imports/import-file-parser.js";
import {
  buildCustomerImportLookup,
  classifyCustomerImportRows,
  customerContactKeySet,
  normalizeCustomerImportRow,
  suggestCustomerImportMapping,
  validateCustomerImportMapping,
  type CustomerColumnMapping,
  type CustomerContactLookup,
  type CustomerContactValues,
  type CustomerImportError,
  type CustomerImportRowStatus,
  type NormalizedCustomerImportRow,
} from "./customer-import-validator.js";

export interface CustomerRecord {
  id: string; businessId: string; name: string; phone: string | null; email: string | null;
  externalReference: string | null; aliases?: string[]; archivedAt: Date | null; createdAt: Date; updatedAt: Date;
}
export interface CustomerAliasRecord {
  id: string; businessId: string; customerId: string; alias: string; normalizedAlias: string;
  createdBy: string | null; createdAt: Date;
}
export interface AddCustomerAliasInput { businessId: string; customerId: string; userId: string; alias: string; }
export interface RemoveCustomerAliasInput { businessId: string; customerId: string; aliasId: string; userId: string; }
export interface CreateCustomerInput {
  businessId: string; userId: string; name: string; phone?: string | null;
  email?: string | null; externalReference?: string | null;
}
export interface UpdateCustomerInput {
  businessId: string; customerId: string; userId: string;
  changes: { name?: string; phone?: string | null; email?: string | null; externalReference?: string | null };
}
export interface CustomerImportPreviewRow {
  rowNumber: number;
  values: ImportCellValue[];
  status: CustomerImportRowStatus;
  normalized: NormalizedCustomerImportRow | null;
  errors: CustomerImportError[];
}
export interface CustomerImportPreview {
  format: ParsedImportFile["format"];
  headers: string[];
  worksheetName: string | null;
  mapping: CustomerColumnMapping;
  suggestedMapping: CustomerColumnMapping;
  mappingErrors: CustomerImportError[];
  rows: CustomerImportPreviewRow[];
  summary: { totalRows: number; validRows: number; duplicateRows: number; rejectedRows: number };
}
export interface CustomerImportConfirmResult {
  inserted: number;
  duplicateRows: number;
  rejectedRows: number;
  issues: Array<{ rowNumber: number; status: "DUPLICATE" | "REJECTED"; errors: CustomerImportError[] }>;
}
export interface CustomerImportInsertResult {
  inserted: number;
  customers: CustomerRecord[];
  duplicates: Array<{ rowNumber: number; errors: CustomerImportError[] }>;
}
export interface PreviewCustomerImportInput {
  businessId: string; userId: string; filename: string; buffer: Buffer;
  mapping?: CustomerColumnMapping; maxRows: number; maxColumns: number;
}
export interface ConfirmCustomerImportInput {
  businessId: string; userId: string;
  rows: Array<{ rowNumber?: number; name?: unknown; phone?: unknown; email?: unknown; externalReference?: unknown }>;
}
export interface CustomersRepository {
  listForBusiness(businessId: string, userId: string, search?: string, includeArchived?: boolean): Promise<CustomerRecord[] | null>;
  createForBusiness(input: CreateCustomerInput): Promise<CustomerRecord | null>;
  updateForBusiness(input: UpdateCustomerInput): Promise<CustomerRecord | null>;
  archiveForBusiness(input: { businessId: string; customerId: string; userId: string }): Promise<CustomerRecord | null>;
  restoreForBusiness(input: { businessId: string; customerId: string; userId: string }): Promise<CustomerRecord | null>;
  canImportForBusiness(businessId: string, userId: string): Promise<boolean>;
  findCustomerImportConflicts(businessId: string, userId: string, lookup: CustomerContactLookup): Promise<CustomerContactValues[] | null>;
  importCustomersForBusiness(input: { businessId: string; userId: string; rows: NormalizedCustomerImportRow[] }): Promise<CustomerImportInsertResult | null>;
  listAliases(businessId: string, customerId: string, userId: string): Promise<CustomerAliasRecord[] | null>;
  addAlias(input: AddCustomerAliasInput): Promise<CustomerAliasRecord | null>;
  removeAlias(input: RemoveCustomerAliasInput): Promise<boolean | null>;
}
export interface CustomersService extends CustomersRepository {
  previewImport(input: PreviewCustomerImportInput): Promise<CustomerImportPreview>;
  confirmImport(input: ConfirmCustomerImportInput): Promise<CustomerImportConfirmResult>;
}
export function createCustomersService(repository: CustomersRepository): CustomersService {
  return {
    listForBusiness: (businessId, userId, search, includeArchived) => repository.listForBusiness(businessId, userId, search?.trim() || undefined, includeArchived),
    createForBusiness: (input) => repository.createForBusiness({ ...input, name: input.name.trim(), phone: input.phone?.trim() || null, email: input.email?.trim().toLowerCase() || null, externalReference: input.externalReference?.trim() || null }),
    updateForBusiness: (input) => repository.updateForBusiness({ ...input, changes: { ...input.changes, name: input.changes.name?.trim(), phone: input.changes.phone === undefined ? undefined : input.changes.phone?.trim() || null, email: input.changes.email === undefined ? undefined : input.changes.email?.trim().toLowerCase() || null, externalReference: input.changes.externalReference === undefined ? undefined : input.changes.externalReference?.trim() || null } }),
    archiveForBusiness: (input) => repository.archiveForBusiness(input),
    restoreForBusiness: (input) => repository.restoreForBusiness(input),
    canImportForBusiness: (businessId, userId) => repository.canImportForBusiness(businessId, userId),
    findCustomerImportConflicts: (businessId, userId, lookup) => repository.findCustomerImportConflicts(businessId, userId, lookup),
    importCustomersForBusiness: (input) => repository.importCustomersForBusiness(input),
    listAliases: (businessId, customerId, userId) => repository.listAliases(businessId, customerId, userId),
    addAlias: (input) => repository.addAlias({ ...input, alias: input.alias.trim() }),
    removeAlias: (input) => repository.removeAlias(input),
    async previewImport(input) {
      if (!(await repository.canImportForBusiness(input.businessId, input.userId))) {
        throw new NotFoundError("Business not found or you do not have permission to import customers.");
      }
      const parsed = await parseImportFile(input.buffer, input.filename, { maxRows: input.maxRows, maxColumns: input.maxColumns });
      const suggestedMapping = suggestCustomerImportMapping(parsed.headers);
      const mapping = input.mapping ?? suggestedMapping;
      const mappingErrors = validateCustomerImportMapping(mapping, parsed.headers);
      if (input.mapping && mappingErrors.length) {
        throw new ValidationError("The customer column mapping is invalid.", { details: mappingErrors });
      }
      if (mappingErrors.length) {
        const rows = parsed.rows.map((row) => ({
          rowNumber: row.rowNumber,
          values: row.values,
          status: "REJECTED" as const,
          normalized: null,
          errors: mappingErrors,
        }));
        return {
          format: parsed.format,
          headers: parsed.headers,
          worksheetName: parsed.worksheetName,
          mapping,
          suggestedMapping,
          mappingErrors,
          rows,
          summary: { totalRows: rows.length, validRows: 0, duplicateRows: 0, rejectedRows: rows.length },
        };
      }

      const normalizedRows: NormalizedCustomerImportRow[] = [];
      const outcomes = new Map<number, CustomerImportPreviewRow>();
      const rowValues = new Map(parsed.rows.map((row) => [row.rowNumber, row.values]));
      for (const row of parsed.rows) {
        const result = normalizeCustomerImportRow(row.values, mapping, row.rowNumber);
        if (result.ok) normalizedRows.push(result.data);
        else outcomes.set(row.rowNumber, { rowNumber: row.rowNumber, values: row.values, status: "REJECTED", normalized: null, errors: result.errors });
      }
      const conflicts = await repository.findCustomerImportConflicts(input.businessId, input.userId, buildCustomerImportLookup(normalizedRows));
      if (!conflicts) throw new NotFoundError("Business not found or you do not have permission to import customers.");
      const classification = classifyCustomerImportRows(normalizedRows, customerContactKeySet(conflicts));
      for (const row of classification.accepted) {
        outcomes.set(row.rowNumber, { rowNumber: row.rowNumber, values: rowValues.get(row.rowNumber)!, status: "VALID", normalized: row, errors: [] });
      }
      for (const row of classification.duplicates) {
        outcomes.set(row.rowNumber, { rowNumber: row.rowNumber, values: rowValues.get(row.rowNumber)!, status: "DUPLICATE", normalized: null, errors: row.errors });
      }
      const rows = parsed.rows.map((row) => outcomes.get(row.rowNumber)!);
      return {
        format: parsed.format,
        headers: parsed.headers,
        worksheetName: parsed.worksheetName,
        mapping,
        suggestedMapping,
        mappingErrors: [],
        rows,
        summary: {
          totalRows: rows.length,
          validRows: rows.filter((row) => row.status === "VALID").length,
          duplicateRows: rows.filter((row) => row.status === "DUPLICATE").length,
          rejectedRows: rows.filter((row) => row.status === "REJECTED").length,
        },
      };
    },
    async confirmImport(input) {
      if (!input.rows.length) throw new ValidationError("Select at least one valid customer row to import.");
      const accepted: NormalizedCustomerImportRow[] = [];
      const issues: CustomerImportConfirmResult["issues"] = [];
      input.rows.forEach((row, index) => {
        const rowNumber = row.rowNumber ?? index + 1;
        const result = normalizeCustomerImportRow([row.name, row.phone, row.email, row.externalReference], { name: 0, phone: 1, email: 2, externalReference: 3 }, rowNumber);
        if (result.ok) accepted.push(result.data);
        else issues.push({ rowNumber, status: "REJECTED", errors: result.errors });
      });
      const result = await repository.importCustomersForBusiness({ businessId: input.businessId, userId: input.userId, rows: accepted });
      if (!result) throw new NotFoundError("Business not found or you do not have permission to import customers.");
      for (const duplicate of result.duplicates) issues.push({ ...duplicate, status: "DUPLICATE" });
      const rejectedRows = issues.filter((issue) => issue.status === "REJECTED").length;
      const duplicateRows = issues.filter((issue) => issue.status === "DUPLICATE").length;
      issues.sort((left, right) => left.rowNumber - right.rowNumber);
      return { inserted: result.inserted, duplicateRows, rejectedRows, issues };
    },
  };
}
