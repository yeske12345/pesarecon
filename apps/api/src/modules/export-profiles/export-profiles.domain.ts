export const EXPORT_PROFILE_IDS = [
  "QUICKBOOKS_ONLINE",
  "XERO",
  "SAGE",
  "ZOHO_BOOKS",
] as const;
export type ExportProfileId = (typeof EXPORT_PROFILE_IDS)[number];

export const EXPORT_ENTITIES = ["EXPENSES", "INVOICES", "PAYMENTS"] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];

export interface ExportColumnDoc {
  key: string;
  header: string;
  description: string;
}

export interface ExportProfileDefinition {
  id: ExportProfileId;
  label: string;
  description: string;
  limitations: string[];
  columns: Record<ExportEntity, ExportColumnDoc[]>;
}

function columns(entries: Array<[string, string, string]>): ExportColumnDoc[] {
  return entries.map(([key, header, description]) => ({ key, header, description }));
}

export const EXPORT_PROFILES: Record<ExportProfileId, ExportProfileDefinition> = {
  QUICKBOOKS_ONLINE: {
    id: "QUICKBOOKS_ONLINE",
    label: "QuickBooks Online",
    description:
      "Reference CSV shaped for QuickBooks Online review/import preparation. It is not a certified QuickBooks import template.",
    limitations: [
      "No tax codes, line items, classes, locations or account mapping are invented.",
      "Expense rows use Ujumu's recorded description and total only.",
      "Exports are evidence only and never mark anything as synced.",
    ],
    columns: {
      EXPENSES: columns([
        ["sourceId", "Source ID", "Ujumu expense identifier."],
        ["status", "Status", "RECORDED or PAID. PLANNED and VOID are excluded."],
        ["expenseDate", "Expense Date", "ISO date (YYYY-MM-DD)."],
        ["dueDate", "Due Date", "ISO date or blank."],
        ["supplier", "Vendor", "Recorded supplier, if any."],
        ["description", "Description", "Recorded expense description."],
        ["category", "Category", "Ujumu expense category."],
        ["amount", "Amount", "Decimal KES amount derived from integer minor units."],
        ["currency", "Currency", "KES."],
      ]),
      INVOICES: columns([
        ["sourceId", "Source ID", "Ujumu invoice identifier."],
        ["invoiceNumber", "Invoice No", "Recorded invoice number."],
        ["customerName", "Customer", "Recorded customer name."],
        ["issueDate", "Invoice Date", "ISO date."],
        ["dueDate", "Due Date", "ISO date or blank."],
        ["description", "Memo", "Recorded invoice description."],
        ["amount", "Amount", "Invoice total in decimal KES."],
        ["currency", "Currency", "KES."],
        ["status", "Status", "OPEN, PARTIALLY_PAID, PAID or VOID."],
        ["paymentReference", "Payment Reference", "Recorded payment reference."],
      ]),
      PAYMENTS: columns([
        ["sourceId", "Source ID", "Ujumu allocation identifier."],
        ["receiptCode", "Receipt No", "M-Pesa receipt code."],
        ["paymentDate", "Payment Date", "ISO date of the payment."],
        ["customerName", "Customer", "Invoice customer name."],
        ["invoiceNumber", "Invoice No", "Allocated invoice."],
        ["paymentAmount", "Payment Amount", "Original payment amount in decimal KES."],
        ["allocatedAmount", "Allocated Amount", "Allocated amount in decimal KES."],
        ["reversedAmount", "Reversed Amount", "Cumulative reversal in decimal KES."],
        ["netAllocatedAmount", "Net Allocated", "Allocated minus reversed."],
        ["currency", "Currency", "KES."],
        ["accountReference", "Account Reference", "Source account reference."],
        ["allocationType", "Allocation Type", "AUTOMATIC or MANUAL."],
        ["source", "Source", "RECONCILIATION or MANUAL_REVIEW."],
        ["reversalStatus", "Reversal Status", "NONE, PARTIALLY_REVERSED or REVERSED."],
      ]),
    },
  },
  XERO: {
    id: "XERO",
    label: "Xero",
    description:
      "Reference CSV for Xero review/import preparation. It is not a certified Xero import format.",
    limitations: [
      "No account codes, tax types or tracking categories are invented.",
      "Invoices contain a single recorded total, not line items.",
      "Exports are evidence only and never mark anything as synced.",
    ],
    columns: {
      EXPENSES: columns([
        ["sourceId", "Source ID", "Ujumu expense identifier."],
        ["status", "Status", "RECORDED or PAID."],
        ["expenseDate", "Date", "ISO date."],
        ["dueDate", "Due Date", "ISO date or blank."],
        ["supplier", "ContactName", "Recorded supplier."],
        ["description", "Description", "Recorded description."],
        ["category", "Category", "Ujumu category."],
        ["amount", "Amount", "Decimal KES amount."],
        ["currency", "Currency", "KES."],
      ]),
      INVOICES: columns([
        ["sourceId", "Source ID", "Ujumu invoice identifier."],
        ["invoiceNumber", "InvoiceNumber", "Recorded invoice number."],
        ["customerName", "ContactName", "Recorded customer."],
        ["issueDate", "InvoiceDate", "ISO date."],
        ["dueDate", "DueDate", "ISO date or blank."],
        ["description", "Description", "Recorded description."],
        ["amount", "AmountDue", "Decimal KES total."],
        ["currency", "Currency", "KES."],
        ["status", "Status", "Ujumu invoice status."],
        ["paymentReference", "Reference", "Recorded payment reference."],
      ]),
      PAYMENTS: columns([
        ["sourceId", "Source ID", "Ujumu allocation identifier."],
        ["receiptCode", "Receipt No", "M-Pesa receipt code."],
        ["paymentDate", "Date", "ISO payment date."],
        ["customerName", "ContactName", "Invoice customer."],
        ["invoiceNumber", "InvoiceNumber", "Allocated invoice."],
        ["paymentAmount", "PaymentAmount", "Payment total in decimal KES."],
        ["allocatedAmount", "AllocatedAmount", "Allocated amount."],
        ["reversedAmount", "ReversedAmount", "Reversed amount."],
        ["netAllocatedAmount", "NetAllocated", "Allocated minus reversed."],
        ["currency", "Currency", "KES."],
        ["accountReference", "Reference", "Source account reference."],
        ["allocationType", "AllocationType", "AUTOMATIC or MANUAL."],
        ["source", "Source", "Allocation source."],
        ["reversalStatus", "ReversalStatus", "Reversal state."],
      ]),
    },
  },
  SAGE: {
    id: "SAGE",
    label: "Sage Accounting",
    description:
      "Reference CSV for Sage Accounting review/import preparation. It is not a certified Sage import format.",
    limitations: [
      "No nominal/ledger account codes or tax codes are invented.",
      "Expenses are totals, not itemised bills.",
      "Exports are evidence only and never mark anything as synced.",
    ],
    columns: {
      EXPENSES: columns([
        ["sourceId", "Source ID", "Ujumu expense identifier."],
        ["status", "Status", "RECORDED or PAID."],
        ["expenseDate", "Date", "ISO date."],
        ["dueDate", "Due Date", "ISO date or blank."],
        ["supplier", "Supplier", "Recorded supplier."],
        ["description", "Description", "Recorded description."],
        ["category", "Category", "Ujumu category."],
        ["amount", "Net Amount", "Decimal KES amount."],
        ["currency", "Currency", "KES."],
      ]),
      INVOICES: columns([
        ["sourceId", "Source ID", "Ujumu invoice identifier."],
        ["invoiceNumber", "Reference", "Recorded invoice number."],
        ["customerName", "Customer", "Recorded customer."],
        ["issueDate", "Date", "ISO issue date."],
        ["dueDate", "Due Date", "ISO due date or blank."],
        ["description", "Description", "Recorded description."],
        ["amount", "Total", "Decimal KES total."],
        ["currency", "Currency", "KES."],
        ["status", "Status", "Ujumu invoice status."],
        ["paymentReference", "Payment Reference", "Recorded payment reference."],
      ]),
      PAYMENTS: columns([
        ["sourceId", "Source ID", "Ujumu allocation identifier."],
        ["receiptCode", "Receipt No", "M-Pesa receipt code."],
        ["paymentDate", "Date", "ISO payment date."],
        ["customerName", "Customer", "Invoice customer."],
        ["invoiceNumber", "Reference", "Allocated invoice."],
        ["paymentAmount", "Payment Amount", "Payment total."],
        ["allocatedAmount", "Allocated Amount", "Allocated amount."],
        ["reversedAmount", "Reversed Amount", "Reversed amount."],
        ["netAllocatedAmount", "Net Allocated", "Allocated minus reversed."],
        ["currency", "Currency", "KES."],
        ["accountReference", "Reference", "Source reference."],
        ["allocationType", "Allocation Type", "AUTOMATIC or MANUAL."],
        ["source", "Source", "Allocation source."],
        ["reversalStatus", "Reversal Status", "Reversal state."],
      ]),
    },
  },
  ZOHO_BOOKS: {
    id: "ZOHO_BOOKS",
    label: "Zoho Books",
    description:
      "Reference CSV for Zoho Books review/import preparation. It is not a certified Zoho Books import format.",
    limitations: [
      "No tax names, line items, accounts or reporting tags are invented.",
      "Expense rows carry the recorded total and description only.",
      "Exports are evidence only and never mark anything as synced.",
    ],
    columns: {
      EXPENSES: columns([
        ["sourceId", "Source ID", "Ujumu expense identifier."],
        ["status", "Status", "RECORDED or PAID."],
        ["expenseDate", "Date", "ISO date."],
        ["dueDate", "Due Date", "ISO date or blank."],
        ["supplier", "Vendor", "Recorded supplier."],
        ["description", "Description", "Recorded description."],
        ["category", "Category", "Ujumu category."],
        ["amount", "Amount", "Decimal KES amount."],
        ["currency", "Currency", "KES."],
      ]),
      INVOICES: columns([
        ["sourceId", "Source ID", "Ujumu invoice identifier."],
        ["invoiceNumber", "Invoice Number", "Recorded invoice number."],
        ["customerName", "Customer Name", "Recorded customer."],
        ["issueDate", "Invoice Date", "ISO date."],
        ["dueDate", "Due Date", "ISO date or blank."],
        ["description", "Notes", "Recorded description."],
        ["amount", "Total", "Decimal KES total."],
        ["currency", "Currency", "KES."],
        ["status", "Status", "Ujumu invoice status."],
        ["paymentReference", "Reference", "Recorded payment reference."],
      ]),
      PAYMENTS: columns([
        ["sourceId", "Source ID", "Ujumu allocation identifier."],
        ["receiptCode", "Receipt No", "M-Pesa receipt code."],
        ["paymentDate", "Payment Date", "ISO payment date."],
        ["customerName", "Customer Name", "Invoice customer."],
        ["invoiceNumber", "Invoice Number", "Allocated invoice."],
        ["paymentAmount", "Payment Amount", "Payment total."],
        ["allocatedAmount", "Allocated Amount", "Allocated amount."],
        ["reversedAmount", "Reversed Amount", "Reversed amount."],
        ["netAllocatedAmount", "Net Allocated", "Allocated minus reversed."],
        ["currency", "Currency", "KES."],
        ["accountReference", "Reference", "Source reference."],
        ["allocationType", "Allocation Type", "AUTOMATIC or MANUAL."],
        ["source", "Source", "Allocation source."],
        ["reversalStatus", "Reversal Status", "Reversal state."],
      ]),
    },
  },
};

