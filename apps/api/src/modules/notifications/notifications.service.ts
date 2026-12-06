import type {
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationEventType,
} from "@ujumu/shared";
import { NotFoundError, ValidationError } from "@ujumu/shared";
import {
  decideNotifications,
  mapWhatsappStatus,
  maskPhone,
  normalizeWhatsappPhone,
  whatsappTemplatePayload,
  type WhatsappCredentials,
} from "./notifications.domain.js";

export interface NotificationPreferenceRecord {
  eventType: NotificationEventType;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappRecipientPhone: string | null;
  whatsappConsentAt: Date | null;
  whatsappTemplateName: string | null;
  whatsappTemplateLanguage: string | null;
  updatedAt: Date | null;
}

export interface NotificationDeliveryRecord {
  id: string;
  eventType: NotificationEventType;
  channel: NotificationChannel;
  status: NotificationDeliveryStatus;
  recipientMasked: string | null;
  providerStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  createdAt: Date;
}

export interface SavePreferenceInput {
  businessId: string;
  userId: string;
  eventType: NotificationEventType;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappRecipientPhone: string | null;
  whatsappConsent: boolean;
  whatsappTemplateName: string | null;
  whatsappTemplateLanguage: string | null;
}

export interface DispatchNotificationInput {
  businessId: string;
  eventType: NotificationEventType;
  actorUserId?: string | null;
  payloadSummary: Record<string, unknown>;
  parameters: string[];
}

export interface WhatsappTransport {
  send(input: {
    accessToken: string;
    phoneNumberId: string;
    graphApiVersion: string;
    payload: ReturnType<typeof whatsappTemplatePayload>;
  }): Promise<{ providerMessageId: string | null }>;
}

export interface NotificationsRepository {
  listPreferences(businessId: string, userId: string): Promise<NotificationPreferenceRecord[] | null>;
  findPreference(businessId: string, eventType: NotificationEventType): Promise<NotificationPreferenceRecord | null>;
  savePreference(input: SavePreferenceInput): Promise<NotificationPreferenceRecord | null>;
  listDeliveries(businessId: string, userId: string, limit: number): Promise<NotificationDeliveryRecord[] | null>;
  createDelivery(input: {
    businessId: string;
    eventType: NotificationEventType;
    channel: NotificationChannel;
    status: NotificationDeliveryStatus;
    recipientMasked: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    payloadSummary: Record<string, unknown>;
    createdBy: string | null;
    attempts: number;
  }): Promise<string>;
  setProviderMessageId(deliveryId: string, providerMessageId: string): Promise<void>;
  updateStatusByProviderMessageId(input: {
    providerMessageId: string;
    status: NotificationDeliveryStatus;
    providerStatus: string;
    errorCode: string | null;
    errorMessage: string | null;
  }): Promise<boolean>;
}

export interface NotificationsService {
  listPreferences(businessId: string, userId: string): Promise<NotificationPreferenceRecord[]>;
  savePreference(input: SavePreferenceInput): Promise<NotificationPreferenceRecord>;
  listDeliveries(businessId: string, userId: string, limit?: number): Promise<NotificationDeliveryRecord[]>;
  dispatch(input: DispatchNotificationInput): Promise<void>;
  handleWhatsappStatuses(payload: unknown): Promise<number>;
}

export interface NotificationsServiceOptions {
  whatsapp: WhatsappCredentials;
  transport?: WhatsappTransport | null;
  logger?: { warn: (context: object, message: string) => void } | null;
}

const ALL_EVENTS: NotificationEventType[] = [
  "RECONCILIATION_COMPLETED",
  "EXCEPTION_CREATED",
  "EXCEPTION_ASSIGNED",
  "DOCUMENT_REQUEST_CREATED",
  "DOCUMENT_REQUEST_OVERDUE",
];

function defaults(eventType: NotificationEventType): NotificationPreferenceRecord {
  return {
    eventType,
    emailEnabled: false,
    whatsappEnabled: false,
    whatsappRecipientPhone: null,
    whatsappConsentAt: null,
    whatsappTemplateName: null,
    whatsappTemplateLanguage: null,
    updatedAt: null,
  };
}

