import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, UserRound } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-context";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";
import { ReportBrandingPanel } from "@/features/reports/components/ReportBrandingPanel";
import { WorkspaceTeamPanel } from "../components/WorkspaceTeamPanel";
import { NotificationSettingsPanel } from "../components/NotificationSettingsPanel";
import { IntegrationsSettingsPanel } from "@/features/integrations/components/IntegrationsSettingsPanel";
import { ApiAccessSettingsPanel } from "@/features/integrations/components/ApiAccessSettingsPanel";

export function SettingsPage() {
  const { user } = useAuth();
  const { selectedWorkspace, selectedWorkspaceId } = useBusinessContext();
  const queryClient = useQueryClient();
  const [workspaceName, setWorkspaceName] = React.useState(selectedWorkspace?.name ?? "");
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const canRename = selectedWorkspace?.role === "OWNER";

  React.useEffect(() => {
    setWorkspaceName(selectedWorkspace?.name ?? "");
    setSavedMessage(null);
  }, [selectedWorkspace?.id, selectedWorkspace?.name]);

  const renameWorkspace = useMutation({
    mutationFn: (name: string) => apiRequest<{ workspace: { id: string; name: string } }>(`/workspaces/${selectedWorkspaceId}`, { method: "PATCH", body: JSON.stringify({ name }) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      setSavedMessage("Practice name updated.");
    },
    onError: (reason) => setSavedMessage(reason instanceof Error ? reason.message : "Unable to update practice name."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Account & Practice Settings" description="Manage your personal login, accounting practice and team access." />

      <Card className="max-w-3xl">
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#dff3e7] text-[#12643b] dark:bg-[#244a35] dark:text-[#b9f2ce]"><UserRound className="h-4 w-4" /></div>
            <div><CardTitle>Personal profile</CardTitle><CardDescription>Your Ujumu login identity, used across every practice you belong to.</CardDescription></div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1"><Label>Full name</Label><p className="text-sm font-medium text-foreground">{user?.fullName ?? "Not available"}</p></div>
          <div className="space-y-1"><Label>Email address</Label><p className="break-all text-sm font-medium text-foreground">{user?.email ?? "Not available"}</p></div>
          <div className="space-y-1"><Label>Account status</Label><p className="text-sm font-medium text-foreground">{user?.isActive ? "Active" : "Inactive"}</p></div>
          <div className="space-y-1"><Label>Member since</Label><p className="text-sm font-medium text-foreground">{user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" }) : "Not available"}</p></div>
        </CardContent>
      </Card>

      <Card className="max-w-3xl">
        <CardHeader><div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-[#008F4C]"/><CardTitle>Practice details</CardTitle></div><CardDescription>Each practice has its own clients, team and financial records.</CardDescription></CardHeader>
        <CardContent>
          <form className="max-w-xl space-y-3" onSubmit={(event) => { event.preventDefault(); setSavedMessage(null); if (canRename && selectedWorkspaceId && workspaceName.trim().length >= 2) renameWorkspace.mutate(workspaceName.trim()); }}>
            <div className="space-y-1.5"><Label htmlFor="practice-name">Practice name</Label><Input id="practice-name" value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} disabled={!canRename} minLength={2} maxLength={255} required /></div>
            {!canRename && <p className="text-xs text-muted-foreground">Only the practice owner can rename this workspace.</p>}
            <div className="flex items-center gap-3"><Button type="submit" disabled={!canRename || workspaceName.trim().length < 2 || renameWorkspace.isPending}>{renameWorkspace.isPending ? "Saving..." : "Save practice name"}</Button>{savedMessage && <span role="status" className="text-xs text-muted-foreground">{savedMessage}</span>}</div>
          </form>
        </CardContent>
      </Card>

      <ReportBrandingPanel />

      <NotificationSettingsPanel />

      <IntegrationsSettingsPanel />

      <ApiAccessSettingsPanel />

      <WorkspaceTeamPanel />
    </div>
  );
}
