import * as React from "react";
import { Tags, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAddCustomerAlias, useCustomerAliases, useRemoveCustomerAlias, type CustomerSummary } from "../hooks/use-customers";

export function CustomerAliasesPanel({ businessId, customer, canManage, onClose }: {
  businessId: string;
  customer: CustomerSummary | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const [draft, setDraft] = React.useState("");
  const aliasesQuery = useCustomerAliases(businessId, customer?.id ?? "", Boolean(customer));
  const addAlias = useAddCustomerAlias(businessId);
  const removeAlias = useRemoveCustomerAlias(businessId);
  if (!customer) return null;
  const error = addAlias.error ?? removeAlias.error ?? (aliasesQuery.isError ? aliasesQuery.error : null);
  const submit = () => {
    const alias = draft.trim();
    if (!alias) return;
    addAlias.mutate({ customerId: customer.id, alias }, { onSuccess: () => setDraft("") });
  };

  return (
    <Card aria-label={`Aliases for ${customer.name}`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><Tags className="h-4 w-4 text-[#008F4C]" />Aliases for {customer.name}</CardTitle>
            <CardDescription>Alternate names this customer pays under. Aliases are weak matching evidence only: they can improve a suggestion, but never create an exact receipt match, never allocate automatically, and must be unique in this client business.</CardDescription>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close aliases panel"><X className="h-4 w-4" /></Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {aliasesQuery.isPending ? <p className="text-sm text-muted-foreground">Loading aliases...</p>
          : aliasesQuery.data?.aliases.length ? (
            <div className="flex flex-wrap gap-2">
              {aliasesQuery.data.aliases.map((alias) => (
                <span key={alias.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 py-1 pl-3 pr-1.5 text-sm">
                  {alias.alias}
                  <Badge variant="neutral" className="font-mono text-[10px]">{alias.normalizedAlias}</Badge>
                  {canManage ? (
                    <button type="button" aria-label={`Remove alias ${alias.alias}`} disabled={removeAlias.isPending} onClick={() => removeAlias.mutate({ customerId: customer.id, aliasId: alias.id })} className="rounded-full p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">No aliases yet for this customer in this business.</p>}
        {canManage ? (
          <form className="flex max-w-md gap-2" onSubmit={(event) => { event.preventDefault(); submit(); }}>
            <label className="sr-only" htmlFor={`alias-input-${customer.id}`}>New alias for {customer.name}</label>
            <Input id={`alias-input-${customer.id}`} value={draft} maxLength={100} onChange={(event) => setDraft(event.target.value)} placeholder="e.g. J. Wanjiku trading name" />
            <Button type="submit" size="sm" disabled={!draft.trim() || addAlias.isPending}>{addAlias.isPending ? "Adding..." : "Add alias"}</Button>
          </form>
        ) : <p className="text-xs text-muted-foreground">Only accountants for this client can change aliases.</p>}
        {error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
