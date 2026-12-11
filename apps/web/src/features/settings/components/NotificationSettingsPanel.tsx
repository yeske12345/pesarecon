import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, MessageCircle, ShieldCheck } from "lucide-react";
import { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from "@ujumu/shared";
import { UjumuEmpty, UjumuPanel, UjumuPanelHeader, UjumuPill, UjumuTrustStrip } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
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
    <UjumuPanel>
      <UjumuPanelHeader
        icon={<BellRing />}
        eyebrow="Client alerts"
        title="Notifications"
        description="Configure event preferences and inspect delivery status for the selected client business."
        action={selectedBusinessId ? <UjumuPill tone="neutral">{selectedBusiness.name}</UjumuPill> : null}
      />
      <div className="space-y-4 p-5 pt-4">
        {isLoading ? <LoadingState label="Loading client businesses..." /> : isUnavailable ? (
          <ErrorState title="Business unavailable" description="Notification settings could not be loaded." onRetry={retryBusinessDirectory} />
        ) : !selectedBusinessId ? (
          <p className="text-sm text-muted-foreground">Select a client business to configure notifications.</p>
        ) : preferences.isPending || status.isPending ? <LoadingState label="Loading notification settings..." /> : preferences.isError || status.isError ? (
          <ErrorState description={(preferences.error ?? status.error)?.message ?? "Unable to load notification settings."} onRetry={() => { void preferences.refetch(); void status.refetch(); }} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {whatsappStatus?.sendingAvailable ? <UjumuPill tone="success">WhatsApp sender configured</UjumuPill> : <UjumuPill tone="review">WhatsApp unavailable</UjumuPill>}
              {whatsappStatus?.dryRun ? <UjumuPill tone="neutral">Dry run enabled</UjumuPill> : null}
            </div>
            <UjumuTrustStrip icon={<ShieldCheck />} title="Delivery safety" tone="info">
              <p>WhatsApp requires a consented recipient, an approved template and server-side Meta credentials. The current sender is {whatsappStatus?.senderConfigured ? "configured" : "not configured"} and {whatsappStatus?.dryRun ? "dry-run mode is on, so no messages can be sent." : whatsappStatus?.sendingAvailable ? "live sending is enabled by environment configuration." : "live sending is unavailable."} A provider acceptance is not a delivery confirmation. Current configured Graph API version: {whatsappStatus?.graphApiVersion ?? "not available"}.</p>
              <p className="mt-1">Email is not configured. Enabling email delivery is unavailable in this build.</p>
            </UjumuTrustStrip>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="notify-event">Event</Label>
                <select id="notify-event" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={eventType} onChange={(event) => setEventType(event.target.value as NotificationEventType)}>
                  {NOTIFICATION_EVENT_TYPES.map((value) => <option key={value} value={value}>{EVENT_LABELS[value]}</option>)}
                </select>
              </div>
              <div className="flex items-end rounded-xl border border-border/70 p-3">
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
            <div className="space-y-2 border-t border-border/60 pt-4">
              <h3 className="text-sm font-semibold">Recent delivery attempts</h3>
              {deliveries.isPending ? <LoadingState label="Loading delivery history..." /> : deliveries.isError ? <ErrorState description={deliveries.error.message} onRetry={() => void deliveries.refetch()} /> : !deliveries.data?.length ? (
                <UjumuEmpty icon={<BellRing />} title="No delivery attempts recorded" description="Automatic event triggers are not yet connected." />
              ) : (
                <div className="space-y-2">{deliveries.data.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 px-3 py-2 text-xs"><div><p className="font-medium">{EVENT_LABELS[item.eventType]} · {item.channel}</p><p className="text-muted-foreground">{item.recipientMasked ?? "No recipient"}{item.errorCode ? " · " + item.errorCode : ""} · {new Date(item.createdAt).toLocaleString("en-KE")}</p></div><UjumuPill tone={item.status === "DELIVERED" || item.status === "READ" ? "success" : item.status === "FAILED" ? "blocked" : "neutral"}>{item.status}</UjumuPill></div>)}</div>
              )}
            </div>
          </>
        )}
      </div>
    </UjumuPanel>
  );
}
