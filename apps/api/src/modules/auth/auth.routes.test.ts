import { randomUUID } from "node:crypto";
import type { DatabaseClient } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import { authenticate, createAuthenticateHook } from "../../plugins/authenticate.js";
import {
  createPostgresAuthRepository,
  type AuthRepository,
  type AuthSessionRecord,
  type AuthUserRecord,
} from "./auth.repository.js";
import { createAuthService } from "./auth.service.js";
import { SESSION_COOKIE_NAME } from "./cookies.js";
import { hashSessionToken } from "./session.js";

const testEnv = loadEnv({
  NODE_ENV: "test",
  APP_NAME: "Ujumu",
  APP_VERSION: "0.1.0",
  LOG_LEVEL: "silent",
});

interface InMemoryPasswordResetToken {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

interface InMemoryAuthStore {
  users: AuthUserRecord[];
  sessions: AuthSessionRecord[];
  passwordResetTokens: InMemoryPasswordResetToken[];
  repository: AuthRepository;
}

function createInMemoryAuthStore(now: () => Date = () => new Date()): InMemoryAuthStore {
  const users: AuthUserRecord[] = [];
  const sessions: AuthSessionRecord[] = [];
  const passwordResetTokens: InMemoryPasswordResetToken[] = [];

  const repository: AuthRepository = {
    async findUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      return users.find((u) => u.email.toLowerCase() === normalized) ?? null;
    },

    async hasValidWorkspaceInvitation(email, token) {
      return email.trim().toLowerCase() === "invited@ujumu.test" && token === "valid-invitation-token-12345678901234567890";
    },

    async findUserById(userId) {
      return users.find((u) => u.id === userId) ?? null;
    },

    async createUser(input) {
      if (users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
        throw new ConflictError("An account with this email already exists.");
      }

      const timestamp = now();
      const user: AuthUserRecord = {
        id: randomUUID(),
        email: input.email,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        isActive: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      users.push(user);
      return user;
    },

    async createSession(input) {
      const session: AuthSessionRecord = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        createdAt: now(),
        revokedAt: null,
      };
      sessions.push(session);
      return session;
    },

    async findSessionWithUserByTokenHash(tokenHash) {
      const session = sessions.find((s) => s.tokenHash === tokenHash);
      if (!session) return null;
      const user = users.find((u) => u.id === session.userId);
      if (!user) return null;
      return { session, user };
    },

    async revokeSessionById(sessionId, revokedAt) {
      const session = sessions.find((s) => s.id === sessionId);
      if (session && session.revokedAt === null) {
        session.revokedAt = revokedAt;
      }
    },

    async createPasswordResetToken(input) {
      for (const token of passwordResetTokens) {
        if (token.userId === input.userId && token.usedAt === null) token.usedAt = now();
      }
      passwordResetTokens.push({ ...input, usedAt: null });
    },

    async revokePasswordResetToken(tokenHash, usedAt) {
      const token = passwordResetTokens.find((entry) => entry.tokenHash === tokenHash && entry.usedAt === null);
      if (token) token.usedAt = usedAt;
    },

    async consumePasswordResetTokenAndSetPassword(input) {
      const token = passwordResetTokens.find((entry) =>
        entry.tokenHash === input.tokenHash && entry.usedAt === null && entry.expiresAt.getTime() > input.now.getTime()
      );
      if (!token) return false;
      token.usedAt = input.now;
      const user = users.find((entry) => entry.id === token.userId);
      if (!user) return false;
      user.passwordHash = input.passwordHash;
      user.updatedAt = input.now;
      for (const session of sessions) {
        if (session.userId === user.id && session.revokedAt === null) session.revokedAt = input.now;
      }
      return true;
    },
  };

  return { users, sessions, passwordResetTokens, repository };
}

function extractSessionCookiePair(setCookieHeader: string | string[] | undefined): {
  rawHeader: string;
  cookiePair: string;
  rawToken: string;
} {
  const rawHeader = Array.isArray(setCookieHeader)
    ? setCookieHeader[0] ?? ""
    : setCookieHeader ?? "";
  const cookiePair = rawHeader.split(";")[0] ?? "";
  const rawToken = decodeURIComponent(
    cookiePair.slice(`${SESSION_COOKIE_NAME}=`.length)
  );
  return { rawHeader, cookiePair, rawToken };
}

