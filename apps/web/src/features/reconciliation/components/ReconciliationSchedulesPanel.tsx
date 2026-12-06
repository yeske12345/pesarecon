import * as React from "react";
import { CalendarClock, ChevronDown, ChevronRight, Pause, Play, Archive, PlayCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useArchiveReconciliationSchedule, useCreateReconciliationSchedule, useReconciliationSchedules,
  useRunScheduleNow, useScheduleRuns, useUpdateReconciliationSchedule,
  type ReconciliationSchedule, type ScheduleCadence,
} from "../hooks/use-reconciliation-runs";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

function describe(schedule: ReconciliationSchedule): string {
  if (schedule.cadence === "DAILY") return `Daily at ${schedule.timeOfDay}`;
  if (schedule.cadence === "WEEKLY") return `${WEEKDAYS[(schedule.dayOfWeek ?? 1) - 1]} at ${schedule.timeOfDay}`;
  return `Monthly on day ${schedule.dayOfMonth} at ${schedule.timeOfDay}`;
}
function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

function ScheduleRuns({ businessId, scheduleId, expanded }: { businessId: string; scheduleId: string; expanded: boolean }) {
  const query = useScheduleRuns(businessId, scheduleId, expanded);
  if (!expanded) return null;
  if (query.isPending) return <p className="px-4 pb-4 text-xs text-muted-foreground">Loading run history...</p>;
  if (query.isError) return <p role="alert" className="px-4 pb-4 text-xs text-destructive">{query.error.message}</p>;
  if (!query.data?.runs.length) return <p className="px-4 pb-4 text-xs text-muted-foreground">No runs recorded yet. Use Run now to execute this schedule once.</p>;
  return (
    <ul className="divide-y divide-border/70 px-4 pb-3">
      {query.data.runs.map((run) => (
        <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
          <span>
            <Badge variant={run.status === "COMPLETED" ? "success" : run.status === "FAILED" ? "danger" : "warning"}>{run.trigger} · {run.status}</Badge>
            <span className="ml-2 text-muted-foreground">Started {formatDate(run.startedAt)}{run.reconciliationRunId ? ` · run ${run.reconciliationRunId.slice(0, 8)}` : ""}</span>
          </span>
          {run.errorMessage ? <span className="text-destructive">{run.errorMessage}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function ReconciliationSchedulesPanel({ businessId, canManage }: { businessId: string; canManage: boolean }) {
  const query = useReconciliationSchedules(businessId);
  const create = useCreateReconciliationSchedule(businessId);
  const update = useUpdateReconciliationSchedule(businessId);
  const archive = useArchiveReconciliationSchedule(businessId);
  const runNow = useRunScheduleNow(businessId);
  const [name, setName] = React.useState("");
  const [cadence, setCadence] = React.useState<ScheduleCadence>("WEEKLY");
  const [timeOfDay, setTimeOfDay] = React.useState("07:00");
  const [dayOfWeek, setDayOfWeek] = React.useState("1");
  const [dayOfMonth, setDayOfMonth] = React.useState("1");
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  if (!businessId) return null;

  const createSchedule = (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    create.mutate({
      name: name.trim(), cadence, timeOfDay,
      dayOfWeek: cadence === "WEEKLY" ? Number(dayOfWeek) : null,
      dayOfMonth: cadence === "MONTHLY" ? Number(dayOfMonth) : null,
    }, { onSuccess: () => { setName(""); setNotice("Schedule saved. It is planned only — automatic execution is not active, so use Run now when you want it executed."); } });
  };

  const toggleActive = (schedule: ReconciliationSchedule) => {
    update.mutate({ scheduleId: schedule.id, changes: { isActive: !schedule.isActive } });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-[#008F4C]" /><CardTitle>Recurring reconciliation schedules</CardTitle></div>
        <CardDescription>
          Saved schedules record when reconciliation should run in this client's timezone. Automatic execution is <strong>not active</strong> in this release — no background worker is running — so every run starts from the explicit <strong>Run now</strong> action and is recorded with its outcome.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {query.isPending ? <p className="text-sm text-muted-foreground">Loading schedules...</p>
          : query.isError ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p>
          : query.data?.schedules.length ? (
            <ul className="divide-y divide-border/70 rounded-xl border border-border/80">
              {query.data.schedules.map((schedule) => (
                <li key={schedule.id}>
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">{schedule.name}
                        <Badge variant={schedule.isActive ? "success" : "neutral"}>{schedule.isActive ? "Planned" : "Paused"}</Badge>
                        {schedule.lastRunStatus ? <Badge variant="neutral">Last: {schedule.lastRunStatus}</Badge> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {describe(schedule)} · {schedule.timezone} · Next planned {formatDate(schedule.nextRunAt)}{schedule.lastRunAt ? ` · Last run ${formatDate(schedule.lastRunAt)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => setExpanded((current) => current === schedule.id ? null : schedule.id)} aria-expanded={expanded === schedule.id}>
                        {expanded === schedule.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}History
                      </Button>
                      {canManage ? (
                        <>
                          <Button size="sm" onClick={() => { setNotice(null); runNow.mutate(schedule.id, { onSuccess: () => setNotice(`Run now finished for “${schedule.name}”. Its outcome is in the history below.`) }); }} disabled={runNow.isPending}>
                            <PlayCircle className="h-4 w-4" />Run now
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => toggleActive(schedule)} disabled={update.isPending} aria-label={schedule.isActive ? `Pause ${schedule.name}` : `Resume ${schedule.name}`}>
                            {schedule.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Archive the schedule “${schedule.name}”? Its run history is retained.`)) archive.mutate(schedule.id); }} disabled={archive.isPending} aria-label={`Archive ${schedule.name}`}>
                            <Archive className="h-4 w-4" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <ScheduleRuns businessId={businessId} scheduleId={schedule.id} expanded={expanded === schedule.id} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No schedules yet for this client.</p>}

        {canManage ? (
          <form onSubmit={createSchedule} className="grid gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 sm:grid-cols-2 xl:grid-cols-5">
            <label className="grid gap-1.5 text-xs font-medium">Schedule name<Input value={name} required maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Weekday morning reconciliation" /></label>
            <label className="grid gap-1.5 text-xs font-medium">Cadence
              <Select value={cadence} onValueChange={(value) => setCadence(value as ScheduleCadence)}>
                <SelectTrigger aria-label="Schedule cadence"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="DAILY">Daily</SelectItem><SelectItem value="WEEKLY">Weekly</SelectItem><SelectItem value="MONTHLY">Monthly</SelectItem></SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-xs font-medium">Time (client timezone)<Input type="time" value={timeOfDay} required onChange={(e) => setTimeOfDay(e.target.value)} /></label>
            {cadence === "WEEKLY" ? (
              <label className="grid gap-1.5 text-xs font-medium">Weekday
                <Select value={dayOfWeek} onValueChange={setDayOfWeek}>
                  <SelectTrigger aria-label="Schedule weekday"><SelectValue /></SelectTrigger>
                  <SelectContent>{WEEKDAYS.map((day, index) => <SelectItem key={day} value={String(index + 1)}>{day}</SelectItem>)}</SelectContent>
                </Select>
              </label>
            ) : cadence === "MONTHLY" ? (
              <label className="grid gap-1.5 text-xs font-medium">Day of month (1–28)<Input type="number" min={1} max={28} value={dayOfMonth} required onChange={(e) => setDayOfMonth(e.target.value)} /></label>
            ) : <span className="text-xs text-muted-foreground self-end pb-2">Runs every day at the chosen time.</span>}
            <div className="flex items-end"><Button type="submit" disabled={create.isPending}>{create.isPending ? "Saving..." : "Save schedule"}</Button></div>
          </form>
        ) : <p className="text-xs text-muted-foreground">Only accountants for this client can create or run schedules.</p>}

        {notice ? <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p> : null}
        {create.isError ? <p role="alert" className="text-sm text-destructive">{create.error.message}</p> : null}
        {update.isError ? <p role="alert" className="text-sm text-destructive">{update.error.message}</p> : null}
        {archive.isError ? <p role="alert" className="text-sm text-destructive">{archive.error.message}</p> : null}
        {runNow.isError ? <p role="alert" className="text-sm text-destructive">{runNow.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
