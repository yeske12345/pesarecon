import { GitCompareArrows, ShieldAlert } from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useReconciliationRuns } from "../hooks/use-reconciliation-runs";

const MATCHING_RULES = [
  {
    step: "Rule 1",
    name: "Exact M-Pesa Receipt Code",
    policy: "Automatic candidate only when receipt uniquely identifies an eligible invoice.",
    confidence: "High Evidence",
  },
  {
    step: "Rule 2",
    name: "Exact Payment / Account Reference",
    policy: "Matches unique invoice or account reference within the active client business.",
    confidence: "High Evidence",
  },
  {
    step: "Rule 3",
    name: "Combined Evidence (Amount, Phone, Time)",
    policy: "Generates ranked suggestions with provenance; never auto-allocated if ambiguous.",
    confidence: "Candidate Suggestion",
  },
  {
    step: "Rule 4",
    name: "Accountant Human Review",
    policy: "Unresolved, partial, or ambiguous transactions remain in Exceptions until reviewed.",
    confidence: "Manual Decision",
  },
] as const;

export function ReconciliationPage() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const { data: runs, isPending } = useReconciliationRuns(selectedBusinessId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reconciliation Workspace"
        description={`Deterministic matching hierarchy and run provenance for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">M5 Engine Pending</Badge>}
        actions={
          <Button size="sm" disabled title="Available once Milestone M5 engine is connected">
            <GitCompareArrows className="h-4 w-4" />
            Run Reconciliation (M5)
          </Button>
        }
      />

      <DemoNotice
        compact
        description="Matching logic resides exclusively in packages/reconciliation and the backend API (Milestone M5). The UI never performs financial matching or balance mutations locally."
      />

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />
            <div>
              <CardTitle>Deterministic Matching Policy</CardTitle>
              <CardDescription>
                PesaRecon prioritizes financial correctness over automatic match volume
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 pt-4 md:grid-cols-2">
          {MATCHING_RULES.map((rule) => (
            <div
              key={rule.step}
              className="rounded-lg border border-border/80 bg-muted/30 p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-financial text-xs font-semibold text-primary">
                  {rule.step}: {rule.name}
                </span>
                <Badge variant="neutral">{rule.confidence}</Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{rule.policy}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <CardTitle>Reconciliation Run History (Demonstration)</CardTitle>
          <CardDescription>
            Each run retains execution timestamps, match proposals, and decision explanations
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isPending ? (
            <div className="p-6">
              <LoadingState label="Loading demonstration runs..." />
            </div>
          ) : !runs || runs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No demonstration runs recorded"
                description="No sample reconciliation runs exist for this business yet."
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Run Label</TableHead>
                  <TableHead>Executed At</TableHead>
                  <TableHead className="text-right">Confirmed</TableHead>
                  <TableHead className="text-right">Suggested</TableHead>
                  <TableHead className="text-right">Unresolved</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-medium text-foreground">{run.runLabel}</TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {run.executedAt}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-semibold text-emerald-700">
                      {run.confirmedMatches}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-semibold text-sky-700">
                      {run.suggestedCandidates}
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-semibold text-amber-700">
                      {run.unresolvedCount}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
