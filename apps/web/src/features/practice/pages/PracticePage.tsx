import * as React from "react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { Activity, BarChart3, Briefcase, Download, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/common/PageHeader";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { UjumuEmpty, UjumuMetric, UjumuPanel, UjumuPanelHeader, UjumuPill, UjumuToolbar } from "@/components/design/ujumu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useDownloadPracticeAnalytics, usePracticeActivity, usePracticeAnalytics } from "../hooks/use-practice";

const COMMON_ACTIONS = [
  "RECONCILIATION_RUN_COMPLETED", "ALLOCATION_CREATED", "EXCEPTION_RESOLVED", "IMPORT_COMPLETED",
  "CUSTOMER_CREATED", "RECONCILIATION_PROPOSAL_ACCEPTED", "REPORT_BRANDING_UPDATED",
] as const;

function dateTime(value: string | null): string {
  return value ? new Date(value).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" }) : "Never";
}
function humanize(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}

export function PracticePage() {
  const { selectedWorkspace, selectedWorkspaceId, businesses, setSelectedBusinessId } = useBusinessContext();
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [businessId, setBusinessId] = React.useState("ALL");
  const [actorId, setActorId] = React.useState("ALL");
  const [action, setAction] = React.useState("ALL");
  const [selectedEvent, setSelectedEvent] = React.useState<string | null>(null);
  const [exportMessage, setExportMessage] = React.useState<string | null>(null);
  const day14 = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const activity = usePracticeActivity(selectedWorkspaceId, {
    from: from || undefined, to: to || undefined,
    ...(businessId !== "ALL" ? { businessId } : {}),
    ...(actorId !== "ALL" ? { actorUserId: actorId } : {}),
    ...(action !== "ALL" ? { action } : {}),
    limit: 200,
  });
  const analyticsFilters = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const analytics = usePracticeAnalytics(selectedWorkspaceId, analyticsFilters);
  const exportCsv = useDownloadPracticeAnalytics(selectedWorkspaceId);
  const rangeError = Boolean(from && to && from > to);
  const activityEvents = activity.data?.pages.flatMap((page) => page.events) ?? [];
  const event = activityEvents.find((item) => item.id === selectedEvent) ?? null;


  const exportNow = () => {
    setExportMessage(null);
    exportCsv.mutate(analyticsFilters, {
      onSuccess: (filename) => setExportMessage(`Downloaded ${filename}.`),
      onError: (error) => setExportMessage(error instanceof Error ? error.message : "The export could not be generated."),
    });
  };

  return (
    <div className="ujumu-redesign space-y-6">
      <PageHeader
        title="Practice HQ"
        description={`Portfolio activity and analytics for ${selectedWorkspace?.name ?? "your practice"}, across the clients you are authorised to access. Amounts are aggregated on the server.`}
        badge={<Badge variant="neutral">Practice scope</Badge>}
      />
      {!selectedWorkspaceId ? (
        <LoadingState label="Loading your practice..." />
      ) : (
        <Tabs defaultValue="overview" className="space-y-4">          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <UjumuToolbar className="flex-1 lg:items-end">
              <label className="grid flex-[1_1_9rem] gap-1.5 text-[11px] font-medium text-muted-foreground">From date<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="grid flex-[1_1_9rem] gap-1.5 text-[11px] font-medium text-muted-foreground">To date<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              <Button variant="ghost" size="sm" onClick={() => { setFrom(day14); setTo(new Date().toISOString().slice(0, 10)); }}>Last 14 days</Button>
              <Button variant="ghost" size="sm" onClick={() => { setFrom(""); setTo(""); }}>Clear dates</Button>
            </UjumuToolbar>
            <TabsList className="uj-tabs w-full justify-start lg:w-auto">
              <TabsTrigger value="overview" className="flex-1 lg:flex-none"><Briefcase className="h-4 w-4" />Overview</TabsTrigger>
              <TabsTrigger value="activity" className="flex-1 lg:flex-none"><Activity className="h-4 w-4" />Activity</TabsTrigger>
              <TabsTrigger value="analytics" className="flex-1 lg:flex-none"><BarChart3 className="h-4 w-4" />Analytics</TabsTrigger>
            </TabsList>
          </div>
          {rangeError ? <p role="alert" className="text-sm text-destructive">The end date must be on or after the start date.</p> : null}

          <TabsContent value="overview" className="space-y-4">
            {activity.isPending ? <LoadingState label="Loading practice overview..." />
              : activity.isError ? <ErrorState onRetry={() => void activity.refetch()} />
              : (
                <>
                  <section className="grid gap-3 sm:grid-cols-3" aria-label="Practice totals">
                    <UjumuMetric label="Accessible clients" value={activity.data?.pages[0]?.clients.length ?? 0} helper="Only businesses in your membership scope are counted." tone="info" />
                    <UjumuMetric label="Open exceptions (portfolio)" value={activity.data?.pages[0]?.clients.reduce((total, client) => total + client.openExceptions, 0) ?? 0} helper="Across the clients shown below." tone="review" />
                    <UjumuMetric label="Most recent activity" value={dateTime(activityEvents[0]?.createdAt ?? null)} helper={activityEvents[0] ? `${activityEvents[0].businessName} · ${humanize(activityEvents[0].action)}` : "No audited activity yet."} tone="neutral" />
                  </section>
                  <UjumuPanel flush>
                    <UjumuPanelHeader icon={<Briefcase />} eyebrow="Portfolio" title="Clients" description="Select a client to open its workspace. Last activity is derived from the append-only audit trail." />
                    <div className="mt-4 border-t border-border/60">
                      {activity.data?.pages[0]?.clients.length ? (
                        <div className="uj-table-wrap"><Table scrollable={false} className="uj-table"><TableHeader><TableRow><TableHead>Client</TableHead><TableHead>Last activity</TableHead><TableHead>Last reconciliation</TableHead><TableHead>Last import</TableHead><TableHead className="text-right">Open exceptions</TableHead><TableHead /></TableRow></TableHeader>
                          <TableBody>{activity.data.pages[0]!.clients.map((client) => (
                            <TableRow key={client.businessId}>
                              <TableCell className="font-medium">{client.businessName}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{dateTime(client.lastActivityAt)}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{dateTime(client.lastReconciliationAt)}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{dateTime(client.lastImportAt)}</TableCell>
                              <TableCell className="uj-amount">{client.openExceptions}</TableCell>
                              <TableCell><Button size="sm" variant="outline" onClick={() => setSelectedBusinessId(client.businessId)}>Open client</Button></TableCell>
                            </TableRow>
                          ))}</TableBody>
                        </Table></div>
                      ) : <div className="p-5"><UjumuEmpty title="No accessible client businesses yet" description="Create one from Businesses, then activity will appear here." /></div>}
                    </div>
                  </UjumuPanel>
                </>
              )}
          </TabsContent>

          <TabsContent value="activity" className="space-y-4">
            <UjumuToolbar className="lg:items-end">
              <label className="grid flex-1 gap-1.5 text-[11px] font-medium text-muted-foreground">Client
                <Select value={businessId} onValueChange={setBusinessId}>
                  <SelectTrigger aria-label="Filter activity by client"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All accessible clients</SelectItem>
                    {businesses.map((business) => <SelectItem key={business.id} value={business.id}>{business.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid flex-1 gap-1.5 text-[11px] font-medium text-muted-foreground">Actor
                <Select value={actorId} onValueChange={setActorId}>
                  <SelectTrigger aria-label="Filter activity by actor"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All actors</SelectItem>
                    {(activity.data?.pages[0]?.actors ?? []).map((actor) => <SelectItem key={actor.userId} value={actor.userId}>{actor.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid flex-1 gap-1.5 text-[11px] font-medium text-muted-foreground">Action
                <Select value={action} onValueChange={setAction}>
                  <SelectTrigger aria-label="Filter activity by action"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All actions</SelectItem>
                    {COMMON_ACTIONS.map((item) => <SelectItem key={item} value={item}>{humanize(item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
            </UjumuToolbar>
            {activity.isPending ? <LoadingState label="Loading practice activity..." />
              : activity.isError ? <ErrorState onRetry={() => void activity.refetch()} />
              : (
                <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
                  <UjumuPanel flush>
                    {activityEvents.length ? (
                      <>
                      <div className="max-h-[640px] overflow-y-auto overscroll-contain" aria-label="Scrollable activity events">
                        <div className="uj-table-wrap"><Table scrollable={false} className="uj-table"><TableHeader className="sticky top-0 z-10 bg-card"><TableRow><TableHead>Event</TableHead><TableHead>Client</TableHead><TableHead>Actor</TableHead><TableHead>When</TableHead><TableHead /></TableRow></TableHeader>
                          <TableBody>{activityEvents.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell><span className="font-medium capitalize">{humanize(item.action)}</span><span className="block text-[11px] text-muted-foreground">{item.entityType} · {item.entityId?.slice(0, 8) ?? "—"}</span></TableCell>
                              <TableCell className="text-sm">{item.businessName}</TableCell>
                              <TableCell className="text-sm text-muted-foreground">{item.actorName}</TableCell>
                              <TableCell className="uj-nowrap text-xs text-muted-foreground">{dateTime(item.createdAt)}</TableCell>
                              <TableCell><Button size="sm" variant="ghost" onClick={() => setSelectedEvent(item.id)} aria-label={`View ${humanize(item.action)} detail`}><Eye className="h-4 w-4" /></Button></TableCell>
                            </TableRow>
                          ))}</TableBody>
                        </Table></div>
                      </div>
                      <div className="flex min-h-12 items-center justify-center border-t border-border/60 px-4 py-3">
                        <span className="text-xs text-muted-foreground">{activityEvents.length} events</span>
                      </div>
                      </>
                    ) : <div className="p-5"><UjumuEmpty title="No audited activity matches these filters" description="Widen the date range or choose another client." /></div>}
                  </UjumuPanel>
                  <UjumuPanel aria-live="polite">
                    <UjumuPanelHeader icon={<Eye />} title="Event detail" description="Safe metadata only — payloads are never shown here." />
                    <div className="space-y-3 p-5 pt-4 text-sm">
                      {event ? (
                        <>
                          <p><span className="text-muted-foreground">Action:</span> {event.action}</p>
                          <p><span className="text-muted-foreground">Client:</span> {event.businessName}</p>
                          <p><span className="text-muted-foreground">Actor:</span> {event.actorName}</p>
                          <p><span className="text-muted-foreground">Entity:</span> {event.entityType} {event.entityId ?? ""}</p>
                          <p><span className="text-muted-foreground">When:</span> {dateTime(event.createdAt)}</p>
                          <p className="break-all"><span className="text-muted-foreground">Request ID:</span> {event.requestId ?? "—"}</p>
                        </>
                      ) : <p className="text-muted-foreground">Select an event to inspect its metadata.</p>}
                    </div>
                  </UjumuPanel>
                </div>
              )}
          </TabsContent>

          <TabsContent value="analytics" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Server-aggregated minor-unit totals for accessible clients{from || to ? ` for the selected period` : " (all time)"}. Amounts are shown in each client currency; the portfolio total sums the stored minor units.</p>
              <Button size="sm" variant="outline" onClick={exportNow} disabled={exportCsv.isPending || rangeError}><Download className="h-4 w-4" />{exportCsv.isPending ? "Exporting..." : "Export CSV"}</Button>
            </div>
            {exportMessage ? <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{exportMessage}</p> : null}
            {analytics.isPending ? <LoadingState label="Calculating practice analytics..." />
              : analytics.isError ? <ErrorState onRetry={() => void analytics.refetch()} />
              : analytics.data ? (
                <>
                  <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Practice analytics totals">
                    <UjumuMetric label="Payments imported" value={formatMoneyMinorUnits(analytics.data.totals.paymentVolumeMinor)} tone="info" />
                    <UjumuMetric label="Allocated" value={formatMoneyMinorUnits(analytics.data.totals.allocatedMinor)} tone="success" />
                    <UjumuMetric label="Outstanding invoices" value={formatMoneyMinorUnits(analytics.data.totals.outstandingInvoicesMinor)} tone="review" />
                    <UjumuMetric label="Open exceptions" value={analytics.data.totals.openExceptions} helper={`${analytics.data.totals.reconciliationRuns} reconciliation runs`} tone="blocked" />
                  </section>
                  <UjumuPanel flush>
                    <UjumuPanelHeader icon={<BarChart3 />} eyebrow="Client comparison" title="Client comparison" description="Each row is one accessible client. Open a client to work in its workspace." />
                    <div className="mt-4 border-t border-border/60">
                      {analytics.data.businesses.length ? (
                        <div className="uj-table-wrap"><Table scrollable={false} className="uj-table"><TableHeader><TableRow><TableHead>Client</TableHead><TableHead className="text-right">Payments</TableHead><TableHead className="text-right">Allocated</TableHead><TableHead className="text-right">Unallocated</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead className="text-right">Open exceptions</TableHead><TableHead /></TableRow></TableHeader>
                          <TableBody>{analytics.data.businesses.map((row) => (
                            <TableRow key={row.businessId}>
                              <TableCell className="font-medium">{row.businessName}<span className="block text-[11px] text-muted-foreground">{row.currency}{row.lastReconciliationAt ? ` · reconciled ${dateTime(row.lastReconciliationAt)}` : ""}</span></TableCell>
                              <TableCell className="uj-amount">{formatMoneyMinorUnits(row.paymentVolumeMinor)}</TableCell>
                              <TableCell className="uj-amount">{formatMoneyMinorUnits(row.allocatedMinor)}</TableCell>
                              <TableCell className="uj-amount">{formatMoneyMinorUnits(row.unallocatedMinor)}</TableCell>
                              <TableCell className="uj-amount">{formatMoneyMinorUnits(row.outstandingInvoicesMinor)}</TableCell>
                              <TableCell className="uj-amount">{row.openExceptions}</TableCell>
                              <TableCell><Button size="sm" variant="ghost" asChild><Link to="/reconciliation" onClick={() => setSelectedBusinessId(row.businessId)}>Open</Link></Button></TableCell>
                            </TableRow>
                          ))}</TableBody>
                        </Table></div>
                      ) : <div className="p-5"><UjumuEmpty title="No accessible clients in this period" description="Adjust the date range or add a client business." /></div>}
                    </div>
                  </UjumuPanel>
                  {analytics.data.exceptionBreakdown.length ? (
                    <UjumuPanel>
                      <UjumuPanelHeader icon={<Activity />} title="Exception composition" />
                      <div className="flex flex-wrap gap-2 p-5 pt-4">
                        {analytics.data.exceptionBreakdown.map((item) => <UjumuPill key={item.type} tone="neutral">{humanize(item.type)}: {item.count}</UjumuPill>)}
                      </div>
                    </UjumuPanel>
                  ) : null}
                </>
              ) : null}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
