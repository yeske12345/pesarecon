import { describe, expect, it } from "vitest";
import { normalizeImportRow, suggestColumnMapping, validateColumnMapping } from "./import-row-validator.js";
import type { ImportColumnMapping } from "@ujumu/shared";

describe("M-Pesa import row validation", () => {
  it("suggests deterministic mappings for common Safaricom statement headings", () => {
    const mapping = suggestColumnMapping(["Receipt No.", "Completion Time", "Paid In", "Withdrawn", "Other Party", "Phone Number", "Account", "Details"]);
    expect(mapping).toEqual({ receiptCode: 0, transactionAt: 1, paidIn: 2, withdrawn: 3, payerName: 4, payerPhone: 5, accountReference: 6, details: 7 });
    expect(validateColumnMapping(mapping, ["Receipt No.", "Completion Time", "Paid In", "Withdrawn", "Other Party", "Phone Number", "Account", "Details"])).toEqual([]);
  });

  it("normalizes a credit row using exact integer minor units and an EAT timestamp", () => {
    const mapping: ImportColumnMapping = { receiptCode: 0, transactionAt: 1, paidIn: 2, withdrawn: 3, payerName: 4, payerPhone: 5, accountReference: 6, details: 7 };
    const result = normalizeImportRow(["QX123", "28/11/2026 14:05:06", "KES 1,500.50", "", "Jane Doe", "0712345678", "INV-7", "Customer payment"], mapping);
    expect(result).toEqual({ ok: true, data: {
      receiptCode: "QX123", transactionAt: "2026-11-28T11:05:06.000Z", amountMinor: "150050", currency: "KES",
      direction: "CREDIT", transactionType: "PAYMENT", payerName: "Jane Doe", payerPhone: "254712345678", accountReference: "INV-7", details: "Customer payment",
    } });
  });

  it("accepts zero in the unused Paid In or Withdrawn column", () => {
    const result = normalizeImportRow(["QX125", "0.00", "125.00"], { receiptCode: 0, paidIn: 1, withdrawn: 2 });
    expect(result).toMatchObject({ ok: true, data: { amountMinor: "12500", direction: "DEBIT" } });
  });

  it("normalizes a debit row as a debit and identifies reversal descriptions", () => {
    const result = normalizeImportRow(["QX124", "2026-11-28T11:05:06.000Z", "", "300.00", "Safaricom", "", "", "Reversal"], { receiptCode: 0, transactionAt: 1, paidIn: 2, withdrawn: 3, payerName: 4, details: 7 });
    expect(result).toMatchObject({ ok: true, data: { amountMinor: "30000", direction: "DEBIT", transactionType: "REVERSAL" } });
  });

  it("normalizes Kenyan mobile numbers into the 254 country-code format", () => {
    const mapping: ImportColumnMapping = { amount: 0, direction: 1, payerPhone: 2 };
    expect(normalizeImportRow(["100", "CREDIT", "0712 345 678"], mapping)).toMatchObject({ ok: true, data: { payerPhone: "254712345678" } });
    expect(normalizeImportRow(["100", "CREDIT", "+254 712 345 678"], mapping)).toMatchObject({ ok: true, data: { payerPhone: "254712345678" } });
  });

  it("rejects invalid amounts, conflicting paid-in/withdrawn values and unknown directions", () => {
    const mapping: ImportColumnMapping = { amount: 0, direction: 1 };
    expect(normalizeImportRow(["1,2O0.00", "CREDIT"], mapping)).toMatchObject({ ok: false });
    expect(normalizeImportRow(["100", "SIDEWAYS"], mapping)).toMatchObject({ ok: false });
    expect(normalizeImportRow(["100", "CREDIT"], { paidIn: 0, withdrawn: 1 })).toMatchObject({ ok: false });
  });

  it("requires a valid amount mapping and prevents one source column being mapped twice", () => {
    expect(validateColumnMapping({ receiptCode: 0 }, ["Receipt", "Amount"])).toContain("Map an amount column or at least one Paid In / Withdrawn column.");
    expect(validateColumnMapping({ amount: 1, direction: 1 }, ["Receipt", "Amount"])).toContain("Each source column can be mapped to only one field.");
    expect(validateColumnMapping({ amount: 1, paidIn: 1, direction: 0 }, ["Direction", "Amount"])).toContain("Use either one Amount column or Paid In / Withdrawn columns, not both.");
  });

  it("rejects source values that exceed the transaction database field limits", () => {
    const result = normalizeImportRow(["R".repeat(101), "1500", "CREDIT", "Payer"], { receiptCode: 0, amount: 1, direction: 2, payerName: 3 });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.errors.some((error) => error.code === "FIELD_TOO_LONG")).toBe(true);
  });

  it("rejects out-of-range column indexes and invalid dates", () => {
    expect(validateColumnMapping({ amount: 2, direction: 0 }, ["Direction", "Amount"])).toContain("A mapped column no longer exists in the source file.");
    expect(normalizeImportRow(["100", "CREDIT", "not a date"], { amount: 0, direction: 1, transactionAt: 2 })).toMatchObject({ ok: false });
  });
});
