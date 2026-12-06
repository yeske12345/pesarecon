import { describe, expect, it } from "vitest";
import {
  assembleStatement,
  buildReminderMessage,
  buildWhatsAppUrl,
  canTransitionPromise,
  classifyAgeing,
  csvCell,
  formatMinorUnits,
  normalizeWhatsAppPhone,
  sanitizeFilenamePart,
  summariseAgeing,
  toCsv,
} from "./receivables.domain.js";

describe("receivables money and ageing", () => {
  it("formats signed integer minor units without floating point", () => {
    expect(formatMinorUnits("123456")).toBe("KES 1,234.56");
    expect(formatMinorUnits("-5")).toBe("-KES 0.05");
    expect(formatMinorUnits("0", "KES")).toBe("KES 0.00");
  });

  it("classifies invoices into the agreed ageing buckets", () => {
    expect(classifyAgeing(null, "2026-12-05")).toEqual({ bucket: "NO_DUE_DATE", daysOverdue: null });
    expect(classifyAgeing("2026-12-05", "2026-12-05")).toEqual({ bucket: "CURRENT", daysOverdue: 0 });
    expect(classifyAgeing("2026-12-10", "2026-12-05")).toEqual({ bucket: "CURRENT", daysOverdue: 0 });
    expect(classifyAgeing("2026-12-04", "2026-12-05")).toEqual({ bucket: "DAYS_1_30", daysOverdue: 1 });
    expect(classifyAgeing("2026-11-05", "2026-12-05")).toEqual({ bucket: "DAYS_1_30", daysOverdue: 30 });
    expect(classifyAgeing("2026-11-04", "2026-12-05")).toEqual({ bucket: "DAYS_31_60", daysOverdue: 31 });
    expect(classifyAgeing("2026-10-06", "2026-12-05")).toEqual({ bucket: "DAYS_31_60", daysOverdue: 60 });
    expect(classifyAgeing("2026-10-05", "2026-12-05")).toEqual({ bucket: "DAYS_61_90", daysOverdue: 61 });
    expect(classifyAgeing("2026-09-06", "2026-12-05")).toEqual({ bucket: "DAYS_61_90", daysOverdue: 90 });
    expect(classifyAgeing("2026-09-05", "2026-12-05")).toEqual({ bucket: "DAYS_90_PLUS", daysOverdue: 91 });
  });

  it("summarises customer exposure and bucket totals in minor units", () => {
    const summary = summariseAgeing(
      [
        { invoiceId: "1", invoiceNumber: "INV-1", customerId: "c1", customerName: "Jane", issueDate: "2026-10-01", dueDate: "2026-10-31", outstandingMinor: "10000" },
        { invoiceId: "2", invoiceNumber: "INV-2", customerId: "c1", customerName: "Jane", issueDate: "2026-11-01", dueDate: null, outstandingMinor: "2500" },
        { invoiceId: "3", invoiceNumber: "INV-3", customerId: "c2", customerName: "Peter", issueDate: "2026-11-15", dueDate: "2026-11-30", outstandingMinor: "1250" },
      ],
      "2026-12-05"
    );
    expect(summary.totals).toEqual({ outstandingMinor: "13750", invoiceCount: 3, customerCount: 2 });
    expect(summary.buckets.find((bucket) => bucket.key === "DAYS_31_60")).toMatchObject({ invoiceCount: 1, outstandingMinor: "10000" });
    expect(summary.buckets.find((bucket) => bucket.key === "NO_DUE_DATE")).toMatchObject({ invoiceCount: 1, outstandingMinor: "2500" });
    expect(summary.buckets.find((bucket) => bucket.key === "DAYS_1_30")).toMatchObject({ invoiceCount: 1, outstandingMinor: "1250" });
    expect(summary.customers[0]).toMatchObject({ customerId: "c1", outstandingMinor: "12500" });
  });
});

