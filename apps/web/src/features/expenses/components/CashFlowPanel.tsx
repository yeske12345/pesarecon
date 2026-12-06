import * as React from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarRange, Clock } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCashFlow, type CashFlowItem, type CashFlowSection } from "../hooks/use-expenses";

interface Props {
  businessId: string;
}

function SectionList({ title, section, currency, empty }: { title: string; section: CashFlowSection; currency: string; empty: string }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(section.totalMinor, currency as "KES")}</p>
      </CardHeader>
      <CardContent className="space-y-2">
        {section.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y">
            {section.items.map((item: CashFlowItem) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <span className="truncate">{item.label}</span>
                    {item.isOverdue && <Badge variant="danger">Overdue</Badge>}
                    {item.isUndated && <Badge variant="warning">No due date</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.reference} · {item.date ?? "Undated"}</p>
                </div>
                <p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(item.amountMinor, currency as "KES")}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function CashFlowPanel({ businessId }: Props) {
  const [asOf, setAsOf] = React.useState("");
  const query = useCashFlow(businessId, asOf || undefined);
  const cashFlow = query.data?.cashFlow;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <label htmlFor="cash-flow-as-of" className="text-xs font-medium text-foreground">As of date</label>
            <Input id="cash-flow-as-of" type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} className="w-48" />
            <p className="text-xs text-muted-foreground">Leave blank to use the client business timezone date.</p>
          </div>
          {cashFlow && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Net expected</p>
              <p className={`font-financial text-xl font-semibold ${BigInt(cashFlow.netExpectedMinor) < 0n ? "text-destructive" : ""}`}>
                {formatMoneyMinorUnits(cashFlow.netExpectedMinor, cashFlow.currency as "KES")}
              </p>
              <p className="text-xs text-muted-foreground">As of {cashFlow.asOf} · {cashFlow.timezone}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {query.isPending ? (
        <LoadingState label="Building expected cash flow..." />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : !cashFlow ? (
        <EmptyState icon={<CalendarRange className="h-5 w-5" />} title="No cash-flow data" description="Record invoices and expenses with due dates to see expected inflows and outflows." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><CardContent className="p-4"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ArrowDownLeft className="h-3.5 w-3.5" />Expected collections</p><p className="mt-1 font-financial text-lg font-semibold">{formatMoneyMinorUnits(cashFlow.expectedInflows.totalMinor, cashFlow.currency as "KES")}</p><p className="text-xs text-muted-foreground">{cashFlow.expectedInflows.count} invoice{cashFlow.expectedInflows.count === 1 ? "" : "s"}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ArrowUpRight className="h-3.5 w-3.5" />Expected outflows</p><p className="mt-1 font-financial text-lg font-semibold">{formatMoneyMinorUnits(cashFlow.expectedOutflows.totalMinor, cashFlow.currency as "KES")}</p><p className="text-xs text-muted-foreground">{cashFlow.expectedOutflows.count} expense{cashFlow.expectedOutflows.count === 1 ? "" : "s"}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5" />Overdue expected outflows</p><p className="mt-1 font-financial text-lg font-semibold">{formatMoneyMinorUnits(cashFlow.expectedOutflows.overdueMinor, cashFlow.currency as "KES")}</p><p className="text-xs text-muted-foreground">{formatMoneyMinorUnits(cashFlow.expectedOutflows.undatedMinor, cashFlow.currency as "KES")} undated</p></CardContent></Card>
          </div>
          <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
            {cashFlow.disclaimer}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <SectionList title="Expected collections" section={cashFlow.expectedInflows} currency={cashFlow.currency} empty="No outstanding invoices." />
            <SectionList title="Expected outflows" section={cashFlow.expectedOutflows} currency={cashFlow.currency} empty="No planned or recorded expenses with expected payment." />
          </div>
        </>
      )}
    </div>
  );
}
