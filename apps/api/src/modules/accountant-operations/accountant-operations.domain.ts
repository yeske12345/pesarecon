import { createHash } from "node:crypto";
import type { ImportCellValue, ImportParserLimits, ParsedImportFile } from "../imports/import-file-parser.js";
import { parseImportFile } from "../imports/import-file-parser.js";

export type AccountantImportSource = "BANK_STATEMENT" | "ETIMS_SALES" | "ETIMS_PURCHASES";
export type BankClassification = "MPESA_SETTLEMENT" | "BANK_FEE" | "SUPPLIER_PAYMENT" | "CUSTOMER_RECEIPT" | "REVIEW_REQUIRED";
export interface DomainIssue { code: string; message: string; }
export interface NormalizedBankEntry {
  transactionDate: string; valueDate: string | null; narration: string; reference: string | null;
  debitMinor: string; creditMinor: string; runningBalanceMinor: string | null;
  classification: BankClassification; fingerprint: string;
}
export interface NormalizedEtimsRecord {
  reportType: "SALES" | "PURCHASES"; transactionType: "SALE" | "PURCHASE" | "CREDIT_NOTE";
  invoiceDate: string; invoiceNumber: string | null; cuInvoiceNumber: string | null;
  counterpartyPin: string | null; counterpartyName: string | null; description: string | null;
  taxableMinor: string; vatMinor: string; totalMinor: string; totalsDifferenceMinor: string; fingerprint: string;
}
export interface ValidatedImportRow {
  rowNumber: number; rawData: Record<string, unknown>;
  normalizedData: NormalizedBankEntry | NormalizedEtimsRecord | null;
  status: "VALID" | "REJECTED"; issues: DomainIssue[];
}
export interface BankBalanceSummary {
  openingBalanceMinor: string | null; closingBalanceMinor: string | null;
  mismatchRows: number[]; warnings: string[];
}
export interface ParsedAccountantImport {
  parsed: ParsedImportFile; metadata: Record<string, string>; sourceType: AccountantImportSource;
  rows: ValidatedImportRow[]; periodStart: string | null; periodEnd: string | null;
  balanceSummary?: BankBalanceSummary;
}

