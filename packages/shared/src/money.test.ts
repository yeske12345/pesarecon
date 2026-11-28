import { describe, expect, it } from "vitest";
import {
  assertPositiveMinorUnits,
  formatMinorUnits,
  isPositiveMinorUnits,
  minorUnitsFromJson,
  minorUnitsToJson,
  parseMinorUnits,
} from "./money.js";

describe("money", () => {
  it("parses decimal amounts into exact minor units", () => {
    expect(parseMinorUnits("1.00")).toBe(100n);
    expect(parseMinorUnits("50.00")).toBe(5000n);
    expect(parseMinorUnits("1,250.50")).toBe(125050n);
    expect(parseMinorUnits("10000")).toBe(1000000n);
    expect(parseMinorUnits("0.1")).toBe(10n);
  });

  it("preserves negative amounts for reversals and adjustments", () => {
    expect(parseMinorUnits("-3.5")).toBe(-350n);
  });

  it("rejects invalid or over-precise amounts", () => {
    expect(() => parseMinorUnits("1.234")).toThrow();
    expect(() => parseMinorUnits("KES 10")).toThrow();
    expect(() => parseMinorUnits("")).toThrow();
  });

  it("formats minor units without floating-point arithmetic", () => {
    expect(formatMinorUnits(100n)).toBe("KES 1.00");
    expect(formatMinorUnits(125050n)).toBe("KES 1,250.50");
    expect(formatMinorUnits(1000000n)).toBe("KES 10,000.00");
    expect(formatMinorUnits(-350n)).toBe("-KES 3.50");
  });

  it("round-trips through the JSON-safe string representation", () => {
    const value = 999999999999999999n;
    expect(minorUnitsFromJson(minorUnitsToJson(value))).toBe(value);
  });

  it("validates positive amounts", () => {
    expect(isPositiveMinorUnits(1n)).toBe(true);
    expect(isPositiveMinorUnits(0n)).toBe(false);
    expect(() => assertPositiveMinorUnits(0n)).toThrow();
    expect(() => assertPositiveMinorUnits(-1n)).toThrow();
  });
});
