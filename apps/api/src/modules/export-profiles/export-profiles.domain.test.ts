import { describe, expect, it } from "vitest";
import { csvField, decimalAmount, renderExportCsv, reversalStatus } from "./export-profiles.domain.js";

describe("export profile domain", () => {
  it("formats integer minor units as exact KES decimals without floating point", () => {
    expect(decimalAmount("0")).toBe("0.00");
    expect(decimalAmount("5")).toBe("0.05");
    expect(decimalAmount("125000")).toBe("1250.00");
    expect(decimalAmount("999999999999999999")).toBe("9999999999999999.99");
    expect(decimalAmount("-125")).toBe("-1.25");
  });

  it("escapes CSV deterministically and blocks formula injection in text", () => {
    const csv = renderExportCsv("XERO", "EXPENSES", [
      {
        sourceId: "id-1",
        status: "RECORDED",
        expenseDate: "2026-11-01",
        dueDate: "",
        supplier: "=HYPERLINK(\"https://evil.test\")",
        description: "Rent, November",
        category: "Rent",
        amount: "125000.00",
        currency: "KES",
      },
    ]);
    expect(csv).toContain("Source ID,Status,Date");
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("\"Rent, November\"");
    expect(csv).toContain("125000.00");
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("neutralises formula markers after leading ASCII whitespace and controls", () => {
    expect(csvField("  =1+1")).toBe("'  =1+1");
    expect(csvField("\t@SUM(A1:A2)")).toBe("'\t@SUM(A1:A2)");
    expect(csvField("\u0001-1+1")).toBe("'\u0001-1+1");
    expect(csvField("ordinary text")).toBe("ordinary text");
  });

  it("classifies allocation reversals without inventing balances", () => {
    expect(reversalStatus("0", "100")).toBe("NONE");
    expect(reversalStatus("40", "100")).toBe("PARTIALLY_REVERSED");
    expect(reversalStatus("100", "100")).toBe("REVERSED");
  });
});