export function createNotificationsService(
  repository: NotificationsRepository,
  options: NotificationsServiceOptions
): NotificationsService {
  return {
    async listPreferences(businessId, userId) {
      const rows = await repository.listPreferences(businessId, userId);
      if (!rows) throw new NotFoundError("Business not found or access denied.");
      const byEvent = new Map(rows.map((row) => [row.eventType, row]));
      return ALL_EVENTS.map((eventType) => byEvent.get(eventType) ?? defaults(eventType));
    },

    async savePreference(input) {
      const recipient = input.whatsappEnabled
        ? normalizeWhatsappPhone(input.whatsappRecipientPhone)
        : null;
      if (input.whatsappEnabled) {
        if (!recipient) {
          throw new ValidationError("Enter a valid Kenyan WhatsApp recipient before enabling WhatsApp.");
        }
        if (!input.whatsappConsent) {
          throw new ValidationError("Record recipient consent before enabling WhatsApp notifications.");
        }
        if (!input.whatsappTemplateName?.trim() || !input.whatsappTemplateLanguage?.trim()) {
          throw new ValidationError("An approved WhatsApp template name and language are required.");
        }
      }
      const record = await repository.savePreference({
        ...input,
        whatsappRecipientPhone: recipient,
      });
      if (!record) throw new NotFoundError("Business not found or you do not have permission to update notifications.");
      return record;
    },

    async listDeliveries(businessId, userId, limit = 50) {
      const rows = await repository.listDeliveries(businessId, userId, Math.min(200, Math.max(1, limit)));
      if (!rows) throw new NotFoundError("Business not found or access denied.");
      return rows;
    },

    async dispatch(input) {
      const preference = await repository.findPreference(input.businessId, input.eventType);
      const decisions = decideNotifications(
        preference
          ? {
              eventType: preference.eventType,
              emailEnabled: preference.emailEnabled,
              whatsappEnabled: preference.whatsappEnabled,
              whatsappRecipientPhone: preference.whatsappRecipientPhone,
              whatsappConsentAt: preference.whatsappConsentAt,
              whatsappTemplateName: preference.whatsappTemplateName,
              whatsappTemplateLanguage: preference.whatsappTemplateLanguage,
            }
          : null,
        options.whatsapp
      );
      for (const decision of decisions) {
        const prefPhone = preference?.whatsappRecipientPhone
          ? normalizeWhatsappPhone(preference.whatsappRecipientPhone)
          : null;
        const recipientMasked =
          decision.channel === "WHATSAPP"
            ? decision.status === "ACCEPTED"
              ? maskPhone(decision.recipientPhone)
              : prefPhone
                ? maskPhone(prefPhone)
                : null
            : null;
        if (decision.status === "SKIPPED") {
          await repository.createDelivery({
            businessId: input.businessId,
            eventType: input.eventType,
            channel: decision.channel,
            status: "SKIPPED",
            recipientMasked,
            errorCode: decision.reason,
            errorMessage: null,
            payloadSummary: input.payloadSummary,
            createdBy: input.actorUserId ?? null,
            attempts: 0,
          });
          continue;
        }
        const transport = options.transport;
        if (!transport) {
          await repository.createDelivery({
            businessId: input.businessId,
            eventType: input.eventType,
            channel: "WHATSAPP",
            status: "SKIPPED",
            recipientMasked,
            errorCode: "TRANSPORT_NOT_CONFIGURED",
            errorMessage: null,
            payloadSummary: input.payloadSummary,
            createdBy: input.actorUserId ?? null,
            attempts: 0,
          });
          continue;
        }
        try {
          const result = await transport.send({
            accessToken: options.whatsapp.accessToken!,
            phoneNumberId: options.whatsapp.phoneNumberId!,
            graphApiVersion: options.whatsapp.graphApiVersion,
            payload: whatsappTemplatePayload({
              recipientPhone: decision.recipientPhone,
              templateName: decision.templateName,
              templateLanguage: decision.templateLanguage,
              parameters: input.parameters,
            }),
          });
          const deliveryId = await repository.createDelivery({
            businessId: input.businessId,
            eventType: input.eventType,
            channel: "WHATSAPP",
            status: "ACCEPTED",
            recipientMasked,
            errorCode: null,
            errorMessage: null,
            payloadSummary: input.payloadSummary,
            createdBy: input.actorUserId ?? null,
            attempts: 1,
          });
          if (result.providerMessageId) {
            await repository.setProviderMessageId(deliveryId, result.providerMessageId);
          }
        } catch (error) {
          await repository.createDelivery({
            businessId: input.businessId,
            eventType: input.eventType,
            channel: "WHATSAPP",
            status: "FAILED",
            recipientMasked,
            errorCode: "PROVIDER_REJECTED",
            errorMessage: error instanceof Error ? error.message.slice(0, 300) : "Provider rejected the message.",
            payloadSummary: input.payloadSummary,
            createdBy: input.actorUserId ?? null,
            attempts: 1,
          });
        }
      }
    },

    async handleWhatsappStatuses(payload) {
      const statuses = extractStatuses(payload);
      let updated = 0;
      for (const status of statuses) {
        const mapped = mapWhatsappStatus(status.status);
        if (!mapped || !status.messageId) continue;
        const changed = await repository.updateStatusByProviderMessageId({
          providerMessageId: status.messageId,
          status: mapped,
          providerStatus: status.status ?? mapped,
          errorCode: status.errorCode ?? null,
          errorMessage: status.errorMessage ?? null,
        });
        if (changed) updated += 1;
      }
      return updated;
    },
  };
}

function extractStatuses(payload: unknown): Array<{
  messageId: string | null;
  status: string | undefined;
  errorCode?: string | null;
  errorMessage?: string | null;
}> {
  if (typeof payload !== "object" || payload === null) return [];
  const entry = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entry)) return [];
  const results: Array<{ messageId: string | null; status: string | undefined; errorCode?: string | null; errorMessage?: string | null }> = [];
  for (const item of entry) {
    const changes = (item as { changes?: unknown }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: { statuses?: unknown } }).value;
      const statuses = value?.statuses;
      if (!Array.isArray(statuses)) continue;
      for (const status of statuses) {
        const record = status as {
          id?: string;
          status?: string;
          errors?: Array<{ code?: number; title?: string; message?: string }>;
        };
        const error = record.errors?.[0];
        results.push({
          messageId: record.id ?? null,
          status: record.status,
          errorCode: error?.code ? String(error.code) : null,
          errorMessage: error?.title ?? error?.message ?? null,
        });
      }
    }
  }
  return results;
}