describe("customer statement assembly", () => {
  const events = [
    { id: "i1", kind: "INVOICE" as const, occurredOn: "2026-11-01", reference: "INV-1", description: "Invoice issued", debitMinor: "10000", creditMinor: "0" },
    { id: "a1", kind: "ALLOCATION" as const, occurredOn: "2026-11-10", reference: "QWE123", description: "Payment allocated", debitMinor: "0", creditMinor: "4000" },
    { id: "r1", kind: "ALLOCATION_REVERSAL" as const, occurredOn: "2026-11-15", reference: "REV-1", description: "Reversal", debitMinor: "1000", creditMinor: "0" },
    { id: "a2", kind: "ALLOCATION" as const, occurredOn: "2026-12-01", reference: "ASD456", description: "Payment allocated", debitMinor: "0", creditMinor: "2000" },
  ];

  it("computes opening, period totals, running balances and closing", () => {
    const result = assembleStatement(events, { from: "2026-11-10", to: "2026-11-30" });
    expect(result.openingBalanceMinor).toBe("10000");
    expect(result.totalDebitsMinor).toBe("1000");
    expect(result.totalCreditsMinor).toBe("4000");
    expect(result.closingBalanceMinor).toBe("7000");
    expect(result.entries.map((entry) => [entry.id, entry.runningBalanceMinor])).toEqual([
      ["a1", "6000"],
      ["r1", "7000"],
    ]);
  });

  it("includes later events when the range is open and never double counts", () => {
    const result = assembleStatement(events, { from: null, to: null });
    expect(result.openingBalanceMinor).toBe("0");
    expect(result.totalDebitsMinor).toBe("11000");
    expect(result.totalCreditsMinor).toBe("6000");
    expect(result.closingBalanceMinor).toBe("5000");
    expect(result.entries.at(-1)?.runningBalanceMinor).toBe("5000");
  });

  it("orders same-day invoices before payments", () => {
    const result = assembleStatement(
      [
        { id: "a", kind: "ALLOCATION", occurredOn: "2026-11-01", reference: "PAY", description: "", debitMinor: "0", creditMinor: "500" },
        { id: "i", kind: "INVOICE", occurredOn: "2026-11-01", reference: "INV", description: "", debitMinor: "1000", creditMinor: "0" },
      ],
      { from: null, to: null }
    );
    expect(result.entries.map((entry) => entry.id)).toEqual(["i", "a"]);
    expect(result.entries[1]?.runningBalanceMinor).toBe("500");
  });
});

describe("receivables CSV and reminders", () => {
  it("neutralises spreadsheet formulas without destroying plain numbers", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("+254700000000")).toBe("'+254700000000");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("-1234")).toBe("-1234");
    expect(csvCell("plain, text")).toBe('"plain, text"');
    expect(toCsv([["a", "=b"]])).toBe("a,'=b\r\n");
  });

  it("normalises Kenyan and international phone numbers for wa.me", () => {
    expect(normalizeWhatsAppPhone("0712 345 678")).toBe("254712345678");
    expect(normalizeWhatsAppPhone("+254 712 345 678")).toBe("254712345678");
    expect(normalizeWhatsAppPhone("254712345678")).toBe("254712345678");
    expect(normalizeWhatsAppPhone("712345678")).toBe("254712345678");
    expect(normalizeWhatsAppPhone("+44 20 7946 0958")).toBe("442079460958");
    expect(normalizeWhatsAppPhone("12345")).toBeNull();
    expect(normalizeWhatsAppPhone(null)).toBeNull();
    expect(buildWhatsAppUrl("254712345678", "Hello & welcome")).toBe("https://wa.me/254712345678?text=Hello%20%26%20welcome");
  });

  it("generates factual reminder text and only claims lateness when overdue", () => {
    const base = {
      invoiceNumber: "INV-100",
      customerName: "Jane",
      businessName: "Acme Ltd",
      outstandingMinor: "123450",
      currency: "KES",
      paymentReference: "INV-100",
      paymentInstructions: [{ label: "M-Pesa Paybill", detail: "123456. Use INV-100 as the account reference." }],
    };
    const overdue = buildReminderMessage({ ...base, dueDate: "2026-11-30", asOf: "2026-12-05" });
    expect(overdue.isOverdue).toBe(true);
    expect(overdue.message).toContain("KES 1,234.50");
    expect(overdue.message).toContain("was due on 2026-11-30 and is now overdue");
    const upcoming = buildReminderMessage({ ...base, dueDate: "2026-12-20", asOf: "2026-12-05" });
    expect(upcoming.isOverdue).toBe(false);
    expect(upcoming.message).toContain("It is due on 2026-12-20.");
    expect(upcoming.message).not.toContain("overdue");
    const noDueDate = buildReminderMessage({ ...base, dueDate: null, asOf: "2026-12-05" });
    expect(noDueDate.isOverdue).toBe(false);
    expect(noDueDate.message).not.toContain("overdue");
    expect(noDueDate.message).toContain("No due date is recorded");
  });

  it("sanitises filenames and enforces the promise lifecycle", () => {
    expect(sanitizeFilenamePart('INV/100 "A"\r\nB')).toBe("INV-100-A-B");
    expect(sanitizeFilenamePart("", "invoice")).toBe("invoice");
    expect(canTransitionPromise("OPEN", "KEPT")).toBe(true);
    expect(canTransitionPromise("OPEN", "CANCELLED")).toBe(true);
    expect(canTransitionPromise("KEPT", "OPEN")).toBe(false);
    expect(canTransitionPromise("CANCELLED", "BROKEN")).toBe(false);
  });
});
