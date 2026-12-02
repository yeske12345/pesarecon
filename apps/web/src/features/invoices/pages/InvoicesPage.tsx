import * as React from "react";
import { Plus, Search } from "lucide-react";
import { formatMoneyMinorUnits, INVOICE_STATUSES, type InvoiceStatus } from "@ujumu/shared";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { InvoiceStatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useCreateCustomer, useCustomers } from "@/features/customers/hooks/use-customers";
import { CustomerDialog } from "@/features/customers/components/CustomerDialog";
import { InvoiceDialog } from "../components/InvoiceDialog";
import { InvoiceDetailDialog } from "../components/InvoiceDetailDialog";
import { InvoiceImportPanel } from "../components/InvoiceImportPanel";
import { useCreateInvoice, useInvoices, useUpdateInvoice, useVoidInvoice, type InvoiceInput, type InvoiceRecord } from "../hooks/use-invoices";

export function InvoicesPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const [search, setSearch] = React.useState(""); const [statusFilter, setStatusFilter] = React.useState<InvoiceStatus | "ALL">("ALL");
  const [invoiceDialogOpen, setInvoiceDialogOpen] = React.useState(false); const [customerDialogOpen, setCustomerDialogOpen] = React.useState(false); const [editingInvoice, setEditingInvoice] = React.useState<InvoiceRecord | null>(null); const [detailInvoiceId, setDetailInvoiceId] = React.useState("");
  const customersQuery = useCustomers(selectedBusinessId, "", false); const invoicesQuery = useInvoices(selectedBusinessId, search, statusFilter);
  const createCustomer = useCreateCustomer(selectedBusinessId); const createInvoice = useCreateInvoice(selectedBusinessId); const updateInvoice = useUpdateInvoice(selectedBusinessId); const voidInvoice = useVoidInvoice(selectedBusinessId);
  const canManage = selectedBusiness.accessRole !== "VIEWER";
  const customers = (customersQuery.data?.customers ?? []).filter((customer) => !customer.archivedAt); const invoices = invoicesQuery.data ?? [];
  const saveInvoice = async (input: Partial<InvoiceInput>) => { if (editingInvoice) await updateInvoice.mutateAsync({ invoiceId: editingInvoice.id, changes: input }); else await createInvoice.mutateAsync(input as InvoiceInput); };
  const openNewInvoice = () => { setEditingInvoice(null); setInvoiceDialogOpen(true); };
  const openEditInvoice = (invoice: InvoiceRecord) => { setEditingInvoice(invoice); setInvoiceDialogOpen(true); };
  const handleVoid = async (invoice: InvoiceRecord) => { if (!window.confirm(`Void invoice ${invoice.invoiceNumber}? This is only allowed when no effective payment allocations remain.`)) return; try { await voidInvoice.mutateAsync(invoice.id); } catch (error) { window.alert(error instanceof Error ? error.message : "Invoice could not be voided."); } };

  if (isBusinessLoading) return <LoadingState label="Loading client businesses..." />;
  if (isUnavailable) return <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved." onRetry={retryBusinessDirectory} />;
  if (!selectedBusinessId) return <BusinessRequiredState title="Add a client business before managing invoices" description="Invoices and invoice-import history are stored under a client business. Add your first client business to start creating or importing invoices." />;

  return <div className="space-y-6">
    <PageHeader title="Invoices & Expected Payments" description={`Manage client invoices and expected payments for ${selectedBusiness.name}`} badge={<Badge variant="success">Live API</Badge>} actions={canManage ? <Button size="sm" onClick={openNewInvoice}><Plus className="h-4 w-4" />Create Invoice</Button> : undefined} />
    <InvoiceImportPanel businessId={selectedBusinessId} canManage={canManage} />
    {customersQuery.isError && <p role="alert" className="text-sm text-destructive">Customer records could not be loaded. You can still create an invoice without linking a customer.</p>}
    <Card><CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="relative w-full sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Search invoices by number or customer" placeholder="Search invoice number or customer..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div><div className="w-full sm:w-52"><Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as InvoiceStatus | "ALL")}><SelectTrigger aria-label="Filter invoices by status"><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="ALL">All Statuses</SelectItem>{INVOICE_STATUSES.map((status) => <SelectItem key={status} value={status}>{status.replace(/_/g, " ")}</SelectItem>)}</SelectContent></Select></div></CardContent></Card>
    {invoicesQuery.isPending ? <LoadingState label="Loading client invoices..." /> : invoicesQuery.isError ? <ErrorState onRetry={() => void invoicesQuery.refetch()} /> : invoices.length === 0 ? <EmptyState title="No matching invoices" description="Create an invoice or import a CSV/XLSX invoice register for this client business." /> : <Card><CardHeader><CardTitle>Invoice Register</CardTitle><CardDescription>Outstanding amounts are derived from effective payment allocations and reversals.</CardDescription></CardHeader><CardContent className="p-0"><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Customer</TableHead><TableHead>Due Date</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{invoices.map((invoice) => <TableRow key={invoice.id}><TableCell className="font-financial text-xs font-semibold">{invoice.invoiceNumber}</TableCell><TableCell className="text-sm">{invoice.customerName ?? "Not linked"}</TableCell><TableCell className="font-financial text-xs text-muted-foreground">{invoice.dueDate ?? "Not set"}</TableCell><TableCell className="text-right font-financial text-xs">{formatMoneyMinorUnits(invoice.amountDueMinor)}</TableCell><TableCell className="text-right font-financial text-xs">{formatMoneyMinorUnits(invoice.paidMinor)}</TableCell><TableCell className="text-right font-financial text-xs font-semibold">{formatMoneyMinorUnits(invoice.outstandingMinor)}</TableCell><TableCell><InvoiceStatusBadge status={invoice.status} /></TableCell><TableCell><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setDetailInvoiceId(invoice.id)}>View</Button>{canManage && invoice.status !== "VOID" && <><Button size="sm" variant="ghost" onClick={() => openEditInvoice(invoice)}>Edit</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => void handleVoid(invoice)} disabled={voidInvoice.isPending}>Void</Button></>}</div></TableCell></TableRow>)}</TableBody></Table></div></CardContent></Card>}
    <InvoiceDialog open={invoiceDialogOpen} invoice={editingInvoice} customers={customers} onOpenChange={setInvoiceDialogOpen} onSave={saveInvoice} onCreateCustomer={() => setCustomerDialogOpen(true)} />
    <CustomerDialog open={customerDialogOpen} onOpenChange={setCustomerDialogOpen} onSave={(input) => createCustomer.mutateAsync(input).then(() => undefined)} />
    <InvoiceDetailDialog businessId={selectedBusinessId} invoiceId={detailInvoiceId} open={Boolean(detailInvoiceId)} canManage={canManage} onOpenChange={(open) => { if (!open) setDetailInvoiceId(""); }} />
  </div>;
}
