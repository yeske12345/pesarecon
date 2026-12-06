import { z } from "zod";
import { NOTIFICATION_EVENT_TYPES } from "@ujumu/shared";

const uuid = z.string().uuid();

export const notificationBusinessParams = z.object({ businessId: uuid });

export const notificationDeliveryQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const saveNotificationPreferenceBody = z.object({
  eventType: z.enum(NOTIFICATION_EVENT_TYPES),
  emailEnabled: z.boolean().default(false),
  whatsappEnabled: z.boolean().default(false),
  whatsappRecipientPhone: z.string().trim().max(32).nullable().optional(),
  whatsappConsent: z.boolean().default(false),
  whatsappTemplateName: z.string().trim().max(100).nullable().optional(),
  whatsappTemplateLanguage: z.string().trim().max(20).nullable().optional(),
});

export const whatsappWebhookQuery = z.object({
  "hub.mode": z.string().optional(),
  "hub.verify_token": z.string().optional(),
  "hub.challenge": z.string().optional(),
});
