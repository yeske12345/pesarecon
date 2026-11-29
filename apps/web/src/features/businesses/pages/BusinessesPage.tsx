import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CreateClientBusinessInput } from "@ujumu/shared";
import { Archive, Building2, Check, CreditCard, Trash2 } from "lucide-react";
import type { BusinessMembershipRole } from "@ujumu/shared";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { PaymentAccountTypeBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api-client";
import { AddBusinessDialog } from "../components/AddBusinessDialog";
import { AddPaymentAccountDialog } from "../components/AddPaymentAccountDialog";
import { EditPaymentAccountDialog } from "../components/EditPaymentAccountDialog";
import { EditBusinessDialog } from "../components/EditBusinessDialog";
import { BusinessMembershipManager } from "../components/BusinessMembershipManager";
import { useBusinessMembers, useWorkspaceMembers } from "../hooks/use-business-members";
import { usePaymentAccounts } from "../hooks/use-payment-accounts";
import { useBusinessDirectory } from "../hooks/use-business-directory";
import { useBusinessContext } from "@/hooks/use-business-context";

interface BusinessRecord { id: string; name: string; registrationNumber: string | null; currency: "KES"; isActive: boolean; }

export function BusinessesPage() {
  const queryClient = useQueryClient();
  const { workspaceId, workspacesQuery, businessesQuery } = useBusinessDirectory();
  const { businesses, selectedBusinessId, selectedBusiness, setSelectedBusinessId } = useBusinessContext();
  const archivedBusinesses = (businessesQuery.data ?? []).filter((business) => !business.isActive);
  const accountsQuery = usePaymentAccounts(selectedBusinessId);
  const selectedWorkspaceId = selectedBusiness.workspaceId || workspaceId;
  const selectedWorkspace = (workspacesQuery.data?.workspaces ?? []).find((workspace) => workspace.id === selectedWorkspaceId);
  const isWorkspaceOwner = (selectedWorkspace ?? workspacesQuery.data?.workspaces[0])?.role === "OWNER";
  const canManageBusiness = selectedBusiness.accessRole === "WORKSPACE_OWNER" || selectedBusiness.accessRole === "BUSINESS_ADMIN";
  const canManageMembers = selectedBusiness.accessRole === "WORKSPACE_OWNER" || selectedBusiness.accessRole === "BUSINESS_ADMIN";
  const businessMembersQuery = useBusinessMembers(selectedBusinessId, canManageMembers);
  const workspaceMembersQuery = useWorkspaceMembers(selectedBusinessId, canManageMembers);

  const createPaymentAccount = async (input: { accountType: "PAYBILL" | "TILL" | "POCHI" | "OTHER"; accountIdentifier: string; displayName: string }) => {
    if (!selectedBusinessId) throw new Error("Select a client business first.");
    await apiRequest(`/businesses/${selectedBusinessId}/payment-accounts`, {
      method: "POST",
      body: JSON.stringify(input),
    });
    await queryClient.invalidateQueries({ queryKey: ["payment-accounts", selectedBusinessId] });
  };

  const createBusiness = async (values: CreateClientBusinessInput) => {
    if (!selectedWorkspaceId) throw new Error("Create a workspace before adding client businesses.");
    if (!isWorkspaceOwner) throw new Error("Only a workspace owner can add client businesses.");
    const hasInitialAccount = Boolean(values.primaryAccountType && values.primaryAccountIdentifier && values.primaryAccountLabel);
    await apiRequest(hasInitialAccount ? `/workspaces/${selectedWorkspaceId}/businesses/setup` : `/workspaces/${selectedWorkspaceId}/businesses`, {
      method: "POST",
      body: JSON.stringify(hasInitialAccount ? {
        name: values.name,
        registrationNumber: values.registrationNumber || null,
        paymentAccount: { accountType: values.primaryAccountType, accountIdentifier: values.primaryAccountIdentifier, displayName: values.primaryAccountLabel },
      } : {
        name: values.name,
        registrationNumber: values.registrationNumber || null,
      }),
    });
    await queryClient.invalidateQueries({ queryKey: ["businesses"] });
  };

  const updateBusiness = async (businessId: string, values: { name: string; registrationNumber: string | null }) => {
    await apiRequest(`/businesses/${businessId}`, { method: "PATCH", body: JSON.stringify(values) });
    await queryClient.invalidateQueries({ queryKey: ["businesses"] });
  };

  const archiveBusiness = async (businessId: string, businessName: string) => {
    if (!window.confirm(`Archive ${businessName}? It will no longer appear in the active client list. Existing records will be retained.`)) return;
    await apiRequest(`/businesses/${businessId}/archive`, { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["businesses"] });
    if (selectedBusinessId === businessId) setSelectedBusinessId("");
  };

  const deleteBusiness = async (businessId: string, businessName: string) => {
    if (!window.confirm("Permanently delete " + businessName + "? This is only allowed when the business has no customers, invoices, imports, transactions, or reconciliation records. If it has records, nothing will be deleted and you can archive it instead.")) return;
    try {
      await apiRequest("/businesses/" + businessId, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["businesses"] });
      if (selectedBusinessId === businessId) setSelectedBusinessId("");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "This business could not be deleted. Archive it instead to keep its records safe.");
    }
  };

  const restoreBusiness = async (businessId: string, businessName: string) => {
    if (!window.confirm("Restore " + businessName + "? It will return to the active client list with its existing records.")) return;
    await apiRequest("/businesses/" + businessId + "/restore", { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["businesses"] });
  };

  const updatePaymentAccount = async (accountId: string, changes: { accountType?: "PAYBILL" | "TILL" | "POCHI" | "OTHER"; displayName?: string | null; isActive?: boolean }) => {
    await apiRequest("/businesses/" + selectedBusinessId + "/payment-accounts/" + accountId, { method: "PATCH", body: JSON.stringify(changes) });
    await queryClient.invalidateQueries({ queryKey: ["payment-accounts", selectedBusinessId] });
  };

  const assignBusinessMember = async (userId: string, role: BusinessMembershipRole) => {
    await apiRequest(`/businesses/${selectedBusinessId}/members`, { method: "PUT", body: JSON.stringify({ userId, role }) });
    await queryClient.invalidateQueries({ queryKey: ["business-members", selectedBusinessId] });
  };

  const removeBusinessMember = async (userId: string) => {
    await apiRequest(`/businesses/${selectedBusinessId}/members/${userId}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["business-members", selectedBusinessId] });
  };

  if (workspacesQuery.isPending || businessesQuery.isPending) return <LoadingState label="Loading client businesses..." />;
  if (workspacesQuery.isError || businessesQuery.isError) return <ErrorState onRetry={() => { void workspacesQuery.refetch(); void businessesQuery.refetch(); }} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Client Businesses" description="Manage client businesses and their M-Pesa payment accounts." badge={<Badge variant="success">Live workspace data</Badge>} actions={isWorkspaceOwner ? <AddBusinessDialog onCreate={createBusiness} /> : undefined} />

      <section className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-[#d6e7dc] bg-[linear-gradient(110deg,#ffffff_0%,#f4faf6_100%)] dark:border-[#34473c] dark:bg-[linear-gradient(110deg,#1a2420_0%,#202d27_100%)] p-5 shadow-[0_3px_12px_rgba(23,40,32,0.035)] sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <span className="absolute bottom-0 left-0 top-0 w-[3px] bg-[#00A859]" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#008F4C] dark:text-[#75d99d]">Your client portfolio</p>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Every client, with its own financial workspace.</h2>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">Keep payment accounts and financial records organised separately for each business.</p>
        </div>
        <div className="flex shrink-0 items-center gap-3 rounded-lg border border-border/70 bg-card px-4 py-3">
          <span className="font-financial text-2xl font-semibold tracking-tight text-foreground">{businesses.length}</span>
          <span className="max-w-[90px] text-[11px] leading-snug text-muted-foreground">{businesses.length === 1 ? "active client business" : "active client businesses"}</span>
        </div>
      </section>

      {businesses.length === 0 ? (
        <EmptyState title="Your first client workspace starts here" description="Add a client business to keep its M-Pesa accounts, imports and reconciliation history organised in one place." icon={<Building2 className="h-5 w-5" aria-hidden="true" />} />
      ) : (
        <section aria-label="Client business list" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {businesses.map((business) => {
            const isCurrent = business.id === selectedBusinessId;
            const canManage = business.accessRole === "WORKSPACE_OWNER" || business.accessRole === "BUSINESS_ADMIN";
            return (
              <Card key={business.id} className={isCurrent ? "overflow-hidden border-[#00A859]/45 shadow-[0_4px_18px_rgba(0,168,89,0.10)]" : "overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-[#456b53] hover:shadow-md"}>
                <div className={isCurrent ? "h-1 bg-[#00A859]" : "h-1 bg-muted"} aria-hidden="true" />
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#00A859]/10 text-[#008F4C] dark:text-[#75d99d]">
                        <Building2 className="h-[18px] w-[18px]" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <CardTitle className="truncate text-sm">{business.name}</CardTitle>
                        <CardDescription>{business.registrationNumber ?? "Registration details not added"}</CardDescription>
                      </div>
                    </div>
                    {isCurrent ? <Badge variant="success">Selected</Badge> : <Badge variant="neutral">Active</Badge>}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Button variant={isCurrent ? "secondary" : "outline"} size="sm" className="w-full" onClick={() => setSelectedBusinessId(business.id)} disabled={isCurrent}>
                    {isCurrent ? <><Check className="h-3.5 w-3.5" />Current workspace</> : "Open client workspace"}
                  </Button>
                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1 border-t border-border/70 pt-2">
                      <EditBusinessDialog business={{ id: business.id, name: business.name, registrationNumber: business.registrationNumber ?? null }} onSave={(values) => updateBusiness(business.id, values)} />
                      <Button size="sm" variant="ghost" onClick={() => void archiveBusiness(business.id, business.name)}><Archive className="h-3.5 w-3.5" />Archive</Button>
                      <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => void deleteBusiness(business.id, business.name)}><Trash2 className="h-3.5 w-3.5" />Delete if empty</Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </section>
      )}

      {archivedBusinesses.length > 0 && <Card><CardHeader><CardTitle>Archived Client Businesses</CardTitle><CardDescription>Archived businesses are hidden from normal work, but their financial history is retained. Restore one if you need it again.</CardDescription></CardHeader><CardContent className="space-y-2">{archivedBusinesses.map((business) => <div key={business.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"><div><p className="text-sm font-medium">{business.name}</p><p className="text-xs text-muted-foreground">Archived · Existing records retained</p></div>{(business.accessRole === "WORKSPACE_OWNER" || business.accessRole === "BUSINESS_ADMIN") && <Button size="sm" variant="outline" onClick={() => void restoreBusiness(business.id, business.name)}>Restore business</Button>}</div>)}</CardContent></Card>}

      {selectedBusiness.id !== "none" && <Card><CardHeader className="border-b border-border/70 pb-4"><div className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-primary" aria-hidden="true" /><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>Payment Accounts: {selectedBusiness.name}</CardTitle><CardDescription>Payment channels registered to this client business. Correct account types and labels, or deactivate old channels. Identifiers stay fixed to protect historical links.</CardDescription></div>{canManageBusiness && <AddPaymentAccountDialog onCreate={createPaymentAccount} />}</div></div></CardHeader><CardContent className="p-0">{accountsQuery.isPending ? <div className="p-6"><LoadingState label="Loading payment accounts..." /></div> : accountsQuery.isError ? <div className="p-6"><ErrorState onRetry={() => void accountsQuery.refetch()} /></div> : !accountsQuery.data?.length ? <div className="p-6"><EmptyState title="No payment accounts configured" description="This business has no M-Pesa payment accounts yet." /></div> : <Table><TableHeader><TableRow><TableHead>Account Label</TableHead><TableHead>Type</TableHead><TableHead>Identifier / Shortcode</TableHead><TableHead>Status</TableHead>{canManageBusiness && <TableHead className="text-right">Actions</TableHead>}</TableRow></TableHeader><TableBody>{accountsQuery.data.map((account) => <TableRow key={account.id}><TableCell className="font-medium text-foreground">{account.label}</TableCell><TableCell><PaymentAccountTypeBadge type={account.type} /></TableCell><TableCell className="font-financial text-xs text-muted-foreground">{account.identifier}</TableCell><TableCell><Badge variant={account.isActive ? "success" : "neutral"}>{account.isActive ? "Active" : "Inactive"}</Badge></TableCell>{canManageBusiness && <TableCell className="text-right"><div className="flex justify-end gap-2"><EditPaymentAccountDialog account={account} onSave={(changes) => updatePaymentAccount(account.id, changes)} /><Button size="sm" variant="ghost" onClick={() => { const next = !account.isActive; if (next || window.confirm("Deactivate " + account.label + "? Existing imported transactions and history will be retained, but this account will no longer be selectable for new imports.")) void updatePaymentAccount(account.id, { isActive: next }); }}>{account.isActive ? "Deactivate" : "Reactivate"}</Button></div></TableCell>}</TableRow>)}</TableBody></Table>}</CardContent></Card>}

      {selectedBusiness.id !== "none" && canManageMembers && <BusinessMembershipManager
        members={businessMembersQuery.data ?? []}
        workspaceMembers={workspaceMembersQuery.data ?? []}
        onAssign={assignBusinessMember}
        onChangeRole={assignBusinessMember}
        onRemove={removeBusinessMember}
      />}
      {selectedBusiness.id !== "none" && canManageMembers && (businessMembersQuery.isError || workspaceMembersQuery.isError) && <ErrorState onRetry={() => { void businessMembersQuery.refetch(); void workspaceMembersQuery.refetch(); }} />}
    </div>
  );
}