const clean = (value: ImportCellValue | undefined): string => value === null || value === undefined ? "" : String(value).trim();
const key = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const digest = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const aliases = {
  date: ["date", "transactiondate", "postingdate", "invoicedate", "documentdate"],
  valueDate: ["valuedate", "value date"],
  narration: ["narration", "description", "details", "transactiondetails", "particulars", "supplydescription"],
  reference: ["reference", "referenceno", "referencenumber", "transactionreference", "chequeno"],
  debit: ["debit", "withdrawn", "paidout", "moneyout", "withdrawal", "debitamount"],
  credit: ["credit", "paidin", "moneyin", "deposit", "creditamount"],
  balance: ["runningbalance", "balance", "closingbalance"],
  invoice: ["invoicenumber", "invoiceno", "documentnumber", "documentno"],
  cu: ["cuinvoicenumber", "cuinvoiceno", "cuin", "controlunitinvoicenumber", "controlunitinvoiceno"],
  pin: ["buyerpin", "supplierpin", "counterpartypin", "pin", "buyertpin", "suppliertpin"],
  name: ["buyername", "suppliername", "counterpartyname", "buyer", "supplier"],
  description: ["itemdescription", "supplydescription", "description", "item", "details"],
  taxable: ["taxableamount", "taxablevalue", "taxableamountkes"],
  vat: ["vatamount", "vat", "taxamount"],
  total: ["totalamount", "total", "grossamount", "invoiceamount"],
  type: ["transactiontype", "documenttype", "invoicetype", "type"],
};
function fieldIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map(key);
  for (const candidate of candidates) {
    const index = normalized.indexOf(key(candidate));
    if (index >= 0) return index;
  }
  return -1;
}
function field(row: ImportCellValue[], index: number): string {
  return index < 0 ? "" : clean(row[index]);
}
function amountMinor(value: string): string | null {
  if (!value) return null;
  let text = value.replace(/KES/gi, "").replace(/KSh/gi, "").replace(/,/g, "").replace(/\s/g, "").trim();
  let negative = false;
  if (text.startsWith("(") && text.endsWith(")")) { negative = true; text = text.slice(1, -1); }
  if (text.startsWith("-")) { negative = true; text = text.slice(1); }
  if (text.startsWith("+")) text = text.slice(1);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const parts = text.split(".");
  const whole = parts[0] || "0";
  const fraction = (parts[1] || "").padEnd(2, "0").slice(0, 2);
  const valueMinor = BigInt(whole) * 100n + BigInt(fraction || "0");
  return (negative ? -valueMinor : valueMinor).toString();
}
function dateOnly(value: string): string | null {
  if (!value) return null;
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (iso) return iso[1] + "-" + iso[2] + "-" + iso[3];
  const dayFirst = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dayFirst) {
    const day = Number(dayFirst[1]); const month = Number(dayFirst[2]); const year = Number(dayFirst[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
    return String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? null : parsed.toISOString().slice(0, 10);
}
function minMax(values: string[]): { start: string | null; end: string | null } {
  const sorted = values.filter(Boolean).sort();
  return { start: sorted[0] || null, end: sorted[sorted.length - 1] || null };
}
function asRaw(headers: string[], values: ImportCellValue[]): Record<string, unknown> {
  return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? null]));
}
function headerMatchesBank(headers: string[]): boolean {
  const keys = headers.map(key);
  return keys.some((v) => ["date", "transactiondate", "postingdate"].includes(v))
    && keys.some((v) => ["narration", "description", "details", "particulars"].includes(v))
    && keys.some((v) => ["debit", "withdrawn", "paidout", "credit", "paidin"].includes(v));
}
function headerMatchesEtims(headers: string[]): boolean {
  const keys = headers.map(key);
  return keys.some((v) => ["invoicedate", "date"].includes(v))
    && keys.some((v) => ["invoicenumber", "invoiceno", "documentnumber", "documentno"].includes(v))
    && keys.some((v) => ["totalamount", "total", "grossamount", "invoiceamount"].includes(v));
}
function classify(narration: string, debit: string): BankClassification {
  const text = narration.toUpperCase();
  if (/(M[\s-]?PESA|MPESA)/.test(text) && /(SETTLEMENT|SWEEP|PAYBILL|TILL)/.test(text)) return "MPESA_SETTLEMENT";
  if (/(BANK|LEDGER|SERVICE)\s+(FEE|CHARGE)|MONTHLY\s+FEE|CHARGES/.test(text)) return "BANK_FEE";
  if (BigInt(debit) > 0n) return "SUPPLIER_PAYMENT";
  if (/(CUSTOMER|PAYMENT|PAYBILL|DEPOSIT)/.test(text)) return "CUSTOMER_RECEIPT";
  return "REVIEW_REQUIRED";
}
function toTable(parsed: ParsedImportFile, source: AccountantImportSource): {
  headers: string[]; rows: Array<{ rowNumber: number; values: ImportCellValue[] }>; metadata: Record<string, string>;
} {
  const allRows = [{ rowNumber: 1, values: parsed.headers as ImportCellValue[] }, ...parsed.rows];
  const headerIndex = source === "BANK_STATEMENT"
    ? allRows.findIndex((r) => headerMatchesBank(r.values.map(clean)))
    : allRows.findIndex((r) => headerMatchesEtims(r.values.map(clean)));
  if (headerIndex < 0) throw new Error("The file does not contain a recognizable bank or eTIMS header row.");
  const headers = allRows[headerIndex]!.values.map(clean);
  const metadata: Record<string, string> = {};
  for (const row of allRows.slice(0, headerIndex)) {
    const line = row.values.map(clean).filter(Boolean).join(" ").trim();
    const match = line.match(/^([^:]{2,80}):\s*(.{1,255})$/);
    if (match?.[1] && match[2]) metadata[match[1].trim().toLowerCase()] = match[2].trim();
  }
  return { headers, rows: allRows.slice(headerIndex + 1).filter((r) => r.values.some((v) => clean(v) !== "")), metadata };
}

