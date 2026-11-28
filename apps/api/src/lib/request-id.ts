import { randomUUID } from "node:crypto";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Uses a caller-supplied request ID only when it is a well-formed UUID.
 * Otherwise a new UUID is generated. Request IDs are for tracing, never for
 * authorisation.
 */
export function resolveRequestId(header: string | string[] | undefined): string {
  const candidate = Array.isArray(header) ? header[0] : header;
  if (candidate && UUID_PATTERN.test(candidate)) {
    return candidate;
  }

  return randomUUID();
}
