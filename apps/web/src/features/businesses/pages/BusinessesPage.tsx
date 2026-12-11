import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CreateClientBusinessInput } from "@ujumu/shared";
import { Archive, Building2, Check, CreditCard, Trash2 } from "lucide-react";
import type { BusinessMembershipRole } from "@ujumu/shared";
import { PageHeader } from "@/components/common/PageHeader";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { PaymentAccountTypeBadge } from "@/components/common/StatusBadge";
import { UjumuEmpty, UjumuPanel, UjumuPanelHeader, UjumuPill } from "@/components/design/ujumu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import { cn } from "@/lib/utils";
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
  const { selectedWorkspaceId, selectedWorkspace, businesses, selectedBusinessId, selectedBusiness, setSelectedBusinessId } = useBusinessContext();
  const { workspacesQuery, businessesQuery } = useBusinessDirectory(selectedWorkspaceId);
  const archivedBusinesses = (businessesQuery.data ?? []).filter((business) => !business.isActive);
  const accountsQuery = usePaymentAccounts(selectedBusinessId);
  const isWorkspaceOwner = selectedWorkspace?.role === "OWNER" || selectedWorkspace?.role === "ADMIN";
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
    if (!isWorkspaceOwner) throw new Error("Only a practice owner or admin can add client businesses.");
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
    if (!window.confirm(`Permanently delete ${businessName}? This cannot be undone. Deletion is allowed only when the business has no financial or import records.`)) return;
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
    <div className="ujumu-redesign space-y-6">
      <PageHeader title="Client Businesses" description="Manage client businesses and their M-Pesa payment accounts." badge={<Badge variant="success">Live workspace data</Badge>} actions={isWorkspaceOwner ? <AddBusinessDialog onCreate={createBusiness} /> : undefined} />

      <UjumuPanel tint="mint" className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0 space-y-1.5">
            <p className="uj-eyebrow">Your client portfolio</p>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Every client, with its own financial workspace.</h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">Keep payment accounts and financial records organised separately for each business.</p>
          </div>
          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-[var(--uj-success-border)] bg-card/80 px-4 py-3">
            <span className="font-financial text-2xl font-semibold tracking-tight text-foreground">{businesses.length}</span>
            <span className="max-w-[92px] text-[11px] leading-snug text-muted-foreground">{businesses.length === 1 ? "active client business" : "active client businesses"}</span>
          </div>
        </div>
      </UjumuPanel>

      {businesses.length === 0 ? (
        <UjumuEmpty
          icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
          title="Your first client workspace starts here"
          description="Add a client business to keep its M-Pesa accounts, imports and reconciliation history organised in one place."
          action={isWorkspaceOwner ? <AddBusinessDialog onCreate={createBusiness} /> : undefined}
        />
      ) : (
        <section aria-label="Client business list" className="uj-card-grid">
          {businesses.map((business) => {
            const isCurrent = business.id === selectedBusinessId;
            const canManage = business.accessRole === "WORKSPACE_OWNER" || business.accessRole === "BUSINESS_ADMIN";
            return (
              <UjumuPanel key={business.id} className={cn("flex h-full flex-col p-5", isCurrent && "uj-selected")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="uj-panel__icon">
                      <Building2 aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-foreground">{business.name}</h3>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{business.registrationNumber ?? "Registration details not added"}</p>
                    </div>
                  </div>
                  {isCurrent ? <UjumuPill tone="success">Selected</UjumuPill> : <UjumuPill tone="neutral">Active</UjumuPill>}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-[var(--uj-neutral-bg)] px-3 py-2 text-[11px] text-muted-foreground">
                  <span>Reporting currency</span>
                  <span className="font-financial font-semibold text-foreground">{business.currency}</span>
                </div>

                <div className="mt-auto space-y-2 pt-4">
                  <Button variant={isCurrent ? "secondary" : "default"} size="sm" className="w-full" onClick={() => setSelectedBusinessId(business.id)} disabled={isCurrent}>
                    {isCurrent ? <><Check className="h-3.5 w-3.5" />Current workspace</> : "Open client workspace"}
                  </Button>
                  {canManage && (
                    <div className="flex flex-wrap items-center justify-end gap-1 border-t border-border/60 pt-2">
                      <EditBusinessDialog business={{ id: business.id, name: business.name, registrationNumber: business.registrationNumber ?? null }} onSave={(values) => updateBusiness(business.id, values)} />
                      <Button size="sm" variant="ghost" onClick={() => void archiveBusiness(business.id, business.name)}><Archive className="h-3.5 w-3.5" />Archive</Button>
                    </div>
                  )}
                </div>
              </UjumuPanel>
            );
          })}
        </section>
      )}

      {archivedBusinesses.length > 0 && (
        <UjumuPanel>
          <UjumuPanelHeader
            title="Archived Client Businesses"
            description="Archived businesses are hidden from normal work, but their financial history is retained. Restore one if you need it again."
          />
          <div className="space-y-2 p-5 pt-4">
            {archivedBusinesses.map((business) => (
              <div key={business.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{business.name}</p>
                  <p className="text-xs text-muted-foreground">Archived · Existing records retained</p>
                </div>
                {(business.accessRole === "WORKSPACE_OWNER" || business.accessRole === "BUSINESS_ADMIN") && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => void restoreBusiness(business.id, business.name)}>Restore business</Button>
                    <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => void deleteBusiness(business.id, business.name)}><Trash2 className="h-3.5 w-3.5" />Delete permanently</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </UjumuPanel>
      )}

      {selectedBusiness.id !== "none" && (
        <UjumuPanel className="overflow-hidden">
          <UjumuPanelHeader
            icon={<CreditCard aria-hidden="true" />}
            title={`Payment Accounts: ${selectedBusiness.name}`}
            description="Payment channels registered to this client business. Correct account types and labels, or deactivate old channels. Identifiers stay fixed to protect historical links."
            action={canManageBusiness ? <AddPaymentAccountDialog onCreate={createPaymentAccount} /> : undefined}
          />
          <div className="mt-4 border-t border-border/60">
            {accountsQuery.isPending ? <div className="p-5"><LoadingState label="Loading payment accounts..." /></div>
              : accountsQuery.isError ? <div className="p-5"><ErrorState onRetry={() => void accountsQuery.refetch()} /></div>
              : !accountsQuery.data?.length ? <div className="p-5"><UjumuEmpty title="No payment accounts configured" description="This business has no M-Pesa payment accounts yet." /></div>
              : <div className="uj-table-wrap">
                <table className="uj-table">
                  <thead>
                    <tr>
                      <th>Account Label</th>
                      <th>Type</th>
                      <th>Identifier / Shortcode</th>
                      <th>Status</th>
                      {canManageBusiness && <th className="text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {accountsQuery.data.map((account) => (
                      <tr key={account.id}>
                        <td className="font-medium text-foreground">{account.label}</td>
                        <td><PaymentAccountTypeBadge type={account.type} /></td>
                        <td className="uj-mono text-xs text-muted-foreground">{account.identifier}</td>
                        <td><UjumuPill tone={account.isActive ? "success" : "neutral"}>{account.isActive ? "Active" : "Inactive"}</UjumuPill></td>
                        {canManageBusiness && (
                          <td>
                            <div className="flex justify-end gap-2">
                              <EditPaymentAccountDialog account={account} onSave={(changes) => updatePaymentAccount(account.id, changes)} />
                              <Button size="sm" variant="ghost" onClick={() => { const next = !account.isActive; if (next || window.confirm("Deactivate " + account.label + "? Existing imported transactions and history will be retained, but this account will no longer be selectable for new imports.")) void updatePaymentAccount(account.id, { isActive: next }); }}>{account.isActive ? "Deactivate" : "Reactivate"}</Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
          </div>
        </UjumuPanel>
      )}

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
