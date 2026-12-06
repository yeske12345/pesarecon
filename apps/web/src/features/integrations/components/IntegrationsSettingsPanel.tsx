import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Link2Off, RefreshCw, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";

type Provider = "QUICKBOOKS_ONLINE" | "XERO" | "SAGE_ACCOUNTING" | "ZOHO_BOOKS";
interface ProviderConnection {
  provider: Provider;
  configured: boolean;
  connection: null | {
    status: "CONNECTED" | "DISCONNECTED" | "ERROR";
    externalTenantId: string | null;
    scopes: string[];
    tokenExpiresAt: string | null;
    lastSyncedAt: string | null;
    providerMetadata: Record<string, unknown>;
  };
}
interface ProvidersResponse { providers: ProviderConnection[] }
const labels: Record<Provider, string> = {
  QUICKBOOKS_ONLINE: "QuickBooks Online",
  XERO: "Xero",
  SAGE_ACCOUNTING: "Sage Accounting",
  ZOHO_BOOKS: "Zoho Books",
};

export function IntegrationsSettingsPanel() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const queryClient = useQueryClient();
  const businessId = selectedBusinessId;
  const query = useQuery({
    queryKey: ["accounting-integrations", businessId],
    queryFn: () => apiRequest<ProvidersResponse>(`/businesses/${businessId}/integrations`),
    enabled: Boolean(businessId && businessId !== "none"),
  });
  const [message, setMessage] = React.useState<string | null>(null);
  const connect = useMutation({
    mutationFn: async (provider: Provider) => apiRequest<{ authorizationUrl: string }>(`/businesses/${businessId}/integrations/${provider}/connect`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: (result) => { window.location.assign(result.authorizationUrl); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not start the provider connection."),
  });
  const disconnect = useMutation({
    mutationFn: (provider: Provider) => apiRequest<{ disconnected: boolean }>(`/businesses/${businessId}/integrations/${provider}`, { method: "DELETE" }),
    onSuccess: async () => { setMessage("Accounting connection disconnected."); await queryClient.invalidateQueries({ queryKey: ["accounting-integrations", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not disconnect this provider."),
  });
  const refresh = useMutation({
    mutationFn: (provider: Provider) => apiRequest<{ refreshed: boolean }>(`/businesses/${businessId}/integrations/${provider}/refresh`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: async () => { setMessage("Provider credentials refreshed."); await queryClient.invalidateQueries({ queryKey: ["accounting-integrations", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not refresh this connection."),
  });
  const testConnection = useMutation({
    mutationFn: (provider: Provider) => apiRequest<{ healthy: boolean; displayName: string; checkedAt: string }>(`/businesses/${businessId}/integrations/${provider}/test`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: async (result) => { setMessage(`Connection verified: ${result.displayName}.`); await queryClient.invalidateQueries({ queryKey: ["accounting-integrations", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Connection test failed."),
  });
  const selectTenant = useMutation({
    mutationFn: ({ provider, tenantId }: { provider: Provider; tenantId: string }) => apiRequest<{ tenantId: string }>(`/businesses/${businessId}/integrations/${provider}/tenant`, { method: "PATCH", body: JSON.stringify({ tenantId }) }),
    onSuccess: async () => { setMessage("Xero organisation updated."); await queryClient.invalidateQueries({ queryKey: ["accounting-integrations", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not update the Xero organisation."),
  });

  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Accounting connections</CardTitle>
        <CardDescription>Connect this business to an accounting provider. Authorisation is read-only at this stage; Ujumu will not create or alter accounting records.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {message && <p role="status" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{message}</p>}
        {query.isLoading && <p className="text-sm text-muted-foreground">Loading provider status...</p>}
        {query.isError && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {(query.data?.providers ?? []).map((item) => {
            const provider = item.provider;
            const connection = item.connection;
            const connected = connection?.status === "CONNECTED";
            const tenants = Array.isArray(connection?.providerMetadata.tenants) ? connection.providerMetadata.tenants as Array<{ tenantId: string; tenantName: string }> : [];
            return (
              <div key={provider} className="rounded-xl border border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-foreground">{labels[provider]}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{connected ? (String(connection?.providerMetadata.tenantName ?? connection?.providerMetadata.organizationName ?? "Connected account")) : item.configured ? "Ready to authorise" : "Server credentials not configured"}</p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${connected ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : connection?.status === "ERROR" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-muted text-muted-foreground"}`}>
                    {connected ? "Connected" : connection?.status === "ERROR" ? "Needs reconnect" : "Not connected"}
                  </span>
                </div>
                {connected && provider === "XERO" && tenants.length > 1 && (
                  <div className="mt-3 space-y-1.5">
                    <label htmlFor={`xero-tenant-${businessId}`} className="text-xs font-medium text-muted-foreground">Connected organisation</label>
                    <select id={`xero-tenant-${businessId}`} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={connection?.externalTenantId ?? ""} onChange={(event) => selectTenant.mutate({ provider, tenantId: event.target.value })} disabled={selectTenant.isPending}>
                      {tenants.map((tenant) => <option key={tenant.tenantId} value={tenant.tenantId}>{tenant.tenantName}</option>)}
                    </select>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {connected ? <>
                    <Button size="sm" variant="outline" onClick={() => testConnection.mutate(provider)} disabled={testConnection.isPending}><CheckCircle2 className="mr-1.5 h-3.5 w-3.5"/>Test</Button>
                    <Button size="sm" variant="outline" onClick={() => refresh.mutate(provider)} disabled={refresh.isPending}><RefreshCw className="mr-1.5 h-3.5 w-3.5"/>Refresh token</Button>
                    <Button size="sm" variant="ghost" onClick={() => disconnect.mutate(provider)} disabled={disconnect.isPending}><Unplug className="mr-1.5 h-3.5 w-3.5"/>Disconnect</Button>
                  </> : <Button size="sm" onClick={() => { setMessage(null); connect.mutate(provider); }} disabled={!item.configured || connect.isPending}>
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5"/>Connect {labels[provider]}
                  </Button>}
                </div>
                {connected && connection?.tokenExpiresAt && <p className="mt-3 text-[11px] text-muted-foreground">Token expiry: {new Date(connection.tokenExpiresAt).toLocaleString()}</p>}
                {connected && connection?.lastSyncedAt && <p className="mt-1 text-[11px] text-muted-foreground">Last sync: {new Date(connection.lastSyncedAt).toLocaleString()}</p>}
                {connected && <p className="mt-2 flex items-center gap-1.5 text-[10px] text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3 w-3"/>OAuth authorisation stored securely</p>}
              </div>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">Each provider must first be registered by the Ujumu operator. Its client ID, secret and exact callback URL must be configured on the server. This connection step does not upload, modify or sync invoices, expenses or payments.</p>
      </CardContent>
    </Card>
  );
}
