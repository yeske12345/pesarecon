import type { DatabaseClient, SqlExecutor } from "@ujumu/database";
import type {
  NotificationDeliveryRecord,
  NotificationPreferenceRecord,
  NotificationsRepository,
  SavePreferenceInput,
} from "./notifications.service.js";

interface AccessRow {
  canWrite: boolean;
}

interface RawPreference {
  eventType: NotificationPreferenceRecord["eventType"];
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappRecipientPhone: string | null;
  whatsappConsentAt: Date | string | null;
  whatsappTemplateName: string | null;
  whatsappTemplateLanguage: string | null;
  updatedAt: Date | string | null;
}

interface RawDelivery {
  id: string;
  eventType: NotificationDeliveryRecord["eventType"];
  channel: NotificationDeliveryRecord["channel"];
  status: NotificationDeliveryRecord["status"];
  recipientMasked: string | null;
  providerStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  createdAt: Date | string;
}

const PREFERENCE_COLUMNS = `
  event_type AS "eventType", email_enabled AS "emailEnabled",
  whatsapp_enabled AS "whatsappEnabled", whatsapp_recipient_phone AS "whatsappRecipientPhone",
  whatsapp_consent_at AS "whatsappConsentAt", whatsapp_template_name AS "whatsappTemplateName",
  whatsapp_template_language AS "whatsappTemplateLanguage", updated_at AS "updatedAt"
`;

function mapPreference(row: RawPreference): NotificationPreferenceRecord {
  return {
    ...row,
    whatsappConsentAt: row.whatsappConsentAt ? new Date(row.whatsappConsentAt) : null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt) : null,
  };
}

function mapDelivery(row: RawDelivery): NotificationDeliveryRecord {
  return { ...row, createdAt: new Date(row.createdAt) };
}

export function createPostgresNotificationsRepository(
  database: DatabaseClient
): NotificationsRepository {
  const { sql } = database;

  async function loadAccess(
    executor: SqlExecutor,
    businessId: string,
    userId: string,
    requireWrite: boolean
  ): Promise<AccessRow | null> {
    const [row] = await executor<AccessRow[]>`
      SELECT CASE WHEN wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')
        THEN true ELSE false END AS "canWrite"
      FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ${userId}
      LEFT JOIN business_memberships bm ON bm.business_id = b.id AND bm.user_id = ${userId}
      WHERE b.id = ${businessId} AND b.is_active = true
        AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL)
      LIMIT 1
    `;
    if (!row || (requireWrite && !row.canWrite)) return null;
    return row;
  }

  return {
    async listPreferences(businessId, userId) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, false);
        if (!access) return null;
        const rows = await tx<RawPreference[]>`
          SELECT ${tx.unsafe(PREFERENCE_COLUMNS)}
          FROM notification_preferences
          WHERE business_id = ${businessId}
          ORDER BY event_type
        `;
        return rows.map(mapPreference);
      });
    },

    async findPreference(businessId, eventType) {
      const [row] = await sql<RawPreference[]>`
        SELECT ${sql.unsafe(PREFERENCE_COLUMNS)}
        FROM notification_preferences
        WHERE business_id = ${businessId} AND event_type = ${eventType}
        LIMIT 1
      `;
      return row ? mapPreference(row) : null;
    },

    async savePreference(input: SavePreferenceInput) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, input.businessId, input.userId, true);
        if (!access) return null;
        const consentAt = input.whatsappEnabled && input.whatsappConsent ? new Date() : null;
        const [row] = await tx<RawPreference[]>`
          INSERT INTO notification_preferences (
            business_id, event_type, email_enabled, whatsapp_enabled,
            whatsapp_recipient_phone, whatsapp_consent_at, whatsapp_template_name,
            whatsapp_template_language, updated_by
          ) VALUES (
            ${input.businessId}, ${input.eventType}, ${input.emailEnabled}, ${input.whatsappEnabled},
            ${input.whatsappRecipientPhone}, ${consentAt ? consentAt.toISOString() : null}::timestamptz,
            ${input.whatsappTemplateName}, ${input.whatsappTemplateLanguage}, ${input.userId}
          )
          ON CONFLICT (business_id, event_type) DO UPDATE SET
            email_enabled = EXCLUDED.email_enabled,
            whatsapp_enabled = EXCLUDED.whatsapp_enabled,
            whatsapp_recipient_phone = EXCLUDED.whatsapp_recipient_phone,
            whatsapp_consent_at = CASE
              WHEN EXCLUDED.whatsapp_enabled = false THEN NULL
              WHEN EXCLUDED.whatsapp_recipient_phone IS DISTINCT FROM notification_preferences.whatsapp_recipient_phone
                OR notification_preferences.whatsapp_enabled = false
                THEN EXCLUDED.whatsapp_consent_at
              ELSE COALESCE(notification_preferences.whatsapp_consent_at, EXCLUDED.whatsapp_consent_at)
            END,
            whatsapp_template_name = EXCLUDED.whatsapp_template_name,
            whatsapp_template_language = EXCLUDED.whatsapp_template_language,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
          RETURNING ${tx.unsafe(PREFERENCE_COLUMNS)}
        `;
        if (!row) return null;
        await tx`
          INSERT INTO audit_events (business_id, actor_user_id, action, entity_type, metadata)
          VALUES (${input.businessId}, ${input.userId}, 'NOTIFICATION_PREFERENCES_UPDATED', 'NOTIFICATION_PREFERENCE',
            ${JSON.stringify({
              eventType: input.eventType,
              emailEnabled: input.emailEnabled,
              whatsappEnabled: input.whatsappEnabled,
              consentRecorded: Boolean(consentAt),
            })}::jsonb)
        `;
        return mapPreference(row);
      });
    },

    async listDeliveries(businessId, userId, limit) {
      return sql.begin(async (tx) => {
        const access = await loadAccess(tx, businessId, userId, false);
        if (!access) return null;
        const rows = await tx<RawDelivery[]>`
          SELECT id, event_type AS "eventType", channel, status,
            recipient_masked AS "recipientMasked", provider_status AS "providerStatus",
            error_code AS "errorCode", error_message AS "errorMessage",
            attempts, created_at AS "createdAt"
          FROM notification_deliveries
          WHERE business_id = ${businessId}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit}
        `;
        return rows.map(mapDelivery);
      });
    },

    async createDelivery(input) {
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO notification_deliveries (
          business_id, event_type, channel, status, recipient_masked,
          error_code, error_message, payload_summary, created_by, attempts
        ) VALUES (
          ${input.businessId}, ${input.eventType}, ${input.channel}, ${input.status},
          ${input.recipientMasked}, ${input.errorCode}, ${input.errorMessage},
          ${JSON.stringify(input.payloadSummary)}::jsonb, ${input.createdBy}, ${input.attempts}
        )
        RETURNING id
      `;
      if (!row) throw new Error("Notification delivery insert returned no row.");
      return row.id;
    },

    async setProviderMessageId(deliveryId, providerMessageId) {
      await sql`
        UPDATE notification_deliveries
        SET provider_message_id = ${providerMessageId}, updated_at = now()
        WHERE id = ${deliveryId}
      `;
    },

    async updateStatusByProviderMessageId(input) {
      const rows = await sql<{ id: string }[]>`
        UPDATE notification_deliveries
        SET status = ${input.status}, provider_status = ${input.providerStatus},
            error_code = ${input.errorCode}, error_message = ${input.errorMessage},
            updated_at = now()
        WHERE provider_message_id = ${input.providerMessageId}
        RETURNING id
      `;
      return rows.length > 0;
    },
  };
}
