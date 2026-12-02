import * as React from "react";
import { Archive, FileUp, RotateCcw, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { CustomerDialog } from "../components/CustomerDialog";
import { CustomerImportPanel } from "../components/CustomerImportPanel";
import { useArchiveCustomer, useCreateCustomer, useCustomers, useRestoreCustomer, useUpdateCustomer } from "../hooks/use-customers";

export function CustomersPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const [search, setSearch] = React.useState("");
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [showImport, setShowImport] = React.useState(false);
  const query = useCustomers(selectedBusinessId, search, includeArchived);
  const createMutation = useCreateCustomer(selectedBusinessId);
  const updateMutation = useUpdateCustomer(selectedBusinessId);
  const archiveMutation = useArchiveCustomer(selectedBusinessId);
  const restoreMutation = useRestoreCustomer(selectedBusinessId);
  const canManage = selectedBusiness.accessRole !== "VIEWER";
  const customers = query.data?.customers ?? [];

  const archive = (customerId: string, name: string) => {
    if (!window.confirm(`Archive ${name}? Historical invoices will be retained, but this customer cannot be selected for new invoices.`)) return;
    setActionError(null);
    void archiveMutation.mutateAsync(customerId).catch((error) => setActionError(error instanceof Error ? error.message : "Unable to archive customer."));
  };

  if (isBusinessLoading) return <LoadingState label="Loading client businesses..." />;
  if (isUnavailable) return <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved." onRetry={retryBusinessDirectory} />;
  if (!selectedBusinessId) return <BusinessRequiredState title="Add a client business to manage customers" description="Customer records belong to a specific client. Add your first client business, then return here to create and manage its customers." />;

  return <div className="space-y-6">
    <PageHeader title="Customers" description={`Customer directory for ${selectedBusiness.name}. Records are isolated to this client business.`} badge={<Badge variant="success">Live workspace data</Badge>} actions={canManage ? <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setShowImport((value) => !value)}><FileUp className="h-4 w-4" />Import Customers</Button><CustomerDialog onSave={(input) => createMutation.mutateAsync(input).then(() => undefined)} /></div> : undefined} />
    {showImport && canManage && <CustomerImportPanel businessId={selectedBusinessId} onImported={() => { setShowImport(false); setSearch(""); setIncludeArchived(false); }} onClose={() => setShowImport(false)} />}
    <Card><CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative w-full sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Search customers" placeholder="Search name, phone, email or reference..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
      <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} className="h-4 w-4 rounded border-input accent-primary" />Include archived</label>
    </CardContent></Card>
    {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
    {query.isPending ? <LoadingState label="Loading customers..." /> : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : customers.length === 0 ? <EmptyState icon={<Users className="h-5 w-5" />} title={search ? "No matching customers" : "No customers yet"} description={search ? "Try a different name, phone number or reference." : "Add customers here or create them while recording invoices."} /> : <Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Phone</TableHead><TableHead>Email</TableHead><TableHead>Reference</TableHead><TableHead>Status</TableHead>{canManage && <TableHead className="text-right">Actions</TableHead>}</TableRow></TableHeader><TableBody>{customers.map((customer) => <TableRow key={customer.id} className={customer.archivedAt ? "opacity-65" : undefined}><TableCell className="font-medium text-foreground">{customer.name}</TableCell><TableCell className="font-financial text-xs text-muted-foreground">{customer.phone ?? "Not provided"}</TableCell><TableCell className="text-sm text-muted-foreground">{customer.email ?? "Not provided"}</TableCell><TableCell className="font-financial text-xs text-muted-foreground">{customer.externalReference ?? "-"}</TableCell><TableCell><Badge variant={customer.archivedAt ? "neutral" : "success"}>{customer.archivedAt ? "Archived" : "Active"}</Badge></TableCell>{canManage && <TableCell><div className="flex justify-end gap-2">{customer.archivedAt ? <Button size="sm" variant="outline" onClick={() => { setActionError(null); void restoreMutation.mutateAsync(customer.id).catch((error) => setActionError(error instanceof Error ? error.message : "Unable to restore customer.")); }} disabled={restoreMutation.isPending}><RotateCcw className="h-3.5 w-3.5" />Restore</Button> : <><CustomerDialog customer={customer} onSave={(input) => updateMutation.mutateAsync({ customerId: customer.id, changes: input }).then(() => undefined)} /><Button size="sm" variant="ghost" className="text-destructive" onClick={() => archive(customer.id, customer.name)} disabled={archiveMutation.isPending}><Archive className="h-3.5 w-3.5" />Archive</Button></>}</div></TableCell>}</TableRow>)}</TableBody></Table></CardContent></Card>}
  </div>;
}
