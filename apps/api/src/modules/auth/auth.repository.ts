import { createHash } from "node:crypto";
import type { DatabaseClient } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";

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

export interface CreatePasswordResetTokenInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface AuthRepository {
  findUserByEmail(email: string): Promise<AuthUserRecord | null>;
  hasValidWorkspaceInvitation(email: string, token: string): Promise<boolean>;
  findUserById(userId: string): Promise<AuthUserRecord | null>;
  createUser(input: CreateUserInput): Promise<AuthUserRecord>;
  createSession(input: CreateSessionInput): Promise<AuthSessionRecord>;
  findSessionWithUserByTokenHash(tokenHash: string): Promise<SessionWithUserRecord | null>;
  revokeSessionById(sessionId: string, revokedAt: Date): Promise<void>;
  createPasswordResetToken(input: CreatePasswordResetTokenInput): Promise<void>;
  revokePasswordResetToken(tokenHash: string, usedAt: Date): Promise<void>;
  consumePasswordResetTokenAndSetPassword(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<boolean>;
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

function normalizeDate(value: Date | string): Date {
  // postgres.js returns Date instances in production; normalizing also keeps
  // repository records stable when tests execute across isolated JS realms.
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function normalizeUserDates(user: AuthUserRecord): AuthUserRecord {
  return {
    ...user,
    createdAt: normalizeDate(user.createdAt),
    updatedAt: normalizeDate(user.updatedAt),
  };
}

function normalizeSessionDates(session: AuthSessionRecord): AuthSessionRecord {
  return {
    ...session,
    expiresAt: normalizeDate(session.expiresAt),
    createdAt: normalizeDate(session.createdAt),
    revokedAt: session.revokedAt ? normalizeDate(session.revokedAt) : null,
  };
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
    async hasValidWorkspaceInvitation(email, token) {
      const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
      const [invitation] = await sql<{ id: string }[]>`
        SELECT id FROM workspace_invitations
        WHERE token_hash = ${tokenHash}
          AND lower(email) = lower(${email})
          AND accepted_at IS NULL
          AND revoked_at IS NULL
          AND expires_at > now()
        LIMIT 1
      `;
      return Boolean(invitation);
    },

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
      return row ? normalizeUserDates(row) : null;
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
      return row ? normalizeUserDates(row) : null;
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
        return normalizeUserDates(row);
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
        VALUES (${input.userId}, ${input.tokenHash}, ${input.expiresAt.toISOString()})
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
      return normalizeSessionDates(row);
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
          expiresAt: normalizeDate(row.expiresAt),
          createdAt: normalizeDate(row.sessionCreatedAt),
          revokedAt: row.revokedAt ? normalizeDate(row.revokedAt) : null,
        },
        user: {
          id: row.userId,
          email: row.email,
          passwordHash: row.passwordHash,
          fullName: row.fullName,
          isActive: row.isActive,
          createdAt: normalizeDate(row.userCreatedAt),
          updatedAt: normalizeDate(row.userUpdatedAt),
        },
      };
    },

    async revokeSessionById(sessionId, revokedAt) {
      await sql`
        UPDATE sessions
        SET revoked_at = ${revokedAt.toISOString()}
        WHERE id = ${sessionId} AND revoked_at IS NULL
      `;
    },

    async createPasswordResetToken(input) {
      await sql.begin(async (transaction) => {
        // Serialize reset-link issuance for this user, even under concurrent requests.
        await transaction`
          SELECT id FROM users WHERE id = ${input.userId} FOR UPDATE
        `;
        // A fresh request invalidates any older unused links for this user.
        await transaction`
          UPDATE password_reset_tokens
          SET used_at = now()
          WHERE user_id = ${input.userId} AND used_at IS NULL
        `;
        await transaction`
          INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
          VALUES (${input.userId}, ${input.tokenHash}, ${input.expiresAt.toISOString()})
        `;
      });
    },

    async revokePasswordResetToken(tokenHash, usedAt) {
      await sql`
        UPDATE password_reset_tokens
        SET used_at = ${usedAt.toISOString()}
        WHERE token_hash = ${tokenHash} AND used_at IS NULL
      `;
    },

    async consumePasswordResetTokenAndSetPassword(input) {
      return sql.begin(async (transaction) => {
        // Claim the token and change the password in one transaction. Only one
        // concurrent request can claim a given, unexpired token.
        const [claimed] = await transaction<{ userId: string }[]>`
          UPDATE password_reset_tokens
          SET used_at = ${input.now.toISOString()}
          WHERE token_hash = ${input.tokenHash}
            AND used_at IS NULL
            AND expires_at > ${input.now.toISOString()}
          RETURNING user_id AS "userId"
        `;
        if (!claimed) return false;

        await transaction`
          UPDATE users
          SET password_hash = ${input.passwordHash}, updated_at = ${input.now.toISOString()}
          WHERE id = ${claimed.userId}
        `;
        // Password change terminates all current sessions, including the
        // session used to request the reset.
        await transaction`
          UPDATE sessions
          SET revoked_at = ${input.now.toISOString()}
          WHERE user_id = ${claimed.userId} AND revoked_at IS NULL
        `;
        return true;
      });
    },
  };
}
