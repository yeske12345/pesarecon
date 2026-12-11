import * as React from "react";
import { CalendarClock, Check, Pause, Pencil, Play, Plus, Repeat2, X } from "lucide-react";
import { formatMoneyMinorUnits, type RecurringInvoiceCadence } from "@ujumu/shared";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useCreateRecurringInvoiceTemplate,
  useGenerateRecurringInvoiceDraft,
  useRecurringInvoiceTemplates,
  useUpdateRecurringInvoiceTemplate,
  type RecurringInvoiceTemplate,
  type RecurringInvoiceTemplateInput,
} from "../hooks/use-recurring-invoices";

interface CustomerOption { id: string; name: string; }
interface Props { businessId: string; customers: CustomerOption[]; canManage: boolean; }

const today = () => new Date().toISOString().slice(0, 10);
function toMinorUnits(value: string): string | null {
  const match = /^(0|[1-9]\d{0,15})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = BigInt(match[1]!);
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  const amount = whole * 100n + fraction;
  return amount > 0n && amount <= 9_223_372_036_854_775_807n ? amount.toString() : null;
}
function fromMinorUnits(value: string): string {
  const amount = BigInt(value);
  return `${amount / 100n}.${String(amount % 100n).padStart(2, "0")}`;
}
function cadenceLabel(value: RecurringInvoiceCadence): string {
  return value === "ANNUAL" ? "Yearly" : value === "QUARTERLY" ? "Quarterly" : "Monthly";
}

