import { createHash } from "node:crypto";
import type { AccountingProvider } from "@ujumu/shared";
import type { Env } from "../../config/env.js";

export interface ProviderTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  scopes: string[];
  externalTenantId: string | null;
  providerMetadata: Record<string, unknown>;
}

export interface ProviderConfig {
  clientId: string;
  clientSecret: string;
  authorizationUrl: string;
  tokenUrl: string;
  scopes: string[];
  authMode: "basic" | "body" | "zoho";
}

const ZOHO_ACCOUNTS_HOSTS = new Set([
  "accounts.zoho.com", "accounts.zoho.eu", "accounts.zoho.in", "accounts.zoho.com.au",
  "accounts.zoho.jp", "accounts.zoho.ca", "accounts.zoho.com.cn", "accounts.zoho.sa",
]);

export function providerConfig(provider: AccountingProvider, env: Env, zohoAccountsServer?: string): ProviderConfig | null {
  const configs: Record<AccountingProvider, ProviderConfig | null> = {
    QUICKBOOKS_ONLINE: env.QUICKBOOKS_CLIENT_ID && env.QUICKBOOKS_CLIENT_SECRET ? {
      clientId: env.QUICKBOOKS_CLIENT_ID,
      clientSecret: env.QUICKBOOKS_CLIENT_SECRET,
      authorizationUrl: "https://appcenter.intuit.com/connect/oauth2",
      tokenUrl: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
      scopes: ["com.intuit.quickbooks.accounting"],
      authMode: "basic",
    } : null,
    XERO: env.XERO_CLIENT_ID && env.XERO_CLIENT_SECRET ? {
      clientId: env.XERO_CLIENT_ID,
      clientSecret: env.XERO_CLIENT_SECRET,
      authorizationUrl: "https://login.xero.com/identity/connect/authorize",
      tokenUrl: "https://identity.xero.com/connect/token",
      scopes: ["openid", "profile", "email", "accounting.transactions.read", "accounting.contacts.read", "offline_access"],
      authMode: "basic",
    } : null,
    SAGE_ACCOUNTING: env.SAGE_CLIENT_ID && env.SAGE_CLIENT_SECRET ? {
      clientId: env.SAGE_CLIENT_ID,
      clientSecret: env.SAGE_CLIENT_SECRET,
      authorizationUrl: "https://www.sageone.com/oauth2/auth/central?filter=apiv3.1",
      tokenUrl: "https://oauth.accounting.sage.com/token",
      scopes: ["full_access"],
      authMode: "body",
    } : null,
    ZOHO_BOOKS: env.ZOHO_CLIENT_ID && env.ZOHO_CLIENT_SECRET ? {
      clientId: env.ZOHO_CLIENT_ID,
      clientSecret: env.ZOHO_CLIENT_SECRET,
      authorizationUrl: "https://accounts.zoho.com/oauth/v2/auth",
      tokenUrl: `${validateZohoAccountsServer(zohoAccountsServer ?? "https://accounts.zoho.com")}/oauth/v2/token`,
      scopes: ["ZohoBooks.invoices.READ", "ZohoBooks.contacts.READ", "ZohoBooks.settings.READ"],
      authMode: "zoho",
    } : null,
  };
  return configs[provider];
}

export function validateZohoAccountsServer(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Zoho Accounts server is invalid."); }
  if (url.protocol !== "https:" || !ZOHO_ACCOUNTS_HOSTS.has(url.hostname) || url.port || url.username || url.password || url.pathname !== "/") {
    throw new Error("Zoho Accounts server is not an approved Zoho data-centre host.");
  }
  return url.origin;
}

export function buildAuthorizationUrl(input: {
  provider: AccountingProvider;
  config: ProviderConfig;
  state: string;
  redirectUri: string;
}): string {
  const url = new URL(input.config.authorizationUrl);
  url.searchParams.set("client_id", input.config.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  url.searchParams.set("scope", input.config.scopes.join(input.provider === "ZOHO_BOOKS" ? "," : " "));
  if (input.provider === "ZOHO_BOOKS") {
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
  }
  return url.toString();
}

async function providerFetch(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000) });
  const raw = await response.text();
  let parsed: unknown;
  try { parsed = raw ? JSON.parse(raw) : {}; } catch { parsed = {}; }
  if (!response.ok || typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    const error = new Error("Accounting provider rejected the OAuth request.") as Error & { providerStatus?: number };
    error.providerStatus = response.status;
    throw error;
  }
  return parsed as Record<string, unknown>;
}

function basicAuth(config: ProviderConfig): string {
  return `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`;
}

