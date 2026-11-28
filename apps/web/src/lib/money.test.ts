import { describe, expect, it } from "vitest";
import { formatMoneyMinorUnits } from "@pesarecon/shared";

describe("formatMoneyMinorUnits", () => {
  it("formats zero and negative KES values", () => {
    expect(formatMoneyMinorUnits("0")).toBe("KES 0.00");
    expect(formatMoneyMinorUnits("-12345")).toBe("-KES 123.45");
  });

  it("formats large JSON minor-unit strings without numeric precision loss", () => {
    expect(formatMoneyMinorUnits("999999999999999999")).toBe(
      "KES 9,999,999,999,999,999.99"
    );
  });
});
