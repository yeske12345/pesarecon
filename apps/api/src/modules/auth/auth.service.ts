import { ConflictError, ServiceUnavailableError } from "@ujumu/shared";
import type { AuthContext, AuthSessionSummary, PublicUser } from "../../types/auth.js";
import { UnauthorizedError } from "./auth.errors.js";
import type { AuthRepository, AuthUserRecord } from "./auth.repository.js";
import type { LoginBody, RegisterBody } from "./auth.schemas.js";
import { hashPassword, verifyPasswordConstantTime } from "./password.js";
import { generatePasswordResetToken, hashPasswordResetToken } from "./password-reset.js";
import {
  DEFAULT_SESSION_TTL_MS,
  generateSessionToken,
  hashSessionToken,
} from "./session.js";

export interface AuthSessionResult {
  user: PublicUser;
  session: AuthSessionSummary;
  rawToken: string;
  maxAgeSeconds: number;
}

export type PasswordResetEmailSender = (recipient: string, token: string) => Promise<void>;

export interface AuthServiceOptions {
  sessionTtlMs?: number;
  passwordResetTtlMs?: number;
  sendPasswordResetEmail?: PasswordResetEmailSender;
  now?: () => Date;
}

export interface AuthService {
  register(input: RegisterBody): Promise<AuthSessionResult>;
  validateRegistrationInvitation?(email: string, token: string): Promise<boolean>;
  login(input: LoginBody): Promise<AuthSessionResult>;
  authenticateSession(rawToken: string): Promise<AuthContext>;
  logout(sessionId: string): Promise<void>;
  getCurrentUser(userId: string): Promise<PublicUser>;
  requestPasswordReset?(email: string): Promise<void>;
  resetPassword?(input: { token: string; password: string }): Promise<void>;
}

function toPublicUser(user: AuthUserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  };
}

export function createAuthService(
  repository: AuthRepository,
  options: AuthServiceOptions = {}
): AuthService {
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  const passwordResetTtlMs = options.passwordResetTtlMs ?? 30 * 60 * 1_000;
  const now = options.now ?? (() => new Date());

  async function issueSessionForUser(user: AuthUserRecord): Promise<AuthSessionResult> {
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const issuedAt = now();
    const expiresAt = new Date(issuedAt.getTime() + sessionTtlMs);

    const session = await repository.createSession({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    return {
      user: toPublicUser(user),
      session: {
        id: session.id,
        expiresAt: session.expiresAt.toISOString(),
      },
      rawToken,
      maxAgeSeconds: Math.max(0, Math.floor(sessionTtlMs / 1_000)),
    };
  }

  return {
    async validateRegistrationInvitation(email, token) {
      return repository.hasValidWorkspaceInvitation(email.trim().toLowerCase(), token.trim());
    },

    async register(input) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const existing = await repository.findUserByEmail(normalizedEmail);
      if (existing) {
        throw new ConflictError("An account with this email already exists.");
      }

      const passwordHash = await hashPassword(input.password);
      const user = await repository.createUser({
        email: normalizedEmail,
        passwordHash,
        fullName: input.fullName,
      });

      return issueSessionForUser(user);
    },

    async login(input) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const user = await repository.findUserByEmail(normalizedEmail);

      const passwordValid = await verifyPasswordConstantTime(
        input.password,
        user?.passwordHash
      );

      if (!user || !passwordValid || !user.isActive) {
        throw new UnauthorizedError("Invalid email or password.");
      }

      return issueSessionForUser(user);
    },

    async authenticateSession(rawToken) {
      const trimmedToken = rawToken.trim();
      if (!trimmedToken) {
        throw new UnauthorizedError("Authentication required.");
      }

      const tokenHash = hashSessionToken(trimmedToken);
      const record = await repository.findSessionWithUserByTokenHash(tokenHash);

      if (!record) {
        throw new UnauthorizedError("Invalid or expired session.");
      }

      if (record.session.revokedAt !== null) {
        throw new UnauthorizedError("Session has been revoked.");
      }

      if (record.session.expiresAt.getTime() <= now().getTime()) {
        throw new UnauthorizedError("Session has expired.");
      }

      if (!record.user.isActive) {
        throw new UnauthorizedError("Account is inactive.");
      }

      return {
        userId: record.user.id,
        sessionId: record.session.id,
      };
    },

    async logout(sessionId) {
      await repository.revokeSessionById(sessionId, now());
    },

    async getCurrentUser(userId) {
      const user = await repository.findUserById(userId);
      if (!user || !user.isActive) {
        throw new UnauthorizedError("Authentication required.");
      }

      return toPublicUser(user);
    },

    async requestPasswordReset(email) {
      const sendEmail = options.sendPasswordResetEmail;
      // Fail closed before looking up the email so missing mail configuration
      // cannot reveal whether an address belongs to a Ujumu account.
      if (!sendEmail) {
        throw new ServiceUnavailableError("Password recovery is temporarily unavailable.");
      }

      const user = await repository.findUserByEmail(email.trim().toLowerCase());
      if (!user || !user.isActive) return;

      const token = generatePasswordResetToken();
      const tokenHash = hashPasswordResetToken(token);
      await repository.createPasswordResetToken({
        userId: user.id,
        tokenHash,
        expiresAt: new Date(now().getTime() + passwordResetTtlMs),
      });

      try {
        await sendEmail(user.email, token);
      } catch {
        // An undelivered link must not remain usable. The endpoint still returns
        // the same generic response for known and unknown addresses.
        await repository.revokePasswordResetToken(tokenHash, now()).catch(() => undefined);
      }
    },

    async resetPassword(input) {
      const passwordHash = await hashPassword(input.password);
      const accepted = await repository.consumePasswordResetTokenAndSetPassword({
        tokenHash: hashPasswordResetToken(input.token),
        passwordHash,
        now: now(),
      });
      if (!accepted) {
        throw new UnauthorizedError("This reset link is invalid or expired.");
      }
    },
  };
}
