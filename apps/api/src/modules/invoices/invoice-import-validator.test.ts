import { describe, expect, it } from "vitest";
import { normalizeInvoiceImportRow, suggestInvoiceColumnMapping, validateInvoiceColumnMapping } from "./invoice-import-validator.js";

describe("invoice import validation", () => {
  it("suggests invoice columns from common spreadsheet headers", () => {
    expect(suggestInvoiceColumnMapping(["Invoice No", "Customer Name", "Phone Number", "Amount Due", "Invoice Date", "Due Date", "M-Pesa Reference"])).toMatchObject({ invoiceNumber: 0, customerName: 1, customerPhone: 2, amountDue: 3, issueDate: 4, dueDate: 5, paymentReference: 6 });
  });

  it("normalizes an invoice using exact minor units and Kenyan day-first dates", () => {
    const result = normalizeInvoiceImportRow([" INV-001 ", "Jane Wanjiku", "0712345678", "KES 1,250.50", "28/11/2026", "31/12/2026", "INV-001", "November services"], { invoiceNumber: 0, customerName: 1, customerPhone: 2, amountDue: 3, issueDate: 4, dueDate: 5, paymentReference: 6, description: 7 });
    expect(result).toEqual({ ok: true, data: { invoiceNumber: "INV-001", customerName: "Jane Wanjiku", customerPhone: "254712345678", customerEmail: null, amountDueMinor: "125050", currency: "KES", issueDate: "2026-11-28", dueDate: "2026-12-31", paymentReference: "INV-001", description: "November services" } });
  });

  it("accepts valid thousands grouping and rejects malformed invoice amount grouping", () => {
    const mapping = { invoiceNumber: 0, amountDue: 1, issueDate: 2 };
    expect(normalizeInvoiceImportRow(["INV-GOOD", "KES 1,500.50", "2026-11-01"], mapping)).toMatchObject({ ok: true, data: { amountDueMinor: "150050" } });
    expect(normalizeInvoiceImportRow(["INV-GOOD-SPACE", "1 500.50", "2026-11-01"], mapping)).toMatchObject({ ok: true, data: { amountDueMinor: "150050" } });
    for (const amount of ["12,34.00", "1,2,3.00", "1,,500.00", "12 34.00"]) {
      expect(normalizeInvoiceImportRow(["INV-BAD", amount, "2026-11-01"], mapping), amount).toMatchObject({ ok: false });
    }
  });

  it("rejects invalid amounts, impossible dates, and due dates before issue dates", () => {
    const result = normalizeInvoiceImportRow(["INV-2", "Jane", "1,2.345", "31/02/2026", "01/02/2026"], { invoiceNumber: 0, amountDue: 2, issueDate: 3, dueDate: 4 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.map((error) => error.code)).toEqual(expect.arrayContaining(["INVALID_INVOICE_AMOUNT", "INVALID_ISSUE_DATE"]));
    const reversedDates = normalizeInvoiceImportRow(["INV-3", "100", "2026-11-30", "2026-11-01"], { invoiceNumber: 0, amountDue: 1, issueDate: 2, dueDate: 3 });
    expect(reversedDates.ok).toBe(false);
    if (!reversedDates.ok) expect(reversedDates.errors.map((error) => error.code)).toContain("INVALID_DUE_DATE");
  });

  it("requires invoice number, amount and issue date mappings and rejects reused columns", () => {
    expect(validateInvoiceColumnMapping({ invoiceNumber: 0, amountDue: 1 }, ["Invoice", "Amount"])).toContain("Map an issue date column.");
    expect(validateInvoiceColumnMapping({ invoiceNumber: 0, amountDue: 1, issueDate: 2 }, ["Invoice", "Amount", "Date"])).toEqual([]);
    expect(validateInvoiceColumnMapping({ invoiceNumber: 0, amountDue: 0, issueDate: 2 }, ["Invoice", "Amount", "Date"])).toContain("Each source column can be mapped to only one field.");
  });
});