async function createAuthTestApp(options?: {
  now?: () => Date;
  sessionTtlMs?: number;
  env?: ReturnType<typeof loadEnv>;
}) {
  let currentTime = new Date("2026-11-28T10:00:00.000Z");
  const now = options?.now ?? (() => currentTime);
  const store = createInMemoryAuthStore(now);
  const sentPasswordResetEmails: Array<{ email: string; token: string }> = [];
  const authService = createAuthService(store.repository, {
    now,
    sessionTtlMs: options?.sessionTtlMs,
    sendPasswordResetEmail: async (email, token) => {
      sentPasswordResetEmails.push({ email, token });
    },
  });

  const app = await buildApp({
    env: options?.env ?? testEnv,
    logger: false,
    authService,
  });

  // Sample protected route verifying the shared `request.auth` contract.
  app.get(
    "/api/v1/protected-sample",
    { preHandler: [createAuthenticateHook(() => authService)] },
    async (request) => {
      return { data: { auth: request.auth } };
    }
  );

  return {
    app,
    store,
    authService,
    sentPasswordResetEmails,
    advanceTimeMs(ms: number) {
      currentTime = new Date(currentTime.getTime() + ms);
    },
  };
}

describe("auth routes and authenticate preHandler", () => {
  it("registers a user, hashes password and session token, and sets an HttpOnly cookie", async () => {
    const { app, store } = await createAuthTestApp();
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "Accountant@Ujumu.test",
          password: "StrongPassword!123",
          fullName: "Jane Wanjiku",
        },
      });

      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.data.user).toMatchObject({
        email: "accountant@ujumu.test",
        fullName: "Jane Wanjiku",
        isActive: true,
      });
      expect(body.data.user.passwordHash).toBeUndefined();
      expect(body.data.session.id).toBeTypeOf("string");

      const { rawHeader, rawToken } = extractSessionCookiePair(
        response.headers["set-cookie"]
      );
      expect(rawHeader).toContain(`${SESSION_COOKIE_NAME}=`);
      expect(rawHeader).toContain("HttpOnly");
      expect(rawHeader).toContain("SameSite=Lax");
      expect(rawHeader).toContain("Path=/");
      expect(rawHeader).not.toContain("Secure");
      expect(rawToken.length).toBeGreaterThanOrEqual(40);

      // Database records never store plaintext password or raw session token.
      expect(store.users).toHaveLength(1);
      expect(store.users[0]?.passwordHash).toMatch(/^scrypt\$/);
      expect(store.users[0]?.passwordHash).not.toContain("StrongPassword!123");

      expect(store.sessions).toHaveLength(1);
      expect(store.sessions[0]?.tokenHash).toBe(hashSessionToken(rawToken));
      expect(store.sessions[0]?.tokenHash).not.toBe(rawToken);
    } finally {
      await app.close();
    }
  });

  it("requires a valid email-bound invitation before production registration", async () => {
    const prodEnv = loadEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://ujumu:ujumu@localhost:5432/ujumu",
      LOG_LEVEL: "silent",
    });
    const { app, store } = await createAuthTestApp({ env: prodEnv });
    try {
      const basePayload = {
        email: "invited@ujumu.test",
        password: "StrongPassword!123",
        fullName: "Invited Accountant",
      };
      const withoutInvitation = await app.inject({ method: "POST", url: "/api/v1/auth/register", payload: basePayload });
      expect(withoutInvitation.statusCode).toBe(403);
      expect(store.users).toHaveLength(0);

      const wrongEmail = await app.inject({ method: "POST", url: "/api/v1/auth/register", payload: { ...basePayload, email: "other@ujumu.test", invitationToken: "valid-invitation-token-12345678901234567890" } });
      expect(wrongEmail.statusCode).toBe(403);
      expect(store.users).toHaveLength(0);

      const validInvitation = await app.inject({ method: "POST", url: "/api/v1/auth/register", payload: { ...basePayload, invitationToken: "valid-invitation-token-12345678901234567890" } });
      expect(validInvitation.statusCode).toBe(201);
      expect(validInvitation.headers["set-cookie"]).toContain("; Secure");
      expect(store.users).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("rejects cross-origin authentication requests", async () => {
    const { app } = await createAuthTestApp();
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        headers: {
          origin: "https://attacker.example",
          "sec-fetch-site": "cross-site",
        },
        payload: {
          email: "csrf@ujumu.test",
          password: "StrongPassword!123",
          fullName: "CSRF Test",
        },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    } finally {
      await app.close();
    }
  });

  it("rate limits repeated registration attempts and returns Retry-After", async () => {
    const { app } = await createAuthTestApp();
    try {
      let lastResponse;
      for (let attempt = 0; attempt < 11; attempt += 1) {
        lastResponse = await app.inject({
          method: "POST",
          url: "/api/v1/auth/register",
          headers: { "x-forwarded-for": `198.51.100.${attempt + 1}` },
          payload: {
            email: "rate-limit@ujumu.test",
            password: "StrongPassword!123",
            fullName: "Rate Limit Test",
          },
        });
      }

      expect(lastResponse?.statusCode).toBe(429);
      expect(lastResponse?.json().error.code).toBe("RATE_LIMITED");
      expect(lastResponse?.headers["retry-after"]).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it("rejects duplicate email registration with 409 CONFLICT", async () => {
    const { app } = await createAuthTestApp();
    try {
      const first = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "dup@ujumu.test",
          password: "StrongPassword!123",
          fullName: "First User",
        },
      });
      expect(first.statusCode).toBe(201);

      const second = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "DUP@ujumu.test",
          password: "AnotherPassword!123",
          fullName: "Second User",
        },
      });
      expect(second.statusCode).toBe(409);
      expect(second.json().error.code).toBe("CONFLICT");
    } finally {
      await app.close();
    }
  });

  it("validates register and login payloads with 400 VALIDATION_ERROR", async () => {
    const { app } = await createAuthTestApp();
    try {
      const badRegister = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "not-an-email",
          password: "short",
          fullName: "A",
        },
      });

      expect(badRegister.statusCode).toBe(400);
      expect(badRegister.json().error.code).toBe("VALIDATION_ERROR");
      expect(badRegister.json().error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: "email" }),
          expect.objectContaining({ path: "password" }),
          expect.objectContaining({ path: "fullName" }),
        ])
      );

      const badLogin = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "bad",
          password: "",
        },
      });

      expect(badLogin.statusCode).toBe(400);
      expect(badLogin.json().error.code).toBe("VALIDATION_ERROR");
    } finally {
      await app.close();
    }
  });

  it("logs in with valid credentials and rejects invalid credentials or inactive accounts", async () => {
    const { app, store } = await createAuthTestApp();
    try {
      await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "cpa@ujumu.test",
          password: "ValidPassword!99",
          fullName: "Samuel Kiprop",
        },
      });

      const wrongPassword = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "cpa@ujumu.test",
          password: "WrongPassword!99",
        },
      });
      expect(wrongPassword.statusCode).toBe(401);
      expect(wrongPassword.json().error.code).toBe("UNAUTHORIZED");
      expect(wrongPassword.headers["set-cookie"]).toBeUndefined();

      const unknownEmail = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "nobody@ujumu.test",
          password: "ValidPassword!99",
        },
      });
      expect(unknownEmail.statusCode).toBe(401);
      expect(unknownEmail.json().error.code).toBe("UNAUTHORIZED");

      const validLogin = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "CPA@ujumu.test",
          password: "ValidPassword!99",
        },
      });
      expect(validLogin.statusCode).toBe(200);
      expect(validLogin.json().data.user.email).toBe("cpa@ujumu.test");
      expect(validLogin.headers["set-cookie"]).toBeDefined();

      // Inactive account must be rejected.
      store.users[0]!.isActive = false;
      const inactiveLogin = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: {
          email: "cpa@ujumu.test",
          password: "ValidPassword!99",
        },
      });
      expect(inactiveLogin.statusCode).toBe(401);
      expect(inactiveLogin.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
    }
  });

  it("returns current user on GET /me and populates request.auth on protected routes", async () => {
    const { app, store } = await createAuthTestApp();
    try {
      const reg = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "me@ujumu.test",
          password: "ValidPassword!99",
          fullName: "Grace Muthoni",
        },
      });
      const { cookiePair } = extractSessionCookiePair(reg.headers["set-cookie"]);

      const me = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { cookie: cookiePair },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toEqual({
        data: {
          user: {
            id: store.users[0]!.id,
            email: "me@ujumu.test",
            fullName: "Grace Muthoni",
            isActive: true,
            createdAt: store.users[0]!.createdAt.toISOString(),
          },
        },
      });

      const protectedRes = await app.inject({
        method: "GET",
        url: "/api/v1/protected-sample",
        headers: { cookie: cookiePair },
      });
      expect(protectedRes.statusCode).toBe(200);
      expect(protectedRes.json()).toEqual({
        data: {
          auth: {
            userId: store.users[0]!.id,
            sessionId: store.sessions[0]!.id,
          },
        },
      });
    } finally {
      await app.close();
    }
  });

  it("rejects unauthenticated requests and expired sessions", async () => {
    const { app, advanceTimeMs } = await createAuthTestApp({
      sessionTtlMs: 60_000, // 1 minute
    });
    try {
      const noCookie = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
      });
      expect(noCookie.statusCode).toBe(401);
      expect(noCookie.json().error.code).toBe("UNAUTHORIZED");

      const bogusCookie = await app.inject({
        method: "GET",
        url: "/api/v1/protected-sample",
        headers: { cookie: `${SESSION_COOKIE_NAME}=forged-token-value` },
      });
      expect(bogusCookie.statusCode).toBe(401);
      expect(bogusCookie.json().error.code).toBe("UNAUTHORIZED");

      const reg = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "expiry@ujumu.test",
          password: "ValidPassword!99",
          fullName: "Expiry Test",
        },
      });
      const { cookiePair } = extractSessionCookiePair(reg.headers["set-cookie"]);

      const beforeExpiry = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { cookie: cookiePair },
      });
      expect(beforeExpiry.statusCode).toBe(200);

      advanceTimeMs(60_001);

      const afterExpiry = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { cookie: cookiePair },
      });
      expect(afterExpiry.statusCode).toBe(401);
      expect(afterExpiry.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
    }
  });

  it("revokes sessions and clears cookie on logout", async () => {
    const { app, store } = await createAuthTestApp();
    try {
      const reg = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "logout@ujumu.test",
          password: "ValidPassword!99",
          fullName: "Logout Test",
        },
      });
      const { cookiePair } = extractSessionCookiePair(reg.headers["set-cookie"]);

      const unauthLogout = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
      });
      expect(unauthLogout.statusCode).toBe(401);

      const logout = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers: { cookie: cookiePair },
      });
      expect(logout.statusCode).toBe(200);
      expect(logout.json()).toEqual({ data: { loggedOut: true } });

      const clearCookieHeader = String(logout.headers["set-cookie"]);
      expect(clearCookieHeader).toContain(`${SESSION_COOKIE_NAME}=;`);
      expect(clearCookieHeader).toContain("Max-Age=0");
      expect(clearCookieHeader).toContain("HttpOnly");
      expect(store.sessions[0]?.revokedAt).not.toBeNull();

      // Reusing the revoked session cookie fails.
      const afterLogoutMe = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { cookie: cookiePair },
      });
      expect(afterLogoutMe.statusCode).toBe(401);
      expect(afterLogoutMe.json().error.code).toBe("UNAUTHORIZED");
    } finally {
      await app.close();
    }
  });

  it("sends a one-time reset link, changes the password, and revokes every active session", async () => {
    const { app, store, sentPasswordResetEmails } = await createAuthTestApp();
    try {
      const registration = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "reset-me@ujumu.test",
          password: "OriginalPassword!99",
          fullName: "Reset Account",
        },
      });
      expect(registration.statusCode).toBe(201);
      const { cookiePair } = extractSessionCookiePair(registration.headers["set-cookie"]);

      const requested = await app.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password",
        payload: { email: "RESET-ME@ujumu.test" },
      });
      expect(requested.statusCode).toBe(200);
      expect(requested.json().data.message).toContain("If an account exists");
      expect(sentPasswordResetEmails).toHaveLength(1);
      expect(sentPasswordResetEmails[0]?.email).toBe("reset-me@ujumu.test");
      const rawToken = sentPasswordResetEmails[0]!.token;
      expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(store.passwordResetTokens[0]?.tokenHash).not.toBe(rawToken);

      const changed = await app.inject({
        method: "POST",
        url: "/api/v1/auth/reset-password",
        payload: { token: rawToken, password: "NewSecurePassword!88" },
      });
      expect(changed.statusCode).toBe(200);
      expect(changed.json().data.reset).toBe(true);
      expect(store.passwordResetTokens[0]?.usedAt).not.toBeNull();
      expect(store.sessions[0]?.revokedAt).not.toBeNull();

      const oldSession = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { cookie: cookiePair },
      });
      expect(oldSession.statusCode).toBe(401);

      const oldPassword = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { email: "reset-me@ujumu.test", password: "OriginalPassword!99" },
      });
      expect(oldPassword.statusCode).toBe(401);

      const newPassword = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { email: "reset-me@ujumu.test", password: "NewSecurePassword!88" },
      });
      expect(newPassword.statusCode).toBe(200);

      const replay = await app.inject({
        method: "POST",
        url: "/api/v1/auth/reset-password",
        payload: { token: rawToken, password: "AnotherPassword!88" },
      });
      expect(replay.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it("returns the same forgot-password response for an unknown email and expires old links", async () => {
    const { app, store, sentPasswordResetEmails, advanceTimeMs } = await createAuthTestApp();
    try {
      const unknown = await app.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password",
        payload: { email: "unknown@ujumu.test" },
      });
      expect(unknown.statusCode).toBe(200);
      expect(unknown.json().data.message).toContain("If an account exists");
      expect(sentPasswordResetEmails).toHaveLength(0);

      await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "expires@ujumu.test",
          password: "OriginalPassword!99",
          fullName: "Expiry Account",
        },
      });
      await app.inject({
        method: "POST",
        url: "/api/v1/auth/forgot-password",
        payload: { email: "expires@ujumu.test" },
      });
      const token = sentPasswordResetEmails[0]?.token;
      expect(token).toBeTypeOf("string");

      advanceTimeMs(31 * 60 * 1_000);
      const expired = await app.inject({
        method: "POST",
        url: "/api/v1/auth/reset-password",
        payload: { token, password: "NewSecurePassword!88" },
      });
      expect(expired.statusCode).toBe(401);
      expect(store.passwordResetTokens[0]?.usedAt).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("marks cookies as Secure in production", async () => {
    const prodEnv = loadEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://ujumu:ujumu@localhost:5432/ujumu",
      LOG_LEVEL: "silent",
    });

    const { app } = await createAuthTestApp({ env: prodEnv });
    try {
      const reg = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        payload: {
          email: "invited@ujumu.test",
          password: "ValidPassword!99",
          fullName: "Prod Cookie",
          invitationToken: "valid-invitation-token-12345678901234567890",
        },
      });
      expect(reg.statusCode).toBe(201);
      expect(String(reg.headers["set-cookie"])).toContain("; Secure");

      const { cookiePair } = extractSessionCookiePair(reg.headers["set-cookie"]);
      const logout = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers: { cookie: cookiePair },
      });
      expect(logout.statusCode).toBe(200);
      expect(String(logout.headers["set-cookie"])).toContain("; Secure");
    } finally {
      await app.close();
    }
  });

  it("returns 503 when default authenticate preHandler runs without database", async () => {
    const app = await buildApp({ env: testEnv, database: null, logger: false });
    app.get("/api/v1/needs-db", { preHandler: [authenticate] }, async () => ({
      data: { ok: true },
    }));

    try {
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/needs-db",
        headers: { cookie: `${SESSION_COOKIE_NAME}=some-token` },
      });
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe("SERVICE_UNAVAILABLE");
    } finally {
      await app.close();
    }
  });

  it("maps PostgreSQL unique violation (23505) to ConflictError in Postgres repository", async () => {
    const fakeSql = (async () => {
      const pgError = new Error("duplicate key value violates unique constraint");
      (pgError as Error & { code?: string }).code = "23505";
      throw pgError;
    }) as unknown as DatabaseClient["sql"];

    const repo = createPostgresAuthRepository({
      db: {} as DatabaseClient["db"],
      sql: fakeSql,
      checkHealth: async () => ({ ok: true, latencyMs: 1 }),
      close: async () => {},
    });

    await expect(
      repo.createUser({
        email: "race@ujumu.test",
        passwordHash: "scrypt$...",
        fullName: "Race Condition",
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
