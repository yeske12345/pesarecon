import { randomBytes } from "node:crypto";
import type { DatabaseClient } from "@ujumu/database";
import { WEBHOOK_EVENT_TYPES, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { encryptWebhookSecret, validateWebhookUrl } from "./webhook-security.js";

const uuid = z.string().uuid();
const p = z.object({ businessId: uuid });
const ep = z.object({ businessId: uuid, endpointId: uuid });
const createBody = z.object({
  url: z.string().trim().url().max(2000),
  description: z.string().trim().max(200).optional(),
  events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1).max(WEBHOOK_EVENT_TYPES.length),
}).strict();
const activeBody = z.object({ isActive: z.boolean() }).strict();

export const webhookEndpointRoutes: FastifyPluginAsync<{ authService?: AuthService }> = async (app, opts) => {
  const auth = opts.authService ? createAuthenticateHook(() => opts.authService!) : createAuthenticateHook();
  const db = (): DatabaseClient => {
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    return app.db as DatabaseClient;
  };
  async function canManage(businessId: string, userId: string): Promise<boolean> {
    const [row] = await db().sql`SELECT 1 FROM businesses b
      JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=${userId}
      LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=${userId}
      WHERE b.id=${businessId} AND b.is_active=true
      AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) LIMIT 1`;
    return Boolean(row);
  }
  app.get("/businesses/:businessId/webhook-endpoints", { preHandler: [auth] }, async (req) => {
    if (!req.auth) throw new UnauthorizedError();
    const { businessId } = p.parse(req.params);
    if (!(await canManage(businessId, req.auth.userId))) throw new UnauthorizedError("Business access denied.");
    const endpoints = await db().sql`SELECT id,url,description,events,is_active AS "isActive",
      created_at AS "createdAt",updated_at AS "updatedAt"
      FROM webhook_endpoints WHERE business_id=${businessId}
      ORDER BY created_at DESC,id LIMIT 100`;
    return { data: { endpoints } };
  });
  app.post("/businesses/:businessId/webhook-endpoints", { preHandler: [auth] }, async (req, reply) => {
    if (!req.auth) throw new UnauthorizedError();
    const { businessId } = p.parse(req.params);
    const body = createBody.parse(req.body);
    if (!(await canManage(businessId, req.auth.userId))) throw new UnauthorizedError("Business access denied.");
    if (!app.config.DATA_ENCRYPTION_KEY) throw new ServiceUnavailableError("Configure DATA_ENCRYPTION_KEY before creating webhook endpoints.");
    const url = await validateWebhookUrl(body.url, {
      allowLocalhost: app.config.NODE_ENV !== "production" && app.config.WEBHOOK_ALLOW_LOCALHOST,
    });
    const secret = "whsec_" + randomBytes(32).toString("base64url");
    const [endpoint] = await db().sql`INSERT INTO webhook_endpoints
      (business_id,url,description,secret_encrypted,events,created_by)
      VALUES (${businessId},${url},${body.description ?? null},
        ${encryptWebhookSecret(secret,app.config.DATA_ENCRYPTION_KEY)},${body.events}::text[],${req.auth.userId})
      RETURNING id,url,description,events,is_active AS "isActive",created_at AS "createdAt"`;
    if (!endpoint) throw new Error("Webhook endpoint insert returned no row.");
    await db().sql`INSERT INTO audit_events
      (business_id,actor_user_id,action,entity_type,entity_id,after_data)
      VALUES (${businessId},${req.auth.userId},'WEBHOOK_ENDPOINT_CREATED','WEBHOOK_ENDPOINT',${endpoint.id},
        ${JSON.stringify({url,events:body.events})}::jsonb)`;
    return reply.status(201).send({ data: {
      endpoint, signingSecret: secret,
      warning: "Copy this signing secret now. It cannot be retrieved again.",
    }});
  });
  app.patch("/businesses/:businessId/webhook-endpoints/:endpointId", { preHandler: [auth] }, async (req) => {
    if (!req.auth) throw new UnauthorizedError();
    const { businessId, endpointId } = ep.parse(req.params);
    const body = activeBody.parse(req.body);
    if (!(await canManage(businessId, req.auth.userId))) throw new UnauthorizedError("Business access denied.");
    const rows = await db().sql`UPDATE webhook_endpoints SET is_active=${body.isActive},updated_at=now()
      WHERE business_id=${businessId} AND id=${endpointId}
      RETURNING id,is_active AS "isActive"`;
    if (!rows.length) throw new ValidationError("Webhook endpoint not found for this business.");
    return { data: { endpoint: rows[0] } };
  });
  app.delete("/businesses/:businessId/webhook-endpoints/:endpointId", { preHandler: [auth] }, async (req) => {
    if (!req.auth) throw new UnauthorizedError();
    const { businessId, endpointId } = ep.parse(req.params);
    if (!(await canManage(businessId, req.auth.userId))) throw new UnauthorizedError("Business access denied.");
    const rows = await db().sql`DELETE FROM webhook_endpoints WHERE business_id=${businessId}
      AND id=${endpointId} RETURNING id`;
    if (!rows.length) throw new ValidationError("Webhook endpoint not found for this business.");
    return { data: { deleted: true } };
  });
};
