import { describe, expect, it } from "vitest";
import { EnvironmentValidationError, loadEnv } from "./env.js";

describe("environment configuration", () => {
  it("applies safe development defaults", () => {
    const env = loadEnv({ NODE_ENV: "development" });

    expect(env.PORT).toBe(4000);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.REQUEST_BODY_LIMIT_BYTES).toBe(1_048_576);
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it("parses boolean environment values without treating 'false' as truthy", () => {
    expect(loadEnv({ TRUST_PROXY: "false" }).TRUST_PROXY).toBe(false);
    expect(loadEnv({ TRUST_PROXY: "true" }).TRUST_PROXY).toBe(true);
    expect(loadEnv({ TRUST_PROXY: "0" }).TRUST_PROXY).toBe(false);
  });

  it("requires DATABASE_URL in production", () => {
    expect(() => loadEnv({ NODE_ENV: "production" })).toThrow(EnvironmentValidationError);
    expect(() =>
      loadEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      })
    ).not.toThrow();
  });

  it("rejects non-PostgreSQL database URLs", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "mysql://user:pass@localhost:3306/db" })
    ).toThrow(EnvironmentValidationError);
  });

  it("rejects invalid ports and log levels", () => {
    expect(() => loadEnv({ PORT: "70000" })).toThrow(EnvironmentValidationError);
    expect(() => loadEnv({ LOG_LEVEL: "verbose" })).toThrow(EnvironmentValidationError);
  });

  it("does not include secret values in validation errors", () => {
    try {
      loadEnv({ DATABASE_URL: "mysql://user:super-secret@localhost/db" });
      throw new Error("expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentValidationError);
      expect(String(error)).not.toContain("super-secret");
    }
  });
});
