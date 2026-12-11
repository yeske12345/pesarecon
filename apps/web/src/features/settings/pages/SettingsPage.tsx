import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, KeyRound, Plug, Settings2, ShieldCheck, UserRound } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { UjumuPanel, UjumuPanelHeader, UjumuPill } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-context";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";
import { WorkspaceTeamPanel } from "../components/WorkspaceTeamPanel";
import { NotificationSettingsPanel } from "../components/NotificationSettingsPanel";
import { IntegrationsSettingsPanel } from "@/features/integrations/components/IntegrationsSettingsPanel";
import { ApiAccessSettingsPanel } from "@/features/integrations/components/ApiAccessSettingsPanel";

const SETTINGS_SECTIONS = [
  { id: "settings-profile", label: "Personal profile", icon: UserRound },
  { id: "settings-practice", label: "Practice details", icon: Building2 },
  { id: "settings-team", label: "Team & access", icon: ShieldCheck },
  { id: "settings-notifications", label: "Notifications", icon: Settings2 },
  { id: "settings-integrations", label: "Integrations", icon: Plug },
  { id: "settings-api", label: "API access", icon: KeyRound },
] as const;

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
    <div className="ujumu-redesign space-y-6">
      <PageHeader title="Account & Practice Settings" description="Manage your personal login, accounting practice and team access." />

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-4 lg:self-start">
          <UjumuPanel className="p-2">
            <ul className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
              {SETTINGS_SECTIONS.map((section) => {
                const Icon = section.icon;
                return (
                  <li key={section.id} className="shrink-0 lg:shrink">
                    <a
                      href={`#${section.id}`}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-[var(--uj-neutral-bg)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {section.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </UjumuPanel>
        </nav>

        <div className="min-w-0 space-y-6">
          <section id="settings-profile" className="scroll-mt-6">
            <UjumuPanel>
              <UjumuPanelHeader
                icon={<UserRound />}
                eyebrow="Your identity"
                title="Personal profile"
                description="Your Ujumu login identity, used across every practice you belong to."
                action={<UjumuPill tone={user?.isActive ? "success" : "neutral"}>{user?.isActive ? "Active" : "Inactive"}</UjumuPill>}
              />
              <div className="grid gap-4 p-5 pt-4 sm:grid-cols-2">
                <div className="space-y-1"><Label>Full name</Label><p className="text-sm font-medium text-foreground">{user?.fullName ?? "Not available"}</p></div>
                <div className="space-y-1"><Label>Email address</Label><p className="break-all text-sm font-medium text-foreground">{user?.email ?? "Not available"}</p></div>
                <div className="space-y-1"><Label>Account status</Label><p className="text-sm font-medium text-foreground">{user?.isActive ? "Active" : "Inactive"}</p></div>
                <div className="space-y-1"><Label>Member since</Label><p className="text-sm font-medium text-foreground">{user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" }) : "Not available"}</p></div>
              </div>
            </UjumuPanel>
          </section>

          <section id="settings-practice" className="scroll-mt-6">
            <UjumuPanel>
              <UjumuPanelHeader
                icon={<Building2 />}
                eyebrow="Workspace"
                title="Practice details"
                description="Each practice has its own clients, team and financial records."
              />
              <div className="p-5 pt-4">
                <form className="max-w-xl space-y-3" onSubmit={(event) => { event.preventDefault(); setSavedMessage(null); if (canRename && selectedWorkspaceId && workspaceName.trim().length >= 2) renameWorkspace.mutate(workspaceName.trim()); }}>
                  <div className="space-y-1.5"><Label htmlFor="practice-name">Practice name</Label><Input id="practice-name" value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} disabled={!canRename} minLength={2} maxLength={255} required /></div>
                  {!canRename && <p className="text-xs text-muted-foreground">Only the practice owner can rename this workspace.</p>}
                  <div className="flex items-center gap-3"><Button type="submit" disabled={!canRename || workspaceName.trim().length < 2 || renameWorkspace.isPending}>{renameWorkspace.isPending ? "Saving..." : "Save practice name"}</Button>{savedMessage && <span role="status" className="text-xs text-muted-foreground">{savedMessage}</span>}</div>
                </form>
              </div>
            </UjumuPanel>
          </section>

          <section id="settings-team" className="scroll-mt-6">
            <WorkspaceTeamPanel />
          </section>

          <section id="settings-notifications" className="scroll-mt-6">
            <NotificationSettingsPanel />
          </section>

          <section id="settings-integrations" className="scroll-mt-6">
            <IntegrationsSettingsPanel />
          </section>

          <section id="settings-api" className="scroll-mt-6">
            <ApiAccessSettingsPanel />
          </section>
        </div>
      </div>
    </div>
  );
}
