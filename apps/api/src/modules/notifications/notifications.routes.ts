import type { DatabaseClient } from "@ujumu/database";
import { ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresNotificationsRepository } from "./notifications.repository.js";
import {
  notificationBusinessParams,
  notificationDeliveryQuery,
  saveNotificationPreferenceBody,
} from "./notifications.schemas.js";
import {
  createNotificationsService,
  type NotificationDeliveryRecord,
  type NotificationPreferenceRecord,
  type NotificationsService,
} from "./notifications.service.js";
import { createWhatsappCloudTransport } from "./notifications.whatsapp.js";

export interface NotificationsRoutesOptions {
  authService?: AuthService;
  notificationsService?: NotificationsService;
}

function preferenceJson(record: NotificationPreferenceRecord) {
  return {
    ...record,
    whatsappConsentAt: record.whatsappConsentAt ? record.whatsappConsentAt.toISOString() : null,
    updatedAt: record.updatedAt ? record.updatedAt.toISOString() : null,
  };
}

function deliveryJson(record: NotificationDeliveryRecord) {
  return { ...record, createdAt: record.createdAt.toISOString() };
}

const routes: FastifyPluginAsync<NotificationsRoutesOptions> = async (app, options = {}) => {
  let service = options.notificationsService;
  const getService = (): NotificationsService => {
    if (service) return service;
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    const whatsapp = {
      enabled: app.config.WHATSAPP_CLOUD_ENABLED,
      dryRun: app.config.WHATSAPP_DRY_RUN,
      accessToken: app.config.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: app.config.WHATSAPP_PHONE_NUMBER_ID,
      graphApiVersion: app.config.WHATSAPP_GRAPH_API_VERSION,
    };
    service = createNotificationsService(
      createPostgresNotificationsRepository(app.db as DatabaseClient),
      {
        whatsapp,
        transport:
          whatsapp.enabled && !whatsapp.dryRun && whatsapp.accessToken && whatsapp.phoneNumberId
            ? createWhatsappCloudTransport()
            : null,
        logger: app.log,
      }
    );
    return service;
  };
  const authenticate = options.authService
    ? createAuthenticateHook(() => options.authService!)
    : createAuthenticateHook();

  app.get("/businesses/:businessId/notification-status", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(notificationBusinessParams, request.params);
    // Reuse the repository-backed access check before revealing non-secret
    // capability flags for this business.
    await getService().listPreferences(businessId, request.auth.userId);
    const senderConfigured = Boolean(
      app.config.WHATSAPP_CLOUD_ENABLED &&
      app.config.WHATSAPP_ACCESS_TOKEN &&
      app.config.WHATSAPP_PHONE_NUMBER_ID
    );
    return {
      data: {
        whatsapp: {
          enabled: app.config.WHATSAPP_CLOUD_ENABLED,
          dryRun: app.config.WHATSAPP_DRY_RUN,
          senderConfigured,
          sendingAvailable: senderConfigured && !app.config.WHATSAPP_DRY_RUN,
          graphApiVersion: app.config.WHATSAPP_GRAPH_API_VERSION,
        },
        email: { configured: false },
      },
    };
  });

  app.get("/businesses/:businessId/notification-preferences", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(notificationBusinessParams, request.params);
    const preferences = await getService().listPreferences(businessId, request.auth.userId);
    return { data: { preferences: preferences.map(preferenceJson) } };
  });

  app.put("/businesses/:businessId/notification-preferences", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(notificationBusinessParams, request.params);
    const body = parseBody(saveNotificationPreferenceBody, request.body);
    const saved = await getService().savePreference({
      businessId,
      userId: request.auth.userId,
      eventType: body.eventType,
      emailEnabled: body.emailEnabled,
      whatsappEnabled: body.whatsappEnabled,
      whatsappRecipientPhone: body.whatsappRecipientPhone ?? null,
      whatsappConsent: body.whatsappConsent,
      whatsappTemplateName: body.whatsappTemplateName ?? null,
      whatsappTemplateLanguage: body.whatsappTemplateLanguage ?? null,
    });
    return { data: { preference: preferenceJson(saved) } };
  });

  app.get("/businesses/:businessId/notification-deliveries", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = parseParams(notificationBusinessParams, request.params);
    const query = parseQuery(notificationDeliveryQuery, request.query);
    const deliveries = await getService().listDeliveries(businessId, request.auth.userId, query.limit);
    return { data: { deliveries: deliveries.map(deliveryJson) } };
  });
};

export default routes;
