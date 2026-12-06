import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "../../config/env.js";
import { buildAuthorizationUrl, exchangeAuthorizationCode, probeProviderConnection, providerConfig, refreshProviderTokens, validateZohoAccountsServer } from "./accounting-integrations.providers.js";

afterEach(() => vi.unstubAllGlobals());

function env() {
  return loadEnv({
    NODE_ENV: "test",
    API_PUBLIC_URL: "https://api.ujumu.test",
    QUICKBOOKS_CLIENT_ID: "qbo-client",
    QUICKBOOKS_CLIENT_SECRET: "qbo-secret",
    XERO_CLIENT_ID: "xero-client",
    XERO_CLIENT_SECRET: "xero-secret",
    SAGE_CLIENT_ID: "sage-client",
    SAGE_CLIENT_SECRET: "sage-secret",
    ZOHO_CLIENT_ID: "zoho-client",
    ZOHO_CLIENT_SECRET: "zoho-secret",
  });
}

describe("accounting provider OAuth adapters", () => {
  it("builds provider-specific OAuth requests with one-use CSRF state", () => {
    const parsed = env();
    const providers = ["QUICKBOOKS_ONLINE", "XERO", "SAGE_ACCOUNTING", "ZOHO_BOOKS"] as const;
    for (const provider of providers) {
      const config = providerConfig(provider, parsed);
      expect(config).not.toBeNull();
      if (provider === "XERO") {
        expect(config!.scopes).toContain("accounting.transactions.read");
        expect(config!.scopes).not.toContain("accounting.transactions");
      }
      const authorization = new URL(buildAuthorizationUrl({
        provider, config: config!, state: "random-state-value", redirectUri: "https://api.ujumu.test/api/v1/integrations/callback",
      }));
      expect(authorization.searchParams.get("state")).toBe("random-state-value");
      expect(authorization.searchParams.get("redirect_uri")).toBe("https://api.ujumu.test/api/v1/integrations/callback");
      expect(authorization.searchParams.get("response_type")).toBe("code");
      if (provider === "ZOHO_BOOKS") {
        expect(authorization.searchParams.get("access_type")).toBe("offline");
        expect(authorization.searchParams.get("prompt")).toBe("consent");
      }
    }
  });

  it("exchanges QuickBooks codes and binds tokens to the callback realm ID", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      access_token: "qbo-access", refresh_token: "qbo-refresh", expires_in: 3600,
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const tokens = await exchangeAuthorizationCode({
      provider: "QUICKBOOKS_ONLINE",
      config: providerConfig("QUICKBOOKS_ONLINE", env())!,
      code: "single-use-code",
      redirectUri: "https://api.ujumu.test/api/v1/integrations/callback",
      callbackParams: new URLSearchParams({ realmId: "123456789012345" }),
      environment: "sandbox",
    });
    expect(tokens.externalTenantId).toBe("123456789012345");
    expect(tokens.refreshToken).toBe("qbo-refresh");
    expect(tokens.providerMetadata.apiBaseUrl).toContain("sandbox-quickbooks");
    const options = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(options.method).toBe("POST");
    expect(new Headers(options.headers).get("authorization")).toMatch(/^Basic /);
  });

  it("discovers and stores Xero tenants rather than assuming a tenant identifier", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: "xero-access", refresh_token: "xero-refresh", expires_in: 1800,
        scope: "accounting.contacts accounting.transactions offline_access",
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify([
        { id: "connection-1", tenantId: "tenant-1", tenantName: "Nairobi Ltd", tenantType: "ORGANISATION" },
        { id: "connection-2", tenantId: "tenant-2", tenantName: "Mombasa Ltd", tenantType: "ORGANISATION" },
      ]), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const tokens = await exchangeAuthorizationCode({
      provider: "XERO", config: providerConfig("XERO", env())!,
      code: "xero-code", redirectUri: "https://api.ujumu.test/api/v1/integrations/callback",
      callbackParams: new URLSearchParams(), environment: "production",
    });
    expect(tokens.externalTenantId).toBe("tenant-1");
    expect(tokens.providerMetadata.tenants).toEqual([
      { tenantId: "tenant-1", tenantName: "Nairobi Ltd", tenantType: "ORGANISATION", connectionId: "connection-1" },
      { tenantId: "tenant-2", tenantName: "Mombasa Ltd", tenantType: "ORGANISATION", connectionId: "connection-2" },
    ]);
  });

  it("uses the Zoho data-centre returned by OAuth and resolves a Books organisation", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: "zoho-access", refresh_token: "zoho-refresh", expires_in: 3600,
        api_domain: "https://www.zohoapis.eu",
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        organizations: [{ organization_id: "org-1", name: "Acacia Kenya" }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const tokens = await exchangeAuthorizationCode({
      provider: "ZOHO_BOOKS",
      config: providerConfig("ZOHO_BOOKS", env(), "https://accounts.zoho.eu")!,
      code: "zoho-code",
      redirectUri: "https://api.ujumu.test/api/v1/integrations/callback",
      callbackParams: new URLSearchParams({ "accounts-server": "https://accounts.zoho.eu" }),
      environment: "production",
    });
    expect(tokens.externalTenantId).toBe("org-1");
    expect(tokens.providerMetadata.apiDomain).toBe("https://www.zohoapis.eu");
    expect(tokens.providerMetadata.accountsServer).toBe("https://accounts.zoho.eu");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://www.zohoapis.eu/books/v3/organizations");
  });

  it("probes read-only accounting endpoints and confirms the selected Xero tenant", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { tenantId: "tenant-1", tenantName: "Nairobi Ltd" },
    ]), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await probeProviderConnection({
      provider: "XERO", accessToken: "access", externalTenantId: "tenant-1", providerMetadata: {},
    });
    expect(result.displayName).toBe("Nairobi Ltd");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.xero.com/connections");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer access");
    expect(init.redirect).toBe("error");
  });

  it("rejects a Xero connection whose selected organisation was removed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("[]", { status: 200 })));
    await expect(probeProviderConnection({
      provider: "XERO", accessToken: "access", externalTenantId: "tenant-missing", providerMetadata: {},
    })).rejects.toThrow("PROVIDER_TENANT_ACCESS_LOST");
  });

  it("rejects non-Zoho OAuth domains and rotates refresh tokens", async () => {
    expect(() => validateZohoAccountsServer("https://evil.example")).toThrow();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      access_token: "next-access", refresh_token: "next-refresh", expires_in: 3600,
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const refreshed = await refreshProviderTokens({
      provider: "XERO", config: providerConfig("XERO", env())!,
      refreshToken: "old-refresh", providerMetadata: {},
    });
    expect(refreshed.accessToken).toBe("next-access");
    expect(refreshed.refreshToken).toBe("next-refresh");
  });
});
