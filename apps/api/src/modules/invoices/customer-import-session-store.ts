import { randomBytes } from "node:crypto";
import type { ImportFileFormat, ParsedImportRow } from "../imports/import-file-parser.js";

export interface CustomerImportSession {
  token: string;
  businessId: string;
  userId: string;
  filename: string;
  format: ImportFileFormat;
  worksheetName: string | null;
  headers: string[];
  rows: ParsedImportRow[];
  totalRows: number;
  createdAt: number;
  expiresAt: number;
}

export interface CreateCustomerImportSessionInput {
  businessId: string;
  userId: string;
  filename: string;
  format: ImportFileFormat;
  worksheetName: string | null;
  headers: string[];
  rows: ParsedImportRow[];
}

export interface CustomerImportSessionStoreOptions {
  ttlMs?: number;
  maxSessions?: number;
  now?: () => number;
}

export interface CustomerImportSessionStore {
  create(input: CreateCustomerImportSessionInput): CustomerImportSession;
  get(token: string, businessId: string, userId: string): CustomerImportSession | null;
  delete(token: string): void;
  readonly size: number;
}

/**
 * Short-lived, bounded server-side storage for parsed customer imports.
 * The random token is returned to the client; parsed rows never leave the
 * server until a validated preview is requested. Sessions are scoped to a
 * business and user and are evicted on expiry or when the size limit is hit.
 */
export function createCustomerImportSessionStore(options: CustomerImportSessionStoreOptions = {}): CustomerImportSessionStore {
  const ttlMs = options.ttlMs ?? 15 * 60 * 1_000;
  const maxSessions = Math.max(1, options.maxSessions ?? 10);
  const now = options.now ?? (() => Date.now());
  const sessions = new Map<string, CustomerImportSession>();

  const prune = (): void => {
    const current = now();
    for (const [token, session] of sessions) {
      if (session.expiresAt <= current) sessions.delete(token);
    }
  };

  return {
    create(input) {
      prune();
      while (sessions.size >= maxSessions) {
        const oldest = sessions.keys().next();
        if (oldest.done) break;
        sessions.delete(oldest.value);
      }
      const createdAt = now();
      const token = randomBytes(32).toString("base64url");
      const session: CustomerImportSession = {
        ...input,
        token,
        totalRows: input.rows.length,
        createdAt,
        expiresAt: createdAt + ttlMs,
      };
      sessions.set(token, session);
      return session;
    },
    get(token, businessId, userId) {
      prune();
      const session = sessions.get(token);
      if (!session) return null;
      if (session.businessId !== businessId || session.userId !== userId) return null;
      return session;
    },
    delete(token) {
      sessions.delete(token);
    },
    get size() {
      prune();
      return sessions.size;
    },
  };
}
