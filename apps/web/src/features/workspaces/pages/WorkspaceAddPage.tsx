import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Building2, CheckCircle2, Plus, Users } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api-client";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useAuth } from "@/features/auth/auth-context";

export function WorkspaceAddPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const { workspaces, setSelectedWorkspaceId } = useBusinessContext();
  const { user } = useAuth();
  const returnTo = `/workspace/add${params.get("token") ? `?token=${encodeURIComponent(params.get("token")!)}` : ""}`;
  const [name, setName] = React.useState("");
  const [token, setToken] = React.useState(params.get("token") ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => apiRequest<{ workspace: { id: string } }>("/workspaces", { method: "POST", body: JSON.stringify({ name: name.trim() }) }),
    onSuccess: async ({ workspace }) => { await queryClient.invalidateQueries({ queryKey: ["workspaces"] }); setSelectedWorkspaceId(workspace.id); navigate("/dashboard", { replace: true }); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Unable to create this account."),
  });
  const join = useMutation({
    mutationFn: () => apiRequest<{ accepted: boolean; workspace: { workspaceId: string } }>("/workspaces/invitations/accept", { method: "POST", body: JSON.stringify({ token: token.trim() }) }),
    onSuccess: async ({ workspace }) => { await queryClient.invalidateQueries({ queryKey: ["workspaces"] }); setSelectedWorkspaceId(workspace.workspaceId); navigate("/dashboard", { replace: true }); },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Unable to accept this invitation."),
  });
  if (!user) return <main className="ujumu-onboarding flex min-h-screen items-center justify-center bg-background px-4 py-10"><Card className="w-full max-w-md"><CardHeader><CardTitle>Sign in to continue</CardTitle><CardDescription>Use your Ujumu login to continue. New team members must create an account with the invitation code and email address shared by their practice owner.</CardDescription></CardHeader><CardContent className="space-y-3"><Button asChild className="w-full"><Link to={`/login?returnTo=${encodeURIComponent(returnTo)}`}>Sign in</Link></Button><Button asChild variant="outline" className="w-full"><Link to={`/register?returnTo=${encodeURIComponent(returnTo)}`}>Create invited account</Link></Button></CardContent></Card></main>;

  return <div className="ujumu-onboarding mx-auto max-w-4xl space-y-6">
    <Button variant="ghost" size="sm" onClick={() => navigate(-1)}><ArrowLeft className="mr-2 h-4 w-4"/>Back</Button>
    <PageHeader title="Add an account" description="Create another accounting practice or join one you've been invited to." />
    <div className="grid gap-5 md:grid-cols-2">
      <Card>
        <CardHeader><div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[#dff3e7] text-[#12643b]"><Building2 className="h-5 w-5"/></div><CardTitle>Create a new practice</CardTitle><CardDescription>A separate workspace with its own clients, team and financial records.</CardDescription></CardHeader>
        <CardContent><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setError(null); create.mutate(); }}><div className="space-y-1.5"><Label htmlFor="new-practice-name">Practice name</Label><Input id="new-practice-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Macharia & Co. Accountants" minLength={2} maxLength={255} required/></div><Button className="w-full" type="submit" disabled={name.trim().length < 2 || create.isPending}><Plus className="mr-2 h-4 w-4"/>{create.isPending ? "Creating practice..." : "Create account"}</Button></form></CardContent>
      </Card>
      <Card>
        <CardHeader><div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-foreground"><Users className="h-5 w-5"/></div><CardTitle>Join an existing practice</CardTitle><CardDescription>Paste the invitation code from the practice owner or admin. If you received a link, open it directly.</CardDescription></CardHeader>
        <CardContent><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setError(null); join.mutate(); }}><div className="space-y-1.5"><Label htmlFor="invite-token">Invitation code</Label><Input id="invite-token" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste invitation code" required/></div><Button className="w-full" type="submit" variant="outline" disabled={token.trim().length < 32 || join.isPending}><CheckCircle2 className="mr-2 h-4 w-4"/>{join.isPending ? "Joining practice..." : "Accept invitation"}</Button></form></CardContent>
      </Card>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {workspaces.length > 0 && <p className="text-xs text-muted-foreground">Your existing practices and their data remain separate. Creating or joining another practice will not move or duplicate your current client records.</p>}
  </div>;
}
