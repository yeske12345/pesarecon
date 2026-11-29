import { describe, expect, it } from "vitest";
import {
  createClientBusinessSchema,
  isoDateSchema,
  minorUnitsSchema,
  paginationQuerySchema,
  positiveMinorUnitsSchema,
  uuidSchema,
} from "./common.js";
import { apiErrorBodySchema, readinessDataSchema } from "./api.js";

describe("common schemas", () => {
  it("accepts canonical UUIDs and rejects other strings", () => {
    expect(uuidSchema.safeParse("11111111-1111-4111-8111-111111111111").success).toBe(true);
    expect(uuidSchema.safeParse("not-a-uuid").success).toBe(false);
  });

  it("normalises money strings to bigint and rejects JSON numbers", () => {
    expect(minorUnitsSchema.parse("125050")).toBe(125050n);
    expect(minorUnitsSchema.parse(125050n)).toBe(125050n);
    expect(minorUnitsSchema.safeParse(125050).success).toBe(false);
    expect(positiveMinorUnitsSchema.safeParse("0").success).toBe(false);
  });

  it("coerces pagination query values and applies defaults", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(paginationQuerySchema.parse({ page: "2", pageSize: "50" })).toEqual({
      page: 2,
      pageSize: 50,
    });
  });

  it("validates date-only values", () => {
    expect(isoDateSchema.safeParse("2026-11-28").success).toBe(true);
    expect(isoDateSchema.safeParse("28/11/2026").success).toBe(false);
  });

  it("uses canonical backend payment-account values in the business form contract", () => {
    const business = {
      name: "Synthetic Client",
      registrationNumber: "SYN-01",
      primaryAccountType: "PAYBILL",
      primaryAccountLabel: "Main Paybill",
      primaryAccountIdentifier: "522533",
    };

    expect(createClientBusinessSchema.safeParse(business).success).toBe(true);
    expect(createClientBusinessSchema.safeParse({ name: "Business First, Account Later" }).success).toBe(true);
    expect(
      createClientBusinessSchema.safeParse({
        ...business,
        primaryAccountType: "MPESA_PAYBILL",
      }).success
    ).toBe(false);
  });
});

describe("API schemas", () => {
  it("validates the error envelope", () => {
    const result = apiErrorBodySchema.safeParse({
      error: {
        code: "NOT_FOUND",
        message: "Not found.",
        requestId: "11111111-1111-4111-8111-111111111111",
      },
    });
    expect(result.success).toBe(true);
  });

  it("validates readiness payloads", () => {
    const result = readinessDataSchema.safeParse({
      status: "ok",
      service: "Ujumu",
      version: "0.1.0",
      environment: "test",
      timestamp: "2026-11-28T10:00:00.000Z",
      checks: { database: { status: "up", latencyMs: 2 } },
    });
    expect(result.success).toBe(true);
  });
});
