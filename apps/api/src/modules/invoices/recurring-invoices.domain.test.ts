import { describe, expect, it } from "vitest";
import { addInvoiceDays, advanceInvoiceOccurrence, isRealInvoiceDate } from "./recurring-invoices.domain.js";

describe("recurring invoice calendar rules", () => {
  it("preserves a month-end anchor through February and restores it in March", () => {
    expect(advanceInvoiceOccurrence("2027-01-31", "MONTHLY", 31)).toBe("2027-02-28");
    expect(advanceInvoiceOccurrence("2027-02-28", "MONTHLY", 31)).toBe("2027-03-31");
  });

  it("handles leap-day annual templates without drifting", () => {
    expect(advanceInvoiceOccurrence("2024-02-29", "ANNUAL", 29)).toBe("2025-02-28");
    expect(advanceInvoiceOccurrence("2025-02-28", "ANNUAL", 29)).toBe("2026-02-28");
  });

  it("advances quarterly cadence on calendar months", () => {
    expect(advanceInvoiceOccurrence("2026-01-31", "QUARTERLY", 31)).toBe("2026-04-30");
    expect(advanceInvoiceOccurrence("2026-04-30", "QUARTERLY", 31)).toBe("2026-07-31");
  });

  it("calculates due dates and rejects invalid calendar inputs", () => {
    expect(addInvoiceDays("2027-01-31", 30)).toBe("2027-03-02");
    expect(isRealInvoiceDate("2027-02-29")).toBe(false);
    expect(isRealInvoiceDate("2028-02-29")).toBe(true);
    expect(() => addInvoiceDays("2027-01-31", 366)).toThrow();
  });
});