export async function parseAccountantImport(
  buffer: Buffer, filename: string, sourceType: AccountantImportSource,
  limits: ImportParserLimits,
): Promise<ParsedAccountantImport> {
  const parsed = await parseImportFile(buffer, filename, limits);
  const table = toTable(parsed, sourceType);
  const rows: ValidatedImportRow[] = [];
  if (sourceType === "BANK_STATEMENT") {
    const map = {
      date: fieldIndex(table.headers, aliases.date),
      valueDate: fieldIndex(table.headers, aliases.valueDate),
      narration: fieldIndex(table.headers, aliases.narration),
      reference: fieldIndex(table.headers, aliases.reference),
      debit: fieldIndex(table.headers, aliases.debit),
      credit: fieldIndex(table.headers, aliases.credit),
      balance: fieldIndex(table.headers, aliases.balance),
    };
    const seen = new Set<string>();
    for (const row of table.rows) {
      const issues: DomainIssue[] = [];
      const transactionDate = dateOnly(field(row.values, map.date));
      const valueDate = dateOnly(field(row.values, map.valueDate));
      const narration = field(row.values, map.narration);
      const reference = field(row.values, map.reference) || null;
      const debitText = field(row.values, map.debit); const creditText = field(row.values, map.credit);
      const debit = debitText ? amountMinor(debitText) : "0";
      const credit = creditText ? amountMinor(creditText) : "0";
      const balanceText = field(row.values, map.balance);
      const balance = balanceText ? amountMinor(balanceText) : null;
      if (!transactionDate) issues.push({ code: "INVALID_DATE", message: "Transaction date must be valid. DD/MM/YYYY is supported." });
      if (!narration) issues.push({ code: "MISSING_NARRATION", message: "Transaction narration or description is required." });
      if (debit === null || credit === null || (balanceText && balance === null)) issues.push({ code: "INVALID_AMOUNT", message: "Debit, credit and balance must be valid KES amounts with at most two decimal places." });
      if (debit === "0" && credit === "0") issues.push({ code: "MISSING_AMOUNT", message: "A positive debit or credit amount is required." });
      if (debit !== null && credit !== null && BigInt(debit) > 0n && BigInt(credit) > 0n) issues.push({ code: "BOTH_DIRECTIONS", message: "A row cannot contain both a debit and a credit amount." });
      if (debit !== null && credit !== null && (BigInt(debit) < 0n || BigInt(credit) < 0n)) issues.push({ code: "NEGATIVE_AMOUNT", message: "Use the debit or credit column to indicate direction, not a negative amount." });
      if (issues.length === 0 && transactionDate) {
        const classification = classify(narration, debit!);
        const normalized: NormalizedBankEntry = {
          transactionDate, valueDate, narration, reference, debitMinor: debit!, creditMinor: credit!,
          runningBalanceMinor: balance, classification,
          fingerprint: digest({ transactionDate, valueDate, narration: narration.toUpperCase().replace(/\s+/g, " ").trim(), reference: reference?.toUpperCase() || null, debit, credit }),
        };
        if (seen.has(normalized.fingerprint)) issues.push({ code: "DUPLICATE_IN_FILE", message: "This exact bank entry appears more than once in the statement." });
        seen.add(normalized.fingerprint);
        rows.push({ rowNumber: row.rowNumber, rawData: asRaw(table.headers, row.values), normalizedData: normalized, status: issues.length ? "REJECTED" : "VALID", issues });
      } else {
        rows.push({ rowNumber: row.rowNumber, rawData: asRaw(table.headers, row.values), normalizedData: null, status: "REJECTED", issues });
      }
    }
    const valid = rows.filter((r): r is ValidatedImportRow & { normalizedData: NormalizedBankEntry } => r.normalizedData !== null && r.status === "VALID");
    let opening: bigint | null = null; let previous: bigint | null = null;
    const mismatches: number[] = []; const warnings: string[] = [];
    for (const row of valid) {
      const entry = row.normalizedData;
      if (entry.runningBalanceMinor === null) continue;
      const closing = BigInt(entry.runningBalanceMinor);
      const movement = BigInt(entry.creditMinor) - BigInt(entry.debitMinor);
      if (opening === null) opening = closing - movement;
      if (previous !== null && previous + movement !== closing) mismatches.push(row.rowNumber);
      previous = closing;
    }
    if (mismatches.length) warnings.push("Running balance does not agree with the debit/credit movement on the listed rows.");
    const dates = valid.map((r) => r.normalizedData.transactionDate);
    const period = minMax(dates);
    return {
      parsed, metadata: table.metadata, sourceType, rows, periodStart: period.start, periodEnd: period.end,
      balanceSummary: { openingBalanceMinor: opening?.toString() || null, closingBalanceMinor: previous?.toString() || null, mismatchRows: mismatches, warnings },
    };
  }

  const reportType = sourceType === "ETIMS_SALES" ? "SALES" : "PURCHASES";
  const map = {
    date: fieldIndex(table.headers, aliases.date), invoice: fieldIndex(table.headers, aliases.invoice),
    cu: fieldIndex(table.headers, aliases.cu), pin: fieldIndex(table.headers, aliases.pin),
    name: fieldIndex(table.headers, aliases.name), description: fieldIndex(table.headers, aliases.description),
    taxable: fieldIndex(table.headers, aliases.taxable), vat: fieldIndex(table.headers, aliases.vat),
    total: fieldIndex(table.headers, aliases.total), type: fieldIndex(table.headers, aliases.type),
  };
  const seen = new Set<string>();
  for (const row of table.rows) {
    const issues: DomainIssue[] = [];
    const invoiceDate = dateOnly(field(row.values, map.date));
    const invoiceNumber = field(row.values, map.invoice) || null;
    const cuInvoiceNumber = field(row.values, map.cu) || null;
    const counterpartyPin = field(row.values, map.pin).toUpperCase() || null;
    const counterpartyName = field(row.values, map.name) || null;
    const description = field(row.values, map.description) || null;
    const taxable = amountMinor(field(row.values, map.taxable));
    const vat = amountMinor(field(row.values, map.vat));
    const total = amountMinor(field(row.values, map.total));
    const kind = field(row.values, map.type).toUpperCase();
    const transactionType = kind.includes("CREDIT") ? "CREDIT_NOTE" : reportType === "SALES" ? "SALE" : "PURCHASE";
    if (!invoiceDate) issues.push({ code: "INVALID_DATE", message: "Invoice date must be valid. DD/MM/YYYY is supported." });
    if (!invoiceNumber && !cuInvoiceNumber) issues.push({ code: "MISSING_REFERENCE", message: "An invoice number or CU invoice number is required." });
    if (taxable === null || vat === null || total === null) issues.push({ code: "INVALID_AMOUNT", message: "Taxable, VAT and total amounts must be valid KES amounts." });
    if (taxable !== null && vat !== null && total !== null && (BigInt(taxable) < 0n || BigInt(vat) < 0n || BigInt(total) < 0n)) issues.push({ code: "NEGATIVE_AMOUNT", message: "Tax amounts cannot be negative. Credit notes must use a document type." });
    if (issues.length === 0 && invoiceDate) {
      const difference = BigInt(total!) - BigInt(taxable!) - BigInt(vat!);
      const normalized: NormalizedEtimsRecord = {
        reportType, transactionType, invoiceDate, invoiceNumber, cuInvoiceNumber, counterpartyPin, counterpartyName,
        description, taxableMinor: taxable!, vatMinor: vat!, totalMinor: total!, totalsDifferenceMinor: difference.toString(),
        fingerprint: digest({ reportType, invoiceDate, invoiceNumber: invoiceNumber?.toUpperCase() || null, cuInvoiceNumber: cuInvoiceNumber?.toUpperCase() || null, counterpartyPin, transactionType, taxable, vat, total }),
      };
      if (seen.has(normalized.fingerprint)) issues.push({ code: "DUPLICATE_IN_FILE", message: "This eTIMS document appears more than once in the report." });
      seen.add(normalized.fingerprint);
      if (difference !== 0n) issues.push({ code: "TOTAL_MISMATCH", message: "Declared total differs from taxable amount plus VAT. It is retained as evidence and requires review." });
      rows.push({ rowNumber: row.rowNumber, rawData: asRaw(table.headers, row.values), normalizedData: normalized, status: "VALID", issues });
    } else {
      rows.push({ rowNumber: row.rowNumber, rawData: asRaw(table.headers, row.values), normalizedData: null, status: "REJECTED", issues });
    }
  }
  const dates = rows.flatMap((r) => r.normalizedData ? [(r.normalizedData as NormalizedEtimsRecord).invoiceDate] : []);
  const period = minMax(dates);
  return { parsed, metadata: table.metadata, sourceType, rows, periodStart: period.start, periodEnd: period.end };
}

