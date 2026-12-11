import * as React from "react";
import { Archive, FileUp, FileText, HandCoins, RotateCcw, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { UjumuMetric } from "@/components/design/ujumu";
import { BusinessRequiredState, EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { CustomerStatementPanel } from "@/features/receivables/components/CustomerStatementPanel";
import { PaymentPromisesPanel } from "@/features/receivables/components/PaymentPromisesPanel";
import { CustomerDialog } from "../components/CustomerDialog";
import { CustomerAliasesPanel } from "../components/CustomerAliasesPanel";
import { CustomerImportPanel } from "../components/CustomerImportPanel";
import { useArchiveCustomer, useCreateCustomer, useCustomers, useRestoreCustomer, useUpdateCustomer } from "../hooks/use-customers";

export function CustomersPage() {
  const { selectedBusiness, selectedBusinessId, isLoading: isBusinessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const [search, setSearch] = React.useState("");
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [showImport, setShowImport] = React.useState(false);
  const [aliasCustomerId, setAliasCustomerId] = React.useState("");
  const [statementCustomerId, setStatementCustomerId] = React.useState("");
  const [promiseCustomerId, setPromiseCustomerId] = React.useState("");
  const query = useCustomers(selectedBusinessId, search, includeArchived);
  const createMutation = useCreateCustomer(selectedBusinessId);
  const updateMutation = useUpdateCustomer(selectedBusinessId);
  const archiveMutation = useArchiveCustomer(selectedBusinessId);
  const restoreMutation = useRestoreCustomer(selectedBusinessId);
  const canManage = selectedBusiness.accessRole !== "VIEWER";
  const customers = query.data?.customers ?? [];
  const statementCustomer = customers.find((customer) => customer.id === statementCustomerId) ?? null;
  const promiseCustomer = customers.find((customer) => customer.id === promiseCustomerId) ?? null;

  const archive = (customerId: string, name: string) => {
    if (!window.confirm(`Archive ${name}? Historical invoices will be retained, but this customer cannot be selected for new invoices.`)) return;
    setActionError(null);
    void archiveMutation.mutateAsync(customerId).catch((error) => setActionError(error instanceof Error ? error.message : "Unable to archive customer."));
  };

  if (isBusinessLoading) return <LoadingState label="Loading client businesses..." />;
  if (isUnavailable) return <ErrorState title="Unable to load client businesses" description="The business directory could not be retrieved." onRetry={retryBusinessDirectory} />;
  if (!selectedBusinessId) return <BusinessRequiredState title="Add a client business to manage customers" description="Customer records belong to a specific client. Add your first client business, then return here to create and manage its customers." />;

  return <div className="ujumu-redesign space-y-6">
    <PageHeader title="Customers" description={`Customer directory for ${selectedBusiness.name}. Records are isolated to this client business.`} badge={<Badge variant="success">Live workspace data</Badge>} actions={canManage ? <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setShowImport((value) => !value)}><FileUp className="h-4 w-4" />Import Customers</Button><CustomerDialog onSave={(input) => createMutation.mutateAsync(input).then(() => undefined)} /></div> : undefined} />
    {showImport && canManage && <CustomerImportPanel businessId={selectedBusinessId} onImported={() => { setShowImport(false); setSearch(""); setIncludeArchived(false); }} onClose={() => setShowImport(false)} />}
    {!query.isPending && !query.isError && customers.length > 0 ? (
      <div className="grid gap-3 sm:grid-cols-3">
        <UjumuMetric label="Customers in view" value={customers.length} helper={includeArchived ? "Active and archived records" : "Current client directory"} tone="info" />
        <UjumuMetric label="Active" value={customers.filter((customer) => !customer.archivedAt).length} helper="Available for new invoices" tone="success" />
        <UjumuMetric label="Archived" value={customers.filter((customer) => Boolean(customer.archivedAt)).length} helper="Historical customer records" tone="neutral" />
      </div>
    ) : null}
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Search customers" placeholder="Search name, phone, email or reference..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} className="h-4 w-4 rounded border-input accent-primary" />Include archived</label>
      </CardContent>
    </Card>
    {aliasCustomerId ? <CustomerAliasesPanel businessId={selectedBusinessId} customer={customers.find((customer) => customer.id === aliasCustomerId) ?? null} canManage={canManage} onClose={() => setAliasCustomerId("")} /> : null}
    {statementCustomer ? <CustomerStatementPanel businessId={selectedBusinessId} customer={statementCustomer} onClose={() => setStatementCustomerId("")} /> : null}
    {promiseCustomer ? <PaymentPromisesPanel businessId={selectedBusinessId} customer={promiseCustomer} canManage={canManage} onClose={() => setPromiseCustomerId("")} /> : null}
    {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
    {query.isPending ? <LoadingState label="Loading customers..." /> : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : customers.length === 0 ? <EmptyState icon={<Users className="h-5 w-5" />} title={search ? "No matching customers" : "No customers yet"} description={search ? "Try a different name, phone number or reference." : "Add customers here or create them while recording invoices."} /> : (
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Phone</TableHead><TableHead>Email</TableHead><TableHead>Reference</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>
                {customers.map((customer) => (
                  <TableRow key={customer.id} className={customer.archivedAt ? "opacity-65" : undefined}>
                    <TableCell className="font-medium text-foreground">
                      <span>{customer.name}</span>
                      {customer.aliases?.length ? <span className="block text-[11px] font-normal text-muted-foreground">Aliases: {customer.aliases.join(", ")}</span> : null}
                      <button type="button" className="mt-1 inline-flex text-[11px] font-medium text-primary underline-offset-2 hover:underline" onClick={() => setAliasCustomerId((current) => current === customer.id ? "" : customer.id)} aria-expanded={aliasCustomerId === customer.id}>{aliasCustomerId === customer.id ? "Hide aliases" : canManage ? "Manage aliases" : "View aliases"}</button>
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">{customer.phone ?? "Not provided"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{customer.email ?? "Not provided"}</TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">{customer.externalReference ?? "-"}</TableCell>
                    <TableCell><Badge variant={customer.archivedAt ? "neutral" : "success"}>{customer.archivedAt ? "Archived" : "Active"}</Badge></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => setStatementCustomerId((current) => current === customer.id ? "" : customer.id)} aria-expanded={statementCustomerId === customer.id}><FileText className="h-3.5 w-3.5" />Statement</Button>
                        <Button size="sm" variant="ghost" onClick={() => setPromiseCustomerId((current) => current === customer.id ? "" : customer.id)} aria-expanded={promiseCustomerId === customer.id}><HandCoins className="h-3.5 w-3.5" />Promises</Button>
                        {canManage && (customer.archivedAt
                          ? <Button size="sm" variant="outline" onClick={() => { setActionError(null); void restoreMutation.mutateAsync(customer.id).catch((error) => setActionError(error instanceof Error ? error.message : "Unable to restore customer.")); }} disabled={restoreMutation.isPending}><RotateCcw className="h-3.5 w-3.5" />Restore</Button>
                          : <><CustomerDialog customer={customer} onSave={(input) => updateMutation.mutateAsync({ customerId: customer.id, changes: input }).then(() => undefined)} /><Button size="sm" variant="ghost" className="text-destructive" onClick={() => archive(customer.id, customer.name)} disabled={archiveMutation.isPending}><Archive className="h-3.5 w-3.5" />Archive</Button></>)}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    )}
  </div>;
}
