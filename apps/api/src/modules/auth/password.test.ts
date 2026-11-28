import { describe, expect, it } from "vitest";
import {
  hashPassword,
  verifyPassword,
  verifyPasswordConstantTime,
} from "./password.js";

describe("password hashing (scrypt)", () => {
  it("hashes passwords with scrypt and unique random salts", async () => {
    const hashA = await hashPassword("correct-horse-battery-staple");
    const hashB = await hashPassword("correct-horse-battery-staple");

    expect(hashA).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashB).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    expect(hashA).not.toContain("correct-horse-battery-staple");
  });

  it("verifies valid passwords and rejects incorrect passwords", async () => {
    const storedHash = await hashPassword("PesaRecon!2026");

    await expect(verifyPassword("PesaRecon!2026", storedHash)).resolves.toBe(true);
    await expect(verifyPassword("PesaRecon!2027", storedHash)).resolves.toBe(false);
    await expect(verifyPassword("", storedHash)).resolves.toBe(false);
  });

  it("safely rejects malformed stored hashes", async () => {
    await expect(verifyPassword("password123", "")).resolves.toBe(false);
    await expect(verifyPassword("password123", "bcrypt$10$invalid")).resolves.toBe(false);
    await expect(verifyPassword("password123", "scrypt$0$8$1$aa$bb")).resolves.toBe(false);
    await expect(verifyPassword("password123", "scrypt$16384$8$1$zz$bb")).resolves.toBe(
      false
    );
  });

  it("returns false when stored hash is null or undefined", async () => {
    await expect(verifyPasswordConstantTime("password123", null)).resolves.toBe(false);
    await expect(verifyPasswordConstantTime("password123", undefined)).resolves.toBe(false);
  });
});
