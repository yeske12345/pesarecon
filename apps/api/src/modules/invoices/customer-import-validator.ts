export const CUSTOMER_IMPORT_MAX_ROWS = 10_000;
export const CUSTOMER_IMPORT_MAX_COLUMNS = 50;

export interface CustomerColumnMapping {
  name?: number | null;
  phone?: number | null;
  email?: number | null;
  externalReference?: number | null;
}
export interface CustomerImportError { code: string; message: string; }
export interface NormalizedCustomerImportRow {
  rowNumber: number;
  name: string;
  phone: string | null;
  email: string | null;
  externalReference: string | null;
}
export interface CustomerContactValues {
  externalReference: string | null;
  email: string | null;
  phone: string | null;
}
export interface CustomerContactLookup {
  externalReferences: string[];
  emails: string[];
  phoneSuffixes: string[];
  phoneFull: string[];
}
export type CustomerImportRowStatus = "VALID" | "DUPLICATE" | "REJECTED";

const MAX_NAME_LENGTH = 255;
const MAX_PHONE_LENGTH = 50;
const MAX_EMAIL_LENGTH = 255;
const MAX_REFERENCE_LENGTH = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const HEADER_ALIASES: Record<keyof CustomerColumnMapping, string[]> = {
  name: ["name", "customer name", "full name", "client name", "customer", "client"],
  phone: ["phone", "phone number", "mobile", "mobile number", "msisdn", "telephone", "tel"],
  email: ["email", "email address", "e mail"],
  externalReference: ["external reference", "reference", "customer reference", "customer code", "external id", "ref", "code"],
};

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function readText(value: unknown): string | null {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof value === "boolean") return String(value);
  return null;
}

function cellValue(values: readonly unknown[], index: number | null | undefined): unknown {
  return index == null ? null : values[index] ?? null;
}

export function validateCustomerImportFields(input: { name?: unknown; phone?: unknown; email?: unknown; externalReference?: unknown; }): { ok: true; data: Omit<NormalizedCustomerImportRow, "rowNumber"> } | { ok: false; errors: CustomerImportError[] } {
  const errors: CustomerImportError[] = [];
  const name = readText(input.name);
  const phoneText = readText(input.phone);
  const emailText = readText(input.email);
  const referenceText = readText(input.externalReference);

  if (name === null) errors.push({ code: "NAME_INVALID", message: "Customer name must be text." });
  else if (!name) errors.push({ code: "NAME_REQUIRED", message: "Customer name is required." });
  else if (name.length > MAX_NAME_LENGTH) errors.push({ code: "NAME_TOO_LONG", message: `Customer name must be ${MAX_NAME_LENGTH} characters or fewer.` });

  if (phoneText === null) errors.push({ code: "PHONE_INVALID", message: "Phone number must be text." });
  else if (phoneText.length > MAX_PHONE_LENGTH) errors.push({ code: "PHONE_TOO_LONG", message: `Phone number must be ${MAX_PHONE_LENGTH} characters or fewer.` });

  const email = emailText?.toLowerCase() || null;
  if (emailText === null) errors.push({ code: "EMAIL_INVALID", message: "Email address must be text." });
  else if (email && (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email))) errors.push({ code: "EMAIL_INVALID", message: "Email address is not valid." });

  const externalReference = referenceText || null;
  if (referenceText === null) errors.push({ code: "EXTERNAL_REFERENCE_INVALID", message: "External reference must be text." });
  else if (externalReference && externalReference.length > MAX_REFERENCE_LENGTH) errors.push({ code: "EXTERNAL_REFERENCE_TOO_LONG", message: `External reference must be ${MAX_REFERENCE_LENGTH} characters or fewer.` });

  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { name: name!, phone: phoneText || null, email, externalReference } };
}

export function normalizeCustomerImportRow(values: readonly unknown[], mapping: CustomerColumnMapping, rowNumber: number): { ok: true; data: NormalizedCustomerImportRow } | { ok: false; errors: CustomerImportError[] } {
  const result = validateCustomerImportFields({
    name: cellValue(values, mapping.name),
    phone: cellValue(values, mapping.phone),
    email: cellValue(values, mapping.email),
    externalReference: cellValue(values, mapping.externalReference),
  });
  return result.ok ? { ok: true, data: { rowNumber, ...result.data } } : result;
}

export function suggestCustomerImportMapping(headers: readonly string[]): CustomerColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const find = (field: keyof CustomerColumnMapping): number | null => {
    for (const alias of HEADER_ALIASES[field]) {
      const exact = normalized.findIndex((header, index) => !used.has(index) && header === alias);
      if (exact >= 0) { used.add(exact); return exact; }
    }
    for (const alias of HEADER_ALIASES[field]) {
      const partial = normalized.findIndex((header, index) => !used.has(index) && (header.includes(alias) || alias.includes(header)));
      if (partial >= 0) { used.add(partial); return partial; }
    }
    return null;
  };
  return {
    name: find("name"),
    phone: find("phone"),
    email: find("email"),
    externalReference: find("externalReference"),
  };
}

export function validateCustomerImportMapping(mapping: CustomerColumnMapping, headers: readonly string[]): CustomerImportError[] {
  const errors: CustomerImportError[] = [];
  const seen = new Map<number, keyof CustomerColumnMapping>();
  const fields: Array<[keyof CustomerColumnMapping, number | null | undefined, boolean]> = [
    ["name", mapping.name, true],
    ["phone", mapping.phone, false],
    ["email", mapping.email, false],
    ["externalReference", mapping.externalReference, false],
  ];
  for (const [field, index, required] of fields) {
    if (index == null) {
      if (required) errors.push({ code: "MAPPING_REQUIRED", message: "Map the column that contains the customer name." });
      continue;
    }
    if (!Number.isInteger(index) || index < 0 || index >= headers.length) {
      errors.push({ code: "MAPPING_INVALID", message: `The ${field} column mapping is outside the uploaded header row.` });
      continue;
    }
    const previous = seen.get(index);
    if (previous) errors.push({ code: "MAPPING_DUPLICATE", message: `The ${field} column is already mapped to ${previous}.` });
    else seen.set(index, field);
  }
  return errors;
}

