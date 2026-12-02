import { useMemo } from "react";
import { formatMoneyMinorUnits, minorUnitsFromJson } from "@ujumu/shared";
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, ChartNoAxesCombined, CircleDollarSign, Clock3, GitBranch, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useDashboardSummary } from "@/features/dashboard/hooks/use-dashboard-summary";

function amount(value: string) { return minorUnitsFromJson(value); }
function percent(value: number) { return `${(value / 100).toFixed(1)}%`; }
function ratio(value: bigint, total: bigint) { return total > 0n ? Math.min(100, Number(value * 10000n / total) / 100) : 0; }

function Metric({ label, value, note, icon: Icon, tone = "default" }: { label: string; value: string; note: string; icon: typeof Wallet; tone?: "default" | "good" | "warning" }) {
  const iconTone = tone === "good" ? "text-emerald-600 bg-emerald-500/10" : tone === "warning" ? "text-amber-600 bg-amber-500/10" : "text-muted-foreground bg-muted";
  return <Card className="ujumu-card overflow-hidden"><CardContent className="flex items-start justify-between gap-3 p-5"><div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-2 truncate text-[22px] font-semibold tracking-tight tabular-nums">{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{note}</p></div><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconTone}`}><Icon className="h-[17px] w-[17px]" /></span></CardContent></Card>;
}

