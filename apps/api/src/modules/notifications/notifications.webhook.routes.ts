import type { DatabaseClient } from "@ujumu/database";
import { ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { UnauthorizedError } from "../auth/auth.errors.js";
import { createPostgresNotificationsRepository } from "./notifications.repository.js";
import { verifyWhatsappSignature } from "./notifications.domain.js";
import { createNotificationsService, type NotificationsService } from "./notifications.service.js";
import { whatsappWebhookQuery } from "./notifications.schemas.js";

export interface NotificationsWebhookRoutesOptions {
  notificationsService?: NotificationsService;
}

/**
 * Meta WhatsApp status webhook. The body parser is scoped to this encapsulated
 * plugin so other JSON routes keep normal parsing. Signatures are verified with
 * WHATSAPP_APP_SECRET before any delivery status is written.
 */
const routes: FastifyPluginAsync<NotificationsWebhookRoutesOptions> = async (app, options = {}) => {
  let service = options.notificationsService;
  const getService = (): NotificationsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    service = createNotificationsService(
      createPostgresNotificationsRepository(app.db as DatabaseClient),
      {
        // The status webhook only updates prior deliveries. It must never
        // become an alternate path for sending messages.
        whatsapp: {
          enabled: false,
          dryRun: true,
          graphApiVersion: app.config.WHATSAPP_GRAPH_API_VERSION,
        },
        transport: null,
      }
    );
    return service;
  };

  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_request, body, done) => {
    done(null, body);
  });

  app.get("/public/webhooks/whatsapp", async (request, reply) => {
    const query = whatsappWebhookQuery.parse(request.query);
    const verifyToken = app.config.WHATSAPP_VERIFY_TOKEN;
    if (!verifyToken || !app.config.WHATSAPP_APP_SECRET) {
      throw new ValidationError("WhatsApp webhooks are not configured.");
    }
    if (
      query["hub.mode"] !== "subscribe" ||
      query["hub.verify_token"] !== verifyToken ||
      !query["hub.challenge"]
    ) {
      throw new UnauthorizedError("Invalid WhatsApp webhook verification request.");
    }
    return reply.type("text/plain").send(query["hub.challenge"]);
  });

  app.post("/public/webhooks/whatsapp", async (request) => {
    const appSecret = app.config.WHATSAPP_APP_SECRET;
    if (!appSecret) throw new ValidationError("WhatsApp webhooks are not configured.");
    const rawBody = Buffer.isBuffer(request.body) ? request.body : Buffer.from(JSON.stringify(request.body ?? {}));
    const signature = request.headers["x-hub-signature-256"];
    if (!verifyWhatsappSignature(appSecret, rawBody, typeof signature === "string" ? signature : undefined)) {
      throw new UnauthorizedError("Invalid WhatsApp webhook signature.");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new ValidationError("Invalid WhatsApp webhook payload.");
    }
    const updated = await getService().handleWhatsappStatuses(payload);
    return { data: { accepted: true, updated } };
  });
};

export default routes;
