import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api-client";
import { useBusinessContext } from "@/hooks/use-business-context";

interface WorkspaceSummary {
  id: string;
  name: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  createdAt: string;
}

export function WorkspaceSetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setSelectedWorkspaceId } = useBusinessContext();
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const workspaces = useQuery({
    queryKey: ["workspaces"],
    queryFn: () => apiRequest<{ workspaces: WorkspaceSummary[] }>("/workspaces"),
    retry: false,
  });
  const createWorkspace = useMutation({
    mutationFn: (workspaceName: string) =>
      apiRequest<{ workspace: WorkspaceSummary }>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: workspaceName }),
      }),
    onSuccess: async ({ workspace }) => {
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      setSelectedWorkspaceId(workspace.id);
      navigate("/dashboard", { replace: true });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Unable to create workspace."),
  });

  React.useEffect(() => {
    if (workspaces.data?.workspaces.length) navigate("/dashboard", { replace: true });
  }, [workspaces.data, navigate]);

  if (workspaces.isPending) {
    return <main className="ujumu-onboarding flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading your workspace...</main>;
  }
  if (workspaces.isError) {
    return <main className="ujumu-onboarding flex min-h-screen items-center justify-center px-4"><p role="alert" className="text-sm text-destructive">{workspaces.error.message}</p></main>;
  }
  if (workspaces.data?.workspaces.length) return null;

  return (
    <main className="ujumu-onboarding flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-lg">Set up your workspace</CardTitle>
          <CardDescription>Your workspace is the private home for your accounting practice and client businesses.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setError(null);
              createWorkspace.mutate(name.trim());
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="workspace-name">Workspace name</Label>
              <Input id="workspace-name" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={255} required placeholder="e.g. Wanjiku Accounting Practice" />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" type="submit" disabled={name.trim().length < 2 || createWorkspace.isPending}>
              {createWorkspace.isPending ? "Creating workspace..." : "Create workspace"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