export async function exchangeAuthorizationCode(input: {
  provider: AccountingProvider;
  config: ProviderConfig;
  code: string;
  redirectUri: string;
  callbackParams: URLSearchParams;
  environment: "sandbox" | "production";
}): Promise<ProviderTokens> {
  const form = new URLSearchParams({ grant_type: "authorization_code", code: input.code, redirect_uri: input.redirectUri });
  let requestUrl = input.config.tokenUrl;
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/x-www-form-urlencoded" };
  if (input.config.authMode === "basic") headers.authorization = basicAuth(input.config);
  if (input.config.authMode === "body") {
    form.set("client_id", input.config.clientId);
    form.set("client_secret", input.config.clientSecret);
  }
  if (input.config.authMode === "zoho") {
    const accountsServer = validateZohoAccountsServer(input.callbackParams.get("accounts-server") ?? "https://accounts.zoho.com");
    requestUrl = `${accountsServer}/oauth/v2/token`;
    form.set("client_id", input.config.clientId);
    form.set("client_secret", input.config.clientSecret);
  }
  const tokens = await providerFetch(requestUrl, { method: "POST", headers, body: form.toString() });
  const accessToken = typeof tokens.access_token === "string" ? tokens.access_token : "";
  if (!accessToken) throw new Error("Accounting provider did not return an access token.");
  const refreshToken = typeof tokens.refresh_token === "string" ? tokens.refresh_token : null;
  const expiresIn = typeof tokens.expires_in === "number" ? tokens.expires_in : 3600;
  const scopes = typeof tokens.scope === "string" ? tokens.scope.split(/[ ,]+/).filter(Boolean) : input.config.scopes;
  let externalTenantId: string | null = null;
  const providerMetadata: Record<string, unknown> = { environment: input.environment };

  if (input.provider === "QUICKBOOKS_ONLINE") {
    const realmId = input.callbackParams.get("realmId");
    if (!realmId || !/^\d{6,}$/.test(realmId)) throw new Error("QuickBooks did not return a valid company identifier.");
    externalTenantId = realmId;
    providerMetadata.companyId = realmId;
    providerMetadata.apiBaseUrl = input.environment === "production"
      ? "https://quickbooks.api.intuit.com"
      : "https://sandbox-quickbooks.api.intuit.com";
  }
  if (input.provider === "XERO") {
    const response = await fetch("https://api.xero.com/connections", {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(20_000),
    });
    const rows = await response.json() as unknown;
    if (!response.ok || !Array.isArray(rows)) throw new Error("Xero tenant discovery failed.");
    const tenants = rows.flatMap((row) => {
      if (typeof row !== "object" || row === null) return [];
      const item = row as Record<string, unknown>;
      if (typeof item.tenantId !== "string") return [];
      return [{ tenantId: item.tenantId, tenantName: typeof item.tenantName === "string" ? item.tenantName : "Xero organisation", tenantType: typeof item.tenantType === "string" ? item.tenantType : "ORGANISATION", connectionId: typeof item.id === "string" ? item.id : null }];
    });
    if (!tenants.length) throw new Error("No Xero organisations are available for this account.");
    externalTenantId = tenants[0]!.tenantId;
    providerMetadata.tenants = tenants;
    providerMetadata.tenantName = tenants[0]!.tenantName;
  }
  if (input.provider === "SAGE_ACCOUNTING") {
    externalTenantId = typeof tokens.resource_owner_id === "string" ? tokens.resource_owner_id : "sage-user";
    providerMetadata.country = input.callbackParams.get("country") ?? null;
    providerMetadata.apiBaseUrl = "https://api.accounting.sage.com/v3.1";
  }
  if (input.provider === "ZOHO_BOOKS") {
    const accountsServer = validateZohoAccountsServer(input.callbackParams.get("accounts-server") ?? "https://accounts.zoho.com");
    const apiDomain = typeof tokens.api_domain === "string" ? tokens.api_domain : "https://www.zohoapis.com";
    const apiUrl = new URL(apiDomain);
    if (apiUrl.protocol !== "https:" || !/^(www\.)?zohoapis\.(com|eu|in|com\.au|jp|ca|com\.cn|sa)$/.test(apiUrl.hostname) || apiUrl.port) {
      throw new Error("Zoho returned an unsupported API domain.");
    }
    const orgResponse = await providerFetch(`${apiUrl.origin}/books/v3/organizations`, {
      method: "GET", headers: { authorization: `Zoho-oauthtoken ${accessToken}`, accept: "application/json" },
    });
    const orgs = Array.isArray(orgResponse.organizations) ? orgResponse.organizations : [];
    const first = orgs.find((item) => typeof item === "object" && item !== null && typeof (item as Record<string, unknown>).organization_id === "string") as Record<string, unknown> | undefined;
    if (!first) throw new Error("Zoho did not return an accessible Books organisation.");
    externalTenantId = String(first.organization_id);
    providerMetadata.organizationName = typeof first.name === "string" ? first.name : "Zoho Books organisation";
    providerMetadata.apiDomain = apiUrl.origin;
    providerMetadata.accountsServer = accountsServer;
  }

  return { accessToken, refreshToken, expiresIn, scopes, externalTenantId, providerMetadata };
}

