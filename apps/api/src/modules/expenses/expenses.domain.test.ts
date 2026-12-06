import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXPENSE_CATEGORY_NAMES,
  addCalendarMonths,
  advanceOccurrenceDate,
  calculateBudgetVariance,
  canTransitionExpense,
  detectReceiptContentType,
  isRealDateOnly,
  isValidBudgetPeriod,
} from "./expenses.domain.js";

describe("expense lifecycle", () => {
  it("allows only safe status transitions", () => {
    expect(canTransitionExpense("PLANNED", "RECORDED")).toBe(true);
    expect(canTransitionExpense("PLANNED", "PAID")).toBe(false);
    expect(canTransitionExpense("RECORDED", "PAID")).toBe(true);
    expect(canTransitionExpense("PAID", "RECORDED")).toBe(false);
    expect(canTransitionExpense("VOID", "RECORDED")).toBe(false);
    expect(canTransitionExpense("PLANNED", "VOID")).toBe(true);
  });

  it("seeds the standard category list idempotently", () => {
    expect(DEFAULT_EXPENSE_CATEGORY_NAMES).toHaveLength(10);
    expect(new Set(DEFAULT_EXPENSE_CATEGORY_NAMES).size).toBe(10);
    expect(DEFAULT_EXPENSE_CATEGORY_NAMES).toContain("Rent");
    expect(DEFAULT_EXPENSE_CATEGORY_NAMES).toContain("Taxes & fees");
  });
});

describe("calendar-safe recurring cadence", () => {
  it("clamps short months and returns to the anchor day", () => {
    expect(addCalendarMonths("2026-01-31", 1, 31)).toBe("2026-02-28");
    expect(addCalendarMonths("2024-01-31", 1, 31)).toBe("2024-02-29");
    expect(addCalendarMonths("2026-01-31", 2, 31)).toBe("2026-03-31");
  });

  it("advances weekly, monthly, quarterly and annual occurrences", () => {
    expect(advanceOccurrenceDate("2026-12-31", "WEEKLY", 31)).toBe("2027-01-07");
    expect(advanceOccurrenceDate("2026-01-31", "MONTHLY", 31)).toBe("2026-02-28");
    expect(advanceOccurrenceDate("2026-11-30", "QUARTERLY", 30)).toBe("2027-02-28");
    expect(advanceOccurrenceDate("2026-02-28", "ANNUAL", 28)).toBe("2027-02-28");
  });

  it("does not drift after a clamped month", () => {
    let date = "2026-01-31";
    date = advanceOccurrenceDate(date, "MONTHLY", 31);
    expect(date).toBe("2026-02-28");
    date = advanceOccurrenceDate(date, "MONTHLY", 31);
    expect(date).toBe("2026-03-31");
  });
});

describe("budget and date validation", () => {
  it("validates real date-only values", () => {
    expect(isRealDateOnly("2026-02-28")).toBe(true);
    expect(isRealDateOnly("2026-02-29")).toBe(false);
    expect(isRealDateOnly("2024-02-29")).toBe(true);
    expect(isRealDateOnly("2026-13-01")).toBe(false);
    expect(isRealDateOnly("2026-1-01")).toBe(false);
  });

  it("accepts only strict monthly budget periods", () => {
    expect(isValidBudgetPeriod("2026-01")).toBe(true);
    expect(isValidBudgetPeriod("2026-12")).toBe(true);
    expect(isValidBudgetPeriod("2026-00")).toBe(false);
    expect(isValidBudgetPeriod("2026-13")).toBe(false);
    expect(isValidBudgetPeriod("2026-1")).toBe(false);
    expect(isValidBudgetPeriod("1999-12")).toBe(false);
  });

  it("computes integer minor-unit variance", () => {
    expect(calculateBudgetVariance("100000", "75000")).toEqual({
      remainingMinor: "25000",
      varianceMinor: "-25000",
    });
    expect(calculateBudgetVariance("100000", "125000")).toEqual({
      remainingMinor: "-25000",
      varianceMinor: "25000",
    });
  });
});

describe("receipt signature validation", () => {
  it("detects allowed file types from bytes", () => {
    expect(detectReceiptContentType(Buffer.from("%PDF-1.7"))).toEqual({ contentType: "application/pdf", extension: "pdf" });
    expect(detectReceiptContentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({ contentType: "image/jpeg", extension: "jpg" });
    expect(detectReceiptContentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual({ contentType: "image/png", extension: "png" });
    expect(detectReceiptContentType(Buffer.from("RIFF0000WEBP", "ascii"))).toEqual({ contentType: "image/webp", extension: "webp" });
  });

  it("rejects other content", () => {
    expect(detectReceiptContentType(Buffer.from("hello"))).toBeNull();
    expect(detectReceiptContentType(Buffer.alloc(0))).toBeNull();
  });
});
