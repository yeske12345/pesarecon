import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formatZodIssues, parseBody, parseQuery } from "./validation.js";

describe("request validation", () => {
  it("returns parsed data for a valid payload", () => {
    const result = parseBody(
      z.object({ amountMinor: z.string().regex(/^\d+$/).transform(BigInt) }),
      { amountMinor: "125050" }
    );

    expect(result.amountMinor).toBe(125050n);
  });

  it("throws a ValidationError with safe issue details", () => {
    expect(() => parseQuery(z.object({ page: z.coerce.number().min(1) }), { page: "0" }))
      .toThrowError(/Invalid query parameters/);
  });

  it("formats nested Zod issue paths", () => {
    const schema = z.object({ business: z.object({ name: z.string().min(2) }) });
    const result = schema.safeParse({ business: { name: "" } });
    if (result.success) throw new Error("expected validation failure");

    expect(formatZodIssues(result.error)).toEqual([
      expect.objectContaining({ path: "business.name", code: "too_small" }),
    ]);
  });
});
