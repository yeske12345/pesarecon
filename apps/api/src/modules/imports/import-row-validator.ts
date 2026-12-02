import type { ImportColumnMapping } from "@ujumu/shared";
import type { ImportCellValue } from "./import-file-parser.js";


export interface NormalizedMpesaTransaction {
  receiptCode: string | null;
  transactionAt: string | null;
  amountMinor: string;
  currency: "KES";
  direction: "CREDIT" | "DEBIT";
  transactionType: "PAYMENT" | "REVERSAL" | "REFUND" | "OTHER";
  payerName: string | null;
  payerPhone: string | null;
  accountReference: string | null;
  details: string | null;
}

export type RowNormalizationResult =
  | { ok: true; data: NormalizedMpesaTransaction }
  | { ok: false; errors: Array<{ code: string; message: string }> };

const HEADER_ALIASES: Record<keyof ImportColumnMapping, string[]> = {
  receiptCode: ["receiptno", "receipt", "mpesaref", "transactionreceipt", "receiptcode", "transactionid"],
  transactionAt: ["completiontime", "transactiondate", "transactiontime", "dateandtime", "datetime"],
  amount: ["amount", "transactionamount", "value"],
  paidIn: ["paidin", "amountpaidin", "credit", "deposit", "moneyin"],
  withdrawn: ["withdrawn", "amountwithdrawn", "paidout", "debit", "withdrawal", "moneyout"],
  direction: ["direction", "creditdebit", "transactiondirection"],
  payerName: ["otherparty", "otherpartyinfo", "payername", "sendername", "customername", "name"],
  payerPhone: ["phonenumber", "mobilenumber", "msisdn", "phone", "otherpartyphone"],
  accountReference: ["account", "accountreference", "billreference", "reference", "accountnumber", "accountno"],
  details: ["details", "description", "transactiondetails", "narration"],
};
const MAPPING_FIELDS = Object.keys(HEADER_ALIASES) as Array<keyof ImportColumnMapping>;

function normalizedHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function suggestColumnMapping(headers: string[]): ImportColumnMapping {
  const normalized = headers.map(normalizedHeader);
  const mapping: ImportColumnMapping = {};
  for (const field of MAPPING_FIELDS) {
    const aliases = HEADER_ALIASES[field];
    const index = normalized.findIndex((header) => aliases.includes(header));
    if (index >= 0) mapping[field] = index;
  }
  return mapping;
}

export function validateColumnMapping(mapping: ImportColumnMapping, headers: string[]): string[] {
  const errors: string[] = [];
  const selected = MAPPING_FIELDS.flatMap((field) => {
    const index = mapping[field];
    if (index === undefined || index === null) return [];
    if (!Number.isInteger(index) || index < 0 || index >= headers.length) {
      errors.push("A mapped column no longer exists in the source file.");
      return [];
    }
    return [{ field, index }];
  });
  const indexes = selected.map((item) => item.index);
  if (new Set(indexes).size !== indexes.length) errors.push("Each source column can be mapped to only one field.");
  const hasAmount = mapping.amount !== undefined && mapping.amount !== null;
  const hasPaidIn = mapping.paidIn !== undefined && mapping.paidIn !== null;
  const hasWithdrawn = mapping.withdrawn !== undefined && mapping.withdrawn !== null;
  if (hasAmount && (hasPaidIn || hasWithdrawn)) errors.push("Use either one Amount column or Paid In / Withdrawn columns, not both.");
  if (!hasAmount && !hasPaidIn && !hasWithdrawn) errors.push("Map an amount column or at least one Paid In / Withdrawn column.");
  if (hasAmount && (mapping.direction === undefined || mapping.direction === null)) errors.push("Map a Direction column when using a single Amount column.");
  return [...new Set(errors)];
}

function textValue(values: ImportCellValue[], index: number | null | undefined): string | null {
  if (index === undefined || index === null) return null;
  const value = values[index];
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  return normalized.length > 0 ? normalized : null;
}

function parseMoneyMinor(value: string | null, allowZero = false): bigint | null {
  if (value === null) return null;
  const normalized = value.trim().replace(/^(KES|KSHS?|KSH)\s*/i, "");
  if (normalized.startsWith("(") && normalized.endsWith(")")) throw new Error("Negative or bracketed amounts are not supported.");
  const validAmount = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:[ \u00a0]\d{3})+)(?:\.\d{1,2})?$/;
  if (!validAmount.test(normalized)) throw new Error("Amount must use valid thousands grouping and at most two decimal places.");
  const [whole, fraction = ""] = normalized.replace(/[ ,\u00a0]/g, "").split(".");
  const minor = BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (minor === 0n && allowZero) return 0n;
  if (minor <= 0n) throw new Error("Amount must be greater than zero.");
  if (minor > 9_223_372_036_854_775_807n) throw new Error("Amount exceeds the supported transaction limit.");
  return minor;
}

function normalizePhone(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length > 15) throw new Error("Phone number exceeds the international 15-digit limit.");
  if (digits.length === 10 && digits.startsWith("0")) return `254${digits.slice(1)}`;
  if (digits.length === 9 && /^[17]/.test(digits)) return `254${digits}`;
  return digits;
}

