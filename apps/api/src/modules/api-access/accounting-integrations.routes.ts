import { randomBytes } from "node:crypto";
import type { DatabaseClient } from "@ujumu/database";
import { ACCOUNTING_PROVIDERS, ServiceUnavailableError, ValidationError, type AccountingProvider } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { decryptWebhookSecret, encryptWebhookSecret } from "./webhook-security.js";
import { buildAuthorizationUrl, exchangeAuthorizationCode, providerConfig, refreshProviderTokens, probeProviderConnection, sha256State, validateZohoAccountsServer } from "./accounting-integrations.providers.js";

const uuid = z.string().uuid();
const businessParams = z.object({ businessId: uuid });
const providerParams = z.object({ businessId: uuid, provider: z.enum(ACCOUNTING_PROVIDERS) });
const tenantBody = z.object({ tenantId: z.string().trim().min(1).max(200) }).strict();

export const accountingIntegrationsRoutes: FastifyPluginAsync<{ authService?: AuthService }> = async (app, options) => {
  const authenticate = options.authService ? createAuthenticateHook(() => options.authService!) : createAuthenticateHook();
  const database = (): DatabaseClient => {
    if (!app.db) throw new ServiceUnavailableError("Database connection is not configured.");
    return app.db as DatabaseClient;
  };
  const redirectUri = app.config.INTEGRATION_REDIRECT_URI ?? new URL("/api/v1/integrations/callback", app.config.API_PUBLIC_URL).toString();

  async function canManage(businessId: string, userId: string): Promise<{ workspaceId: string } | null> {
    const [row] = await database().sql<{ workspaceId: string }[]>`
      SELECT b.workspace_id AS "workspaceId"
      FROM businesses b
      INNER JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=${userId}
      LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=${userId}
      WHERE b.id=${businessId} AND b.is_active=true
        AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT'))
      LIMIT 1
    `;
    return row ?? null;
  }

  app.get("/businesses/:businessId/integrations", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId } = businessParams.parse(request.params);
    if (!(await canManage(businessId, request.auth.userId))) throw new UnauthorizedError("Business access denied.");
    const rows = await database().sql`
      SELECT provider,status,external_tenant_id AS "externalTenantId",scopes,
        token_expires_at AS "tokenExpiresAt",last_synced_at AS "lastSyncedAt",
        disconnected_at AS "disconnectedAt",provider_metadata AS "providerMetadata",updated_at AS "updatedAt"
      FROM integration_connections WHERE business_id=${businessId}
      ORDER BY provider
    `;
    const providers = ACCOUNTING_PROVIDERS.map((provider) => ({
      provider,
      configured: Boolean(providerConfig(provider, app.config) && app.config.DATA_ENCRYPTION_KEY),
      connection: rows.find((row) => row.provider === provider) ?? null,
    }));
    return { data: { providers } };
  });

  app.post("/businesses/:businessId/integrations/:provider/connect", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, provider } = providerParams.parse(request.params);
    const access = await canManage(businessId, request.auth.userId);
    if (!access) throw new UnauthorizedError("Business access denied.");
    if (!app.config.DATA_ENCRYPTION_KEY) throw new ServiceUnavailableError("Configure DATA_ENCRYPTION_KEY before connecting an accounting provider.");
    const config = providerConfig(provider as AccountingProvider, app.config);
    if (!config) throw new ServiceUnavailableError(`${provider.replaceAll("_", " ")} credentials are not configured on this Ujumu server.`);
    const state = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await database().sql`
      INSERT INTO integration_oauth_states (state_hash,workspace_id,business_id,provider,redirect_uri,created_by,expires_at)
      VALUES (${sha256State(state)},${access.workspaceId},${businessId},${provider},${redirectUri},${request.auth.userId},${expiresAt.toISOString()}::timestamptz)
    `;
    const authorizationUrl = buildAuthorizationUrl({ provider, config, state, redirectUri });
    return { data: { authorizationUrl, expiresAt: expiresAt.toISOString() } };
  });

  // OAuth callbacks are public by design. The one-use, ten-minute state hash
  // binds the callback to the authenticated user, business, provider and URI.
  app.get("/integrations/callback", async (request, reply) => {
    const query = z.object({
      state: z.string().min(20).max(200),
      code: z.string().min(1).max(4096).optional(),
      error: z.string().max(100).optional(),
      realmId: z.string().max(100).optional(),
      country: z.string().max(10).optional(),
      "accounts-server": z.string().max(200).optional(),
    }).passthrough().safeParse(request.query);
    const failureRedirect = new URL("/settings", app.config.APP_PUBLIC_URL);
    if (!query.success) {
      failureRedirect.searchParams.set("integration", "error");
      failureRedirect.searchParams.set("reason", "invalid_callback");
      return reply.redirect(failureRedirect.toString());
    }
    const params = query.data;
    const [state] = await database().sql<{
      id: string; workspaceId: string; businessId: string; provider: AccountingProvider;
      createdBy: string; redirectUri: string;
    }[]>`
      UPDATE integration_oauth_states SET consumed_at=now()
      WHERE state_hash=${sha256State(params.state)} AND consumed_at IS NULL AND expires_at>now()
      RETURNING id,workspace_id AS "workspaceId",business_id AS "businessId",provider,
        created_by AS "createdBy",redirect_uri AS "redirectUri"
    `;
    if (!state) {
      failureRedirect.searchParams.set("integration", "error");
      failureRedirect.searchParams.set("reason", "state_expired_or_used");
      return reply.redirect(failureRedirect.toString());
    }
    const successRedirect = new URL("/settings", app.config.APP_PUBLIC_URL);
    successRedirect.searchParams.set("integration", "error");
    successRedirect.searchParams.set("provider", state.provider.toLowerCase());
    try {
      if (params.error || !params.code) throw new Error("CONSENT_NOT_GRANTED");
      const manager = await canManage(state.businessId, state.createdBy);
      if (!manager || manager.workspaceId !== state.workspaceId) throw new Error("BUSINESS_ACCESS_REVOKED");
      if (!app.config.DATA_ENCRYPTION_KEY) throw new Error("ENCRYPTION_NOT_CONFIGURED");
      let zohoServer: string | undefined;
      if (state.provider === "ZOHO_BOOKS" && params["accounts-server"]) zohoServer = validateZohoAccountsServer(params["accounts-server"]);
      const config = providerConfig(state.provider, app.config, zohoServer);
      if (!config) throw new Error("PROVIDER_NOT_CONFIGURED");
      const exchanged = await exchangeAuthorizationCode({
        provider: state.provider,
        config,
        code: params.code,
        redirectUri: state.redirectUri,
        callbackParams: new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string")),
        environment: app.config.QUICKBOOKS_ENVIRONMENT,
      });
      const metadata = exchanged.providerMetadata;
      await database().sql`
        INSERT INTO integration_connections (
          workspace_id,business_id,provider,status,external_tenant_id,
          access_token_encrypted,refresh_token_encrypted,token_expires_at,scopes,
          provider_metadata,connected_by,disconnected_at
        ) VALUES (
          ${state.workspaceId},${state.businessId},${state.provider},'CONNECTED',${exchanged.externalTenantId},
          ${encryptWebhookSecret(exchanged.accessToken,app.config.DATA_ENCRYPTION_KEY)},
          ${exchanged.refreshToken ? encryptWebhookSecret(exchanged.refreshToken,app.config.DATA_ENCRYPTION_KEY) : null},
          ${new Date(Date.now()+exchanged.expiresIn*1000).toISOString()}::timestamptz,
          ${exchanged.scopes}::text[],${JSON.stringify(metadata)}::jsonb,${state.createdBy},NULL
        )
        ON CONFLICT (business_id,provider) DO UPDATE SET
          workspace_id=EXCLUDED.workspace_id,status='CONNECTED',external_tenant_id=EXCLUDED.external_tenant_id,
          access_token_encrypted=EXCLUDED.access_token_encrypted,
          refresh_token_encrypted=EXCLUDED.refresh_token_encrypted,
          token_expires_at=EXCLUDED.token_expires_at,scopes=EXCLUDED.scopes,
          provider_metadata=EXCLUDED.provider_metadata,connected_by=EXCLUDED.connected_by,
          disconnected_at=NULL,updated_at=now()
      `;
      await database().sql`
        INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,metadata)
        VALUES (${state.businessId},${state.createdBy},'ACCOUNTING_INTEGRATION_CONNECTED','INTEGRATION_CONNECTION',
          ${JSON.stringify({provider:state.provider,externalTenantId:exchanged.externalTenantId})}::jsonb)
      `;
      successRedirect.searchParams.set("integration", "connected");
      successRedirect.searchParams.set("provider", state.provider.toLowerCase());
      successRedirect.searchParams.set("businessId", state.businessId);
      return reply.redirect(successRedirect.toString());
    } catch (error) {
      const reason = error instanceof Error && /^[A-Z0-9_]{2,50}$/.test(error.message) ? error.message.toLowerCase() : "provider_connection_failed";
      successRedirect.searchParams.set("reason", reason);
      request.log.warn({ provider: state.provider, businessId: state.businessId, error: error instanceof Error ? error.name : "unknown" }, "Accounting provider OAuth callback failed.");
      return reply.redirect(successRedirect.toString());
    }
  });

  app.delete("/businesses/:businessId/integrations/:provider", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, provider } = providerParams.parse(request.params);
    if (!(await canManage(businessId, request.auth.userId))) throw new UnauthorizedError("Business access denied.");
    const rows = await database().sql`
      UPDATE integration_connections SET status='DISCONNECTED',access_token_encrypted=NULL,
        refresh_token_encrypted=NULL,token_expires_at=NULL,external_tenant_id=NULL,
        disconnected_at=now(),updated_at=now()
      WHERE business_id=${businessId} AND provider=${provider}
      RETURNING id
    `;
    if (rows.length) {
      await database().sql`
        INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,metadata)
        VALUES (${businessId},${request.auth.userId},'ACCOUNTING_INTEGRATION_DISCONNECTED','INTEGRATION_CONNECTION',
          ${JSON.stringify({provider})}::jsonb)
      `;
    }
    return { data: { disconnected: rows.length > 0 } };
  });


  app.post("/businesses/:businessId/integrations/:provider/test", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, provider } = providerParams.parse(request.params);
    if (!(await canManage(businessId, request.auth.userId))) throw new UnauthorizedError("Business access denied.");
    if (!app.config.DATA_ENCRYPTION_KEY) throw new ServiceUnavailableError("Token encryption is not configured.");
    const [connection] = await database().sql<{
      id: string; externalTenantId: string | null; accessTokenEncrypted: string | null;
      refreshTokenEncrypted: string | null; tokenExpiresAt: Date | string | null;
      providerMetadata: Record<string, unknown>;
    }[]>`
      SELECT id,external_tenant_id AS "externalTenantId",access_token_encrypted AS "accessTokenEncrypted",
        refresh_token_encrypted AS "refreshTokenEncrypted",token_expires_at AS "tokenExpiresAt",
        provider_metadata AS "providerMetadata"
      FROM integration_connections WHERE business_id=${businessId} AND provider=${provider} AND status='CONNECTED' LIMIT 1
    `;
    if (!connection?.externalTenantId || !connection.accessTokenEncrypted) throw new ValidationError("Connect this accounting provider first.");
    const config = providerConfig(provider, app.config);
    if (!config) throw new ServiceUnavailableError("Provider credentials are not configured.");
    try {
      let accessToken = decryptWebhookSecret(connection.accessTokenEncrypted,app.config.DATA_ENCRYPTION_KEY);
      let refreshToken = connection.refreshTokenEncrypted ? decryptWebhookSecret(connection.refreshTokenEncrypted,app.config.DATA_ENCRYPTION_KEY) : null;
      const expiresAt = connection.tokenExpiresAt ? new Date(connection.tokenExpiresAt) : new Date(0);
      if (expiresAt.getTime() < Date.now()+5*60_000) {
        if (!refreshToken) throw new Error("REAUTHORIZATION_REQUIRED");
        const refreshed = await refreshProviderTokens({provider,config,refreshToken,providerMetadata:connection.providerMetadata});
        accessToken = refreshed.accessToken;
        refreshToken = refreshed.refreshToken;
        await database().sql`
          UPDATE integration_connections SET access_token_encrypted=${encryptWebhookSecret(accessToken,app.config.DATA_ENCRYPTION_KEY)},
            refresh_token_encrypted=${refreshToken ? encryptWebhookSecret(refreshToken,app.config.DATA_ENCRYPTION_KEY) : null},
            token_expires_at=${new Date(Date.now()+refreshed.expiresIn*1000).toISOString()}::timestamptz,
            scopes=${refreshed.scopes}::text[],updated_at=now() WHERE id=${connection.id}
        `;
      }
      const result = await probeProviderConnection({provider,accessToken,externalTenantId:connection.externalTenantId,providerMetadata:connection.providerMetadata});
      await database().sql`UPDATE integration_connections SET status='CONNECTED',updated_at=now() WHERE id=${connection.id}`;
      return { data: { healthy: true, displayName: result.displayName, checkedAt: new Date().toISOString() } };
    } catch (error) {
      await database().sql`UPDATE integration_connections SET status='ERROR',updated_at=now() WHERE id=${connection.id}`;
      const reason = error instanceof Error && error.message === "PROVIDER_TENANT_ACCESS_LOST"
        ? "The selected provider organisation is no longer available. Reconnect or select another organisation."
        : "Connection test failed. Reconnect the provider and try again.";
      throw new ValidationError(reason);
    }
  });

  app.patch("/businesses/:businessId/integrations/:provider/tenant", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, provider } = providerParams.parse(request.params);
    const { tenantId } = tenantBody.parse(request.body);
    if (provider !== "XERO") throw new ValidationError("Only Xero connections support tenant selection.");
    if (!(await canManage(businessId, request.auth.userId))) throw new UnauthorizedError("Business access denied.");
    const [connection] = await database().sql<{ id: string; providerMetadata: Record<string, unknown> }[]>`
      SELECT id,provider_metadata AS "providerMetadata" FROM integration_connections
      WHERE business_id=${businessId} AND provider=${provider} AND status='CONNECTED' LIMIT 1
    `;
    const tenants = Array.isArray(connection?.providerMetadata.tenants) ? connection.providerMetadata.tenants as Array<{tenantId?:string;tenantName?:string}> : [];
    const selected = tenants.find((tenant) => tenant.tenantId === tenantId);
    if (!connection || !selected) throw new ValidationError("Choose an organisation returned by the current Xero connection.");
    await database().sql`
      UPDATE integration_connections SET external_tenant_id=${tenantId},
        provider_metadata=${JSON.stringify({...connection.providerMetadata,tenantName:selected.tenantName ?? "Xero organisation"})}::jsonb,
        updated_at=now() WHERE id=${connection.id}
    `;
    return { data: { tenantId, tenantName: selected.tenantName ?? "Xero organisation" } };
  });

  app.post("/businesses/:businessId/integrations/:provider/refresh", { preHandler: [authenticate] }, async (request) => {
    if (!request.auth) throw new UnauthorizedError();
    const { businessId, provider } = providerParams.parse(request.params);
    if (!(await canManage(businessId, request.auth.userId))) throw new UnauthorizedError("Business access denied.");
    if (!app.config.DATA_ENCRYPTION_KEY) throw new ServiceUnavailableError("Token encryption is not configured.");
    const [connection] = await database().sql<{
      id: string; refreshTokenEncrypted: string | null; providerMetadata: Record<string, unknown>;
    }[]>`
      SELECT id,refresh_token_encrypted AS "refreshTokenEncrypted",provider_metadata AS "providerMetadata"
      FROM integration_connections WHERE business_id=${businessId} AND provider=${provider} AND status='CONNECTED' LIMIT 1
    `;
    if (!connection?.refreshTokenEncrypted) throw new ValidationError("Reconnect this provider to continue.");
    const config = providerConfig(provider, app.config);
    if (!config) throw new ServiceUnavailableError("Provider credentials are not configured.");
    try {
      const refreshed = await refreshProviderTokens({
        provider, config,
        refreshToken: decryptWebhookSecret(connection.refreshTokenEncrypted,app.config.DATA_ENCRYPTION_KEY),
        providerMetadata: connection.providerMetadata,
      });
      await database().sql`
        UPDATE integration_connections SET access_token_encrypted=${encryptWebhookSecret(refreshed.accessToken,app.config.DATA_ENCRYPTION_KEY)},
          refresh_token_encrypted=${encryptWebhookSecret(refreshed.refreshToken ?? decryptWebhookSecret(connection.refreshTokenEncrypted,app.config.DATA_ENCRYPTION_KEY),app.config.DATA_ENCRYPTION_KEY)},
          token_expires_at=${new Date(Date.now()+refreshed.expiresIn*1000).toISOString()}::timestamptz,
          scopes=${refreshed.scopes}::text[],status='CONNECTED',updated_at=now() WHERE id=${connection.id}
      `;
      return { data: { refreshed: true, expiresAt: new Date(Date.now()+refreshed.expiresIn*1000).toISOString() } };
    } catch {
      await database().sql`UPDATE integration_connections SET status='ERROR',updated_at=now() WHERE id=${connection.id}`;
      throw new ValidationError("Provider token refresh failed. Reconnect the accounting provider.");
    }
  });
};
