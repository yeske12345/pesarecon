import { createHash, randomBytes, randomUUID } from "node:crypto";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { publicApiRoutes } from "./api-access.routes.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("public API key authentication integration", () => {
  it("requires bearer keys, enforces scopes and business allow-lists, and bounds pagination", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const app = Fastify();
    const suffix = randomUUID();
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let userId: string | undefined;
    try {
      const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email,password_hash,full_name)
        VALUES (${"public-api-" + suffix + "@example.test"},'test-hash','Public API Test') RETURNING id`;
      userId = user!.id;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({
        userId, name: "Public API Workspace " + suffix,
      });
      workspaceId = workspace.id;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({
        userId, workspaceId, name: "Public API Business " + suffix,
        registrationNumber: "API-" + suffix.slice(0,8),
      });
      businessId = business!.id;

      const token = "uj_live_" + randomBytes(32).toString("base64url");
      const hash = createHash("sha256").update(token).digest("hex");
      const [key] = await database.sql<{ id: string }[]>`INSERT INTO api_keys
        (workspace_id,name,key_prefix,last_four,secret_hash,scopes,status,created_by)
        VALUES (${workspaceId},'Integration read key',${token.slice(0,12)},${token.slice(-4)},${hash},
          ${["businesses:read", "customers:read"]}::text[],'ACTIVE',${userId}) RETURNING id`;
      await database.sql`INSERT INTO api_key_businesses (workspace_id,api_key_id,business_id)
        VALUES (${workspaceId},${key!.id},${businessId})`;

      app.decorate("db", database as never);
      app.decorate("config", { PUBLIC_API_RATE_LIMIT_PER_MINUTE: 60 } as never);
      app.setErrorHandler((error, _request, reply) => {
        const typed = error as Error & { statusCode?: number };
        const statusCode = typeof typed.statusCode === "number" ? typed.statusCode : typed.name === "ZodError" ? 400 : 500;
        void reply.status(statusCode).send({ message: typed.message });
      });
      await app.register(publicApiRoutes, { prefix: "/public/v1" });
      await app.ready();

      const expiredToken = "uj_live_" + randomBytes(32).toString("base64url");
      await database.sql`INSERT INTO api_keys
        (workspace_id,name,key_prefix,last_four,secret_hash,scopes,status,expires_at,created_by)
        VALUES (${workspaceId},'Expired API key',${expiredToken.slice(0,12)},${expiredToken.slice(-4)},
          ${createHash("sha256").update(expiredToken).digest("hex")},${["businesses:read", "customers:read"]}::text[],'ACTIVE',now()-interval '1 day',${userId})`;
      const revokedToken = "uj_live_" + randomBytes(32).toString("base64url");
      await database.sql`INSERT INTO api_keys
        (workspace_id,name,key_prefix,last_four,secret_hash,scopes,status,created_by)
        VALUES (${workspaceId},'Revoked API key',${revokedToken.slice(0,12)},${revokedToken.slice(-4)},
          ${createHash("sha256").update(revokedToken).digest("hex")},${["businesses:read", "customers:read"]}::text[],'REVOKED',${userId})`;

      const valid = await app.inject({
        method: "GET",
        url: "/public/v1/businesses/" + businessId,
        headers: { authorization: "Bearer " + token },
      });
      expect(valid.statusCode).toBe(200);
      expect(valid.json().data.business.name).toBe(business!.name);

      const cookieOnly = await app.inject({
        method: "GET",
        url: "/public/v1/businesses/" + businessId,
        headers: { cookie: "ujumu_session=not-a-key" },
      });
      expect(cookieOnly.statusCode).toBe(401);

      const wrongBusiness = await app.inject({
        method: "GET",
        url: "/public/v1/businesses/" + randomUUID(),
        headers: { authorization: "Bearer " + token },
      });
      expect(wrongBusiness.statusCode).toBe(401);

      const insufficientScope = await app.inject({
        method: "GET",
        url: "/public/v1/businesses/" + businessId + "/invoices",
        headers: { authorization: "Bearer " + token },
      });
      expect(insufficientScope.statusCode).toBe(401);

      const expired = await app.inject({
        method: "GET", url: "/public/v1/businesses/" + businessId,
        headers: { authorization: "Bearer " + expiredToken },
      });
      expect(expired.statusCode).toBe(401);
      const revoked = await app.inject({
        method: "GET", url: "/public/v1/businesses/" + businessId,
        headers: { authorization: "Bearer " + revokedToken },
      });
      expect(revoked.statusCode).toBe(401);

      const invalidPagination = await app.inject({
        method: "GET",
        url: "/public/v1/businesses/" + businessId + "/customers?pageSize=101",
        headers: { authorization: "Bearer " + token },
      });
      expect(invalidPagination.statusCode).toBe(400);
    } finally {
      await app.close();
      if (businessId) {
        await database.sql`DELETE FROM api_key_businesses WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM audit_events WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (workspaceId) {
        await database.sql`DELETE FROM api_keys WHERE workspace_id=${workspaceId}`;
        await database.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      }
      if (userId) await database.sql`DELETE FROM users WHERE id=${userId}`;
      await database.close();
    }
  });
});
