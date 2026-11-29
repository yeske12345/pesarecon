import { describe, expect, it } from "vitest";
import {
  AppError,
  ConflictError,
  ERROR_CODES,
  NotFoundError,
  PayloadTooLargeError,
  ValidationError,
  isAppError,
  toApiErrorBody,
} from "./index.js";

describe("AppError", () => {
  it("maps validation errors to a safe public body", () => {
    const error = new ValidationError("Invalid input.", [{ path: "email", message: "Required" }]);
    const body = toApiErrorBody(error, "11111111-1111-4111-8111-111111111111");

    expect(body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(body.error.message).toBe("Invalid input.");
    expect(body.error.details).toEqual([{ path: "email", message: "Required" }]);
    expect(body.error.requestId).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("does not expose details for server errors", () => {
    const error = new AppError("Database failure", {
      code: ERROR_CODES.INTERNAL_ERROR,
      statusCode: 500,
      details: { sql: "SELECT secret" },
    });

    const body = toApiErrorBody(error, "req-1");
    expect(body.error.details).toBeUndefined();
    expect(body.error.requestId).toBe("req-1");
  });

  it("recognises known error types", () => {
    expect(isAppError(new NotFoundError())).toBe(true);
    expect(isAppError(new ConflictError())).toBe(true);
    expect(isAppError(new PayloadTooLargeError())).toBe(true);
    expect(new PayloadTooLargeError().statusCode).toBe(413);
    expect(isAppError(new Error("plain"))).toBe(false);
  });
});
