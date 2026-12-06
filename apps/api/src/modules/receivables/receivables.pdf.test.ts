import { describe, expect, it } from "vitest";
import { renderInvoicePdf, renderStatementPdf } from "./receivables.pdf.js";
import type { CustomerStatementDto, InvoicePdfData } from "./receivables.service.js";

const business = {
  id: "b1",
  name: "Acme Traders Ltd",
  registrationNumber: "BN-123456",
  businessType: "Retail",
  currency: "KES",
  timezone: "Africa/Nairobi",
  canWrite: true,
  branding: { practiceName: "Mwangaza Accounting", accentColor: "#123D4A", footerNote: "Questions? Call the office." },
};

function invoiceData(overrides: Partial<InvoicePdfData["invoice"]> = {}, paymentCount = 0): InvoicePdfData {
  return {
    business,
    invoice: {
      id: "i1",
      businessId: "b1",
      customerId: "c1",
      invoiceNumber: "INV-100",
      customerName: "Jane Wanjiku",
      customerPhone: "0712 345 678",
      customerEmail: "jane@example.test",
      amountDueMinor: "123450",
      paidMinor: "23450",
      outstandingMinor: "100000",
      currency: "KES",
      issueDate: "2026-11-01",
      dueDate: "2026-11-30",
      paymentReference: "INV-100",
      description: "Supply of office chairs and delivery.",
      status: "PARTIALLY_PAID",
      ...overrides,
    },
    paymentAccounts: [
      { id: "p1", accountType: "PAYBILL", accountIdentifier: "123456", displayName: "Acme Collections" },
      { id: "p2", accountType: "TILL", accountIdentifier: "987654", displayName: null },
    ],
    payments: Array.from({ length: paymentCount }, (_, index) => ({
      id: `pay-${index}`,
      receiptCode: `QWE${index}`,
      occurredAt: new Date(Date.UTC(2026, 10, 1 + index, 8)),
      amountMinor: "1000",
      reversedMinor: index === 0 ? "100" : "0",
      allocationType: "MANUAL",
    })),
  };
}

describe("invoice PDF rendering", () => {
  it("renders a valid branded invoice with the recorded total and payment details", () => {
    const pdf = renderInvoicePdf(invoiceData({}, 1));
    const text = pdf.toString("ascii");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("ACME TRADERS LTD");
    expect(text).toContain("INVOICE");
    expect(text).toContain("INV-100");
    expect(text).toContain("Jane Wanjiku");
    expect(text).toContain("KES 1,234.50");
    expect(text).toContain("KES 1,000.00");
    expect(text).toContain("M-Pesa Paybill");
    expect(text).toContain("123456");
    expect(text).toContain("BN-123456");
    expect(text).not.toMatch(/tax invoice/i);
    expect(text).not.toMatch(/VAT/i);
    expect(text.endsWith("%%EOF\n")).toBe(true);
  });

  it("paginates long descriptions and many payments instead of truncating them silently", () => {
    const pdf = renderInvoicePdf(invoiceData({ description: "Long description. ".repeat(420) }, 40));
    const text = pdf.toString("ascii");
    expect(text).toMatch(/Page 2 of \d+/);
    expect(text).toContain("CONTINUED");
  });

  it("uses neutral wording when no description is recorded", () => {
    const text = renderInvoicePdf(invoiceData({ description: null })).toString("ascii");
    expect(text).toContain("No description was recorded for this invoice.");
  });
});

describe("statement PDF rendering", () => {
  const dto: CustomerStatementDto = {
    business: { id: "b1", name: "Acme Traders Ltd", registrationNumber: "BN-123456", currency: "KES", timezone: "Africa/Nairobi" },
    customer: { id: "c1", name: "Jane Wanjiku", phone: "0712345678", email: null },
    range: { from: "2026-11-01", to: "2026-12-31" },
    openingBalanceMinor: "0",
    totalDebitsMinor: "10000",
    totalCreditsMinor: "4000",
    closingBalanceMinor: "6000",
    entries: [
      { id: "i1", kind: "INVOICE", occurredOn: "2026-11-01", reference: "INV-100", description: "Invoice INV-100 issued", debitMinor: "10000", creditMinor: "0", runningBalanceMinor: "10000" },
      { id: "a1", kind: "ALLOCATION", occurredOn: "2026-11-10", reference: "QWE123", description: "Payment allocated to INV-100", debitMinor: "0", creditMinor: "4000", runningBalanceMinor: "6000" },
    ],
    generatedAt: "2026-12-05T10:00:00.000Z",
  };

  it("renders opening, entries and closing balances for the customer only", () => {
    const pdf = renderStatementPdf(dto);
    const text = pdf.toString("ascii");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("CUSTOMER ACCOUNT STATEMENT");
    expect(text).toContain("Jane Wanjiku");
    expect(text).toContain("Opening balance");
    expect(text).toContain("Closing balance");
    expect(text).toContain("INV-100");
    expect(text).toContain("QWE123");
    expect(text).toContain("100.00");
    expect(text).toContain("60.00");
    expect(text.endsWith("%%EOF\n")).toBe(true);
  });
});