export function RecurringInvoicesPanel({ businessId, customers, canManage }: Props) {
  const query = useRecurringInvoiceTemplates(businessId);
  const create = useCreateRecurringInvoiceTemplate(businessId);
  const update = useUpdateRecurringInvoiceTemplate(businessId);
  const generate = useGenerateRecurringInvoiceDraft(businessId);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RecurringInvoiceTemplate | null>(null);
  const [customerId, setCustomerId] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [cadence, setCadence] = React.useState<RecurringInvoiceCadence>("MONTHLY");
  const [nextDate, setNextDate] = React.useState(today);
  const [dueDays, setDueDays] = React.useState("30");
  const [prefix, setPrefix] = React.useState("INV");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const reset = () => {
    setEditing(null); setCustomerId(""); setDescription(""); setAmount("");
    setCadence("MONTHLY"); setNextDate(today()); setDueDays("30");
    setPrefix("INV"); setPaymentReference(""); setEndDate(""); setError(null); setFormOpen(false);
  };
  const startEdit = (template: RecurringInvoiceTemplate) => {
    setEditing(template); setCustomerId(template.customerId); setDescription(template.description);
    setAmount(fromMinorUnits(template.amountMinor)); setCadence(template.cadence);
    setNextDate(template.nextOccurrenceDate); setDueDays(String(template.dueDays));
    setPrefix(template.invoiceNumberPrefix); setPaymentReference(template.paymentReference ?? ""); setEndDate(template.endDate ?? "");
    setError(null); setNotice(null); setFormOpen(true);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null); setNotice(null);
    const amountMinor = toMinorUnits(amount);
    const days = Number(dueDays);
    if (!customerId || !description.trim() || !amountMinor || !/^\d+$/.test(dueDays) || !Number.isInteger(days) || days < 0 || days > 365) {
      setError("Choose a customer, enter a description and a positive KES amount, and set due days from 0 to 365.");
      return;
    }
    const input: RecurringInvoiceTemplateInput = {
      customerId, description: description.trim(), amountMinor, cadence,
      nextOccurrenceDate: nextDate, dueDays: days,
      invoiceNumberPrefix: prefix.trim(), paymentReference: paymentReference.trim() || null,
      endDate: endDate || null,
    };
    try {
      if (editing) {
        await update.mutateAsync({ templateId: editing.id, changes: input });
        setNotice("Recurring invoice template updated.");
      } else {
        await create.mutateAsync(input);
        setNotice("Recurring invoice template created.");
      }
      reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this recurring invoice template.");
    }
  };
  const handleGenerate = async (template: RecurringInvoiceTemplate) => {
    setError(null); setNotice(null);
    try {
      const result = await generate.mutateAsync({
        templateId: template.id,
        occurrenceDate: template.nextOccurrenceDate,
      });
      setNotice(result.generated && result.invoice
        ? `Draft ${result.invoice.invoiceNumber} created. Review it in the invoice register before issuing.`
        : result.invoice
          ? `Draft ${result.invoice.invoiceNumber} already exists. No duplicate was created.`
          : "No draft is due yet, or this template is inactive.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate a recurring invoice draft.");
    }
  };
  const handleToggle = async (template: RecurringInvoiceTemplate) => {
    setError(null); setNotice(null);
    try {
      await update.mutateAsync({ templateId: template.id, changes: { isActive: !template.isActive } });
      setNotice(template.isActive ? "Template paused. Existing drafts are unchanged." : "Template resumed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update this template.");
    }
  };

  if (query.isPending) return <LoadingState label="Loading recurring invoice templates..." />;
  if (query.isError) return <ErrorState title="Recurring invoice templates could not be loaded" onRetry={() => void query.refetch()} />;

  const templates = query.data ?? [];
  return (
    <div className="space-y-4">
      <Card className="border-border/70">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2"><Repeat2 className="h-4 w-4 text-primary" />Recurring invoice templates</CardTitle>
            <CardDescription>Generate one dated draft at a time. Nothing is automatically issued, emailed, allocated or posted.</CardDescription>
          </div>
          {canManage && <Button size="sm" onClick={() => { setEditing(null); setFormOpen((open) => !open); setError(null); }}><Plus className="h-4 w-4" />New template</Button>}
        </CardHeader>
        {formOpen && canManage && (
          <CardContent className="border-t border-border/70 pt-4">
            <form onSubmit={(event) => void submit(event)} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                  <Label>Customer</Label>
                  <Select value={customerId} onValueChange={setCustomerId}>
                    <SelectTrigger><SelectValue placeholder="Select a customer" /></SelectTrigger>
                    <SelectContent>{customers.map((customer) => <SelectItem key={customer.id} value={customer.id}>{customer.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Description</Label>
                  <Input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1_000} placeholder="Monthly bookkeeping retainer" />
                </div>
                <div className="space-y-1.5">
                  <Label>Amount (KES)</Label>
                  <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="15000.00" />
                </div>
                <div className="space-y-1.5">
                  <Label>Frequency</Label>
                  <Select value={cadence} onValueChange={(value) => setCadence(value as RecurringInvoiceCadence)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="MONTHLY">Monthly</SelectItem><SelectItem value="QUARTERLY">Quarterly</SelectItem><SelectItem value="ANNUAL">Yearly</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Next invoice date</Label>
                  <Input type="date" value={nextDate} onChange={(event) => setNextDate(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Payment due after (days)</Label>
                  <Input inputMode="numeric" value={dueDays} onChange={(event) => setDueDays(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Invoice number prefix</Label>
                  <Input value={prefix} onChange={(event) => setPrefix(event.target.value)} maxLength={20} />
                </div>
                <div className="space-y-1.5">
                  <Label>Stop after (optional)</Label>
                  <Input type="date" min={nextDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Payment reference base (optional)</Label>
                  <Input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} maxLength={240} placeholder="Client reference" />
                  <p className="text-xs text-muted-foreground">A template and date suffix is added to each generated invoice so references stay unique.</p>
                </div>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={create.isPending || update.isPending || customers.length === 0}>
                  <Check className="h-4 w-4" />{editing ? "Save template" : "Create template"}
                </Button>
                <Button type="button" variant="outline" onClick={reset}><X className="h-4 w-4" />Cancel</Button>
              </div>
              {customers.length === 0 && <p className="text-xs text-muted-foreground">Add a customer before creating a recurring invoice template.</p>}
            </form>
          </CardContent>
        )}
      </Card>

      {error && !formOpen && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {templates.length === 0 ? (
        <EmptyState title="No recurring invoice templates" description="Create a template for a repeat customer invoice. Each occurrence is generated as a draft for review." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {templates.map((template) => (
            <Card key={template.id} className="border-border/70">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{template.customerName}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{template.description}</p>
                  </div>
                  <Badge variant={template.isActive ? "success" : "neutral"}>{template.isActive ? "Active" : "Paused"}</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/40 p-3">
                  <div><p className="text-[11px] text-muted-foreground">Amount</p><p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(template.amountMinor)}</p></div>
                  <div><p className="text-[11px] text-muted-foreground">Frequency</p><p className="text-sm font-medium">{cadenceLabel(template.cadence)}</p></div>
                  <div><p className="text-[11px] text-muted-foreground">Next date</p><p className="font-financial text-sm font-medium">{template.nextOccurrenceDate}</p></div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" />Due {template.dueDays} days after issue</p>
                  {canManage && <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" disabled={!template.isActive || generate.isPending} onClick={() => void handleGenerate(template)}><Play className="h-3.5 w-3.5" />Generate draft</Button>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(template)} aria-label={`Edit template for ${template.customerName}`}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => void handleToggle(template)} aria-label={template.isActive ? "Pause template" : "Resume template"}>{template.isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}</Button>
                  </div>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