export interface BankEvidenceForMatch {
  id: string; transactionDate: string; narration: string; reference: string | null;
  debitMinor: string; creditMinor: string; classification: BankClassification;
}
export interface MpesaReceiptEvidence {
  id: string;
  transactionDate: string;
  receiptCode: string | null;
  amountMinor: string;
}
export interface MpesaSettlementFinding {
  bankEntryId: string;
  status: "AMOUNT_DATE_CANDIDATE" | "NO_MPESA_ACTIVITY" | "MULTIPLE_CANDIDATES";
  mpesaTransactionIds: string[];
  receiptCodes: string[];
  amountDifferenceMinor: string | null;
  explanation: string;
}
export function reconcileBankSettlementsToMpesa(
  bankEntries: BankEvidenceForMatch[],
  mpesaReceipts: MpesaReceiptEvidence[],
): MpesaSettlementFinding[] {
  const settlements = bankEntries.filter((entry) => entry.classification === "MPESA_SETTLEMENT" && BigInt(entry.creditMinor) > 0n);
  const usedReceiptIds = new Set<string>();
  return settlements.map((settlement) => {
    const exactCandidates = new Map<string, MpesaReceiptEvidence[]>();
    for (const receipt of mpesaReceipts) {
      const days = Math.abs(Date.parse(receipt.transactionDate + "T00:00:00Z") - Date.parse(settlement.transactionDate + "T00:00:00Z")) / 86400000;
      if (days <= 1 && !usedReceiptIds.has(receipt.id)) {
        const group = exactCandidates.get(receipt.transactionDate) ?? [];
        group.push(receipt);
        exactCandidates.set(receipt.transactionDate, group);
      }
    }
    const matchingDays = [...exactCandidates.entries()].filter(([, receipts]) =>
      receipts.reduce((sum, receipt) => sum + BigInt(receipt.amountMinor), 0n) === BigInt(settlement.creditMinor),
    );
    if (matchingDays.length === 1) {
      const receipts = matchingDays[0]![1];
      for (const receipt of receipts) usedReceiptIds.add(receipt.id);
      return {
        bankEntryId: settlement.id, status: "AMOUNT_DATE_CANDIDATE",
        mpesaTransactionIds: receipts.map((receipt) => receipt.id),
        receiptCodes: receipts.flatMap((receipt) => receipt.receiptCode ? [receipt.receiptCode] : []),
        amountDifferenceMinor: "0",
        explanation: "The bank sweep equals the grouped M-Pesa collections for a nearby transaction date. Review the collection list and settlement reference before confirming.",
      };
    }
    if (matchingDays.length > 1) return {
      bankEntryId: settlement.id, status: "MULTIPLE_CANDIDATES", mpesaTransactionIds: [],
      receiptCodes: [], amountDifferenceMinor: "0",
      explanation: "More than one M-Pesa date group has the same amount. The settlement cannot be uniquely linked automatically.",
    };
    const exactSingle = mpesaReceipts.filter((receipt) => {
      const days = Math.abs(Date.parse(receipt.transactionDate + "T00:00:00Z") - Date.parse(settlement.transactionDate + "T00:00:00Z")) / 86400000;
      return days <= 1 && !usedReceiptIds.has(receipt.id) && BigInt(receipt.amountMinor) === BigInt(settlement.creditMinor);
    });
    if (exactSingle.length === 1) {
      usedReceiptIds.add(exactSingle[0]!.id);
      return {
      bankEntryId: settlement.id, status: "AMOUNT_DATE_CANDIDATE", mpesaTransactionIds: [exactSingle[0]!.id],
      receiptCodes: exactSingle[0]!.receiptCode ? [exactSingle[0]!.receiptCode] : [], amountDifferenceMinor: "0",
      explanation: "A same-amount M-Pesa collection exists near the settlement date. This is a candidate only and must be reviewed.",
    };
    }
    return {
      bankEntryId: settlement.id, status: "NO_MPESA_ACTIVITY", mpesaTransactionIds: [], receiptCodes: [],
      amountDifferenceMinor: null,
      explanation: "No exact same-day or adjacent-day M-Pesa collection total was found. Review settlement timing, fees and the statement reference.",
    };
  });
}

