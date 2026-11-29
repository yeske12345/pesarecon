import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const env = loadEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" });

describeWithDatabase("business API PostgreSQL integration", () => {
  it("creates businesses and accounts while rejecting cross-workspace ID access", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 3 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    const workspaceIds: string[] = [];
    let businessId: string | undefined;
    const authService: AuthService = {
      async register() { throw new Error("Not used"); }, async login() { throw new Error("Not used"); },
      async authenticateSession(token) {
        const index = token === "owner" ? 0 : token === "outsider" ? 1 : -1;
        if (index < 0 || !userIds[index]) throw new Error("Invalid session");
        return { userId: userIds[index]!, sessionId: `session-${index}` };
      }, async logout() {}, async getCurrentUser() { throw new Error("Not used"); },
    };
    const app = await buildApp({ env, logger: false, database, authService });
    try {
      for (const label of ["owner", "outsider"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${label}-${suffix}@example.test`}, 'test-hash', 'API Integration') RETURNING id`;
        if (!user) throw new Error("Could not create user");
        userIds.push(user.id);
      }
      const workspaceRepo = createPostgresWorkspaceRepository(database);
      const ownerWorkspace = await workspaceRepo.createForUser({ userId: userIds[0]!, name: `API Owner ${suffix}` });
      const outsiderWorkspace = await workspaceRepo.createForUser({ userId: userIds[1]!, name: `API Outsider ${suffix}` });
      workspaceIds.push(ownerWorkspace.id, outsiderWorkspace.id);

      const ownerCookie = `${SESSION_COOKIE_NAME}=owner`;
      const outsiderCookie = `${SESSION_COOKIE_NAME}=outsider`;
      const created = await app.inject({ method: "POST", url: `/api/v1/workspaces/${ownerWorkspace.id}/businesses`, headers: { cookie: ownerCookie }, payload: { name: `API Client ${suffix}` } });
      expect(created.statusCode).toBe(201);
      businessId = created.json().data.business.id;
      expect(created.json().data.business.role).toBe("BUSINESS_ADMIN");

      const account = await app.inject({ method: "POST", url: `/api/v1/businesses/${businessId}/payment-accounts`, headers: { cookie: ownerCookie }, payload: { accountType: "TILL", accountIdentifier: `TILL-${suffix}` } });
      expect(account.statusCode).toBe(201);
      expect(account.json().data.paymentAccount.businessId).toBe(businessId);

      const hiddenBusiness = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}`, headers: { cookie: outsiderCookie } });
      expect(hiddenBusiness.statusCode).toBe(404);
      const hiddenAccounts = await app.inject({ method: "GET", url: `/api/v1/businesses/${businessId}/payment-accounts`, headers: { cookie: outsiderCookie } });
      expect(hiddenAccounts.statusCode).toBe(404);
      const wrongWorkspace = await app.inject({ method: "GET", url: `/api/v1/workspaces/${outsiderWorkspace.id}/businesses`, headers: { cookie: outsiderCookie } });
      expect(wrongWorkspace.statusCode).toBe(200);
      expect(wrongWorkspace.json().data.businesses).toEqual([]);
    } finally {
      if (businessId) await database.sql`DELETE FROM payment_accounts WHERE business_id = ${businessId}`;
      if (businessId) await database.sql`DELETE FROM businesses WHERE id = ${businessId}`;
      for (const id of workspaceIds) await database.sql`DELETE FROM workspaces WHERE id = ${id}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await app.close();
      await database.close();
    }
  });
});
