import type { InvoiceColumnMapping } from "@ujumu/shared";
import type { ImportCellValue } from "../imports/import-file-parser.js";

export interface NormalizedInvoiceImportRow {
  invoiceNumber: string; customerName: string | null; customerPhone: string | null; customerEmail: string | null;
  amountDueMinor: string; currency: "KES"; issueDate: string; dueDate: string | null;
  paymentReference: string | null; description: string | null;
}
export type InvoiceRowNormalizationResult =
  | { ok: true; data: NormalizedInvoiceImportRow }
  | { ok: false; errors: Array<{ code: string; message: string }> };

const ALIASES: Record<keyof InvoiceColumnMapping, string[]> = {
  invoiceNumber: ["invoiceno", "invoicenumber", "invoice", "billnumber", "documentnumber"],
  customerName: ["customername", "customer", "clientname", "client", "name"],
  customerPhone: ["customerphone", "phonenumber", "mobile", "telephone", "phone"],
  customerEmail: ["customeremail", "emailaddress", "email"],
  amountDue: ["amountdue", "invoicetotal", "totalamount", "invoiceamount", "amount", "total"],
  issueDate: ["issuedate", "invoicedate", "dateissued", "date"],
  dueDate: ["duedate", "paymentduedate", "datedue"],
  paymentReference: ["paymentreference", "mpesareference", "accountreference", "reference", "accountnumber"],
  description: ["description", "details", "itemdescription", "narration"],
};
const FIELDS = Object.keys(ALIASES) as Array<keyof InvoiceColumnMapping>;
function normalizeHeader(value: string): string { return value.toLowerCase().replace(/[^a-z0-9]/g, ""); }
function valueAt(values: ImportCellValue[], index: number | null | undefined): string | null {
  if (index === null || index === undefined || values[index] === null || values[index] === undefined) return null;
  const value = String(values[index]).trim();
  return value || null;
}
function parseAmountMinor(value: string | null): string | null {
  if (!value) throw new Error("Invoice amount is required.");
  const normalized = value.trim().replace(/^(KES|KSHS?|KSH)\s*/i, "");
  const validAmount = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:[ \u00a0]\d{3})+)(?:\.\d{1,2})?$/;
  if (!validAmount.test(normalized)) throw new Error("Amount must use valid thousands grouping and at most two decimal places.");
  const [whole, fraction = ""] = normalized.replace(/[ ,\u00a0]/g, "").split(".");
  const amount = BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (amount <= 0n) throw new Error("Amount must be greater than zero.");
  if (amount > 9_223_372_036_854_775_807n) throw new Error("Amount exceeds the supported invoice limit.");
  return amount.toString();
}
function parseDate(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : match ? `${match[3]}-${match[2]!.padStart(2, "0")}-${match[1]!.padStart(2, "0")}` : null;
  if (!iso) throw new Error("Date must use YYYY-MM-DD or DD/MM/YYYY format.");
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) throw new Error("Date is not a valid calendar date.");
  return iso;
}
function normalizePhone(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length > 15) throw new Error("Phone number exceeds the international 15-digit limit.");
  if (digits.length === 10 && digits.startsWith("0")) return `254${digits.slice(1)}`;
  if (digits.length === 9 && /^[17]/.test(digits)) return `254${digits}`;
  if (!digits) return null;
  return digits;
}

export function suggestInvoiceColumnMapping(headers: string[]): InvoiceColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: InvoiceColumnMapping = {};
  for (const field of FIELDS) {
    const index = normalized.findIndex((header) => ALIASES[field].includes(header));
    if (index >= 0) mapping[field] = index;
  }
  return mapping;
}

export function validateInvoiceColumnMapping(mapping: InvoiceColumnMapping, headers: string[]): string[] {
  const errors: string[] = [];
  const indexes: number[] = [];
  for (const field of FIELDS) {
    const index = mapping[field];
    if (index === undefined || index === null) continue;
    if (!Number.isInteger(index) || index < 0 || index >= headers.length) errors.push("A mapped column no longer exists in the source file.");
    else indexes.push(index);
  }
  if (new Set(indexes).size !== indexes.length) errors.push("Each source column can be mapped to only one field.");
  if (mapping.invoiceNumber === undefined || mapping.invoiceNumber === null) errors.push("Map an invoice number column.");
  if (mapping.amountDue === undefined || mapping.amountDue === null) errors.push("Map an amount due column.");
  if (mapping.issueDate === undefined || mapping.issueDate === null) errors.push("Map an issue date column.");
  return [...new Set(errors)];
}

export function normalizeInvoiceImportRow(values: ImportCellValue[], mapping: InvoiceColumnMapping): InvoiceRowNormalizationResult {
  const errors: Array<{ code: string; message: string }> = [];
  const invoiceNumber = valueAt(values, mapping.invoiceNumber);
  if (!invoiceNumber) errors.push({ code: "MISSING_INVOICE_NUMBER", message: "Invoice number is required." });
  else if (invoiceNumber.length > 100) errors.push({ code: "FIELD_TOO_LONG", message: "Invoice number exceeds 100 characters." });

  let amountDueMinor: string | null = null;
  try { amountDueMinor = parseAmountMinor(valueAt(values, mapping.amountDue)); }
  catch (error) { errors.push({ code: "INVALID_INVOICE_AMOUNT", message: error instanceof Error ? error.message : "Invoice amount is invalid." }); }

  let issueDate: string | null = null;
  try { issueDate = parseDate(valueAt(values, mapping.issueDate)); if (!issueDate) throw new Error("Issue date is required."); }
  catch (error) { errors.push({ code: "INVALID_ISSUE_DATE", message: error instanceof Error ? error.message : "Issue date is invalid." }); }

  let dueDate: string | null = null;
  try { dueDate = parseDate(valueAt(values, mapping.dueDate)); }
  catch (error) { errors.push({ code: "INVALID_DUE_DATE", message: error instanceof Error ? error.message : "Due date is invalid." }); }
  if (issueDate && dueDate && dueDate < issueDate) errors.push({ code: "INVALID_DUE_DATE", message: "Due date cannot be earlier than issue date." });

  const customerName = valueAt(values, mapping.customerName);
  const rawEmail = valueAt(values, mapping.customerEmail);
  const customerEmail = rawEmail?.toLowerCase() ?? null;
  if (customerEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerEmail.length > 255)) errors.push({ code: "INVALID_CUSTOMER_EMAIL", message: "Customer email address is invalid." });
  let customerPhone: string | null = null;
  try { customerPhone = normalizePhone(valueAt(values, mapping.customerPhone)); }
  catch (error) { errors.push({ code: "INVALID_CUSTOMER_PHONE", message: error instanceof Error ? error.message : "Customer phone is invalid." }); }
  const paymentReference = valueAt(values, mapping.paymentReference);
  const description = valueAt(values, mapping.description);
  if (customerName && customerName.length > 255) errors.push({ code: "FIELD_TOO_LONG", message: "Customer name exceeds 255 characters." });
  if (paymentReference && paymentReference.length > 255) errors.push({ code: "FIELD_TOO_LONG", message: "Payment reference exceeds 255 characters." });
  if (description && description.length > 10_000) errors.push({ code: "FIELD_TOO_LONG", message: "Description exceeds 10,000 characters." });
  if (errors.length || !invoiceNumber || !amountDueMinor || !issueDate) return { ok: false, errors };
  return { ok: true, data: { invoiceNumber, customerName, customerPhone, customerEmail, amountDueMinor, currency: "KES", issueDate, dueDate, paymentReference, description } };
}
