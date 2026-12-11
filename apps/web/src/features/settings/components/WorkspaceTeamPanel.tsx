import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Copy, Mail, Shield, UserMinus, Users } from "lucide-react";
import { UjumuEmpty, UjumuPanel, UjumuPanelHeader, UjumuPill, UjumuTrustStrip } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";

interface TeamMember { userId: string; email: string; fullName: string; role: "OWNER" | "ADMIN" | "MEMBER"; businessAccess: Array<{ businessId: string; businessName: string; role: "BUSINESS_ADMIN" | "ACCOUNTANT" | "VIEWER" }>; }
interface Invitation { id: string; email: string; workspaceRole: "ADMIN" | "MEMBER"; businessRole: string | null; expiresAt: string; }

export function WorkspaceTeamPanel() {
  const queryClient = useQueryClient();
  const { selectedWorkspace, selectedWorkspaceId, businesses } = useBusinessContext();
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState("ACCOUNTANT");
  const [businessIds, setBusinessIds] = React.useState<string[]>([]);
  const [inviteLink, setInviteLink] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const canManage = selectedWorkspace?.role === "OWNER" || selectedWorkspace?.role === "ADMIN";
  const members = useQuery({ queryKey: ["workspace-members", selectedWorkspaceId], queryFn: () => apiRequest<{ members: TeamMember[] }>(`/workspaces/${selectedWorkspaceId}/members`).then((r) => r.members), enabled: Boolean(selectedWorkspaceId && canManage), retry: false });
  const invitations = useQuery({ queryKey: ["workspace-invitations", selectedWorkspaceId], queryFn: () => apiRequest<{ invitations: Invitation[] }>(`/workspaces/${selectedWorkspaceId}/invitations`).then((r) => r.invitations), enabled: Boolean(selectedWorkspaceId && canManage), retry: false });
  const createInvite = useMutation({
    mutationFn: () => apiRequest<{ invitation: Invitation; token: string }>(`/workspaces/${selectedWorkspaceId}/invitations`, { method: "POST", body: JSON.stringify({ email, role, businessIds: role === "ADMIN" ? [] : businessIds }) }),
    onSuccess: async (result) => { setInviteLink(`${window.location.origin}/workspace/add?token=${encodeURIComponent(result.token)}`); setEmail(""); setBusinessIds([]); await queryClient.invalidateQueries({ queryKey: ["workspace-invitations", selectedWorkspaceId] }); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Unable to create invitation."),
  });
  const revoke = useMutation({ mutationFn: (id: string) => apiRequest<{ revoked: boolean }>(`/workspaces/${selectedWorkspaceId}/invitations/${id}`, { method: "DELETE" }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["workspace-invitations", selectedWorkspaceId] }) });
  const remove = useMutation({ mutationFn: (userId: string) => apiRequest<{ removed: boolean }>(`/workspaces/${selectedWorkspaceId}/members/${userId}`, { method: "DELETE" }), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["workspace-members", selectedWorkspaceId] }); await queryClient.invalidateQueries({ queryKey: ["businesses"] }); } });
  const changeRole = useMutation({ mutationFn: ({ userId, role }: { userId: string; role: "ADMIN" | "MEMBER" }) => apiRequest<{ updated: boolean }>(`/workspaces/${selectedWorkspaceId}/members/${userId}`, { method: "PUT", body: JSON.stringify({ role }) }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["workspace-members", selectedWorkspaceId] }) });
  if (!selectedWorkspace) return <UjumuPanel><div className="p-5 text-sm text-muted-foreground">Create or select an account to manage its team.</div></UjumuPanel>;
  if (!canManage) return <UjumuPanel><UjumuPanelHeader icon={<Users />} title="Team & access" description="Only practice owners and admins can manage team membership." /></UjumuPanel>;
  return <div className="space-y-5">
    <UjumuPanel>
      <UjumuPanelHeader icon={<Users />} eyebrow="Collaboration" title="Team & access" description={<>Invite colleagues into {selectedWorkspace.name}. Each person uses their own Ujumu login.</>} />
      <div className="space-y-4 p-5 pt-4">
        <form className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); setError(null); setInviteLink(null); createInvite.mutate(); }}><div className="space-y-1.5"><Label htmlFor="team-email">Colleague's email</Label><Input id="team-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="accountant@example.com" required/></div><div className="space-y-1.5"><Label htmlFor="team-role">Role</Label><select id="team-role" value={role} onChange={(event) => setRole(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="ACCOUNTANT">Accountant</option><option value="CLIENT_ADMIN">Client admin</option><option value="VIEWER">Viewer</option>{selectedWorkspace.role === "OWNER" && <option value="ADMIN">Practice admin</option>}</select></div><Button type="submit" disabled={!email.includes("@") || createInvite.isPending}><Mail className="mr-2 h-4 w-4"/>{createInvite.isPending ? "Creating..." : "Create invitation"}</Button></form>
        {role !== "ADMIN" && <div className="space-y-2"><Label>Client business access</Label><p className="text-xs text-muted-foreground">Choose which clients this person can work with. Leave all unchecked to invite them without client access until you assign clients later.</p><div className="grid max-h-48 gap-2 overflow-y-auto overscroll-contain rounded-xl border border-border/70 p-3 sm:grid-cols-2">{businesses.map((business) => <label key={business.id} className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm"><input type="checkbox" checked={businessIds.includes(business.id)} onChange={(event) => setBusinessIds((current) => event.target.checked ? [...current, business.id] : current.filter((id) => id !== business.id))}/><span>{business.name}</span></label>)}</div></div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {inviteLink && <UjumuTrustStrip icon={<Mail />} title="Invitation created" tone="success"><p>Share this private link with the invited person. It expires in seven days and only works for the email address you entered. Email delivery is not configured yet.</p><div className="mt-2 flex gap-2"><Input readOnly value={inviteLink} className="text-xs"/><Button type="button" variant="outline" size="icon" aria-label="Copy invitation link" onClick={() => void navigator.clipboard.writeText(inviteLink)}><Copy className="h-4 w-4"/></Button></div></UjumuTrustStrip>}
      </div>
    </UjumuPanel>
    <UjumuPanel>
      <UjumuPanelHeader icon={<Users />} title="Members" description="People who currently belong to this practice." action={<UjumuPill tone="neutral">{members.data?.length ?? 0}</UjumuPill>} />
      <div className="space-y-2 p-5 pt-4">
        {members.isPending ? <p className="text-sm text-muted-foreground">Loading members...</p> : members.data?.length ? members.data.map((member) => <div key={member.userId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{member.fullName}</p><p className="truncate text-xs text-muted-foreground">{member.email}</p><p className="mt-1 text-[11px] text-muted-foreground">{member.role === "OWNER" || member.role === "ADMIN" ? "All client businesses" : member.businessAccess?.length ? member.businessAccess.map((access) => `${access.businessName} · ${access.role === "BUSINESS_ADMIN" ? "Client admin" : access.role === "ACCOUNTANT" ? "Accountant" : "Viewer"}`).join(" · ") : "No client access assigned"}</p></div><div className="flex shrink-0 items-center gap-2">{selectedWorkspace.role === "OWNER" && member.role !== "OWNER" ? <select aria-label={`Role for ${member.fullName}`} value={member.role} disabled={changeRole.isPending} onChange={(event) => changeRole.mutate({ userId: member.userId, role: event.target.value as "ADMIN" | "MEMBER" })} className="h-8 rounded-md border border-input bg-background px-2 text-xs"><option value="MEMBER">Member</option><option value="ADMIN">Admin</option></select> : <UjumuPill tone="neutral">{member.role === "OWNER" ? "Owner" : member.role === "ADMIN" ? "Practice admin" : "Member"}</UjumuPill>}{member.role !== "OWNER" && (selectedWorkspace.role === "OWNER" || member.role !== "ADMIN") && <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${member.fullName}`} disabled={remove.isPending} onClick={() => { if (window.confirm(`Remove ${member.fullName} from ${selectedWorkspace.name}? They will lose access to this practice and its client records.`)) remove.mutate(member.userId); }}><UserMinus className="h-4 w-4 text-destructive"/></Button>}</div></div>) : <UjumuEmpty icon={<Users />} title="No members yet" description="Invite a colleague to collaborate in this practice." />}
      </div>
    </UjumuPanel>
    <UjumuPanel>
      <UjumuPanelHeader icon={<Mail />} title="Pending invitations" description="Invitations that have not yet been accepted." action={<UjumuPill tone={invitations.data?.length ? "review" : "neutral"}>{invitations.data?.length ?? 0}</UjumuPill>} />
      <div className="space-y-2 p-5 pt-4">
        {invitations.isPending ? <p className="text-sm text-muted-foreground">Loading invitations...</p> : invitations.data?.length ? invitations.data.map((invite) => <div key={invite.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{invite.email}</p><p className="text-xs text-muted-foreground">{invite.workspaceRole === "ADMIN" ? "Practice admin" : invite.businessRole === "BUSINESS_ADMIN" ? "Client admin" : invite.businessRole === "VIEWER" ? "Viewer" : "Accountant"} · Expires {new Date(invite.expiresAt).toLocaleDateString("en-KE")}</p></div><Button type="button" size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(invite.id)}>Revoke</Button></div>) : <UjumuEmpty icon={<Mail />} title="No pending invitations" description="Invitations you create will appear here until they are accepted." />}
      </div>
    </UjumuPanel>
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">To change which client businesses a member can access, use <Link to="/businesses" className="font-medium text-[#008F4C] underline underline-offset-2">Client Businesses</Link>.</p>
      <p className="flex items-start gap-2 text-xs text-muted-foreground"><Shield className="mt-0.5 h-4 w-4 shrink-0"/>Owners retain full control. Practice admins can manage members and client operations, but cannot remove the owner or invite another admin. Accountants and viewers only see client businesses explicitly assigned to them.</p>
    </div>
  </div>;
}
