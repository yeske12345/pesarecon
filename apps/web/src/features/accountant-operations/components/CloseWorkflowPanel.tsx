import * as React from "react";
import { AlertCircle, CheckCircle2, ClipboardList, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCloseAction, useCloseAssignees, useCloseTasks, useCloseTemplates, useCreateCloseTask,
  useCreateCloseTemplate, useDeleteCloseTask, useGenerateCloseTasks, useUpdateCloseTask, useUpdateCloseTemplate,
} from "../hooks/use-close-workflow";
import type {
  CloseAction, ClosePeriodTask, CloseTaskCategory, CloseTaskPriority, CloseTaskStatus,
  CloseTemplateKey, CloseWorkflowStatus,
} from "../api/close-workflow.api";

const CATEGORIES: CloseTaskCategory[] = ["MPESA","BANK","ETIMS","RECEIVABLES","EXPENSES","DOCUMENTS","TAX","REVIEW","GENERAL"];
const STATUS_OPTIONS: CloseTaskStatus[] = ["TODO","IN_PROGRESS","BLOCKED","COMPLETED"];
const PRIORITIES: CloseTaskPriority[] = ["LOW","NORMAL","HIGH","URGENT"];
const STATUS_LABEL: Record<CloseTaskStatus,string> = { TODO:"To do", IN_PROGRESS:"In progress", BLOCKED:"Blocked", COMPLETED:"Completed" };
const WORKFLOW_LABEL: Record<CloseWorkflowStatus,string> = {
  NOT_STARTED:"Not started", IN_REVIEW:"In progress", READY_FOR_FILING:"Submitted for review",
  CHANGES_REQUESTED:"Changes requested", APPROVED:"Approved", CLOSED:"Locked",
};
export function localDateInTimeZone(timeZone: string, instant = new Date()): string {
  const formatter = (zone?: string) => new Intl.DateTimeFormat("en-CA", {
    ...(zone ? { timeZone: zone } : {}),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = formatter(timeZone).formatToParts(instant);
  } catch {
    parts = formatter().formatToParts(instant);
  }
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return values.year + "-" + values.month + "-" + values.day;
}
function isOverdue(task: ClosePeriodTask, timeZone: string): boolean {
  return Boolean(task.dueDate && task.dueDate < localDateInTimeZone(timeZone) && task.status !== "COMPLETED");
}
function fieldClass() {
  return "h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
}
function taskPriorityVariant(priority: CloseTaskPriority): "neutral"|"warning"|"danger" {
  return priority === "URGENT" ? "danger" : priority === "HIGH" ? "warning" : "neutral";
}

export function CloseWorkflowPanel({
  businessId, period, workspaceId, businessTimezone, status, canManage, canReview, canLock, readiness,
}: {
  businessId: string;
  period: string;
  workspaceId: string;
  businessTimezone: string;
  status: CloseWorkflowStatus;
  canManage: boolean;
  canReview: boolean;
  canLock: boolean;
  readiness: { ready: boolean; blockers: Array<{ code: string; label: string; count?: number }> };
}) {
  const tasksQuery = useCloseTasks(businessId, period);
  const templatesQuery = useCloseTemplates(workspaceId);
  const assigneesQuery = useCloseAssignees(businessId);
  const generate = useGenerateCloseTasks(businessId, period, workspaceId);
  const createTask = useCreateCloseTask(businessId, period, workspaceId);
  const updateTask = useUpdateCloseTask(businessId, period, workspaceId);
  const deleteTask = useDeleteCloseTask(businessId, period, workspaceId);
  const createTemplate = useCreateCloseTemplate(workspaceId);
  const updateTemplate = useUpdateCloseTemplate(workspaceId);
  const action = useCloseAction(businessId, period, workspaceId);
  const [selectedTemplate,setSelectedTemplate] = React.useState("");
  const [taskTitle,setTaskTitle] = React.useState("");
  const [taskCategory,setTaskCategory] = React.useState<CloseTaskCategory>("GENERAL");
  const [taskPriority,setTaskPriority] = React.useState<CloseTaskPriority>("NORMAL");
  const [taskDue,setTaskDue] = React.useState("");
  const [taskRequired,setTaskRequired] = React.useState(true);
  const [taskAssignee,setTaskAssignee] = React.useState("");
  const [filter,setFilter] = React.useState<"ALL"|CloseTaskStatus>("ALL");
  const [message,setMessage] = React.useState<string|null>(null);
  const [error,setError] = React.useState<string|null>(null);
  const tasks = tasksQuery.data ?? [];
  const assignees = assigneesQuery.data ?? [];
  const customTemplates = templatesQuery.data?.customTemplates ?? [];
  const starterTemplates = templatesQuery.data?.starterTemplates ?? [];
  const completed = tasks.filter((task)=>task.status==="COMPLETED").length;
  const required = tasks.filter((task)=>task.isRequired);
  const completedRequired = required.filter((task)=>task.status==="COMPLETED").length;
  const overdue = tasks.filter((task) => isOverdue(task, businessTimezone)).length;
  const blocked = tasks.filter((task)=>task.status==="BLOCKED").length;
  const unassigned = tasks.filter((task)=>!task.assignedTo && task.status!=="COMPLETED").length;
  const filteredTasks = filter==="ALL" ? tasks : tasks.filter((task)=>task.status===filter);
  const busy = generate.isPending || createTask.isPending || updateTask.isPending || deleteTask.isPending || createTemplate.isPending || updateTemplate.isPending || action.isPending;

  const runAction = async (next: CloseAction) => {
    setMessage(null); setError(null);
    let note: string | null = null;
    if (next === "REQUEST_CHANGES") note = window.prompt("Tell the preparer what needs to change:")?.trim() ?? null;
    if (next === "LOCK") note = window.prompt("Enter the reason for locking this accounting period:")?.trim() ?? null;
    if (next === "REOPEN") note = window.prompt("Enter the reason for reopening this locked period:")?.trim() ?? null;
    if (["REQUEST_CHANGES","LOCK","REOPEN"].includes(next) && !note) return;
    try {
      await action.mutateAsync({ action: next, note });
      setMessage(next==="LOCK"?"Period locked. Dated financial records are now protected.":next==="REOPEN"?"Period reopened. Its financial records can be edited again.":next==="SUBMIT"?"Submitted to an independent reviewer.":next==="APPROVE"?"Review approved. A workspace owner can now lock the period.":next==="REQUEST_CHANGES"?"Changes requested from the preparer.":"Close preparation started.");
    } catch (cause) { setError(cause instanceof Error?cause.message:"The close action could not be completed."); }
  };

  const applyTemplate = async () => {
    if (!selectedTemplate) return;
    setError(null); setMessage(null);
    try {
      const input = selectedTemplate.startsWith("builtin:")
        ? { builtinTemplateId: selectedTemplate.slice(8) as CloseTemplateKey }
        : { templateId: selectedTemplate.slice(7) };
      const result = await generate.mutateAsync(input);
      setMessage(result.inserted
        ? result.inserted+" task(s) added. "+result.existing+" already existed."
        : "This checklist was already generated. No duplicate tasks were created.");
    } catch (cause) { setError(cause instanceof Error?cause.message:"Could not generate this checklist."); }
  };

  const addTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(null); setMessage(null);
    try {
      await createTask.mutateAsync({
        title: taskTitle,
        category: taskCategory,
        priority: taskPriority,
        isRequired: taskRequired,
        dueDate: taskDue || null,
        assignedTo: taskAssignee || null,
      });
      setTaskTitle(""); setTaskDue("");
      setMessage("Task added to this close period.");
    } catch (cause) { setError(cause instanceof Error?cause.message:"Could not add the task."); }
  };

  const saveAsTemplate = async () => {
    if (!tasks.length) return;
    const name = window.prompt("Name this reusable checklist:");
    if (!name?.trim()) return;
    setError(null); setMessage(null);
    try {
      await createTemplate.mutateAsync({
        name: name.trim(),
        description: "Saved from "+period+" close for reuse by this practice.",
        tasks: tasks.map((task)=>({
          title: task.title,
          instructions: task.instructions,
          category: task.category,
          priority: task.priority,
          isRequired: task.isRequired,
          dueDay: task.dueDate ? Number(task.dueDate.slice(-2)) : null,
        })),
      });
      setMessage("Reusable close template saved.");
    } catch (cause) { setError(cause instanceof Error?cause.message:"Could not save the template."); }
  };

  const update = async (taskId: string, changes: { status?: CloseTaskStatus; assignedTo?: string|null }) => {
    setError(null);
    try { await updateTask.mutateAsync({ taskId, changes }); }
    catch (cause) { setError(cause instanceof Error?cause.message:"Could not update the task."); }
  };

  return <Card className="mt-4 border-[#d5e8db] dark:border-[#34473c]">
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-[#008F4C]"/><CardTitle className="text-sm">Close checklist & review</CardTitle></div>
        <Badge variant={status==="CLOSED"?"success":status==="CHANGES_REQUESTED"?"warning":status==="APPROVED"?"success":"neutral"}>{WORKFLOW_LABEL[status]}</Badge>
      </div>
      <CardDescription>Tasks, ownership and period sign-off for {period}. Checklist completion does not itself alter financial records.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[["Tasks",tasks.length],["Completed",completed],["Required left",required.length-completedRequired],["Overdue",overdue],["Unassigned",unassigned]].map(([label,value])=>
          <div key={label} className="rounded-lg bg-muted/35 p-2.5"><p className="text-[10px] text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{value}</p></div>)}
      </div>
      {tasks.length>0&&<div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground"><span>Required task progress</span><span className="font-semibold text-foreground">{completedRequired}/{required.length}</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#00A859] transition-all" style={{width:(required.length?completedRequired/required.length*100:0)+"%"}}/></div>
      </div>}

      {canManage&&status!=="CLOSED"&&status!=="APPROVED"&&status!=="READY_FOR_FILING"&&<div className="rounded-xl border border-border p-3">
        <p className="text-xs font-semibold">Start from a checklist template</p>
        <p className="mt-1 text-[11px] text-muted-foreground">Starter lists are examples. Confirm your client's actual obligations and filing dates with your practice.</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <select aria-label="Close checklist template" className={fieldClass()+" min-w-0 flex-1"} value={selectedTemplate} onChange={(event)=>setSelectedTemplate(event.target.value)}>
            <option value="">Choose a checklist...</option>
            <optgroup label="Starter templates">{starterTemplates.map((template)=><option key={template.id} value={"builtin:"+template.id}>{template.name} ({template.tasks.length} tasks)</option>)}</optgroup>
            {customTemplates.length>0&&<optgroup label="Practice templates">{customTemplates.filter((template)=>template.isActive).map((template)=><option key={template.id} value={"custom:"+template.id}>{template.name}</option>)}</optgroup>}
          </select>
          <Button size="sm" onClick={()=>void applyTemplate()} disabled={!selectedTemplate||busy}><Plus className="h-3.5 w-3.5"/>Generate tasks</Button>
        </div>
      </div>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">Period tasks <span className="font-normal text-muted-foreground">({tasks.length})</span></p>
        <select aria-label="Filter close tasks" className="h-8 rounded-md border border-input bg-card px-2 text-xs" value={filter} onChange={(event)=>setFilter(event.target.value as "ALL"|CloseTaskStatus)}>
          <option value="ALL">All tasks</option>{STATUS_OPTIONS.map((item)=><option key={item} value={item}>{STATUS_LABEL[item]}</option>)}
        </select>
      </div>
      {tasksQuery.isPending||templatesQuery.isPending?<p className="py-4 text-xs text-muted-foreground">Loading close tasks...</p>
        :tasksQuery.isError?<p role="alert" className="text-xs text-destructive">{tasksQuery.error.message}</p>
        :filteredTasks.length===0?<div className="rounded-lg border border-dashed border-border p-5 text-center"><p className="text-xs font-medium">{tasks.length?"No tasks match this filter.":"No tasks generated for this period yet."}</p><p className="mt-1 text-[11px] text-muted-foreground">Choose a starter checklist or add a task to begin.</p></div>
        :<div className="space-y-2">
          {filteredTasks.map((task)=>{
            const due = isOverdue(task, businessTimezone);
            return <div key={task.id} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><p className={"text-xs font-semibold "+(task.status==="COMPLETED"?"text-muted-foreground line-through":"")}>{task.title}</p>{task.isRequired&&<Badge variant="neutral">Required</Badge>}{due&&<Badge variant="warning">Overdue</Badge>}</div>
                  {task.instructions&&<p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{task.instructions}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5"><Badge variant="neutral">{task.category}</Badge><Badge variant={taskPriorityVariant(task.priority)}>{task.priority}</Badge><span className="text-[10px] text-muted-foreground">{task.dueDate?"Due "+task.dueDate:"No due date"}</span></div>
                </div>
                {canManage&&status!=="CLOSED"&&status!=="APPROVED"&&status!=="READY_FOR_FILING"&&<Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" title="Delete task" disabled={busy} onClick={()=>{if(window.confirm("Remove this task from the close checklist?"))void deleteTask.mutateAsync(task.id).catch((cause)=>setError(cause instanceof Error?cause.message:"Could not remove task."));}}><Trash2 className="h-3.5 w-3.5"/></Button>}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="grid gap-1"><Label className="text-[10px]">Status</Label><select aria-label={"Status for "+task.title} disabled={!canManage||status==="CLOSED"||status==="APPROVED"||status==="READY_FOR_FILING"||busy} className="h-8 rounded-md border border-input bg-card px-2 text-xs" value={task.status} onChange={(event)=>void update(task.id,{status:event.target.value as CloseTaskStatus})}>{STATUS_OPTIONS.map((item)=><option key={item} value={item}>{STATUS_LABEL[item]}</option>)}</select></div>
                <div className="grid gap-1"><Label className="text-[10px]">Assigned to</Label><select aria-label={"Assignee for "+task.title} disabled={!canManage||status==="CLOSED"||status==="APPROVED"||status==="READY_FOR_FILING"||busy} className="h-8 rounded-md border border-input bg-card px-2 text-xs" value={task.assignedTo??""} onChange={(event)=>void update(task.id,{assignedTo:event.target.value||null})}><option value="">Unassigned</option>{assignees.map((person)=><option key={person.id} value={person.id}>{person.fullName}</option>)}</select></div>
                <div className="grid gap-1"><Label className="text-[10px]">Due date</Label><Input aria-label={"Due date for "+task.title} type="date" disabled={!canManage||status==="CLOSED"||status==="APPROVED"||status==="READY_FOR_FILING"||busy} value={task.dueDate??""} onChange={(event)=>void updateTask.mutateAsync({taskId:task.id,changes:{dueDate:event.target.value||null}}).catch((cause)=>setError(cause instanceof Error?cause.message:"Could not update the due date."))} className="h-8 text-xs"/></div>
                <div className="flex items-end"><Button size="sm" variant="outline" className="h-8 text-[10px]" disabled={!canManage||status==="CLOSED"||status==="APPROVED"||status==="READY_FOR_FILING"||busy} onClick={()=>{const note=window.prompt("Task note:",task.notes??"");if(note!==null)void updateTask.mutateAsync({taskId:task.id,changes:{notes:note}}).catch((cause)=>setError(cause instanceof Error?cause.message:"Could not update task notes."));}}>Edit note</Button></div>
              </div>
              {task.notes&&<p className="mt-2 text-[11px] text-muted-foreground">Note: {task.notes}</p>}
            </div>;
          })}
        </div>}

      {canManage&&status!=="CLOSED"&&status!=="APPROVED"&&status!=="READY_FOR_FILING"&&<form onSubmit={addTask} className="rounded-xl border border-border p-3">
        <p className="mb-2 text-xs font-semibold">Add a close task</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-1 sm:col-span-2"><Label htmlFor={"new-close-task-"+businessId} className="text-[10px]">Task name</Label><Input id={"new-close-task-"+businessId} value={taskTitle} onChange={(event)=>setTaskTitle(event.target.value)} placeholder="e.g. Confirm client approval" required minLength={2} maxLength={180} className="h-9 text-xs"/></div>
          <div className="grid gap-1"><Label className="text-[10px]">Category</Label><select className="h-9 rounded-md border border-input bg-card px-2 text-xs" value={taskCategory} onChange={(event)=>setTaskCategory(event.target.value as CloseTaskCategory)}>{CATEGORIES.map((item)=><option key={item} value={item}>{item}</option>)}</select></div>
          <div className="grid gap-1"><Label className="text-[10px]">Priority</Label><select className="h-9 rounded-md border border-input bg-card px-2 text-xs" value={taskPriority} onChange={(event)=>setTaskPriority(event.target.value as CloseTaskPriority)}>{PRIORITIES.map((item)=><option key={item} value={item}>{item}</option>)}</select></div>
          <div className="grid gap-1"><Label className="text-[10px]">Due date</Label><Input type="date" value={taskDue} onChange={(event)=>setTaskDue(event.target.value)} className="h-9 text-xs"/></div>
          <div className="grid gap-1"><Label className="text-[10px]">Assignee</Label><select className="h-9 rounded-md border border-input bg-card px-2 text-xs" value={taskAssignee} onChange={(event)=>setTaskAssignee(event.target.value)}><option value="">Unassigned</option>{assignees.map((person)=><option key={person.id} value={person.id}>{person.fullName}</option>)}</select></div>
        </div>
        <label className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground"><input type="checkbox" checked={taskRequired} onChange={(event)=>setTaskRequired(event.target.checked)}/> Required before the period can be submitted</label>
        <Button size="sm" type="submit" className="mt-3" disabled={!taskTitle.trim()||busy}><Plus className="h-3.5 w-3.5"/>Add task</Button>
      </form>}

      {canManage&&customTemplates.filter((template)=>template.isActive).length>0&&<div className="rounded-lg border border-border p-3">
        <p className="mb-2 text-xs font-semibold">Practice templates</p>
        <div className="space-y-2">{customTemplates.filter((template)=>template.isActive).map((template)=><div key={template.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{template.name} <span className="text-muted-foreground">({template.tasks.length} tasks)</span></span><div className="flex gap-1"><Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" disabled={busy} onClick={()=>{const name=window.prompt("Rename reusable checklist:",template.name)?.trim();if(name)void updateTemplate.mutateAsync({templateId:template.id,changes:{name}}).catch((cause)=>setError(cause instanceof Error?cause.message:"Could not rename template."));}}>Rename</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" disabled={busy||!tasks.length} onClick={()=>{if(window.confirm("Replace "+template.name+" task definitions with the tasks currently shown in "+period+"? Existing period checklists will not change."))void updateTemplate.mutateAsync({templateId:template.id,changes:{tasks:tasks.map((task)=>({id:task.sourceKey.startsWith("custom:"+template.id+":")?task.sourceKey.slice(("custom:"+template.id+":").length):undefined,title:task.title,instructions:task.instructions,category:task.category,priority:task.priority,isRequired:task.isRequired,dueDay:task.dueDate?Number(task.dueDate.slice(-2)):null}))}}).then(()=>setMessage("Template task definitions updated. Existing period snapshots were not changed.")).catch((cause)=>setError(cause instanceof Error?cause.message:"Could not update template tasks."));}}>Update tasks from this close</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-[10px] text-destructive" disabled={busy} onClick={()=>{if(window.confirm("Archive "+template.name+"? Existing period checklists will remain unchanged."))void updateTemplate.mutateAsync({templateId:template.id,changes:{isActive:false}}).then(()=>setMessage("Template archived. Existing period checklists were not changed.")).catch((cause)=>setError(cause instanceof Error?cause.message:"Could not archive template."));}}>Archive</Button></div></div>)}</div>
      </div>}

      {canManage&&tasks.length>0&&status!=="CLOSED"&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 p-3">
        <p className="text-[11px] text-muted-foreground">Turn this checklist into a reusable starting point for other clients.</p>
        <Button size="sm" variant="outline" onClick={()=>void saveAsTemplate()} disabled={busy}><Save className="h-3.5 w-3.5"/>Save as template</Button>
      </div>}

      <div className="rounded-xl border border-border p-3">
        <div className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 text-[#008F4C]"/><div><p className="text-xs font-semibold">Period review & control</p><p className="mt-1 text-[11px] text-muted-foreground">{readiness.ready?"Financial readiness checks currently pass.":"Financial readiness blockers must be resolved before the preparer can submit this period."} Required close tasks must also be complete.</p></div></div>
        {!readiness.ready&&<ul className="mt-2 space-y-1 text-[11px] text-muted-foreground">{readiness.blockers.map((item)=><li key={item.code} className="flex gap-2"><AlertCircle className="mt-0.5 h-3 w-3 shrink-0"/><span>{item.label}{item.count? " ("+item.count+")":""}</span></li>)}</ul>}
        {status==="IN_REVIEW"&&<Button size="sm" className="mt-3" disabled={!canManage||busy||!readiness.ready||required.length===0||completedRequired!==required.length} onClick={()=>void runAction("SUBMIT")}>Submit for review</Button>}
        {status==="NOT_STARTED"&&<Button size="sm" className="mt-3" disabled={!canManage||busy} onClick={()=>void runAction("START")}>Start close</Button>}
        {status==="CHANGES_REQUESTED"&&<Button size="sm" className="mt-3" disabled={!canManage||busy} onClick={()=>void runAction("START")}>Resume preparation</Button>}
        {status==="READY_FOR_FILING"&&(canReview
          ?<div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void runAction("REQUEST_CHANGES")}>Request changes</Button><Button size="sm" disabled={busy} onClick={()=>void runAction("APPROVE")}><CheckCircle2 className="h-3.5 w-3.5"/>Approve review</Button></div>
          :<p className="mt-3 text-[11px] text-muted-foreground">Awaiting an authorised independent reviewer.</p>)}
        {status==="APPROVED"&&(canLock
          ?<Button size="sm" className="mt-3" disabled={busy} onClick={()=>void runAction("LOCK")}>Lock accounting period</Button>
          :<p className="mt-3 text-[11px] text-muted-foreground">Approved. Awaiting a workspace owner or administrator to lock the period.</p>)}
        {status==="CLOSED"&&<div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[11px] text-emerald-700 dark:text-emerald-300">This period is locked against dated financial changes.</span>{canLock&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void runAction("REOPEN")}>Reopen period</Button>}</div>}
        {message&&<p role="status" className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-300">{message}</p>}
        {error&&<p role="alert" className="mt-2 text-[11px] text-destructive">{error}</p>}
      </div>
    </CardContent>
  </Card>;
}
