import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Plus, Trash2, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";

const scopes = ["businesses:read", "customers:read", "invoices:read", "transactions:read", "expenses:read"] as const;
const events = ["reconciliation.completed", "exception.created", "exception.assigned", "document_request.created", "document_request.overdue"] as const;
type Scope = typeof scopes[number];
type Event = typeof events[number];
interface ApiKeyRow { id: string; name: string; keyPrefix: string; lastFour: string; scopes: Scope[]; status: "ACTIVE" | "REVOKED"; expiresAt: string | null; lastUsedAt: string | null; createdAt: string; }
interface WebhookRow { id: string; url: string; description: string | null; events: Event[]; isActive: boolean; createdAt: string; }

function copyValue(value: string) {
  void navigator.clipboard?.writeText(value);
}

export function ApiAccessSettingsPanel() {
  const { selectedBusinessId } = useBusinessContext();
  const businessId = selectedBusinessId;
  const queryClient = useQueryClient();
  const [keyName, setKeyName] = React.useState("Ujumu API key");
  const [selectedScopes, setSelectedScopes] = React.useState<Scope[]>(["businesses:read", "customers:read", "invoices:read", "transactions:read"]);
  const [keyExpiry, setKeyExpiry] = React.useState("");
  const [webhookUrl, setWebhookUrl] = React.useState("");
  const [webhookDescription, setWebhookDescription] = React.useState("");
  const [selectedEvents, setSelectedEvents] = React.useState<Event[]>(["reconciliation.completed", "exception.created", "exception.assigned", "document_request.created"]);
  const [revealedSecret, setRevealedSecret] = React.useState<string | null>(null);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const keysQuery = useQuery({ queryKey: ["api-keys", businessId], queryFn: () => apiRequest<{ apiKeys: ApiKeyRow[] }>(`/businesses/${businessId}/api-keys`), enabled: Boolean(businessId && businessId !== "none") });
  const webhooksQuery = useQuery({ queryKey: ["webhook-endpoints", businessId], queryFn: () => apiRequest<{ endpoints: WebhookRow[] }>(`/businesses/${businessId}/webhook-endpoints`), enabled: Boolean(businessId && businessId !== "none") });

  const createKey = useMutation({
    mutationFn: () => apiRequest<{ apiKey: ApiKeyRow; secret: string }>(`/businesses/${businessId}/api-keys`, {
      method: "POST", body: JSON.stringify({ name: keyName, scopes: selectedScopes, ...(keyExpiry ? { expiresAt: new Date(`${keyExpiry}T23:59:59.999Z`).toISOString() } : {}) }),
    }),
    onSuccess: async (result) => { setRevealedSecret(result.secret); setMessage("API key created. Copy the secret now. It cannot be viewed again."); await queryClient.invalidateQueries({ queryKey: ["api-keys", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not create API key."),
  });
  const revokeKey = useMutation({
    mutationFn: (keyId: string) => apiRequest<{ revoked: boolean }>(`/businesses/${businessId}/api-keys/${keyId}/revoke`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: async () => { setMessage("API key revoked."); await queryClient.invalidateQueries({ queryKey: ["api-keys", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not revoke API key."),
  });
  const createWebhook = useMutation({
    mutationFn: () => apiRequest<{ endpoint: WebhookRow; signingSecret: string }>(`/businesses/${businessId}/webhook-endpoints`, {
      method: "POST", body: JSON.stringify({ url: webhookUrl, description: webhookDescription || undefined, events: selectedEvents }),
    }),
    onSuccess: async (result) => { setRevealedWebhookSecret(result.signingSecret); setWebhookUrl(""); setWebhookDescription(""); setMessage("Webhook created. Copy the signing secret now. It cannot be viewed again."); await queryClient.invalidateQueries({ queryKey: ["webhook-endpoints", businessId] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not create webhook."),
  });
  const updateWebhook = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => apiRequest<{ endpoint: WebhookRow }>(`/businesses/${businessId}/webhook-endpoints/${id}`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["webhook-endpoints", businessId] }); },
  });
  const deleteWebhook = useMutation({
    mutationFn: (id: string) => apiRequest<{ deleted: boolean }>(`/businesses/${businessId}/webhook-endpoints/${id}`, { method: "DELETE" }),
    onSuccess: async () => { setMessage("Webhook endpoint deleted."); await queryClient.invalidateQueries({ queryKey: ["webhook-endpoints", businessId] }); },
  });

  const toggle = <T extends string>(value: T, current: T[], setter: (next: T[]) => void) => setter(current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  return (
    <div className="max-w-4xl space-y-4">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-[#008F4C]"/>Public API keys</CardTitle><CardDescription>Create read-only keys for approved integrations. Secrets are only shown once and cannot be recovered.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {message && <p role="status" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{message}</p>}
          {revealedSecret && <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3"><p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Copy this API key now</p><div className="flex gap-2"><Input value={revealedSecret} readOnly className="font-mono text-xs"/><Button type="button" size="icon" variant="outline" aria-label="Copy API key" onClick={() => copyValue(revealedSecret)}><Copy className="h-4 w-4"/></Button></div><Button type="button" size="sm" variant="ghost" onClick={() => setRevealedSecret(null)}>I have saved it</Button></div>}
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); setMessage(null); createKey.mutate(); }}>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="api-key-name">Key name</Label><Input id="api-key-name" value={keyName} onChange={(event) => setKeyName(event.target.value)} minLength={2} maxLength={100} required/></div><div className="space-y-1.5"><Label htmlFor="api-key-expiry">Expiry (optional)</Label><Input id="api-key-expiry" type="date" min={new Date().toISOString().slice(0,10)} value={keyExpiry} onChange={(event) => setKeyExpiry(event.target.value)}/></div></div>
            <fieldset className="space-y-2"><legend className="text-xs font-semibold text-foreground">Read permissions</legend><div className="grid gap-2 sm:grid-cols-2">{scopes.map((scope) => <label key={scope} className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={selectedScopes.includes(scope)} onChange={() => toggle(scope,selectedScopes,setSelectedScopes)} className="accent-[#008F4C]"/>{scope}</label>)}</div></fieldset>
            <Button type="submit" size="sm" disabled={createKey.isPending || keyName.trim().length < 2 || selectedScopes.length === 0}><Plus className="mr-1.5 h-3.5 w-3.5"/>{createKey.isPending ? "Creating..." : "Create API key"}</Button>
          </form>
          <div className="space-y-2 border-t border-border pt-3"><p className="text-xs font-semibold text-foreground">Existing keys</p>{keysQuery.isLoading ? <p className="text-xs text-muted-foreground">Loading keys...</p> : keysQuery.isError ? <p className="text-xs text-destructive">{keysQuery.error.message}</p> : keysQuery.data?.apiKeys.length ? keysQuery.data.apiKeys.map((key) => <div key={key.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5"><div className="min-w-0"><p className="text-sm font-medium text-foreground">{key.name} <span className="ml-1 font-mono text-[10px] text-muted-foreground">{key.keyPrefix}…{key.lastFour}</span></p><p className="mt-1 text-[10px] text-muted-foreground">{key.scopes.join(" · ")} · {key.lastUsedAt ? `Last used ${new Date(key.lastUsedAt).toLocaleDateString()}` : "Never used"}</p></div><div className="flex items-center gap-2"><span className={`text-[10px] font-semibold ${key.status === "ACTIVE" ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}`}>{key.status}</span>{key.status === "ACTIVE" && <Button type="button" size="sm" variant="ghost" onClick={() => revokeKey.mutate(key.id)} disabled={revokeKey.isPending}>Revoke</Button>}</div></div>) : <p className="text-xs text-muted-foreground">No API keys for this business yet.</p>}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Webhook className="h-4 w-4 text-[#008F4C]"/>Webhook endpoints</CardTitle><CardDescription>Send signed event notifications to your HTTPS endpoint. Delivery is at-least-once, so your receiver should deduplicate event IDs.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {revealedWebhookSecret && <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3"><p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Copy this signing secret now</p><div className="flex gap-2"><Input value={revealedWebhookSecret} readOnly className="font-mono text-xs"/><Button type="button" size="icon" variant="outline" aria-label="Copy webhook secret" onClick={() => copyValue(revealedWebhookSecret)}><Copy className="h-4 w-4"/></Button></div><Button type="button" size="sm" variant="ghost" onClick={() => setRevealedWebhookSecret(null)}>I have saved it</Button></div>}
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); createWebhook.mutate(); }}>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="webhook-url">HTTPS destination URL</Label><Input id="webhook-url" type="url" placeholder="https://example.com/ujumu-events" value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} required/></div><div className="space-y-1.5"><Label htmlFor="webhook-description">Description (optional)</Label><Input id="webhook-description" value={webhookDescription} onChange={(event) => setWebhookDescription(event.target.value)} maxLength={200}/></div></div>
            <fieldset className="space-y-2"><legend className="text-xs font-semibold text-foreground">Events to send</legend><div className="grid gap-2 sm:grid-cols-2">{events.map((eventName) => <label key={eventName} className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={selectedEvents.includes(eventName)} onChange={() => toggle(eventName,selectedEvents,setSelectedEvents)} className="accent-[#008F4C]"/>{eventName}</label>)}</div></fieldset>
            <Button type="submit" size="sm" disabled={createWebhook.isPending || !webhookUrl || selectedEvents.length === 0}><Plus className="mr-1.5 h-3.5 w-3.5"/>{createWebhook.isPending ? "Creating..." : "Add webhook endpoint"}</Button>
          </form>
          <div className="space-y-2 border-t border-border pt-3"><p className="text-xs font-semibold text-foreground">Configured endpoints</p>{webhooksQuery.isLoading ? <p className="text-xs text-muted-foreground">Loading endpoints...</p> : webhooksQuery.isError ? <p className="text-xs text-destructive">{webhooksQuery.error.message}</p> : webhooksQuery.data?.endpoints.length ? webhooksQuery.data.endpoints.map((endpoint) => <div key={endpoint.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5"><div className="min-w-0"><p className="break-all text-sm font-medium text-foreground">{endpoint.description || endpoint.url}</p><p className="mt-1 break-all text-[10px] text-muted-foreground">{endpoint.url} · {endpoint.events.join(", ")}</p></div><div className="flex items-center gap-2"><Button type="button" size="sm" variant="outline" onClick={() => updateWebhook.mutate({id:endpoint.id,isActive:!endpoint.isActive})} disabled={updateWebhook.isPending}>{endpoint.isActive ? "Disable" : "Enable"}</Button><Button type="button" size="icon" variant="ghost" aria-label="Delete webhook" onClick={() => { if (window.confirm("Delete this webhook endpoint?")) deleteWebhook.mutate(endpoint.id); }} disabled={deleteWebhook.isPending}><Trash2 className="h-4 w-4"/></Button></div></div>) : <p className="text-xs text-muted-foreground">No webhook endpoints configured.</p>}</div>
        </CardContent>
      </Card>
    </div>
  );
}
