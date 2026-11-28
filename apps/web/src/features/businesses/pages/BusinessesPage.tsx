import * as React from "react";
import type { PaymentAccountSummary } from "@pesarecon/shared";
import { Building2, Check, CreditCard } from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, LoadingState } from "@/components/common/StateViews";
import { PaymentAccountTypeBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { AddBusinessDialog } from "../components/AddBusinessDialog";
import { usePaymentAccounts } from "../hooks/use-payment-accounts";

export function BusinessesPage() {
  const {
    businesses,
    selectedBusinessId,
    selectedBusiness,
    setSelectedBusinessId,
    addDemoBusiness,
  } = useBusinessContext();
  const [extraAccounts, setExtraAccounts] = React.useState<PaymentAccountSummary[]>([]);

  const { data: accounts, isPending } = usePaymentAccounts(
    selectedBusinessId,
    extraAccounts
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Businesses"
        description="Manage isolated client business ledgers and M-Pesa payment accounts."
        badge={<Badge variant="demo">Demo Directory</Badge>}
        actions={
          <AddBusinessDialog
            onAddDemoBusiness={(biz, account) => {
              setExtraAccounts((prev) => [account, ...prev]);
              addDemoBusiness(biz);
            }}
          />
        }
      />

      <DemoNotice
        compact
        description="Businesses and payment accounts shown here are synthetic demonstration fixtures. Multi-tenant isolation and database persistence will be implemented in Milestone M3."
      />

      <div className="grid gap-4 md:grid-cols-3">
        {businesses.map((biz) => {
          const isCurrent = biz.id === selectedBusinessId;
          return (
            <Card
              key={biz.id}
              className={
                isCurrent ? "border-primary/60 ring-1 ring-primary/25" : undefined
              }
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-foreground">
                      <Building2 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <CardTitle className="text-sm">{biz.name}</CardTitle>
                      <CardDescription className="font-financial">
                        {biz.registrationNumber ?? "No registration code"}
                      </CardDescription>
                    </div>
                  </div>
                  {isCurrent ? <Badge variant="success">Active</Badge> : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/50 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Accounts</p>
                    <p className="font-financial text-sm font-semibold">
                      {biz.paymentAccountsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Unmatched</p>
                    <p className="font-financial text-sm font-semibold">
                      {biz.unreconciledCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-muted-foreground">Exceptions</p>
                    <p className="font-financial text-sm font-semibold">
                      {biz.openExceptionsCount}
                    </p>
                  </div>
                </div>

                <Button
                  variant={isCurrent ? "secondary" : "outline"}
                  size="sm"
                  className="w-full"
                  onClick={() => setSelectedBusinessId(biz.id)}
                  disabled={isCurrent}
                >
                  {isCurrent ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Active Workspace Context
                    </>
                  ) : (
                    "Switch to Business"
                  )}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
            <div>
              <CardTitle>Payment Accounts — {selectedBusiness.name}</CardTitle>
              <CardDescription>
                M-Pesa Paybill, Till, and Pochi accounts linked to the selected business
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isPending ? (
            <div className="p-6">
              <LoadingState label="Loading payment accounts..." />
            </div>
          ) : !accounts || accounts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No payment accounts configured"
                description="Add an M-Pesa Paybill, Till, or Pochi account before importing statements."
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account Label</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Identifier / Shortcode</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.map((account) => (
                  <TableRow key={account.id}>
                    <TableCell className="font-medium text-foreground">
                      {account.label}
                    </TableCell>
                    <TableCell>
                      <PaymentAccountTypeBadge type={account.type} />
                    </TableCell>
                    <TableCell className="font-financial text-xs text-muted-foreground">
                      {account.identifier}
                    </TableCell>
                    <TableCell>
                      <Badge variant={account.isActive ? "success" : "neutral"}>
                        {account.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