export async function refreshProviderTokens(input: {
  provider: AccountingProvider;
  config: ProviderConfig;
  refreshToken: string;
  providerMetadata: Record<string, unknown>;
}): Promise<Pick<ProviderTokens, "accessToken" | "refreshToken" | "expiresIn" | "scopes">> {
  const form = new URLSearchParams({ grant_type: "refresh_token", refresh_token: input.refreshToken });
  let tokenUrl = input.config.tokenUrl;
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/x-www-form-urlencoded" };
  if (input.provider === "ZOHO_BOOKS") {
    tokenUrl = `${validateZohoAccountsServer(String(input.providerMetadata.accountsServer ?? "https://accounts.zoho.com"))}/oauth/v2/token`;
    form.set("client_id", input.config.clientId);
    form.set("client_secret", input.config.clientSecret);
  } else if (input.config.authMode === "basic") {
    headers.authorization = basicAuth(input.config);
  } else {
    form.set("client_id", input.config.clientId);
    form.set("client_secret", input.config.clientSecret);
  }
  const response = await providerFetch(tokenUrl, { method: "POST", headers, body: form.toString() });
  if (typeof response.access_token !== "string") throw new Error("Accounting provider did not return a refreshed access token.");
  return {
    accessToken: response.access_token,
    refreshToken: typeof response.refresh_token === "string" ? response.refresh_token : input.refreshToken,
    expiresIn: typeof response.expires_in === "number" ? response.expires_in : 3600,
    scopes: typeof response.scope === "string" ? response.scope.split(/[ ,]+/).filter(Boolean) : input.config.scopes,
  };
}

export function sha256State(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export async function probeProviderConnection(input: {
  provider: AccountingProvider;
  accessToken: string;
  externalTenantId: string;
  providerMetadata: Record<string, unknown>;
}): Promise<{ displayName: string }> {
  const headers: Record<string, string> = { accept: "application/json" };
  let url: string;
  if (input.provider === "QUICKBOOKS_ONLINE") {
    const apiBase = input.providerMetadata.apiBaseUrl === "https://quickbooks.api.intuit.com"
      ? "https://quickbooks.api.intuit.com"
      : "https://sandbox-quickbooks.api.intuit.com";
    url = `${apiBase}/v3/company/${encodeURIComponent(input.externalTenantId)}/companyinfo/${encodeURIComponent(input.externalTenantId)}`;
    headers.authorization = `Bearer ${input.accessToken}`;
  } else if (input.provider === "XERO") {
    url = "https://api.xero.com/connections";
    headers.authorization = `Bearer ${input.accessToken}`;
  } else if (input.provider === "SAGE_ACCOUNTING") {
    url = "https://api.accounting.sage.com/v3.1/businesses";
    headers.authorization = `Bearer ${input.accessToken}`;
  } else {
    const apiDomain = new URL(String(input.providerMetadata.apiDomain ?? "https://www.zohoapis.com"));
    if (apiDomain.protocol !== "https:" || !/^(www\.)?zohoapis\.(com|eu|in|com\.au|jp|ca|com\.cn|sa)$/.test(apiDomain.hostname) || apiDomain.port) {
      throw new Error("Zoho API domain is not valid.");
    }
    const urlObject = new URL(`${apiDomain.origin}/books/v3/organizations`);
    urlObject.searchParams.set("organization_id", input.externalTenantId);
    url = urlObject.toString();
    headers.authorization = `Zoho-oauthtoken ${input.accessToken}`;
  }
  const response = await fetch(url, { method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(15_000) });
  const raw = await response.text();
  let data: unknown;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = {}; }
  if (!response.ok) throw new Error("PROVIDER_HEALTH_CHECK_FAILED");
  if (input.provider === "XERO") {
    if (!Array.isArray(data)) throw new Error("PROVIDER_HEALTH_CHECK_FAILED");
    const found = data.find((entry) => typeof entry === "object" && entry !== null && (entry as Record<string, unknown>).tenantId === input.externalTenantId) as Record<string, unknown> | undefined;
    if (!found) throw new Error("PROVIDER_TENANT_ACCESS_LOST");
    return { displayName: typeof found.tenantName === "string" ? found.tenantName : "Xero organisation" };
  }
  if (input.provider === "QUICKBOOKS_ONLINE") {
    const responseRecord = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
    const queryResponse = responseRecord.QueryResponse as Record<string, unknown> | undefined;
    const company = Array.isArray(queryResponse?.CompanyInfo) ? queryResponse!.CompanyInfo[0] as Record<string, unknown> | undefined : undefined;
    return { displayName: typeof company?.CompanyName === "string" ? company.CompanyName : "QuickBooks company" };
  }
  if (input.provider === "ZOHO_BOOKS") {
    const responseRecord = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
    const organizations = Array.isArray(responseRecord.organizations) ? responseRecord.organizations : [];
    const organization = organizations.find((entry) => typeof entry === "object" && entry !== null && String((entry as Record<string, unknown>).organization_id) === input.externalTenantId) as Record<string, unknown> | undefined;
    if (!organization) throw new Error("PROVIDER_TENANT_ACCESS_LOST");
    return { displayName: typeof organization.name === "string" ? organization.name : "Zoho Books organisation" };
  }
  const sage = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
  const businesses = Array.isArray(sage.$items) ? sage.$items : Array.isArray(sage.businesses) ? sage.businesses : [];
  const name = businesses.length && typeof businesses[0] === "object" && businesses[0] !== null
    ? (businesses[0] as Record<string, unknown>).name
    : undefined;
  return { displayName: typeof name === "string" ? name : "Sage Accounting account" };
}