/** Exact decimal KES display from integer minor units, without floating point. */
export function decimalAmount(amountMinor: string): string {
  if (!/^-?\d+$/.test(amountMinor)) throw new Error("Invalid minor-unit amount.");
  const value = BigInt(amountMinor);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const major = absolute / 100n;
  const minor = absolute % 100n;
  return `${negative ? "-" : ""}${major}.${minor.toString().padStart(2, "0")}`;
}

/**
 * Escapes a CSV field and defends against spreadsheet formula injection.
 * Amounts are emitted by `decimalAmount` and are not passed through this
 * textual guard unless the caller chooses to; all free-text fields are.
 */
export function csvField(value: string | null | undefined, textGuard = true): string {
  const raw = value ?? "";
  const formulaLike =
    /^[\u0000-\u0020]*[=+\-@]/.test(raw) || /^[\t\r]/.test(raw);
  const guarded = textGuard && formulaLike ? "'" + raw : raw;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replaceAll('"', '""')}"`;
  }
  return guarded;
}

export function renderExportCsv(
  profileId: ExportProfileId,
  entity: ExportEntity,
  rows: Array<Record<string, string | null>>
): string {
  const docs = EXPORT_PROFILES[profileId].columns[entity];
  const header = docs.map((column) => csvField(column.header, false)).join(",");
  const lines = [header];
  for (const row of rows) {
    lines.push(
      docs
        .map((column) => {
          const value = row[column.key] ?? "";
          const isAmount = column.key.toLowerCase().includes("amount");
          return csvField(value, !isAmount);
        })
        .join(",")
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function reversalStatus(reversedAmount: string, allocatedAmount: string): string {
  const reversed = BigInt(reversedAmount);
  if (reversed <= 0n) return "NONE";
  return reversed >= BigInt(allocatedAmount) ? "REVERSED" : "PARTIALLY_REVERSED";
}