export interface EtimsEvidenceForMatch {
  id: string; reportType: "SALES" | "PURCHASES"; transactionType: "SALE" | "PURCHASE" | "CREDIT_NOTE";
  invoiceDate: string; invoiceNumber: string | null; cuInvoiceNumber: string | null; totalMinor: string;
}
export interface EvidenceFinding {
  etimsRecordId: string;
  status: "MATCHED_BY_REFERENCE" | "REFERENCE_AMOUNT_MISMATCH" | "AMOUNT_DATE_CANDIDATE" | "NO_BANK_MATCH" | "CREDIT_NOTE_NO_PAYMENT_EXPECTED";
  bankEntryId: string | null; amountDifferenceMinor: string | null; explanation: string;
}
function hasReference(text: string, reference: string): boolean {
  const compact = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const needle = compact(reference);
  return needle.length >= 4 && compact(text).includes(needle);
}
export function reconcileEtimsToBank(bank: BankEvidenceForMatch[], records: EtimsEvidenceForMatch[]): EvidenceFinding[] {
  const usedBankEntryIds = new Set<string>();
  return records.map((record) => {
    if (record.transactionType === "CREDIT_NOTE") return {
      etimsRecordId: record.id, status: "CREDIT_NOTE_NO_PAYMENT_EXPECTED", bankEntryId: null, amountDifferenceMinor: null,
      explanation: "A credit note adjusts sales or purchase evidence. It is not treated as a new cash payment.",
    };
    const incoming = record.reportType === "SALES";
    const eligible = bank.filter((entry) => !usedBankEntryIds.has(entry.id) && entry.classification !== "MPESA_SETTLEMENT" && entry.classification !== "BANK_FEE" &&
      (incoming ? BigInt(entry.creditMinor) > 0n : BigInt(entry.debitMinor) > 0n));
    const references = [record.invoiceNumber, record.cuInvoiceNumber].filter((v): v is string => Boolean(v));
    const exact = eligible.find((entry) => references.some((ref) => hasReference((entry.reference || "") + " " + entry.narration, ref)));
    if (exact) {
      usedBankEntryIds.add(exact.id);
      const actual = BigInt(incoming ? exact.creditMinor : exact.debitMinor);
      const difference = actual - BigInt(record.totalMinor);
      return difference === 0n
        ? { etimsRecordId: record.id, status: "MATCHED_BY_REFERENCE", bankEntryId: exact.id, amountDifferenceMinor: "0", explanation: "Invoice reference and amount agree. Accountant confirmation is still required." }
        : { etimsRecordId: record.id, status: "REFERENCE_AMOUNT_MISMATCH", bankEntryId: exact.id, amountDifferenceMinor: difference.toString(), explanation: "The reference agrees but the amount differs. Review partial payments, fees or combined movements." };
    }
    const candidate = eligible.find((entry) => {
      const actual = BigInt(incoming ? entry.creditMinor : entry.debitMinor);
      const days = Math.abs(Date.parse(entry.transactionDate + "T00:00:00Z") - Date.parse(record.invoiceDate + "T00:00:00Z")) / 86400000;
      return actual === BigInt(record.totalMinor) && days <= 3;
    });
    if (candidate) {
      usedBankEntryIds.add(candidate.id);
      return {
      etimsRecordId: record.id, status: "AMOUNT_DATE_CANDIDATE", bankEntryId: candidate.id, amountDifferenceMinor: "0",
      explanation: "Amount and date are close, but no reference proves the link. This is only a review suggestion.",
    };
    }
    return {
      etimsRecordId: record.id, status: "NO_BANK_MATCH", bankEntryId: null, amountDifferenceMinor: null,
      explanation: "No eligible bank movement was found. That alone does not mean the tax document is invalid.",
    };
  });
}

