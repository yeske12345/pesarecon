import { formatMoneyMinorUnits } from "@pesarecon/shared";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { ExceptionTypeBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useExceptions } from "../hooks/use-exceptions";

const severityVariant = {
  HIGH: "danger",
  MEDIUM: "warning",
  LOW: "neutral",
} as const;

export function ExceptionsPage() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const { data: exceptions, isPending, isError, refetch } = useExceptions(selectedBusinessId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exceptions Inbox"
        description={`Ambiguous candidates, unmatched payments, and overpayments for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">M6 Resolution Pending</Badge>}
      />

      <DemoNotice
        compact
        description="Manual allocation, reversal, and audit trail actions will execute through transaction-safe API endpoints in Milestone M6."
      />

      {isPending ? (
        <LoadingState label="Loading demonstration exceptions..." />
      ) : isError || !exceptions ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : exceptions.length === 0 ? (
        <EmptyState
          title="No open exceptions"
          description="No synthetic exceptions are queued for this client business."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Detected</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exceptions.map((ex) => (
                  <TableRow key={ex.id}>
                    <TableCell>
                      <ExceptionTypeBadge type={ex.type} />
                    </TableCell>
                    <TableCell className="text-sm font-medium text-foreground">
                      {ex.title}
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {ex.referenceCode}
                    </TableCell>
                    <TableCell>
                      <Badge variant={severityVariant[ex.severity]}>{ex.severity}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-financial text-xs font-semibold">
                      {formatMoneyMinorUnits(ex.amountMinor)}
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {ex.detectedAt}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
