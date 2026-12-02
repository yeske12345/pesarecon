import * as React from "react";
import { Trash2, UserPlus } from "lucide-react";
import type { BusinessMembershipRole } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BusinessMember, WorkspaceMember } from "../hooks/use-business-members";

interface Props {
  members: BusinessMember[];
  workspaceMembers: WorkspaceMember[];
  onAssign: (userId: string, role: BusinessMembershipRole) => Promise<void>;
  onChangeRole: (userId: string, role: BusinessMembershipRole) => Promise<void>;
  onRemove: (userId: string) => Promise<void>;
}

export function BusinessMembershipManager({ members, workspaceMembers, onAssign, onChangeRole, onRemove }: Props) {
  const [userId, setUserId] = React.useState("");
  const [role, setRole] = React.useState<BusinessMembershipRole>("ACCOUNTANT");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const available = workspaceMembers.filter((member) => !members.some((assigned) => assigned.userId === member.userId));

  const assign = async () => {
    if (!userId) return;
    setSaving(true); setError(null);
    try { await onAssign(userId, role); setUserId(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to assign this member."); }
    finally { setSaving(false); }
  };

  const removeMember = async (member: BusinessMember) => {
    if (!window.confirm("Remove " + member.fullName + " from this client business? Their workspace access and existing audit history will remain unchanged.")) return;
    setError(null);
    try { await onRemove(member.userId); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to remove this member."); }
  };

  const changeRole = async (memberId: string, nextRole: BusinessMembershipRole) => {
    setError(null);
    try { await onChangeRole(memberId, nextRole); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update this member."); }
  };

  return <Card>
    <CardHeader><CardTitle>Business Access</CardTitle><CardDescription>Choose which workspace members can access this client and what they can do.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {members.length ? <div className="ujumu-scroll-region max-h-[min(45vh,460px)] divide-y divide-border overflow-y-auto overscroll-contain px-3">{members.map((member) => <div key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
        <div className="min-w-0"><p className="truncate text-sm font-medium text-foreground">{member.fullName}</p><p className="truncate text-xs text-muted-foreground">{member.email}</p></div>
        <div className="flex items-center gap-2"><Select value={member.role} onValueChange={(value) => void changeRole(member.userId, value as BusinessMembershipRole)}><SelectTrigger aria-label={`Role for ${member.fullName}`} className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="BUSINESS_ADMIN">Business admin</SelectItem><SelectItem value="ACCOUNTANT">Accountant</SelectItem><SelectItem value="VIEWER">Viewer</SelectItem></SelectContent></Select><Button size="icon" variant="ghost" aria-label={`Remove ${member.fullName}`} onClick={() => void removeMember(member)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>
      </div>)}</div> : <p className="text-sm text-muted-foreground">No members have been assigned yet.</p>}
      <div className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center">
        <Select value={userId} onValueChange={setUserId} disabled={available.length === 0}><SelectTrigger aria-label="Workspace member to add" className="flex-1"><SelectValue placeholder={available.length ? "Select a workspace member" : "No unassigned workspace members"} /></SelectTrigger><SelectContent>{available.length ? available.map((member) => <SelectItem key={member.userId} value={member.userId}>{member.fullName} · {member.email}</SelectItem>) : <SelectItem value="__no-available-members" disabled>All workspace members are already assigned.</SelectItem>}</SelectContent></Select>
        <Select value={role} onValueChange={(value) => setRole(value as BusinessMembershipRole)}><SelectTrigger aria-label="New member role" className="w-full sm:w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="BUSINESS_ADMIN">Business admin</SelectItem><SelectItem value="ACCOUNTANT">Accountant</SelectItem><SelectItem value="VIEWER">Viewer</SelectItem></SelectContent></Select>
        <Button onClick={() => void assign()} disabled={!userId || saving || available.length === 0}><UserPlus className="h-4 w-4" />{saving ? "Adding..." : "Add member"}</Button>
      </div>
      {available.length === 0 && <p className="text-xs text-muted-foreground">All workspace members are already assigned to this business.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>;
}
