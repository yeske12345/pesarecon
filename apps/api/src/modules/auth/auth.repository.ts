import type { DatabaseClient } from "@pesarecon/database";
import { ConflictError } from "@pesarecon/shared";

export interface AuthUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  revokedAt: Date | null;
}

export interface SessionWithUserRecord {
  session: AuthSessionRecord;
  user: AuthUserRecord;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
}

export interface CreateSessionInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface AuthRepository {
  findUserByEmail(email: string): Promise<AuthUserRecord | null>;
  findUserById(userId: string): Promise<AuthUserRecord | null>;
  createUser(input: CreateUserInput): Promise<AuthUserRecord>;
  createSession(input: CreateSessionInput): Promise<AuthSessionRecord>;
  findSessionWithUserByTokenHash(tokenHash: string): Promise<SessionWithUserRecord | null>;
  revokeSessionById(sessionId: string, revokedAt: Date): Promise<void>;
}

interface JoinedSessionUserRow {
  sessionId: string;
  sessionUserId: string;
  tokenHash: string;
  expiresAt: Date;
  sessionCreatedAt: Date;
  revokedAt: Date | null;
  userId: string;
  email: string;
  passwordHash: string;
  fullName: string;
  isActive: boolean;
  userCreatedAt: Date;
  userUpdatedAt: Date;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export function createPostgresAuthRepository(database: DatabaseClient): AuthRepository {
  const { sql } = database;

  return {
    async findUserByEmail(email) {
      const [row] = await sql<AuthUserRecord[]>`
        SELECT
          id,
          email,
          password_hash AS "passwordHash",
          full_name AS "fullName",
          is_active AS "isActive",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM users
        WHERE lower(email) = lower(${email})
        LIMIT 1
      `;
      return row ?? null;
    },

    async findUserById(userId) {
      const [row] = await sql<AuthUserRecord[]>`
        SELECT
          id,
          email,
          password_hash AS "passwordHash",
          full_name AS "fullName",
          is_active AS "isActive",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM users
        WHERE id = ${userId}
        LIMIT 1
      `;
      return row ?? null;
    },

    async createUser(input) {
      try {
        const [row] = await sql<AuthUserRecord[]>`
          INSERT INTO users (email, password_hash, full_name)
          VALUES (${input.email}, ${input.passwordHash}, ${input.fullName})
          RETURNING
            id,
            email,
            password_hash AS "passwordHash",
            full_name AS "fullName",
            is_active AS "isActive",
            created_at AS "createdAt",
            updated_at AS "updatedAt"
        `;
        if (!row) {
          throw new Error("Failed to insert user record.");
        }
        return row;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError("An account with this email already exists.");
        }
        throw error;
      }
    },

    async createSession(input) {
      const [row] = await sql<AuthSessionRecord[]>`
        INSERT INTO sessions (user_id, token_hash, expires_at)
        VALUES (${input.userId}, ${input.tokenHash}, ${input.expiresAt})
        RETURNING
          id,
          user_id AS "userId",
          token_hash AS "tokenHash",
          expires_at AS "expiresAt",
          created_at AS "createdAt",
          revoked_at AS "revokedAt"
      `;
      if (!row) {
        throw new Error("Failed to insert session record.");
      }
      return row;
    },

    async findSessionWithUserByTokenHash(tokenHash) {
      const [row] = await sql<JoinedSessionUserRow[]>`
        SELECT
          s.id AS "sessionId",
          s.user_id AS "sessionUserId",
          s.token_hash AS "tokenHash",
          s.expires_at AS "expiresAt",
          s.created_at AS "sessionCreatedAt",
          s.revoked_at AS "revokedAt",
          u.id AS "userId",
          u.email AS "email",
          u.password_hash AS "passwordHash",
          u.full_name AS "fullName",
          u.is_active AS "isActive",
          u.created_at AS "userCreatedAt",
          u.updated_at AS "userUpdatedAt"
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ${tokenHash}
        LIMIT 1
      `;

      if (!row) {
        return null;
      }

      return {
        session: {
          id: row.sessionId,
          userId: row.sessionUserId,
          tokenHash: row.tokenHash,
          expiresAt: row.expiresAt,
          createdAt: row.sessionCreatedAt,
          revokedAt: row.revokedAt,
        },
        user: {
          id: row.userId,
          email: row.email,
          passwordHash: row.passwordHash,
          fullName: row.fullName,
          isActive: row.isActive,
          createdAt: row.userCreatedAt,
          updatedAt: row.userUpdatedAt,
        },
      };
    },

    async revokeSessionById(sessionId, revokedAt) {
      await sql`
        UPDATE sessions
        SET revoked_at = ${revokedAt}
        WHERE id = ${sessionId} AND revoked_at IS NULL
      `;
    },
  };
}