function parseDirection(value: string | null): "CREDIT" | "DEBIT" | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (["CREDIT", "IN", "PAIDIN", "DEPOSIT", "RECEIVED", "C"].includes(normalized)) return "CREDIT";
  if (["DEBIT", "OUT", "PAIDOUT", "WITHDRAWN", "WITHDRAWAL", "D"].includes(normalized)) return "DEBIT";
  return null;
}

function assertValidCalendarDate(year: number, month: number, day: number): void {
  if (!Number.isInteger(year) || year < 1 || year > 9999 || month < 1 || month > 12) {
    throw new Error("Transaction date is invalid or uses an unsupported format.");
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth) {
    throw new Error("Transaction date is invalid or uses an unsupported format.");
  }
}

function parseTransactionDate(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.trim();
  const dayFirst = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(normalized);
  let timestamp: number;
  if (dayFirst) {
    const [, dayText, monthText, yearText, hourText = "00", minuteText = "00", secondText = "00"] = dayFirst;
    const day = Number(dayText), month = Number(monthText), year = Number(yearText);
    const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
    assertValidCalendarDate(year, month, day);
    if (hour > 23 || minute > 59 || second > 59) {
      throw new Error("Transaction time is invalid.");
    }
    timestamp = Date.parse(`${yearText}-${monthText!.padStart(2, "0")}-${dayText!.padStart(2, "0")}T${hourText!.padStart(2, "0")}:${minuteText}:${secondText}+03:00`);
  } else {
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(normalized);
    if (!iso) throw new Error("Transaction date is invalid or uses an unsupported format.");
    const [, yearText, monthText, dayText, hourText, minuteText, secondText] = iso;
    assertValidCalendarDate(Number(yearText), Number(monthText), Number(dayText));
    if (hourText !== undefined && (Number(hourText) > 23 || Number(minuteText) > 59 || Number(secondText ?? "0") > 59)) {
      throw new Error("Transaction time is invalid.");
    }
    timestamp = Date.parse(normalized);
  }
  if (!Number.isFinite(timestamp)) throw new Error("Transaction date is invalid or uses an unsupported format.");
  return new Date(timestamp).toISOString();
}

export function normalizeImportRow(values: ImportCellValue[], mapping: ImportColumnMapping): RowNormalizationResult {
  const errors: Array<{ code: string; message: string }> = [];
  let amountMinor: bigint | null = null;
  let direction: "CREDIT" | "DEBIT" | null = null;
  try {
    if (mapping.amount !== undefined && mapping.amount !== null) {
      amountMinor = parseMoneyMinor(textValue(values, mapping.amount));
      if (amountMinor === null) throw new Error("Amount is required.");
      direction = parseDirection(textValue(values, mapping.direction));
      if (!direction) throw new Error("Direction must identify the row as credit/incoming or debit/outgoing.");
    } else {
      const paidIn = parseMoneyMinor(textValue(values, mapping.paidIn), true) ?? 0n;
      const withdrawn = parseMoneyMinor(textValue(values, mapping.withdrawn), true) ?? 0n;
      if (paidIn > 0n && withdrawn > 0n) throw new Error("A row cannot have both Paid In and Withdrawn amounts.");
      if (paidIn === 0n && withdrawn === 0n) throw new Error("A positive Paid In or Withdrawn amount is required.");
      amountMinor = paidIn > 0n ? paidIn : withdrawn;
      direction = paidIn > 0n ? "CREDIT" : "DEBIT";
    }
  } catch (error) {
    errors.push({ code: "INVALID_AMOUNT_OR_DIRECTION", message: error instanceof Error ? error.message : "Amount or direction is invalid." });
  }

  let transactionAt: string | null = null;
  try { transactionAt = parseTransactionDate(textValue(values, mapping.transactionAt)); }
  catch (error) { errors.push({ code: "INVALID_TRANSACTION_DATE", message: error instanceof Error ? error.message : "Transaction date is invalid." }); }

  const receiptCode = textValue(values, mapping.receiptCode);
  const payerName = textValue(values, mapping.payerName);
  let payerPhone: string | null = null;
  try { payerPhone = normalizePhone(textValue(values, mapping.payerPhone)); }
  catch (error) { errors.push({ code: "INVALID_PAYER_PHONE", message: error instanceof Error ? error.message : "Phone number is invalid." }); }
  const accountReference = textValue(values, mapping.accountReference);
  for (const [field, value, maxLength] of [["Receipt code", receiptCode, 100], ["Payer name", payerName, 255], ["Payer phone", payerPhone, 50], ["Account reference", accountReference, 255]] as const) {
    if (value && value.length > maxLength) errors.push({ code: "FIELD_TOO_LONG", message: `${field} exceeds the ${maxLength}-character limit.` });
  }
  if (errors.length > 0 || amountMinor === null || direction === null) return { ok: false, errors };
  const details = textValue(values, mapping.details);
  const normalizedDetails = details?.toLowerCase() ?? "";
  const transactionType = normalizedDetails.includes("reversal") ? "REVERSAL"
    : normalizedDetails.includes("refund") ? "REFUND"
    : direction === "CREDIT" ? "PAYMENT" : "OTHER";
  return {
    ok: true,
    data: {
      receiptCode,
      transactionAt,
      amountMinor: amountMinor.toString(),
      currency: "KES",
      direction,
      transactionType,
      payerName,
      payerPhone,
      accountReference,
      details,
    },
  };
}
