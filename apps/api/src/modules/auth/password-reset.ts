import { createHash, randomBytes } from "node:crypto";

/** 256 bits of entropy, URL-safe and safe to place in a reset link. */
export function generatePasswordResetToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only this digest is persisted. A database leak does not reveal usable links. */
export function hashPasswordResetToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
