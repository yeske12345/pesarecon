import * as React from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarRange, Clock } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { UjumuEmpty, UjumuMetric, UjumuPanel, UjumuPanelHeader, UjumuPill, UjumuToolbar, UjumuTrustStrip } from "@/components/design/ujumu";
import { Input } from "@/components/ui/input";
import { useCashFlow, type CashFlowItem, type CashFlowSection } from "../hooks/use-expenses";

interface Props {
  businessId: string;
}

function SectionList({ title, section, currency, empty }: { title: string; section: CashFlowSection; currency: string; empty: string }) {
  return (
    <UjumuPanel>
      <UjumuPanelHeader title={title} action={<p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(section.totalMinor, currency as "KES")}</p>} />
      <div className="space-y-2 p-5 pt-4">
        {section.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {section.items.map((item: CashFlowItem) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <span className="truncate">{item.label}</span>
                    {item.isOverdue && <UjumuPill tone="blocked">Overdue</UjumuPill>}
                    {item.isUndated && <UjumuPill tone="review">No due date</UjumuPill>}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.reference} · {item.date ?? "Undated"}</p>
                </div>
                <p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(item.amountMinor, currency as "KES")}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </UjumuPanel>
  );
}

export function CashFlowPanel({ businessId }: Props) {
  const [asOf, setAsOf] = React.useState("");
  const query = useCashFlow(businessId, asOf || undefined);
  const cashFlow = query.data?.cashFlow;

  return (
    <div className="space-y-4">
      <UjumuToolbar className="sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor="cash-flow-as-of" className="text-[11px] font-medium text-muted-foreground">As of date</label>
          <Input id="cash-flow-as-of" type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} className="w-48" />
          <p className="text-xs text-muted-foreground">Leave blank to use the client business timezone date.</p>
        </div>
        {cashFlow && (
          <div className="sm:ml-auto sm:text-right">
            <p className="text-xs text-muted-foreground">Net expected</p>
            <p className={`font-financial text-xl font-semibold ${BigInt(cashFlow.netExpectedMinor) < 0n ? "text-destructive" : ""}`}>
              {formatMoneyMinorUnits(cashFlow.netExpectedMinor, cashFlow.currency as "KES")}
            </p>
            <p className="text-xs text-muted-foreground">As of {cashFlow.asOf} · {cashFlow.timezone}</p>
          </div>
        )}
      </UjumuToolbar>

      {query.isPending ? (
        <LoadingState label="Building expected cash flow..." />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : !cashFlow ? (
        <UjumuEmpty icon={<CalendarRange className="h-5 w-5" />} title="No cash-flow data" description="Record invoices and expenses with due dates to see expected inflows and outflows." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <UjumuMetric label="Expected collections" value={formatMoneyMinorUnits(cashFlow.expectedInflows.totalMinor, cashFlow.currency as "KES")} helper={`${cashFlow.expectedInflows.count} invoice${cashFlow.expectedInflows.count === 1 ? "" : "s"}`} icon={<ArrowDownLeft />} tone="success" />
            <UjumuMetric label="Expected outflows" value={formatMoneyMinorUnits(cashFlow.expectedOutflows.totalMinor, cashFlow.currency as "KES")} helper={`${cashFlow.expectedOutflows.count} expense${cashFlow.expectedOutflows.count === 1 ? "" : "s"}`} icon={<ArrowUpRight />} tone="review" />
            <UjumuMetric label="Overdue expected outflows" value={formatMoneyMinorUnits(cashFlow.expectedOutflows.overdueMinor, cashFlow.currency as "KES")} helper={`${formatMoneyMinorUnits(cashFlow.expectedOutflows.undatedMinor, cashFlow.currency as "KES")} undated`} icon={<Clock />} tone="blocked" />
          </div>
          <UjumuTrustStrip icon={<CalendarRange />} tone="review">
            {cashFlow.disclaimer}
          </UjumuTrustStrip>
          <div className="grid gap-4 lg:grid-cols-2">
            <SectionList title="Expected collections" section={cashFlow.expectedInflows} currency={cashFlow.currency} empty="No outstanding invoices." />
            <SectionList title="Expected outflows" section={cashFlow.expectedOutflows} currency={cashFlow.currency} empty="No planned or recorded expenses with expected payment." />
          </div>
        </>
      )}
    </div>
  );
}