function DistributionRow({ label, value, total, color, formatted }: { label: string; value: bigint; total: bigint; color: string; formatted: string }) {
  const width = ratio(value, total);
  return <div className="space-y-1.5"><div className="flex items-center justify-between gap-3 text-xs"><span className="flex min-w-0 items-center gap-2"><span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${color}`} />{label}</span><span className="shrink-0 font-semibold tabular-nums">{formatted}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} /></div></div>;
}

export function InsightsPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const { data, isPending, isError, refetch } = useDashboardSummary(selectedBusinessId);
  const exceptionBreakdown = useMemo(() => {
    if (!data) return [];
    const counts = new Map<string, number>();
    for (const item of data.openExceptions) counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [data]);
  const transactionBreakdown = useMemo(() => {
    if (!data) return [];
    const counts = new Map<string, number>();
    for (const item of data.recentTransactions) {
      const status = item.status.toLowerCase().replaceAll("_", " ");
      counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  return <div className="space-y-6">
    <PageHeader title="Financial Insights" description={`A visual view of collections, outstanding balances and reconciliation health for ${selectedBusiness.name}.`} badge={<Badge variant="neutral">Live data</Badge>} actions={<Button asChild variant="outline" size="sm"><Link to="/reports">Open reports</Link></Button>} />
    {isBusinessLoading ? <LoadingState label="Loading client businesses..." /> : isUnavailable ? <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved. No demonstration records are substituted." onRetry={retryBusinessDirectory} /> : !selectedBusinessId ? <BusinessRequiredState title="Add a client business to view insights" description="Insights are calculated from the selected client's invoices, M-Pesa transactions and reconciliation records." /> : isPending ? <LoadingState label="Calculating financial insights..." /> : isError || !data ? <ErrorState onRetry={() => void refetch()} /> : <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Financial overview">
        <Metric label="Payments imported" value={formatMoneyMinorUnits(data.summary.totalImportedMinor)} note={data.summary.periodLabel} icon={Wallet} />
        <Metric label="Successfully matched" value={formatMoneyMinorUnits(data.summary.matchedMinor)} note={`${percent(data.summary.completionBasisPoints)} reconciliation completion`} icon={ArrowUpRight} tone="good" />
        <Metric label="Outstanding invoices" value={formatMoneyMinorUnits(data.summary.outstandingInvoicesMinor)} note={`${data.summary.partialInvoicesCount} partially paid invoices`} icon={Clock3} tone="warning" />
        <Metric label="Open exceptions" value={String(data.summary.openExceptionsCount)} note="Items awaiting accountant review" icon={AlertTriangle} tone="warning" />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <Card className="ujumu-card overflow-hidden">
          <CardHeader><div className="flex items-center justify-between gap-3"><div><CardTitle>Payment allocation map</CardTitle><CardDescription>Where imported payment value sits in the reconciliation process.</CardDescription></div><ChartNoAxesCombined className="h-5 w-5 text-muted-foreground" /></div></CardHeader>
          <CardContent className="space-y-5">
            {(() => {
              const matched = amount(data.summary.matchedMinor);
              const unmatched = amount(data.summary.unmatchedMinor);
              const reversed = amount(data.summary.reversedMinor);
              const total = matched + unmatched + reversed;
              const safeTotal = total || 1n;
              const matchedPct = ratio(matched, safeTotal);
              const unmatchedPct = ratio(unmatched, safeTotal);
              const rows = [
                { label: "Matched to invoices", value: matched, color: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
                { label: "Unmatched / unallocated", value: unmatched, color: "bg-amber-500", text: "text-amber-700 dark:text-amber-400" },
                { label: "Linked reversals", value: reversed, color: "bg-slate-400", text: "text-muted-foreground" },
              ];
              return <>
                <div className="flex flex-col items-center gap-6 sm:flex-row">
                  <div className="relative grid h-48 w-48 shrink-0 place-items-center rounded-full shadow-inner" style={{ background: `conic-gradient(#10b981 0 ${matchedPct}%, #f59e0b ${matchedPct}% ${matchedPct + unmatchedPct}%, #94a3b8 ${matchedPct + unmatchedPct}% 100%)` }}>
                    <div className="grid h-[136px] w-[136px] place-items-center rounded-full bg-card text-center shadow-sm"><div><p className="text-3xl font-semibold tracking-tight tabular-nums">{percent(data.summary.completionBasisPoints)}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">matched rate</p></div></div>
                  </div>
                  <div className="w-full space-y-4">{rows.map((row) => <div key={row.label}><div className="mb-1.5 flex items-center justify-between gap-3 text-xs"><span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${row.color}`} />{row.label}</span><span className={`font-semibold tabular-nums ${row.text}`}>{formatMoneyMinorUnits(row.value)}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${row.color}`} style={{ width: `${ratio(row.value, safeTotal)}%` }} /></div></div>)}</div>
                </div>
                <p className="text-[11px] text-muted-foreground">Value distribution from the live reconciliation summary. Reversed amounts are shown separately from matched and unmatched value.</p>
              </>;
            })()}
          </CardContent>
        </Card>

        <Card className="ujumu-card">
          <CardHeader><CardTitle>Receivables snapshot</CardTitle><CardDescription>What remains to be collected from customers.</CardDescription></CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl bg-muted/60 p-4"><p className="text-[11px] font-medium text-muted-foreground">Outstanding invoice value</p><p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{formatMoneyMinorUnits(data.summary.outstandingInvoicesMinor)}</p><div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground"><span className="h-2 w-2 rounded-full bg-amber-500" />Still due across open invoices</div></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border/70 p-3"><p className="text-[11px] text-muted-foreground">Partially paid</p><p className="mt-1 text-2xl font-semibold tabular-nums">{data.summary.partialInvoicesCount}</p><p className="text-[10px] text-muted-foreground">invoices</p></div>
              <div className="rounded-xl border border-border/70 p-3"><p className="text-[11px] text-muted-foreground">Overpayments</p><p className="mt-1 text-lg font-semibold tabular-nums">{formatMoneyMinorUnits(data.summary.overpaymentsMinor)}</p><p className="text-[10px] text-muted-foreground">unapplied excess</p></div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-border/70 p-3"><CircleDollarSign className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><p className="text-xs leading-relaxed text-muted-foreground">Outstanding balances remain attached to their invoices until further payments are allocated.</p></div>
            <Button asChild variant="outline" size="sm" className="w-full"><Link to="/invoices">View invoices <ArrowDownRight className="h-3.5 w-3.5" /></Link></Button>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <Card className="ujumu-card">
          <CardHeader><CardTitle>Reconciliation pipeline</CardTitle><CardDescription>How the imported payment value is distributed across outcomes.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
              <div className="rounded-xl border border-border/70 bg-muted/40 p-3 text-center"><GitBranch className="mx-auto h-4 w-4 text-muted-foreground" /><p className="mt-2 text-lg font-semibold tabular-nums">{formatMoneyMinorUnits(data.summary.totalImportedMinor)}</p><p className="mt-1 text-[10px] text-muted-foreground">Imported</p></div>
              <ArrowDownRight className="hidden h-4 w-4 rotate-[-45deg] text-muted-foreground sm:block" />
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-center"><ArrowUpRight className="mx-auto h-4 w-4 text-emerald-600" /><p className="mt-2 text-lg font-semibold tabular-nums">{formatMoneyMinorUnits(data.summary.matchedMinor)}</p><p className="mt-1 text-[10px] text-muted-foreground">Matched</p></div>
              <ArrowDownRight className="hidden h-4 w-4 rotate-[-45deg] text-muted-foreground sm:block" />
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3 text-center"><AlertTriangle className="mx-auto h-4 w-4 text-amber-600" /><p className="mt-2 text-lg font-semibold tabular-nums">{formatMoneyMinorUnits(data.summary.unmatchedMinor)}</p><p className="mt-1 text-[10px] text-muted-foreground">Unmatched</p></div>
            </div>
            <div className="space-y-2"><DistributionRow label="Matched" value={amount(data.summary.matchedMinor)} total={amount(data.summary.totalImportedMinor)} color="bg-emerald-500" formatted={percent(data.summary.completionBasisPoints)} /><DistributionRow label="Unmatched" value={amount(data.summary.unmatchedMinor)} total={amount(data.summary.totalImportedMinor)} color="bg-amber-500" formatted={formatMoneyMinorUnits(data.summary.unmatchedMinor)} /><DistributionRow label="Reversed" value={amount(data.summary.reversedMinor)} total={amount(data.summary.totalImportedMinor)} color="bg-slate-400" formatted={formatMoneyMinorUnits(data.summary.reversedMinor)} /></div>
            <p className="text-[10px] text-muted-foreground">The imported total is the source volume; the three outcome values are displayed from their respective summary fields.</p>
          </CardContent>
        </Card>

        <Card className="ujumu-card">
          <CardHeader><CardTitle>Exception composition</CardTitle><CardDescription>Open exception types in the current review queue.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {exceptionBreakdown.length ? <>{exceptionBreakdown.map(([type, count], index) => {
              const max = Math.max(...exceptionBreakdown.map((entry) => entry[1]), 1);
              const labels: Record<string, string> = { UNMATCHED_PAYMENT: "Unmatched payment", AMBIGUOUS_MATCH: "Ambiguous match", DUPLICATE_TRANSACTION: "Duplicate transaction", PARTIAL_PAYMENT: "Partial payment", OVERPAYMENT: "Overpayment", REVERSAL_REVIEW: "Reversal review", INSUFFICIENT_DATA: "Insufficient information", UNPAID_INVOICE: "Unpaid invoice" };
              return <div key={type} className="space-y-1.5"><div className="flex items-center justify-between gap-3 text-xs"><span className="font-medium">{labels[type] ?? type.toLowerCase().replaceAll("_", " ")}</span><span className="font-semibold tabular-nums">{count}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className={["bg-emerald-500", "bg-sky-500", "bg-amber-500", "bg-violet-500", "bg-rose-500"][index % 5]} style={{ width: `${count / max * 100}%`, height: "100%", borderRadius: "999px" }} /></div></div>;
            })}<p className="text-[10px] text-muted-foreground">Based on the open exceptions returned for this business. Counts are not a historical trend.</p></> : <div className="rounded-xl border border-dashed p-6 text-center"><Activity className="mx-auto h-5 w-5 text-emerald-600" /><p className="mt-2 text-sm font-medium">No open exceptions</p><p className="mt-1 text-xs text-muted-foreground">The current review queue is clear.</p></div>}
            <Button asChild variant="ghost" size="sm" className="w-full"><Link to="/exceptions">Open exceptions inbox</Link></Button>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="ujumu-card">
          <CardHeader><CardTitle>Recent transaction mix</CardTitle><CardDescription>Reconciliation status across the latest transactions shown by the dashboard.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {transactionBreakdown.length ? transactionBreakdown.map(([status, count], index) => {
              const total = data.recentTransactions.length || 1;
              const colors = ["bg-emerald-500", "bg-amber-500", "bg-sky-500", "bg-violet-500", "bg-slate-400"];
              return <div key={status} className="flex items-center gap-3"><span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${colors[index % colors.length]}`} /><span className="min-w-0 flex-1 text-xs capitalize">{status}</span><div className="h-2 w-28 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${colors[index % colors.length]}`} style={{ width: `${count / total * 100}%` }} /></div><span className="w-8 text-right text-xs font-semibold tabular-nums">{count}</span></div>;
            }) : <div className="rounded-xl border border-dashed p-6 text-center"><Wallet className="mx-auto h-5 w-5 text-muted-foreground" /><p className="mt-2 text-sm font-medium">No imported payments yet</p><p className="mt-1 text-xs text-muted-foreground">Import an M-Pesa statement to start building insights.</p></div>}
            <Button asChild variant="ghost" size="sm" className="w-full"><Link to="/transactions">Explore all transactions</Link></Button>
          </CardContent>
        </Card>
        <Card className="ujumu-card">
          <CardHeader><CardTitle>Latest activity</CardTitle><CardDescription>Recent exceptions and payments requiring visibility.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {data.openExceptions.length ? data.openExceptions.slice(0, 4).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 border-b border-border/60 pb-3 last:border-0 last:pb-0"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.title}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{item.referenceCode} · {new Date(item.detectedAt).toLocaleDateString()}</p></div><div className="shrink-0 text-right"><p className="text-sm font-semibold tabular-nums">{formatMoneyMinorUnits(item.amountMinor)}</p><Badge variant={item.severity === "HIGH" ? "danger" : item.severity === "MEDIUM" ? "warning" : "neutral"}>{item.severity.toLowerCase()}</Badge></div></div>) : <div className="rounded-xl border border-dashed p-5 text-center"><p className="text-sm font-medium">No open exceptions</p><p className="mt-1 text-xs text-muted-foreground">No unresolved items in the current summary.</p></div>}
            <Button asChild variant="ghost" size="sm" className="w-full"><Link to="/exceptions">Review activity</Link></Button>
          </CardContent>
        </Card>
      </section>
    </>}
  </div>;
}