export function normalizePhoneDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function phoneKey(digits: string): string | null {
  if (digits.length >= 9) return digits.slice(-9);
  return digits || null;
}

function contactKeys(row: CustomerContactValues): string[] {
  const keys: string[] = [];
  const reference = row.externalReference?.trim().toLowerCase();
  const email = row.email?.trim().toLowerCase();
  const digits = row.phone ? normalizePhoneDigits(row.phone) : "";
  if (reference) keys.push(`externalReference:${reference}`);
  if (email) keys.push(`email:${email}`);
  if (digits) {
    const key = phoneKey(digits);
    if (key) keys.push(`phone:${key}`);
  }
  return keys;
}

/**
 * Duplicate checks use every supplied identifier. A row is treated as a
 * duplicate when its normalised external reference, email or phone already
 * belongs to the business or appeared earlier in the file. Names are never
 * used on their own, so two unrelated customers with the same name are allowed.
 */
export function buildCustomerImportLookup(rows: readonly CustomerContactValues[]): CustomerContactLookup {
  const externalReferences = new Set<string>();
  const emails = new Set<string>();
  const phoneSuffixes = new Set<string>();
  const phoneFull = new Set<string>();
  for (const row of rows) {
    const reference = row.externalReference?.trim().toLowerCase();
    const email = row.email?.trim().toLowerCase();
    if (reference) externalReferences.add(reference);
    if (email) emails.add(email);
    const digits = row.phone ? normalizePhoneDigits(row.phone) : "";
    if (!digits) continue;
    if (digits.length >= 9) phoneSuffixes.add(digits.slice(-9));
    else phoneFull.add(digits);
  }
  return {
    externalReferences: [...externalReferences],
    emails: [...emails],
    phoneSuffixes: [...phoneSuffixes],
    phoneFull: [...phoneFull],
  };
}

export function customerContactKeySet(rows: readonly CustomerContactValues[]): Set<string> {
  const keys = new Set<string>();
  for (const row of rows) for (const key of contactKeys(row)) keys.add(key);
  return keys;
}

function duplicateErrors(keys: readonly string[]): CustomerImportError[] {
  const errors: CustomerImportError[] = [];
  for (const key of keys) {
    const type = key.slice(0, key.indexOf(":"));
    if (type === "externalReference") errors.push({ code: "DUPLICATE_EXTERNAL_REFERENCE", message: "This external reference already belongs to a customer in this business or appears earlier in the file." });
    else if (type === "email") errors.push({ code: "DUPLICATE_EMAIL", message: "This email address already belongs to a customer in this business or appears earlier in the file." });
    else if (type === "phone") errors.push({ code: "DUPLICATE_PHONE", message: "This phone number already belongs to a customer in this business or appears earlier in the file." });
  }
  return errors.filter((error, index, all) => all.findIndex((candidate) => candidate.code === error.code) === index);
}

export function classifyCustomerImportRows(rows: readonly NormalizedCustomerImportRow[], existingKeys: ReadonlySet<string>): { accepted: NormalizedCustomerImportRow[]; duplicates: Array<{ rowNumber: number; errors: CustomerImportError[] }> } {
  const seen = new Set(existingKeys);
  const accepted: NormalizedCustomerImportRow[] = [];
  const duplicates: Array<{ rowNumber: number; errors: CustomerImportError[] }> = [];
  for (const row of rows) {
    const conflicts = contactKeys(row).filter((key) => seen.has(key));
    if (conflicts.length) {
      duplicates.push({ rowNumber: row.rowNumber, errors: duplicateErrors(conflicts) });
      continue;
    }
    // A valid row contributes every supplied identifier so a later email-only
    // or phone-only row can still be recognised as a duplicate.
    for (const key of contactKeys(row)) seen.add(key);
    accepted.push(row);
  }
  return { accepted, duplicates };
}

// Compatibility helpers used by the customer import service and repository.
export interface CustomerImportIdentity extends CustomerContactValues {}
export interface CustomerImportCandidate { rowNumber: number; data: Omit<NormalizedCustomerImportRow, "rowNumber">; }
export interface CustomerImportDuplicate { rowNumber: number; code: string; message: string; }
export function toCustomerImportIdentity(input: CustomerContactValues): CustomerImportIdentity {
  return { externalReference: input.externalReference, email: input.email, phone: input.phone };
}
export function findCustomerDuplicates(candidates: readonly CustomerImportCandidate[], existing: readonly CustomerImportIdentity[]): CustomerImportDuplicate[] {
  const classified = classifyCustomerImportRows(candidates.map(({ rowNumber, data }) => ({ rowNumber, ...data })), customerContactKeySet(existing));
  return classified.duplicates.map(({ rowNumber, errors }) => ({ rowNumber, code: errors[0]?.code ?? "DUPLICATE_CUSTOMER", message: errors.map((error) => error.message).join(" ") }));
}
export const suggestCustomerColumnMapping = suggestCustomerImportMapping;
export function validateCustomerColumnMapping(mapping: CustomerColumnMapping, headers: readonly string[]): string[] {
  return validateCustomerImportMapping(mapping, headers).map((error) => error.message);
}
