import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, MessageCircle, ShieldCheck } from "lucide-react";
import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";

interface NotificationPreference {
  eventType: NotificationEventType;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappRecipientPhone: string | null;
  whatsappConsentAt: string | null;
  whatsappTemplateName: string | null;
  whatsappTemplateLanguage: string | null;
  updatedAt: string | null;
}
interface NotificationDelivery {
  id: string;
  eventType: NotificationEventType;
  channel: "EMAIL" | "WHATSAPP";
  status: string;
  recipientMasked: string | null;
  errorCode: string | null;
  createdAt: string;
}
interface NotificationStatus {
  whatsapp: {
    enabled: boolean;
    dryRun: boolean;
    senderConfigured: boolean;
    sendingAvailable: boolean;
    graphApiVersion: string;
  };
  email: { configured: boolean };
}

const EVENT_LABELS: Record<NotificationEventType, string> = {
  RECONCILIATION_COMPLETED: "Reconciliation completed",
  EXCEPTION_CREATED: "Exception created",
  EXCEPTION_ASSIGNED: "Exception assigned",
  DOCUMENT_REQUEST_CREATED: "Document request created",
  DOCUMENT_REQUEST_OVERDUE: "Document request overdue",
};

export function NotificationSettingsPanel() {
  const { selectedBusiness, selectedBusinessId, isLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const queryClient = useQueryClient();
  const [eventType, setEventType] = React.useState<NotificationEventType>(NOTIFICATION_EVENT_TYPES[0]);
  const [whatsappEnabled, setWhatsappEnabled] = React.useState(false);
  const [phone, setPhone] = React.useState("");
  const [consent, setConsent] = React.useState(false);
  const [templateName, setTemplateName] = React.useState("");
  const [templateLanguage, setTemplateLanguage] = React.useState("en");
  const [message, setMessage] = React.useState<string | null>(null);

  const preferences = useQuery({
    queryKey: ["notification-preferences", selectedBusinessId],
    enabled: Boolean(selectedBusinessId),
    queryFn: async () => (await apiRequest<{ preferences: NotificationPreference[] }>(
      "/businesses/" + selectedBusinessId + "/notification-preferences"
    )).preferences,
  });
  const status = useQuery({
    queryKey: ["notification-status", selectedBusinessId],
    enabled: Boolean(selectedBusinessId),
    queryFn: async () => (await apiRequest<NotificationStatus>(
      "/businesses/" + selectedBusinessId + "/notification-status"
    )),
  });
  const deliveries = useQuery({
    queryKey: ["notification-deliveries", selectedBusinessId],
    enabled: Boolean(selectedBusinessId),
    queryFn: async () => (await apiRequest<{ deliveries: NotificationDelivery[] }>(
      "/businesses/" + selectedBusinessId + "/notification-deliveries?limit=20"
    )).deliveries,
  });

  const current = preferences.data?.find((item) => item.eventType === eventType);
  React.useEffect(() => {
    setWhatsappEnabled(current?.whatsappEnabled ?? false);
    setPhone(current?.whatsappRecipientPhone ?? "");
    setConsent(Boolean(current?.whatsappConsentAt));
    setTemplateName(current?.whatsappTemplateName ?? "");
    setTemplateLanguage(current?.whatsappTemplateLanguage ?? "en");
    setMessage(null);
  }, [eventType, current]);

  const save = useMutation({
    mutationFn: () => apiRequest<{ preference: NotificationPreference }>(
      "/businesses/" + selectedBusinessId + "/notification-preferences",
      {
        method: "PUT",
        body: JSON.stringify({
          eventType,
          emailEnabled: false,
          whatsappEnabled,
          whatsappRecipientPhone: whatsappEnabled ? phone : null,
          whatsappConsent: whatsappEnabled && consent,
          whatsappTemplateName: whatsappEnabled ? templateName : null,
          whatsappTemplateLanguage: whatsappEnabled ? templateLanguage : null,
        }),
      }
    ),
    onSuccess: async () => {
      setMessage("Notification preferences saved.");
      await queryClient.invalidateQueries({ queryKey: ["notification-preferences", selectedBusinessId] });
      await queryClient.invalidateQueries({ queryKey: ["notification-deliveries", selectedBusinessId] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not save notification preferences."),
  });

  const canWrite = selectedBusiness.accessRole !== "VIEWER";
  const whatsappStatus = status.data?.whatsapp;

  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted"><BellRing className="h-4 w-4" /></div>
          <div><CardTitle>Notifications</CardTitle><CardDescription>Configure event preferences and inspect delivery status for the selected client business.</CardDescription></div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <LoadingState label="Loading client businesses..." /> : isUnavailable ? (
          <ErrorState title="Business unavailable" description="Notification settings could not be loaded." onRetry={retryBusinessDirectory} />
        ) : !selectedBusinessId ? (
          <p className="text-sm text-muted-foreground">Select a client business to configure notifications.</p>
        ) : preferences.isPending || status.isPending ? <LoadingState label="Loading notification settings..." /> : preferences.isError || status.isError ? (
          <ErrorState description={(preferences.error ?? status.error)?.message ?? "Unable to load notification settings."} onRetry={() => { void preferences.refetch(); void status.refetch(); }} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{selectedBusiness.name}</Badge>
              {whatsappStatus?.sendingAvailable ? <Badge variant="success">WhatsApp sender configured</Badge> : <Badge variant="warning">WhatsApp unavailable</Badge>}
              {whatsappStatus?.dryRun ? <Badge variant="neutral">Dry run enabled</Badge> : null}
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 font-medium text-foreground"><ShieldCheck className="h-4 w-4 text-[#008F4C]" />Delivery safety</div>
              <p className="mt-1">WhatsApp requires a consented recipient, an approved template and server-side Meta credentials. The current sender is {whatsappStatus?.senderConfigured ? "configured" : "not configured"} and {whatsappStatus?.dryRun ? "dry-run mode is on, so no messages can be sent." : whatsappStatus?.sendingAvailable ? "live sending is enabled by environment configuration." : "live sending is unavailable."} A provider acceptance is not a delivery confirmation. Current configured Graph API version: {whatsappStatus?.graphApiVersion ?? "not available"}.</p>
              <p className="mt-1">Email is not configured. Enabling email delivery is unavailable in this build.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="notify-event">Event</Label>
                <select id="notify-event" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={eventType} onChange={(event) => setEventType(event.target.value as NotificationEventType)}>
                  {NOTIFICATION_EVENT_TYPES.map((value) => <option key={value} value={value}>{EVENT_LABELS[value]}</option>)}
                </select>
              </div>
              <div className="flex items-end rounded-md border p-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={whatsappEnabled} onChange={(event) => setWhatsappEnabled(event.target.checked)} disabled={!canWrite} /><MessageCircle className="h-4 w-4 text-[#16A34A]" />Enable WhatsApp for this event</label>
              </div>
              <div className="space-y-1.5"><Label htmlFor="notify-phone">Kenyan WhatsApp recipient</Label><Input id="notify-phone" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712 345 678 or +254..." disabled={!whatsappEnabled || !canWrite} /></div>
              <div className="space-y-1.5"><Label htmlFor="notify-template">Approved template name</Label><Input id="notify-template" value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="approved_template_name" disabled={!whatsappEnabled || !canWrite} /></div>
              <div className="space-y-1.5"><Label htmlFor="notify-language">Template language</Label><Input id="notify-language" value={templateLanguage} onChange={(event) => setTemplateLanguage(event.target.value)} placeholder="en" disabled={!whatsappEnabled || !canWrite} /></div>
              <div className="flex items-end">
                <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={!whatsappEnabled || !canWrite} /><span>I have recorded the recipient's explicit consent to receive these service notifications.</span></label>
              </div>
            </div>
            {!canWrite ? <p className="text-xs text-muted-foreground">This account can view notification preferences but cannot change them.</p> : null}
            {canWrite ? <div className="flex flex-wrap items-center gap-3"><Button onClick={() => save.mutate()} disabled={save.isPending || (whatsappEnabled && (!phone.trim() || !consent || !templateName.trim() || !templateLanguage.trim()))}>{save.isPending ? "Saving..." : "Save preferences"}</Button>{message ? <span role="status" className="text-xs text-muted-foreground">{message}</span> : null}</div> : null}
            <div className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Recent delivery attempts</h3>
              {deliveries.isPending ? <LoadingState label="Loading delivery history..." /> : deliveries.isError ? <ErrorState description={deliveries.error.message} onRetry={() => void deliveries.refetch()} /> : !deliveries.data?.length ? (
                <p className="text-xs text-muted-foreground">No delivery attempts recorded. Automatic event triggers are not yet connected.</p>
              ) : (
                <div className="space-y-2">{deliveries.data.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"><div><p className="font-medium">{EVENT_LABELS[item.eventType]} · {item.channel}</p><p className="text-muted-foreground">{item.recipientMasked ?? "No recipient"}{item.errorCode ? " · " + item.errorCode : ""} · {new Date(item.createdAt).toLocaleString("en-KE")}</p></div><Badge variant={item.status === "DELIVERED" || item.status === "READ" ? "success" : item.status === "FAILED" ? "danger" : "neutral"}>{item.status}</Badge></div>)}</div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
