import { zodResolver } from "@hookform/resolvers/zod";
import * as React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { DEMO_WORKSPACE } from "@/lib/demo-data";

const workspaceSettingsSchema = z.object({
  workspaceName: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters.")
    .max(100),
  candidateTimeWindowHours: z.coerce
    .number()
    .int("Time window must be a whole number of hours.")
    .min(1, "Minimum window is 1 hour.")
    .max(720, "Maximum window is 720 hours (30 days)."),
});

type WorkspaceSettingsInput = z.output<typeof workspaceSettingsSchema>;
type WorkspaceSettingsFormInput = z.input<typeof workspaceSettingsSchema>;

export function SettingsPage() {
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<WorkspaceSettingsFormInput, unknown, WorkspaceSettingsInput>({
    resolver: zodResolver(workspaceSettingsSchema),
    defaultValues: {
      workspaceName: DEMO_WORKSPACE.name,
      candidateTimeWindowHours: 48,
    },
  });

  const onSubmit = (values: WorkspaceSettingsInput) => {
    setSavedMessage(
      `Settings validated locally for "${values.workspaceName}" (${values.candidateTimeWindowHours}h candidate window). Server persistence arrives in Milestone M2.`
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workspace Settings"
        description="Accountant workspace configuration and matching policy parameters"
        badge={<Badge variant="demo">Demo Preferences</Badge>}
      />

      <DemoNotice
        compact
        description="Authentication, workspace membership management, and persistent settings will be implemented in Milestone M2."
      />

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>General & Matching Preferences</CardTitle>
          <CardDescription>
            Workspace-wide defaults used when configuring reconciliation runs
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="ws-name">Accountant Workspace Name</Label>
              <Input id="ws-name" {...register("workspaceName")} />
              {errors.workspaceName ? (
                <p className="text-xs text-destructive">{errors.workspaceName.message}</p>
              ) : null}
            </div>

            <Separator />

            <div className="space-y-1.5">
              <Label htmlFor="window-hours">
                Candidate Evidence Time Window (Hours)
              </Label>
              <Input
                id="window-hours"
                type="number"
                {...register("candidateTimeWindowHours")}
              />
              <p className="text-xs text-muted-foreground">
                Used only for ranking combined-evidence candidates; never authorizes
                ambiguous automatic matching.
              </p>
              {errors.candidateTimeWindowHours ? (
                <p className="text-xs text-destructive">
                  {errors.candidateTimeWindowHours.message}
                </p>
              ) : null}
            </div>

            <div className="flex items-center gap-3">
              <Button type="submit">Save Preferences (Demo)</Button>
              {savedMessage ? (
                <span role="status" className="text-xs text-teal-800">
                  {savedMessage}
                </span>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
