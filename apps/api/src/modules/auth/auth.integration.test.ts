import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresAuthRepository } from "./auth.repository.js";
import { createAuthService } from "./auth.service.js";
import { hashSessionToken } from "./session.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("authentication PostgreSQL integration", () => {
  it("persists password hashes and hashed sessions, then revokes the session", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");

    const database = createDatabase({ url: databaseUrl, maxConnections: 2 });
    const repository = createPostgresAuthRepository(database);
    const service = createAuthService(repository);
    const email = `auth-${randomUUID()}@example.test`;
    let userId: string | undefined;

    try {
      const registration = await service.register({
        email,
        password: "IntegrationPassword!123",
        fullName: "Authentication Integration",
      });
      userId = registration.user.id;

      const storedUser = await repository.findUserByEmail(email);
      expect(storedUser?.passwordHash.startsWith("scrypt$")).toBe(true);
      expect(storedUser?.passwordHash).not.toContain("IntegrationPassword!123");

      const storedSession = await repository.findSessionWithUserByTokenHash(
        hashSessionToken(registration.rawToken)
      );
      expect(storedSession?.session.userId).toBe(userId);
      expect(storedSession?.session.tokenHash).not.toBe(registration.rawToken);

      const authenticated = await service.authenticateSession(registration.rawToken);
      expect(authenticated.userId).toBe(userId);

      await service.logout(registration.session.id);
      await expect(service.authenticateSession(registration.rawToken)).rejects.toThrow(
        "Session has been revoked."
      );
    } finally {
      if (userId) await database.sql`DELETE FROM users WHERE id = ${userId}`;
      await database.close();
    }
  });
});
