import { createHash, randomBytes } from "node:crypto";

export const SESSION_TOKEN_BYTES = 32;
export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

/**
 * Generates a high-entropy random session token for client cookies.
 * Only the SHA-256 digest of this token should ever be stored in PostgreSQL.
 */
export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
}

/**
 * Produces the deterministic SHA-256 hex digest stored in `sessions.token_hash`.
 */
export function hashSessionToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}
