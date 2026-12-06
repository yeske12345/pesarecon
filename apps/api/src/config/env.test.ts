import { describe, expect, it } from "vitest";
import { EnvironmentValidationError, loadEnv } from "./env.js";

describe("environment configuration", () => {
  it("applies safe development defaults", () => {
    const env = loadEnv({ NODE_ENV: "development" });

    expect(env.PORT).toBe(4000);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.REQUEST_BODY_LIMIT_BYTES).toBe(12_582_912);
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.IMPORT_UPLOAD_DIRECTORY).toBe("var/uploads");
    expect(env.IMPORT_MAX_FILE_SIZE_BYTES).toBe(10 * 1024 * 1024);
    expect(env.IMPORT_MAX_ROWS).toBe(50_000);
    expect(env.IMPORT_MAX_COLUMNS).toBe(100);
  });

  it("parses boolean environment values without treating 'false' as truthy", () => {
    expect(loadEnv({ TRUST_PROXY: "false" }).TRUST_PROXY).toBe(false);
    expect(loadEnv({ TRUST_PROXY: "true" }).TRUST_PROXY).toBe(true);
    expect(loadEnv({ TRUST_PROXY: "0" }).TRUST_PROXY).toBe(false);
    expect(loadEnv({ TRUST_PROXY: "127.0.0.1,10.0.0.0/8" }).TRUST_PROXY).toBe("127.0.0.1,10.0.0.0/8");
    expect(() => loadEnv({ TRUST_PROXY: "attacker.example" })).toThrow(EnvironmentValidationError);
  });

  it("rejects blanket proxy trust in production", () => {
    expect(() => loadEnv({ NODE_ENV: "production", DATABASE_URL: "postgresql://user:pass@localhost:5432/db", TRUST_PROXY: "true" })).toThrow(EnvironmentValidationError);
    expect(loadEnv({ NODE_ENV: "production", DATABASE_URL: "postgresql://user:pass@localhost:5432/db", TRUST_PROXY: "127.0.0.1,10.0.0.0/8" }).TRUST_PROXY).toBe("127.0.0.1,10.0.0.0/8");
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

  it("rejects unsafe import limits and accepts an isolated upload directory", () => {
    expect(loadEnv({ IMPORT_UPLOAD_DIRECTORY: "./private-imports", IMPORT_MAX_FILE_SIZE_BYTES: "5242880", IMPORT_MAX_ROWS: "20000" })).toMatchObject({ IMPORT_UPLOAD_DIRECTORY: "./private-imports", IMPORT_MAX_FILE_SIZE_BYTES: 5_242_880, IMPORT_MAX_ROWS: 20_000 });
    expect(() => loadEnv({ IMPORT_MAX_FILE_SIZE_BYTES: "0" })).toThrow(EnvironmentValidationError);
    expect(() => loadEnv({ IMPORT_MAX_ROWS: "-1" })).toThrow(EnvironmentValidationError);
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
