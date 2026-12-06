import * as React from "react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { Activity, BarChart3, Briefcase, Download, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/common/PageHeader";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  const [limit, setLimit] = React.useState(50);
  const [selectedEvent, setSelectedEvent] = React.useState<string | null>(null);
  const [exportMessage, setExportMessage] = React.useState<string | null>(null);
  const day14 = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const activity = usePracticeActivity(selectedWorkspaceId, {
    from: from || undefined, to: to || undefined,
    ...(businessId !== "ALL" ? { businessId } : {}),
    ...(actorId !== "ALL" ? { actorUserId: actorId } : {}),
    ...(action !== "ALL" ? { action } : {}),
    limit,
  });
  const analyticsFilters = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const analytics = usePracticeAnalytics(selectedWorkspaceId, analyticsFilters);
  const exportCsv = useDownloadPracticeAnalytics(selectedWorkspaceId);
  const rangeError = Boolean(from && to && from > to);
  const event = activity.data?.events.find((item) => item.id === selectedEvent) ?? null;

  const exportNow = () => {
    setExportMessage(null);
    exportCsv.mutate(analyticsFilters, {
      onSuccess: (filename) => setExportMessage(`Downloaded ${filename}.`),
      onError: (error) => setExportMessage(error instanceof Error ? error.message : "The export could not be generated."),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Practice HQ"
        description={`Portfolio activity and analytics for ${selectedWorkspace?.name ?? "your practice"}, across the clients you are authorised to access. Amounts are aggregated on the server.`}
        badge={<Badge variant="neutral">Practice scope</Badge>}
      />
      {!selectedWorkspaceId ? (
        <LoadingState label="Loading your practice..." />
      ) : (
        <Tabs defaultValue="overview" className="space-y-4">
          <div className="flex flex-col gap-2 border-b border-border/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="grid gap-1.5 text-xs font-medium">From date<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="grid gap-1.5 text-xs font-medium">To date<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              <Button variant="ghost" size="sm" onClick={() => { setFrom(day14); setTo(new Date().toISOString().slice(0, 10)); }}>Last 14 days</Button>
              <Button variant="ghost" size="sm" onClick={() => { setFrom(""); setTo(""); }}>Clear dates</Button>
            </div>
            <TabsList className="w-full justify-start sm:w-auto">
              <TabsTrigger value="overview" className="flex-1 sm:flex-none"><Briefcase className="h-4 w-4" />Overview</TabsTrigger>
              <TabsTrigger value="activity" className="flex-1 sm:flex-none"><Activity className="h-4 w-4" />Activity</TabsTrigger>
              <TabsTrigger value="analytics" className="flex-1 sm:flex-none"><BarChart3 className="h-4 w-4" />Analytics</TabsTrigger>
            </TabsList>
          </div>
          {rangeError ? <p role="alert" className="text-sm text-destructive">The end date must be on or after the start date.</p> : null}

          <TabsContent value="overview" className="space-y-4">
            {activity.isPending ? <LoadingState label="Loading practice overview..." />
              : activity.isError ? <ErrorState onRetry={() => void activity.refetch()} />
              : (
                <>
                  <section className="grid gap-3 sm:grid-cols-3" aria-label="Practice totals">
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Accessible clients</p><p className="mt-1 text-2xl font-semibold tabular-nums">{activity.data?.clients.length ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">Only businesses in your membership scope are counted.</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Open exceptions (portfolio)</p><p className="mt-1 text-2xl font-semibold tabular-nums">{activity.data?.clients.reduce((total, client) => total + client.openExceptions, 0) ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">Across the clients shown below.</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Most recent activity</p><p className="mt-1 text-lg font-semibold">{dateTime(activity.data?.events[0]?.createdAt ?? null)}</p><p className="mt-1 text-xs text-muted-foreground">{activity.data?.events[0] ? `${activity.data.events[0].businessName} · ${humanize(activity.data.events[0].action)}` : "No audited activity yet."}</p></CardContent></Card>
                  </section>
                  <Card><CardHeader><CardTitle>Clients</CardTitle><CardDescription>Select a client to open its workspace. Last activity is derived from the append-only audit trail.</CardDescription></CardHeader>
                    <CardContent className="p-0">
                      {activity.data?.clients.length ? (
                        <Table><TableHeader><TableRow><TableHead>Client</TableHead><TableHead>Last activity</TableHead><TableHead>Last reconciliation</TableHead><TableHead>Last import</TableHead><TableHead className="text-right">Open exceptions</TableHead><TableHead /></TableRow></TableHeader>
                          <TableBody>{activity.data.clients.map((client) => (
                            <TableRow key={client.businessId}>
                              <TableCell className="font-medium">{client.businessName}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{dateTime(client.lastActivityAt)}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{dateTime(client.lastReconciliationAt)}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{dateTime(client.lastImportAt)}</TableCell>
                              <TableCell className="text-right tabular-nums">{client.openExceptions}</TableCell>
                              <TableCell><Button size="sm" variant="outline" onClick={() => setSelectedBusinessId(client.businessId)}>Open client</Button></TableCell>
                            </TableRow>
                          ))}</TableBody>
                        </Table>
                      ) : <p className="p-6 text-sm text-muted-foreground">No accessible client businesses yet. Create one from Businesses, then activity will appear here.</p>}
                    </CardContent>
                  </Card>
                </>
              )}
          </TabsContent>

          <TabsContent value="activity" className="space-y-4">
            <Card><CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
              <label className="grid flex-1 gap-1.5 text-xs font-medium">Client
                <Select value={businessId} onValueChange={setBusinessId}>
                  <SelectTrigger aria-label="Filter activity by client"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All accessible clients</SelectItem>
                    {businesses.map((business) => <SelectItem key={business.id} value={business.id}>{business.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid flex-1 gap-1.5 text-xs font-medium">Actor
                <Select value={actorId} onValueChange={setActorId}>
                  <SelectTrigger aria-label="Filter activity by actor"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All actors</SelectItem>
                    {(activity.data?.actors ?? []).map((actor) => <SelectItem key={actor.userId} value={actor.userId}>{actor.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid flex-1 gap-1.5 text-xs font-medium">Action
                <Select value={action} onValueChange={setAction}>
                  <SelectTrigger aria-label="Filter activity by action"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All actions</SelectItem>
                    {COMMON_ACTIONS.map((item) => <SelectItem key={item} value={item}>{humanize(item)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">Events
                <Select value={String(limit)} onValueChange={(value) => setLimit(Number(value))}>
                  <SelectTrigger aria-label="Number of activity events"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="50">Latest 50</SelectItem><SelectItem value="100">Latest 100</SelectItem><SelectItem value="200">Latest 200</SelectItem></SelectContent>
                </Select>
              </label>
            </CardContent></Card>
            {activity.isPending ? <LoadingState label="Loading practice activity..." />
              : activity.isError ? <ErrorState onRetry={() => void activity.refetch()} />
              : (
                <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
                  <Card><CardContent className="p-0">
                    {activity.data?.events.length ? (
                      <Table><TableHeader><TableRow><TableHead>Event</TableHead><TableHead>Client</TableHead><TableHead>Actor</TableHead><TableHead>When</TableHead><TableHead /></TableRow></TableHeader>
                        <TableBody>{activity.data.events.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell><span className="font-medium capitalize">{humanize(item.action)}</span><span className="block text-[11px] text-muted-foreground">{item.entityType} · {item.entityId?.slice(0, 8) ?? "—"}</span></TableCell>
                            <TableCell className="text-sm">{item.businessName}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{item.actorName}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{dateTime(item.createdAt)}</TableCell>
                            <TableCell><Button size="sm" variant="ghost" onClick={() => setSelectedEvent(item.id)} aria-label={`View ${humanize(item.action)} detail`}><Eye className="h-4 w-4" /></Button></TableCell>
                          </TableRow>
                        ))}</TableBody>
                      </Table>
                    ) : <p className="p-6 text-sm text-muted-foreground">No audited activity matches these filters. Widen the date range or choose another client.</p>}
                  </CardContent></Card>
                  <Card aria-live="polite">
                    <CardHeader><CardTitle>Event detail</CardTitle><CardDescription>Safe metadata only — payloads are never shown here.</CardDescription></CardHeader>
                    <CardContent className="space-y-3 text-sm">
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
                    </CardContent>
                  </Card>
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
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Payments imported</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoneyMinorUnits(analytics.data.totals.paymentVolumeMinor)}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Allocated</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoneyMinorUnits(analytics.data.totals.allocatedMinor)}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Outstanding invoices</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoneyMinorUnits(analytics.data.totals.outstandingInvoicesMinor)}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Open exceptions</p><p className="mt-1 text-xl font-semibold tabular-nums">{analytics.data.totals.openExceptions}</p><p className="mt-1 text-xs text-muted-foreground">{analytics.data.totals.reconciliationRuns} reconciliation runs</p></CardContent></Card>
                  </section>
                  <Card><CardHeader><CardTitle>Client comparison</CardTitle><CardDescription>Each row is one accessible client. Open a client to work in its workspace.</CardDescription></CardHeader>
                    <CardContent className="p-0">
                      {analytics.data.businesses.length ? (
                        <Table><TableHeader><TableRow><TableHead>Client</TableHead><TableHead className="text-right">Payments</TableHead><TableHead className="text-right">Allocated</TableHead><TableHead className="text-right">Unallocated</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead className="text-right">Open exceptions</TableHead><TableHead /></TableRow></TableHeader>
                          <TableBody>{analytics.data.businesses.map((row) => (
                            <TableRow key={row.businessId}>
                              <TableCell className="font-medium">{row.businessName}<span className="block text-[11px] text-muted-foreground">{row.currency}{row.lastReconciliationAt ? ` · reconciled ${dateTime(row.lastReconciliationAt)}` : ""}</span></TableCell>
                              <TableCell className="text-right tabular-nums">{formatMoneyMinorUnits(row.paymentVolumeMinor)}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatMoneyMinorUnits(row.allocatedMinor)}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatMoneyMinorUnits(row.unallocatedMinor)}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatMoneyMinorUnits(row.outstandingInvoicesMinor)}</TableCell>
                              <TableCell className="text-right tabular-nums">{row.openExceptions}</TableCell>
                              <TableCell><Button size="sm" variant="ghost" asChild><Link to="/reconciliation" onClick={() => setSelectedBusinessId(row.businessId)}>Open</Link></Button></TableCell>
                            </TableRow>
                          ))}</TableBody>
                        </Table>
                      ) : <p className="p-6 text-sm text-muted-foreground">No accessible clients in this period.</p>}
                    </CardContent>
                  </Card>
                  {analytics.data.exceptionBreakdown.length ? (
                    <Card><CardHeader><CardTitle>Exception composition</CardTitle></CardHeader><CardContent className="flex flex-wrap gap-2">
                      {analytics.data.exceptionBreakdown.map((item) => <Badge key={item.type} variant="neutral">{humanize(item.type)}: {item.count}</Badge>)}
                    </CardContent></Card>
                  ) : null}
                </>
              ) : null}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