export interface CloseReadinessInput {
  hasMpesaActivity: boolean; hasBankStatement: boolean; hasEtimsSales: boolean; hasEtimsPurchases: boolean;
  openExceptions: number; unmatchedBankEntries: number; etimsReviewFindings: number; bankBalanceMismatches: number; rejectedImportRows?: number;
}
export interface CloseReadiness { ready: boolean; blockers: Array<{ code: string; label: string; count?: number }>; }
export function calculateCloseReadiness(input: CloseReadinessInput): CloseReadiness {
  const blockers: CloseReadiness["blockers"] = [];
  if (!input.hasMpesaActivity) blockers.push({ code: "MPESA_NOT_REVIEWED", label: "No M-Pesa activity/import was found for this period." });
  if (!input.hasBankStatement) blockers.push({ code: "BANK_STATEMENT_MISSING", label: "Bank statement has not been imported." });
  if (!input.hasEtimsSales) blockers.push({ code: "ETIMS_SALES_MISSING", label: "eTIMS sales report has not been imported." });
  if (!input.hasEtimsPurchases) blockers.push({ code: "ETIMS_PURCHASES_MISSING", label: "eTIMS purchase report has not been imported." });
  if (input.openExceptions > 0) blockers.push({ code: "OPEN_EXCEPTIONS", label: "Open reconciliation exceptions remain.", count: input.openExceptions });
  if (input.unmatchedBankEntries > 0) blockers.push({ code: "UNMATCHED_BANK_ENTRIES", label: "Bank entries still need review.", count: input.unmatchedBankEntries });
  if (input.etimsReviewFindings > 0) blockers.push({ code: "ETIMS_REVIEW_REQUIRED", label: "eTIMS records need review.", count: input.etimsReviewFindings });
  if (input.bankBalanceMismatches > 0) blockers.push({ code: "BANK_BALANCE_MISMATCH", label: "Bank running-balance checks do not reconcile.", count: input.bankBalanceMismatches });
  if ((input.rejectedImportRows ?? 0) > 0) blockers.push({ code: "REJECTED_IMPORT_ROWS", label: "Some source rows were rejected and must be corrected or re-imported.", count: input.rejectedImportRows });
  return { ready: blockers.length === 0, blockers };
}
