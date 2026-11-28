import { describe, expect, it } from "vitest";
import { resolveRequestId } from "./request-id.js";

describe("request IDs", () => {
  it("preserves a valid UUID supplied by the caller", () => {
    const requestId = "11111111-1111-4111-8111-111111111111";
    expect(resolveRequestId(requestId)).toBe(requestId);
  });

  it("replaces invalid values with a fresh UUID", () => {
    const result = resolveRequestId("not-a-uuid");
    expect(result).not.toBe("not-a-uuid");
    expect(result).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("uses the first value when a header is repeated", () => {
    const requestId = "22222222-2222-4222-8222-222222222222";
    expect(resolveRequestId([requestId, "33333333-3333-4333-8333-333333333333"])).toBe(
      requestId
    );
  });

  it("generates an ID when the header is absent", () => {
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
